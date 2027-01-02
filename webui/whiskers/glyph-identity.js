// Identify a glyph by what its embedded font program says it is, never by the
// subset font's name. Providers pass the font program bytes; this module only
// parses them. For a readable code the provider checks the drawing, not
// an inferred glyph name. Damaged text can also use the embedded name.
// A library assignment overrides the shipped reading of its own key.
import { digest } from "./catalogue.js";
import { nearby } from "./near.js";
import { symbolMtGlyphText, zapfDingbats } from "./glyph-names.js";
import outlines, { drawnArrows, drawnShapes } from "./glyph-outlines.js";
import { transformPoint, union } from "./geometry.js";

// Cambridge's in-house maths fonts (NewMathSymb and NewMathExtn, the older
// MathSymb and MathExtn) carry no usable Unicode, but their programs name
// every glyph: the names, not the codes, say what is printed. "thetaslant" is
// the italic θ ("Pislant" Π); a bracket name with a size suffix ("lparB",
// "lbrkT", "parenleftBig") is the bracket; whole-glyph roots, integrals and
// signs have fixed names ("mapsto" among them). Subset glyph IDs can change;
// names cannot.
const mathFonts = /^(?:New)?Math(?:Symb|Extn)$/;
const greekNames = {
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", zeta: "ζ", eta: "η", theta: "θ",
  iota: "ι", kappa: "κ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π", rho: "ρ", sigma: "σ",
  tau: "τ", upsilon: "υ", phi: "φ", chi: "χ", psi: "ψ", omega: "ω",
};
const mathSigns = {
  sum: "∑", degrees: "°", equivalent: "≡", textint: "∫", displayint: "∫", realset: "ℝ",
  root: "√", surd: "√", surdbb: "√", solidcircle: "•", zmath: "z", mapsto: "↦",
};
const mathBrackets = { lpar: "(", rpar: ")", lbrk: "[", rbrk: "]", lbra: "{", rbra: "}", vert: "|" };
function mathName(font, name) {
  if (!mathFonts.test(font) || !name) return null;
  if (Object.hasOwn(mathSigns, name)) return mathSigns[name];
  const greek = /^([a-z]+)slant$/i.exec(name)?.[1];
  if (greek && Object.hasOwn(greekNames, greek.toLowerCase())) {
    const letter = greekNames[greek.toLowerCase()];
    return greek[0] === greek[0].toUpperCase() ? letter.toUpperCase() : letter;
  }
  const bracket = /^(lpar|rpar|lbrk|rbrk|lbra|rbra|vert)(?:b|B|bb|BB|BBB|T|TT)?$/.exec(name)?.[1] ??
    { left: "lpar", right: "rpar" }[/^paren(left|right)(?:big|Big|bigg|Bigg)$/.exec(name)?.[1]] ??
    { left: "lbrk", right: "rbrk" }[/^bracket(left|right)(?:big|Big|bigg|Bigg)$/.exec(name)?.[1]] ??
    { left: "lbra", right: "rbra" }[/^brace(left|right)(?:big|Big|bigg|Bigg)$/.exec(name)?.[1]];
  // (The older fonts name their enlarged signs as TeX does: "radicalBig".)
  if (/^radical(?:big|Big|bigg|Bigg)$/.test(name)) return "√";
  return bracket ? mathBrackets[bracket] : null;
}

// Fonts whose glyphs are all Symbol characters, so that a Latin letter from
// their encoding or ToUnicode is never what they print (glyph-names.js).
export const symbolFonts = new Set(["SymbolMT"]);

// Text a reader cannot show: controls, private use, replacement character.
export const undecodable = (text) =>
  text == null || /[\p{Cc}\p{Co}\uFFFD]/u.test(text);

const card = (bytes, at, size) => {
  let value = 0;
  for (let i = 0; i < size; i++) value = value * 256 + bytes[at + i];
  return value;
};

// CFF INDEX: [count, offSize, offsets..., data]. Returns item ranges and end.
function cffIndex(bytes, at) {
  const count = card(bytes, at, 2);
  if (!count) return { items: [], end: at + 2 };
  const size = bytes[at + 2],
    offsets = [];
  for (let i = 0; i <= count; i++)
    offsets.push(card(bytes, at + 3 + i * size, size));
  const base = at + 2 + (count + 1) * size;
  return {
    items: offsets
      .slice(0, -1)
      .map((offset, i) => [base + offset, base + offsets[i + 1]]),
    end: base + offsets[count],
  };
}

function cffDict(bytes, [start, end]) {
  const dict = new Map();
  let operands = [];
  for (let at = start; at < end; ) {
    const b0 = bytes[at];
    if (b0 <= 21) {
      const op = b0 === 12 ? 1200 + bytes[at + 1] : b0;
      at += b0 === 12 ? 2 : 1;
      dict.set(op, operands);
      operands = [];
    } else if (b0 === 28) {
      operands.push(((card(bytes, at + 1, 2) << 16) >> 16));
      at += 3;
    } else if (b0 === 29) {
      operands.push(card(bytes, at + 1, 4) | 0);
      at += 5;
    } else if (b0 === 30) {
      // Real number: skip nibbles to the terminator; only integers are used.
      at++;
      while (at < end && (bytes[at] & 0x0f) !== 0x0f && bytes[at] >> 4 !== 0x0f)
        at++;
      at++;
      operands.push(NaN);
    } else if (b0 >= 32 && b0 <= 246) {
      operands.push(b0 - 139);
      at++;
    } else if (b0 >= 247 && b0 <= 250) {
      operands.push((b0 - 247) * 256 + bytes[at + 1] + 108);
      at += 2;
    } else if (b0 >= 251 && b0 <= 254) {
      operands.push(-(b0 - 251) * 256 - bytes[at + 1] - 108);
      at += 2;
    } else at++;
  }
  return dict;
}

// Glyph names from a name-keyed CFF charset. Standard strings (SID < 391) are
// names MuPDF already resolves through the Adobe Glyph List, so only custom
// names are returned. CID-keyed fonts have no glyph names.
function cffNames(bytes) {
  const header = bytes[2];
  const names = cffIndex(bytes, header);
  const top = cffIndex(bytes, names.end);
  const strings = cffIndex(bytes, top.end);
  if (!top.items.length) return null;
  const dict = cffDict(bytes, top.items[0]);
  if (dict.has(1230)) return null;
  const charset = dict.get(15)?.[0] ?? 0,
    charStrings = dict.get(17)?.[0];
  if (charStrings == null || charset <= 2) return null;
  const glyphs = card(bytes, charStrings, 2),
    sids = [0];
  const format = bytes[charset];
  let at = charset + 1;
  if (format === 0)
    for (let gid = 1; gid < glyphs; gid++, at += 2)
      sids.push(card(bytes, at, 2));
  else if (format === 1 || format === 2) {
    const width = format === 1 ? 1 : 2;
    while (sids.length < glyphs) {
      const first = card(bytes, at, 2),
        left = card(bytes, at + 2, width);
      at += 2 + width;
      for (let i = 0; i <= left && sids.length < glyphs; i++)
        sids.push(first + i);
    }
  } else return null;
  const decoder = new TextDecoder("latin1");
  return (gid) => {
    const sid = sids[gid];
    const range = sid >= 391 ? strings.items[sid - 391] : null;
    return range ? decoder.decode(bytes.subarray(...range)) : null;
  };
}

// Glyph outlines from Type 2 charstrings, with local and global subroutines
// resolved; a CID-keyed font selects each glyph's local subroutines through
// FDSelect. Returns gid -> { kind: "cff", ends, on, points } (absolute font
// units, cubic control points off-curve) or null. Hints and widths are dropped.
function cffOutlines(bytes) {
  const names = cffIndex(bytes, bytes[2]);
  const top = cffIndex(bytes, names.end);
  const strings = cffIndex(bytes, top.end);
  const globals = cffIndex(bytes, strings.end).items;
  if (!top.items.length) return null;
  const dict = cffDict(bytes, top.items[0]);
  const charStrings = dict.get(17)?.[0];
  if (charStrings == null) return null;
  const glyphs = cffIndex(bytes, charStrings).items;
  const subroutines = (entry) => {
    if (!entry) return [];
    const [size, offset] = entry,
      local = cffDict(bytes, [offset, offset + size]).get(19)?.[0];
    return local == null ? [] : cffIndex(bytes, offset + local).items;
  };
  let localsFor, glyphOf = (gid) => gid;
  if (dict.has(1230)) {
    // A subset keyed by character ids names its glyphs by those ids: its
    // charset says which outline each one is.
    const charset = dict.get(15)?.[0] ?? 0, ids = new Map([[0, 0]]);
    if (charset > 2) {
      const format = bytes[charset];
      for (let gid = 1, at = charset + 1; gid < glyphs.length; ) {
        const first = card(bytes, at, 2), more = format === 0 ? 0 : card(bytes, at + 2, format);
        for (let k = 0; k <= more && gid < glyphs.length; k++) ids.set(first + k, gid++);
        at += 2 + format;
      }
      glyphOf = (id) => ids.get(id) ?? glyphs.length;
    }
    const fonts = cffIndex(bytes, dict.get(1236)[0]).items.map((range) =>
      subroutines(cffDict(bytes, range).get(18)),
    );
    const select = dict.get(1237)[0],
      format = bytes[select];
    const fontOf = (gid) => {
      if (format === 0) return bytes[select + 1 + gid];
      if (format === 3)
        for (let i = 0, at = select + 3; i < card(bytes, select + 1, 2); i++, at += 3)
          if (gid >= card(bytes, at, 2) && gid < card(bytes, at + 3, 2)) return bytes[at + 2];
      return 0;
    };
    localsFor = (gid) => fonts[fontOf(gid)] ?? [];
  } else {
    const locals = subroutines(dict.get(18));
    localsFor = () => locals;
  }
  return (id) => {
    const gid = glyphOf(id);
    return gid < glyphs.length ? charstring(bytes, glyphs[gid], localsFor(gid), globals) : null;
  };
}

