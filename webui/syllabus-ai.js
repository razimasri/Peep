// Host side of an AI syllabus reading (schema/ai-document): the contract the
// AI must follow, the source manifest Peep supplies for the chosen PDF, and a
// reading through the default AI endpoint (Settings → AI endpoints). The reply
// is only a draft: it goes through the dialog's checks and review like any
// pasted reading. Host-only; nothing here reaches extraction.
import * as pdfjs from "./vendor/pdfjs-6.5.438/pdf.min.mjs";
import { digest } from "./ui.js";
import { chat } from "./llm-client.js";
import { thinkingFor } from "./llm-endpoints.js";

pdfjs.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdfjs-6.5.438/pdf.worker.min.mjs", import.meta.url).href;

// Served from schema/ai-document by both servers, so they never go stale.
export const PROMPT_URL = new URL("./ai-document/prompt.txt", import.meta.url).href;
export const SCHEMA_URL = new URL("./ai-document/response.schema.json", import.meta.url).href;
const PROMPT_TEMPLATE = "peep.ai-document/prompt.txt";

let contract;
export function loadContract() {
  contract ??= Promise.all([PROMPT_URL, SCHEMA_URL].map(async (url) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Could not load ${url.split("/").pop()} (${response.status}).`);
    return response.text();
  })).then(([prompt, schema]) => ({ prompt, schema }));
  contract.catch(() => { contract = undefined; });
  return contract;
}

// The manifest entry the contract tells the AI to copy, never to invent.
export async function describeSource(file) {
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer(), stopAtErrors: true }).promise;
  try {
    return { id: "syllabus", filename: file.name, sha256: await digest(file), page_count: pdf.numPages, document_kind: "syllabus" };
  } finally { pdf.destroy(); }
}

// "12-20, 34" (PDF page numbers from 1) → zero-based page indexes; empty → all.
export function parsePages(value, count) {
  const text = value.trim();
  if (!text) return [...Array(count).keys()];
  const pages = new Set();
  for (const part of text.split(/[,\s]+/).filter(Boolean)) {
    const match = /^(\d+)(?:[-–](\d+))?$/.exec(part);
    if (!match) throw new Error(`“${part}” is not a page or page range.`);
    const first = Number(match[1]), last = Number(match[2] ?? match[1]);
    if (first < 1 || last > count || last < first) throw new Error(`Pages ${part} are outside 1–${count}.`);
    for (let page = first; page <= last; page++) pages.add(page - 1);
  }
  return [...pages].sort((a, b) => a - b);
}

const pageNote = (pages, count) => pages.length === count ? "All pages are supplied."
  : `Only these page indexes are supplied: ${pages.join(", ")}. Read only them; record every other page as not_extracted in coverage.`;

// Everything an external AI needs besides the PDF itself.
export function instructions({ prompt, schema }, source, pages = null) {
  return [prompt.trim(), "",
    "Source manifest (copy these values exactly):", JSON.stringify([source], null, 2), "",
    pages ? pageNote(pages, source.page_count) : "Attach the PDF named in the manifest.", "",
    "response.schema.json:", schema.trim()].join("\n");
}

// Text of each requested page, and optionally its picture for models that read
// images. Text alone misreads mathematics; the prompt asks the model to say so.
async function pageEvidence(file, pages, images, onPage) {
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer(), stopAtErrors: true }).promise;
  const parts = [];
  try {
    for (const index of pages) {
      onPage?.(index);
      const page = await pdf.getPage(index + 1);
      const content = await page.getTextContent();
      const text = content.items.map((item) => item.str + (item.hasEOL ? "\n" : " ")).join("").replace(/[ \t]+\n/g, "\n").trim();
      parts.push({ type: "text", text: `--- page_index ${index} (PDF page ${index + 1}) ---\n${text || "(no text layer)"}` });
      if (images) {
        const viewport = page.getViewport({ scale: 1.5, rotation: 0 });
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
        const context = canvas.getContext("2d");
        context.fillStyle = "#fff"; context.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas, canvasContext: context, viewport, annotationMode: pdfjs.AnnotationMode.DISABLE }).promise;
        parts.push({ type: "image_url", image_url: { url: canvas.toDataURL("image/jpeg", 0.85) } });
      }
      page.cleanup();
    }
  } finally { pdf.destroy(); }
  return parts;
}

const sha256Text = async (text) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))]
  .map((byte) => byte.toString(16).padStart(2, "0")).join("");

// The reading as JSON text. Provenance is what Peep knows, not what the model
// claims: mode api_ai, the endpoint's host and model, the prompt and its hash.
export async function readWithEndpoint(endpoint, { file, source, pages, images, signal, onPage, onToken }) {
  const { prompt, schema } = await loadContract();
  const evidence = await pageEvidence(file, pages, images, onPage);
  const system = instructions({ prompt, schema }, source, pages);
  const effort = thinkingFor(endpoint);
  const reply = await chat(endpoint, {
    messages: [{ role: "system", content: system },
      { role: "user", content: [{ type: "text", text: `Read ${source.filename}. Return the JSON object only.` }, ...evidence] }],
    temperature: 0, reasoningEffort: effort || undefined, signal, timeoutMs: 1800000,
    onToken: (_, text) => onToken?.(text),
  });
  const json = reply.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  let response;
  try { response = JSON.parse(json); }
  catch { return { text: json, parsed: false }; }
  response.producer = { ...(response.producer ?? {}), mode: "api_ai", provider: new URL(endpoint.baseUrl).host,
    model: endpoint.model, prompt_template: PROMPT_TEMPLATE, prompt_sha256: await sha256Text(system),
    produced_at: new Date().toISOString(), component_versions: {} };
  return { text: JSON.stringify(response, null, 2), parsed: true };
}
