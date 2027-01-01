// Geometry-first mark-scheme reading (component scheme_layout).
//
// The modern Cambridge scheme template is shared by IGCSE, O Level and AS & A
// Level: a ruled Question | Answer | Marks [| Guidance/Notes] grid, preceded by
// generic marking principles, annotation legends and, for levels-marked
// components, level-descriptor tables. What differs is the marking model, not
// the qualification, so one reader serves both and records the model it saw:
//
//   point     — marking points with codes (M1, A1, B1, DM1…) or scalar marks,
//               one anchor per line of the Marks column (maths, sciences, CS)
//   levels    — a single scalar cap with indicative content, marked against
//               level-descriptor bands (humanities, languages, extended answers)
//   choice    — one-mark A–D keys (multiple choice)
//
// Column boundaries come from the ruled grid (the vertical rules that cross the
// header row), as the question-paper extractor's tables do, never from filenames
// or syllabus codes. Every non-blank span is owned by exactly one cell or left
// unassigned; nothing is dropped. Scores are not inferred: a group maximum is set
// only from a printed total or a single scalar. Regions are kept in unrotated
// PDF points (the debugger's coordinate system) beside reading coordinates.
import { union } from "./geometry.js";

const headerNames = [
  ["question", /^Questions?$/i],
  ["answer", /^(Answe|Answers?|Indicative content|Mark scheme|Expected answers?)$/i],
  ["marks", /^Marks?$/i],
  ["guidance", /^(Guidance|Notes?|Partial Marks|Additional [Gg]uidance|Marking guidance|Comments?|Rationale)$/i],
];
// A printed label: 3, 1(a), 2(b)(ii), and 11B(i) where a question has lettered
// alternatives.
const labelPattern = /^\d{1,2}[A-Z]?(?:\s*\([a-z]{1,4}\))*$/;
const numeral = /^(?:[a-z]|[ivx]{2,4})$/;
// Parts answered together as a range, "(b)(ii)–(iv)" or "(b) to (d)", with every
// part named: "(b)(ii),(iii),(iv)". A range that does not run upwards stays.
const rangeSteps = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x"], rangeLetters = [..."abcdefghijklmnopqrstuvwxyz"];
export const partRange = "(?:[-\u2013\u2014\u2212]|to)";
export function spreadRange(text) {
  return text.replace(new RegExp(`\\(([a-z]+)\\)\\s*${partRange}\\s*\\(([a-z]+)\\)`, "g"), (whole, from, to) => {
    const order = [rangeSteps, rangeLetters].find((steps) => steps.includes(from) && steps.indexOf(to) > steps.indexOf(from));
    return order ? order.slice(order.indexOf(from), order.indexOf(to) + 1).map((step) => `(${step})`).join(",") : whole;
  });
}
// What a Question cell names: its label, with the brackets as they should
// stand ("7(b(iii)", "9b(i)", "7(a)((ii)"); the number of an item set under one
// part ("5(b)(ii)1", "8(c)(iii) 2."); or several parts answered together
// ("5(c)(i),(ii)", "1(b)(i)(b)(ii)", "2(a)–(c)"), whose label lists them. null: no label.
export function readLabel(source) {
  const text = spreadRange(source.replace(/\s+/g, "").replace(/^Q(?=\d)/, ""));
  if (labelPattern.test(text)) {
    // Three steps or more can be parts together: two numerals after one letter, or
    // a letter and its numeral after another ("1(b)(i)(b)(ii)"). One letter under a
    // numeral, "3(a)(i)(b)", is a third level.
    const steps = [...text.matchAll(/\(([a-z]+)\)/g)].map((m) => m[1]);
    if (steps.length < 3 || (!/^[ivx]+$/.test(steps.at(-1)) && /^[ivx]+$/.test(steps.at(-2)))) return { label: text };
  }
  const item = /^(\d{1,2}(?:\([a-z]{1,4}\))+)(\d)\.?$/.exec(text);
  if (item) return { label: item[1], item: Number(item[2]) };
  const number = /^\d{1,2}(?=[^\d])/.exec(text)?.[0], rest = text.slice(number?.length ?? 0);
  if (!number || !/[()]/.test(rest) || !/^[a-z(),&]+$/.test(rest)) return null;
  const steps = rest.match(/[a-z]+/g) ?? [];
  if (!steps.length || !steps.every((step) => numeral.test(step))) return null;
  const roman = (step) => /^[ivx]+$/.test(step), paths = [];
  let letter = null;
  for (const step of steps) {
    if (letter && roman(step)) {
      if (paths.at(-1).length === 1) paths.at(-1).push(step); else paths.push([letter, step]);
    } else { letter = step; paths.push([step]); }
  }
  const labels = [...new Set(paths.map((path) => number + path.map((step) => `(${step})`).join("")))];
  return { label: labels.join(",") };
}
// One allocation token: M1, A1, B2, *M1, DM1, B1FT, A1ft, B1dep, B1*, SC1, C1,
// 1, 2, [1], 1–3; a code in round brackets, (M1), is a mark of an alternative
// route or one implied by later working, and codes can run on (M1A1).
const codeSource = "(\\*?D?)(SC|[MABCSE])(\\d+)(FT|ft|f\\.t\\.|dep)?(\\*?)";
const codePattern = new RegExp(`^[\\[(]?(?:${codeSource})+[\\])]?$`);
const modifierPattern = /^\(?(FT|ft|f\.t\.|dep)\)?$/;
const scalarPattern = /^\[?(\d{1,2})(dep)?\]?$/;
const rangePattern = /^(\d{1,2})\s*[–-]\s*(\d{1,2})$/;

// Reading-orientation mapping for one page. Evidence coordinates are unrotated
// PDF points; page width/height already reflect the displayed orientation.
export function readingFrame(data) {
  const rotation = (((data.rotation ?? 0) % 360) + 360) % 360;
  const point = ([x, y]) =>
    rotation === 90 ? [data.height - y, x]
      : rotation === 180 ? [data.width - x, data.height - y]
        : rotation === 270 ? [y, data.width - x] : [x, y];
  const box = (b) => {
    const [ax, ay] = point([b[0], b[1]]), [cx, cy] = point([b[2], b[3]]);
    return [Math.min(ax, cx), Math.min(ay, cy), Math.max(ax, cx), Math.max(ay, cy)];
  };
  const swap = rotation === 90 || rotation === 270;
  return { rotation, point, box, width: swap ? data.height : data.width, height: swap ? data.width : data.height };
}

// A page can be drawn sideways without the page saying so: nearly all its print
// runs up (or down) the page. It is read as a page turned that way.
export function turnedPage(data) {
  if (data.rotation) return data;
  const count = { across: 0, up: 0, down: 0 };
  for (const line of Object.values(data.lines)) {
    const [x, y] = line.direction ?? [1, 0], length = line.spans.reduce((n, span) => n + (span.text ?? "").trim().length, 0);
    count[Math.abs(x) >= Math.abs(y) ? "across" : y < 0 ? "up" : "down"] += length;
  }
  const all = count.across + count.up + count.down;
  return count.up > 0.9 * all ? { ...data, rotation: 90 } : count.down > 0.9 * all ? { ...data, rotation: 270 } : data;
}