const subroutineBias = (count) => (count < 1240 ? 107 : count < 33900 ? 1131 : 32768);

function charstring(bytes, range, locals, globals) {
  const ends = [], on = [], points = [];
  let x = 0, y = 0, stems = 0, stack = [], open = false, done = false, depth = 0;
  const close = () => open && ends.push(points.length - 1);
  const move = (dx, dy) => {
    close();
    x += dx;
    y += dy;
    points.push([x, y]);
    on.push(1);
    open = true;
  };
  const line = (dx, dy) => {
    x += dx;
    y += dy;
    points.push([x, y]);
    on.push(1);
  };
  const curve = (a, b, c, d, e, f) => {
    const x1 = x + a, y1 = y + b, x2 = x1 + c, y2 = y1 + d;
    x = x2 + e;
    y = y2 + f;
    points.push([x1, y1], [x2, y2], [x, y]);
    on.push(0, 0, 1);
  };
  // The first stack-clearing operator may carry the advance width first.
  const hints = () => {
    if (stack.length % 2) stack.shift();
    stems += stack.length / 2;
  };
  const run = ([start, end]) => {
    if (++depth > 10) throw new Error("Charstring subroutines nest too deeply.");
    for (let at = start; at < end && !done; ) {
      const b0 = bytes[at];
      if (b0 >= 32 && b0 <= 246) { stack.push(b0 - 139); at++; continue; }
      if (b0 >= 247 && b0 <= 250) { stack.push((b0 - 247) * 256 + bytes[at + 1] + 108); at += 2; continue; }
      if (b0 >= 251 && b0 <= 254) { stack.push(-(b0 - 251) * 256 - bytes[at + 1] - 108); at += 2; continue; }
      if (b0 === 28) { stack.push((card(bytes, at + 1, 2) << 16) >> 16); at += 3; continue; }
      if (b0 === 255) { stack.push((card(bytes, at + 1, 4) | 0) / 65536); at += 5; continue; }
      at++;
      const s = stack;
      switch (b0) {
        case 1: case 3: case 18: case 23: // hstem vstem hstemhm vstemhm
          hints();
          break;
        case 19: case 20: // hintmask cntrmask: implicit vstems, then the mask bytes
          hints();
          at += Math.ceil(stems / 8);
          break;
        case 21: if (s.length > 2) s.shift(); move(s[0], s[1]); break;
        case 22: if (s.length > 1) s.shift(); move(s[0], 0); break;
        case 4: if (s.length > 1) s.shift(); move(0, s[0]); break;
        case 5: for (let i = 0; i + 1 < s.length; i += 2) line(s[i], s[i + 1]); break;
        case 6: case 7: {
          let horizontal = b0 === 6;
          for (const v of s) { horizontal ? line(v, 0) : line(0, v); horizontal = !horizontal; }
          break;
        }
        case 8: for (let i = 0; i + 5 < s.length; i += 6) curve(...s.slice(i, i + 6)); break;
        case 24: { // rcurveline
          let i = 0;
          for (; i + 7 < s.length; i += 6) curve(...s.slice(i, i + 6));
          line(s[i], s[i + 1]);
          break;
        }
        case 25: { // rlinecurve
          let i = 0;
          for (; i + 7 < s.length; i += 2) line(s[i], s[i + 1]);
          curve(...s.slice(i, i + 6));
          break;
        }
        case 26: { // vvcurveto
          let i = 0, dx = s.length % 2 ? s[i++] : 0;
          for (; i + 3 < s.length; i += 4, dx = 0) curve(dx, s[i], s[i + 1], s[i + 2], 0, s[i + 3]);
          break;
        }
        case 27: { // hhcurveto
          let i = 0, dy = s.length % 2 ? s[i++] : 0;
          for (; i + 3 < s.length; i += 4, dy = 0) curve(s[i], dy, s[i + 1], s[i + 2], s[i + 3], 0);
          break;
        }
        case 30: case 31: { // vhcurveto hvcurveto
          let horizontal = b0 === 31;
          for (let i = 0; i + 3 < s.length; horizontal = !horizontal) {
            const last = s.length - i === 5 ? s[i + 4] : 0;
            if (horizontal) curve(s[i], 0, s[i + 1], s[i + 2], last, s[i + 3]);
            else curve(0, s[i], s[i + 1], s[i + 2], s[i + 3], last);
            i += s.length - i === 5 ? 5 : 4;
          }
          break;
        }
        case 10: case 29: { // callsubr callgsubr
          const table = b0 === 10 ? locals : globals,
            index = stack.pop() + subroutineBias(table.length);
          if (!table[index]) throw new Error("Missing charstring subroutine.");
          run(table[index]);
          continue;
        }
        case 11: depth--; return; // return
        case 14: done = true; break; // endchar (a seac accent is not followed)
        case 12: {
          const op = bytes[at++];
          if (op === 35) { curve(...s.slice(0, 6)); curve(...s.slice(6, 12)); } // flex
          else if (op === 34) { curve(s[0], 0, s[1], s[2], s[3], 0); curve(s[4], 0, s[5], -s[2], s[6], 0); } // hflex
          else if (op === 36) { curve(s[0], s[1], s[2], s[3], s[4], 0); curve(s[5], 0, s[6], s[7], s[8], -(s[1] + s[3] + s[7])); } // hflex1
          else if (op === 37) { // flex1
            const dx = s[0] + s[2] + s[4] + s[6] + s[8], dy = s[1] + s[3] + s[5] + s[7] + s[9];
            curve(...s.slice(0, 6));
            Math.abs(dx) > Math.abs(dy) ? curve(s[6], s[7], s[8], s[9], s[10], -dy) : curve(s[6], s[7], s[8], s[9], -dx, s[10]);
          } else throw new Error("Unsupported charstring operator 12 " + op + ".");
          break;
        }
        default:
          throw new Error("Unsupported charstring operator " + b0 + ".");
      }
      stack = [];
    }
    depth--;
  };
  run(range);
  close();
  return points.length ? { kind: "cff", ends, on, points } : { empty: true };
}

function sfntTables(bytes) {
  const count = card(bytes, 4, 2),
    tables = {};
  for (let i = 0; i < count; i++) {
    const at = 12 + i * 16;
    tables[String.fromCharCode(...bytes.subarray(at, at + 4))] = [
      card(bytes, at + 8, 4),
      card(bytes, at + 12, 4),
    ];
  }
  return tables;
}

// Custom names from a format 2 'post' table (indices below 258 are the
// standard Macintosh names, which MuPDF already resolves).
function postNames(bytes, [at]) {
  if (card(bytes, at, 4) !== 0x20000) return null;
  const glyphs = card(bytes, at + 32, 2),
    indices = [];
  for (let i = 0; i < glyphs; i++) indices.push(card(bytes, at + 34 + i * 2, 2));
  const custom = [],
    decoder = new TextDecoder("latin1");
  for (let p = at + 34 + glyphs * 2; p < bytes.length && custom.length < 65536; ) {
    const length = bytes[p];
    custom.push(decoder.decode(bytes.subarray(p + 1, p + 1 + length)));
    p += 1 + length;
  }
  return (gid) =>
    indices[gid] >= 258 ? (custom[indices[gid] - 258] ?? null) : null;
}

// Simple TrueType glyph outline in font units: contour ends, on-curve flags
// and absolute points. A composite glyph (an accented letter; Wingdings 3's →,
// its ← mirrored) is the outline of its parts, each scaled and moved into
// place; null where a part is placed by matching points or cannot be read.
function trueTypeOutline(bytes, tables, gid, depth = 0) {
  const { head, loca, glyf } = tables;
  if (!head || !loca || !glyf) return null;
  const long = card(bytes, head[0] + 50, 2) === 1;
  const offset = (index) =>
    long
      ? card(bytes, loca[0] + index * 4, 4)
      : card(bytes, loca[0] + index * 2, 2) * 2;
  const start = glyf[0] + offset(gid),
    end = glyf[0] + offset(gid + 1);
  if (end <= start) return { empty: true };
  const contours = (card(bytes, start, 2) << 16) >> 16;
  if (contours < 0) return depth < 5 ? compositeOutline(bytes, tables, start + 10, depth) : null;
  const ends = [];
  for (let i = 0; i < contours; i++) ends.push(card(bytes, start + 10 + i * 2, 2));
  const points = contours ? ends.at(-1) + 1 : 0;
  let at = start + 10 + contours * 2;
  at += 2 + card(bytes, at, 2);
  const flags = [];
  while (flags.length < points) {
    const flag = bytes[at++];
    flags.push(flag);
    if (flag & 8) for (let n = bytes[at++]; n > 0; n--) flags.push(flag);
  }
  const axis = (short, same) => {
    const values = [];
    let value = 0;
    for (const flag of flags) {
      if (flag & short) {
        const delta = bytes[at++];
        value += flag & same ? delta : -delta;
      } else if (!(flag & same)) {
        value += (card(bytes, at, 2) << 16) >> 16;
        at += 2;
      }
      values.push(value);
    }
    return values;
  };
  const xs = axis(2, 16),
    ys = axis(4, 32);
  return {
    unitsPerEm: card(bytes, head[0] + 18, 2),
    ends,
    on: flags.map((flag) => flag & 1),
    points: xs.map((x, i) => [x, ys[i]]),
  };
}

