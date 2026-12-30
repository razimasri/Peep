// Printed symbols Whiskers cannot name. Cambridge's maths fonts give symbols
// private codes ("g" prints ⋯, "~" prints ω). Where neither a font table nor
// a reviewed outline names the glyph, and its drawing is unlike the character
// its code stands for, the code is not text: the glyph is stored as U+FFFD
// with its drawn shape, and shown as printed (schema/extraction-versioning.md,
// "Unread symbols").
//
// Between the page and the finished reading each shape travels as one
// internal character (U+FDD0-U+FDEF, never text in any document), so the
// notation readers move it as they move any other character and its place is
// never guessed. settleSymbols puts U+FFFD and the shape in its stead.

// MathMagic's fonts, and the distributor's single font merging every font of
// a paper: MathMagic's in a maths paper, handwriting, small capitals, music or
// Arabic figures in others, all of them unlike an ordinary face too.
export const mergedFont = (name) => /^AllAndNone/.test(name);
export const codedMathsFont = (name) => /^MM[A-Z]|^MMa[A-Z]/.test(name) || mergedFont(name);
/** Whether a merged font's program holds maths symbols: a reviewed outline read as one. */
export const holdsMaths = (readings) => readings.some((text) => /[\p{Sm}\p{Script=Greek}]/u.test(text));
/**
 * Glyphs of a merged font that its page shows to be text: letters inside a
 * word, figures of a longer number. runs: [[{ gid, text }]].
 */
export function plainlyText(runs) {
  const found = new Set();
  for (const glyphs of runs)
    for (const [kind, least] of [[/^\p{L}+$/u, 3], [/^\d$/, 2]]) {
      let together = [];
      for (const glyph of [...glyphs, {}]) {
        if (kind.test(glyph.text ?? "")) together.push(glyph.gid);
        else {
          if (together.length >= least) for (const gid of together) found.add(gid);
          together = [];
        }
      }
    }
  return found;
}
// What else a merged font's code may rightly draw: the letter's small capital,
// and in right-to-left text the bracket's mirror image.
const mirrored = { "(": ")", ")": "(", "[": "]", "]": "[", "{": "}", "}": "{", "<": ">", ">": "<" };
export const alsoDrawnAs = (text) => [mirrored[text] ?? text.toUpperCase()].filter((other) => other !== text && other.length === 1);
// Codes checked: printable ASCII and Latin-1 letters. (Other text comes from a
// real character map.)
export const checkedCode = (text) => /^[!-~\u00c0-\u00ff]$/.test(text ?? "");

const FIRST = 0xfdd0, COUNT = 32;
const internal = /[\ufdd0-\ufdef]/;
export const symbolCharacter = (index) => (index < COUNT ? String.fromCharCode(FIRST + index) : "\ufffd");

// Notation readers require a single BMP noncharacter. Private-use codes can
// occur in the source. On exhaustion keep earlier shapes addressable and
// signal the caller to record the source region, never key a shape by U+FFFD.
export function retainSymbol(shapes, fingerprint, symbol) {
  const existing = shapes.get(fingerprint);
  if (existing) return existing[0];
  const marker = symbolCharacter(shapes.size);
  if (marker === "\ufffd") return null;
  shapes.set(fingerprint, [marker, symbol]);
  return marker;
}

// A glyph's contours as path segments in font units, y up.
function segments({ kind, ends, on, points }) {
  const out = [];
  let start = 0;
  for (const end of ends) {
    const contour = points.slice(start, end + 1), flags = on.slice(start, end + 1);
    start = end + 1;
    if (contour.length < 3) continue;
    if (kind === "cff") {
      out.push(["M", ...contour[0]]);
      for (let i = 1; i < contour.length; i++)
        if (flags[i]) out.push(["L", ...contour[i]]);
        else {
          out.push(["C", ...contour[i], ...contour[i + 1], ...contour[i + 2]]);
          i += 2;
        }
    } else {
      // Two control points in a row imply the point halfway between them.
      const full = contour.flatMap((point, i) => {
        const next = (i + 1) % contour.length;
        return !flags[i] && !flags[next]
          ? [[point, 0], [[(point[0] + contour[next][0]) / 2, (point[1] + contour[next][1]) / 2], 1]]
          : [[point, flags[i]]];
      });
      const first = full.findIndex(([, own]) => own);
      if (first < 0) continue;
      const ring = [...full.slice(first), ...full.slice(0, first + 1)];
      out.push(["M", ...ring[0][0]]);
      for (let i = 1; i < ring.length; i++)
        if (ring[i][1]) out.push(["L", ...ring[i][0]]);
        else out.push(["Q", ...ring[i][0], ...ring[++i][0]]);
    }
    out.push(["Z"]);
  }
  return out;
}

const box = (points) => [Math.min(...points.map((p) => p[0])), Math.min(...points.map((p) => p[1])),
  Math.max(...points.map((p) => p[0])), Math.max(...points.map((p) => p[1]))];

