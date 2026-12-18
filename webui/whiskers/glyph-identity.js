// Identify a glyph by what its embedded font program says it is, never by the
// subset font's name. Providers pass the font program bytes; this module only
// parses them. Precedence (applied by the provider): confirmed annotations and
// named-font defaults (unicode.js), then the font's own glyph name, then a
// reviewed outline fingerprint. Anything else stays raw and is reported.
import { digest } from "./catalogue.js";
import { zapfDingbats } from "./glyph-names.js";
import outlines from "./glyph-outlines.js";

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
// and absolute points. Composite glyphs are not resolved (null).
function trueTypeOutline(bytes, tables, gid) {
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
  if (contours < 0) return null;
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

// Exact fingerprint of a normalised outline, independent of font name, glyph
// ID and character code. Units per em are included; nothing is rounded.
export function outlineFingerprint(outline) {
  return digest(
    new TextEncoder().encode(
      JSON.stringify([outline.unitsPerEm, outline.ends, outline.on, outline.points]),
    ),
  );
}

// The key a person's reading of a glyph is stored under: its exact outline
// when one is known, otherwise its glyph name within the named font. Subset
// prefixes are removed by the caller; one key decodes the glyph in every paper.
export function assignmentKey({ fingerprint = null, font = "", name = null }) {
  if (fingerprint) return "outline:" + fingerprint;
  return name && font ? "name:" + font + "/" + name : null;
}

// Unicode for a glyph name: uniXXXX, uXXXX[XX] or an ITC Zapf Dingbats name.
// Zapf names (a1...a191) are trusted only in fonts flagged symbolic, because
// some producers name ordinary glyphs "a" plus their character code.
export function glyphNameText(name, symbolic) {
  if (!name) return null;
  const base = name.split(".")[0];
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
export function fontProgram({ kind, bytes, symbolic }) {
  let names = null,
    tables = null;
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
        });
      kind = "truetype";
    }
    if (kind === "cff") names = cffNames(bytes);
    else if (kind === "truetype") {
      tables ??= sfntTables(bytes);
      if (tables.post) names = postNames(bytes, tables.post);
    } else return { identify: async () => ({ text: null, reason: "no readable font program" }) };
  } catch {
    return { identify: async () => ({ text: null, reason: "unreadable font program" }) };
  }
  return {
    // font: the font name without its subset prefix, for glyph-name keys.
    // assignments: confirmed human readings by key (see assignmentKey).
    async identify(gid, font = "", assignments = {}) {
      let name = null;
      try {
        name = names?.(gid) ?? null;
      } catch {}
      const nameKey = name ? assignmentKey({ font, name }) : null;
      const assigned = (key, rest) =>
        key && assignments[key] != null
          ? { text: assignments[key], rule: "assignment", key, ...rest }
          : null;
      const byName = assigned(nameKey, { name });
      if (byName) return byName;
      const named = glyphNameText(name, symbolic);
      if (named) return { text: named, rule: "glyph-name", name };
      if (kind !== "truetype")
        return { text: null, name, key: nameKey, reason: "no outline fingerprint for CFF glyphs" };
      let outline = null;
      try {
        outline = trueTypeOutline(bytes, tables, gid);
      } catch {}
      if (!outline)
        return { text: null, name, key: nameKey, reason: "composite or unreadable outline" };
      if (outline.empty) return { text: null, name, empty: true };
      const fingerprint = await outlineFingerprint(outline);
      const key = assignmentKey({ fingerprint });
      const byOutline = assigned(key, { fingerprint });
      if (byOutline) return byOutline;
      const text = outlines[fingerprint];
      return text
        ? { text, rule: "glyph-outline", fingerprint }
        : { text: null, name, fingerprint, key, reason: "unknown outline" };
    },
  };
}
