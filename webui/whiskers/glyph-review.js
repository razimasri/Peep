import { within } from "./geometry.js";

// Review evidence only. Neither classifying a barcode nor finding a nearby
// block changes a glyph, discards ink or establishes a Unicode reading.
export function edgeBand(box, height) {
  const middle = (box[1] + box[3]) / 2;
  return middle < height * 0.1 || middle > height * 0.9;
}

// Each contour must be a rectangle, possibly with extra points along an
// edge. Parallel bars share both ends along one axis. A rectangle alone
// could be punctuation; require the rest of the line to corroborate it.
export function barOutline(outline) {
  if (!outline?.points.length || outline.on.some(flag => !flag)) return false;
  const { points, ends } = outline;
  let start = 0;
  for (const end of ends) {
    const [left, top] = points[start];
    const last = points[end][0] === left && points[end][1] === top ? end - 1 : end;
    let corners = 0;
    for (let i = start; i <= last; i++) {
      const [x, y] = points[i], [u, v] = points[i === last ? start : i + 1];
      if (x !== u && y !== v) return false;
      const [a, b] = points[i === start ? last : i - 1];
      if ((x !== a && y !== v) || (y !== b && x !== u)) corners++;
    }
    if (corners !== 4) return false;
    start = end + 1;
  }
  return [0, 1].some(axis => new Set(points.map(point => point[axis])).size === 2);
}

function barcode(chars, unresolved, box, height) {
  if (chars.length < 5 || !unresolved.has(chars[0])) return false;
  const first = chars[0], step = chars[1].origin[0] - first.origin[0];
  if (!(step > 0) || (!edgeBand(box, height) && step > first.size * 0.35)) return false;
  const ids = new Set(), font = unresolved.get(first).id;
  let bars = 0;
  for (const [i, c] of chars.entries()) {
    const slot = unresolved.get(c);
    if (c.c !== "\ufffd" || c.font !== first.font || c.size !== first.size ||
        Math.abs(c.origin[1] - first.origin[1]) > first.size * 0.05 ||
        (i && Math.abs(c.origin[0] - chars[i - 1].origin[0] - step) > step * 0.1)) return false;
    // A module left white still occupies a full step, unlike a word gap.
    if (!slot && c.decoded_by === "empty-glyph" && c.decoded === " ") continue;
    if (slot?.id !== font || !slot.identity?.bars) return false;
    bars++;
    ids.add(slot.gid);
  }
  return bars >= 5 && ids.size >= 3;
}

// The same outline can appear in a barcode and in a question. Classify
// occurrences before grouping, and keep a short, local reading for review.
export function reviewLocations(lines, raw, unresolved, height) {
  const locations = new Map();
  if (!unresolved.size) return locations;
  for (const [index, line] of lines.entries()) {
    const chars = raw.get(line);
    if (!chars?.some(c => unresolved.has(c))) continue;
    const usage = barcode(chars, unresolved, line.bbox, height) ? "barcode" : "unplaced";
    chars.forEach((char, i) => {
      if (!unresolved.has(char)) return;
      const context = usage === "barcode" ? undefined : chars.slice(Math.max(0, i - 24), i + 25)
        .map(c => c === char ? "□" : unresolved.has(c) ? "�" : c.decoded ?? c.c).join("").trim();
      locations.set(char, { line: String(index + 1), usage, context });
    });
  }
  return locations;
}

// Match the final layout's claimed lines, not every glyph inside a broad
// question rectangle. A figure without text lines can still own printed ink.
export function placeGlyphReviews(entries, layouts) {
  if (!entries?.length) return;
  const byLine = new Map(), figures = [];
  for (const { question, blocks } of layouts) {
    for (const block of blocks) {
      const owner = block.owner ?? block;
      const usage = owner.cells || owner.kind === "table" ? "table"
        : ["figure", "graph", "matching"].includes(owner.kind) ? "figure"
        : block.kind === "equation" ? "formula" : "question";
      const claim = { block, usage, question };
      if (usage === "figure" || usage === "table") figures.push(claim);
      for (const id of block.lines ?? []) {
        const key = String(id);
        if (!byLine.has(key)) byLine.set(key, []);
        byLine.get(key).push(claim);
      }
    }
  }
  for (const entry of entries) {
    if (entry.usage === "barcode") continue;
    const contains = box => box && within(box, entry.bbox);
    const claim = byLine.get(entry.line)?.find(({ block }) => contains(block.box)) ??
      figures.find(({ block }) => contains(block.box));
    if (!claim) continue;
    const { block, usage, question } = claim;
    entry.usage = block.formulas?.some(f => contains(f.box)) ? "formula" : usage;
    if (question != null) entry.question = question;
  }
}

const BARCODE_SHAPES = 32;
export function glyphReviewDiagnostics(glyphs) {
  const diagnostics = [], content = [], barcodes = [];
  for (const issue of glyphs?.unresolved ?? [])
    (issue.usage === "barcode" ? barcodes : content).push(issue);
  if (content.length) diagnostics.push({ reason: "Undecoded symbol glyphs", glyphs: content });
  if (barcodes.length) {
    // A barcode is a machine mark that nothing reads, and every page prints dozens
    // of its shapes. Of each different shape the first occurrence is kept, with how
    // often the document prints it, and of those the first BARCODE_SHAPES; the
    // totals say what is left out.
    const shapes = new Map();
    for (const issue of barcodes) {
      const id = issue.key ?? issue.fingerprint ?? `${issue.font}:${issue.gid}`, kept = shapes.get(id);
      if (kept) kept.count = (kept.count ?? 1) + (issue.count ?? 1);
      else shapes.set(id, { ...issue });
    }
    diagnostics.push({ reason: "Likely barcode components", occurrences: barcodes.reduce((sum, issue) => sum + (issue.count ?? 1), 0),
      shapes: shapes.size, glyphs: [...shapes.values()].slice(0, BARCODE_SHAPES) });
  }
  if (glyphs?.conflicts?.length) diagnostics.push({ reason: "Conflicting glyph readings", conflicts: glyphs.conflicts });
  return diagnostics;
}