// Some page text is set in tiles, which cut a printed line in pieces and repeat
// the letter at each seam ("Cambridg" "ge"): the next piece's first glyph is
// the last one's, at the same origin. On such a page the letter is read once and
// the pieces that touch are one line again.
export function withoutSeams(data) {
  const raw = data.raw ?? {}, pieces = Object.entries(data.lines).filter(([id, line]) => {
    const glyphs = raw[id];
    return glyphs?.length && line.spans.length && line.spans.every((span) => span.decoded_text == null || span.decoded_text === span.text) &&
      line.spans.map((span) => span.text ?? "").join("") === glyphs.map((glyph) => glyph.c).join("");
  }).map(([id, line]) => {
    const [ux, uy] = line.direction ?? [1, 0], glyphs = raw[id], along = ([x, y]) => x * ux + y * uy, across = ([x, y]) => y * ux - x * uy,
      reach = (box) => Math.max(along([box[0], box[1]]), along([box[2], box[3]]));
    return { id, line, glyphs, turn: ux + "," + uy, start: along(glyphs[0].origin), level: across(glyphs[0].origin), last: along(glyphs.at(-1).origin), end: reach(glyphs.at(-1).bbox) };
  });
  const rows = new Map();
  for (const piece of pieces) for (const step of [0, 1]) {
    const key = piece.turn + ":" + (Math.floor(piece.level) + step);
    rows.set(key, [...(rows.get(key) ?? []), piece]);
  }
  // (Each tile can have its own subset of the font.)
  const alike = (a, b) => Math.abs(a.size - b.size) < 0.2 && Boolean(a.bold) === Boolean(b.bold);
  const joins = [];
  for (const before of pieces) for (const after of rows.get(before.turn + ":" + Math.floor(before.level + 0.5)) ?? []) {
    if (after === before || Math.abs(after.level - before.level) > 0.3 || after.start < before.start) continue;
    const a = before.glyphs.at(-1), b = after.glyphs[0];
    if (!alike(a, b)) continue;
    if (a.c === b.c && Math.abs(after.start - before.last) < 0.3) joins.push({ before, after, twice: true });
    else if (Math.abs(after.start - before.end) < 0.4) joins.push({ before, after, twice: false });
  }
  if (joins.filter((join) => join.twice && join.before.glyphs.at(-1).c.trim()).length < 3) return data;
  // A tile that holds nothing but a letter printed in another piece too.
  const inked = new Map();
  for (const { id, glyphs } of pieces) for (const glyph of glyphs) if (glyph.c.trim())
    for (const dx of [0, 1]) for (const dy of [0, 1]) {
      const key = glyph.c + (Math.floor(glyph.origin[0]) + dx) + "," + (Math.floor(glyph.origin[1]) + dy);
      if (!inked.has(key)) inked.set(key, []);
      inked.get(key).push({ id, glyph });
    }
  const spare = new Set();
  for (const { id, glyphs } of pieces) {
    const [only, ...more] = glyphs.filter((glyph) => glyph.c.trim());
    if (only && !more.length && (inked.get(only.c + Math.floor(only.origin[0] + 0.5) + "," + Math.floor(only.origin[1] + 0.5)) ?? []).some((other) => other.id !== id && !spare.has(other.id) &&
        alike(other.glyph, only) && Math.hypot(other.glyph.origin[0] - only.origin[0], other.glyph.origin[1] - only.origin[1]) < 0.3)) spare.add(id);
  }
  const next = new Map(), taken = new Set();
  for (const join of joins.sort((a, b) => b.twice - a.twice)) {
    if (next.has(join.before.id) || taken.has(join.after.id) || spare.has(join.before.id) || spare.has(join.after.id)) continue;
    next.set(join.before.id, join); taken.add(join.after.id);
  }
  const lines = { ...data.lines }, glyphs = { ...raw };
  for (const id of spare) { delete lines[id]; delete glyphs[id]; }
  for (const piece of pieces) {
    if (taken.has(piece.id) || !next.has(piece.id) || spare.has(piece.id)) continue;
    const spans = piece.line.spans.map((span) => ({ ...span })), own = [...piece.glyphs], seen = new Set([piece.id]);
    for (let join = next.get(piece.id); join && !seen.has(join.after.id); join = next.get(join.after.id)) {
      const more = join.after.line.spans.map((span) => ({ ...span })), added = join.after.glyphs.slice(join.twice ? 1 : 0);
      seen.add(join.after.id);
      delete lines[join.after.id]; delete glyphs[join.after.id];
      if (join.twice) {
        more[0].text = more[0].text.slice(join.after.glyphs[0].c.length);
        if (more[0].decoded_text != null) more[0].decoded_text = more[0].text;
      }
      if (!more[0].text) more.shift();
      const last = spans.at(-1);
      if (more.length && last.flags === more[0].flags && Math.abs(last.size - more[0].size) < 0.2 && (join.twice || last.font === more[0].font)) {
        last.text += more[0].text; last.bbox = union([last.bbox, more[0].bbox]);
        if (last.decoded_text != null) last.decoded_text = last.text;
        more.shift();
      }
      spans.push(...more); own.push(...added);
    }
    glyphs[piece.id] = own;
    lines[piece.id] = { ...piece.line, spans, text: spans.map((span) => span.text).join("").trim(), bbox: union(spans.map((span) => span.bbox)) };
  }
  return { ...data, lines, raw: glyphs };
}

