// JavaScript alpha evidence provider. One MuPDF display list per retained page serves
// structured text, vector/device evidence and native SVG replay on both hosts.
import * as mupdf from "../vendor/mupdf-1.28.6/dist/mupdf.js";
import { evidenceDocument } from "./document.js";
import { resolveDrawnText } from "./text-evidence.js";
import { barOutline, reviewLocations } from "./glyph-review.js";
import { union, transformBox } from "./geometry.js";
import { applyOutlineStyles, fixedPitchEvidence, splitOffsetDigits } from "./typography.js";
import { outlineStyle } from "./outline-weights.js";
import { hasRightToLeft, logicalOrder } from "./bidi.js";
import { unicodeRegistry } from "./unicode.js";
import unicodeDefaults from "./unicode-defaults.js";
import { fontProgram, glyphNameText, readDrawnGlyphs, shippedReading, symbolFonts, undecodable } from "./glyph-identity.js";
import { blankOutlines } from "./glyph-outlines.js";
import { alsoDrawnAs, checkedCode, codedMathsFont, glyphShape, holdsMaths, matchesDingbat, mergedFont, pictureShape, plainlyText, retainSymbol,
  unlikeEvery } from "./unread-symbols.js";
import { readUnderlines } from "./underlines.js";
import { readRadicals } from "./radicals.js";
import { readPrintedInk } from "./printed-ink.js";
import { greekWordGaps, joinInterleavedLines, partedScripts, marksOverGlyphs, singleSpaces, stackedBrackets } from "./page-text.js";

// Devanagari dependent vowel signs and nasal marks.
const devanagariSign = /^[\u0900-\u0903\u093a-\u094c\u094e\u094f\u0955-\u0957\u0962\u0963]$/u;
const identity = [1, 0, 0, 1, 0, 0];
const events = [
  "fillPath",
  "strokePath",
  "clipPath",
  "clipStrokePath",
  "fillText",
  "strokeText",
  "clipText",
  "clipStrokeText",
  "ignoreText",
  "fillShade",
  "fillImage",
  "fillImageMask",
  "clipImageMask",
  "popClip",
  "beginMask",
  "endMask",
  "beginGroup",
  "endGroup",
  "beginTile",
  "endTile",
  "beginLayer",
  "endLayer",
];
const paints = new Set([
  "fillPath",
  "strokePath",
  "fillText",
  "strokeText",
  "fillShade",
  "fillImage",
  "fillImageMask",
]);
function releaseArguments(args) {
  for (const value of new Set(args)) {
    // MuPDF.js 1.28.6 lends shades without retaining them, unlike every other
    // argument. Dropping one, here or at collection, frees memory still in use.
    if (value instanceof mupdf.Shade) {
      mupdf.Shade._finalizer?.unregister(value);
      value.pointer = 0;
      continue;
    }
    if (
      value &&
      typeof value === "object" &&
      typeof value.destroy === "function"
    )
      value.destroy();
  }
}
// True when a paint cannot reach the crop, so its figure need not store it.
// Bounds are in crop coordinates; the margin covers antialiasing.
function outsideCrop(bounds, width, height, margin = 2) {
  return (
    bounds.every(Number.isFinite) &&
    (bounds[2] < -margin ||
      bounds[3] < -margin ||
      bounds[0] > width + margin ||
      bounds[1] > height + margin)
  );
}
function pathSegments(path) {
  const segments = [];
  path.walk({
    moveTo: (...args) => segments.push(["M", ...args]),
    lineTo: (...args) => segments.push(["L", ...args]),
    curveTo: (...args) => segments.push(["C", ...args]),
    closePath: () => segments.push(["Z"]),
  });
  return segments;
}
function colorValue(space, color) {
  // Preserve unknown color spaces as raw source properties, never guess RGB.
  const name = space.getName();
  const rgb =
    name === "DeviceRGB"
      ? color
      : name === "DeviceGray"
        ? [color[0], color[0], color[0]]
        : null;
  return rgb
    ? "#" +
        rgb
          .map((value) =>
            Math.round(Math.max(0, Math.min(1, value)) * 255)
              .toString(16)
              .padStart(2, "0"),
          )
          .join("")
    : null;
}
function fontInfo(font) {
  return {
    name: font.getName().replace(/^(?:[A-Z]{6}\+)+/, ""),
    bold: font.isBold(),
    italic: font.isItalic(),
    monospace: font.isMono(),
    serif: font.isSerif(),
  };
}
// Lower-case advances (per 1000 em) of the faces exam papers substitute:
// Helvetica/Arial and Times, regular then bold. Letters whose widths agree
// in both weights carry no evidence and are omitted.
const WEIGHT_METRICS = [
  [false, { b: 556, c: 500, d: 556, h: 556, i: 222, j: 222, k: 500, l: 222, m: 833, n: 556, o: 556, p: 556, q: 556, r: 333, s: 500, t: 278, u: 556, v: 500, x: 500, y: 500, z: 500 }],
  [true, { b: 611, c: 556, d: 611, h: 611, i: 278, j: 278, k: 556, l: 278, m: 889, n: 611, o: 611, p: 611, q: 611, r: 389, s: 556, t: 333, u: 611, v: 556, x: 556, y: 556, z: 500 }],
  [false, { a: 444, b: 500, d: 500, f: 333, h: 500, k: 500, m: 778, n: 500, p: 500, q: 500, r: 333, t: 278, u: 500, v: 500, w: 722, x: 500, y: 500 }],
  [true, { a: 500, b: 556, d: 556, f: 333, h: 556, k: 556, m: 833, n: 556, p: 556, q: 556, r: 444, t: 333, u: 556, v: 500, w: 722, x: 500, y: 500 }],
];
// Subset fonts rarely flag italic, and italic advances match upright ones.
// The maths italic font shows itself by use instead: a font, not bold, that
// prints only lone letters, at least once inside a sentence set in another
// font ("the speed of the vehicle is v, its acceleration is a").
function mathItalicFonts(lines, fonts) {
  const uses = new Map();
  for (const line of lines)
    line.spans.forEach((span, index) => {
      const text = span.text.trim();
      if (!text || fonts[span.font_id]?.bold) return;
      const use = uses.get(span.font_id) ?? { letters: true, inline: false };
      uses.set(span.font_id, use);
      if (!/^[A-Za-z]$/.test(text)) {
        use.letters = false;
        return;
      }
      const words = (spans) => spans.some((other) => other.font_id !== span.font_id && /[A-Za-z]{2}/.test(other.text));
      if (words(line.spans.slice(0, index)) && /[A-Za-z]{2}|[,.?;:]/.test(line.spans.slice(index + 1).map((other) => other.text).join("")))
        use.inline = true;
    });
  return [...uses].filter(([, use]) => use.letters && use.inline).map(([id]) => id);
}
// A font is bold when its median advances match a bold face clearly better
// than any regular face, on at least two distinguishing letters.
function weightFromAdvances(advances) {
  const bold = [];
  for (const [id, byChar] of advances) {
    const median = new Map([...byChar].map(([c, values]) => [c, values.toSorted((a, b) => a - b)[values.length >> 1]]));
    const fits = WEIGHT_METRICS.map(([heavy, widths]) => {
      const shared = [...median.keys()].filter((c) => c in widths);
      const error = shared.reduce((sum, c) => sum + Math.abs(median.get(c) - widths[c]), 0) / Math.max(shared.length, 1);
      return { heavy, error, shared: shared.length };
    }).filter((fit) => fit.shared >= 2);
    const best = fits.toSorted((a, b) => a.error - b.error)[0];
    const regular = Math.min(...fits.filter((fit) => !fit.heavy).map((fit) => fit.error));
    if (best?.heavy && best.error <= 12 && regular - best.error >= 25) bold.push(id);
  }
  return bold;
}
function quadBox(quad) {
  return union(
    [0, 2, 4, 6].map((index) => [
      quad[index],
      quad[index + 1],
      quad[index],
      quad[index + 1],
    ]),
  );
}
// Answer leaders can use a dot glyph with no Unicode mapping. One unmapped glyph
// repeated at a narrow, even step is a leader; barcodes vary their glyphs.
function decodeLeaders(chars, size) {
  const decoded = chars.map((char) => char.c);
  for (let start = 0, end; start < chars.length; start = end) {
    end = start + 1;
    const { c, gid } = chars[start];
    if (c !== "\ufffd" || gid == null || end === chars.length) continue;
    const step = chars[end].origin[0] - chars[start].origin[0];
    if (!(step > 0 && step <= size * 0.35)) continue;
    while (
      end < chars.length &&
      chars[end].c === c &&
      chars[end].gid === gid &&
      Math.abs(chars[end].origin[0] - chars[end - 1].origin[0] - step) <=
        size * 0.02
    )
      end++;
    if (end - start >= 10) decoded.fill(".", start, end);
  }
  return decoded;
}
// PDF font dictionaries reachable from a page, by font name, through forms.
// (A composite font may be named for its encoding too, "MinionPro-Regular-Identity-H":
// `descendants` finds it by the name of its program.)
function pageFontDicts(pageObject) {
  const byName = new Map(),
    descendants = new Map(),
    seen = new Set();
  const name = (value) => (value.isName() ? value.asName() : null);
  const visit = (resources, depth) => {
    if (!resources.isDictionary() || depth > 8) return;
    const fonts = resources.get("Font");
    if (fonts.isDictionary())
      fonts.forEach((value) => {
        const font = value.resolve(), base = name(font.get("BaseFont"));
        if (!base) return;
        if (!byName.has(base)) byName.set(base, []);
        byName.get(base).push(value);
        const below = font.get("DescendantFonts"), own = below.isArray() && below.length ? below.get(0).resolve() : null,
          program = own?.isDictionary() ? name(own.get("BaseFont")) : null;
        if (!program || program === base) return;
        if (!descendants.has(program)) descendants.set(program, []);
        descendants.get(program).push(value);
      });
    const objects = resources.get("XObject");
    if (objects.isDictionary())
      objects.forEach((value) => {
        if (value.isIndirect()) {
          if (seen.has(value.asIndirect())) return;
          seen.add(value.asIndirect());
        }
        const form = value.resolve();
        if (name(form.get("Subtype")) === "Form")
          visit(form.get("Resources"), depth + 1);
      });
  };
  visit(pageObject.getInheritable("Resources"), 0);
  return { byName, descendants };
}
// The embedded program of a simple or Type0 font dictionary, or null.
// A font program's glyph advances as MuPDF measures them, or null.
function programAdvance(source, name) {
  if (!source) return null;
  let font = null;
  try {
    font = new mupdf.Font(name, source.bytes);
  } catch {
    return null;
  }
  const cache = new Map();
  const advance = (gid) => {
    if (!cache.has(gid)) {
      try {
        cache.set(gid, font.advanceGlyph(gid, 0));
      } catch {
        cache.set(gid, NaN);
      }
    }
    return cache.get(gid);
  };
  // The glyph this program draws for a character, by its own glyph names.
  advance.encode = (text) => {
    try {
      return font.encodeCharacter(text.codePointAt(0));
    } catch {
      return null;
    }
  };
  return advance;
}
function embeddedProgram(dict) {
  let font = dict.resolve();
  if (font.get("Subtype").isName() && font.get("Subtype").asName() === "Type0")
    font = font.get("DescendantFonts").get(0).resolve();
  const descriptor = font.get("FontDescriptor");
  if (!descriptor.isDictionary()) return null;
  const flags = descriptor.get("Flags"),
    symbolic = flags.isNumber() && (flags.asNumber() & 4) !== 0;
  for (const key of ["FontFile2", "FontFile3", "FontFile"]) {
    const file = descriptor.get(key);
    if (!file.isStream()) continue;
    const subtype = file.get("Subtype"),
      kind =
        key === "FontFile2"
          ? "truetype"
          : key === "FontFile"
            ? "type1"
            : subtype.isName() && subtype.asName() === "OpenType"
              ? "opentype"
              : "cff";
    const buffer = file.readStream();
    try {
      return { kind, bytes: buffer.asUint8Array().slice(), symbolic };
    } finally {
      buffer.destroy();
    }
  }
  return null;
}
// A right-to-left letter drawn off the baseline its drawn neighbours share is
// placed like a mark: fonts that map a positioned mark to the letter of its
// cluster (a fathatan over lam-alef named "ا") are corrected only by a
// reviewed outline.
const rightToLeftLetter = /^[\p{Script=Arabic}\p{Script=Hebrew}]$/u;
function placedAsMarks(runs) {
  const drawn = runs.flatMap((run) => run.glyphs.map((glyph) => ({ glyph, size: run.size })));
  const placed = new Set();
  drawn.forEach(({ glyph, size }, index) => {
    const before = drawn[index - 1]?.glyph, after = drawn[index + 1]?.glyph,
      near = (a, b) => Math.abs(a.origin[1] - b.origin[1]) <= size * 0.08;
    if (before && after && near(before, after) && !near(glyph, before) &&
        rightToLeftLetter.test(glyph.text ?? "") && /\p{L}/u.test(glyph.text))
      placed.add(glyph);
  });
  return placed;
}
// A character as MuPDF's built-in faces draw it, one face at a time, for
// telling a letter from a symbol under its code (unread-symbols.js).
const ordinaryFaces = ["Times-Roman", "Helvetica", "Times-Italic", "Times-Bold", "Helvetica-Bold", "Helvetica-Oblique",
  "Times-BoldItalic", "Helvetica-BoldOblique", "Courier"];