function compositeOutline(bytes, tables, at, depth) {
  const whole = { unitsPerEm: card(bytes, tables.head[0] + 18, 2), ends: [], on: [], points: [] };
  const signed = (length) => {
    const value = card(bytes, at, length);
    at += length;
    return length === 1 ? (value << 24) >> 24 : (value << 16) >> 16;
  };
  for (let more = true; more; ) {
    const flags = card(bytes, at, 2), part = trueTypeOutline(bytes, tables, card(bytes, at + 2, 2), depth + 1);
    at += 4;
    // Offsets (0x2), not matched points, and not themselves scaled (0x800).
    if (!part || !(flags & 0x2) || flags & 0x800) return null;
    const dx = signed(flags & 0x1 ? 2 : 1), dy = signed(flags & 0x1 ? 2 : 1), scale = () => signed(2) / 16384;
    let a = 1, b = 0, c = 0, d = 1;
    if (flags & 0x8) a = d = scale();
    else if (flags & 0x40) { a = scale(); d = scale(); }
    else if (flags & 0x80) { a = scale(); b = scale(); c = scale(); d = scale(); }
    if (!part.empty) {
      whole.ends.push(...part.ends.map((end) => end + whole.points.length));
      whole.on.push(...part.on);
      whole.points.push(...part.points.map(([x, y]) => [a * x + c * y + dx, b * x + d * y + dy]));
    }
    more = Boolean(flags & 0x20);
  }
  return whole.points.length ? whole : { empty: true };
}

// Exact fingerprint of a normalised outline, independent of font name, glyph
// ID and character code. Units per em are included; nothing is rounded.
// CFF outlines (cubic, units per em not read) are tagged so they never share a
// fingerprint with a TrueType one; TrueType fingerprints are unchanged.
export function outlineFingerprint(outline) {
  const shape = [outline.unitsPerEm, outline.ends, outline.on, outline.points];
  return digest(
    new TextEncoder().encode(JSON.stringify(outline.kind === "cff" ? ["cff", ...shape.slice(1)] : shape)),
  );
}

// Whether an outline is drawn italic, from the steep edges of its control
// polygon (each spanning 15% or more of the glyph's height, leaning less than
// 0.7 of it). Upright faces have vertical stems, or diagonals that lean both
// ways and cancel; italic stems all lean right by tan 12–16° (0.2–0.3). A
// letter is italic when its edges lean 0.12 or more on height-weighted
// average, or when none is vertical and they lean 0.05 or more (italic A, V,
// λ), or most of their length leans 0.15–0.35 (italic k, K, N, R, whose
// diagonals pull the average back). An upright π leans 0.09 but keeps a
// vertical edge. Null when no edge is steep enough to tell (dots, dashes).
// A round letter (C, e, o, s) has no stems, and even its italic keeps
// vertical tangents at its sides; its whole contour leans instead: x varies
// with y by 0.08 or more (length-weighted regression), against ±0.03 upright.
// A crossed letter (x, X) has diagonals that cancel, an upright Z or z leans
// by its diagonal ("zigzag": its edges never tell), and a y's tail reaches
// left at its foot. Their whole outline leans instead: its top tenth starts
// and ends 0.1 of its height or more right of its bottom tenth (only starts,
// for a y), against at most 0.11 and 0.04 upright.
// shape: "round", "crossed", "zigzag" or "tailed".
export function outlineItalic({ ends, points }, shape = null) {
  const ys = points.map((point) => point[1]),
    low = Math.min(...ys),
    height = Math.max(...ys) - low;
  if (!(height > 0)) return null;
  if (shape === "crossed" || shape === "zigzag" || shape === "tailed") {
    const band = (top) => points.filter(([, y]) => (top ? y >= low + height * 0.9 : y <= low + height * 0.1)).map(([x]) => x),
      head = band(true), foot = band(false);
    if (Math.min(...head) - Math.min(...foot) >= height * 0.1 &&
        (shape === "tailed" || Math.max(...head) - Math.max(...foot) >= height * 0.1)) return true;
    if (shape === "zigzag") return null;
  }
  if (shape === "round") {
    const pieces = [];
    let start = 0;
    for (const end of ends) {
      for (let i = start; i <= end; i++) {
        const [x0, y0] = points[i], [x1, y1] = points[i === end ? start : i + 1];
        pieces.push([(x0 + x1) / 2, (y0 + y1) / 2, Math.hypot(x1 - x0, y1 - y0)]);
      }
      start = end + 1;
    }
    const total = pieces.reduce((sum, [, , w]) => sum + w, 0);
    if (!total) return null;
    const mx = pieces.reduce((sum, [x, , w]) => sum + x * w, 0) / total,
      my = pieces.reduce((sum, [, y, w]) => sum + y * w, 0) / total;
    let xy = 0, yy = 0;
    for (const [x, y, w] of pieces) {
      xy += w * (x - mx) * (y - my);
      yy += w * (y - my) ** 2;
    }
    return yy ? xy / yy >= 0.08 : null;
  }
  let sum = 0, weight = 0, vertical = 0, leaning = 0, start = 0;
  for (const end of ends) {
    for (let i = start; i <= end; i++) {
      const [x0, y0] = points[i], [x1, y1] = points[i === end ? start : i + 1];
      const dy = Math.abs(y1 - y0), slope = (x1 - x0) / (y1 - y0);
      if (dy < height * 0.15 || Math.abs(slope) > 0.7) continue;
      sum += slope * dy;
      weight += dy;
      if (Math.abs(slope) < 0.02) vertical += dy;
      if (slope >= 0.15 && slope <= 0.35) leaning += dy;
    }
    start = end + 1;
  }
  if (!weight) return null;
  const mean = sum / weight;
  return mean >= 0.12 || (vertical < weight * 0.05 && (mean >= 0.05 || leaning >= weight * 0.6));
}

// The key a person's reading of a glyph is stored under: its exact outline
// when one is known, otherwise its glyph name within the named font. Subset
// prefixes are removed by the caller; one key decodes the glyph in every paper.
export function assignmentKey({ fingerprint = null, font = "", name = null }) {
  if (fingerprint) return "outline:" + fingerprint;
  return name && font ? "name:" + font + "/" + name : null;
}

// The reviewed shipped reading of an assignment key, or null: what identify
// applies when no library assignment overrides it.
// Drawn shapes ("path:" keys, readDrawnGlyphs) are shipped-only.
export const shippedReading = (key) =>
  key?.startsWith("outline:") ? outlines[key.slice(8)] ?? null
    : key?.startsWith("path:") ? outlines[key] ?? null : null;

// The reviewed shapes of converted equation objects (placeDrawnWords). A run
// records what each was read as in its word ("o" crossed by a bar is ⦵), which
// is no reading of the key alone; a change of theirs is a glyphs revision.
const drawnShapeKeys = new Set(drawnShapes.map(({ key }) => key));
export const drawnShapeKey = (key) => drawnShapeKeys.has(key) && !Object.hasOwn(outlines, key);

// Unicode for a glyph name: uniXXXX, uXXXX[XX] or an ITC Zapf Dingbats name.
// Zapf names (a1...a191) are trusted only in fonts flagged symbolic, because
// some producers name ordinary glyphs "a" plus their character code.
const pieceNames = {
  parenlefttp: "⎛", parenleftex: "⎜", parenleftbt: "⎝", parenrighttp: "⎞", parenrightex: "⎟", parenrightbt: "⎠",
  bracketlefttp: "⎡", bracketleftex: "⎢", bracketleftbt: "⎣", bracketrighttp: "⎤", bracketrightex: "⎥", bracketrightbt: "⎦",
  bracelefttp: "⎧", braceleftmid: "⎨", braceleftbt: "⎩", bracerighttp: "⎫", bracerightmid: "⎬", bracerightbt: "⎭", braceex: "⎪",
};
// Microsoft's own glyph names in Wingdings and Arial. PDF software redraws the
// outlines when it converts these fonts, so one tick has many fingerprints, but
// the name stays. Each name below was compared with the printed sign for every
// shape stored under it (29 shapes, 2 January 2027); add one only after that.
// "elipsis" is Arial's spelling; it prints the dots around a numbered gap.
const windowsNames = {
  checkbld: "✓", xmark: "✗", xmarkbld: "✗", elipsis: "…",
  a2right: "→", b2right: "→", c2right: "→", barb2right: "→", barb2left: "←", bright: "⇨",
  onesansinv: "➊", twosansinv: "➋", threesansinv: "➌", foursansinv: "➍",
  fivesansinv: "➎", sixsansinv: "➏", sevensansinv: "➐", eightsansinv: "➑",
};
export function glyphNameText(name, symbolic) {
  if (!name) return null;
  const base = name.split(".")[0];
  // Adobe's names of the pieces of a tall bracket (Symbol's, kept by the
  // older maths fonts and by Word's subsets, whose codes are private use).
  if (Object.hasOwn(pieceNames, base)) return pieceNames[base];
  if (Object.hasOwn(windowsNames, base)) return windowsNames[base];
  let match = /^uni([0-9A-F]{4})$/.exec(base) ?? /^u([0-9A-F]{4,6})$/.exec(base);
  const code = match
    ? Number.parseInt(match[1], 16)
    : symbolic
      ? zapfDingbats[base]
      : undefined;
  if (code == null || code > 0x10ffff) return null;
  const text = String.fromCodePoint(code);
  return undecodable(text) ? null : text;
}