// Non-blank spans in reading coordinates, each remembering its source.
export function fragments(data, frame) {
  const result = [];
  for (const [line, value] of Object.entries(data.lines)) {
    // A span's box includes its leading space, which can reach back across a
    // column rule ("B1" then " OE SOI"): `left` is where its print starts.
    const glyphs = data.raw?.[line] ?? [], counted = value.spans.reduce((n, span) => n + [...(span.text ?? "")].length, 0) === glyphs.length;
    let offset = 0;
    // Print set across the page's reading direction (a footer up the margin).
    const [zero, along] = [frame.point([0, 0]), frame.point(value.direction ?? [1, 0])];
    const turned = value.direction && Math.abs(along[1] - zero[1]) > Math.abs(along[0] - zero[0]);
    value.spans.forEach((span, index) => {
      const text = (span.decoded_text ?? span.text ?? "").replace(/\s+/g, " ");
      const own = glyphs.slice(offset, offset + [...(span.text ?? "")].length);
      offset += [...(span.text ?? "")].length;
      if (!text.trim()) return;
      // A left-aligned heading can run on from the one before it ("Question Answer" as one string): two headings.
      // So can a question's number and its first marking point ("4 MP1").
      const two = counted && (/^(Questions?)\s+(Answers?)$/i.exec(text.trim()) ?? /^(\d{1,2})\s+(MP\s?1)$/.exec(text.trim()));
      if (two) {
        const ink = own.filter((glyph) => glyph.c.trim()), cut = two[1].length;
        for (const [word, part] of [[two[1], ink.slice(0, cut)], [two[2], ink.slice(cut)]]) {
          const raw = union(part.map((glyph) => glyph.bbox));
          result.push({ line, span: index, text: word, raw, box: frame.box(raw), size: span.size ?? 10, bold: /bold|black|heavy/i.test(span.font ?? "") });
        }
        return;
      }
      // A label in two pieces, "(b" and ") correct plots": its bracket belongs to it.
      const before = result.at(-1);
      if (counted && text[0] === ")" && before?.line === line && before.span === index - 1 && /^\((?:[a-z]|[ivx]+)$/.test(before.text.trim())) {
        const ink = own.filter((glyph) => glyph.c.trim()), rest = ink.slice(1);
        before.text = before.text.trim() + ")";
        before.raw = union([before.raw, ink[0].bbox]);
        before.box = frame.box(before.raw);
        if (!rest.length) return;
        const raw = union(rest.map((glyph) => glyph.bbox));
        result.push({ line, span: index, text: text.slice(1), raw, box: frame.box(raw), size: span.size ?? 10, bold: /bold|black|heavy/i.test(span.font ?? "") });
        return;
      }
      const first = counted && /^\s/.test(span.text ?? "") ? own.find((glyph) => glyph.c.trim()) : null;
      result.push({
        line, span: index, text, raw: span.bbox, box: frame.box(span.bbox), ...(turned ? { turned } : {}), ...(first ? { left: frame.box(first.bbox)[0] } : {}),
        size: span.size ?? 10, bold: /bold|black|heavy/i.test(span.font ?? ""),
        // (How far the box reaches below the baseline.)
        ...(span.origin ? { drop: frame.box(span.bbox)[3] - frame.point(span.origin)[1] } : {}),
      });
    });
  }
  return result;
}

// Spans in reading order: baseline clusters, each left to right.
export function fragmentRows(items) {
  const sorted = [...items].sort((a, b) => a.box[1] - b.box[1] || a.box[0] - b.box[0]);
  const rows = [];
  for (const item of sorted) {
    const mid = (item.box[1] + item.box[3]) / 2;
    const row = rows.find((r) => Math.abs(r.mid - mid) < Math.max(2.5, 0.45 * item.size));
    if (row) row.items.push(item);
    else rows.push({ mid, items: [item] });
  }
  return rows.sort((a, b) => a.mid - b.mid).map(({ items: row }) => row.sort((a, b) => a.box[0] - b.box[0]));
}

// One row of spans as text.
export function rowText(row) {
  let text = "";
  row.forEach((item, i) => {
    const gap = i ? item.box[0] - row[i - 1].box[2] : 0;
    text += (i && gap > 0.2 * item.size && !/\s$/.test(text) && !/^\s/.test(item.text) ? " " : "") + item.text;
  });
  return text.replace(/ {2,}/g, " ").trim();
}

// Spans to text in reading order: baseline clusters, then left to right.
export function fragmentText(items) {
  return fragmentRows(items).map(rowText).join("\n").trim();
}

// Header sets on one baseline: Question … Answer … Marks [… Guidance].
function headerSets(items) {
  const middle = ({ box }) => (box[1] + box[3]) / 2;
  // A heading set in pieces ("Que" "stion") is one heading.
  const headings = [...items], isHeading = (text) => headerNames.some(([, re]) => re.test(text.trim()));
  for (const row of fragmentRows(items))
    for (let at = 0; at < row.length; at++) {
      if (!/^\p{L}+$/u.test(row[at].text)) continue;
      for (let end = at + 1; end < Math.min(row.length, at + 4) && row[end].box[0] - row[end - 1].box[2] < 0.1 * row[end].size; end++) {
        const parts = row.slice(at, end + 1), text = parts.map((part) => part.text).join("");
        if (isHeading(text)) { headings.push({ ...row[at], text, parts, box: union(parts.map((part) => part.box)) }); break; }
      }
    }
  const named = headings
    .map((item) => ({ item, name: headerNames.find(([, re]) => re.test(item.text.trim()))?.[0] }))
    .filter((h) => h.name);
  // "Partial" over "Marks" is one heading on two lines, beside "Question" on their middle.
  for (const h of named.filter((h) => h.name === "marks"))
    h.over = items.find((item) => /^(?:Partial|Max(?:imum)?|Total)$/i.test(item.text.trim()) && item.box[0] < h.item.box[2] && item.box[2] > h.item.box[0] &&
      middle(item) < middle(h.item) && h.item.box[1] - item.box[3] < 0.5 * h.item.size);
  const sets = [];
  for (const start of named.filter((h) => h.name === "question")) {
    const y = (start.item.box[1] + start.item.box[3]) / 2;
    const peers = named
      .filter((h) => [middle(h.item), ...(h.over ? [middle(h.over), (middle(h.item) + middle(h.over)) / 2] : [])].some((mid) => Math.abs(mid - y) < 4) && h.item.box[0] >= start.item.box[0])
      .sort((a, b) => a.item.box[0] - b.item.box[0]);
    const set = [start];
    for (const peer of peers.slice(1)) {
      if (peer.name === "question") break;
      if (!set.some((h) => h.name === peer.name)) set.push(peer);
    }
    const names = set.map((h) => h.name);
    if (names[1] === "answer" && names[2] === "marks") sets.push(set);
  }
  return sets;
}

// Column intervals from vertical rules crossing the header row. Without rules,
// boundaries fall halfway between neighbouring header words.
function columnsFor(set, edges, frame) {
  const top = Math.min(...set.map((h) => h.item.box[1])),
    bottom = Math.max(...set.map((h) => h.item.box[3])),
    mid = (top + bottom) / 2;
  const crossing = edges
    .filter((b) => b.vertical && b[1] <= mid + 2 && b[3] >= mid - 2)
    .map((b) => (b[0] + b[2]) / 2)
    .sort((a, b) => a - b);
  // The shading of a heading row can be set in tiles, whose sides cross it too:
  // a column's rule goes on below the heading.
  const below = bottom + 1.5 * (set[0].item.size ?? 10);
  const lasting = crossing.filter((x) => edges.some((b) => b.vertical && Math.abs((b[0] + b[2]) / 2 - x) < 1.5 && b[1] <= below && b[3] >= below));
  const xs = set.every((h, i) => lasting.some((x) => x <= h.item.box[0] + 1 && x >= (set[i - 1]?.item.box[2] ?? -Infinity) - 1)) &&
    lasting.some((x) => x >= set.at(-1).item.box[2] - 1) ? lasting : crossing;
  const ruled = xs.length >= set.length;
  return {
    ruled,
    top,
    columns: set.map((h, i) => {
      const [x0, , x1] = h.item.box;
      const prev = set[i - 1]?.item.box, next = set[i + 1]?.item.box;
      const left = ruled ? Math.max(-Infinity, ...xs.filter((x) => x <= x0 + 1))
        : prev ? (prev[2] + x0) / 2 : -Infinity;
      const right = ruled ? Math.min(Infinity, ...xs.filter((x) => x >= x1 - 1))
        : next ? (x1 + next[0]) / 2 : Infinity;
      return { name: h.name, left: i === 0 && !Number.isFinite(left) ? x0 - 40 : left, right, header: h.item, over: h.over };
    }),
  };
}

// Bottom of the grid that starts at the header: the lowest horizontal rule
// spanning the columns, else the page's content bottom. (Not one in the page's
// margin: a hosting site rules off its own notice there.)
function gridBottom(layout, edges, frame) {
  const left = layout.columns[0].left, right = layout.columns.at(-1).right;
  const width = Number.isFinite(right - left) ? right - left : 0;
  const ys = edges
    .filter((b) => !b.vertical)
    .filter((b) => b[1] > layout.top && b[1] < 0.965 * frame.height && (!width || b[2] - b[0] > 0.6 * width))
    .map((b) => b[3]);
  return ys.length ? Math.max(...ys) + 1 : frame.height * 0.93;
}

function columnOf(layout, item) {
  const left = Math.max(item.box[0], item.left ?? item.box[0]);
  const x = left + Math.min(4, (item.box[2] - left) / 2);
  const inside = layout.columns.find((c) => x >= c.left - 1 && x < c.right);
  // "MP2" under the question's number names a point of the answer, not a part.
  if (inside === layout.columns[0] && /^MP\s?\d{1,2}$/.test(item.text.trim()) && layout.columns.some((c) => c.name === "answer")) return "answer";
  if (inside) return inside.name;
  return layout.columns.reduce((best, c) =>
    Math.min(Math.abs(c.left - x), Math.abs(c.right - x)) < Math.min(Math.abs(best.left - x), Math.abs(best.right - x)) ? c : best,
  ).name;
}

// Parse one Marks-column line into allocation tokens. A wrapped allocation
// arrives joined ("B2, 1, 0"; "DB2,1,0"): the lower values a mark can also earn
// stay on its token as `partial`. "FT" or "dep" printed after a code belongs
// to that code ("B1 FT", "(A1) dep").
export function parseAllocation(text) {
  const words = text.trim().replace(/\b(D?(?:SC|[MABCSE]))\s+(?=\d)/g, "$1").replace(/\s*,\s*/g, ", ").split(/\s+/).filter(Boolean);
  // "max 2": the most the answer beside it earns.
  const most = /^max(?:imum)?\.?\s*(\d{1,2})$/i.exec(text.trim());
  if (most) return [{ text: text.trim(), kind: "scalar", value: Number(most[1]) }];
  const parsed = [];
  let listed = false;
  for (const word of words) {
    const token = word.replace(/,+$/, ""), afterComma = listed;
    listed = word.endsWith(",");
    if (!token) continue;
    const before = parsed.at(-1), bracketed = /^\(|\)$/.test(token);
    // Words after the allocation are a note, whatever they spell ("Dep on M1M1B1").
    if (before?.kind === "text") { parsed.push({ text: token, kind: "text" }); continue; }
    if (codePattern.test(token)) {
      for (const m of token.matchAll(new RegExp(codeSource, "g"))) {
        const code = m[2];
        parsed.push({
          text: m[0] === token.replace(/^[[(]|[\])]$/g, "") ? token : m[0],
          kind: code === "SC" ? "special_case" : { M: "method", A: "accuracy", B: "independent", C: "communication", S: "special_case", E: "explanation" }[code],
          code, value: Number(m[3]),
          dependent: m[1].includes("D") || m[1].includes("*") || m[4] === "dep", star: m[1].includes("*") || !!m[5],
          follow_through: !!m[4] && m[4] !== "dep",
          ...(bracketed ? { bracketed: true } : {}),
        });
      }
      continue;
    }
    let m = token.match(modifierPattern);
    if (m && before?.code) {
      before.text += " " + token;
      if (m[1] === "dep") before.dependent = true; else before.follow_through = true;
      continue;
    }
    m = token.match(scalarPattern);
    // "B2, 1, 0": the values below a code, down to nought.
    if (m && before?.code && afterComma && Number(m[1]) < (before.partial?.at(-1) ?? before.value)) {
      (before.partial ??= []).push(Number(m[1])); before.text += "," + token;
      continue;
    }
    if (m) { parsed.push({ text: token, kind: "scalar", value: Number(m[1]), ...(m[2] ? { dependent: true } : {}) }); continue; }
    m = token.match(rangePattern);
    if (m) { parsed.push({ text: token, kind: "range", min: Number(m[1]), max: Number(m[2]) }); continue; }
    parsed.push({ text: token, kind: "text" });
  }
  return parsed.some((t) => t.kind !== "text") ? parsed : [{ text: text.trim(), kind: "text" }];
}

// A Marks cell can be merged with its neighbour in one PDF span ("2 Only award
// the first two…"). Split a leading allocation off; the rest goes right.
function splitMerged(item, layout) {
  const marks = layout.columns.find((c) => c.name === "marks");
  if (!marks || item.box[2] <= marks.right + 4 || columnOf(layout, item) !== "marks") return [item];
  const m = item.text.match(/^\s*((?:\(?\*?D?[MABC]\d+(?:FT|ft|dep)?\*?\)?|SC\d+|\d{1,2}(?:dep)?)(?:\s+(?:\*?D?[MABC]\d+(?:FT|ft)?|\d{1,2}))*)\s+(\S.*)$/);
  if (!m) return [item];
  const share = m[1].length / item.text.length, w = item.box[2] - item.box[0];
  const cut = item.box[0] + Math.max(w * share, marks.right - item.box[0] - 1);
  return [
    { ...item, text: m[1], box: [item.box[0], item.box[1], Math.min(cut, marks.right - 1), item.box[3]], split: "allocation" },
    { ...item, text: m[2], box: [Math.max(cut, marks.right + 1), item.box[1], item.box[2], item.box[3]], split: "rest", column: layout.columns.find((c) => c.left >= marks.right - 1)?.name },
  ];
}

const alternativePattern = /^(Alternative|Alt\.?|Method \d|Way \d|OR\b.*method)/i;

// Marking points: one anchor per Marks-column line, a wrapped allocation
// ("B2, 1," over "0"; "DB" over "2,1,0") being one line. `rules` are the
// ruled row boundaries, each with the columns it crosses. A ruled cell with
// one anchor beside it is that point's: all its text belongs to the point,
// wherever the mark stands in the row (a tall fraction starts above it). A
// cell merged across several marked rows (one guidance note beside two marks)
// stays whole on the first of them. In a row with several anchors, text joins
// the last one at or above it; text in a row without a mark joins the point
// above.
function markingPoints(cells, rules = []) {
  const bounds = rules.filter((rule) => rule.columns.includes("marks")).map((rule) => rule.y);
  const band = (y) => bounds.filter((bound) => bound < y).length;
  const anchors = [];
  for (const row of rowsOf(cells.marks)) {
    const text = fragmentText(row.items), before = anchors.at(-1);
    if (before && before.band === band(row.mid) && row.top - before.bottom < 1.5 * row.items[0].size &&
        (/,\s*$/.test(before.text) || (/^\*?D?(?:SC|[MABCSE])$/.test(before.text) && /^\d/.test(text))) && /^\d+(?:\s*,\s*\d+)*,?$/.test(text)) {
      before.text += (/,\s*$/.test(before.text) ? " " : "") + text;
      before.items.push(...row.items); before.bottom = Math.max(...row.items.map((i) => i.box[3]));
      continue;
    }
    anchors.push({ y: row.top, mid: row.mid, band: band(row.mid), bottom: Math.max(...row.items.map((i) => i.box[3])), items: [...row.items], text });
  }
  for (const anchor of anchors) anchor.allocation = parseAllocation(anchor.text);
  const answerRows = rowsOf(cells.answer);
  const alternatives = [];
  answerRows.forEach((row, index) => {
    if (!row.items.every((i) => i.bold)) return;
    const text = fragmentText(row.items);
    if (alternativePattern.test(text)) alternatives.push({ y: row.top, text, items: row.items });
    // A bold "or" between two marked routes: the next answer row starts at
    // the next mark, and a mark stands above.
    else if (/^or$/i.test(text)) {
      const next = answerRows[index + 1], below = anchors.find((anchor) => anchor.y > row.mid);
      if (below && anchors.some((anchor) => anchor.y < row.top) && (!next || next.mid >= below.y - 3) && below.y - row.mid < 4 * row.items[0].size)
        alternatives.push({ y: row.top, text, items: row.items });
    }
  });
  const points = anchors.map((a) => ({ ...a, answer: [], guidance: [] }));
  const altItems = new Set(alternatives.flatMap((a) => a.items));
  const pointFor = (name, y) => {
    const ys = rules.filter((rule) => rule.columns.includes(name)).map((rule) => rule.y);
    const top = Math.max(-Infinity, ...ys.filter((bound) => bound < y)), bottom = Math.min(Infinity, ...ys.filter((bound) => bound >= y));
    const inRow = points.filter((p) => p.mid > top && p.mid <= bottom);
    if (inRow.length === 1 || (inRow.length && inRow.some((p) => p.band !== inRow[0].band))) return inRow[0];
    let chosen = inRow[0] ?? points[0];
    for (const p of inRow.length ? inRow : points) if (p.y <= y + 3) chosen = p;
    return chosen;
  };
  // A built fraction is one piece: the rows over and under a drawn bar, and
  // the print on the bar's own line, go where the bar goes (two marks set
  // one above the other beside one fraction would part it).
  // (Only where one ruled row holds several marks. A fraction's bar has print
  // clear above it and clear below it: an underline runs through the tails
  // of its own line, a root's bar has nothing above; the print over and
  // under a fraction's bar is no wider than the bar. Each printed row goes
  // whole; a bar set in a wider fraction goes with that.)
  const bars = rules.filter((rule) => !rule.columns.length && rule.x1 - rule.x0 > 2);
  const levels = new Map();
  for (const name of ["answer", "guidance"]) {
    const list = cells[name] ?? [];
    if (!list.length || !bars.length) continue;
    const size = Math.max(...list.map((item) => item.size)), ys = rules.filter((rule) => rule.columns.includes(name)).map((rule) => rule.y),
      over = (item, bar) => item.box[0] >= bar.x0 - 2 && item.box[2] <= bar.x1 + 2 && bar.y - (item.box[3] - (item.drop ?? 0)) >= 0.18 * item.size && bar.y - (item.box[3] - (item.drop ?? 0)) < 0.9 * size,
      under = (item, bar) => item.box[0] >= bar.x0 - 2 && item.box[2] <= bar.x1 + 2 && item.box[1] >= bar.y - 0.5 && item.box[1] - bar.y < 0.6 * size,
      fractions = bars.filter((bar) => list.some((item) => over(item, bar)) && list.some((item) => under(item, bar)));
    if (!fractions.length) continue;
    for (const row of fragmentRows(list)) {
      const mid = row.map((item) => (item.box[1] + item.box[3]) / 2).sort((a, b) => a - b)[row.length >> 1],
        top = Math.max(-Infinity, ...ys.filter((bound) => bound < mid)), bottom = Math.min(Infinity, ...ys.filter((bound) => bound >= mid));
      if (points.filter((p) => p.mid > top && p.mid <= bottom).length < 2) continue;
      const here = fractions.filter((bar) => bar.y > top && bar.y < bottom);
      let bar = here.filter((value) => Math.abs(mid - value.y) < 0.4 * size || row.some((item) => over(item, value) || under(item, value)))
        .sort((p, q) => Math.abs(mid - p.y) - Math.abs(mid - q.y))[0];
      for (let wider; bar && (wider = here.find((value) => value.x1 - value.x0 > bar.x1 - bar.x0 + 2 && value.x0 < bar.x1 && value.x1 > bar.x0 && Math.abs(value.y - bar.y) < 1.6 * size));) bar = wider;
      if (bar) for (const item of row) levels.set(item, bar.y);
    }
  }
  // So does a tall bracket set in pieces (a column vector, a matrix): the print of every row between its top
  // and bottom piece goes where its middle goes (the first row of a matrix went to the mark above).
  for (const name of ["answer", "guidance"]) {
    const list = cells[name] ?? [], opens = list.filter((item) => /[\u239b\u23a1\u23a7]/.test(item.text));
    if (!opens.length || points.length < 2) continue;
    const ys = rules.filter((rule) => rule.columns.includes(name)).map((rule) => rule.y), spans = [];
    for (const open of opens) {
      const mid = (open.box[1] + open.box[3]) / 2, bound = Math.min(Infinity, ...ys.filter((y) => y >= mid)),
        close = list.filter((item) => /[\u239d\u23a3\u23a9]/.test(item.text) && item.box[1] > open.box[1] && item.box[3] < bound + 2 && Math.abs(item.box[0] - open.box[0]) < 0.5 * open.size)
          .sort((p, q) => p.box[1] - q.box[1])[0];
      if (close && close.box[3] - open.box[1] < 12 * open.size) spans.push([open.box[1], close.box[3]]);
    }
    for (const item of list) {
      const mid = (item.box[1] + item.box[3]) / 2, span = spans.find(([top, bottom]) => mid > top - 0.2 * item.size && mid < bottom + 0.2 * item.size);
      if (span && !levels.has(item)) levels.set(item, (span[0] + span[1]) / 2);
    }
  }
  const levelOf = (name, item) => levels.get(item) ?? (item.box[1] + item.box[3]) / 2;
  // A ruled row across the Marks column with no mark of its own ("Method 2 – …",
  // "Accuracy (Q) marks") introduces the marks below it: it goes to the first of
  // them, where there is one, and not to the mark above.
  // (So does a ruled row all in bold with no mark, "Methods of data collection".)
  const heading = (name, item) => name === "answer" && item.bold && (() => {
    const ys = rules.filter((rule) => rule.columns.includes(name) && rule.columns.includes("marks")).map((rule) => rule.y), y = (item.box[1] + item.box[3]) / 2,
      top = Math.max(-Infinity, ...ys.filter((bound) => bound < y)), bottom = Math.min(Infinity, ...ys.filter((bound) => bound >= y)),
      row = (cells[name] ?? []).filter((other) => (other.box[1] + other.box[3]) / 2 > top && (other.box[1] + other.box[3]) / 2 <= bottom);
    return row.every((other) => other.bold || !other.text.trim()) && /\p{L}{4,}/u.test(fragmentText(row)) && /\s/.test(fragmentText(row));
  })();
  const introduced = (name, y) => {
    const ys = rules.filter((rule) => rule.columns.includes(name) && rule.columns.includes("marks")).map((rule) => rule.y),
      top = Math.max(-Infinity, ...ys.filter((bound) => bound < y)), bottom = Math.min(Infinity, ...ys.filter((bound) => bound >= y));
    if (!Number.isFinite(top) || !Number.isFinite(bottom) || points.some((p) => p.mid > top && p.mid <= bottom)) return null;
    // (Not to a printed total, which has no print of its own beside it.)
    // (Nor over an alternative's own heading, which introduces that mark: the row before it closes the route above.)
    const next = points.find((p) => p.mid > bottom);
    if (!next || alternatives.some((a) => a.y > bottom && a.y < next.mid)) return null;
    return ["answer", "guidance"].some((column) => (cells[column] ?? []).some((item) => !item.across && !altItems.has(item) && pointFor(column, levelOf(column, item)) === next)) ? next : null;
  };
  for (const name of ["answer", "guidance"])
    for (const item of cells[name] ?? []) {
      if (altItems.has(item)) continue;
      const p = ((item.across || heading(name, item)) && introduced(name, levelOf(name, item))) || pointFor(name, levelOf(name, item));
      if (p) p[name].push(item);
    }
  // Text with no Marks line at all still belongs to the group.
  if (!points.length) {
    const answer = (cells.answer ?? []).filter((i) => !altItems.has(i)), guidance = cells.guidance ?? [];
    if (answer.length || guidance.length) points.push({ y: -Infinity, allocation: [], items: [], answer, guidance });
  }
  return {
    points: points.map((p) => ({
      allocation: p.allocation,
      allocation_text: p.text ?? "",
      answer: fragmentText(p.answer),
      guidance: fragmentText(p.guidance),
      alternative: alternatives.filter((a) => a.y < p.y).length,
      mid: p.mid,
      items: { marks: p.items, answer: p.answer, guidance: p.guidance },
    })),
    alternatives,
  };
}

// Items grouped into visual rows (for Marks anchors and headings).
function rowsOf(items = []) {
  const rows = [];
  for (const item of [...items].sort((a, b) => a.box[1] - b.box[1] || a.box[0] - b.box[0])) {
    const mid = (item.box[1] + item.box[3]) / 2;
    const row = rows.find((r) => Math.abs(r.mid - mid) < Math.max(2.5, 0.45 * item.size));
    if (row) row.items.push(item);
    else rows.push({ mid, top: item.box[1], items: [item] });
  }
  return rows.sort((a, b) => a.mid - b.mid);
}

export function regionsOf(items, page) {
  const byLine = new Map();
  for (const item of items) {
    const key = item.line;
    byLine.set(key, byLine.has(key) ? union([byLine.get(key), item.raw]) : item.raw);
  }
  return items.length ? [{ page, box: union([...byLine.values()]) }] : [];
}

// One ruled answer cell beside several marks: the print stands on one point.
// The others, empty, carry the same runs and `answer_shared: true`; their
// plain answer stays empty.
function sharedAnswers(points, out) {
  points.forEach((p, at) => {
    const key = p.within?.answer;
    if (!key || p.items.answer.length || out[at].answer_runs) return;
    const holders = points.map((other, index) => index).filter((index) => points[index].within?.answer === key && points[index].items.answer.length);
    if (holders.length === 1 && out[holders[0]].answer_runs) Object.assign(out[at], { answer_runs: out[holders[0]].answer_runs, answer_shared: true });
  });
  return out;
}

// Classify a group from its points. Never sums codes into a maximum.
function interpret(group) {
  // A row "Total: 8" closes the question: its figure is not a mark of the last part.
  const questionTotal = group.points.find((p) => /^Total\s*(?:marks?)?\s*:?$/i.test(p.answer) && !p.guidance && p.allocation.length === 1 && p.allocation[0].kind === "scalar");
  const points = group.points.filter((p) => p !== questionTotal);
  const tokens = points.flatMap((p) => p.allocation);
  const coded = tokens.some((t) => ["method", "accuracy", "independent", "communication", "explanation", "special_case"].includes(t.kind));
  let total = null, totalPoint = null;
  const last = points.at(-1);
  if (last && !last.answer && !last.guidance && last.allocation.length === 1 && last.allocation[0].kind === "scalar" && points.length > 1) {
    total = last.allocation[0].value; totalPoint = last;
  }
  const scoring = points.filter((p) => p !== totalPoint);
  let model = "point";
  const scalars = scoring.flatMap((p) => p.allocation).filter((t) => t.kind === "scalar");
  if (scoring.length === 1 && scalars.length === 1 && scoring[0].allocation.length === 1) {
    const answer = scoring[0].answer;
    model = /^[A-D]$/.test(answer) && scalars[0].value === 1 && !scoring[0].guidance ? "choice" : scalars[0].value >= 6 && !coded ? "levels" : "point";
  }
  const maximum = total ?? (scoring.length === 1 && scalars.length === 1 && scoring[0].allocation.length === 1 ? scalars[0].value : null);
  const scalarSum = !coded && scalars.length > 1 && scalars.length === scoring.flatMap((p) => p.allocation).length
    ? scalars.reduce((n, t) => n + t.value, 0) : null;
  return { model, total, totalPoint, scoring, maximum, scalarSum, coded, questionTotal };
}

// Read one page's marking table rows. Returns label groups (possibly continuing
// a group from the previous page) and the fragments it owns.
function readTablePage(pageIndex, data, frame, items, edges, layout, limit = Infinity) {
  const bottom = Math.min(gridBottom(layout, edges, frame), limit);
  const headerItems = new Set(layout.columns.flatMap((c) => [c.header, ...(c.header.parts ?? []), c.over]));
  const body = [];
  for (const item of items) {
    if (headerItems.has(item)) continue;
    if (item.box[1] < layout.top - 1 || item.box[1] > bottom) continue;
    const left = layout.columns[0].left, right = layout.columns.at(-1).right;
    if (item.box[2] < left - 2 || item.box[0] > right + 2) continue;
    for (const piece of splitMerged(item, layout)) body.push({ ...piece, column: piece.column ?? columnOf(layout, piece) });
  }
  // A row whose cells are merged across the Marks column (no upright rule at
  // its left side there, which a page may draw a few points off the header's)
  // carries no mark: a heading or a note.
  const marksLeft = layout.ruled ? layout.columns.find((column) => column.name === "marks")?.left : null;
  if (marksLeft != null) for (const item of body) {
    const y = (item.box[1] + item.box[3]) / 2;
    if (item.column !== "question" && !edges.some((b) => b.vertical && b[1] <= y && b[3] >= y && Math.abs((b[0] + b[2]) / 2 - marksLeft) <= 12)) item.across = true;
  }
  // Group starts: question-column rows whose text is a printed label.
  // (A label may carry the letter of the word: "Q6(i)" is question 6(i).)
  const labelRows = rowsOf(body.filter((i) => i.column === "question" && !i.turned))
    .map((row) => ({ ...row, text: fragmentText(row.items).replace(/\s+/g, "").replace(/^Q(?=\d)/, "") }));
  const starts = [];
  for (const row of labelRows) {
    if (readLabel(row.text)) starts.push(row);
    else if (starts.length && Math.abs(row.top - starts.at(-1).top) < 30 && readLabel(starts.at(-1).text + row.text)) {
      // A long label wrapped onto a second line: 1(c) / (ii).
      starts.at(-1).text += row.text; starts.at(-1).items.push(...row.items);
    }
  }
  // Ruled row boundaries, each with the columns it crosses.
  const rules = edges.filter((b) => !b.vertical && b[1] > layout.top - 1 && b[1] <= bottom)
    .map((b) => ({ y: (b[1] + b[3]) / 2, x0: b[0], x1: b[2], columns: layout.columns.filter((c) => b[0] <= c.left + 3 && b[2] >= c.right - 3).map((c) => c.name) }));
  // A label can stand in the middle of its cell: the part starts at the rule
  // across the whole table above it.
  const cellTop = (start, before) => layout.ruled ? rules.filter(({ y, columns }) => y < start.top - 2 && y > (before?.top ?? layout.top) + 4 &&
    ["question", "answer", "marks"].every((name) => columns.includes(name))).map(({ y }) => y).sort((a, b) => b - a)[0] : undefined;
  const groups = [];
  const bands = [{ top: layout.top, label: null, items: [] }, ...starts.map((s, at) => ({ top: cellTop(s, starts[at - 1]) ?? s.top - 2, ...readLabel(s.text), labelItems: s.items, items: [] }))];
  for (const item of body) {
    const y = (item.box[1] + item.box[3]) / 2;
    let band = bands[0];
    for (const b of bands) if (b.top <= y) band = b;
    band.items.push(item);
  }
  // A row across the whole table before its first label (no upright rule
  // between the columns where it stands, as the other rows have) is a note
  // on the questions below, not more of the question above.
  const inner = layout.columns.slice(0, -1).map((column, at) => [column.right - 3, layout.columns[at + 1].left + 3]);
  const across = (item) => {
    const y = (item.box[1] + item.box[3]) / 2;
    return !edges.some((b) => b.vertical && b[1] <= y && b[3] >= y && inner.some(([left, right]) => (b[0] + b[2]) / 2 >= left && (b[0] + b[2]) / 2 <= right));
  };
  if (layout.ruled && bands.length > 1 && bands.slice(1).some((band) => band.items.some((item) => !across(item)))) {
    const note = bands[0].items.filter(across);
    if (note.length) {
      bands[0].items = bands[0].items.filter((item) => !note.includes(item));
      bands.splice(1, 0, { top: -Infinity, label: null, note: true, items: note });
    }
  }
  for (const band of bands) {
    if (band.note) { groups.push({ page_index: pageIndex, label: null, note: fragmentText(band.items), items: band.items }); continue; }
    const content = band.items.filter((i) => !(band.labelItems ?? []).includes(i));
    if (!band.label && !content.some((i) => i.column !== "question")) continue;
    const cells = {};
    for (const item of content) (cells[item.column] ??= []).push(item);
    groups.push({ columns: layout.ruled ? layout.columns.map(({ name, left, right }) => ({ name, left, right })) : null, page_index: pageIndex, label: band.label, ...(band.item ? { item: band.item } : {}), continuation: !band.label, cells, labelItems: band.labelItems ?? [], items: band.items });
  }
  for (const group of groups) group.rules = rules;
  return { groups, owned: body, bottom };
}

// Level-descriptor tables: rows "Level n | descriptor | a–b". Read from the
// ruled grid's cells so wrapped descriptors stay in their row.
function levelTables(pageIndex, items, tables, frame) {
  const result = [], owned = new Set();
  const inCell = (cell) => items.filter((i) => {
    const x = (i.box[0] + i.box[2]) / 2, y = (i.box[1] + i.box[3]) / 2;
    return x >= cell[0] && x <= cell[2] && y >= cell[1] && y <= cell[3];
  });
  const inCellText = (cell) => fragmentText(inCell(cell));
  for (const table of tables) {
    const bands = [];
    // Rows in reading coordinates: cells sharing a top edge, left to right.
    const rows = [];
    for (const cell of table.cells.map((c) => frame.box(c)).sort((a, b) => a[1] - b[1] || a[0] - b[0])) {
      const row = rows.find((r) => Math.abs(r[0][1] - cell[1]) < 2 && Math.abs(r[0][3] - cell[3]) < 2);
      if (row) row.push(cell); else rows.push([cell]);
    }
    let levelColumn = false;
    for (const row of rows) {
      const cells = row.sort((a, b) => a[0] - b[0]).filter((c) => inCellText(c));
      if (cells.length < 2) continue;
      if (/^Level$/i.test(inCellText(cells[0]))) { levelColumn = true; continue; }
      const first = inCell(cells[0]), last = inCell(cells.at(-1));
      const level = fragmentText(first).match(levelColumn ? /^(?:Level|Band|L)?\s*(\d+)$/i : /^(?:Level|Band|L)\s*(\d+)\b/i);
      const range = fragmentText(last).match(/^(\d{1,2})(?:\s*[–-]\s*(\d{1,2}))?(?:\s*marks?)?$/i);
      if (!level || !range) continue;
      const middle = cells.slice(1, -1).flatMap(inCell);
      bands.push({
        level: Number(level[1]), min: Number(range[1]), max: Number(range[2] ?? range[1]),
        descriptor: fragmentText(middle.length ? middle : first.filter((i) => !/^(Level|Band)/i.test(i.text.trim()))),
        items: [...first, ...middle, ...last],
      });
    }
    if (!bands.length) continue;
    // The heading is the bold text just above the grid (not its header row),
    // e.g. "Marking criteria for Section A Question 1(a)" or "AO1 – …".
    const top = frame.box(table.bbox)[1];
    const heading = rowsOf(items.filter((i) => i.bold && i.box[3] <= top + 1 && i.box[1] > top - 80 &&
        !/^(PUBLISHED|Table [A-Z])$/i.test(i.text.trim())))
      .slice(-2).map((r) => fragmentText(r.items)).join(" ");
    for (const band of bands) for (const item of band.items) owned.add(item);
    result.push({
      page_index: pageIndex, heading,
      scope: questionScope(heading),
      top,
      bands: bands.map(({ items: bandItems, ...band }) => ({ ...band, regions: regionsOf(bandItems, pageIndex) })),
    });
  }
  return { levels: result, owned };
}

// "Question 1(a)", "Questions 2, 3 and 4" → ["1(a)"], ["2", "3", "4"].
export function questionScope(text) {
  const result = [];
  for (const m of text.matchAll(/Questions?\s+((?:\d+(?:\([a-z]+\))*(?:\s*(?:,|and|&|or|–|-)\s*(?:Questions?\s+)?)?)+)/gi))
    result.push(...m[1].match(/\d+(?:\([a-z]+\))*/gi));
  return [...new Set(result)];
}

function pageKind(index, text, hasTable, hasLevels) {
  if (index === 0) return "cover";
  if (hasTable) return "marking_table";
  if (hasLevels) return "level_descriptors";
  if (/MARKING PRINCIPLE|Marking Principles|marking principles/.test(text)) return "principles";
  if (/\bAnnotations?\b/.test(text) && /\bMeaning\b/.test(text)) return "annotations";
  return "guidance";
}

// evidence: [{ pageText, tables }] per page (tables = findTables result).
// cellRuns, when given, reads one cell's fragments as runs (scheme-notation.js);
// the layout itself reads no notation.
export function readSchemeLayout(evidence, cellRuns = null) {
  const groups = [], levels = [], pages = [], ownedKeys = new Set(), issues = [];
  evidence.forEach(({ pageText: data, tables }, pageIndex) => {
    const frame = readingFrame(data);
    const items = fragments(data, frame);
    // Rules in reading coordinates; orientation is judged after rotation.
    const edges = (tables?.edges ?? []).map((e) => {
      const b = frame.box([e.x0, e.top, e.x1, e.bottom]);
      b.vertical = b[3] - b[1] > b[2] - b[0];
      return b;
    });
    const sets = headerSets(items).sort((a, b) => a[0].item.box[1] - b[0].item.box[1]);
    const owned = [];
    sets.forEach((set, index) => {
      const layout = columnsFor(set, edges, frame);
      if (!layout.ruled) issues.push({ page_index: pageIndex, reason: "Marking table without ruled columns; header-word boundaries used" });
      // A second header on the page starts a new grid: the first stops above it.
      const next = sets.slice(index + 1).find((other) => other[0].item.box[1] > layout.top + 5);
      const page = readTablePage(pageIndex, data, frame, items, edges, layout, next ? Math.min(next[0].item.box[1], ...next.map((h) => h.over?.box[1] ?? Infinity)) - 1 : Infinity);
      groups.push(...page.groups.map((g) => ({ ...g, layout })));
      owned.push(...page.owned);
    });
    const key = (i) => JSON.stringify([pageIndex, i.line, i.span]);
    const inTable = new Set(owned.map(key));
    const level = levelTables(pageIndex, items.filter((i) => !inTable.has(key(i))), tables?.tables ?? [], frame);
    levels.push(...level.levels);
    for (const item of [...owned, ...level.owned]) ownedKeys.add(key(item));
    const text = items.map((i) => i.text).join(" ");
    pages.push({ page_index: pageIndex, kind: pageKind(pageIndex, text, sets.length > 0, level.levels.length > 0), reading: { width: frame.width, height: frame.height, rotation: frame.rotation } });
  });
  // A level table continued at the top of the next page carries on its bands
  // (the next level down) and inherits the heading and scope.
  const levelSchemes = [];
  for (const table of levels) {
    const previous = levelSchemes.at(-1);
    if (previous && table.page_index === previous.pages.at(-1) + 1 && table.bands[0].level === previous.bands.at(-1).level - 1 &&
        (!table.heading || table.heading === previous.heading || !table.scope.length)) {
      previous.bands.push(...table.bands); previous.pages.push(table.page_index);
      continue;
    }
    const { top, page_index, ...rest } = table;
    void top;
    levelSchemes.push({ ...rest, page_index, pages: [page_index] });
  }
  // Join continuation groups (rows without a label, usually after a page
  // break) to the preceding labelled group; keep where they came from.
  const merged = [];
  let notes = [];
  for (const group of groups) {
    if (group.note != null) { notes.push(group.note); continue; }
    if (group.continuation && merged.length) {
      const target = merged.at(-1);
      target.parts.push(group);
      continue;
    }
    // Cambridge reprints the label on each page a long answer spans.
    const previous = merged.at(-1);
    // (Items numbered under one part, 5(b)(ii)1 and 5(b)(ii)2, are one answer.)
    if (previous && previous.label === group.label && group.item > previous.parts.at(-1).item) {
      previous.parts.push(group);
      continue;
    }
    if (previous && previous.label === group.label && group.page_index > previous.parts.at(-1).page_index &&
        group.page_index - previous.parts.at(-1).page_index <= 1) {
      previous.parts.push(group);
      continue;
    }
    if (group.continuation) {
      issues.push({ page_index: group.page_index, reason: "Marking rows before the first printed label" });
      continue;
    }
    merged.push({ label: group.label, parts: [group], notes });
    notes = [];
  }
  const entries = merged.map(({ label, parts, notes: tableNotes }) => {
    const cells = {};
    for (const part of parts) for (const [name, list] of Object.entries(part.cells)) (cells[name] ??= []).push(...list.map((i) => ({ ...i, box: [i.box[0], i.box[1] + 10000 * (part.page_index - parts[0].page_index), i.box[2], i.box[3] + 10000 * (part.page_index - parts[0].page_index)], page: part.page_index })));
    const rules = parts.flatMap((part) => (part.rules ?? []).map((rule) => ({ ...rule, y: rule.y + 10000 * (part.page_index - parts[0].page_index) })));
    const { points, alternatives } = markingPoints(cells, rules);
    // Each point's ruled cell in a column, on its own page ({ page, box }); one cell shared by several points is the first's.
    const shared = new Set();
    const cellOf = (p, name) => {
      const k = Math.floor((p.mid ?? NaN) / 10000), part = parts.find((value) => value.page_index - parts[0].page_index === k),
        column = part?.columns?.find((value) => value.name === name), ys = rules.filter((rule) => rule.columns.includes(name)).map((rule) => rule.y);
      if (!column) return null;
      const top = Math.max(-Infinity, ...ys.filter((y) => y < p.mid)), bottom = Math.min(Infinity, ...ys.filter((y) => y >= p.mid));
      const box = [column.left, top - 10000 * k, column.right, bottom - 10000 * k];
      if (!box.every(Number.isFinite) || box[1] < 0 || box[3] > 10000) return null;
      p.within = { ...p.within, [name]: name + k + box };
      if (shared.has(name + k + box)) return null;
      shared.add(name + k + box);
      return { page: part.page_index, box };
    };
    for (const p of points) p.cell = { answer: cellOf(p, "answer"), guidance: cellOf(p, "guidance") };
    const verdict = interpret({ points });
    const text = points.map((p) => p.answer + "\n" + p.guidance).join("\n");
    // Levels-marked: an uncoded cap of 6+ whose text or document uses levels.
    if (verdict.model === "levels" && !/\bLevels?\b|\bL\d\b|\bAO\d\b/.test(text) && !levels.length) verdict.model = "point";
    // Uncoded per-point scalars (sciences) are additive; record that origin.
    let origin = verdict.total != null ? "printed_total" : verdict.maximum != null ? "single_allocation" : null;
    if (verdict.maximum == null && verdict.scalarSum != null) { verdict.maximum = verdict.scalarSum; origin = "sum_of_scalar_points"; }
    const pagesOf = (list) => [...new Set(list.map((i) => i.page))];
    const regions = (list) => pagesOf(list).flatMap((p) => regionsOf(list.filter((i) => i.page === p), p));
    const repeated = merged.filter((m) => m.label === label).length > 1;
    return {
      printed_label: label,
      page_index: parts[0].page_index,
      pages: [...new Set(parts.map((p) => p.page_index))],
      model: verdict.model,
      maximum_marks: verdict.maximum,
      maximum_origin: origin,
      printed_total: verdict.total,
      ...(verdict.questionTotal ? { question_total_text: verdict.questionTotal.allocation_text } : {}),
      answer_text: points.filter((p) => p !== verdict.totalPoint && p !== verdict.questionTotal).map((p) => p.answer).filter(Boolean).join("\n"),
      guidance_text: points.map((p) => p.guidance).filter(Boolean).join("\n") || null,
      points: sharedAnswers(verdict.scoring, verdict.scoring.map((p) => ({
        allocation_text: p.allocation_text, allocation: p.allocation, answer: p.answer, guidance: p.guidance || null,
        alternative: p.alternative,
        ...(cellRuns ? { answer_runs: cellRuns(p.items.answer, p.cell?.answer), guidance_runs: cellRuns(p.items.guidance, p.cell?.guidance) } : {}),
        // A figure stands in the cell: the runs leave it (and its labels) out.
        ...(cellRuns?.figure?.(p.cell?.answer) ? { answer_figure: true } : {}), ...(cellRuns?.figure?.(p.cell?.guidance) ? { guidance_figure: true } : {}),
        regions: { marks: regions(p.items.marks), answer: regions(p.items.answer), guidance: regions(p.items.guidance) },
      }))),
      alternatives: alternatives.map((a) => ({ text: a.text, regions: regions(a.items) })),
      label_regions: parts.flatMap((p) => regionsOf(p.labelItems, p.page_index)),
      total_regions: verdict.totalPoint ? regions(verdict.totalPoint.items.marks) : [],
      regions: regions(parts.flatMap((p) => p.items.map((i) => ({ ...i, page: p.page_index })))),
      diagnostics: [
        // A note printed across the table above this question (it holds for the questions that follow).
        ...(tableNotes ?? []).map((text) => ({ kind: "table_note", text })),
        ...(verdict.scalarSum != null ? [{ kind: "scalar_points_sum", value: verdict.scalarSum }] : []),
        ...(repeated ? [{ kind: "repeated_label" }] : []),
        ...(points.some((p) => p.allocation.some((t) => t.kind === "text")) ? [{ kind: "unparsed_allocation" }] : []),
        ...(!points.length ? [{ kind: "no_allocation" }] : []),
      ],
    };
  });
  const unassigned = evidence.map(({ pageText }, pageIndex) => ({
    page_index: pageIndex,
    line_ids: Object.entries(pageText.lines)
      .filter(([id, line]) => line.spans.some((span, s) => (span.decoded_text ?? span.text ?? "").trim() && !ownedKeys.has(JSON.stringify([pageIndex, id, s]))))
      .map(([id]) => id),
  }));
  return { entries, levels: levelSchemes, pages, unassigned, issues };
}