const faceShapes = new Map();
function* facesOf(text, faces = ordinaryFaces) {
  const em = 100, size = 200, origin = [50, 125], code = text.codePointAt(0);
  for (const face of faces) {
    const key = face + text;
    if (!faceShapes.has(key)) {
      const font = new mupdf.Font(face), gid = font.encodeCharacter(code);
      let shape = null;
      if (gid > 0) {
        const pixmap = new mupdf.Pixmap(mupdf.ColorSpace.DeviceGray, [0, 0, size, size], false),
          device = new mupdf.DrawDevice(mupdf.Matrix.identity, pixmap), drawn = new mupdf.Text();
        try {
          pixmap.clear(255);
          drawn.showGlyph(font, [em, 0, 0, em, 0, 0], gid, code, 0);
          device.fillText(drawn, [1, 0, 0, -1, ...origin], mupdf.ColorSpace.DeviceGray, [0], 1);
          device.close();
          const pixels = pixmap.getPixels(), stride = pixmap.getStride();
          shape = pictureShape({ width: size, height: size, em, origin, dark: (x, y) => pixels[y * stride + x] < 128 });
        } finally {
          drawn.destroy();
          device.destroy();
          pixmap.destroy();
        }
      }
      font.destroy();
      faceShapes.set(key, shape);
    }
    yield faceShapes.get(key);
  }
}
// Whether a merged font's program holds maths symbols (unread-symbols.js),
// looked up once for each program.
function mathsProgram(reader) {
  return (reader.maths ??= (async () => {
    const readings = [];
    for (let gid = 1; reader.fingerprintOf && gid < 2000; gid++) {
      const fingerprint = reader.fingerprintOf(gid);
      readings.push(fingerprint ? (shippedReading("outline:" + await fingerprint) ?? "") : "");
    }
    return holdsMaths(readings);
  })());
}
// Zapf Dingbats 0x33 (a19) and 0x38 (a24). These are candidates, not
// replacements: merged subsets also draw ordinary digits under these codes.
const zapfFont = (name) => name === "ZapfDingbatsITC" || name === "ZapfDingbats";
const zapfMarks = new Map([["3", glyphNameText("a19", true)], ["8", glyphNameText("a24", true)]]);
const profileFont = /^Arial(?:-Bold|-Italic)?MT$/;
const profileText = /^[A-Za-z0-9]$/;

// The PDF dictionary, not just the face name, determines the numbering.
// A damaged dictionary can still be useful for ordinary outline recovery.
function encodingProfile(value, source) {
  if (!source || source.symbolic) return null;
  try {
    const dict = value.resolve(), subtype = dict.get("Subtype");
    if (!subtype.isName()) return null;
    if (subtype.asName() === "Type1" && source.kind === "cff") return "simpleCff";
    if (subtype.asName() === "TrueType" && source.kind === "truetype") {
      const encoding = dict.get("Encoding");
      if (encoding.isName() && encoding.asName() === "WinAnsiEncoding") return "trueTypeWinAnsi";
    }
  } catch {}
  return null;
}

function profileGid(reader, text) {
  return reader.profile === "trueTypeWinAnsi" ? text.codePointAt(0) - 29 : reader.advance?.encode(text);
}

// A Latin-looking code inside a shaped run is not independent evidence.
function ordinaryRun(run) {
  return run.glyphs.every(({ text, gid, writingMode }) => {
    if (writingMode !== 0 || gid <= 0 || !text || text.length !== 1) return false;
    if (text >= " " && text <= "~") return true;
    return !hasRightToLeft(text) && !/[\p{L}\p{Nd}\p{M}\p{C}\uFFFD]/u.test(text);
  });
}