/**
 * Read an embedded font program once. kind: "cff", "truetype" or "opentype";
 * symbolic: the descriptor's Symbolic flag. identify(gid) resolves to
 * { text, rule } when a glyph is identified, otherwise { text: null, reason },
 * with the outline fingerprint whenever one exists.
 */
export function fontProgram({ kind, bytes, symbolic }, fingerprintStats = null) {
  let names = null,
    tables = null,
    charstrings = null;
  try {
    if (kind === "opentype") {
      tables = sfntTables(bytes);
      if (tables["CFF "])
        return fontProgram({
          kind: "cff",
          bytes: bytes.subarray(
            tables["CFF "][0],
            tables["CFF "][0] + tables["CFF "][1],
          ),
          symbolic,
        }, fingerprintStats);
      kind = "truetype";
    }
    if (kind === "cff") {
      names = cffNames(bytes);
      try {
        charstrings = cffOutlines(bytes);
      } catch {}
    } else if (kind === "truetype") {
      tables ??= sfntTables(bytes);
      if (tables.post) names = postNames(bytes, tables.post);
    } else return { identify: async () => ({ text: null, reason: "no readable font program" }) };
  } catch {
    return { identify: async () => ({ text: null, reason: "unreadable font program" }) };
  }
  function readOutline(gid) {
    try {
      return kind === "truetype" ? trueTypeOutline(bytes, tables, gid) : charstrings?.(gid) ?? null;
    } catch {
      return null;
    }
  }
  // One reader per embedded program, never shared by name. Keep only the
  // digest (including in-flight work), not points, assignments or readings.
  // Null means unreadable; an empty string means a known empty outline.
  const fingerprints = new Map();
  function fingerprintOf(gid) {
    const cached = fingerprints.get(gid);
    if (cached) {
      if (fingerprintStats) fingerprintStats.reused++;
      return cached;
    }
    const outline = readOutline(gid);
    if (!outline || outline.empty) return outline ? "" : null;
    if (fingerprintStats) fingerprintStats.computed++;
    const pending = outlineFingerprint(outline).catch((error) => {
      fingerprints.delete(gid);
      throw error;
    });
    fingerprints.set(gid, pending);
    return pending;
  }
  return {
    fingerprintOf,
    // A glyph's outline, or null when it is empty or cannot be read.
    outline(gid) {
      const outline = readOutline(gid);
      return outline?.empty ? null : outline;
    },
    // Whether a glyph's outline is drawn italic (outlineItalic), or null.
    italic(gid, shape = null) {
      const outline = readOutline(gid);
      return outline && !outline.empty ? outlineItalic(outline, shape) : null;
    },
    // font: the font name without its subset prefix, for glyph-name keys.
    // assignments: confirmed human readings by key (see assignmentKey).
    // outlineOnly: the glyph's text is readable but, from a custom font, not
    // trusted: only its reviewed outline (shipped or assigned) may replace it.
    async identify(gid, font = "", assignments = {}, { outlineOnly = false, inputs } = {}) {
      let name = null;
      try {
        name = names?.(gid) ?? null;
      } catch {}
      const nameKey = name ? assignmentKey({ font, name }) : null;
      // A missed lookup matters too: a later assignment or shipped reading
      // can change this run even if the provider supplied plausible text.
      const assigned = (key, rest) => {
        if (!key) return null;
        const text = assignments[key];
        if (inputs) inputs[key] = text ?? shippedReading(key) ?? null;
        return text != null ? { text, rule: "assignment", key, ...rest } : null;
      };
      if (outlineOnly) {
        const fingerprint = await fingerprintOf(gid);
        if (fingerprint === null)
          return assigned(nameKey, { name }) ?? { text: null, name, key: nameKey };
        if (fingerprint === "") return { text: null, empty: true, blank: true };
        const key = assignmentKey({ fingerprint });
        return assigned(key, { fingerprint }) ??
          (outlines[fingerprint] ? { text: outlines[fingerprint], rule: "glyph-outline", fingerprint, key } : { text: null, fingerprint, key });
      }
      const byName = assigned(nameKey, { name });
      if (byName) return byName;
      const maths = mathName(font, name);
      if (maths) return { text: maths, rule: "glyph-name", name, key: nameKey };
      // SymbolMT subsets name glyphs by their original id (glyph-names.js).
      const ordered = symbolFonts.has(font) ? symbolMtGlyphText(name) : null;
      if (ordered) return { text: ordered, rule: "glyph-order", name, key: nameKey };
      const named = glyphNameText(name, symbolic);
      if (named) return { text: named, rule: "glyph-name", name };
      const fingerprint = await fingerprintOf(gid);
      if (fingerprint === null)
        return {
          text: null, name, key: nameKey,
          reason: kind === "truetype" ? "unreadable outline" : "unreadable charstring",
        };
      if (fingerprint === "") return { text: null, name, empty: true };
      const key = assignmentKey({ fingerprint });
      const byOutline = assigned(key, { fingerprint });
      if (byOutline) return byOutline;
      const text = outlines[fingerprint];
      return text
        ? { text, rule: "glyph-outline", fingerprint, key }
        : { text: null, name, fingerprint, key, reason: "unknown outline" };
    },
  };
}

// A filled page drawing's shape wherever and however large it is drawn: its
// segments relative to their own box, in fiftieths of the box height.
function pathOutline(path) {
  const xs = [], ys = [];
  for (const [, ...values] of path.segments)
    values.forEach((value, i) => (i % 2 ? ys : xs).push(value));
  if (!xs.length) return null;
  // (A drawing can have more points than a call takes arguments.)
  const least = (values) => values.reduce((a, b) => Math.min(a, b)), x0 = least(xs), y0 = least(ys),
    scale = 50 / (ys.reduce((a, b) => Math.max(a, b)) - y0 || 1);
  return path.segments.map(([op, ...values]) => [
    op,
    ...values.map((value, i) => Math.round((value - (i % 2 ? y0 : x0)) * scale)),
  ]);
}
export function pathFingerprint(path) {
  const outline = pathOutline(path);
  return outline && digest(new TextEncoder().encode(JSON.stringify(outline)));
}
// A filled arrow is one head on a shaft as long as its equation needs, and
// its outline rounds a fiftieth either way from one drawing to the next, so
// no exact fingerprint covers the next arrow ("¹²₇N →" lost its arrow one
// rounding step from a reviewed shape). A drawing is a reviewed arrow
// (glyph-outlines.js drawnArrows) when its outline has the same commands
// and every point lies within a fiftieth of the reviewed one, with the
// points right of the shaft's tail moved together by any one distance
// (the shaft's length), upright or mirrored top to bottom. Returns the
// reviewed entry, or null.
const arrowLengths = new Set(drawnArrows.map(({ outline }) => outline.length));
function reviewedArrow(path) {
  if (!arrowLengths.has(path.segments.length)) return null;
  const outline = pathOutline(path);
  if (!outline) return null;
  return drawnArrows.find(({ outline: shape }) => {
    if (outline.length !== shape.length) return false;
    const stretch = outline[0][1] - shape[0][1];
    return [false, true].some((mirrored) => shape.every(([op, ...values], k) => {
      const own = outline[k];
      return own[0] === op && own.length === values.length + 1 && values.every((value, i) => {
        const at = own[i + 1];
        if (i % 2) return Math.abs((mirrored ? 50 - at : at) - value) <= 1;
        return Math.abs(value <= 1 ? at - value : at - stretch - value) <= 1;
      });
    }));
  }) ?? null;
}

// A letter or sign of an equation object converted to curves: the reviewed
// shape (glyph-outlines.js drawnShapes) with the same commands and every point
// within two fiftieths, or null.
function reviewedShape(path) {
  const outline = pathOutline(path);
  return outline && (drawnShapes.find(({ outline: shape }) => outline.length === shape.length &&
    shape.every(([op, ...values], k) => outline[k][0] === op && outline[k].length === values.length + 1 &&
      values.every((value, i) => Math.abs(outline[k][i + 1] - value) <= 2))) ?? null);
}
// The bar of ⦵: a thin level rule across the middle of its ring.
const crossedBy = (ring, paths) => paths.find(({ paint, bbox: [x0, y0, x1, y1] }) => /^(?:fill|stroke)$/.test(paint) &&
  y1 - y0 < 0.25 * (ring[3] - ring[1]) && x0 <= ring[0] + 0.25 * (ring[2] - ring[0]) && x1 >= ring[2] - 0.25 * (ring[2] - ring[0]) && x1 - x0 < 2 * (ring[2] - ring[0]) &&
  Math.abs((y0 + y1) / 2 - (ring[1] + ring[3]) / 2) < 0.2 * (ring[3] - ring[1]));

