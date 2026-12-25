// Host side of an AI syllabus reading (schema/ai-document): the contract the
// AI must follow, the source manifest Peep supplies for the chosen PDF, and a
// reading through the default AI endpoint (Settings → AI endpoints). The reply
// is only a draft: it goes through the dialog's checks and review like any
// pasted reading. Host-only; nothing here reaches extraction.
import * as pdfjs from "./vendor/pdfjs-6.5.438/pdf.min.mjs";
import { digest } from "./ui.js";
import { chat } from "./llm-client.js";
import { thinkingFor } from "./llm-endpoints.js";
import { NOT_REQUESTED, withPapers } from "./syllabus-projection.js";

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
  const task = pdfjs.getDocument({ data: await file.arrayBuffer(), stopAtErrors: true });
  const pdf = await task.promise;
  try {
    return { id: "syllabus", filename: file.name, sha256: await digest(file), page_count: pdf.numPages, document_kind: "syllabus" };
  } finally { await task.destroy(); }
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

// Everything an external AI needs besides the PDF itself.
export function instructions({ prompt, schema }, source) {
  return [prompt.trim(), "",
    "Source manifest (copy these values exactly):", JSON.stringify([source], null, 2), "",
    "Attach the PDF named in the manifest.", "",
    "response.schema.json:", schema.trim()].join("\n");
}

// Pages per request. A reply cut off by the model's output limit (or not JSON)
// is read again in halves, down to one page.
const BATCH_PAGES = 3;

// The text of each page, and optionally its picture for models that read
// images. Text alone misreads mathematics; the prompt asks the model to say so.
async function pageParts(pdf, index, images) {
  const page = await pdf.getPage(index + 1);
  const content = await page.getTextContent();
  const text = content.items.map((item) => item.str + (item.hasEOL ? "\n" : " ")).join("").replace(/[ \t]+\n/g, "\n").trim();
  const parts = [{ type: "text", text: `--- page_index ${index} (PDF page ${index + 1}) ---\n${text || "(no text layer)"}` }];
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
  return parts;
}

const sha256Text = async (text) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))]
  .map((byte) => byte.toString(16).padStart(2, "0")).join("");

// What a batch must know of the batches before it: the identity and content
// sets found so far, and the nodes it may attach to (every node that already
// has children, and the most recent ones, whose siblings may continue).
function batchContext(merged, pages, count) {
  const parents = new Set(merged.nodes.map((node) => node.parent_id).filter(Boolean));
  const recent = new Set(merged.nodes.slice(-12).map((node) => node.id));
  // Papers, routes and objectives are always given: later pages weight and link them.
  const linked = new Set(["component", "route", "choice_group", "assessment_objective"]);
  const outline = merged.nodes.filter((node) => parents.has(node.id) || recent.has(node.id) || linked.has(node.kind))
    .map(({ id, parent_id, kind, printed_label, title }) => ({ id, parent_id, kind, printed_label, title: (title ?? "").slice(0, 100) }));
  return [
    `This request supplies only page indexes ${pages.join(", ")} of ${count}. Peep reads the document a few pages at a time and combines the readings.`,
    "Return nodes for content on these pages only, and coverage for these pages only.",
    merged.syllabus ? "Syllabus already identified from earlier pages; copy its identity:\n" + JSON.stringify(merged.syllabus.identity)
      : "If these pages do not state the syllabus identity, give null fields and say so in issues; later pages may state it.",
    merged.sets.size || merged.tracks.size ? "Content sets and tracks already declared (use these ids; declare only new ones):\n" +
      JSON.stringify({ content_sets: [...merged.sets.values()], tracks: [...merged.tracks.values()] }) : "",
    outline.length ? "Nodes already read from earlier pages. Do not repeat them. When content on these pages belongs under one, use its id as parent_id; " +
      "a topic or outcome continued from an earlier page is a child or sibling of these, not a new copy. " +
      "A paper, route or assessment objective listed here is not created again: add relations to its id:\n" + JSON.stringify(outline) : "",
  ].filter(Boolean).join("\n\n");
}