// Identify drawn glyphs whose text no reader can show, or that are placed like
// marks, from confirmed human assignments and their embedded font programs.
// Check readable slots against exact outlines, including ordinary printable
// codes in the main font. Never infer a replacement from frequency or GID.
// Keyed "font id:gid"; dictionaries sharing a name must agree.
async function identifyGlyphs(evidence, fontNames, pageObject, registry, programs, assignments, symbols, fontReport) {
  const wanted = new Map(), trusted = new Set(), blank = new Set();
  const dominant = new Set(), protectedSlots = new Set();
  const inputs = evidence.glyphs.inputs;
  const suspect = placedAsMarks(evidence.textRuns);
  const counts = new Map();
  for (const run of evidence.textRuns) counts.set(run.font, (counts.get(run.font) ?? 0) + run.glyphs.length);
  const bulk = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
  // A font that draws one character with several glyphs merges fonts: a
  // distributor's single "AllAndNone" font holds the body faces and the
  // MathType symbols, whose codes print as letters ("i" for θ). Every glyph
  // of it is checked against reviewed outlines, as a stray font's are.
  const drawnAs = new Map(), merged = new Set();
  for (const run of evidence.textRuns)
    for (const glyph of run.glyphs) {
      if (!(glyph.gid > 0) || !glyph.text?.trim()) continue;
      const key = run.font + "\u0000" + glyph.text, gid = drawnAs.get(key);
      if (gid === undefined) drawnAs.set(key, glyph.gid);
      else if (gid !== glyph.gid) merged.add(run.font);
    }
  for (const run of evidence.textRuns) {
    const protect = run.font === bulk && !ordinaryRun(run);
    for (const glyph of run.glyphs) {
      const text = glyph.text ?? "\ufffd";
      const name = evidence.fonts[run.font].name;
      if (!(glyph.gid > 0)) continue;
      // A Symbol font subset's own glyph names outrank its text (symbolFonts).
      const missing = undecodable(registry.normalise(text, name));
      const odd = missing || suspect.has(glyph) || symbolFonts.has(name);
      const dingbat = zapfFont(name) && zapfMarks.has(text);
      if (!odd && !dingbat && run.font === bulk && !merged.has(run.font) && !codedMathsFont(name)) {
        if (protect) protectedSlots.add(glyph.gid);
        else if (/^[!-~]$/.test(text)) dominant.add(glyph.gid);
        continue;
      }
      if (!wanted.has(run.font)) wanted.set(run.font, new Set());
      wanted.get(run.font).add(glyph.gid);
      if (odd) trusted.add(run.font + ":" + glyph.gid);
      if (missing) blank.add(run.font + ":" + glyph.gid);
    }
  }
  // Word's converted TrueType subsets ("TTFB7o00", one per equation) keep no
  // family or style, nor an italic flag or angle, for their faces either.
  const unstyled = new Set(
    [...counts.keys()].filter((id) => !evidence.fonts[id].italic && /^TT[0-9A-F]+o\d\d$/i.test(evidence.fonts[id].name)),
  );
  const identities = new Map(), styles = new Map();
  for (const gid of dominant)
    if (protectedSlots.has(gid) || wanted.get(bulk)?.has(gid)) dominant.delete(gid);
  if (!wanted.size && !merged.size && !unstyled.size && !dominant.size) return { identities, styles, italic: new Set() };
  const advances = new Map();
  for (const run of evidence.textRuns)
    for (const glyph of run.glyphs)
      if (glyph.gid > 0 && glyph.intrinsicAdvance != null)
        (advances.get(run.font) ?? advances.set(run.font, new Map()).get(run.font)).set(glyph.gid, glyph.intrinsicAdvance);
  // The one character each glyph id of a font is printed as (null if several).
  const printed = new Map(), competing = new Map();
  for (const run of evidence.textRuns)
    for (const glyph of run.glyphs) {
      if (!(glyph.gid > 0)) continue;
      const key = run.font + ":" + glyph.gid, text = glyph.text ?? null;
      if (printed.has(key) && printed.get(key) !== text) {
        if (!competing.has(key)) competing.set(key, new Set([printed.get(key)]));
        competing.get(key).add(text);
        printed.set(key, null);
      } else printed.set(key, text);
    }
  const dicts = pageFontDicts(pageObject);
  function readersFor(id, gids) {
    // MuPDF keeps at most 31 characters of a font name.
    const full = fontNames.get(id) ?? "";
    const candidates = new Map();
    const named = (base) => base === full || (full.length >= 31 && base.startsWith(full));
    for (const [base, values] of [...dicts.byName.keys()].some(named) ? dicts.byName : dicts.descendants)
      if (named(base))
        for (const value of values)
          candidates.set(
            value.isIndirect() ? value.asIndirect() : Symbol(),
            value,
          );
    let readers = [];
    for (const [key, value] of candidates) {
      if (!programs.has(key)) {
        let source = null;
        try {
          source = embeddedProgram(value);
        } catch {}
        const reader = source
          ? fontProgram(source, fontReport?.fingerprints)
          : { identify: async () => ({ text: null, reason: "no embedded font program" }) };
        reader.advance = programAdvance(source, full);
        if (profileFont.test(evidence.fonts[id].name)) reader.profile = encodingProfile(value, source);
        if (typeof key === "number") programs.set(key, reader);
        readers.push(reader);
      } else readers.push(programs.get(key));
    }
    // Several dictionaries can share one subset name (a Type0 and a Type1
    // SymbolMT on one page). The one drawn has the glyph advances MuPDF
    // measured for this font; keep those when any match.
    if (readers.length > 1) {
      const drawn = advances.get(id) ?? new Map();
      const matching = readers.filter((reader) =>
        [...gids].every((gid) => drawn.has(gid) && Math.abs((reader.advance?.(gid) ?? NaN) - drawn.get(gid)) < 1e-3));
      if (matching.length) readers = matching;
    }
    return { full, readers };
  }
  // A code only nominates a Zapf glyph name. The drawing must support it
  // independently, and the same slot must not carry conflicting readings.
  const mixedRuns = new Map();
  function dingbatReading(id, gid, font, reader, result) {
    if (!result.fingerprint || !(zapfFont(font) || mergedFont(font))) return null;
    const code = printed.get(id + ":" + gid), mark = zapfMarks.get(code);
    if (!mark || registry.normalise(code, font) !== code) return null;
    // Identities apply to the entire page slot: abstain if even one use
    // is part of a shaped, vertical or mixed-script run.
    if (!mixedRuns.has(id)) {
      const excluded = new Set();
      for (const run of evidence.textRuns)
        if (run.font === id && !ordinaryRun(run))
          for (const glyph of run.glyphs) excluded.add(glyph.gid);
      mixedRuns.set(id, excluded);
    }
    if (mixedRuns.get(id).has(gid)) return null;
    const { fingerprint, key } = result, comparison = fingerprint + code;
    if (!symbols.dingbats.has(comparison)) {
      const [reference] = facesOf(mark, ["ZapfDingbats"]);
      const shape = glyphShape(reader.outline(gid));
      symbols.dingbats.set(comparison, matchesDingbat(shape, reference, facesOf(code)));
    }
    return symbols.dingbats.get(comparison) ? { text: mark, rule: "glyph-reference", fingerprint, key } : null;
  }
  // A maths font's private code read as text although no outline names the
  // glyph and it is drawn unlike that character in any ordinary face: an
  // unread symbol, kept with its shape (unread-symbols.js).
  const words = new Map();
  async function unreadSymbol(id, gid, readers, results) {
    const text = printed.get(id + ":" + gid), font = evidence.fonts[id].name, merged = mergedFont(font);
    if (!codedMathsFont(font) || !checkedCode(text) || registry.normalise(text, font) !== text) return null;
    if (merged) {
      if (!words.has(id)) words.set(id, plainlyText(evidence.textRuns.filter((run) => run.font === id).map((run) => run.glyphs)));
      if (words.get(id).has(gid)) return null;
    }
    let drawn = results.map((result, i) => ({ ...result, reader: readers[i] })).filter((result) => result.fingerprint);
    // Same-named subsets numbered differently: the one that names this glyph
    // for the character (see below).
    if (new Set(drawn.map((result) => result.fingerprint)).size > 1)
      drawn = drawn.filter((result) => result.reader.advance?.encode?.(text) === gid);
    if (new Set(drawn.map((result) => result.fingerprint)).size !== 1) return null;
    const [{ fingerprint, key, reader }] = drawn, known = fingerprint + text;
    if (!symbols.checked.has(known)) {
      const shape = glyphShape(reader.outline(gid), advances.get(id)?.get(gid));
      // Only the shape comparison is reusable. Maths membership and word
      // context belong to the actual programme and occurrence.
      symbols.checked.set(known, shape && unlikeEvery(shape, facesOf(text)) ? shape : null);
    }
    const shape = symbols.checked.get(known);
    if (!shape || (merged && (!alsoDrawnAs(text).every((other) => unlikeEvery(shape, facesOf(other))) ||
        !await mathsProgram(reader)))) return null;
    const marker = retainSymbol(symbols.shapes, fingerprint, shape.symbol);
    return { text: marker ?? "\ufffd", rule: "unread-symbol", fingerprint, key, sourceOnly: !marker,
      reason: marker ? "unlike the character of its code" : "shape limit reached; see original region" };
  }
  const hollow = [];
  let ordinary;
  function exclusion(id, readers) {
    if (merged.has(id) || !(ordinary ??= evidence.textRuns.every(ordinaryRun))) return "excludedContext";
    if (!profileFont.test(evidence.fonts[id].name)) return "unsupported";
    if (readers.length > 1) return "ambiguous";
    return readers[0]?.profile ? null : "unsupported";
  }
  // Keep separate advance checks for ordinary and damaged slots. Neither
  // group may discard a candidate dictionary needed by the other.
  const groups = [...wanted];
  if (dominant.size) groups.push([bulk, dominant]);
  for (const [id, gids] of groups) {
    const { full, readers } = readersFor(id, gids);
    const font = full.replace(/^(?:[A-Z]{6}\+)+/, "");
    const survey = gids === dominant ? fontReport?.dominant : fontReport;
    const excluded = survey || readers[0]?.profile ? exclusion(id, readers) : "unsupported";
    const candidate = excluded ? null : readers[0];
    for (const gid of gids) {
      const outlineOnly = !trusted.has(id + ":" + gid);
      const text = outlineOnly && printed.get(id + ":" + gid);
      const ascii = text && profileText.test(text);
      if (ascii && survey) {
        survey.asciiChecks++;
        if (excluded) survey[excluded]++;
      }
      if (ascii && candidate && fontReport?.shortcutEnabled && gids !== dominant) {
        // A first lookup is mandatory. Only reuse a non-empty, unassigned
        // outline whose exact reading also agreed with the encoding profile.
        const slot = candidate.slots?.get(gid);
        if (slot?.text === text && assignments[slot.key] == null) {
          inputs[slot.key] = null;
          fontReport[candidate.profile].matched++;
          fontReport.shortcuts++;
          continue;
        }
      }
      const results = await Promise.all(
        readers.map((reader) => reader.identify(gid, font, assignments, { outlineOnly, inputs })),
      );
      // Style belongs to the drawing, independent of what the character
      // means. Reuse existing fingerprints; never guess between subsets.
      if ((merged.has(id) || mergedFont(font)) && results[0]?.fingerprint) {
        const fingerprint = results[0].fingerprint, style = outlineStyle(fingerprint);
        if (style && results.every(r => r.fingerprint === fingerprint))
          styles.set(id + ":" + gid, style);
      }
      if (readers.length === 1 && results[0].fingerprint && !results[0].text &&
          printed.get(id + ":" + gid) === "\ufffd") {
        const reader = readers[0], bars = reader.bars ??= new Map();
        if (!bars.has(gid)) bars.set(gid, barOutline(reader.outline(gid)));
        results[0].bars = bars.get(gid);
      }
      if (ascii && candidate) {
        const expected = profileGid(candidate, text), result = results[0];
        if (fontReport?.shortcutEnabled && expected === gid && result.fingerprint && !result.text && !result.rule)
          (candidate.slots ??= new Map()).set(gid, { text, key: result.key });
        fontReport?.check(evidence.number, font, candidate.profile, text, gid, expected, result, gids === dominant);
        // Numbering can disagree even when the character is correct. It is
        // evidence to report, never a reason by itself to change the text.
        if (expected > 0 && expected !== gid) {
          results[0] = { ...result, reason: "encoding profile disagrees", profile: candidate.profile, expected };
          identities.set(id + ":" + gid, results[0]);
        }
      }
      if (gids === dominant) {
        const readings = new Set(results.map(result => result.text));
        if (readings.size > 1) identities.set(id + ":" + gid,
          { text: null, reason: "font dictionaries disagree", alternatives: [...readings] });
        else if (results[0]?.text && text) identities.set(id + ":" + gid, results[0]);
        continue;
      }
      if (outlineOnly && !results.some((result) => result.text)) {
        // A sign that draws nothing: Word's converted symbol subsets set a
        // blank glyph under "=" beside their ⩽ ("x ⩽ 3"). It is a space.
        if (results.length && results.every((result) => result.empty) && unstyled.has(id) &&
            /^[^\p{L}\p{N}\s]$/u.test(printed.get(id + ":" + gid) ?? "")) {
          identities.set(id + ":" + gid, { text: " ", rule: "empty-glyph" });
          continue;
        }
        if (results.length && results.every((result) => result.blank)) { hollow.push([id, gid]); continue; }
        const dingbat = readers.length === 1 && dingbatReading(id, gid, font, readers[0], results[0]);
        const reading = dingbat || await unreadSymbol(id, gid, readers, results);
        if (reading) identities.set(id + ":" + gid, reading);
        continue;
      }
      // A glyph without Unicode that draws nothing is a space (one that takes
      // no room is left out of the text below): a file whose fonts keep no
      // codes is read by its outlines, and a space has none.
      if (blank.has(id + ":" + gid) && results.length && results.every((result) => result.empty)) {
        identities.set(id + ":" + gid, { text: " ", empty: true, rule: "empty-glyph" });
        continue;
      }
      // A same-named subset that leaves the glyph empty has no reading to
      // set against the one whose program draws it.
      let drawing = readers;
      if (results.some((result) => result.text) && results.some((result) => !result.text && result.empty)) {
        drawing = readers.filter((_, i) => results[i].text || !results[i].empty);
        results.splice(0, results.length, ...results.filter((result) => result.text || !result.empty));
      }
      let texts = new Set(results.map((result) => result.text));
      // Same-named subsets that number their glyphs differently (one holds
      // only ∪ as ",", the other ∩ as "+" and ∪ as ",") disagree on a glyph
      // id: the dictionary drawn is the one whose program names that glyph
      // for the character printed.
      if (texts.size > 1 && printed.has(id + ":" + gid)) {
        const text = printed.get(id + ":" + gid);
        const named = results.filter((_, i) => text && drawing[i].advance?.encode?.(text) === gid);
        if (named.length && new Set(named.map((result) => result.text)).size === 1) {
          results.splice(0, results.length, ...named);
          texts = new Set(results.map((result) => result.text));
        }
      }
      identities.set(
        id + ":" + gid,
        !results.length
          ? { text: null, reason: "font dictionary not found" }
          : texts.size === 1
            // Of dictionaries that agree, the one whose program draws the
            // glyph carries its outline (a same-named subset may leave the
            // glyph empty).
            ? results.find((result) => result.fingerprint) ?? results[0]
            : { text: null, reason: "font dictionaries disagree", alternatives: [...texts] },
      );
    }
  }
  // A font that a reviewed outline shows to print another character than its
  // code ("R" for an equation's "=") proves nothing by its codes: a glyph of
  // it that draws nothing is a blank, whatever its code says ("=").
  for (const [id, gid] of hollow) {
    const lies = [...identities].some(([key, result]) => key.startsWith(id + ":") && result.rule === "glyph-outline" && printed.get(key) && result.text !== printed.get(key));
    if (lies && printed.get(id + ":" + gid)?.trim()) identities.set(id + ":" + gid, { text: " ", rule: "empty-outline" });
  }
  // A glyph without Unicode in a font that shares its name with another font
  // on the page reads as that font's drawn glyph of identical outline: Word
  // embeds a second, renumbered ArialMT subset without ToUnicode for labels
  // in structural formulae. Outlines that read two ways are left alone.
  const blind = new Map();
  for (const [key, result] of identities)
    if (!result.text && result.fingerprint && blank.has(key)) {
      const id = key.slice(0, key.lastIndexOf(":"));
      if (!blind.has(id)) blind.set(id, []);
      blind.get(id).push([key, result.fingerprint]);
    }
  for (const [id, glyphs] of blind) {
    const name = evidence.fonts[id]?.name, readable = new Map();
    for (const run of evidence.textRuns) {
      if (run.font === id || evidence.fonts[run.font]?.name !== name) continue;
      for (const glyph of run.glyphs) {
        // The sibling's own reading: its identified text, else its normalised text.
        const text = identities.get(run.font + ":" + glyph.gid)?.text ??
          (glyph.text?.trim() ? registry.normalise(glyph.text, name) : null);
        if (glyph.gid > 0 && text && !undecodable(text))
          (readable.get(run.font) ?? readable.set(run.font, new Map()).get(run.font)).set(glyph.gid, text);
      }
    }
    const shapes = new Map();
    for (const [sibling, texts] of readable) {
      const { full, readers } = readersFor(sibling, texts.keys());
      if (readers.length !== 1) continue;
      for (const [gid, text] of texts) {
        const { fingerprint } = await readers[0].identify(gid, full.replace(/^(?:[A-Z]{6}\+)+/, ""), {}, { outlineOnly: true });
        if (fingerprint) shapes.set(fingerprint, shapes.has(fingerprint) && shapes.get(fingerprint) !== text ? null : text);
      }
    }
    // Else a reviewed letter shape (glyph-outlines.js blankOutlines).
    for (const [key, fingerprint] of glyphs)
      if (shapes.get(fingerprint))
        identities.set(key, { text: shapes.get(fingerprint), rule: "sibling-outline", fingerprint });
      else if (blankOutlines[fingerprint])
        identities.set(key, { text: blankOutlines[fingerprint], rule: "blank-outline", fingerprint });
  }
  // A merged or unstyled font keeps no italic flag or style name for its
  // faces; the outline of each letter tells (glyph-identity.js outlineItalic).
  const italic = new Set();
  const anonymous = [...counts.keys()].filter(id => mergedFont(evidence.fonts[id].name));
  for (const id of new Set([...merged, ...unstyled, ...anonymous])) {
    const letters = new Map();
    for (const run of evidence.textRuns)
      if (run.font === id)
        for (const glyph of run.glyphs) {
          const text = identities.get(id + ":" + glyph.gid)?.text ?? glyph.text ?? "";
          // The Greek of a converted Symbol font leans by design: left
          // undecided.
          if (glyph.gid > 0 && /^\p{L}$/u.test(text) &&
              (merged.has(id) || /^[A-Za-z]$/.test(text)))
            letters.set(glyph.gid, text);
        }
    if (!letters.size) continue;
    const { readers } = readersFor(id, letters.keys());
    if (readers.length !== 1 || !readers[0].italic) continue;
    for (const [gid, text] of letters) {
      if (styles.get(id + ":" + gid)?.italic != null) continue;
      const shape = /^[CcOoeSsε]$/u.test(text) ? "round" : /^[xX]$/.test(text) ? "crossed"
        : /^[zZ]$/.test(text) ? "zigzag" : text === "y" ? "tailed" : null;
      if (readers[0].italic(gid, shape)) italic.add(id + ":" + gid);
    }
  }
  for (const [key, readings] of competing) {
    const prior = identities.get(key);
    identities.set(key, { ...prior, reason: prior?.reason ?? "multiple readings for the same slot",
      alternatives: [...new Set([...readings, ...(prior?.alternatives ?? [])])] });
  }
  return { identities, styles, italic };
}
const codeLabel = (text) =>
  Array.from(text, (c) =>
    "U+" + c.codePointAt(0).toString(16).toUpperCase().padStart(4, "0"),
  ).join(" ");
