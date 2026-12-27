// Built maths of a mark-scheme cell, from its glyphs (component
// scheme_notation).
//
// A cell is cut into bands: the level strips of print that no white line
// crosses. A band holding structure (a fraction bar, a drawn radical, a tall
// bracket set in pieces, a summation or integral sign) is read as a whole:
// brackets, radicals and fractions become atoms, innermost last, and what is
// left is one line of glyphs and atoms on a baseline with its raised and
// lowered scripts. The line is then cut into prose (words printed upright)
// and maths. Anything this reader cannot place makes the band unread: it
// returns null and the band keeps its printed rows.
//
// Glyphs arrive as { c, x0, x1, base, size, italic, bold, gap, box } in
// reading coordinates (y down); bars as { x0, x1, y }; radicals as
// { left, start, end, top, bottom }.
import { mathFunctions, functionLatex } from "./scripts.js";
import { greekLatex } from "./greek.js";

const pieceKinds = ["⎛⎜⎝", "⎞⎟⎠", "⎡⎢⎣", "⎤⎥⎦", "⎧⎨⎩", "⎫⎬⎭"], extension = "⎪";
const pieceChars = pieceKinds.join("") + extension;
const delimiters = [["(", ")", "pmatrix"], ["[", "]", "bmatrix"], ["\\{", "\\}", "Bmatrix"]];
const symbols = {
  "×": "\\times ", "\uf04c": "\\cdots ", "\uf04b": "\\ldots ", "\uf067": "\\cdot ", "\uf03a": "\\sim ", "_": "\\_\\,", "^": "\\text{\\textasciicircum}\\,", "÷": "\\div ", "−": "-", "–": "-", "—": "-", "‒": "-", "±": "\\pm ", "∓": "\\mp ", "≤": "\\le ", "≥": "\\ge ",
  "⩽": "\\leqslant ", "⩾": "\\geqslant ", "≠": "\\neq ", "≈": "\\approx ", "≡": "\\equiv ", "→": "\\rightarrow ",
  "⇒": "\\Rightarrow ", "⇔": "\\Leftrightarrow ", "∞": "\\infty ", "°": "^{\\circ}", "′": "'", "∠": "\\angle ",
  "∑": "\\sum ", "∫": "\\int ", "√": "\\surd ", "∂": "\\partial ", "…": "\\ldots ", "⋯": "\\cdots ", "·": "\\cdot ", "⋅": "\\cdot ",
  "∝": "\\propto ", "∈": "\\in ", "∪": "\\cup ", "∩": "\\cap ", "%": "\\%", "{": "\\{", "}": "\\}", "∆": "\\Delta ",
  "’": "'", "‘": "`", "∼": "\\sim ", "~": "\\sim ", "\u211b": "\\mathcal{R}", "\u211d": "\\mathbb{R}", "⟨": "\\langle ", "⟩": "\\rangle ", "〈": "\\langle ", "〉": "\\rangle ",
  "µ": "\\mu ", "½": "\\tfrac{1}{2}", "¼": "\\tfrac{1}{4}", "¾": "\\tfrac{3}{4}", "⅓": "\\tfrac{1}{3}", "⅔": "\\tfrac{2}{3}",
};
const plain = /^[A-Za-z0-9+\-=<>()[\],.;:!/|'*\u0370-\u03ff]$/u;
const names = new Set([...mathFunctions, "lg", "det", "mod", "max", "min", "Re", "Im"]);
const nameLatex = (name) => (mathFunctions.includes(name) ? functionLatex(name) : "\\operatorname{" + name + "}");
// What a scheme says about an answer, among its maths.
const words = new Set(["their", "nfww", "awrt", "seen", "isw", "soi", "cao", "www", "dep", "and", "for", "oe", "or", "to", "ft", "ag",
  "leading", "of", "the", "is", "in", "if", "not", "but", "allow", "condone", "sc", "bod", "ecf", "aef", "aeef", "only", "better", "where", "when", "then", "so", "with", "from", "by", "as", "at", "use", "used", "using"]);
// Words that are also set in italic among maths ("as" and "at" are products there).
const italicWords = new Set(["their", "or", "and", "oe", "isw", "soi", "cao", "www", "nfww", "awrt", "seen", "leading", "for", "dep", "the", "not", "allow"]);
const capitalWords = new Set(["OR", "AND", "FT", "ISW", "CAO", "OE", "SOI", "AG", "WWW", "NFWW", "AWRT", "SC", "DEP", "BOD", "ECF", "AEF", "AEEF", "NOT", "ALLOW", "CONDONE"]);
const reasons = /^[=+−–×÷±<>≤≥⩽⩾≠≈≡→⇒⇔∝∈√∑∫∠]$/u;

const boxOf = (list) => ({
  x0: Math.min(...list.map((el) => el.x0)), x1: Math.max(...list.map((el) => el.x1)),
  top: Math.min(...list.map((el) => el.top)), bottom: Math.max(...list.map((el) => el.bottom)),
});
const middle = (el) => (el.x0 + el.x1) / 2;
// The size a list is set in: its largest letters and digits (scripts are
// smaller, however many; brackets and signs may be larger).
function dominant(list) {
  const sizes = list.filter((el) => el.size && !el.big && !el.tall && (el.atom || /[\p{L}\p{N}]/u.test(el.c))).map((el) => el.size);
  if (!sizes.length) return Math.max(0, ...list.map((el) => el.size ?? 0));
  const top = Math.max(...sizes);
  return Math.round(top * 2) / 2;
}

// The baseline most of a list's full-size print stands on.
function baseline(list, size) {
  const levels = [];
  // Letters and figures say where the line is; brackets and signs may be set lower.
  const full = list.filter((other) => !other.atom && !other.big && other.base != null && other.size >= 0.85 * size), words = full.filter((other) => /[\p{L}\p{N}]/u.test(other.c));
  for (const el of words.length ? words : full) {
    const level = levels.find((other) => Math.abs(other.y - el.base) < 0.08 * size);
    if (level) level.n++;
    else levels.push({ y: el.base, n: 1 });
  }
  return levels.length ? levels.sort((a, b) => b.n - a.n)[0].y : null;
}

// Glyphs as elements with a nominal ink height (a glyph's box is its font's).
export function elements(glyphs) {
  return glyphs.map((glyph) => {
    const piece = pieceChars.includes(glyph.c), tall = /^[∑∫∏⌠⌡⎮]$/u.test(glyph.c), shaft = /^[\uf075\uf072]$/u.test(glyph.c);
    return {
      ...glyph,
      ...(tall ? { big: true } : {}),
      // (A piece of a vector's arrow is drawn about its own line, close over the letters.)
      top: piece || glyph.arrow ? glyph.box[1] : shaft ? glyph.base - 0.15 * glyph.size : glyph.base - (tall ? 0.95 : 0.7) * glyph.size,
      bottom: glyph.arrow ? glyph.box[3] + 0.3 * glyph.size : piece ? glyph.box[3] : shaft ? glyph.base + 0.3 * glyph.size : glyph.base + (tall ? 0.3 : 0.15) * glyph.size,
    };
  });
}

// Level strips of a cell: each strip's elements, bars and radicals.
export function bands(els, bars, radicals, size) {
  const things = [
    ...els.map((el) => ({ top: el.top, bottom: el.bottom, el })),
    // (A root's own overbar needs no room over it: the line above comes close.)
    ...bars.map((bar) => ({ top: bar.y - (radicals.some((radical) => Math.abs(bar.y - radical.top) <= 1.5 && bar.x0 >= radical.start - 1.5 && bar.x1 <= radical.end + 1.5) ? 0 : 0.35 * size), bottom: bar.y + 0.5 * size, bar })),
    ...radicals.map((radical) => ({ top: radical.top, bottom: radical.bottom, radical })),
  ].sort((a, b) => a.top - b.top);
  const found = [];
  for (const thing of things) {
    const band = found.at(-1);
    if (band && thing.top < band.bottom + 0.02 * size) { band.things.push(thing); band.bottom = Math.max(band.bottom, thing.bottom); }
    else found.push({ top: thing.top, bottom: thing.bottom, things: [thing] });
  }
  return found.map((band) => {
    const own = band.things.flatMap((thing) => thing.el ?? []), rules = band.things.flatMap((thing) => thing.bar ?? []),
      roots = band.things.flatMap((thing) => thing.radical ?? []);
    const fraction = rules.some((bar) => {
      const over = own.filter((el) => middle(el) > bar.x0 - 1 && middle(el) < bar.x1 + 1);
      return over.some((el) => el.bottom <= bar.y + 1.5) && over.some((el) => el.top >= bar.y - 1.5);
    });
    return {
      top: band.top, bottom: band.bottom, els: own, bars: rules, radicals: roots,
      structural: fraction || roots.length > 0 || own.some((el) => el.stem || el.arrow || pieceChars.includes(el.c) || /^[∑∫∏⌠⌡\uf075]$/u.test(el.c)),
    };
  });
}

// The entries of one printed row of a matrix or determinant, parted by white.
// A drawn radical or a bar fills the space it covers.
function gridCells(row, size) {
  const spans = [...row.els.map((el) => [el.x0, el.x1]), ...row.bars.map((bar) => [bar.x0, bar.x1]), ...row.radicals.map((radical) => [radical.left, radical.end])]
    .sort((a, b) => a[0] - b[0]), merged = [];
  for (const [from, to] of spans) {
    if (merged.length && from - merged.at(-1)[1] <= 0.55 * size) merged.at(-1)[1] = Math.max(merged.at(-1)[1], to);
    else merged.push([from, to]);
  }
  return merged.map(([from, to]) => row.els.filter((el) => middle(el) >= from && middle(el) <= to)).filter((group) => group.length);
}

// Brackets, radicals and fractions of a region as atoms; the other elements
// stay. Null when a piece of structure has no certain reading.
function structure(els, bars, radicals, size) {
  let rest = [...els], rules = [...bars], drawn = [...radicals];
  // A circumflex set over a letter is its hat (angle AB̂C).
  for (const hat of rest.filter((el) => !el.atom && /^[\u02c6\u0302^]$/u.test(el.c))) {
    const under = rest.find((el) => el !== hat && !el.atom && !el.hat && el.c !== hat.c && /^\p{L}$/u.test(el.c) && middle(hat) > el.x0 - 1 && middle(hat) < el.x1 + 1 && hat.base <= el.base + 0.05 * size && el.base - hat.base < 0.6 * size);
    if (!under) continue;
    rest = rest.filter((el) => el !== hat && el !== under);
    rest.push({ ...under, hat: true, count: (under.count ?? 1) + 1 });
  }
  // Two upright strokes drawn alike hold a determinant (rows between them)
  // or a modulus (one row).
  const stems = rest.filter((el) => el.stem).sort((a, b) => a.x0 - b.x0);
  rest = rest.filter((el) => !el.stem);
  if (stems.length % 2) return null;
  const strokes2 = [];
  for (let index = 0; index < stems.length; index += 2) {
    const [start, end] = [stems[index], stems[index + 1]];
    if (Math.abs(start.top - end.top) > 1.5 || Math.abs(start.bottom - end.bottom) > 1.5) return null;
    strokes2.push([start, end]);
  }
  const fenced = [];
  for (const [start, end] of strokes2) {
    const inner = rest.filter((el) => middle(el) > start.x0 && middle(el) < end.x1 && (el.top + el.bottom) / 2 > start.top - 0.3 * size && (el.top + el.bottom) / 2 < start.bottom + 0.3 * size);
    if (!inner.length) return null;
    const inside = rules.filter((bar) => bar.x0 > start.x0 && bar.x1 < end.x1 + 1 && bar.y > start.top - 2 && bar.y < start.bottom + 2),
      roots = drawn.filter((radical) => radical.left > start.x0 && radical.end < end.x1 + 1);
    drawn = drawn.filter((radical) => !roots.includes(radical));
    // (A vector's arrow stands over its letters and is no row of its own: |OP| with its arrow.)
    const crown = (el) => el.arrow || (!el.atom && ((el.extra && /^[\uf000-\uf0ff\ufffd]$/u.test(el.c)) || /^[\uf075\uf072]$/u.test(el.c)));
    const rows = bands(inner.filter((el) => !crown(el)), inside, roots, size);
    let latex;
    if (rows.length === 1) {
      const whole = math(inner, inside, roots);
      if (whole == null) return null;
      latex = "\\left|" + whole + "\\right|";
    } else {
      const cells = rows.map((row) => gridCells(row, size));
      if (!cells.every((row) => row.length === cells[0].length)) return null;
      const lines = cells.map((row, at) => row.map((group) => math(group, rows[at].bars.filter((bar) => group.some((el) => middle(el) > bar.x0 - 1 && middle(el) < bar.x1 + 1)),
        rows[at].radicals.filter((radical) => group.some((el) => middle(el) > radical.left - 1 && middle(el) < radical.end + 1)))));
      if (lines.flat().includes(null)) return null;
      latex = "\\begin{vmatrix}" + lines.map((row) => row.join(" & ")).join(" \\\\ ") + "\\end{vmatrix}";
    }
    fenced.push({ inner, inside, value: { latex, tall: true, around: [start, end], size, inner: dominant(inner), count: inner.reduce((n, el) => n + (el.count ?? 1), 0) } });
  }
  const atomOf = (inner, value) => {
    const box = boxOf([...inner, ...(value.around ?? [])]);
    rest = rest.filter((el) => !inner.includes(el));
    rules = rules.filter((bar) => !(bar.x0 >= box.x0 - 1 && bar.x1 <= box.x1 + 1 && bar.y >= box.top - 1 && bar.y <= box.bottom + 1));
    const atom = { atom: true, ...box, count: inner.reduce((n, el) => n + (el.count ?? 1), 0), ...value };
    const walls = inner.map((el) => el.wall ?? -Infinity);
    if (inner.length && Number.isFinite(Math.min(...walls))) atom.wall = Math.min(...walls);
    delete atom.around;
    rest.push(atom);
    return atom;
  };
  for (const { inner, value } of fenced) atomOf(inner, value);
  // An arrow set in pieces of the equation editor's own font over letters is
  // a vector's (OP with an arrow over it).
  const shafts = rest.filter((el) => !el.atom && !el.arrow && ((el.extra && /^[\uf000-\uf0ff\ufffd]$/u.test(el.c)) || /^[\uf075\uf072]$/u.test(el.c))).sort((a, b) => a.x0 - b.x0), arrows = [];
  for (const el of shafts) {
    const run = arrows.at(-1);
    if (run && Math.abs(run[0].base - el.base) < 0.5 && el.x0 - run.at(-1).x1 < 1) run.push(el);
    else arrows.push([el]);
  }
  const crowned = [];
  // (An arrow drawn as a picture is one piece, known by its shape.)
  for (const el of rest) if (el.arrow) arrows.push([el]);
  for (const run of arrows) {
    if (run.length < 2 && !run[0].arrow) continue;
    // (Where the font is not the document's own, only its arrow as that font spells it: shafts and a head.)
    if (!run[0].arrow && !run.every((el) => el.extra) && !/^\uf075+\uf072?$/u.test(run.map((el) => el.c).join(""))) continue;
    const under = rest.filter((el) => !el.atom && !el.extra && !el.arrow && !run.includes(el) && /^\p{L}$/u.test(el.c) && middle(el) > run[0].x0 - 0.3 * size && middle(el) < run.at(-1).x1 + 0.3 * size &&
      el.base - run[0].base > 0.4 * size && el.base - run[0].base < 1.3 * size);
    // (The letters under it are set alike: a word after them is not under the arrow.)
    under.sort((p, q) => p.x0 - q.x0);
    const apart = under.findIndex((el, at) => at > 0 && (el.italic !== under[0].italic || el.bold !== under[0].bold || Math.abs(el.size - under[0].size) > 0.5));
    if (apart > 0) under.length = apart;
    // (An arrow much longer than its letters is more than one arrow: not read.)
    if (!under.length || under.length > 3 || run.at(-1).x1 - run[0].x0 > under.at(-1).x1 - under[0].x0 + 1.2 * size) continue;
    rest = rest.filter((el) => !run.includes(el));
    crowned.push({ under, run });
  }
  for (const { under, run } of crowned) {
    const sorted = [...under].sort((a, b) => a.x0 - b.x0), name = sorted.map((el) => (el.bold ? "\\mathbf{" + el.c + "}" : el.c)).join("");
    atomOf(under, { latex: "\\overrightarrow{" + name + "}", size: sorted[0].size, base: sorted[0].base, around: run, count: under.length + run.reduce((n, el) => n + (el.count ?? 1), 0) });
    rest.at(-1).top = Math.min(...sorted.map((el) => el.top));
  }
  // Tall brackets set in pieces: columns, paired left to right, innermost first.
  const columns = [];
  for (const el of rest.filter((other) => !other.atom && pieceChars.includes(other.c))) {
    const kind = el.c === extension ? -1 : pieceKinds.findIndex((set) => set.includes(el.c));
    const column = columns.find((other) => Math.abs(other.x0 - el.x0) < 1.5 && (kind < 0 || other.kind < 0 || other.kind === kind));
    if (column) { column.pieces.push(el); if (kind >= 0) column.kind = kind; }
    else columns.push({ x0: el.x0, kind, pieces: [el] });
  }
  for (const column of columns) {
    if (column.kind < 0) return null;
    column.pieces.sort((a, b) => a.top - b.top);
    const set = pieceKinds[column.kind], first = column.pieces[0].c, last = column.pieces.at(-1).c;
    if (first !== set[0] || last !== set[2]) return null;
    Object.assign(column, boxOf(column.pieces));
  }
  columns.sort((a, b) => a.x0 - b.x0);
  const open = [];
  const pairs = [];
  for (const column of columns) {
    if (column.kind % 2 === 0) { open.push(column); continue; }
    const start = open.pop();
    if (!start || start.kind !== column.kind - 1 || Math.min(start.bottom, column.bottom) - Math.max(start.top, column.top) < 0.5 * (column.bottom - column.top)) return null;
    pairs.push([start, column]);
  }
  // (An opening brace with no partner holds the cases of a function defined in pieces: read after the brackets.)
  if (open.some((column) => column.kind !== 4)) return null;
  for (const [start, end] of pairs) {
    const pieces = [...start.pieces, ...end.pieces];
    const inner = rest.filter((el) => !pieces.includes(el) && middle(el) > start.x0 && middle(el) < end.x1 &&
      (el.top + el.bottom) / 2 > start.top - 0.3 * size && (el.top + el.bottom) / 2 < start.bottom + 0.3 * size);
    const inside = rules.filter((bar) => bar.x0 > start.x0 && bar.x1 < end.x1 + 1 && bar.y > start.top - 2 && bar.y < start.bottom + 2),
      roots = drawn.filter((radical) => radical.left > start.x0 && radical.end < end.x1 + 1);
    drawn = drawn.filter((radical) => !roots.includes(radical));
    const [left, right, matrix] = delimiters[start.kind / 2];
    // Rows inside: one row is a bracketed expression, several a column or matrix.
    const rows = bands(inner, inside, roots, size), whole = math(inner, inside, roots);
    let latex;
    // Rows that each hold full-size print or a fraction are a matrix, read
    // before the one-line reading (which would set the rows as scripts).
    const stacked = rows.length > 1 && rows.every((row) => row.structural || row.els.some((el) => el.size >= 0.8 * size));
    const grid = () => {
      if (rows.length <= 1) return null;
      const cells = rows.map((row) => gridCells(row, size));
      const even = cells.every((row) => row.length === cells[0].length);
      const lines = cells.map((row, index) => (even ? row : [row.flat()]).map((group) => math(group, rows[index].bars.filter((bar) => group.some((el) => middle(el) > bar.x0 - 1 && middle(el) < bar.x1 + 1)),
        rows[index].radicals.filter((radical) => group.some((el) => middle(el) > radical.left - 1 && middle(el) < radical.end + 1)))));
      if (lines.flat().includes(null)) return null;
      return "\\begin{" + matrix + "}" + lines.map((row) => row.join(" & ")).join(" \\\\ ") + "\\end{" + matrix + "}";
    };
    const table = stacked ? grid() : null;
    if (table != null) latex = table;
    else if (whole != null) latex = "\\left" + left + whole + "\\right" + right;
    else if ((latex = grid()) == null) return null;
    rest = rest.filter((el) => !pieces.includes(el));
    atomOf(inner, { latex, tall: true, around: pieces, size, inner: dominant(inner), count: inner.reduce((n, el) => n + (el.count ?? 1), 0) + pieces.length });
  }
  // A function defined in pieces: each printed row to the right of the brace is a case, its value and its
  // condition parted at the widest white of the row.
  for (const start of open.sort((a, b) => b.x0 - a.x0)) {
    const pieces = start.pieces;
    const inner = rest.filter((el) => !pieces.includes(el) && middle(el) > start.x1 - 1 && (el.top + el.bottom) / 2 > start.top - 0.3 * size && (el.top + el.bottom) / 2 < start.bottom + 0.3 * size);
    if (!inner.length) return null;
    const inside = rules.filter((bar) => bar.x0 > start.x0 && bar.y > start.top - 2 && bar.y < start.bottom + 2),
      roots = drawn.filter((radical) => radical.left > start.x0 && radical.top > start.top - 2 && radical.bottom < start.bottom + 2);
    drawn = drawn.filter((radical) => !roots.includes(radical));
    const rows = bands(inner, inside, roots, size);
    if (rows.length < 2) return null;
    const lines = rows.map((row) => {
      const sorted = [...row.els].sort((a, b) => a.x0 - b.x0);
      let cut = 0, widest = 0.6 * size, reach = sorted[0].x1;
      // (Less white than a line's own parts it where a condition stands behind it.)
      const relation = (el) => !el.atom && /^[<>≤≥⩽⩾≠]$/u.test(el.c);
      sorted.forEach((el, at) => {
        if (at && el.x0 - reach > widest && (el.x0 - reach > 1.5 * size || (!relation(el) && !relation(sorted[at - 1]) && sorted.slice(at).some(relation)))) { widest = el.x0 - reach; cut = at; }
        reach = Math.max(reach, el.x1);
      });
      const own = (group) => math(group, row.bars.filter((bar) => group.some((el) => middle(el) > bar.x0 - 1 && middle(el) < bar.x1 + 1) || (group.some((el) => el.x0 < bar.x1) && group.some((el) => el.x1 > bar.x0))),
        row.radicals.filter((radical) => group.some((el) => middle(el) > radical.left - 1 && middle(el) < radical.end + 1)));
      return (cut ? [sorted.slice(0, cut), sorted.slice(cut)] : [sorted]).map(own);
    });
    if (lines.flat().includes(null)) return null;
    rules = rules.filter((bar) => !inside.includes(bar));
    rest = rest.filter((el) => !pieces.includes(el));
    atomOf(inner, { latex: "\\begin{cases}" + lines.map((row) => row.join(" & ")).join(" \\\\ ") + "\\end{cases}", tall: true, around: pieces, size, inner: dominant(inner),
      count: inner.reduce((n, el) => n + (el.count ?? 1), 0) + pieces.length });
  }
  // An integral sign set in pieces is one sign.
  const strokes = rest.filter((el) => !el.atom && /^[⌠⎮⌡]$/u.test(el.c));
  for (const head of strokes.filter((el) => el.c === "⌠")) {
    const own = strokes.filter((el) => Math.abs(el.x0 - head.x0) < 2 && el.top >= head.top - 1 && rest.includes(el));
    if (!own.some((el) => el.c === "⌡")) return null;
    rest = rest.filter((el) => !own.includes(el));
    rest.push({ atom: true, ...boxOf(own), latex: "\\int ", tall: true, size, count: own.length });
  }
  if (rest.some((el) => !el.atom && /^[⌠⎮⌡]$/u.test(el.c))) return null;
  // A radical sign printed as a character with its overbar drawn.
  // A drawn radical may also have its sign as a character: one sign.
  const signs = rest.filter((el) => !el.atom && el.c === "√");
  const roots = drawn.map((radical) => {
    const sign = signs.find((el) => middle(el) > radical.left - 0.8 * size && middle(el) < radical.start + 1 && el.base > radical.top && el.base < radical.bottom + 0.5 * size);
    return sign ? { ...radical, sign, left: Math.min(radical.left, sign.x0) } : radical;
  });
  for (const sign of signs.filter((el) => !roots.some((radical) => radical.sign === el))) {
    const bar = rules.find((other) => Math.abs(other.x0 - sign.x1) < 2.5 && other.y < sign.base - 0.45 * sign.size && other.y > sign.base - 1.6 * sign.size);
    if (bar) roots.push({ left: sign.x0, start: bar.x0, end: bar.x1, top: bar.y, bottom: sign.base + 0.2 * sign.size, sign, bar });
  }
  // Drawn radicals, the widest first is the outermost: inner ones are read
  // with its radicand.
  const taken = new Set();
  for (const radical of [...roots].sort((a, b) => (b.end - b.start) - (a.end - a.start))) {
    if (taken.has(radical)) continue;
    const inner = rest.filter((el) => el !== radical.sign && middle(el) > radical.start - 0.5 && middle(el) < radical.end + 0.5 && (el.top + el.bottom) / 2 > radical.top - 1 && (el.top + el.bottom) / 2 < radical.bottom + 0.35 * size);
    if (!inner.length) continue;
    const nested = roots.filter((other) => other !== radical && !taken.has(other) && other.left >= radical.start - 1 && other.end <= radical.end + 1 && other.top >= radical.top - 1 && other.top < radical.bottom);
    nested.forEach((other) => taken.add(other));
    // The overbar is the radical's own, not a fraction's.
    const inside = rules.filter((bar) => bar.x0 >= radical.start - 1 && bar.x1 <= radical.end + 1 && bar.y > radical.top + 1.5 && bar.y < radical.bottom + 0.35 * size);
    const value = math(inner, inside, nested);
    if (value == null) return null;
    // Its own overbar starts after the hook; a fraction's bar over a root in a denominator starts before it.
    // (Print standing close over the overbar, within its width, makes it a fraction's bar too: a value over a root.)
    const topped = (bar) => rest.some((el) => !inner.includes(el) && el !== radical.sign && middle(el) > bar.x0 && middle(el) < bar.x1 && el.bottom <= bar.y + 0.5 && bar.y - el.bottom < 0.6 * size) &&
      // (Not where a fraction's own bar stands between that print and the overbar: the root is in a denominator.)
      !rules.some((other) => other !== bar && other.x0 < bar.x1 && other.x1 > bar.x0 && other.y < bar.y - 0.3 && bar.y - other.y < 0.6 * size);
    rules = rules.filter((bar) => bar !== radical.bar && !inside.includes(bar) && !(Math.abs(bar.y - radical.top) <= 1.5 && bar.x0 >= radical.start - 1.5 && bar.x1 <= radical.end + 1.5 && !topped(bar)));
    if (radical.sign) rest = rest.filter((el) => el !== radical.sign);
    // A small figure in the crook of the sign is the root's index (∛).
    const minor = rest.filter((el) => !el.atom && el !== radical.sign && el.size < 0.8 * dominant(inner) &&
      el.base < radical.bottom - 0.25 * (radical.bottom - radical.top) && el.base > radical.top - 0.2 * size).sort((p, q) => q.x0 - p.x0);
    const crook = minor.filter((el) => middle(el) > radical.left - 0.5 && middle(el) < radical.start + 0.5);
    // Its further figures stand close to the left of it (an 18th root).
    for (const el of minor) {
      const next = crook.at(-1);
      if (next && !crook.includes(el) && el.x1 <= next.x0 + 0.5 && next.x0 - el.x1 < 0.2 * el.size && Math.abs(el.base - next.base) < 0.5) crook.push(el);
    }
    const order = crook.length ? math(crook, [], []) : null;
    if (crook.length && order == null) return null;
    rest = rest.filter((el) => !crook.includes(el));
    // A root stands on its radicand's line: a fraction's bar when the
    // radicand is one, else the baseline most of its print stands on.
    const scale = dominant(inner), across = inside.find((bar) => bar.x1 - bar.x0 > 0.6 * (radical.end - radical.start));
    const parts = across ? null : structure(inner, inside, nested, scale), foot = parts && lineBase(parts, scale);
    atomOf(inner, { latex: "\\sqrt" + (order ? "[" + order + "]" : "") + "{" + value + "}", root: true, size: scale, ...(across ? { base: across.y + 0.27 * scale, axis: across.y } : { base: foot ?? -Infinity }),
      count: inner.reduce((n, el) => n + (el.count ?? 1), 0) + (radical.sign ? 1 : 0) + crook.length });
    const atom = rest.at(-1);
    atom.x0 = Math.min(atom.x0, radical.left); atom.top = Math.min(atom.top, radical.top);
    if (!Number.isFinite(atom.base)) atom.base = null;
  }
  // Fractions, the widest bar first: a narrower bar over or under it is part
  // of its top or bottom.
  const used = new Set();
  for (const bar of [...rules].sort((a, b) => (b.x1 - b.x0) - (a.x1 - a.x0))) {
    if (used.has(bar) || !rules.includes(bar)) continue;
    const across = rest.filter((el) => middle(el) > bar.x0 - 0.1 * size && middle(el) < bar.x1 + 0.1 * size);
    // What stands clear of the bar by a white gap is not the fraction's (a limit under a "¾π").
    const reach = (list, side) => {
      let edge = bar.y;
      const kept = new Set(), first = new Set();
      for (const el of [...list].sort((p, q) => (side > 0 ? p.top - q.top : q.bottom - p.bottom))) {
        const [from, to] = side > 0 ? [edge, el.top] : [el.bottom, edge];
        // A sign much larger than the bar is wide is not in its fraction (the ∫ under a limit π⁄4).
        if (el.big && bar.x1 - bar.x0 < 2 * (el.x1 - el.x0)) break;
        // A bar of a fraction inside stands in the gap it makes.
        // (The print nearest the bar may stand off it more loosely, and its row with it.)
        const loose = !kept.size || [...kept].some((other) => other.base != null && el.base != null && Math.abs(other.base - el.base) < 0.3 * (el.size ?? size) && first.has(other));
        if (to - from > (loose ? 0.8 : 0.45) * (el.size ?? size) && !rules.some((other) => other !== bar && other.y > from - 1 && other.y < to + 1 && middle(el) > other.x0 - 1 && middle(el) < other.x1 + 1)) break;
        // A second row of print no smaller under the first, with no bar between, is not the fraction's (the 0 under a limit π⁄4).
        const row = [...kept].find((other) => !other.atom && !el.atom && other.base != null && el.base != null && el.size >= 0.9 * other.size && el.x0 < other.x1 + 1 && el.x1 > other.x0 - 1 && side * (el.base - other.base) > 0.8 * el.size);
        // (A power over the subscript of one letter is no second row: both stand against it, the letter's line between them.)
        const paired = row && [...kept].some((other) => !other.atom && other.size > 1.2 * el.size && /^\p{L}$/u.test(other.c) && other.x1 <= Math.min(el.x0, row.x0) + 0.15 * other.size && Math.min(el.x0, row.x0) - other.x1 < 0.3 * other.size &&
          other.base > Math.min(el.base, row.base) + 0.1 * other.size && other.base <= Math.max(el.base, row.base) + 0.01);
        if (row && !paired && !rules.some((other) => other !== bar && other.y > Math.min(row.base, el.base) - el.size && other.y < Math.max(row.base, el.base) && [el, row].some((part) => middle(part) > other.x0 - 1 && middle(part) < other.x1 + 1))) break;
        if (loose) first.add(el);
        kept.add(el);
        edge = side > 0 ? Math.max(edge, el.bottom) : Math.min(edge, el.top);
      }
      return kept;
    };
    const lower = reach(across.filter((el) => (el.top + el.bottom) / 2 > bar.y), 1), upper = reach(across.filter((el) => (el.top + el.bottom) / 2 <= bar.y), -1);
    const over = across.filter((el) => lower.has(el) || upper.has(el));
    const above = over.filter((el) => el.bottom <= bar.y + (el.atom ? 1.5 : 0.22 * el.size)), below = over.filter((el) => el.top >= bar.y - (el.atom ? 1.5 : 0.12 * el.size));
    if (above.length + below.length !== over.length) {
      // A rule through print: under a word it is an underline, and no part
      // of the maths; anything else is not read.
      if (over.every((el) => !el.atom && bar.y > el.base - 0.1 * el.size && bar.y < el.base + 0.35 * el.size)) continue;
      return null;
    }
    if (!above.length || !below.length) {
      // An underline or a rule on its own.
// (A bar with print close over and under it that it did not take is not read.)
      if (!over.length && across.some((el) => el.bottom <= bar.y + 1.5 && bar.y - el.bottom < 1.2 * size) && across.some((el) => el.top >= bar.y - 1.5 && el.top - bar.y < 1.2 * size)) return null;
            if (!over.length || (above.length && above.every((el) => bar.y - el.bottom < 0.5 * size))) continue;
      // A bar over one letter is its mean.
      if (below.length === 1 && !below[0].atom && /^\p{L}$/u.test(below[0].c) && bar.x1 - bar.x0 < 1.6 * size) { below[0].over = true; continue; }
      return null;
    }
    const inside = (list) => rules.filter((other) => other !== bar && list.some((el) => middle(el) > other.x0 - 1 && middle(el) < other.x1 + 1) && other.x0 >= bar.x0 - 1 && other.x1 <= bar.x1 + 1 &&
      (list === above ? other.y < bar.y - 1 : other.y > bar.y + 1));
    const [topRules, bottomRules] = [inside(above), inside(below)];
    [...topRules, ...bottomRules].forEach((other) => used.add(other));
    const top = math(above, topRules, []), bottom = math(below, bottomRules, []);
    if (top == null || bottom == null) return null;
    const scale = dominant([...above, ...below]) || size;
    atomOf([...above, ...below], { latex: "\\frac{" + top + "}{" + bottom + "}", fraction: true, size: scale, base: bar.y + 0.27 * scale, axis: bar.y });
    const atom = rest.at(-1);
    atom.x0 = Math.min(atom.x0, bar.x0); atom.x1 = Math.max(atom.x1, bar.x1);
  }
  return rest;
}

// The baseline of a line of glyphs and atoms: its full-size print's, else
// its first atom's.
function lineBase(els, size) {
  if (els.some((el) => !el.atom && !el.big && el.size >= 0.85 * size)) return baseline(els, size);
  const atom = els.find((el) => el.atom && el.base != null && !el.tall), tall = els.find((el) => el.tall);
  return atom ? atom.base : tall ? (tall.top + tall.bottom) / 2 + 0.25 * size : null;
}

// One line of elements as nodes on its baseline, each with what is raised
// and lowered against it. Null when an element is on no level.
function line(els) {
  if (!els.length) return [];
  // The line's size is its print's; beside a tall bracket alone, what the bracket holds.
  const size = Math.max(dominant(els.filter((el) => !el.tall)) || dominant(els), ...els.filter((el) => el.tall && el.inner).map((el) => el.inner));
  const base = lineBase(els, size);
  const nodes = [];
  let pending = null;
  const lower = [];
  // A summation sign takes what is set over and under it.
  const sums = els.filter((el) => !el.atom && /^[∑∏]$/u.test(el.c)), limits = new Map();
  for (const sum of sums) {
    const near = els.filter((el) => el !== sum && el.size < 0.85 * sum.size + 0.01 && middle(el) > sum.x0 - 0.7 * size && middle(el) < sum.x1 + 0.7 * size);
    const over = near.filter((el) => el.bottom <= sum.top + 0.35 * size), under = near.filter((el) => el.top >= sum.bottom - 0.45 * size);
    for (const el of [...over, ...under]) limits.set(el, sum);
    sum.limits = [over, under];
  }
  // A small figure or letter standing on the line, or just under it, is a
  // subscript set by its size (T₂ lowered a tenth of the line).
  // (Its size alone does not make it one: it stands against a letter, a figure or a bracket, never after a sign or a space.)
  // (Nor against print as small as itself: a formula in a smaller face, on the line.)
  const small = (el) => !el.atom && el.size < 0.8 * size && nodes.length > 0 && !pending?.el?.fraction &&
    (pending?.down.length > 0 || !(el.gap || el.x0 - (pending?.el?.x1 ?? Infinity) > 0.14 * size || (pending?.el && !pending.el.atom && pending.el.size < 1.1 * el.size))) &&
    (pending?.down.length > 0 || (pending?.el && (pending.el.atom || pending.el.big || /^[\p{L}\p{N})\]}|'′’‘]$/u.test(pending.el.c)))) && (/[\p{L}\p{N}([]/u.test(el.c) || pending?.down.length > 0);
  for (const el of [...els].sort((a, b) => a.x0 - b.x0)) {
    if (limits.has(el)) continue;
    // (An integral sign standing raised on the line is in a power: e^{−∫…}.)
    const big = el.tall || el.drawn || (el.big && !(el.size < 1.3 * size && base != null && pending && el.base < base - 0.25 * size)) || (!el.atom && /^[()[\]{}|+−–=×÷±]$/u.test(el.c) && el.size > 1.15 * size);
    const shift = big || base == null || el.base == null ? 0 : (el.base - base) / size;
    // A fraction is on the line when its bar is on the line's axis, whatever its size.
    const lift = el.axis != null && base != null ? (el.axis - (base - 0.26 * size)) / size : null;
    // A smaller bracketed group standing clear above the line is a power.
    const raised = el.tall && el.atom && pending && base != null && el.inner < 0.85 * size && el.bottom < base - 0.2 * size;
    // (Print of nearly the line's size set a little off its baseline is a formula in a smaller face, on the line: scripts are smaller.)
    let level = raised ? -1 : big ? 0 : lift != null ? (Math.abs(lift) < (el.size >= 0.85 * size ? Infinity : 0.2) ? 0 : Math.sign(lift)) : el.atom ? (Math.abs(shift) < (el.size >= 0.85 * size ? 0.3 : 0.12) ? 0 : Math.sign(shift)) : Math.abs(shift) < (el.size >= 0.85 * size ? 0.25 : 0.12) ? (small(el) && base != null ? 1 : 0) : Math.sign(shift);
    // (A fraction that opens the line is no script of anything, however small its print: it is on the line.)
    if (level && !pending && el.fraction && Math.abs(lift ?? 0) < 0.4) level = 0;
    // Smaller print set a little lower beside an enlarged formula and opening with a relation ("= 1") carries the
    // statement on: it stands on the line, and so does the print on its baseline after it.
    if (level && !el.atom && lower.some((y) => Math.abs(y - el.base) < 0.1 * size)) level = 0;
    if (level > 0 && !el.atom && /^[=<>≤≥⩽⩾≠≈]$/u.test(el.c) && el.size >= 0.7 * size && pending && !pending.down.length && (el.base - base) / size < 0.45) { lower.push(el.base); level = 0; }
    const scaled = level && !el.atom && el.size >= 0.95 * size && /^[()[\]{}|]$/.test(el.c);
    // (After a tall bracket the limits of an evaluation may be set as large as the line: [−1/x] from a to b.)
    const limit = pending?.el?.atom && pending.el.tall && /\\right\]$/.test(pending.el.latex ?? "");
    if (level && !scaled && !limit && !el.atom && !el.big && el.size >= 0.95 * size) return null;
    // (A root of the line's own size a whole line lower or higher is another line's: the next answer of a list.)
    if (level && el.atom && /^\\sqrt/.test(el.latex ?? "") && el.size >= 0.95 * size && Math.abs(shift) > 0.9) return null;
    // Words off the line at more than a script's size are another line's print (text beside an enlarged formula).
    if (level && !el.atom && el.size >= 0.75 * size && /\p{L}/u.test(el.c) && els.some((other) => other !== el && !other.atom && /\p{L}/u.test(other.c) && other.size === el.size &&
      Math.abs(other.base - el.base) < 0.5 && Math.min(Math.abs(other.x0 - el.x1), Math.abs(el.x0 - other.x1)) < 0.25 * el.size)) return null;
    if (!level || scaled) {
      nodes.push({ el, up: [], down: [] });
      pending = nodes.at(-1);
      continue;
    }
    // A script stands on no sign: after one it is set before what follows (= ³√…).
    // (So is a raised figure that stands clear of the print before it, tight before a C or P: the count of a selection.)
    const far = pending && level < 0 && !el.atom && /^\d$/.test(el.c) && !pending.up.length &&
      el.x0 - Math.max(pending.el?.x1 ?? pending.x, ...pending.down.map((other) => other.x1)) > 0.5 * size &&
      els.some((other) => !other.atom && /^[CP]$/.test(other.c) && other.size >= 0.85 * size && other.x0 - el.x1 > -0.5 && other.x0 - el.x1 < 0.8 * size);
    if (!pending || far || (pending.el && !pending.el.atom && !pending.up.length && !pending.down.length && /^[=+−–×÷±<>≤≥⩽⩾≠≈→⇒,;:/]$/u.test(pending.el.c))) { nodes.push({ el: null, up: [], down: [], x: el.x0 }); pending = nodes.at(-1); }
    // No script opens with a relation sign (smaller print set lower beside an enlarged formula is not its subscript).
    if (!el.atom && /^[=<>≤≥⩽⩾≠≈]$/u.test(el.c) && !(level < 0 ? pending.up : pending.down).length) return null;
    const reach = Math.max(pending.el?.x1 ?? pending.x, ...pending.up.map((other) => other.x1), ...pending.down.map((other) => other.x1));
    if (el.x0 - reach > 1.1 * size) return null;
    (level < 0 ? pending.up : pending.down).push(el);
  }
  // A limit centred under or over an integral sign may begin left of it: a lone sign there is the limit's (∫ from −r).
  nodes.forEach((node, index) => {
    const before = nodes[index - 1];
    if (node.el?.atom || node.el?.c !== "∫" || !before) return;
    for (const side of ["up", "down"])
      if (node[side].length && before[side].length === 1 && !before[side][0].atom && /^[−–-]$/u.test(before[side][0].c)) node[side].unshift(before[side].pop());
  });
  return nodes;
}

const escaped = (c) => symbols[c] ?? (plain.test(c) ? c : null);
// Letters printed together in one style: a function's name, a word, or
// letters of a product. Returns the runs as [start, end, kind, text].
function letterRuns(nodes, size) {
  const runs = [], lone = (node) => Boolean(node?.el && !node.el.atom && node.el.bold && /^\p{Lu}$/u.test(node.el.c));
  let start = null;
  const close = (end) => {
    if (start == null) return;
    const list = nodes.slice(start, end), text = list.map((node) => node.el.c).join(""), italic = list[0].el.italic;
    let kind = null;
    if ((!italic || /^(?:sin|cos|tan|sec|cot|cosec|log)$/.test(text)) && names.has(text)) kind = "name";
    else if (italic && /^their\p{L}{0,2}$/u.test(text)) kind = "their";
    // In capitals only the scheme's own words are words ("OR", "FT"); "SO" with a charge is a formula.
    else if (list.length > 1 && (italic ? italicWords : words).has(text.toLowerCase()) && (!/^\p{Lu}+$/u.test(text) || capitalWords.has(text))) kind = "word";
    else if (!italic && list.length > 1 && !list[0].el.bold) kind = /^\p{Lu}+$/u.test(text) && text.length <= 4 ? "label" : "word";
    // (Two or three bold capitals set together, in a line that raises one to a power, are a product of matrices: PD⁷.)
    else if (!italic && list.length > 1 && list[0].el.bold && !(/^\p{Lu}{2,3}$/u.test(text) && list.every((node) => node.el.bold) && nodes.some((node) => lone(node) && node.up.length))) kind = "word";
    // One letter set against a function's name is its factor (T sin 60).
    const factor = !italic && /^\p{L}(?:sin|cos|tan|sec|cot|cosec|log|ln|lg)$/u.test(text);
    if (factor) runs.push([start + 1, end, "name", text.slice(1)]);
    else if (kind) runs.push([start, end, kind, text]);
    start = null;
  };
  nodes.forEach((node, index) => {
    const el = node.el, letter = el && !el.atom && /^\p{L}$/u.test(el.c) && !/[\u0370-\u03ff]/u.test(el.c), before = nodes[index - 1];
    const joined = start != null && letter && before.el.italic === el.italic && before.el.bold === el.bold && !before.up.length && !before.down.length &&
      el.x0 - before.el.x1 < 0.14 * size && !el.gap;
    // A function's name set loosely is still its name ("co s").
    const loose = !joined && start != null && letter && !el.italic && !before.el.italic && !before.up.length && !before.down.length && el.x0 - before.el.x1 < 0.4 * size &&
      [...names].some((name) => name.length > 2 && name === nodes.slice(start, index).map((node) => node.el.c).join("") + el.c);
    if (!joined && !loose) close(index);
    if (letter && start == null) start = index;
  });
  close(nodes.length);
  return runs;
}

// Nodes as LaTeX. `runs` are the letter runs of these nodes; a word is set
// as text.
function render(nodes, size) {
  const runs = letterRuns(nodes, size);
  let out = "", count = 0, quoted = false;
  for (let index = 0; index < nodes.length; index++) {
    const node = nodes[index], el = node.el, run = runs.find(([start]) => start === index);
    let body;
    if (run) {
      const [start, end, kind, text] = run, last = nodes[end - 1];
      body = kind === "name" ? nameLatex(text) : kind === "their" ? "\\text{ their }" + text.slice(5) : kind === "label" ? "\\text{" + text + "}" :
        // A word with a power is a unit (ms⁻¹, cm²).
        ((last.up.length || last.down.length) && /^[A-Za-z]{1,4}$/.test(text)) || (nodes[start - 1] && !nodes[start - 1].el && end - start <= 2) ? "\\mathrm{" + text + "}" : "\\text{ " + text + " }";
      // A letter joined to a word by a hyphen ("y-intercept"): the hyphen is the word's, no minus.
      {
        const hyphen = nodes[start - 1], before = nodes[start - 2];
        if (body === "\\text{ " + text + " }" && /^\p{Ll}{3,}$/u.test(text) && hyphen?.el?.c === "-" && !hyphen.up.length && !hyphen.down.length && out.endsWith("-") &&
            before?.el && /^\p{L}$/u.test(before.el.c) && !before.up.length && !before.down.length && !hyphen.el.gap && !nodes[start].el.gap) {
          out = out.slice(0, -1);
          body = "\\text{-" + text + " }";
        }
      }
      count += end - start;
      index = end - 1;
      let scripts = scriptLatex(last);
      if (scripts == null) return null;
      // A raised figure or letter between a word and a letter with a subscript is that letter's (the n of ⁿC_r), never the word's.
      {
        const next = nodes[end];
        if (kind !== "name" && end - start >= 3 && last.up.length && !last.down.length && next?.el && !next.el.atom && /^\p{Lu}$/u.test(next.el.c) && next.down.length && !next.up.length) {
          body = "\\text{ " + text + " }";
          scripts = { latex: "{}" + scripts.latex, count: scripts.count };
        }
      }
      out += body + scripts.latex + (kind === "name" && scripts.latex ? " " : "");
      count += scripts.count;
      continue;
    }
    if (!el) body = "{}";
    else if (el.atom) { body = el.latex; count += el.count; }
    else {
      const sum = el.limits;
      body = escaped(el.c);
      // A raised dot set close between two figures is a decimal point (0⋅01).
      const digit = (other) => other?.el && !other.el.atom && /^\d$/.test(other.el.c);
      if (/^[⋅·]$/u.test(el.c) && digit(nodes[index - 1]) && digit(nodes[index + 1]) && !nodes[index - 1].up.length && !nodes[index - 1].down.length &&
        el.x0 - nodes[index - 1].el.x1 < 0.12 * size && nodes[index + 1].el.x0 - el.x1 < 0.12 * size) body = ".";
      if (body == null) return null;
      // A quote mark round a figure ('71314', the candidate's own value) is no prime: a prime follows a letter, a bracket or a prime.
      if (/^['\u2019\u2018]$/.test(el.c)) {
        const before = nodes[index - 1]?.el;
        // (The mark that closes an opened quote is a quote too, whatever stands before it.)
        if (quoted || !before || before.atom || !/^[\p{L})\]'\u2019\u2032]$/u.test(before.c) || /^\d$/.test(nodes[index + 1]?.el?.c ?? "")) { body = "\\text{" + (el.c === "\u2018" ? "`" : "'") + "}"; quoted = !quoted; }
      }
      if (el.bold && /^\p{L}$/u.test(el.c) && !/[\u0370-\u03ff]/u.test(el.c)) body = "\\mathbf{" + el.c + "}";
      // An upright unit letter straight after a figure (39 m, 0.0256 u, 10 °C), set off by a space, or where the line's
      // variables are italic or it has no other letter, is a unit: upright, set off by a thin space.
      {
        const before = nodes[index - 1], after = nodes[index + 1]?.el, others = nodes.filter((other) => other !== node && other.el && !other.el.atom && /^\p{L}$/u.test(other.el.c));
        if (!el.italic && !el.bold && /^[mgsNJWVAKCTFHLu\u03a9]$/u.test(el.c) && !node.up.length && !node.down.length && before?.el && !before.el.atom &&
            (/^\d$/.test(before.el.c) || before.el.c === "\u00b0") && !before.up.length && !before.down.length && !(after && !after.atom && /^[\p{L}\p{N}(]$/u.test(after.c)) &&
            (el.gap || !others.length || others.some((other) => other.el.italic))) body = (before.el.c === "\u00b0" ? "" : "\\,") + "\\mathrm{" + el.c + "}";
      }
      if (el.over) body = "\\bar{" + body + "}";
      if (el.dotted) body = (el.dotted > 1 ? "\\ddot{" : "\\dot{") + body + "}";
      if (el.hat) body = "\\hat{" + body + "}";
      count += el.count ?? 1;
      if (sum) {
        const [over, under] = sum.map((list) => (list.length ? math(list, [], []) : ""));
        if (over == null || under == null) return null;
        body = body.trim() + (under ? "_{" + under + "}" : "") + (over ? "^{" + over + "}" : "") + " ";
        count += sum.flat().reduce((n, other) => n + (other.count ?? 1), 0);
      }
    }
    const scripts = scriptLatex(node);
    if (scripts == null) return null;
    // A fraction's subscript is an evaluation's (x = …); numbers set before a symbol stand before a symbol.
    // Anything else of the kind is smaller print beside the maths, not a script.
    if (el?.fraction && node.down.length && !node.down.some((other) => other.c === "=")) return null;
    if (!el && scripts.latex) {
      const next = nodes[index + 1]?.el;
      if (!next || (!next.atom && !/[\p{L}\p{N}√∫∑(\[]/u.test(next.c)) || [...node.up, ...node.down].some((other) => !other.atom && /^[=<>]$/.test(other.c))) return null;
    }
    // A degree sign or a prime is already raised.
    // (Two numbers printed apart in one formula are a product, no longer number: 0.7 0.3⁹.)
    if (numberStarts(nodes, index, (node) => node.el?.x1 ?? node.x)) out += "\\;";
    out += (scripts.latex && /^\^\{\\circ\}$|^'$/.test(body) ? "{}" : "") + (scripts.latex && el?.fraction && node.down.length && !node.up.length && node.down.some((other) => other.c === "=") ? "\\left." + body + "\\right|" : scripts.latex && el?.atom && !el.tall && !el.root ? "{" + body + "}" : body) + scripts.latex;
    count += scripts.count;
  }
  // (A small raised "o" after a figure is the degree sign: 30°.)
  return { latex: out.replace(/ \}\\text\{ /g, " ").replace(/(\d)\^\{o\}/g, "$1^{\\circ}"), count };
}
function scriptLatex(node) {
  let latex = "", count = 0;
  for (const [mark, list] of [["_", node.down], ["^", node.up]]) {
    if (!list.length) continue;
    const inner = line(list), value = inner && render(inner, dominant(list));
    if (!value) return null;
    // A vector's arrow in a script is another line's print, not a script.
    if (/\\overrightarrow/.test(value.latex)) return null;
    // A raised "o" after a figure is a degree sign.
    const degree = mark === "^" && list.length === 1 && list[0].c === "o" && node.el && !node.el.atom && /^\d$/.test(node.el.c);
    latex += mark + "{" + (degree ? "\\circ" : value.latex.trim()) + "}";
    count += value.count;
  }
  return { latex, count };
}

// A region as LaTeX, every element read once. Null otherwise.
function math(els, bars, radicals) {
  if (!els.length) return null;
  const size = dominant(els), parts = structure(els, bars, radicals, size), nodes = parts && line(parts), value = nodes && render(nodes, size);
  const total = els.reduce((n, el) => n + (el.count ?? 1), 0);
  return value && value.count === total ? greekLatex(value.latex).replace(/\s+/g, " ").trim() : null;
}

// A row of plain numbers, some with a sign, as text; null for anything else. Two figures with white between them that
// is no thousands' space are two numbers; a sign standing nearer the figure after it than the one before is that number's.
const space = 0.14;
const plainFigure = (node) => node?.el && !node.el.atom && !node.up.length && !node.down.length && /^\d$/.test(node.el.c);
const whiteBefore = (list, index, rightOf) => (list[index].el?.x0 ?? list[index].x) - rightOf(list[index - 1]);
// Where a second number starts straight after a first ("0.7  0.3"): not at a thousands' space ("36 515").
function numberStarts(list, index, rightOf) {
  if (!plainFigure(list[index]) || !index || !plainFigure(list[index - 1])) return false;
  const size = list[index].el.size, white = whiteBefore(list, index, rightOf);
  if (white < space * size) return false;
  let end = index;
  while (plainFigure(list[end]) && (end === index || whiteBefore(list, end, rightOf) < space * size)) end++;
  return white >= 0.33 * size || end - index !== 3 || (list[end]?.el?.c === "." && plainFigure(list[end + 1]));
}
function numberRow(list, rightOf) {
  if (!list.every((node) => plainFigure(node) || (node.el && !node.el.atom && !node.up.length && !node.down.length && /^[.\u22c5\u00b7−–-]$/.test(node.el.c)))) return null;
  if (!list.some((node, index) => numberStarts(list, index, rightOf))) return null;
  let text = "";
  for (const [index, node] of list.entries()) {
    const sign = /^[−–-]$/.test(node.el.c), own = sign && index && plainFigure(list[index + 1]) && whiteBefore(list, index, rightOf) > whiteBefore(list, index + 1, rightOf) + 0.03 * node.el.size;
    if (sign && index && !own) return null;
    text += (own || numberStarts(list, index, rightOf) ? " " : "") + (/^[\u22c5\u00b7]$/.test(node.el.c) ? "." : node.el.c);
  }
  return text;
}

// Expressions printed side by side with a wide white between them are separate ("11/8 [−5/6]      3/8 + 1/6").
// Measured on 152 schemes, the white between two factors of one formula stays under 0.66 of the print's size; from
// 0.68 on it parts two expressions, but where the next piece carries the first on ("[= 2.999]", "(+ c)", "(or …)"),
// the first leads to it ("[y =]", "e²ˣ:"), or both are groups in braces that a mark is given for.
const wideWhite = 0.68;
// (A number alone before a letter or a vector is its factor, however loosely set: "…, ⅔ OQ".)
function factorOf(own, node) {
  const bare = (other) => (other?.el && !other.el.atom && !other.el.limits ? other.el.c : ""), from = own.findLastIndex((other) => /^[,;]$/.test(bare(other))) + 1;
  return own.slice(from).length > 0 && own.slice(from).every((other) => plainFigure(other) || bare(other) === "." || (other.el?.fraction && /^\\frac\{[\d.]+\}\{[\d.]+\}$/.test(other.el.latex))) &&
    (/^\p{L}$/u.test(bare(node)) || /^\\overrightarrow/.test(node.el?.atom ? node.el.latex : ""));
}
function statements(list, size, rightOf) {
  const bare = (node) => (node?.el && !node.el.atom && !node.el.limits ? node.el.c : ""), latex = (node) => (node?.el?.atom ? node.el.latex : ""),
    sign = (node) => /^[=+−–×÷±<>≤≥⩽⩾≠≈≡→⇒⇔∝∈]$/u.test(bare(node)),
    leads = /(?:[=:]|\\(?:Rightarrow|rightarrow)|\\text\{[^{}]*\}) ?$/, follows = /^ ?(?:[=+\-<>]|\\(?:pm|times|div|Rightarrow|approx|text\{))/;
  const opener = [], closes = new Map(), opens = new Map();
  list.forEach((node, index) => {
    if (/^[([{]$/.test(bare(node))) opener.push(index);
    else if (/^[)\]}]$/.test(bare(node)) && opener.length) { const from = opener.pop(); closes.set(from, index); opens.set(index, from); }
  });
  const parts = [[]];
  let depth = 0;
  list.forEach((node, index) => {
    const before = list[index - 1];
    const cut = () => {
      const white = whiteBefore(list, index, rightOf), a = bare(before), b = bare(node);
      // (A figure or a per cent straight before a number: no product is set so.)
      const least = numberStarts(list, index, rightOf) || (a === "%" && (node.el?.fraction || plainFigure(node))) ? 0.33 : wideWhite;
      if (white < least * size || /^[,;:/_^]$/.test(a) && !/^[_^]$/.test(a) || /^[,;:/_^.'′’…]$/.test(b) || sign(before)) return false;
      if (sign(node)) {
        // (An inequality set against its value and far from what stands before it opens the next entry of a row: "… °C      < 5.5 °C".)
        const next = list[index + 1];
        return Boolean(next) && /^[<>≤≥⩽⩾]$/u.test(b) && white > 2 * size && whiteBefore(list, index + 1, rightOf) < 0.5 * size;
      }
      if (factorOf(parts.at(-1), node) && white < 1.1 * size) return false;
      if (/^[∑∏∫√]$/u.test(a) || b === "{" || a === "}" || /^\\left\\\{/.test(latex(node)) || /\\right\\\}$/.test(latex(before))) return false;
      if (/^\\left[([]/.test(latex(node)) && follows.test(latex(node).replace(/^\\left[([]/, ""))) return false;
      if (/^[([]$/.test(b) && (sign(list[index + 1]) || !closes.has(index))) return false;
      if (/\\right[)\]]$/.test(latex(before)) && leads.test(latex(before).replace(/\\right[)\]]$/, ""))) return false;
      if (/^[)\]]$/.test(a) && opens.has(index - 1) && (sign(list[index - 2]) || leads.test(latex(list[index - 2])))) return false;
      return true;
    };
    if (index && (node.el?.wall > rightOf(before) - 1 || (!depth && cut()))) parts.push([]);
    parts.at(-1).push(node);
    depth += /^[([{]$/.test(bare(node)) ? 1 : /^[)\]}]$/.test(bare(node)) ? -1 : 0;
  });
  return parts;
}

// One band as runs of text and LaTeX. Words printed upright are prose; what
// stands between them is maths when it holds a relation, an operation, a
// script, a variable or built structure, and text when it is only numbers
// and punctuation.
export function readBand(band, size) {
  const parts = structure(band.els, band.bars, band.radicals, size), nodes = parts && line(parts);
  if (!nodes) return null;
  // A script after one of the scheme's words stands before what follows it ("or ¹²C₄").
  for (const [, end, kind, text] of letterRuns(nodes, size).reverse()) {
    const last = nodes[end - 1];
    if (kind !== "word" || !words.has(text.toLowerCase()) || !(last.up.length || last.down.length)) continue;
    nodes.splice(end, 0, { el: null, up: last.up, down: last.down, x: Math.min(...[...last.up, ...last.down].map((el) => el.x0)) });
    last.up = []; last.down = [];
  }
  const runs = letterRuns(nodes, size), prose = new Set();
  const reason = (node) => !node.el || node.el.atom || node.up.length || node.down.length || node.el.limits || node.el.over || node.el.dotted || reasons.test(node.el.c) ||
    (/^\p{L}$/u.test(node.el.c) && (node.el.italic || /[\u0370-\u03ff]/u.test(node.el.c)));
  const operand = (node) => !node.el || node.el.atom || /[\p{L}\p{N}]/u.test(node.el.c);
  // A mark's code in bold ("M1 for") is the sentence's.
  nodes.forEach((node, index) => {
    const el = node.el, plainNode = (other) => other?.el && !other.el.atom && !other.el.italic && !other.up.length && !other.down.length;
    if (!plainNode(node) || !el.bold || !/^[A-Z]$/.test(el.c) || plainNode(nodes[index - 1]) && /\p{L}/u.test(nodes[index - 1].el.c) && !nodes[index].el.gap) return;
    let end = index + 1;
    while (plainNode(nodes[end]) && /^\d$/.test(nodes[end].el.c) && !nodes[end].el.gap) end++;
    if (end > index + 1) for (let k = index; k < end; k++) prose.add(k);
  });
  for (const [start, end, kind] of runs) {
    if (kind === "name") continue;
    // A short name in capitals beside maths is part of it (OA = 2x cos θ).
    const before = nodes[start - 1], after = nodes[end];
    const beside = (node) => node && (node.el?.atom || (node.el && reasons.test(node.el.c)));
    if (kind === "label" && (beside(before) || beside(after) || nodes[end - 1].up.length || nodes[end - 1].down.length)) continue;
    // A symbol with figures set before it is a nuclide's (²³⁷Np).
    if (before && !before.el && (before.up.length || before.down.length) && end - start <= 2 && !nodes[start].el.gap) continue;
    // "their" qualifies the value after it, and stays with it.
    if (kind === "their" && after && !runs.some(([first, , other]) => first === end && other !== "name" && other !== "their")) continue;
    // A word with a script is a unit with its power (cm²): maths.
    if (nodes[end - 1].up.length || nodes[end - 1].down.length) continue;
    for (let index = start; index < end; index++) prose.add(index);
  }
  // Marks' codes set together in plain type after the maths ("… = 0 M0A0") are the sentence's.
  {
    const plainNode = (other) => other?.el && !other.el.atom && !other.el.italic && !other.up.length && !other.down.length;
    for (let index = 0; index < nodes.length; index++) {
      if (!plainNode(nodes[index]) || !/^[MABCE]$/.test(nodes[index].el.c) || !(index === 0 || nodes[index].el.gap)) continue;
      let end = index;
      while (plainNode(nodes[end]) && /^[MABCE]$/.test(nodes[end].el.c) && plainNode(nodes[end + 1]) && /^\d$/.test(nodes[end + 1].el.c) && !nodes[end + 1].el.gap && (end === index || !nodes[end].el.gap)) end += 2;
      if (end - index >= 4 && (!nodes[end] || nodes[end].el?.gap || (plainNode(nodes[end]) && /^[.,;)]$/.test(nodes[end].el.c)))) for (let k = index; k < end; k++) prose.add(k);
    }
    // A number and a colon after a word are its label ("Example 1: …").
    for (const [, end, kind] of runs) {
      if (kind !== "word" || !prose.has(end - 1)) continue;
      let at = end;
      while (plainNode(nodes[at]) && /^\d$/.test(nodes[at].el.c)) at++;
      if (at > end && plainNode(nodes[at]) && nodes[at].el.c === ":") for (let k = end; k <= at; k++) prose.add(k);
    }
  }
  const before = new Map();
  nodes.forEach((node, index) => before.set(node, nodes[index - 1]));
  const rightOf = (node) => Math.max(node.el?.x1 ?? node.x ?? -Infinity, ...node.up.map((el) => el.x1), ...node.down.map((el) => el.x1));
  const gapOf = (node) => Boolean(node.el?.gap) || (before.get(node) != null && (node.el?.x0 ?? node.x) - rightOf(before.get(node)) > 0.14 * size), text = (list) => list.map((node, index) => (index && gapOf(node) ? " " : "") + node.el.c).join("");
  // "e.g." and "i.e." are words.
  for (let index = 0; index + 3 < nodes.length; index++) {
    const four = nodes.slice(index, index + 4);
    if (four.every((node) => node.el && !node.el.atom && !node.up.length && !node.down.length && !node.el.italic) && /^(?:e\.g\.|i\.e\.)$/.test(four.map((node) => node.el.c).join("")))
      for (let k = 0; k < 4; k++) prose.add(index + k);
  }
  // A hyphen against a word is the word's, with the letter before it ("x-coordinate").
  nodes.forEach((node, index) => {
    if (node.el?.c !== "-" || node.el.atom || !prose.has(index + 1) || gapOf(nodes[index + 1])) return;
    prose.add(index);
    const letter = nodes[index - 1];
    if (letter?.el && !letter.el.atom && /^\p{L}$/u.test(letter.el.c) && !letter.up.length && !letter.down.length && !prose.has(index - 2)) prose.add(index - 1);
  });
  // Segments: prose words, and what stands between them.
  const segments = [];
  nodes.forEach((node, index) => {
    const kind = prose.has(index) ? "prose" : "other", last = segments.at(-1);
    if (last && last.kind === kind) last.nodes.push(node);
    else segments.push({ kind, nodes: [node] });
  });
  const pieces = [];
  let count = 0;
  // (A sign drawn as a picture is no printed character: it counts for none.)
  const inked = (list) => list.reduce((n, node) => n + (node.el?.count ?? 1), 0);
  const push = (piece, gap) => {
    const last = pieces.at(-1);
    if (piece.text != null && last?.text != null) last.text += (gap ? " " : "") + piece.text;
    else {
      // Text and maths stand apart, but for a bracket or a stop against the maths.
      if (last?.latex != null && piece.latex != null) pieces.push({ text: " " });
      else if (last?.text != null && (gap || !/[(\[]$/.test(last.text))) last.text = last.text.replace(/ ?$/, " ");
      else if (last?.latex != null && (gap || !/^[)\],.;:]/.test(piece.text))) piece.text = " " + piece.text;
      pieces.push(piece);
    }
  };
  for (const segment of segments) {
    if (segment.kind === "prose") { push({ text: text(segment.nodes) }, gapOf(segment.nodes[0])); count += inked(segment.nodes); continue; }
    // Punctuation and brackets around the maths that belong to the sentence.
    let list = segment.nodes, lead = [], tail = [];
    const mathy = list.some(reason) && list.some(operand);
    if (!mathy) {
      if (list.some((node) => !node.el || node.el.atom)) return null;
      push({ text: text(list) }, gapOf(list[0]));
      count += inked(list);
      continue;
    }
    // Brackets with no partner in the maths: at its ends they are the
    // sentence's, and where one closes words begun in the sentence
    // ("[Area APB =] ½…") the sentence runs up to it.
    const bare = (node) => node.el && !node.el.atom && !node.el.limits;
    const unmatched = (nodesList) => {
      const stack = [], lone = new Set();
      nodesList.forEach((node, index) => {
        if (!node.el || node.el.atom) return;
        const opens = "([{".indexOf(node.el.c), closes = ")]}".indexOf(node.el.c);
        if (opens >= 0 && node.el.c.length === 1) stack.push([opens, index]);
        else if (closes >= 0 && node.el.c.length === 1) {
          if (stack.length && stack.at(-1)[0] === closes) stack.pop();
          else lone.add(index);
        }
      });
      for (const [, index] of stack) lone.add(index);
      return lone;
    };
    const simple = (node) => bare(node) && !node.up.length && !node.down.length;
    for (let again = true; again && list.length > 1;) {
      again = false;
      const lone = unmatched(list), last = list.length - 1;
      if (simple(list[last]) && (/^[.,;:]$/.test(list[last].el.c) || lone.has(last))) { tail.unshift(list[last]); list = list.slice(0, -1); again = true; continue; }
      if (simple(list[0]) && (/^[.,;:]$/.test(list[0].el.c) || lone.has(0))) { lead.push(list[0]); list = list.slice(1); again = true; continue; }
      const closer = [...lone].find((index) => ")]}".includes(list[index].el.c) && list.slice(0, index + 1).every(simple));
      if (closer != null) { lead.push(...list.slice(0, closer + 1)); list = list.slice(closer + 1); again = true; continue; }
      const opener = [...lone].reverse().find((index) => "([{".includes(list[index].el.c) && list.slice(index).every(simple));
      if (opener != null) { tail.unshift(...list.slice(opener)); list = list.slice(0, opener); again = true; }
    }
    if (!(list.some(reason) && list.some(operand))) {
      if (list.some((node) => !simple(node))) return null;
      push({ text: text([...lead, ...list, ...tail]) }, gapOf(lead[0] ?? list[0]));
      count += inked([...lead, ...list, ...tail]);
      continue;
    }
    if (lead.length) { push({ text: text(lead) }, gapOf(lead[0])); count += inked(lead); }
    // A row of plain numbers ("0.9  0.4  0.5  −0.2") is a list, no product and no difference: text, each number apart.
    const numbers = numberRow(list, rightOf);
    if (numbers) {
      push({ text: numbers }, gapOf(list[0]));
      count += list.length;
      if (tail.length) { push({ text: text(tail) }, gapOf(tail[0])); count += tail.length; }
      continue;
    }
    // Two statements set well apart ("x = 0.25    d²y/dx² = 256") are read apart;
    // less far where the text's own space stands between two formulas.
    const relation = (node) => node.el && (node.el.atom ? node.el.tall && /[=<>]|\\(?:le|ge|neq|approx|equiv)/.test(node.el.latex) : /^[=<>≤≥⩽⩾≠≈≡]$/u.test(node.el.c));
    const apart = statements(list, size, rightOf).flatMap((whole) => {
      const parts = [[]];
      const sign = (node) => node.el && !node.el.atom && reasons.test(node.el.c);
      const comma = (node) => node.el && !node.el.atom && /^[,;]$/.test(node.el.c);
      let depth = 0;
      whole.forEach((node, index) => {
        const wide = index && !depth && (node.el?.x0 ?? node.x) - rightOf(whole[index - 1]) > (node.el?.spaced ? 0.25 : 0.33) * size && !sign(node) && !sign(whole[index - 1]) && !comma(node) && node.el?.c !== ":" && !comma(whole[index - 1]);
        // (What a colon names without a relation of its own stays with it: "H₀: μ = 0.3".)
        if (wide && !(whole[index - 1].el?.c === ":" && !parts.at(-1).some(relation)) && !factorOf(parts.at(-1), node)) parts.push([]);
        parts.at(-1).push(node);
        if (node.el && !node.el.atom) depth += "([{".includes(node.el.c) ? 1 : ")]}".includes(node.el.c) ? -1 : 0;
      });
      if (parts.every((part) => part.some(relation) && part.some(operand))) return parts;
      // A condition after an expression ("k(3x − 5)²  k ≠ 9"): one letter that is not some value.
      const last = parts.at(-1), condition = parts.length > 1 && /^\p{L}≠[−–-]?[\p{L}\d.]+$/u.test(last.map((node) => (node.el && !node.el.atom && !node.up.length && !node.down.length ? node.el.c : " ")).join(""));
      return condition ? [parts.slice(0, -1).flat(), last] : [whole];
    });
    for (const part of apart) {
      const value = render(part, size);
      if (!value) return null;
      count += value.count;
      push({ latex: greekLatex(value.latex).replace(/\s+/g, " ").trim() }, gapOf(part[0]));
    }
    if (tail.length) { push({ text: text(tail) }, gapOf(tail[0])); count += inked(tail); }
  }
  if (count !== band.els.reduce((n, el) => n + (el.count ?? 1), 0)) return null;
  return pieces;
}

// A radical sign drawn as a path: hook, steep rise and overbar, in reading
// coordinates. Returns { left, start, end, top, bottom } or null.
// The level rules one path draws, each stroke apart (two fraction bars may
// be one path), as [x0, y0, x1, y1] in reading coordinates.
export function drawnRules(path) {
  const box = path.visibleBox ?? path.bbox;
  if (!box || box[2] - box[0] <= 2) return [];
  const several = path.segments?.length && !path.segments.some(([op]) => !"MLZ".includes(op)) && path.segments.filter(([op]) => op === "M").length >= 2;
  // (One path may draw the rules of several levels, a mean's bar and two fractions' bars: each of its level strokes is a rule.)
  if (box[3] - box[1] > 1.5 && !(several && path.paint === "stroke")) return [];
  if (!several) return [box];
  const [a, b, c, d, e, f] = path.matrix ?? [1, 0, 0, 1, 0, 0], parts = [];
  for (const [op, x, y] of path.segments) {
    if (op === "Z") continue;
    if (op === "M") parts.push([]);
    parts.at(-1).push([a * x + c * y + e, b * x + d * y + f]);
  }
  const boxes = parts.filter((points) => points.length > 1).map((points) => [Math.min(...points.map(([px]) => px)), Math.min(...points.map(([, py]) => py)),
    Math.max(...points.map(([px]) => px)), Math.max(...points.map(([, py]) => py))]);
  // Strokes that leave the path's box are not in reading coordinates as read here: keep the box.
  if (box[3] - box[1] > 1.5) return boxes.length && boxes.every((part) => part[3] - part[1] <= 0.5 && part[0] >= box[0] - 1 && part[2] <= box[2] + 1 && part[1] >= box[1] - 1 && part[3] <= box[3] + 1) ? boxes.filter((part) => part[2] - part[0] > 2) : [];
  return boxes.length && boxes.every((part) => part[0] >= box[0] - 1 && part[2] <= box[2] + 1 && part[1] >= box[1] - 1 && part[3] <= box[3] + 1) ? boxes.filter((part) => part[2] - part[0] > 2) : [box];
}

export function drawnRadical(path) {
  if (!path.segments?.length || path.segments.some(([op]) => !"MLZ".includes(op)) || path.segments.filter(([op]) => op === "M").length !== 1) return null;
  const [a, b, c, d, e, f] = path.matrix ?? [1, 0, 0, 1, 0, 0],
    points = path.segments.filter(([op]) => op !== "Z").map(([, x, y]) => [a * x + c * y + e, b * x + d * y + f]);
  if (points.length < 4 || points.length > 16) return null;
  const xs = points.map(([x]) => x), ys = points.map(([, y]) => y),
    [x0, y0, x1, y1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], height = y1 - y0, band = Math.max(1.2, height * 0.12);
  if (height < 4 || x1 - x0 < height * 0.5) return null;
  const right = points.filter(([x]) => x >= x1 - 0.05);
  if (right.length > 2 || right.some(([, y]) => y > y0 + band)) return null;
  const start = Math.min(...points.filter(([, y]) => y <= y0 + band).map(([x]) => x)), foot = points.reduce((p, q) => (q[1] > p[1] ? q : p));
  if (!(foot[0] < start && x1 - start >= 2 && height >= 1.5 * (start - foot[0]))) return null;
  if (points.some(([x, y]) => x < foot[0] - 0.5 && y < y0 + height * 0.3)) return null;
  // Nothing but the hook, the rise and the bar: every point is left of the
  // bar's start or on the bar.
  if (points.some(([x, y]) => x > start + 0.6 && y > y0 + band)) return null;
  return { left: x0, start, end: x1, top: y0, bottom: y1 };
}