// A stroked arrow drawn as lines: each subpath a horizontal shaft from tail to
// head, then a short barb back from the head. One shaft is → or ←; two stacked
// shafts of similar length pointing opposite ways are ⇌ (upper pointing right)
// or ⇋. Two or three equal stacked bars are a bond (= or ≡). Anything else
// (curves, closed shapes) is not read.
export function drawnArrow(path) {
  const [a, b, c, d, e, f] = path.matrix ?? [1, 0, 0, 1, 0, 0],
    point = (x, y) => [a * x + c * y + e, b * x + d * y + f],
    subpaths = [];
  for (const [op, ...values] of path.segments) {
    if (op === "M") subpaths.push([point(values[0], values[1])]);
    else if (op === "L" && subpaths.length) subpaths.at(-1).push(point(values[0], values[1]));
    else return null;
  }
  const shafts = subpaths.map((points) => {
    if (points.length !== 3) return null;
    const [[x0, y0], [x1, y1], [x2, y2]] = points,
      length = Math.abs(x1 - x0);
    const barb = Math.hypot(x2 - x1, y2 - y1);
    return length > 0 && Math.abs(y1 - y0) <= length * 0.05 &&
      Math.sign(x2 - x1) === -Math.sign(x1 - x0) && barb < length * 0.5 && Math.abs(y2 - y1) > barb * 0.3
      ? { right: x1 > x0, y: y0, length }
      : null;
  });
  // Two or three equal, aligned, stacked bars are a bond: = or ≡.
  const bars = subpaths.map((points) =>
    points.length === 2 && Math.abs(points[1][1] - points[0][1]) <= Math.abs(points[1][0] - points[0][0]) * 0.05
      ? { x0: Math.min(points[0][0], points[1][0]), x1: Math.max(points[0][0], points[1][0]), y: points[0][1] }
      : null,
  );
  if (bars.length >= 2 && bars.length <= 3 && bars.every(Boolean)) {
    const length = bars[0].x1 - bars[0].x0,
      ys = bars.map((bar) => bar.y).sort((p, q) => p - q);
    return length > 0 &&
      bars.every((bar) => Math.abs(bar.x0 - bars[0].x0) <= length * 0.05 && Math.abs(bar.x1 - bars[0].x1) <= length * 0.05) &&
      ys.at(-1) - ys[0] < length * 0.5 && ys.slice(1).every((y, i) => y - ys[i] > length * 0.05)
      ? bars.length === 2 ? "=" : "≡"
      : null;
  }
  if (!shafts.length || shafts.some((shaft) => !shaft)) return null;
  if (shafts.length === 1) return shafts[0].right ? "→" : "←";
  const [upper, lower] = [...shafts].sort((p, q) => p.y - q.y);
  return shafts.length === 2 && upper.right !== lower.right &&
    Math.abs(upper.y - lower.y) < upper.length * 0.5 &&
    Math.min(upper.length, lower.length) > Math.max(upper.length, lower.length) * 0.7
    ? upper.right ? "⇌" : "⇋"
    : null;
}

// The bars of a stroked path of horizontal lines sharing both ends, or null.
function stackedBars(path) {
  if (path.paint !== "stroke" || !path.segments?.length || path.segments.length % 2) return null;
  const matrix = path.matrix ?? [1, 0, 0, 1, 0, 0], ys = [];
  let x0, x1;
  for (let i = 0; i < path.segments.length; i += 2) {
    const [from, to] = [path.segments[i], path.segments[i + 1]];
    if (from[0] !== "M" || to[0] !== "L") return null;
    const [ax, ay] = transformPoint(from.slice(1), matrix), [bx, by] = transformPoint(to.slice(1), matrix),
      left = Math.min(ax, bx), right = Math.max(ax, bx);
    if (right <= left || Math.abs(by - ay) > (right - left) * 0.05) return null;
    x0 ??= left;
    x1 ??= right;
    if (Math.abs(left - x0) > (x1 - x0) * 0.05 || Math.abs(right - x1) > (x1 - x0) * 0.05) return null;
    ys.push(ay);
  }
  return { path, x0, x1, top: Math.min(...ys), bottom: Math.max(...ys) };
}

// The stripes of a barcode set on its side in the margin (Cambridge covers):
// ten or more separately painted stacks of bars with the same two ends, each
// within half a bar's length of the next. A bond is never one of so many.
function barcodes(paths) {
  const stripes = new Set(), columns = [];
  for (const bars of paths.map(stackedBars).filter(Boolean).sort((a, b) => a.top - b.top)) {
    const length = bars.x1 - bars.x0,
      column = columns.find(({ x0, x1, bottom }) => Math.abs(x0 - bars.x0) <= length * 0.05 &&
        Math.abs(x1 - bars.x1) <= length * 0.05 && bars.top - bottom <= length * 0.5);
    if (column) {
      column.paths.push(bars.path);
      column.bottom = Math.max(column.bottom, bars.bottom);
    } else columns.push({ ...bars, paths: [bars.path] });
  }
  for (const { paths: own } of columns) if (own.length >= 10) own.forEach((path) => stripes.add(path));
  return stripes;
}

// A separate open head is a symmetric V whose tip meets a shaft endpoint.
function openHead(path, x0, x1, y) {
  const [[ax, ay], [tx, ty], [bx, by]] = path.segments.map((segment) =>
    transformPoint(segment.slice(1), path.matrix ?? [1, 0, 0, 1, 0, 0]));
  const length = x1 - x0, tolerance = length * 0.05,
    depth = tx - (ax + bx) / 2, height = Math.abs(ay - by);
  return Math.abs(ax - bx) <= tolerance && Math.abs(ty - (ay + by) / 2) <= tolerance &&
    Math.abs(ty - y) <= tolerance && Math.abs(tx - (depth > 0 ? x1 : x0)) <= tolerance &&
    Math.abs(depth) > tolerance && Math.abs(depth) < length * 0.5 &&
    height > Math.abs(depth) && height < length * 0.8;
}

// A straight shaft with exactly one filled or stroked head.
function pairedArrows(paths) {
  const heads = paths.filter((path) => path.bbox && (
    path.paint === "fill" && !path.stroke ||
    path.paint === "stroke" && path.segments?.length === 3 &&
    path.segments.map(([op]) => op).join("") === "MLL")),
    arrows = [], headsNear = nearby(heads);
  for (const shaft of paths) {
    if (shaft.paint !== "stroke" || shaft.segments?.length !== 2 || shaft.segments[1][0] !== "L") continue;
    const [x0, y0, x1, y1] = shaft.bbox,
      length = x1 - x0;
    if (length <= 0 || y1 - y0 > length * 0.05) continue;
    const y = (y0 + y1) / 2;
    // (A head reaches an end of the shaft, or within a twentieth of its length of it.)
    const found = headsNear([x0, y, x1, y], length * 0.05 + 1).filter((head) => {
      const [hx0, hy0, hx1, hy1] = head.bbox;
      if (head.paint === "stroke")
        return hx0 <= x1 + length * 0.05 && hx1 >= x0 - length * 0.05 &&
          hy0 < y && y < hy1 && openHead(head, x0, x1, y);
      return (
        hy1 - hy0 >= 1 && hy1 - hy0 <= length * 0.4 && hx1 - hx0 <= length * 0.5 &&
        Math.abs((hy0 + hy1) / 2 - y) <= (hy1 - hy0) * 0.25 &&
        ((hx0 - 0.5 <= x1 && x1 <= hx1 + 0.5) !== (hx0 - 0.5 <= x0 && x0 <= hx1 + 0.5))
      );
    });
    if (found.length !== 1) continue;
    const [head] = found,
      right = head.bbox[0] + head.bbox[2] > x0 + x1;
    arrows.push({
      text: right ? "→" : "←",
      bbox: union([shaft.bbox, head.bbox]),
      paints: [shaft.seqno, head.seqno],
      parts: [shaft, head],
    });
  }
  return arrows;
}

// A drawing in the blank run inside one span (fixed-pitch spaces padding
// "Count   1") splits the span there, so the drawing reads in place. Only when
// the span's characters are its text and only blanks lie under the drawing.
function splitAround(line, chars, [left, , right]) {
  line.spans = line.spans.flatMap((span) => {
    if (span.decoded_text != null || !(span.bbox[0] < left && right < span.bbox[2])) return [span];
    // A blank starting where the span ends is the next span's.
    // One ending in a wide blank may reach over the next span's first character.
    const own = chars.filter((char) => char.origin[0] >= span.bbox[0] - 0.1 && char.origin[0] < span.bbox[2] - 0.05)
      .slice(0, [...span.text].length);
    if (own.map((char) => char.c).join("") !== span.text) return [span];
    // A character box may reach under the drawing: its middle tells the side.
    const middle = (char) => (char.bbox[0] + char.bbox[2]) / 2,
      before = own.findLastIndex((char) => char.c.trim() && (char.bbox[2] <= left + 0.5 || middle(char) < left)),
      after = own.findIndex((char) => char.c.trim() && (char.bbox[0] >= right - 0.5 || middle(char) > right));
    // Blanks alone may stand before it: "  (" with a ∩ drawn in the blanks.
    if (after < 1 || own.slice(before + 1, after).some((char) => char.c.trim())) return [span];
    // Each part stands at its own characters' height: a blank on the line,
    // then a raised 3 (10⁻³).
    const part = (list) => {
      const inked = list.filter((char) => char.c.trim()), own = inked.length ? inked : list;
      return {
        ...span,
        text: list.map((char) => char.c).join(""),
        origin: [list[0].origin[0], own[0].origin[1]],
        bbox: [list[0].bbox[0], Math.min(...own.map((char) => char.bbox[1])), list.at(-1).bbox[2], Math.max(...own.map((char) => char.bbox[3]))],
      };
    };
    return [part(own.slice(0, before < 0 ? after : before + 1)), part(own.slice(after))];
  });
}

