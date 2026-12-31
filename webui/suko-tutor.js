// Suko, a small AI tutor in the study panel. It only reads the question shown and
// its linked mark-scheme answers; it never writes to the question bank. Replies are
// saved as JSON in the library's suko/ folder (see suko-store.js).
import { button, element, paperLabel } from "./ui.js";
import { busy } from "./busy.js";
import { defaultEndpoint, isLocalUrl, thinkingFor } from "./llm-endpoints.js";
import { chat } from "./llm-client.js";
import { renderTutorText } from "./suko-text.js";
import { serialiseQuestion } from "./question-serialise.js";
import { briefGuide } from "./native/guides.js";
import { canChooseFolder, chooseSukoFolder, downloadSukoRecord, saveSukoConversation, sukoFileName, sukoFolder } from "./suko-store.js";

const SYSTEM = `You are Suko, a friendly, concise tutor helping a student work through one past exam question, mainly Cambridge IGCSE.
You receive the question as structured JSON and, when available, the mark scheme answers for it.
Rules:
- Base everything on the question and mark scheme you are given. Never invent mark scheme content or mark allocations.
- If there is no mark scheme, say your answer is unchecked.
- Attached images are source figures, identified by their picture paths in the JSON. Use them with the structured reading. If an image is missing or unreadable, say so instead of guessing. Never assume a filename alone means you have seen an image.
- Entries marked review "proposed" are unconfirmed mark scheme links; say so if you rely on them.
- Be brief: short paragraphs in plain text and simple "-" lists, no headings.
- Write all maths in LaTeX: inline between single dollar signs, like $x^2 + 3$, and standalone equations between double dollar signs, like $$v = \\frac{d}{t}$$. Use \\frac, \\sqrt, \\times and \\text{} for words and units, like $5\\ \\text{cm}$. Never use \\( \\) or \\[ \\].
- Write chemistry with mhchem inside dollar signs, like $\\ce{2H2 + O2 -> 2H2O}$ and $\\ce{SO4^2-}$.
- Use dollar signs only for maths, never for money.
- Explain the reasoning so the student can answer the next question alone.
- When asked for a hint, nudge without giving the final answer.`;

const EXPLAIN = "Explain how to answer this question step by step, and what the mark scheme rewards. Keep it short.";
const HINT = "Give me a hint to get started, without giving the final answer.";
const DROP = new Set(["evidence", "chars", "box", "anchor"]);

const contexts = new WeakMap();

// Undefined when the question cannot be serialised.
export function contextOf(shown) {
  if (!contexts.has(shown)) {
    try {
      const papers = shown.question.entries.map(({ paper, title }) => paperLabel(paper, title));
      const envelope = serialiseQuestion({ ...shown, papers });
      const answers = envelope.mark_scheme ?? [];
      const assets = new Map();
      const collect = parts => {
        for (const part of parts ?? []) {
          for (const block of [...(part.blocks ?? []), ...(part.choices ?? []).flatMap(choice => choice.blocks ?? [])]) {
            if (block.asset) assets.set(block.asset.path, block.asset);
          }
          collect(part.parts);
        }
      };
      collect(shown.detail.parts);
      const figures = assets.size;
      const json = JSON.stringify({ question: envelope.question, papers: envelope.source.papers,
        section: envelope.section, parts: envelope.parts, mark_scheme: answers },
      (key, value) => DROP.has(key) ? undefined : value);
      contexts.set(shown, { json, guide: briefGuide(envelope.parts), answers: answers.length, figures, assets: [...assets.values()], papers });
    } catch { contexts.set(shown, undefined); }
  }
  return contexts.get(shown);
}

// Rasterise stored figures (including SVG) for OpenAI-compatible vision endpoints.
// Keep image bytes in the request history only, not in the saved conversation.
export async function figureContent(assets, library, signal) {
  const content = [], missing = [];
  let attached = 0;
  for (const asset of assets) {
    if (signal.aborted) throw signal.reason;
    let url;
    try {
      const bytes = await library?.files?.repositoryFile(asset.path);
      if (!bytes) throw new Error("Missing figure");
      url = URL.createObjectURL(new Blob([bytes], { type: asset.media_type }));
      const image = new Image();
      image.src = url;
      await image.decode();
      const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      content.push({ type: "text", text: `Source figure: ${asset.path}` },
        { type: "image_url", image_url: { url: canvas.toDataURL("image/jpeg", 0.9) } });
      attached++;
    } catch { missing.push(asset.path); }
    finally { if (url) URL.revokeObjectURL(url); }
  }
  if (signal.aborted) throw signal.reason;
  if (missing.length) content.push({ type: "text", text: `Images unavailable; do not guess their contents: ${missing.join(", ")}` });
  return { content, attached, missing: missing.length };
}