function textEvidence(list, evidence, registry, identities, styles, italic) {
  const structured = list.toStructuredText(
    "preserve-ligatures,preserve-whitespace",
  );
  const lines = [],
    raw = new Map(),
    owner = new WeakMap(),
    drawings = new WeakMap(),
    unresolved = new Map();
  const trace = new Map(),
    advances = new Map();
  const glyphKey = (font, origin) =>
    JSON.stringify([font, ...origin.map((value) => Math.round(value * 1000))]);
  // Printed glyphs by character, to tell a halo or an overprint of printed
  // text (white under black map labels) from unprinted text.
  const printed = new Map();
  for (const run of evidence.textRuns)
    for (const glyph of run.glyphs) {
      const key = glyphKey(run.font, glyph.origin);
      if (!trace.has(key)) trace.set(key, []);
      trace.get(key).push(glyph);
      if (!glyph.unprinted) (printed.get(glyph.text) ?? printed.set(glyph.text, []).get(glyph.text)).push(glyph.origin);
    }
  let line, chars, expanded;
  // MuPDF may list the vowel sign that ends a right-to-left line first on the
  // line it read before. No glyph is drawn there: the sign goes to the last
  // letter of the line it is drawn on, once that line is read.
  let carried = [];
  const carrySigns = () => {
    const size = line.spans[0].size;
    const first = chars[0], base = chars.find((char) => !/^\p{M}$/u.test(char.c));
    const last = chars.filter((char) => /\p{L}/u.test(char.c)).sort((a, b) => a.bbox[0] - b.bbox[0])[0];
    if (/^\p{M}$/u.test(first.c) && expanded.has(first) && base && last && chars[1]) {
      const at = (glyph, x, y) => Math.abs(glyph.origin[0] - x) < 0.5 && Math.abs(glyph.origin[1] - y) < 0.5;
      const own = evidence.textRuns.some((run) => run.glyphs.some((glyph) =>
        glyph.text === first.c && at(glyph, base.bbox[0], base.origin[1])));
      const span = line.spans[0];
      if (!own && span.text.startsWith(first.c) && printed.has(first.c)) {
        carried.push(first);
        chars.shift();
        if (span.text === first.c) line.spans.shift();
        else span.text = span.text.slice(first.c.length);
      }
    }
    if (!last) return;
    carried = carried.filter((char) => {
      const drawn = printed.get(char.c).find(([x, top]) =>
        x >= last.bbox[0] - 2 && x <= last.bbox[2] && Math.abs(last.origin[1] - top) < size / 2 &&
        !chars.some((other) => other.c === char.c && Math.abs(other.bbox[0] - x) < 2));
      if (!drawn) return true;
      const span = owner.get(last), placed = { ...char, origin: [...drawn], bbox: [drawn[0], last.bbox[1], drawn[0], last.bbox[3]] };
      chars.splice(chars.indexOf(last) + 1, 0, placed);
      owner.set(placed, span);
      return false;
    });
  };
  try {
    structured.walk({
      beginLine(bbox, wmode, direction) {
        line = {
          text: "",
          bbox: [...bbox],
          direction: [...direction],
          spans: [],
        };
        chars = [];
        expanded = new Set();
      },
      onChar(c, origin, font, size, quad) {
        const id = String(font.pointer);
        const info = (evidence.fonts[id] ??= fontInfo(font));
        const flags =
          (info.bold ? 16 : 0) |
          (info.italic ? 2 : 0) |
          (info.monospace ? 8 : 0) |
          (info.serif ? 4 : 0);
        const bbox = quadBox(quad),
          previous = line.spans.at(-1);
        if (!info.bold && size > 0 && line.direction[0] > 0.999 && /^[a-z]$/.test(c)) {
          const byChar = advances.get(id) ?? new Map();
          advances.set(id, byChar);
          (byChar.get(c) ?? byChar.set(c, []).get(c)).push(((bbox[2] - bbox[0]) / size) * 1000);
        }
        // The two origins of one glyph can round apart by a thousandth.
        let positioned = trace.get(glyphKey(id, origin));
        for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]])
          positioned ??= trace.get(glyphKey(id, [origin[0] + dx / 1000, origin[1] + dy / 1000]));
        positioned ??= [];
        // The upstream structured-text wrapper uses fromCharCode. Recover
        // supplementary code points only when the device trace corroborates it.
        const supplementary = positioned.filter(
          (glyph) =>
            glyph.text?.codePointAt(0) > 0xffff &&
            String.fromCharCode(glyph.text.codePointAt(0)) === c,
        );
        if (supplementary.length === 1) c = supplementary[0].text;
        const matched = positioned.filter((glyph) => glyph.text === c);
        if (matched.length === 1) {
          matched[0].bbox = bbox;
          matched[0].bboxKind = "layout";
        }
        // The missing glyph of a subset, mapped to a code no character has
        // (U+0E00 after ⩽), is the space it leaves.
        if (matched.length && /^\p{Cn}$/u.test(c) && matched.every((glyph) => glyph.gid === 0)) c = " ";
        // Unprinted text (paper white on blank paper) is not read.
        if (positioned.length && positioned.every((glyph) => glyph.unprinted) &&
            !printed.get(c)?.some(([x, y]) => Math.abs(x - origin[0]) < 1 && Math.abs(y - origin[1]) < 1)) {
          font.destroy();
          return;
        }
        // Devanagari fonts may map each part of a vowel sign to the sign
        // ("पााठ"); a dependent sign never repeats, so the second is dropped.
        if (devanagariSign.test(c) && chars.at(-1)?.c === c && chars.at(-1)?.font === info.name) {
          font.destroy();
          return;
        }
        // A space set back inside the ligature before it ("ﬁ" | " " | "ne") is
        // kerning left by the typesetter, not a gap between words.
        if (c === " " && chars.length && line.direction[0] > 0.999) {
          let at = chars.length - 1;
          while (at > 0 && expanded.has(chars[at])) at--;
          const drawn = chars[at];
          if ((at < chars.length - 1 || /^[\ufb00-\ufb06]$/.test(drawn.c)) &&
              origin[0] > drawn.bbox[0] && origin[0] < drawn.bbox[2] - size * 0.1) {
            font.destroy();
            return;
          }
        }
        // One drawn glyph (or identical overprints) identifies the character.
        const gid =
          matched.length && matched.every((glyph) => glyph.gid === matched[0].gid)
            ? matched[0].gid
            : null;
        // A glyph without Unicode that draws nothing and takes no room (no
        // width, or the next glyph is drawn at its origin) is not text: an
        // empty glyph set at the start of every paragraph. Nor is one under
        // a tenth of an em wide (a typesetter's "vthinspace" around scripts).
        if (gid != null && identities.get(id + ":" + gid)?.empty && undecodable(registry.normalise(c, info.name)) &&
            (Math.min(bbox[2] - bbox[0], bbox[3] - bbox[1]) < 0.05 || bbox[2] - bbox[0] < 0.1 * size || positioned.some((glyph) => glyph.text !== c && glyph.text?.trim()))) {
          font.destroy();
          return;
        }
        // The older maths fonts print ↦ as TeX does: a widthless bar (named
        // "mapsto") and the arrow drawn next at its origin. The bar reads ↦
        // and takes the arrow's room; the arrow is no second character.
        const bar = chars.at(-1), struck = bar && Math.abs(origin[0] - bar.origin[0]) < 0.05 && Math.abs(origin[1] - bar.origin[1]) < 0.05;
        if (struck && bar.decoded === "\u21a6" && bar.decoded_by === "glyph-name" && bar.bbox[2] - bar.bbox[0] < 0.05 &&
            registry.normalise(c, info.name) === "\u2192") {
          bar.bbox = union([bar.bbox, bbox]);
          if (previous) previous.bbox = union([previous.bbox, bbox]);
          font.destroy();
          return;
        }
        // Likewise a widthless stroke (read ≠ by its outline) struck through
        // the "=" printed just before it at its origin: the "=" reads ≠.
        if (struck && bbox[2] - bbox[0] < 0.05 && gid != null && identities.get(id + ":" + gid)?.text === "\u2260" &&
            (bar.decoded ?? registry.normalise(bar.c, bar.font)) === "=") {
          bar.decoded = "\u2260";
          bar.decoded_by = "glyph-outline";
          font.destroy();
          return;
        }
        // A letter whose outline leans, in a font without styles, is italic:
        // it takes a span of its own, flagged so, as a font of its own would.
        // (The maths fonts' own z, "zmath", is an italic letter.)
        const style = gid != null ? styles.get(id + ":" + gid) : null;
        const leaning = style?.italic ?? (gid != null && (italic.has(id + ":" + gid) || identities.get(id + ":" + gid)?.name === "zmath"));
        const spanFlags = leaning ? flags | 2 : style?.italic === false ? flags & ~2 : flags;
        if (previous && previous.font_id === id && previous.size === size &&
            (previous.flags & 2) === (spanFlags & 2)) {
          previous.text += c;
          previous.bbox = union([previous.bbox, bbox]);
        } else
          line.spans.push({
            text: c,
            font: info.name,
            font_id: id,
            flags: spanFlags,
            size,
            origin: [...origin],
            bbox,
          });
        const odd = undecodable(registry.normalise(c, info.name));
        // Match on the provider character, then consume the shared decision.
        const looked = gid != null ? identities.get(id + ":" + gid) : null;
        const identity = odd || looked?.text ? looked : null;
        const char = {
          c,
          origin: [...origin],
          bbox,
          font: info.name,
          size,
          ...(leaning ? { italic: true } : {}),
          ...(style ? { ...style, outlineStyle: style } : {}),
          ...(c === "\ufffd" && positioned.length === 1
            ? { gid: positioned[0].gid }
            : odd && c !== "\ufffd" && gid != null
              ? { gid }
              : {}),
          ...(identity?.text
            ? {
                decoded: matched[0].reading ?? identity.text,
                decoded_by: identity.rule,
                ...(identity.key ? { glyph_key: identity.key } : {}),
              }
            : {}),
        };
        owner.set(char, line.spans.at(-1));
        if (gid != null) drawings.set(char, matched);
        // A character without width that no widthless glyph drew: the rest of
        // a ligature's text (bidi.js ligatureTails).
        if (bbox[2] - bbox[0] < 0.05 && !positioned.some((glyph) => glyph.gid >= 0 && glyph.text === c && Math.abs(glyph.intrinsicAdvance ?? 0) < 0.001))
          expanded.add(char);
        if ((odd && !identity?.text && gid > 0 && !identity?.empty) || identity?.rule === "unread-symbol")
          unresolved.set(char, { id, gid, identity });
        chars.push(char);
        font.destroy();
      },
      endLine() {
        if (!line.spans.length) return;
        if (hasRightToLeft(line.spans.map((span) => span.text).join(""))) {
          // Right-to-left script: the reading order comes from glyph positions,
          // and the spans are rebuilt in that order from the drawn ones.
          carrySigns();
          const ordered = logicalOrder(chars, expanded),
            rebuilt = [];
          // A ligature read whole from its outline ("لا") whose other letters
          // the text layer lists too reads once.
          ordered.forEach((char, index) => {
            const [first, ...rest] = Array.from(char.decoded ?? "");
            if (rest.length && first === char.c && !expanded.has(char) && rest.every((c, k) => expanded.has(ordered[index + 1 + k]) && ordered[index + 1 + k].c === c))
              for (const field of ["decoded", "decoded_by", "glyph_key"]) delete char[field];
          });
          for (const char of ordered) {
            const drawn = owner.get(char),
              last = rebuilt.at(-1);
            if (last?.drawn === drawn) {
              last.span.text += char.c;
              last.span.bbox = union([last.span.bbox, char.bbox]);
            } else
              rebuilt.push({ drawn, span: { ...drawn, text: char.c, origin: [...char.origin], bbox: [...char.bbox] } });
            owner.set(char, rebuilt.at(-1).span);
          }
          line.spans = rebuilt.map((entry) => entry.span);
          chars.splice(0, chars.length, ...ordered);
        } else
        // A span drawn out of reading order (")" before the "1" to its left)
        // reads left to right; overprinted glyphs keep their order.
        for (const span of line.spans) {
          const own = chars.filter((char) => owner.get(char) === span),
            sorted = [...own].sort((a, b) => a.origin[0] - b.origin[0]);
          if (sorted.every((char, index) => char === own[index])) continue;
          if (sorted.some((char, index) => index && sorted[index - 1].bbox[2] - char.bbox[0] > (char.bbox[2] - char.bbox[0]) * 0.5))
            continue;
          if (own.map((char) => char.c).join("") !== span.text) continue;
          span.text = sorted.map((char) => char.c).join("");
          own.map((char) => chars.indexOf(char)).forEach((slot, index) => (chars[slot] = sorted[index]));
        }
        // A leaning letter drawn before the run it stands in, over a space
        // that run leaves for it ("t" then "3 , where" for "3t, where"),
        // takes that space's place.
        if (line.spans.length > 1 && line.direction[0] > 0.999 && !hasRightToLeft(line.spans.map((span) => span.text).join("")))
          for (const letter of [...line.spans]) {
            const drawn = chars.filter((char) => owner.get(char) === letter);
            if (drawn.length !== 1 || !(letter.flags & 2) || !drawn[0].c.trim()) continue;
            const at = line.spans.indexOf(letter), host = line.spans.find((span, index) => index > at && span.font_id === letter.font_id &&
              span.size === letter.size && span.bbox[0] < drawn[0].origin[0] - 0.5 && span.bbox[2] > drawn[0].bbox[2]);
            const own = host ? chars.filter((char) => owner.get(char) === host) : [];
            const space = own.find((char) => !char.c.trim() && Math.abs(char.origin[0] - drawn[0].origin[0]) < 0.5 &&
              Math.abs(char.origin[1] - drawn[0].origin[1]) < 0.5);
            if (!space || own.map((char) => char.c).join("") !== host.text) continue;
            const cut = own.indexOf(space), parts = [own.slice(0, cut), own.slice(cut + 1)].map((list) => list.length
              ? { ...host, text: list.map((char) => char.c).join(""), origin: [...list[0].origin], bbox: union(list.map((char) => char.bbox)) } : null);
            if (!parts[0]) continue;
            own.forEach((char, index) => index !== cut && owner.set(char, parts[index < cut ? 0 : 1]));
            chars.splice(chars.indexOf(drawn[0]), 1);
            chars.splice(chars.indexOf(space), 1, drawn[0]);
            line.spans.splice(at, 1);
            line.spans.splice(line.spans.indexOf(host), 1, ...[parts[0], letter, parts[1]].filter(Boolean));
          }
        // Spans of one font and size are split only by a leaning letter
        // (above); drawn out of reading order (an italic x after the ")" to
        // its right) and side by side, they read left to right as one would.
        if (line.spans.length > 1 && !hasRightToLeft(line.spans.map((span) => span.text).join("")) &&
            line.spans.every((span) => span.font_id === line.spans[0].font_id && span.size === line.spans[0].size)) {
          const sorted = [...line.spans].sort((a, b) => a.bbox[0] - b.bbox[0]);
          if (sorted.some((span, index) => span !== line.spans[index]) &&
              sorted.every((span, index) => !index || sorted[index - 1].bbox[2] <= span.bbox[0] + 0.5)) {
            const own = new Map(line.spans.map((span) => [span, chars.filter((char) => owner.get(char) === span)]));
            if (line.spans.reduce((count, span) => count + own.get(span).length, 0) === chars.length) {
              line.spans = sorted;
              chars.splice(0, chars.length, ...sorted.flatMap((span) => own.get(span)));
            }
          }
        }
        // The italic script l of Cl, Al or Tl is followed by a space that the
        // next glyph is set inside, or one under 0.16 em wide: padding, not a
        // word gap ("NaCl O"). A word gap keeps its room ("C–Cl bond").
        for (let at = chars.length - 2; at > 1; at--) {
          const space = chars[at], l = chars[at - 1], capital = chars[at - 2], next = chars[at + 1];
          if (!/^[ \u2009\u200a\u202f]$/.test(space.c) || l.c !== "l" || !/^[CAT]$/.test(capital.c) || !next.c.trim()) continue;
          // Measured along the line: on a turned page (a landscape mark
          // scheme) the text advances down the page's own axes.
          const span = owner.get(space),
            axis = Math.abs(line.direction[0]) >= Math.abs(line.direction[1]) ? 0 : 1,
            sign = line.direction[axis] < 0 ? -1 : 1,
            along = (point) => sign * point[axis],
            width = space.bbox[axis + 2] - space.bbox[axis],
            end = along(space.origin) + width;
          if (!(owner.get(l)?.flags & 2) || owner.get(capital)?.flags & 2 || owner.get(l) === owner.get(capital)) continue;
          const room = along(next.origin) - along(space.origin);
          if (width <= 0 || room < 0 || (end - along(next.origin) <= width * 0.4 && room >= 0.16 * space.size)) continue;
          const own = chars.filter((char) => owner.get(char) === span);
          if (own.map((char) => char.c).join("") !== span.text) continue;
          const offset = own.slice(0, own.indexOf(space)).reduce((sum, char) => sum + char.c.length, 0);
          span.text = span.text.slice(0, offset) + span.text.slice(offset + 1);
          chars.splice(at, 1);
          if (!span.text) line.spans.splice(line.spans.indexOf(span), 1);
        }
        line.text = line.spans
          .map((span) => span.text)
          .join("")
          .trim();
        const shown = (char) =>
          char.decoded ?? registry.normalise(char.c, char.font);
        for (const span of line.spans) {
          const value = chars
            .filter((char) => owner.get(char) === span)
            .map(shown)
            .join("");
          if (value !== span.text) span.decoded_text = value;
          // MuPDF supplied logical quads, not Canvas ink hulls.
          const spanChars = chars.filter(
            (char) =>
              char.origin[0] >= span.bbox[0] - 0.1 &&
              char.origin[0] <= span.bbox[2] + 0.1,
          );
          if (spanChars.map((char) => char.c).join("") === span.text) {
            const pitch = fixedPitchEvidence(spanChars);
            if (pitch) span.fixed_pitch = pitch;
            if (span.text.includes("\ufffd")) {
              const leaders = decodeLeaders(spanChars, span.size);
              if (leaders.some((c, i) => c !== spanChars[i].c)) {
                span.decoded_text = leaders
                  .map((c, i) =>
                    c !== spanChars[i].c
                      ? registry.normalise(c, span.font)
                      : shown(spanChars[i]),
                  )
                  .join("");
                spanChars.forEach((char, i) => {
                  if (leaders[i] !== char.c) {
                    char.decoded = registry.normalise(leaders[i], span.font);
                    unresolved.delete(char);
                  }
                });
              }
            }
          }
        }
        for (const fragment of splitOffsetDigits(line, chars)) {
          lines.push(fragment);
          raw.set(
            fragment,
            chars.filter(
              // (By its middle: a glyph that starts where the fragment
              // before it ends belongs to its own fragment only.)
              (char) =>
                (char.bbox[0] + char.bbox[2]) / 2 >= fragment.bbox[0] - 0.1 &&
                (char.bbox[0] + char.bbox[2]) / 2 <= fragment.bbox[2] + 0.1,
            ),
          );
        }
      },
    });
  } finally {
    structured.destroy();
  }
  // Observe assignment dependencies at lookup, not after ligatures or
  // brackets have been joined into a different reading.
  const { inputs } = evidence.glyphs;
  // Cluster repairs (ligature tails, overstruck signs, leaders) happen
  // after individual slots were identified. Reconcile on the exact drawing,
  // not by replacing all occurrences of the same character or GID.
  for (const fragment of raw.values())
    for (const char of fragment) {
      const matched = drawings.get(char);
      if (matched) for (const glyph of matched)
        glyph.reading = char.decoded ?? registry.normalise(char.c, char.font);
    }
  lines.splice(0, lines.length, ...partedScripts(joinInterleavedLines(greekWordGaps(singleSpaces(stackedBrackets(marksOverGlyphs(lines, raw, (char) => char.decoded ?? registry.normalise(char.c, char.font)), raw), raw), raw), raw), raw));
  // Subset fonts often have opaque names (TTB70o00) and no bold flag or
  // weight. Their drawn advances still identify the weight.
  for (const id of weightFromAdvances(advances)) {
    if (mergedFont(evidence.fonts[id].name)) continue;
    evidence.fonts[id].bold = true;
    for (const fragment of lines)
      for (const span of fragment.spans)
        if (span.font_id === id) span.flags |= 16;
  }
  if (styles.size)
    for (const line of lines) applyOutlineStyles(line.spans, raw.get(line));
  for (const id of mathItalicFonts(lines, evidence.fonts)) {
    evidence.fonts[id].italic = true;
    for (const fragment of lines)
      for (const span of fragment.spans)
        if (span.font_id === id && !span.style_ranges?.some(range => range.italic === false)) span.flags |= 2;
  }
  lines.sort(
    (a, b) =>
      Math.round(a.bbox[1] / 3) - Math.round(b.bbox[1] / 3) ||
      a.bbox[0] - b.bbox[0],
  );
  // Glyph records keep a font's name alone, which in those subsets does not
  // tell the weight.
  const faces = Object.values(evidence.fonts),
    heavy = new Set(faces.filter((font) => font.bold && !/bold/i.test(font.name) &&
      faces.every((other) => other.name !== font.name || other.bold)).map((font) => font.name));
  evidence.pageText = {
    width: evidence.width,
    height: evidence.height,
    rotation: evidence.rotation,
    printed_label: null,
    lines: Object.fromEntries(
      lines.map((value, index) => [String(index + 1), value]),
    ),
    raw: Object.fromEntries(
      lines.map((value, index) => [
        String(index + 1),
        raw.get(value).map(({ decoded, outlineStyle, ...char }) => ({
          ...char,
          ...(char.bold == null && heavy.has(char.font) ? { bold: true } : {}),
          c: decoded ?? registry.normalise(char.c, char.font),
        })),
      ]),
    ),
    missing: [],
  };
  // Keep separate lines separate until their owning blocks are known.
  const locations = reviewLocations(lines, raw, unresolved, evidence.height);
  const unresolvedGlyphs = new Map();
  for (const [char, { id, gid, identity }] of unresolved) {
    const font = evidence.fonts[id]?.name ?? id, location = locations.get(char) ?? { usage: "unplaced" },
      group = id + ":" + gid + ":" + location.line;
    if (identity?.key) inputs[identity.key] ??= null;
    if (unresolvedGlyphs.has(group)) {
      const entry = unresolvedGlyphs.get(group);
      entry.count++;
      entry.source_regions?.push(char.bbox);
    }
    else
      unresolvedGlyphs.set(group, {
        ...location,
        key: identity?.key ?? null,
        font,
        gid,
        code: codeLabel(char.c),
        name: identity?.name ?? null,
        fingerprint: identity?.fingerprint ?? null,
        reason: identity?.reason ?? "not identified",
        page: evidence.number,
        bbox: char.bbox,
        ...(identity?.sourceOnly ? { source_regions: [char.bbox] } : {}),
        size: char.size,
        count: 1,
      });
  }
  evidence.glyphs.unresolved = [...unresolvedGlyphs.values()];
}
// The visible part of a box inside the current clip; null when nothing shows.
function clipped(box, clip) {
  if (!clip || !box) return box;
  const out = [
    Math.max(box[0], clip[0]),
    Math.max(box[1], clip[1]),
    Math.min(box[2], clip[2]),
    Math.min(box[3], clip[3]),
  ];
  return out[0] <= out[2] && out[1] <= out[3] ? out : null;
}
// Whether a painted box lies wholly outside the current clip.
const outsideClip = (box, clip) => Boolean(clip) && (box[2] < clip[0] - 0.01 || box[0] > clip[2] + 0.01 || box[3] < clip[1] - 0.01 || box[1] > clip[3] + 0.01);
// Paper white in the colour spaces a page fills text with.
function paperWhite(space, color) {
  const name = space?.getName();
  if (!color?.length) return false;
  if (name === "DeviceCMYK") return color.every((value) => value <= 0.001);
  if (name === "DeviceGray" || name === "DeviceRGB") return color.every((value) => value >= 0.999);
  return false;
}
// A filled path, shading or image painted earlier under the point: white text
// there may show (8291 P2: labels over a shaded picture).
function backdrop(evidence, [x, y], shades = []) {
  const covers = (box) => box && box[0] <= x && x <= box[2] && box[1] <= y && y <= box[3];
  return shades.some(covers) || evidence.images.some((image) => covers(image.visibleBox)) ||
    evidence.paths.some((path) => (path.paint === "fill" || path.paint === "eoFill") &&
      path.fillAlpha > 0 && !paperWhite({ getName: () => path.colorSpace }, path.color) && covers(path.visibleBox));
}
function observe(list, evidence, fontNames = new Map()) {
  let seqno = 0;
  // Visible areas of the shadings painted so far.
  const shades = [];
  // Bounding boxes of the active clips; text and mask clips keep the outer area.
  const clips = [];
  const clip = () => clips.at(-1) ?? null;
  const callbacks = Object.fromEntries(
    events.map((name) => [
      name,
      (...args) => {
        const index = seqno++;
        try {
          const operation = { seqno: index, op: name };
          if (name === "beginGroup")
            Object.assign(operation, {
              bbox: [...args[0]],
              colorSpace: args[1]?.getName() ?? null,
              isolated: args[2],
              knockout: args[3],
              blendMode: args[4],
              alpha: args[5],
            });
          if (name === "beginMask")
            Object.assign(operation, {
              bbox: [...args[0]],
              luminosity: args[1],
              colorSpace: args[2]?.getName() ?? null,
              color: [...args[3]],
            });
          if (name === "beginTile")
            Object.assign(operation, {
              area: [...args[0]],
              view: [...args[1]],
              xStep: args[2],
              yStep: args[3],
              matrix: [...args[4]],
            });
          evidence.operations.push(operation);
          if (name === "fillShade") {
            const bounds = args[0].getBounds?.(), box = bounds && transformBox(bounds, args[1]);
            const finite = box?.every(Number.isFinite) ? box : null;
            const shown = finite ? clipped(finite, clip()) : clip() ?? [-Infinity, -Infinity, Infinity, Infinity];
            if (shown) shades.push(shown);
          }
          if (name === "popClip") clips.pop();
          else if (name === "clipPath" || name === "clipStrokePath")
            clips.push(clipped(args[0].getBounds(null, args[2]), clip()) ?? [0, 0, 0, 0]);
          else if (name.startsWith("clip")) clips.push(clip());
          if (
            ["fillPath", "strokePath", "clipPath", "clipStrokePath"].includes(
              name,
            )
          ) {
            const [path, rule, matrix, space, color, alpha] = args,
              stroke = name.includes("Stroke") || name === "strokePath";
            const painted = paints.has(name);
            const value = space ? colorValue(space, color) : null;
            evidence.paths.push({
              seqno: index,
              paint: painted
                ? stroke
                  ? "stroke"
                  : rule
                    ? "eoFill"
                    : "fill"
                : "endPath",
              segments: pathSegments(path),
              matrix: [...matrix],
              bbox: path.getBounds(null, matrix),
              // The part left showing by the active clips; null when hidden.
              visibleBox: painted
                ? clipped(path.getBounds(null, matrix), clip())
                : null,
              hidden: painted && outsideClip(path.getBounds(stroke ? rule : null, matrix), clip()),
              stroke: stroke ? value : null,
              fill: !stroke ? value : null,
              strokeAlpha: stroke ? (alpha ?? 1) : 1,
              fillAlpha: !stroke ? (alpha ?? 1) : 1,
              lineWidth: stroke ? rule.getLineWidth() : 0,
              lineCap: stroke
                ? ["butt", "round", "square", "triangle"][rule.getLineCap()]
                : "butt",
              lineJoin: stroke
                ? ["miter", "round", "bevel", "miter"][rule.getLineJoin()]
                : "miter",
              miterLimit: stroke ? rule.getMiterLimit() : 10,
              dash: stroke ? (rule.getDashes() ?? []) : [],
              dashOffset: stroke ? rule.getDashPhase() : 0,
              clip: !painted
                ? stroke
                  ? "stroke"
                  : rule
                    ? "evenodd"
                    : "nonzero"
                : null,
              colorSpace: space?.getName() ?? null,
              color: color ? [...color] : null,
            });
          } else if (
            ["fillImage", "fillImageMask", "clipImageMask"].includes(name)
          ) {
            const [image, matrix] = args;
            const width = image.getWidth(),
              height = image.getHeight();
            evidence.images.push({
              seqno: index,
              width,
              height,
              matrix: mupdf.Matrix.concat(
                [1 / width, 0, 0, 1 / height, 0, 1],
                matrix,
              ),
              sourceMatrix: [...matrix],
              bbox: transformBox([0, 0, 1, 1], matrix),
              visibleBox: clipped(transformBox([0, 0, 1, 1], matrix), clip()),
              kind: name,
              ...maskInk(name, image, width, height, matrix),
            });
          } else if (
            name === "fillText" ||
            name === "strokeText" ||
            name === "ignoreText"
          ) {
            const text = args[0],
              matrix = name === "strokeText" ? args[2] : args[1];
            // Text filled in paper white on blank paper is not printed (8681
            // P2: a white "[3]" ends every answer line but the last).
            const white = name === "fillText"
              ? paperWhite(args[2], args[3]) || args[4] === 0
              : name === "strokeText" && (paperWhite(args[3], args[4]) || args[5] === 0);
            let run, spanFont;
            text.walk({
              beginSpan(font, trm) {
                spanFont = font;
                const id = String(font.pointer);
                evidence.fonts[id] ??= fontInfo(font);
                if (!fontNames.has(id)) fontNames.set(id, font.getName());
                run = {
                  seqno: index,
                  font: id,
                  size: Math.hypot(trm[0], trm[1]),
                  textMatrix: [...trm],
                  source: [],
                  glyphs: [],
                };
                evidence.textRuns.push(run);
              },
              showGlyph(font, trm, gid, code, wmode) {
                const placement = mupdf.Matrix.concat(trm, matrix);
                const value =
                  code >= 0 && code <= 0x10ffff
                    ? String.fromCodePoint(code)
                    : null;
                const advance = gid >= 0 ? font.advanceGlyph(gid, wmode) : null;
                run.glyphs.push({
                  text: value,
                  gid,
                  origin: placement.slice(4),
                  matrix: placement,
                  intrinsicAdvance: advance,
                  writingMode: wmode,
                  ...(white && !backdrop(evidence, placement.slice(4), shades) ? { unprinted: true } : {}),
                });
                run.source.push({ text: value, gid, width: advance });
              },
              endSpan() {
                spanFont?.destroy();
                spanFont = null;
              },
            });
          }
          if (name === "beginTile") return 0;
        } finally {
          releaseArguments(args);
        }
      },
    ]),
  );
  const device = new mupdf.Device(callbacks);
  try {
    list.run(device, identity);
    device.close();
  } finally {
    device.destroy();
  }
}