// Renames a batch's own node IDs so batches never collide; IDs of nodes from
// earlier batches (given in its context) are kept, and repeats of them dropped.
function mergeBatch(merged, response, batch) {
  const known = new Set(merged.nodes.map((node) => node.id));
  const rename = (id) => id == null || known.has(id) ? id : `b${batch}.${id}`;
  for (const node of response.nodes ?? []) {
    if (known.has(node.id)) continue;
    merged.nodes.push({ ...node, id: rename(node.id), parent_id: rename(node.parent_id),
      attributes: withPapers(node.attributes, (entry) => ({ ...entry, component_ids: entry.component_ids.map(rename) })) });
  }
  for (const relation of response.relations ?? []) {
    const weight = relation.attributes?.["peep.weight.v1"];
    merged.relations.push({ ...relation, from: rename(relation.from), to: rename(relation.to),
      ...(weight?.joint_with ? { attributes: { ...relation.attributes, "peep.weight.v1": { ...weight, joint_with: weight.joint_with.map(rename) } } } : {}) });
  }
  for (const entry of response.coverage ?? []) merged.coverage.push({ ...entry, node_ids: (entry.node_ids ?? []).map(rename) });
  merged.issues.push(...(response.issues ?? []));
  const syllabus = response.syllabus;
  // Some guides print no code, so any stated value counts, and later pages fill gaps.
  const stated = Object.entries(syllabus?.identity ?? {}).filter(([, value]) => Array.isArray(value) ? value.length : value != null);
  if (stated.some(([name]) => name !== "evidence")) {
    merged.syllabus ??= { identity: { ...syllabus.identity } };
    const identity = merged.syllabus.identity;
    for (const [name, value] of stated) if (identity[name] == null || (Array.isArray(identity[name]) && !identity[name].length)) identity[name] = value;
  }
  for (const [field, map] of [["content_sets", merged.sets], ["tracks", merged.tracks]])
    for (const item of syllabus?.[field] ?? []) if (item?.id && !map.has(item.id)) map.set(item.id, item);
}

// Positions are per parent; batches number their own, so renumber in reading order.
function renumber(nodes) {
  const next = new Map();
  for (const node of nodes) {
    const key = node.parent_id ?? null;
    node.position = next.get(key) ?? 0;
    next.set(key, node.position + 1);
  }
}

