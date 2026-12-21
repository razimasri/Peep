// A person's debugger corrections, applied over their base revision as hints
// (schema/native-formats.md, D2). Pure: no DOM, no database. The human version
// stays virtual; a hint is "applied" only if the clone really changed.
import { validate } from "./native/validators.js";
import { textRuns } from "./browse-questions.js";
import { nativeRejected, nativeVerdictPhrase } from "./native/type-tag.js";

const formatOf = expected => expected?.format ?? (expected?.chemistry ? "mhchem" : null);
const MARKERS = { mhchem: "\\ce{", quantity: "\\pu{" };

// Rows from the library, oldest first: { corrections, operations, rejectedCandidates }.
// Later entries win for the same object, key by key.
export function mergeCorrections(rows) {
  const objects = new Map(), operations = new Map(), rejected = new Map();
  for (const row of rows) {
    for (const entry of row.corrections ?? []) {
      const id = entry.object?.id;
      if (id == null) continue;
      const before = objects.get(id);
      objects.set(id, { object: entry.object, expected: { ...before?.expected, ...entry.expected } });
    }
    for (const op of row.operations ?? []) operations.set(op.result?.id ?? JSON.stringify(op), op);
    for (const c of row.rejectedCandidates ?? []) rejected.set(c.id ?? JSON.stringify([c.kind, c.pageIndex, c.box]), c);
  }
  return { objects, operations, rejected };
}

const area = ([x0, y0, x1, y1]) => Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
const overlap = (a, b) => area([Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])]);

// A reading's blocks by id, choices' blocks included.
function blocksOf(detail) {
  const blocks = new Map();
  const collect = parts => parts.forEach(part => {
    [...part.blocks, ...part.choices.flatMap(choice => choice.blocks)].forEach(block => blocks.set(block.id, block));
    collect(part.parts);
  });
  collect(detail.parts ?? []);
  return blocks;
}
const savedBlockId = (ref, original) => original.blockId ?? Number(/^saved:p\d+:b(\d+):/.exec(ref)?.[1] ?? NaN);
// A correction of a saved block as a whole, not of one of its components.
const wholeBlock = (object, block) => Boolean(object.source === "saved" && block && !object.original?.component && object.original?.kind === block.kind);

// Only the verdicts on native readings (expected.native), set on the detail's
// own blocks as native_verdict: Peep's reading honours these too when the
// corrections were made against the revision shown. Every other hint is left
// to the Human reading. Returns the number of blocks marked.
export function applyNativeVerdicts(detail, merged) {
  const blocks = blocksOf(detail);
  let marked = 0;
  for (const [ref, { object, expected }] of merged.objects) {
    if (!expected.native?.verdict) continue;
    const block = blocks.get(savedBlockId(ref, object.original ?? {}));
    if (wholeBlock(object, block)) { block.native_verdict = expected.native; marked++; }
  }
  return marked;
}