// A mask of slanted stripes from edge to edge is hatching kept as a picture:
// how the stripes turn on the page (degrees, clockwise), how far apart they
// stand and how thick they are, in points. Anything else gives nothing.
function hatchOf(image, width, height, sx, sy) {
  let pixmap;
  try { pixmap = image.toPixmap(); } catch { return {}; }
  try {
    const pixels = pixmap.getPixels(), stride = pixmap.getStride(), step = Math.round(stride / width);
    if (step < 1 || pixmap.getWidth() !== width || pixmap.getHeight() !== height) return {};
    const inked = (x, y) => pixels[y * stride + x * step + step - 1] > 127;
    // The stripes met along a row or a column: where each starts, and its length.
    const met = (n, at) => {
      const runs = [];
      for (let i = 0, from = -1; i <= n; i++) {
        const on = i < n && at(i);
        if (on && from < 0) from = i; else if (!on && from >= 0) { if (from > 0 && i < n) runs.push([from, i - from]); from = -1; }
      }
      const gaps = runs.slice(1).map(([v], i) => v - runs[i][0]), apart = gaps.reduce((sum, v) => sum + v, 0) / gaps.length;
      return runs.length >= 3 && gaps.every((v) => Math.abs(v - apart) <= 0.1 * apart + 2) ? { apart, thick: runs.reduce((sum, [, v]) => sum + v, 0) / runs.length, starts: runs.map(([v]) => v) } : null;
    };
    const rows = [0.2, 0.5, 0.8].map((k) => met(width, (x) => inked(x, Math.floor(k * height)))), columns = [0.2, 0.5, 0.8].map((k) => met(height, (y) => inked(Math.floor(k * width), y)));
    const same = (list) => list.every(Boolean) && list.every((one) => Math.abs(one.apart - list[0].apart) <= 0.1 * list[0].apart && Math.abs(one.thick - list[0].thick) <= 0.1 * list[0].apart);
    if (!same(rows) || !same(columns)) return {};
    // Which way they lean: a little further down, each stands to one side.
    const down = Math.max(1, Math.round(columns[0].apart / 4)), middle = Math.floor(height / 2), next = met(width, (x) => inked(x, middle + down));
    if (!next) return {};
    const across = rows[1].apart, shift = ((next.starts[0] - rows[1].starts[0]) % across + across) % across / across;
    if (Math.abs(shift - 0.25) > 0.1 && Math.abs(shift - 0.75) > 0.1) return {};
    const dx = Math.abs(across * sx), dy = Math.abs(columns[0].apart * sy), lean = (shift < 0.5 ? 1 : -1) * Math.sign(sx) * Math.sign(sy), length = Math.hypot(dx, dy);
    return { hatch: { turn: ((Math.atan2(lean * dy, dx) * 180) / Math.PI + 180) % 180, step: (dx * dy) / length, width: ((rows[1].thick / across) * dx * dy) / length } };
  } finally { pixmap.destroy?.(); }
}