// A filled path whose subpaths stand apart across the page, each group a
// reviewed glyph shape (a "−" and a "×" painted as one path in an equation),
// is those glyphs; otherwise null. Subpaths overlapping across, or nearer
// than a fifth of their height, are one glyph ("=", "÷", "Δ").
async function separateGlyphs(path) {
  if (path.paint !== "fill" || path.stroke) return null;
  const groups = [];
  for (const segment of path.segments) {
    if (segment[0] === "M" || !groups.length) groups.push({ segments: [] });
    groups.at(-1).segments.push(segment);
  }
  if (groups.length < 2) return null;
  for (const group of groups) {
    const points = group.segments.flatMap(([, ...values]) =>
      values.flatMap((value, i) => (i % 2 ? [] : [transformPoint([value, values[i + 1]], path.matrix ?? [1, 0, 0, 1, 0, 0])])));
    group.bbox = [Math.min(...points.map((p) => p[0])), Math.min(...points.map((p) => p[1])),
      Math.max(...points.map((p) => p[0])), Math.max(...points.map((p) => p[1]))];
  }
  groups.sort((a, b) => a.bbox[0] - b.bbox[0]);
  const glyphs = [];
  for (const group of groups) {
    const last = glyphs.at(-1);
    if (last && group.bbox[0] - last.bbox[2] < (last.bbox[3] - last.bbox[1]) * 0.2) {
      last.segments.push(...group.segments);
      last.bbox = union([last.bbox, group.bbox]);
    } else glyphs.push({ ...group });
  }
  if (glyphs.length < 2) return null;
  for (const glyph of glyphs) {
    glyph.key = "path:" + (await pathFingerprint({ ...path, segments: glyph.segments }));
    if (!outlines[glyph.key]) return null;
  }
  return glyphs;
}

// The letters of one converted equation object, those that stand together
// ("ΔH⦵reaction"), are placed as one word: in the line that has them in a gap
// or at an end, joining the two lines such a gap cut apart ("How many σ and"),
// else as a line of their own. Letters without a sign of such an equation, and a
// word beside a shape nobody has named, stay drawings.
function placeDrawnWords(evidence) {
  const { lines, raw } = evidence.pageText, glyphs = [];
  for (const path of evidence.paths) {
    if (path.paint !== "fill" || path.stroke || !path.segments?.length) continue;
    const shape = reviewedShape(path), bar = shape?.text === "o" ? crossedBy(path.bbox, evidence.paths) : null;
    if (shape) glyphs.push({ text: bar ? "\u29b5" : shape.text, key: shape.key, bbox: path.bbox, paints: [path.seqno, ...(bar ? [bar.seqno] : [])] });
  }
  if (!glyphs.length) return;
  glyphs.sort((a, b) => a.bbox[0] - b.bbox[0]);
  const height = ({ bbox }) => bbox[3] - bbox[1], words = [];
  // (Side by side, or ⦵ over its subscript: never the rows of two equations.)
  const near = (a, b) => {
    const [upper, lower] = a.bbox[1] <= b.bbox[1] ? [a, b] : [b, a], reach = Math.max(height(a), height(b)), drop = lower.bbox[1] - upper.bbox[3];
    return Math.max(a.bbox[0], b.bbox[0]) - Math.min(a.bbox[2], b.bbox[2]) <= 0.35 * reach &&
      (drop <= 0 || (upper.text === "\u29b5" && drop <= 0.8 * height(upper)));
  };
  for (const glyph of glyphs) {
    const joined = words.filter((word) => word.some((other) => near(other, glyph)));
    for (const word of joined) words.splice(words.indexOf(word), 1);
    words.push([...joined.flat(), glyph]);
  }
  // A plain upright "l" is a thin rule: read only beside a letter of its word,
  // on that letter's foot (E⦵cell, ΔH⦵latt).
  for (const word of words) for (const path of evidence.paths) {
    if (path.paint !== "fill" || path.segments?.length !== 5) continue;
    const [x0, y0, x1, y1] = path.bbox, tall = y1 - y0;
    if (x1 - x0 < 0.2 * tall && word.some((glyph) => /[a-z]/.test(glyph.text) && !/[py]/.test(glyph.text) && tall > 0.9 * height(glyph) && tall < 1.6 * height(glyph) &&
        Math.abs(y1 - glyph.bbox[3]) < 0.12 * tall && Math.max(x0 - glyph.bbox[2], glyph.bbox[0] - x1) < 0.35 * height(glyph)))
      word.push({ text: "l", bbox: path.bbox, paints: [path.seqno] });
  }
  const read = new Set(), touched = new Set(), inputs = (evidence.glyphs ??= { inputs: {}, unresolved: [] }).inputs;
  for (const word of words) {
    if (!word.some(({ text }) => /[\u0394\u03c3\u03c0\u29b5]/.test(text))) continue;
    const own = new Set(word.flatMap(({ paints }) => paints));
    if (evidence.paths.some((path) => path.paint === "fill" && !own.has(path.seqno) && path.segments?.length > 5 &&
        height(path) > 2 && height(path) < 14 && path.bbox[2] - path.bbox[0] < 14 && word.some((glyph) => near(glyph, path)))) continue;
    const box = union(word.map(({ bbox }) => bbox)), full = Math.max(...word.map(height)),
      base = word.filter((glyph) => height(glyph) > 0.85 * full).map(({ bbox }) => bbox[3]).sort((a, b) => a - b)[0];
    const hosts = Object.entries(lines).flatMap(([id, line]) => {
      const ink = line.spans.filter((span) => span.text.trim());
      if (!ink.length || Math.abs(line.direction?.[1] ?? 0) > 0.01) return [];
      const main = ink.reduce((a, b) => (b.size > a.size ? b : a)), { size } = main;
      const marks = (raw[id] ?? []).filter((char) => char.c.trim());
      // (A ⦵ drawn alone is the raised sign of the printed H, G, S, E or U just before it: "ΔG⦵ = −36.2 kJ mol⁻¹".)
      const sign = word.length === 1 && word[0].text === "\u29b5", raise = (main.origin[1] - box[3]) / size;
      if (sign ? !(full < 0.85 * size && raise >= 0.12 && raise <= 0.75 && marks.some((char) => /^[HGSEU]$/.test(char.decoded ?? char.c) && char.size >= 0.85 * size &&
          Math.abs(char.origin[1] - main.origin[1]) < 0.15 * size && box[0] - char.bbox[2] >= -0.1 * size && box[0] - char.bbox[2] <= 0.35 * size))
        : full > size || full < 0.4 * size || Math.abs(main.origin[1] - base) > 0.2 * size) return [];
      if (marks.some((char) => Math.min(box[2], char.bbox[2]) - Math.max(box[0], char.bbox[0]) > 0.15 * size)) return [];
      // (A comma may tuck under the word's end.)
      const past = (char) => char.bbox[0] + char.bbox[2] > box[0] + box[2],
        left = Math.max(...marks.filter((char) => !past(char)).map((char) => char.bbox[2])),
        right = Math.min(...marks.filter(past).map((char) => char.bbox[0]));
      const inside = left > -Infinity && right < Infinity;
      return Math.min(box[0] - left, right - box[2]) <= (inside ? 1.5 : 0.7) * size
        ? [{ id, line, main, left, before: box[0] - left <= 0.7 * size, after: right - box[2] <= 0.7 * size, inside }] : [];
    });
    let host = hosts.find(({ inside }) => inside) ?? hosts.find(({ before }) => before) ?? hosts[0], id = host?.id;
    // ("17σ 3π" is two counts.)
    const next = host && !host.inside && host.before ? hosts.find((other) => other !== host && other.after && !other.inside && Math.abs(other.main.size - host.main.size) < 0.5 && !/^\s*\d/.test(other.line.text)) : null;
    if (next) {
      host.line.spans.push(...next.line.spans);
      raw[id] = [...raw[id], ...raw[next.id]];
      host.line.bbox = union([host.line.bbox, next.line.bbox]);
      delete lines[next.id];
      delete raw[next.id];
    }
    // (A capital is 0.716 of its size.)
    const size = host?.main.size ?? full / 0.716, level = host?.main.origin[1] ?? base;
    if (!host) {
      id = String(Math.max(0, ...Object.keys(lines).map(Number).filter(Number.isFinite)) + 1);
      lines[id] = { text: "", bbox: box, direction: [1, 0], spans: [] };
      raw[id] = [];
    }
    // Letters on the line's baseline are of its size; the others are scripts, those of one row on one baseline.
    // (A ⦵ drawn alone in a printed line is that line's raised sign.)
    const small = word.filter((glyph) => height(glyph) < 0.4 * size || Math.abs(glyph.bbox[3] - base) > 0.08 * size || (host && word.length === 1 && glyph.text === "\u29b5")),
      // (The tails of p and y reach under their row.)
      foot = (glyph) => small.filter((other) => other.text !== "\u29b5" && Math.abs(other.bbox[3] - glyph.bbox[3]) < (/[py]/.test(glyph.text) ? 0.2 : 0.12) * size)
        .map(({ bbox }) => bbox[3]).sort((a, b) => a - b)[0] ?? glyph.bbox[3];
    const spans = [];
    for (const glyph of word.sort((a, b) => small.includes(a) - small.includes(b) || (small.includes(a) && (b.text === "\u29b5") - (a.text === "\u29b5")) || a.bbox[0] - b.bbox[0])) {
      const script = small.includes(glyph), own = script ? 0.64 * size : size, last = spans.at(-1),
        // (Characters are kept from left to right: ⦵ stands before the subscript under it.)
        x = glyph.text === "\u29b5" ? Math.min(glyph.bbox[0], ...small.filter((other) => other !== glyph).map(({ bbox }) => bbox[0] - 0.01)) : glyph.bbox[0],
        origin = [x, script ? foot(glyph) : level];
      if (glyph.key) inputs[glyph.key] = glyph.text;
      glyph.paints.forEach((seqno) => read.add(seqno));
      raw[id].push({ c: glyph.text, origin, bbox: [...glyph.bbox], font: "drawn outline", size: own, paints: glyph.paints });
      if (last && last.size === own && Math.abs(last.origin[1] - origin[1]) < 0.05 * size) {
        last.text += glyph.text;
        last.bbox = union([last.bbox, glyph.bbox]);
      } else spans.push({ text: glyph.text, font: "drawn outline", font_id: "drawn", flags: 0, size: own, origin, bbox: [...glyph.bbox], drawn: true });
    }
    // The blanks that held the word's place are no text of their own.
    const line = lines[id], covered = (span) => !span.text.trim() && span.bbox[0] < box[2] - 0.1 && span.bbox[2] > box[0] + 0.1;
    if (line.spans.length) splitAround(line, raw[id], [box[0] + 0.15 * size, box[1], box[2] - 0.15 * size, box[3]]);
    const printed = line.spans.filter((span) => !covered(span)),
      // (A printed label under a ⦵ drawn alone comes after it: ΔH, ⦵, f.)
      under = (span) => word.length === 1 && word[0].text === "\u29b5" && span.text.trim() && span.size < 0.85 * size && span.origin[1] > level + 0.1 * size && span.bbox[2] > box[0] + 0.05 * size,
      before = printed.filter((span) => (span.bbox[0] + span.bbox[2]) / 2 < box[0] && !under(span)), after = printed.filter((span) => !before.includes(span));
    for (const span of after.filter(under)) {
      const first = raw[id].find((char) => char.font === "drawn outline" && char.paints === word[0].paints);
      if (first) first.origin = [Math.min(first.origin[0], span.bbox[0] - 0.01), first.origin[1]];
    }
    // One blank stands on either side of it, in the text and among its characters alike.
    const from = Math.max(-Infinity, ...before.map((span) => span.bbox[0])), to = Math.min(Infinity, ...after.map((span) => span.bbox[2])),
      closest = (list, side) => list.reduce((a, b) => (b == null || (a && (side ? a.bbox[0] <= b.bbox[0] : a.bbox[2] >= b.bbox[2])) ? a : b), null),
      ink = raw[id].filter((char) => char.c.trim() && !(char.font === "drawn outline" && char.paints && word.some((glyph) => glyph.paints === char.paints))),
      prior = closest(ink.filter((char) => char.bbox[0] >= from - 0.1 && char.bbox[2] <= box[0] + 0.15 * size), false),
      later = closest(ink.filter((char) => char.bbox[2] <= to + 0.1 && char.bbox[0] >= box[2] - 0.15 * size), true),
      blank = (x, near) => ({ ...near, c: " ", origin: [x, near.origin[1]], bbox: [x, near.bbox[1], x + 0.01, near.bbox[3]] });
    raw[id] = raw[id].filter((char) => char.c.trim() || char.origin[0] < (prior?.bbox[2] ?? box[0]) - 0.1 || char.origin[0] > (later?.bbox[0] ?? box[2]) + 0.1);
    if (before.length && prior) {
      const spaced = !/[(\[]$/.test(prior.c) && box[0] - prior.bbox[2] >= 0.1 * size;
      before.at(-1).text = before.at(-1).text.trimEnd() + (spaced ? " " : "");
      if (spaced) raw[id].push(blank(prior.bbox[2], prior));
    }
    if (after.length && later) {
      const spaced = !/[,.;:)\]?]/.test(later.c);
      after[0].text = (spaced ? " " : "") + after[0].text.trimStart();
      if (spaced) {
        raw[id].push(blank(later.bbox[0] - 0.02, later));
        after[0].bbox = [Math.min(after[0].bbox[0], later.bbox[0] - 0.02), ...after[0].bbox.slice(1)];
      }
    }
    line.spans = [...before, ...spans, ...after];
    line.text = line.spans.map((span) => span.text).join("").trim();
    line.bbox = union([line.bbox, box]);
    raw[id].sort((a, b) => a.origin[0] - b.origin[0]);
    touched.add(id);
  }
  // A line that ends with an operator goes on in the piece beside it: "ΔH⦵₁ –" and "2ΔH⦵₃ – ΔH⦵₂".
  for (const id of touched) for (;;) {
    const line = lines[id], last = line?.spans.filter((span) => span.text.trim()).at(-1);
    if (!last || !/[+−–=]\s*$/.test(last.decoded_text ?? last.text)) break;
    const next = [...touched].find((other) => {
      const first = other !== id && lines[other]?.spans.find((span) => span.text.trim());
      return first && Math.abs(first.origin[1] - last.origin[1]) < 0.05 * last.size && Math.abs(first.size - last.size) < 0.5 &&
        first.bbox[0] >= last.bbox[2] - 0.1 * last.size && first.bbox[0] - last.bbox[2] < last.size;
    });
    if (!next) break;
    if (!/\s$/.test(line.spans.at(-1).text)) {
      const mark = raw[id].filter((char) => char.c.trim()).at(-1);
      line.spans.at(-1).text += " ";
      raw[id].push({ ...mark, c: " ", origin: [mark.bbox[2], mark.origin[1]], bbox: [mark.bbox[2], mark.bbox[1], mark.bbox[2] + 0.01, mark.bbox[3]] });
    }
    line.spans.push(...lines[next].spans);
    raw[id] = [...raw[id], ...raw[next]];
    line.text = line.spans.map((span) => span.text).join("").trim();
    line.bbox = union([line.bbox, lines[next].bbox]);
    delete lines[next];
    delete raw[next];
  }
  if (read.size) evidence.paths = evidence.paths.filter((path) => !read.has(path.seqno));
}