export function applyHumanHints(detail, merged) {
  const clone = structuredClone(detail);
  const blocks = blocksOf(clone);
  const hints = [];
  const add = (ref, block, kind, status, value, note) => hints.push({ ref, block: block?.id ?? null, kind, status, value, note });
  // The block whose source regions hold most of a PDF.js object's box, on its page.
  const byBox = (page, box) => {
    if (page == null || !Array.isArray(box) || box.length !== 4 || !area(box)) return null;
    let best = null, most = 0;
    for (const block of blocks.values()) for (const region of block.regions ?? []) {
      if (region.page !== page) continue;
      const shared = overlap(box, region.box);
      if (shared > most) { most = shared; best = block; }
    }
    return most >= area(box) / 2 ? best : null;
  };
  const text = value => typeof value === "string" ? value : JSON.stringify(value);

  for (const [ref, { object, expected }] of merged.objects) {
    const original = object.original ?? {};
    const blockId = savedBlockId(ref, original);
    let block = Number.isFinite(blockId) ? blocks.get(blockId) ?? null : null;
    // Saved parts and blocks missing from the base are not guessed at by geometry.
    if (!block && object.source !== "saved") block = byBox(object.pageIndex, object.box ?? original.box);
    const whole = wholeBlock(object, block);
    const say = (kind, value, note) => add(ref, block, kind, block ? "shown" : "unplaced", value, note);
    for (const key of ["roles", "group", "owner", "pointsAt", "box", "textLeaks"]) {
      const value = expected[key];
      if (value == null || value === "" || (Array.isArray(value) && !value.length)) continue;
      say(key, value, key + ": " + text(value));
    }
    if (expected.svg) say("svg", expected.svg.length + " characters", "artwork rewritten by hand (" + expected.svg.length + " characters)");
    if (expected.rationale) say("rationale", expected.rationale, expected.rationale);
    if (expected.inclusion === "exclude") {
      if (whole) { block.excluded_by_human = true; add(ref, block, "inclusion", "applied", "exclude", "excluded: not part of the question"); }
      else say("inclusion", "exclude", "excluded");
    } else if (expected.inclusion === "include") say("inclusion", "include", "included");
    if (expected.intent?.intent) {
      const note = "intent: " + expected.intent.intent + (expected.intent.note ? " (" + expected.intent.note + ")" : "");
      if (whole) {
        block.intent = [{ ...expected.intent, producer: "human" }];
        block.changed_by_human = true;
        add(ref, block, "intent", "applied", expected.intent, note);
      } else say("intent", expected.intent, note);
    }
    // A verdict on the native type assigned to a figure, table or graph. The block
    // carries it; one that rejects the reading has Native show the picture instead.
    if (expected.native?.verdict) {
      const note = "native reading (" + expected.native.assigned + ") " + nativeVerdictPhrase(expected.native);
      if (whole) {
        block.native_verdict = expected.native;
        if (nativeRejected(expected.native)) add(ref, block, "native", "applied", expected.native, note + "; Native shows the picture");
        else say("native", expected.native, note);
      } else say("native", expected.native, note);
    }
    const latex = String(expected.latex ?? "").replace(/\s+/g, " ").trim();
    if (latex) {
      const format = formatOf(expected), marker = MARKERS[format];
      const value = marker && !latex.startsWith(marker) ? marker + latex + "}" : latex;
      const note = (format ?? "latex") + ": " + value;
      const validity = validate(format ?? "latex", value);
      if (whole && block.kind === "equation" && (validity?.status !== "invalid" || expected.printed === true)) {
        block.math_spans = [[0, Array.from(block.printed ?? "").length, value]];
        block.runs = textRuns(block.printed ?? "", block.math_spans);
        if (block.spatial_runs) block.spatial_runs = block.runs;
        block.changed_by_human = true;
        add(ref, block, "notation", "applied", value, note);
      } else say("notation", value, note + (validity?.status === "invalid" ? " (fails validation)" : ""));
    }
  }
  for (const op of merged.operations.values()) {
    const first = op.sourceObjectIds?.map(id => Number(/^saved:p\d+:b(\d+):/.exec(id)?.[1] ?? NaN)).find(Number.isFinite);
    const block = byBox(op.result?.pageIndex, op.result?.box) ?? blocks.get(first) ?? null;
    add(op.result?.id ?? op.type, block, op.type, block ? "shown" : "unplaced", { sources: op.sourceObjectIds, result: op.result },
      op.type + (op.result?.latex ? ": " + op.result.latex : op.result?.text ? ": " + op.result.text : ""));
  }
  for (const c of merged.rejected.values()) {
    const block = byBox(c.pageIndex, c.box);
    add(c.id ?? c.kind, block, "rejected-candidate", block ? "shown" : "unplaced", c, "rejected " + (c.kind ?? "candidate") + (c.verdict ? " (" + c.verdict + ")" : ""));
  }
  return { detail: clone, hints };
}