// glyphAssignments: confirmed human readings of glyphs, by assignment key.
// A small image mask is a sign drawn as a picture (a vector's arrow set by an
// equation editor whose font was not embedded). Each sign's ink is given as a
// box in page space with twelve column profiles across it (top and bottom of the ink
// in each, as fractions of the box's height; null where a column is blank),
// enough to tell an arrow from a bar or a hat. Larger pictures carry none.
function maskInk(kind, image, width, height, matrix) {
  if (kind === "fillImage" || width * height > 400000) return {};
  const [a, b, c, d, e, f] = matrix;
  // (A mask that is no hatching may still be a sign: ⩽ and … in some mark schemes.)
  if (kind === "clipImageMask" && !b && !c && width >= 100 && height >= 100) {
    const striped = hatchOf(image, width, height, a / width, d / height);
    if (striped.hatch) return striped;
  }
  if (b || c || Math.abs(a) > 150 || Math.abs(d) > 40) return {};
  let pixmap;
  try { pixmap = image.toPixmap(); } catch { return {}; }
  try {
    const pixels = pixmap.getPixels(), stride = pixmap.getStride(), step = Math.round(stride / width);
    if (step < 1 || pixmap.getWidth() !== width || pixmap.getHeight() !== height) return {};
    const inked = (x, y) => pixels[y * stride + x * step + step - 1] > 127;
    // Signs set side by side in one picture are apart by blank columns.
    const filled = [];
    for (let x = 0; x < width; x++) { let any = false; for (let y = 0; y < height && !any; y++) any = inked(x, y); filled.push(any); }
    const spans = [];
    for (let x = 0; x < width; x++) {
      if (!filled[x]) continue;
      const last = spans.at(-1);
      if (last && x - last[1] <= 3) last[1] = x; else spans.push([x, x]);
    }
    if (!spans.length || spans.length > 6) return {};
    const px = (x, y) => [a * (x / width) + e, d * (y / height) + f];
    const ink = spans.map(([x0, x1]) => {
      let y0 = height, y1 = -1;
      for (let y = 0; y < height; y++) for (let x = x0; x <= x1; x++) if (inked(x, y)) { if (y < y0) y0 = y; if (y > y1) y1 = y; break; }
      const columns = [];
      for (let k = 0; k < 12; k++) {
        const from = x0 + Math.floor(((x1 - x0 + 1) * k) / 12), to = Math.max(from + 1, x0 + Math.floor(((x1 - x0 + 1) * (k + 1)) / 12));
        let top = null, bottom = null;
        for (let y = y0; y <= y1; y++) for (let x = from; x < to && x <= x1; x++) if (inked(x, y)) { if (top === null) top = y; bottom = y; break; }
        columns.push(top === null ? null : [(top - y0) / (y1 - y0 + 1), (bottom + 1 - y0) / (y1 - y0 + 1)]);
      }
      const [left, top] = px(x0, y0), [right, bottom] = px(x1 + 1, y1 + 1);
      return { box: [Math.min(left, right), Math.min(top, bottom), Math.max(left, right), Math.max(top, bottom)], columns };
    });
    return { ink };
  } finally { pixmap.destroy?.(); }
}