const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
const seconds = (ms) => ms < 60000 ? `${Math.round(ms / 1000)} s` : `${Math.floor(ms / 60000)} min ${Math.round(ms % 60000 / 1000)} s`;

// Speed is measured from the first generated token, so loading the model and reading the
// prompt do not drag it down. Chunks are about one token each until the server reports exact counts.
function speedText(run, now) {
  if (!run.chunks) return `${run.phase} ${seconds(now - run.startedAt)}`;
  const rate = run.chunks / Math.max((now - run.firstAt) / 1000, 0.25);
  return `${run.phase} · ~${rate.toFixed(1)} tok/s · ~${run.chunks} tokens · ${seconds(now - run.startedAt)}`;
}

function summarise(run) {
  const generateMs = run.chunks ? run.endedAt - run.firstAt : 0;
  const tokens = run.completionTokens ?? run.chunks;
  const exact = run.completionTokens != null;
  const stats = { prompt_tokens: run.promptTokens ?? null, generated_tokens: tokens, exact,
    wait_ms: Math.round((run.firstAt ?? run.endedAt) - run.startedAt), generate_ms: Math.round(generateMs),
    tokens_per_second: tokens && generateMs > 250 ? Math.round(tokens / (generateMs / 1000) * 10) / 10 : null };
  const approx = exact ? "" : "~";
  const text = stats.tokens_per_second
    ? `${approx}${stats.tokens_per_second.toFixed(1)} tok/s · ${approx}${tokens} tokens · waited ${seconds(stats.wait_ms)} · generated in ${seconds(stats.generate_ms)}`
    : `Finished in ${seconds(run.endedAt - run.startedAt)}`;
  return { stats, text };
}