// Text drawn as filled outlines (an equation object converted to curves)
// leaves a blank gap in its line, sometimes padded with spaces. Read a drawing
// as text only when its shape is a reviewed "path:" entry and it sits in a
// line's blank part or just beyond its ends; unknown shapes stay drawings.
export async function readDrawnGlyphs(evidence) {
  placeDrawnWords(evidence);
  const lines = Object.entries(evidence.pageText.lines);
  if (!lines.length) return;
  const found = new Map(), loose = new Map();
  const paired = pairedArrows(evidence.paths),
    pairedParts = new Set(paired.flatMap((arrow) => arrow.parts)),
    stripes = barcodes(evidence.paths);
  const candidates = [
    ...paired.map(({ text, bbox, paints }) => ({ arrow: text, bbox, paints, between: true })),
  ];
  for (const path of evidence.paths) {
    if (!path.segments?.length || pairedParts.has(path)) continue;
    const separate = await separateGlyphs(path);
    if (separate)
      for (const { segments, bbox } of separate)
        candidates.push({ path: { ...path, segments, bbox }, arrow: null, bbox, paints: [path.seqno] });
    else candidates.push({ path, arrow: path.paint === "stroke" && !stripes.has(path) ? drawnArrow(path) : null, bbox: path.bbox, paints: [path.seqno] });
  }
  // Two half arrows painted apart, → over ←, stacked and aligned, are one
  // equilibrium sign ⇌ (a reaction set as text, each harpoon a path).
  for (const upper of candidates.filter((item) => item.arrow === "→")) {
    const length = upper.bbox[2] - upper.bbox[0];
    const lower = candidates.find((item) => item.arrow === "←" && item.bbox[1] >= upper.bbox[3] - 0.5 &&
      item.bbox[3] - upper.bbox[1] <= length * 0.6 && [0, 2].every((i) => Math.abs(item.bbox[i] - upper.bbox[i]) < length * 0.15));
    if (!lower || !candidates.includes(upper)) continue;
    candidates.splice(candidates.indexOf(lower), 1);
    Object.assign(upper, { arrow: "⇌", bbox: [Math.min(upper.bbox[0], lower.bbox[0]), upper.bbox[1], Math.max(upper.bbox[2], lower.bbox[2]), lower.bbox[3]],
      paints: [...upper.paints, ...lower.paints] });
  }
  for (const { path, arrow, bbox, paints, between } of candidates) {
    if (!arrow && (path.paint !== "fill" || path.stroke)) continue;
    const [x0, y0, x1, y1] = bbox;
    const fits = lines.filter(([, line]) => {
      const size = Math.max(...line.spans.map((span) => span.size));
      return (
        // Filled shapes up to 3 em wide: a filled reaction arrow is longer
        // than a letter (1.7 em in a 16 pt decay equation), and one with its
        // condition printed over it longer still.
        y1 - y0 <= size * 1.2 && x1 - x0 <= size * (arrow || (x1 - x0 <= 5 * size && reviewedArrow(path)) ? 5 : 3) &&
        Math.min(y1, line.bbox[3]) - Math.max(y0, line.bbox[1]) > (y1 - y0) * 0.5 &&
        Math.max(0, line.bbox[0] - x1, x0 - line.bbox[2]) <= size
      );
    });
    if (!fits.length) continue;
    // A two-paint arrow is read only between text on its row (a reaction
    // scheme), never as a figure's leader pointing at one label.
    if (between && !(fits.some(([, line]) => line.bbox[2] <= x0 + 0.5) && fits.some(([, line]) => line.bbox[0] >= x1 - 0.5)))
      continue;
    // Between two pieces of a row, a shape belongs to the nearer, then the left.
    const distance = ([, line]) => Math.max(0, line.bbox[0] - x1, x0 - line.bbox[2]);
    fits.sort((p, q) => distance(p) - distance(q) || p[1].bbox[0] - q[1].bbox[0]);
    // An arrow sits on the line, never in a script's line (the charge of
    // NO₂⁻ set as a line of its own before ⇌) when a full-size line fits.
    if (arrow) {
      const sizeOf = ([, line]) => Math.max(...line.spans.filter((span) => span.text.trim()).map((span) => span.size), 0),
        full = Math.max(...fits.map(sizeOf)), kept = fits.filter((fit) => sizeOf(fit) >= 0.85 * full);
      if (kept.length < fits.length) fits.splice(0, fits.length, ...kept);
    }
    if (fits.length > 1 && distance(fits[0]) === distance(fits[1]) && fits[0][1].bbox[0] <= x0 === fits[1][1].bbox[0] <= x0) continue;
    const [key] = fits[0];
    const ink = evidence.pageText.raw[key].some(
      (char) => char.c.trim() && Math.min(x1, char.bbox[2]) - Math.max(x0, char.bbox[0]) > 0.3,
    );
    if (ink) continue;
    let text = arrow;
    if (!arrow) {
      // Record the lookup (the text applied, or null) like a font glyph's
      // assignment key, so a new shipped entry re-extracts only these papers.
      const key = "path:" + (await pathFingerprint(path));
      text = outlines[key] ?? null;
      (evidence.glyphs ??= { inputs: {}, unresolved: [] }).inputs[key] = text;
      // Else a reviewed arrow's shape (recorded under the reviewed key).
      const arrowed = text ? null : reviewedArrow(path);
      if (arrowed) evidence.glyphs.inputs[arrowed.key] = text = outlines[arrowed.key] ?? null;
    }
    // A drawn letter set against the one drawn before it on its row (the R of
    // OR) goes into that letter's line, whichever blank line is nearer.
    const mate = text && /^\p{L}$/u.test(text) ? [...found].find(([, all]) => all.some((other) => /^\p{L}$/u.test(other.text) &&
      Math.abs(x0 - other.bbox[2]) <= 0.15 * (y1 - y0) && Math.abs(y0 - other.bbox[1]) <= 0.15 * (y1 - y0))) : null;
    const into = text ? found : loose, at = mate?.[0] ?? key;
    if (!into.has(at)) into.set(at, []);
    into.get(at).push({ text, bbox, paints: [...paints] });
  }
  // Read shapes are text, not drawings: figures, tables and rules never see them.
  const read = new Set();
  for (const [key, all] of found) {
    for (const { bbox } of all) splitAround(evidence.pageText.lines[key], evidence.pageText.raw[key], bbox);
    // An unread part overlapping a read glyph (the bar through ⦵) is its own.
    for (const part of loose.get(key) ?? []) {
      const glyph = all.find(({ bbox }) =>
        bbox[0] < part.bbox[2] && bbox[2] > part.bbox[0] && bbox[1] < part.bbox[3] && bbox[3] > part.bbox[1]);
      if (glyph) glyph.paints.push(...part.paints);
    }
    for (const glyph of all) glyph.paints.forEach((seqno) => read.add(seqno));
    // Shapes with printed text between them fill separate gaps ("−50.0 ×").
    all.sort((a, b) => a.bbox[0] - b.bbox[0]);
    const groups = [];
    for (const glyph of all) {
      const last = groups.at(-1)?.at(-1);
      if (last && !evidence.pageText.lines[key].spans.some((span) => span.text.trim() &&
          span.bbox[0] >= last.bbox[2] - 0.5 && span.bbox[2] <= glyph.bbox[0] + 0.5)) groups.at(-1).push(glyph);
      else groups.push([glyph]);
    }
    for (const glyphs of groups) {
      const line = evidence.pageText.lines[key],
        main = line.spans.reduce((a, b) => (b.size > a.size && b.text.trim() ? b : a)),
        script = Math.min(...line.spans.map((span) => span.size).filter((size) => size < main.size * 0.85), main.size * 0.64),
        left = Math.min(...glyphs.map((glyph) => glyph.bbox[0])),
        right = Math.max(...glyphs.map((glyph) => glyph.bbox[2])),
        ink = line.spans.filter((span) => span.text.trim()),
        // The gap between the nearest printed text on either side.
        from = Math.max(left - main.size, ...ink.map((span) => span.bbox[2]).filter((x) => x <= left + 0.5)),
        to = Math.min(right + main.size, ...ink.map((span) => span.bbox[0]).filter((x) => x >= right - 0.5)),
        covered = (box) => box[0] < to - 0.1 && box[2] > from + 0.1;
      glyphs.sort((a, b) => a.bbox[0] - b.bbox[0]);
      const spans = [], chars = [];
      for (const { text, bbox, paints } of glyphs) {
        // Letter-height shapes sit on the line's baseline; smaller ones are scripts.
        // Arrows and bonds are flat but sit on the line, never as scripts; so do
        // + − × centred on the line's maths axis (a quarter of an em above its
        // baseline; 0.21-0.26 em measured in Arial), while a raised or lowered
        // one (0.6 em in "10⁻³") is a script's sign.
        const axis = Math.abs((bbox[1] + bbox[3]) / 2 - (main.origin[1] - main.size * 0.25)) <= main.size * 0.15;
        const size = bbox[3] - bbox[1] >= main.size * 0.55 || /^[→←⇌⇋=≡]$/.test(text) || (axis && /^[+−×]$/.test(text)) ? main.size : script,
          origin = [bbox[0], size === main.size ? main.origin[1] : bbox[3]],
          last = spans.at(-1);
        // Shown as text, these paints leave any figure that captures them.
        chars.push({ c: text, origin, bbox: [...bbox], font: "drawn outline", size, paints });
        if (last && last.size === size && Math.abs(last.origin[1] - origin[1]) < size * 0.12) {
          last.text += text;
          last.bbox = [last.bbox[0], Math.min(last.bbox[1], bbox[1]), bbox[2], Math.max(last.bbox[3], bbox[3])];
        } else
          spans.push({ text, font: "drawn outline", font_id: "drawn", flags: 0, size, origin, bbox: [...bbox], drawn: true });
      }
      // Padding spaces under the drawing are the placeholder, not text.
      const kept = [];
      for (const span of line.spans) {
        if (!span.text.trim() && covered(span.bbox)) continue;
        if (covered(span.bbox) && /\s{2,}$/.test(span.text)) span.text = span.text.trimEnd() + " ";
        kept.push(span);
      }
      line.spans = [...kept, ...spans].sort((a, b) => a.bbox[0] - b.bbox[0]);
      // A drawn arrow or letter (θ in prose) printed apart from the text
      // before it is spaced from it.
      const first = spans[0],
        prior = line.spans[line.spans.indexOf(first) - 1];
      if (prior && /^[→←⇌⇋\p{L}]/u.test(first.text) && /\S$/.test(prior.text) && first.bbox[0] - prior.bbox[2] >= main.size * 0.2)
        prior.text += " ";
      // One space after the line's last drawing, unless punctuation follows it
      // or it is a script's sign set tight before its number (10⁻³).
      const after = line.spans[line.spans.indexOf(spans.at(-1)) + 1],
        sign = after && /[+−]$/.test(spans.at(-1).text) && spans.at(-1).size < main.size && after.bbox[0] - spans.at(-1).bbox[2] < main.size * 0.2;
      if (glyphs === groups.at(-1) && after && !sign && /^[^\s,.;:)\]]/.test(after.text)) spans.at(-1).text += " ";
      line.text = line.spans.map((span) => span.text).join("").trim();
      line.bbox = [Math.min(line.bbox[0], left), line.bbox[1], Math.max(line.bbox[2], right), line.bbox[3]];
      evidence.pageText.raw[key] = [
        ...evidence.pageText.raw[key].filter((char) => char.c.trim() || !covered(char.bbox)),
        ...chars,
      ].sort((a, b) => a.origin[0] - b.origin[0]);
    }
  }
  if (read.size) evidence.paths = evidence.paths.filter((path) => !read.has(path.seqno));
}