export function openMupdfEvidence(data, { glyphAssignments = {}, fontReport = null } = {}) {
  const pdf = mupdf.Document.openDocument(data, "application/pdf"),
    pages = new Map(),
    rotations = new Map();
  const registry = unicodeRegistry(unicodeDefaults),
    programs = new Map(),
    // Unread symbols of this document: outlines compared with their code's
    // character, and the internal character and shape of each unread one.
    symbols = { checked: new Map(), shapes: new Map(), dingbats: new Map() };
  if (pdf.needsPassword() || !pdf.countPages()) {
    pdf.destroy();
    throw new Error("PDF is empty or requires a password.");
  }
  function release(number) {
    const retained = pages.get(number);
    if (retained) {
      retained.list.destroy();
      retained.page.destroy();
      pages.delete(number);
    }
  }
  return evidenceDocument({
    symbols: () => new Map([...symbols.shapes.values()].filter(([char]) => char !== "\ufffd")),
    pageCount: pdf.countPages(),
    async readPage(number) {
      const started = performance.now();
      let page = pdf.loadPage(number - 1);
      try {
        const object = page.getObject(),
          rotation =
            rotations.get(number) ?? object.getInheritable("Rotate").asNumber();
        rotations.set(number, rotation);
        object.put("Rotate", 0);
        page.destroy();
        page = pdf.loadPage(number - 1);
        const bounds = page.getBounds(),
          list = page.toDisplayList(false);
        pages.set(number, { page, list });
        const evidence = {
          number,
          width: bounds[2] - bounds[0],
          height: bounds[3] - bounds[1],
          rotation,
          provider: "mupdf-1.28.6",
          userUnit: 1,
          fonts: {},
          glyphs: { inputs: {}, unresolved: [], conflicts: [] },
          textRuns: [],
          paths: [],
          images: [],
          operations: [],
          missing: [
            "Raw tagged-content associations are not yet implemented",
          ],
        };
        const fontNames = new Map();
        observe(list, evidence, fontNames);
        readPrintedInk(evidence);
        Object.assign(pages.get(number), {
          hidden: evidence.unseen.filter((path) => path.hidden).map((path) => path.seqno),
          pieces: new Map(evidence.paths.filter((path) => path.pieces).map((path) => [path.seqno, path.pieces.map((piece) => piece.seqno)])),
        });
        pages.get(number).tiled = evidence.operations.some(
          (operation) => operation.op === "beginTile",
        );
        if (
          evidence.operations.some((operation) =>
            operation.op.startsWith("clip"),
          )
        ) {
          evidence.missing.push(
            "Semantic path visibility within arbitrary clips is not yet evaluated",
          );
        }
        const { identities, styles, italic } = await identifyGlyphs(
          evidence,
          fontNames,
          page.getObject(),
          registry,
          programs,
          glyphAssignments,
          symbols,
          fontReport,
        );
        resolveDrawnText(evidence, registry, identities);
        textEvidence(list, evidence, registry, identities, styles, italic);
        await readDrawnGlyphs(evidence);
        readUnderlines(evidence);
        readRadicals(evidence);
        evidence.timings = { totalMs: performance.now() - started };
        return evidence;
      } catch (error) {
        if (pages.has(number)) release(number);
        else page.destroy();
        throw error;
      }
    },
    capturePage(
      number,
      box,
      { excludedPaints = [], excludedGlyphs = [] } = {},
    ) {
      const { list, tiled, hidden, pieces } = pages.get(number),
        output = new mupdf.Buffer(),
        width = box[2] - box[0],
        height = box[3] - box[1];
      const writer = new mupdf.DocumentWriter(output, "svg", "text=path");
      let target, proxy;
      try {
        target = writer.beginPage([0, 0, width, height]);
        // A line left out takes along every stroke and mark it was printed in.
        const excluded = new Set(excludedPaints.flatMap((id) => pieces.get(id) ?? [id])),
          unseen = new Set(hidden);
        // Replay only what can touch the crop; a figure is not a copy of its page.
        // Unfiltered tiled pages replay whole; otherwise cells pass through.
        // Glyphs extracted as text, by origin: each glyph is shown either as
        // text or in the artwork, never both. The text layer and this display
        // list come from the same page, so origins agree to rounding.
        const glyphs = new Map(),
          matched = new Set();
        for (const point of excludedGlyphs) {
          if (
            !Array.isArray(point) ||
            point.length !== 2 ||
            !point.every(Number.isFinite)
          )
            throw new Error("Invalid excluded glyph origin.");
          const local = [point[0] - box[0], point[1] - box[1]],
            key = Math.round(local[0]) + ":" + Math.round(local[1]);
          if (!glyphs.has(key)) glyphs.set(key, []);
          glyphs.get(key).push(local);
        }
        const textGlyph = ([x, y]) => {
          for (let dx = -1; dx <= 1; dx++)
            for (let dy = -1; dy <= 1; dy++)
              for (const point of glyphs.get(
                Math.round(x) + dx + ":" + (Math.round(y) + dy),
              ) ?? [])
                if (Math.abs(point[0] - x) <= 0.5 && Math.abs(point[1] - y) <= 0.5) {
                  matched.add(point);
                  return true;
                }
          return false;
        };
        if (!tiled || excluded.size || glyphs.size) {
          let index = 0,
            tileDepth = 0;
          const callbacks = Object.fromEntries(
            events.map((name) => [
              name,
              (...args) => {
                try {
                  const current = index++;
                  // Pattern cells use their own coordinates: replay them
                  // whole; the pattern's fill is clipped to the crop anyway.
                  if (name === "beginTile") tileDepth++;
                  if (name === "endTile") tileDepth--;
                  if (tileDepth > 0 || name === "endTile")
                    return target[name](...args);
                  if (paints.has(name) && (excluded.has(current) || unseen.has(current))) return;
                  if (name === "fillPath" || name === "strokePath") {
                    const stroke = name === "strokePath" ? args[1] : null;
                    if (outsideCrop(args[0].getBounds(stroke, args[2]), width, height)) return;
                  }
                  if (
                    (name === "fillImage" || name === "fillImageMask") &&
                    outsideCrop(transformBox([0, 0, 1, 1], args[1]), width, height)
                  )
                    return;
                  // The SVG writer embeds a JPEG's own bytes, and a CMYK JPEG
                  // from a PDF is stored inverted (Adobe), which browsers show
                  // as a negative (Design technology P1 TZ1 HL M25 Figure 1).
                  // Such an image goes in as the RGB pixels MuPDF draws.
                  if (name === "fillImage" && args[0].getColorSpace()?.isCMYK()) {
                    const pixels = args[0].toPixmap(),
                      rgb = pixels.convertToColorSpace(mupdf.ColorSpace.DeviceRGB),
                      mask = args[0].getMask(),
                      image = new mupdf.Image(rgb, mask);
                    try {
                      return target.fillImage(image, ...args.slice(1));
                    } finally {
                      image.destroy();
                      mask?.destroy();
                      rgb.destroy();
                      pixels.destroy();
                    }
                  }
                  if (name === "fillText" || name === "strokeText") {
                    const matrix = name === "strokeText" ? args[2] : args[1],
                      filtered = new mupdf.Text();
                    let shown = 0;
                    try {
                      args[0].walk({
                        showGlyph(font, trm, gid, code, wmode) {
                          const placed = mupdf.Matrix.concat(trm, matrix),
                            point = placed.slice(4);
                          // Two ems each way is wider than any printed glyph.
                          if (
                            outsideCrop(
                              transformBox([-2, -2, 2, 2], placed),
                              width,
                              height,
                            )
                          )
                            return;
                          if (!textGlyph(point)) {
                            filtered.showGlyph(font, trm, gid, code, wmode);
                            shown++;
                          }
                        },
                      });
                      if (!shown) return;
                      return target[name](filtered, ...args.slice(1));
                    } finally {
                      filtered.destroy();
                    }
                  }
                  return target[name](...args);
                } finally {
                  releaseArguments(args);
                }
              },
            ]),
          );
          proxy = new mupdf.Device(callbacks);
        }
        list.run(proxy ?? target, [1, 0, 0, 1, -box[0], -box[1]]);
        proxy?.close();
        writer.endPage();
        writer.close();
        // Extracted text inside the crop that no painted glyph matched may
        // still be in the artwork, shown twice.
        const unmatchedText = [...glyphs.values()]
          .flat()
          .filter(
            (point) =>
              !matched.has(point) &&
              point[0] >= 0 &&
              point[0] <= width &&
              point[1] >= 0 &&
              point[1] <= height,
          ).length;
        return {
          media_type: "image/svg+xml",
          bytes: output.asUint8Array().slice(),
          box: [...box],
          unmatchedText,
        };
      } finally {
        proxy?.destroy();
        target?.destroy();
        writer.destroy();
        output.destroy();
      }
    },
    // A grey picture of a page region at `scale` pixels a point, in the
    // unrotated page coordinates the evidence uses (the maths second opinion
    // reads it). A page not held for evidence is drawn from a list of its own.
    renderRegion(number, box, scale) {
      let page = null, list = pages.get(number)?.list;
      if (!list) {
        page = pdf.loadPage(number - 1);
        const object = page.getObject();
        if (!rotations.has(number)) rotations.set(number, object.getInheritable("Rotate").asNumber());
        object.put("Rotate", 0);
        page.destroy();
        page = pdf.loadPage(number - 1);
        list = page.toDisplayList(false);
      }
      const bounds = [Math.floor(box[0] * scale), Math.floor(box[1] * scale), Math.ceil(box[2] * scale), Math.ceil(box[3] * scale)];
      const pixmap = new mupdf.Pixmap(mupdf.ColorSpace.DeviceGray, bounds, false);
      let device;
      try {
        pixmap.clear(255);
        device = new mupdf.DrawDevice(mupdf.Matrix.scale(scale, scale), pixmap);
        list.run(device, mupdf.Matrix.identity);
        device.close();
        const width = pixmap.getWidth(), height = pixmap.getHeight(), stride = pixmap.getStride(), pixels = pixmap.getPixels();
        const data = new Uint8Array(width * height);
        for (let y = 0; y < height; y++) data.set(pixels.subarray(y * stride, y * stride + width), y * width);
        return { width, height, data, box: bounds.map((value) => value / scale) };
      } finally {
        device?.destroy();
        pixmap.destroy();
        if (page) {
          list.destroy();
          page.destroy();
        }
      }
    },
    release,
    close() {
      for (const number of [...pages.keys()]) release(number);
      pdf.destroy();
    },
  });
}