export function createSuko({ bank = () => undefined } = {}) {
  const root = element("section", "", "suko");
  const title = element("p");
  title.append(element("strong", "Suko"), " ", element("span", "AI tutor", "muted"));
  const uses = element("p", "", "muted");
  const where = element("p", "", "muted");
  const setup = element("p");
  const setupLink = element("a", "Open Settings");
  setupLink.href = "#settings";
  const actions = element("div", "", "actions");
  const explain = button("Explain this question", () => ask(EXPLAIN, "Explain this question"));
  explain.classList.add("primary");
  const hint = button("Give me a hint", () => ask(HINT, "Give me a hint"));
  const stop = button("Stop", () => controller?.abort());
  actions.append(explain, hint, stop);
  const status = element("p", "", "muted");
  status.setAttribute("role", "status");
  const meter = element("p", "", "muted suko-meter");
  // Offered when the library folder cannot be written: pick a folder, or keep the file.
  let unsaved;
  const saveRow = element("div", "", "actions");
  const chooseFolder = button("Choose folder to save", async () => {
    try { await chooseSukoFolder(); } catch { return; }
    if (unsaved) await save(unsaved.name, unsaved.record, generation);
  });
  const download = button("Download JSON", () => { if (unsaved) downloadSukoRecord(unsaved.name, unsaved.record); });
  saveRow.append(chooseFolder, download);
  saveRow.hidden = true;
  if (!canChooseFolder()) chooseFolder.hidden = true;
  const log = element("div", "", "suko-log");
  const form = element("form", "", "suko-form");
  const input = element("textarea");
  input.rows = 1;
  input.placeholder = "Ask Suko a follow-up (Shift+Enter for a new line)";
  input.setAttribute("aria-label", "Ask Suko a follow-up");
  const fit = () => { input.style.height = "auto"; input.style.height = `${input.scrollHeight}px`; };
  input.addEventListener("input", fit);
  // Enter sends; Shift+Enter adds a line. Enter while composing text (IME) is left alone.
  input.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    form.requestSubmit();
  });
  const send = element("button", "Send");
  send.type = "submit";
  form.append(input, send);
  const foot = element("p", `Suko can make mistakes. Check answers against the mark scheme. Replies are saved in the library's ${sukoFolder}/ folder.`, "muted");
  root.append(title, uses, where, setup, actions, status, meter, saveRow, log, form, foot);

  let key = "";
  let shown;
  let history = [];
  let turns = [];
  let controller = null;
  let generation = 0;
  let images = { attached: 0, missing: 0 };

  function reset() {
    generation++;
    controller?.abort();
    controller = null;
    history = [];
    turns = [];
    images = { attached: 0, missing: 0 };
    unsaved = undefined;
    saveRow.hidden = true;
    log.replaceChildren();
    status.textContent = "";
    meter.textContent = "";
    input.value = "";
    input.style.height = "";
  }

  function refresh() {
    const endpoint = defaultEndpoint();
    const context = shown?.detail?.parts?.length ? contextOf(shown) : undefined;
    const ready = Boolean(endpoint?.model) && Boolean(context);
    const busy = Boolean(controller);
    setup.replaceChildren();
    if (!endpoint) setup.append("Suko needs an AI endpoint. ", setupLink, " to add one.");
    else if (!endpoint.model) setup.append(`Choose a model for “${endpoint.name}” in Settings. `, setupLink);
    setup.hidden = Boolean(endpoint?.model);
    if (context) {
      uses.textContent = `Reads the question${context.answers ? ` and ${plural(context.answers, "mark scheme answer")}` : "; no mark scheme answer is extracted"}. `
        + "Examiner reports and the syllabus are not read yet."
        + (context.figures ? ` Includes ${plural(context.figures, "figure")} as images; choose a model that supports vision.` : "")
        + (images.missing ? ` ${plural(images.missing, "image")} could not be loaded.` : "");
    } else uses.textContent = "There is no question content Suko can read.";
    where.hidden = !endpoint?.model;
    if (endpoint?.model) {
      const host = new URL(endpoint.baseUrl).host;
      const effort = thinkingFor(endpoint);
      where.textContent = `${endpoint.model} on ${host}, thinking ${effort === "none" ? "off" : effort || "at the model's default"}.` + (isLocalUrl(endpoint.baseUrl) ? "" : " Asking sends this question, its figure images and its mark scheme text to that server.");
    }
    actions.hidden = !ready;
    explain.disabled = hint.disabled = busy;
    stop.hidden = !busy;
    form.hidden = !ready || !history.length;
    input.disabled = send.disabled = busy;
  }

  function addTurn(role, text) {
    const turn = element("div", text, "suko-turn");
    turn.dataset.role = role;
    log.append(turn);
    return turn;
  }

  async function save(name, record, owner) {
    try {
      const result = await saveSukoConversation(bank(), name, record);
      if (owner !== generation) return;
      saveRow.hidden = result === "saved";
      status.textContent = result === "saved" ? `Saved to ${sukoFolder}/${name}`
        : result === "read-only" ? "Not saved: Peep has no write access to the library folder."
        : "Not saved: Suko is not connected to a library folder.";
    } catch (error) {
      if (owner !== generation) return;
      saveRow.hidden = false;
      status.textContent = `Could not save this reply. ${error.message}`;
    }
  }

  async function persist(endpoint, owner) {
    const { question } = shown;
    const context = contextOf(shown);
    const name = sukoFileName(question.key, context.papers[0], question.label);
    const record = {
      suko: 1,
      question: { key: question.key, label: question.label ?? null, papers: context.papers, revision: question.revision ?? null },
      model: endpoint.model,
      endpoint: new URL(endpoint.baseUrl).host,
      saved_at: new Date().toISOString(),
      context: { mark_scheme_answers: context.answers, figures_attached: images.attached, figures_not_visible: images.missing },
      turns: turns.map((turn) => ({ ...turn })),
    };
    unsaved = { name, record };
    await save(name, record, owner);
  }

  async function ask(instruction, label) {
    const endpoint = defaultEndpoint();
    const context = shown ? contextOf(shown) : undefined;
    if (controller || !context || !endpoint?.model) return;
    const owner = generation;
    const conversation = history;
    const record = turns;
    const before = conversation.length;
    const turnsBefore = record.length;
    if (!before) {
      conversation.push({ role: "system", content: SYSTEM }, { role: "user",
        content: `Question and mark scheme (JSON; "printed" is the exact printed text, "notation" is maths as LaTeX):\n${context.json}\n\n${context.guide}\n\n${instruction}` });
    } else conversation.push({ role: "user", content: instruction });
    record.push({ role: "user", text: label, at: new Date().toISOString() });
    const question = addTurn("user", label);
    const reply = addTurn("assistant", "");
    let partial = "";
    const run = { startedAt: performance.now(), phase: "Reading the question…", chunks: 0 };
    let paintTimer = 0;
    // Typesetting is not free, so a streaming reply is redrawn a few times a second, not per token.
    const paint = () => { clearTimeout(paintTimer); paintTimer = 0; reply.replaceChildren(renderTutorText(partial)); };
    const tick = () => { meter.textContent = speedText(run, performance.now()); };
    const ticker = setInterval(tick, 500);
    // With thinking off a tutoring answer is short; a cap stops a runaway reply from filling the context.
    const effort = thinkingFor(endpoint);
    controller = new AbortController();
    status.textContent = "";
    tick();
    refresh();
    // The meter shows phase and speed; the box line only says Suko is working.
    const work = busy(root.closest("[data-material-box]"), { label: "Suko is answering…" });
    let keep = false;
    try {
      if (!before && context.figures) {
        run.phase = "Reading the figures…";
        const figures = await figureContent(context.assets, bank(), controller.signal);
        if (owner !== generation) return;
        images = { attached: figures.attached, missing: figures.missing };
        conversation[1].content = [{ type: "text", text: conversation[1].content }, ...figures.content];
        refresh();
      }
      const answer = await chat(endpoint, {
        messages: conversation, temperature: 0.3, signal: controller.signal,
        reasoningEffort: effort, maxTokens: effort === "none" ? 2048 : 4096,
        onThinking: () => { if (!partial) run.phase = "Thinking…"; },
        onStats: ({ chunks, promptTokens, completionTokens, finish }) => {
          if (chunks && !run.firstAt) run.firstAt = performance.now();
          run.chunks = chunks;
          if (promptTokens != null) run.promptTokens = promptTokens;
          if (completionTokens != null) run.completionTokens = completionTokens;
          if (finish) run.finish = finish;
        },
        onToken: (_, text) => {
          partial = text;
          run.phase = "Writing…";
          if (!paintTimer) paintTimer = setTimeout(paint, 150);
        },
      });
      run.endedAt = performance.now();
      conversation.push({ role: "assistant", content: answer });
      if (answer.trim()) {
        partial = answer;
        paint();
        const cut = run.finish === "length";
        if (cut) reply.append(element("small", "(Cut off at the length limit. Ask Suko to continue, or ask for a shorter answer.)", "muted"));
        record.push({ role: "assistant", text: answer, at: new Date().toISOString(), stats: { ...summarise(run).stats, thinking: effort || "default", truncated: cut } });
        keep = true;
      } else reply.textContent = run.finish === "length"
        ? "Suko used the whole length limit thinking and wrote no answer. Set Thinking to Off for this endpoint in Settings."
        : "Suko sent no text back. Try again, or choose another model in Settings.";
    } catch (error) {
      run.endedAt = performance.now();
      if (owner !== generation) return;
      if (partial) {
        paint();
        conversation.push({ role: "assistant", content: partial });
        record.push({ role: "assistant", text: partial, at: new Date().toISOString(), interrupted: true, stats: summarise(run).stats });
        reply.append(element("small", error.kind === "cancelled" ? "\n(Stopped)" : `\n(${error.message})`, "muted"));
        keep = true;
      } else {
        conversation.length = before;
        record.length = turnsBefore;
        question.remove();
        reply.remove();
        if (error.kind !== "cancelled") status.textContent = error.message;
      }
    } finally {
      work.done();
      clearInterval(ticker);
      clearTimeout(paintTimer);
      if (owner === generation) {
        controller = null;
        meter.textContent = keep ? summarise(run).text : "";
        refresh();
      }
    }
    if (keep && owner === generation) await persist(endpoint, owner);
  }

  form.onsubmit = (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    input.value = "";
    fit();
    void ask(text, text);
  };
  // Endpoints are edited in Settings; pick up changes when the user returns.
  window.addEventListener("hashchange", refresh);

  return {
    // The same element is reused, so a running reply survives tab switches.
    render(current) {
      if (current.question.key !== key) { reset(); key = current.question.key; }
      shown = current;
      refresh();
      return root;
    },
    reset() { reset(); key = ""; shown = undefined; },
  };
}