const COLUMNS = 16, ROWS = 20;
/**
 * An outline as its drawn shape: `symbol`, the stored form (SVG path, ink box
 * and advance in thousandths of an em from the glyph's origin on the
 * baseline, y down), and `box` (em, y up) with `ink`, the glyph on a grid
 * stretched to that box, for comparing shapes. Null when nothing is drawn.
 */
export function glyphShape(outline, advance = null) {
  const parts = segments(outline), em = outline.unitsPerEm || 1000;
  // Curves as short lines, by contour.
  const rings = [];
  let at = null;
  for (const [op, ...v] of parts) {
    if (op === "M") rings.push([at = v]);
    else if (op === "L") rings.at(-1).push(at = v);
    else if (op !== "Z") {
      const from = at, steps = 6;
      for (let k = 1; k <= steps; k++) {
        const t = k / steps, u = 1 - t;
        rings.at(-1).push(at = [0, 1].map((j) => op === "Q"
          ? u * u * from[j] + 2 * u * t * v[j] + t * t * v[2 + j]
          : u ** 3 * from[j] + 3 * u * u * t * v[j] + 3 * u * t * t * v[2 + j] + t ** 3 * v[4 + j]));
      }
    }
  }
  if (!rings.length) return null;
  const [x0, y0, x1, y1] = box(rings.flat());
  if (!(x1 > x0 && y1 > y0)) return null;
  const ink = [];
  for (let row = 0; row < ROWS; row++) {
    const y = y1 - ((row + 0.5) / ROWS) * (y1 - y0) + em * 1e-6, crossings = [];
    for (const ring of rings)
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length];
        if (a[1] <= y !== b[1] <= y)
          crossings.push([a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]), a[1] <= y ? 1 : -1]);
      });
    for (let column = 0; column < COLUMNS; column++) {
      const x = x0 + ((column + 0.5) / COLUMNS) * (x1 - x0);
      ink.push(crossings.reduce((sum, [cross, turn]) => (cross > x ? sum + turn : sum), 0) !== 0);
    }
  }
  const unit = (value, i) => Math.round(((i % 2 ? -value : value) * 1000) / em) || 0;
  return {
    box: [x0 / em, y0 / em, x1 / em, y1 / em],
    ink,
    symbol: {
      path: parts.map(([op, ...v]) => op + v.map(unit).join(" ")).join(""),
      box: [unit(x0, 0), unit(y1, 1), unit(x1, 0), unit(y0, 1)],
      ...(advance > 0 ? { advance: Math.round(advance * 1000) } : {}),
    },
  };
}

// The same grid from a drawn picture (width, dark(x, y)) in which one em is
// `em` pixels and the glyph's origin is at `origin`.
export function pictureShape({ width, height, em, origin, dark }) {
  const points = [];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (dark(x, y)) points.push([x, y]);
  if (!points.length) return null;
  const [x0, y0, x1, y1] = box(points), ink = [];
  for (let row = 0; row < ROWS; row++)
    for (let column = 0; column < COLUMNS; column++)
      ink.push(dark(Math.floor(x0 + ((column + 0.5) / COLUMNS) * (x1 + 1 - x0)), Math.floor(y0 + ((row + 0.5) / ROWS) * (y1 + 1 - y0))));
  return { box: [(x0 - origin[0]) / em, (origin[1] - y1 - 1) / em, (x1 + 1 - origin[0]) / em, (origin[1] - y0) / em], ink };
}

// Share of one grid's ink with none of the other's within a cell.
function apart(a, b) {
  let ink = 0, missed = 0;
  a.forEach((drawn, i) => {
    if (!drawn) return;
    ink++;
    const column = i % COLUMNS, row = (i - column) / COLUMNS;
    for (let y = Math.max(0, row - 1); y <= Math.min(ROWS - 1, row + 1); y++)
      for (let x = Math.max(0, column - 1); x <= Math.min(COLUMNS - 1, column + 1); x++) if (b[y * COLUMNS + x]) return;
    missed++;
  });
  return ink ? missed / ink : 0;
}
// How unlike two shapes are: ink out of place, and boxes further apart than
// faces of one character are (0.1 em in height or depth, 0.15 em in width).
const unlike = (a, b) => Math.max(apart(a.ink, b.ink), apart(b.ink, a.ink)) +
  Math.max(0, Math.max(Math.abs(a.box[1] - b.box[1]), Math.abs(a.box[3] - b.box[3])) - 0.1) +
  Math.max(0, Math.abs(a.box[2] - a.box[0] - b.box[2] + b.box[0]) - 0.15);
// Measured on 734 outlines of these fonts in 836 maths papers (2019-2025):
// letters and figures lie within 0.17 of an ordinary face, symbols at 0.25 or
// more. (Handwriting in a merged font lies anywhere from 0.2 to 1.2.)
const UNLIKE = 0.21;
function inkOverlap(shape, reference) {
  let common = 0, union = 0;
  for (let i = 0; i < shape.ink.length; i++) {
    if (shape.ink[i] || reference.ink[i]) union++;
    if (shape.ink[i] && reference.ink[i]) common++;
  }
  return union ? common / union : 0;
}