// Reads the given pages through the endpoint a few at a time and returns one
// combined reading as JSON text, with what could not be read in its coverage.
// Provenance is what Peep knows, not what the model claims: mode api_ai, the
// endpoint's host and model, the prompt and its hash.
export async function readInBatches(endpoint, { file, source, pages, images, signal, onProgress }) {
  const { prompt, schema } = await loadContract();
  const system = instructions({ prompt, schema }, source, null).replace("Attach the PDF named in the manifest.", "The pages arrive as text (and pictures) in the user message.");
  const effort = thinkingFor(endpoint);
  const merged = { nodes: [], relations: [], coverage: [], issues: [], syllabus: null, sets: new Map(), tracks: new Map() };
  const queue = [];
  for (let i = 0; i < pages.length; i += BATCH_PAGES) queue.push(pages.slice(i, i + BATCH_PAGES));
  const failed = [];
  let batch = 0, done = 0;
  const task = pdfjs.getDocument({ data: await file.arrayBuffer(), stopAtErrors: true });
  const pdf = await task.promise;
  try {
    while (queue.length) {
      const range = queue.shift();
      batch++;
      const label = range.length === 1 ? `page ${range[0] + 1}` : `pages ${range[0] + 1}–${range.at(-1) + 1}`;
      onProgress?.({ label, done, total: pages.length, characters: 0 });
      const evidence = [];
      for (const index of range) evidence.push(...await pageParts(pdf, index, images));
      let finish = "";
      const reply = await chat(endpoint, {
        messages: [{ role: "system", content: system },
          { role: "user", content: [{ type: "text", text: batchContext(merged, range, source.page_count) + `\n\nRead these pages of ${source.filename}. Return the JSON object only.` }, ...evidence] }],
        temperature: 0, reasoningEffort: effort || undefined, signal, timeoutMs: 1800000,
        onStats: (stats) => { if (stats.finish) finish = stats.finish; },
        onToken: (_, text) => onProgress?.({ label, done, total: pages.length, characters: text.length }),
      });
      let response = null;
      try { response = JSON.parse(reply.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")); } catch {}
      const usable = response && typeof response === "object" && Array.isArray(response.nodes) && finish !== "length";
      if (!usable && range.length > 1) {
        const half = Math.ceil(range.length / 2);
        queue.unshift(range.slice(0, half), range.slice(half));
        continue;
      }
      if (!usable) failed.push({ index: range[0], reason: finish === "length" ? "The reply was cut off by the model's output limit." : "The reply was not a JSON reading." });
      else mergeBatch(merged, response, batch);
      done += range.length;
    }
  } finally { await task.destroy(); }
  onProgress?.({ label: "", done, total: pages.length, characters: 0 });
  const requested = new Set(pages);
  const skipped = [...Array(source.page_count).keys()].filter((index) => !requested.has(index));
  if (skipped.length) merged.coverage.push({ scope: NOT_REQUESTED, source_id: source.id, page_indexes: skipped, state: "not_extracted", node_ids: [], reason: "Not included in this reading." });
  for (const { index, reason } of failed)
    merged.coverage.push({ scope: `page ${index + 1}`, source_id: source.id, page_indexes: [index], state: "failed", node_ids: [], reason });
  // A relation, paper list or coverage entry naming a node no request returned
  // would fail the whole reading; it is dropped and recorded instead.
  const ids = new Set(merged.nodes.map((node) => node.id));
  const whole = (relation) => ids.has(relation.from) && ids.has(relation.to) && (relation.attributes?.["peep.weight.v1"]?.joint_with ?? []).every((id) => ids.has(id));
  const dangling = merged.relations.filter((relation) => !whole(relation));
  if (dangling.length) {
    merged.relations = merged.relations.filter(whole);
    merged.issues.push({ code: "peep.dropped_relations", message: `${dangling.length} relation(s) named a node that was not read and were dropped: ` +
      dangling.slice(0, 10).map((relation) => `${relation.from} ${relation.predicate} ${relation.to}`).join("; "), node_ids: [], evidence: [] });
  }
  for (const node of merged.nodes) node.attributes = withPapers(node.attributes, (entry) => {
    const unread = entry.component_ids.filter((id) => !ids.has(id));
    if (unread.length) merged.issues.push({ code: "peep.dropped_papers", message: `${node.id} named ${unread.join(", ")}, which was not read.`, node_ids: [node.id], evidence: [] });
    return { ...entry, component_ids: entry.component_ids.filter((id) => ids.has(id)) };
  });
  for (const entry of merged.coverage) entry.node_ids = (entry.node_ids ?? []).filter((id) => ids.has(id));
  for (const node of merged.nodes) if (node.parent_id != null && !ids.has(node.parent_id)) {
    merged.issues.push({ code: "peep.unknown_parent", message: `${node.id} named parent ${node.parent_id}, which was not read; it was placed at the top level.`, node_ids: [node.id], evidence: [] });
    node.parent_id = null;
  }
  renumber(merged.nodes);
  const response = {
    contract: "peep.ai-document", contract_version: 1, profile: { name: "syllabus", version: 1 },
    sources: [source],
    producer: { mode: "api_ai", provider: new URL(endpoint.baseUrl).host, model: endpoint.model, prompt_template: PROMPT_TEMPLATE,
      prompt_sha256: await sha256Text(system), produced_at: new Date().toISOString(), component_versions: {} },
    coverage: merged.coverage, nodes: merged.nodes, relations: merged.relations, issues: merged.issues,
    syllabus: merged.syllabus && { ...merged.syllabus, content_sets: [...merged.sets.values()], tracks: [...merged.tracks.values()] },
  };
  return { text: JSON.stringify(response), failed: failed.map(({ index }) => index + 1), nodes: merged.nodes.length };
}