// Positive identification needs much closer agreement than "not unlike".
// Allow two pixels at 100 px/em on each edge. Require every ink cell to
// have a neighbour and at least 90% overlap. The loose maths comparison
// alone mistakes a heavy cross for a bold 8; compare actual ink as well.
export function matchesDingbat(shape, reference, digits) {
  if (!shape || !reference || shape.box.some((v, i) => Math.abs(v - reference.box[i]) > 0.02) ||
      inkOverlap(shape, reference) < 0.9 || unlike(shape, reference) !== 0) return false;
  let compared = false;
  for (const digit of digits) {
    if (!digit) continue;
    if (inkOverlap(shape, digit) >= 0.5) return false;
    compared = true;
  }
  return compared;
}

/** Whether a shape is unlike a character in every ordinary face (shapes drawn on demand, an iterable). */
export function unlikeEvery(shape, faces) {
  let compared = false;
  for (const face of faces) {
    if (!face) continue;
    if (unlike(shape, face) < UNLIKE) return false;
    compared = true;
  }
  return compared;
}

const unread = /[\ufffd\ufdd0-\ufdef]/gu;
/** The shapes of a text's unread characters, in order (null where none was kept), or null without any shape. */
function shapesOf(text, shapes) {
  const found = [...(text ?? "").matchAll(unread)].map(([char]) => shapes.get(char) ?? null);
  return found.some(Boolean) ? found : null;
}

/** Each run given its own unread symbols, from the list for all of them in reading order. */
export function placeSymbols(runs, symbols) {
  if (!Array.isArray(symbols)) return runs;
  const counts = runs.map((run) => (run.latex ?? run.text ?? "").match(/\ufffd/g)?.length ?? 0);
  // A text changed since (a corrected formula) no longer says which is which.
  if (counts.reduce((sum, count) => sum + count, 0) !== symbols.length) return runs;
  let at = 0;
  return runs.map((run, i) => (counts[i] ? { ...run, symbols: symbols.slice(at, (at += counts[i])) } : run));
}

/**
 * A finished reading with U+FFFD for every internal character. `symbols`
 * lists the shapes of the unread characters of a run; of a block's text, as
 * its runs show it; and, on a scheme entry, of its answer and guidance.
 * Table cells and scheme cells carry theirs on runs.
 * @param shapes Map of internal character to stored shape
 */
export function settleSymbols(model, shapes) {
  if (!shapes?.size) return model;
  const runs = (list) => list?.map?.((run) => {
    const symbols = shapesOf(run.latex ?? run.text, shapes);
    return symbols ? { ...run, symbols } : run;
  });
  // Runs of a cell or point whose plain text alone holds a symbol.
  const cell = (text, own) => own ?? (internal.test(text ?? "") ? [{ text }] : own);
  function attach(value) {
    if (Array.isArray(value.lines) && typeof value.text === "string") {
      // As the runs show it: text around the formulas, and each formula's LaTeX.
      const characters = Array.from(value.text);
      let shown = "", at = 0;
      for (const { start, end, latex } of [...(value.formulas ?? [])].sort((a, b) => a.start - b.start)) {
        shown += characters.slice(at, start).join("") + latex;
        at = end;
      }
      const symbols = shapesOf(shown + characters.slice(at).join(""), shapes);
      if (symbols) value.symbols = symbols;
      if (value.runs) value.runs = runs(value.runs);
    }
    if (Array.isArray(value.cells) && value.cells.some((row) => Array.isArray(row) && row.some((text) => typeof text === "string" && internal.test(text))))
      value.cell_runs = value.cells.map((row, i) => row.map((text, j) => cell(text, value.cell_runs?.[i]?.[j] ?? null)));
    if (Array.isArray(value.cell_runs)) value.cell_runs = value.cell_runs.map((row) => row?.map((own) => runs(own) ?? own) ?? row);
    for (const side of ["answer", "guidance"]) {
      if (typeof value[side] === "string") {
        const own = cell(value[side], value[side + "_runs"]);
        if (own) value[side + "_runs"] = runs(own);
      }
      const symbols = typeof value[side + "_text"] === "string" ? shapesOf(value[side + "_text"], shapes) : null;
      if (symbols) (value.symbols ??= {})[side] = symbols;
    }
  }
  function settle(value, key, item) {
    if (typeof item === "string" && internal.test(item)) value[key] = item.replace(/[\ufdd0-\ufdef]/g, "\ufffd");
  }
  // Every shape is attached before any text is settled: readings share parts.
  for (const step of [attach, (value) => Object.entries(value).forEach(([key, item]) => settle(value, key, item))]) {
    const seen = new Set(), pending = [model];
    while (pending.length) {
      const value = pending.pop();
      if (!value || typeof value !== "object" || ArrayBuffer.isView(value) || seen.has(value)) continue;
      seen.add(value);
      step(value);
      pending.push(...Object.values(value));
    }
  }
  return model;
}
