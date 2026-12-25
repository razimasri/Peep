// Older ruled mark schemes (component scheme_layout): Cambridge mathematics of
// about 2002 to 2016 (9709, 9231, 0580, 0606, 0607).
//
// These tables print no Question | Answer | Marks heading, or one of their own
// ("Qu | Solution | Part Marks"), and their columns differ from subject to
// subject. The columns come from the ruled uprights, what each holds from its
// print: question numbers and part letters, mark codes (M1, A1, B1), totals
// ([5]), text. A label can also stand inside the answer cell ("(i) …" at a
// hanging indent) or under the question's number, and one ruled row can hold
// several parts and many marks, so parts and marks are placed by the height
// their print stands at.
//
// The result has the shape of the modern reader (scheme-layout.js): entries
// with marking points, runs read by scheme-notation.js, regions, and every
// line that belongs to no entry listed as unassigned. Null when the document
// does not read as one complete run of questions: the plainer readers of
// mark-scheme.js then take it.
import { readingFrame, fragments, fragmentRows, fragmentText, rowText, regionsOf, parseAllocation } from "./scheme-layout.js";
import { readingEvidence, schemeCellRuns, spanGlyphs } from "./scheme-notation.js";

const middle = (box) => (box[1] + box[3]) / 2;
const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];
const headerWord = /^(?:Qu?(?:estion)?s?\.?|Qn\.?(?: ?&)?(?: ?Part)?|& ?Part|No\.?|Q(?:u(?:estion)?)?\.? ?(?:No\.?|Numbers?)|Answers?|Solutions?|Working|Mark Scheme Details|Mark Scheme|Details|Marks?|Marks? available|Part|Parts?|Part Marks?|Part Totals?|Totals?|Total Marks?|Max\.? marks?|Notes?|Comments?|Guidance|Additional guidance|Marks? Notes?|Notes for examiners|Alternative (?:solutions?|answers?)|Commentary)$/i;
const partSource = "\\(\\s*(?:[a-z]|[ivx]{2,5})\\s*\\)";
const labelRow = new RegExp(`^(?:\\d{1,2}\\s*\\.?)?(?:(?<=\\d)[EO])?\\s*(?:EITHER|OR|Either|Or)?\\s*(?:${partSource}\\s*)*(?:EITHER|OR|Either|Or)?$`);
const totalRow = /^[[(]\s*\d{1,2}\s*[\])]$/;
const inlineStart = new RegExp(`^\\s*(?:\\d{1,2}\\s+)?(?:${partSource}\\s*)+(?=\\S)`);
const inlineLabel = new RegExp(`^(?:\\d{1,2}\\s*\\.?)?\\s*(?:(?<=\\d\\s*)(?:EITHER|OR)|(?<=\\d)[EO])?\\s*(?:${partSource}\\s*)*$`);
const successor = { i: "ii", ii: "iii", iii: "iv", iv: "v", v: "vi", vi: "vii", vii: "viii", viii: "ix", ix: "x", x: "xi", xi: "xii" };

// A tick after a code is the follow-through mark (A1√, B1✓).
const followed = (text) => text.replace(/([MABCEP]\d|\b\d)\s*[√✓✔]/gu, "$1 FT").replace(/\b([MAB])\s*(\d)\s*(?:\u221a|\uf0d6)/g, "$1$2 FT");
// "P" and "J" codes (0607, 0580) count as marks awarded on their own.
// A star after a bare figure ("2*": look at the working) is no part of the mark.
const allocationOf = (text) => parseAllocation(followed(text).replace(/(?<![A-Za-z0-9])[PJ](?=\d)/g, "B").replace(/;/g, ",").replace(/(?<![A-Za-z\d])(\d{1,2})\s*\*/g, "$1").replace(/(?<![A-Za-z\d])(\d{1,2})(FT|ft)\b/g, "$1 $2"));
const isCode = (token) => Boolean(token.code);
const isMark = (token) => token.code || token.kind === "scalar" || token.kind === "range";

// What one printed row of a column is.
function kindOf(text) {
  const value = text.replace(/\s+/g, " ").trim();
  if (!value) return "blank";
  if (/^\d{1,2}$/.test(value)) return "number";
  if (totalRow.test(value)) return "total";
  if (labelRow.test(value)) return "label";
  const tokens = allocationOf(value);
  if (tokens.some(isCode) && tokens.filter((token) => !isMark(token)).length <= 1) return "code";
  if (/^\d{1,2}\s*(?:\*|√|✓|ft|FT|cao|dep|oe|\[\s*\d+\s*\])$/.test(value)) return "scalar";
  return "text";
}

// Tables of one page: groups of uprights that overlap in height, each with
// the uprights that run through half of it.
function framesOf(edges) {
  const uprights = edges.filter((b) => b.vertical && b[3] - b[1] > 5).sort((a, b) => a[1] - b[1]), groups = [];
  for (const b of uprights) {
    const group = groups.at(-1);
    if (group && b[1] < group.bottom + 4) { group.list.push(b); group.bottom = Math.max(group.bottom, b[3]); }
    else groups.push({ top: b[1], bottom: b[3], list: [b] });
  }
  return groups.map((group) => {
    const columns = [];
    for (const b of [...group.list].sort((p, q) => p[0] - q[0])) {
      const x = (b[0] + b[2]) / 2, last = columns.at(-1);
      if (last && x - last.x < 3) last.list.push(b); else columns.push({ x, list: [b] });
    }
    const height = group.bottom - group.top;
    const xs = columns.filter(({ list }) => {
      let covered = 0, end = -Infinity;
      for (const b of [...list].sort((p, q) => p[1] - q[1])) { covered += Math.max(0, b[3] - Math.max(end, b[1])); end = Math.max(end, b[3]); }
      return covered >= 0.5 * height;
    }).map(({ x }) => x);
    const level = edges.filter((b) => !b.vertical && b[1] >= group.top - 4 && b[3] <= group.bottom + 4);
    // A table drawn without its outer uprights: its level rules show them.
    const wide = level.filter((b) => xs.length && b[2] - b[0] > 0.5 * (xs.at(-1) - xs[0]));
    if (wide.length) {
      const left = median(wide.map((b) => b[0])), right = median(wide.map((b) => b[2]));
      if (left < xs[0] - 12) xs.unshift(left);
      if (right > xs.at(-1) + 12) xs.push(right);
    }
    return { top: group.top, bottom: group.bottom, xs, level };
  }).filter((frame) => frame.xs.length >= 2);
}

// A span whose print stands in two cells, or holds a label and the answer
// after it, becomes two spans of its line. `cut(glyphs, span)` names the
// glyphs at which a new piece begins. The line, its glyphs and its id stay.
function cutSpans(pageText, cut) {
  let changed = false;
  const lines = Object.fromEntries(Object.entries(pageText.lines).map(([id, line]) => {
    const glyphs = pageText.raw?.[id];
    if (!glyphs?.length || !line.spans.some((span) => (span.decoded_text ?? span.text ?? "").trim().length > 1)) return [id, line];
    const own = spanGlyphs(line, glyphs);
    if (!own) return [id, line];
    let split = false;
    const spans = line.spans.flatMap((span, index) => {
      const list = own[index], at = list.some((glyph) => glyph.c.trim()) ? cut(list, span) : [];
      const starts = [...new Set(at)].filter((n) => n > 0 && n < list.length && list.slice(0, n).some((glyph) => glyph.c.trim()) && list.slice(n).some((glyph) => glyph.c.trim())).sort((a, b) => a - b);
      if (!starts.length) return [span];
      split = true;
      return [0, ...starts].map((from, k) => {
        const part = list.slice(from, starts[k] ?? list.length), text = part.map((glyph) => glyph.c).join("");
        const inked = part.filter((glyph) => glyph.c.trim()), boxes = inked.map((glyph) => glyph.bbox);
        return { ...span, text, ...(span.decoded_text != null ? { decoded_text: text } : {}), origin: inked[0].origin,
          bbox: [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))] };
      });
    });
    if (!split) return [id, line];
    changed = true;
    return [id, { ...line, spans }];
  }));
  return changed ? { ...pageText, lines } : pageText;
}

// Column of a frame a box stands in (by the start of its print).
const columnAt = (frame, item) => {
  const x = item.left ?? item.box[0], at = x + Math.min(4, (item.box[2] - x) / 2);
  for (let k = 0; k + 1 < frame.xs.length; k++) if (at >= frame.xs[k] - 1.5 && at < frame.xs[k + 1] - (k + 2 === frame.xs.length ? -6 : 0)) return k;
  return -1;
};

// The page's fragments, frames and the frame and column each stands in.
function placed(page) {
  const { data, frame, frames } = page;
  page.items = fragments(data, frame);
  for (const table of frames) table.items = [];
  for (const item of page.items) {
    const y = middle(item.box), table = frames.find((value) => y > value.top - 2 && y < value.bottom + 2 && item.box[2] > value.xs[0] && item.box[0] < value.xs.at(-1));
    const column = table ? columnAt(table, item) : -1;
    if (!table || column < 0) continue;
    table.items.push(item);
    item.column = column;
  }
}

// Same columns, within the few points a table moves from page to page.
const alike = (a, b) => a.length === b.length && a.every((x, k) => Math.abs(x - b[k]) < 30);

// What each column of a table holds, from the print of every table that
// shares its columns.
function rolesOf(frames) {
  const count = frames[0].xs.length - 1, stats = [];
  for (let k = 0; k < count; k++) {
    const kinds = { number: 0, label: 0, total: 0, code: 0, scalar: 0, text: 0, blank: 0 }, words = [];
    for (const frame of frames) for (const row of fragmentRows(frame.items.filter((item) => item.column === k && !item.header))) {
      const text = rowText(row).replace(/^\s*(?:\[\s*\d{1,2}\s*\]\s*)?(\d{1,2}|\([a-z]+\))\s*\[\s*\d{1,2}\s*\]$/, "$1");
      kinds[kindOf(text)] += 1;
      words.push(text);
    }
    stats.push({ ...kinds, rows: words.length, words });
  }
  const roles = Array(count).fill(null), held = (s) => s.rows > 0;
  let k = 0;
  while (k < count && !held(stats[k])) k++;
  // Labels: numbers and part letters from the left.
  const named = (s) => (s.number + s.label) / Math.max(1, s.rows);
  if (k < count && named(stats[k]) >= 0.6) {
    roles[k++] = "label";
    while (k < count - 1 && (!held(stats[k]) || (stats[k].label > 0 && stats[k].label / stats[k].rows >= 0.6))) { if (held(stats[k])) roles[k] = "label"; k++; }
  }
  // Marks: the column richest in codes, else (one mark a part) in figures.
  const marked = (s) => (s.code + s.number + s.total + s.scalar) / Math.max(1, s.rows), rest = stats.map((s, at) => ({ s, at })).filter(({ s, at }) => !roles[at] && held(s));
  const coded = rest.filter(({ s }) => s.code >= 1 && marked(s) >= 0.55).sort((a, b) => b.s.code - a.s.code)[0],
    figures = rest.filter(({ s, at }) => marked(s) >= 0.6 && s.number + s.scalar > 0 && rest.some((other) => other.at < at && other.s.text > 0))[0];
  const marks = coded && (!figures || coded.s.code >= 0.25 * figures.s.rows || coded.at === figures.at) ? coded : figures ?? coded;
  if (marks) roles[marks.at] = "marks";
  for (const { s, at } of rest) {
    if (roles[at]) continue;
    if (marks && at > marks.at && s.text === 0 && marked(s) >= 0.7) roles[at] = "total";
    else roles[at] = !marks || at < marks.at ? "answer" : "guidance";
  }
  // Marks left of all text ("M1 | For using …"): the text is the answer.
  if (marks && !roles.includes("answer")) { const at = roles.indexOf("guidance"); if (at >= 0) roles[at] = "answer"; }
  return { roles, stats };
}

const parts = (text) => [...text.matchAll(/\(\s*([a-z]{1,5})\s*\)/gi)].map((m) => m[1].toLowerCase());
// The label at the start of a row: number, part letters, EITHER or OR.
function labelOf(text) {
  const m = new RegExp(`^\\s*(?:(\\d{1,2})(?![\\d.,:/%°]))?\\s*\\.?\\s*((?:${partSource}\\s*)*)`, "i").exec(text);
  return { number: m?.[1] ?? null, parts: parts(m?.[2] ?? ""), length: m?.[0].length ?? 0 };
}

// Where the reading stands: question, side of an EITHER … OR question, path of
// part letters. A letter or a numeral takes the place of its own kind and
// opens a level under the other kind: 6(i), (ii); 3(b)(i), (ii), (c).
const kindIn = (path, value) => {
  const letter = path.find((level) => level.kind === "letter"), roman = path.find((level) => level.kind === "roman");
  if (!/^[ivx]+$/.test(value)) return "letter";
  if (value.length === 1 && letter && letter.value.charCodeAt(0) + 1 === value.charCodeAt(0) && successor[roman?.value] !== value) return "letter";
  return "roman";
};
// Null where the label does not follow what stands before it.
function follow(state, label) {
  let { question, side, path } = state;
  if (label.number != null) {
    const number = Number(label.number);
    if (question == null ? number !== 1 : number !== question && number !== question + 1) return null;
    if (number !== question) { path = []; side = ""; }
    question = number;
  } else if (question == null) return null;
  if (label.side) { side = label.side; path = []; }
  path = [...path];
  let deep = 0;
  for (const value of label.parts) {
    const kind = kindIn(path, value), at = path.findIndex((level) => level.kind === kind);
    if (at >= 0 && at >= deep) {
      if (path[at].value === value) { deep = at + 1; continue; }
      const next = kind === "roman" ? successor[path[at].value] === value : path[at].value.length === 1 && path[at].value.charCodeAt(0) + 1 === value.charCodeAt(0);
      if (!next) return null;
      path = [...path.slice(0, at), { kind, value }];
      deep = at + 1;
    } else {
      if (at >= 0 || value !== (kind === "roman" ? "i" : "a")) return null;
      path.push({ kind, value });
      deep = path.length;
    }
  }
  return { question, side, path };
}
const nameOf = ({ question, side, path }) => question + side + path.map(({ value }) => "(" + value + ")").join("");

// The printed lines of one column: rows of print, each with what is built on
// it (the parts of a fraction on their bar, raised and lowered print, the rows
// between the ends of a tall bracket). `level` is where the line stands.
function linesOf(items, bars) {
  const rows = fragmentRows(items).map((row) => ({ items: row, top: Math.min(...row.map((i) => i.box[1])), bottom: Math.max(...row.map((i) => i.box[3])), mid: median(row.map((i) => middle(i.box))), size: Math.max(...row.map((i) => i.size)) }));
  if (!rows.length) return [];
  const main = median(items.map((item) => item.size)), size = Math.max(main, 8), held = rows.map((_, k) => k), root = (k) => (held[k] === k ? k : (held[k] = root(held[k]))), levels = rows.map(() => null);
  const join = (list) => { for (const k of list.slice(1)) held[root(k)] = root(list[0]); };
  const base = (item) => item.box[3] - (item.drop ?? 0.2 * item.size);
  for (const bar of bars) {
    const inside = (item) => item.box[0] >= bar[0] - 3 && item.box[2] <= bar[2] + 3, y = middle(bar),
      over = rows.map((row, k) => k).filter((k) => rows[k].items.some((item) => inside(item) && y - base(item) > 0.1 * item.size && y - base(item) < 0.95 * size)),
      under = rows.map((row, k) => k).filter((k) => rows[k].items.some((item) => inside(item) && base(item) - y > 0.4 * item.size && base(item) - y < 1.5 * size));
    if (!over.length || !under.length) continue;
    const axis = rows.map((row, k) => k).filter((k) => !over.includes(k) && !under.includes(k) && Math.abs(rows[k].mid - y) < 0.45 * size && rows[k].items.some((item) => !inside(item)));
    const all = [...axis, ...over, ...under];
    join(all);
    const wide = bar[2] - bar[0];
    for (const k of all) if (!levels[root(k)] || levels[root(k)].wide < wide) levels[root(k)] = { y: axis.length ? rows[axis[0]].mid : y, wide };
  }
  rows.forEach((open, k) => {
    const piece = open.items.find((item) => /[\u239b\u23a1\u23a7\uf0e6\uf0e9\uf0ec\uf8eb\uf8ee\uf8f1]/.test(item.text));
    if (!piece) return;
    const end = rows.findIndex((row, n) => n > k && row.top - open.top < 8 * size && row.items.some((item) => /[\u239d\u23a3\u23a9\uf0e8\uf0eb\uf0ee\uf8ed\uf8f0\uf8f3]/.test(item.text) && Math.abs(item.box[0] - piece.box[0]) < 0.6 * size));
    if (end > k) join(rows.map((_, n) => n).filter((n) => n >= k && n <= end));
  });
  // Raised, lowered and stray small print belongs to the line it touches.
  rows.forEach((row, k) => {
    if (row.size >= 0.85 * main && row.items.some((item) => /[\p{L}\p{N}]/u.test(item.text))) return;
    const near = rows.map((other, n) => ({ n, gap: Math.max(other.top - row.bottom, row.top - other.bottom) })).filter(({ n }) => root(n) !== root(k) && (rows[n].size >= 0.85 * main || rows[n].size > row.size)).sort((a, b) => a.gap - b.gap)[0];
    if (near && near.gap < 0.3 * size) join([near.n, k]);
  });
  const lines = new Map();
  rows.forEach((row, k) => { const at = root(k); lines.set(at, [...(lines.get(at) ?? []), k]); });
  return [...lines.values()].map((list) => {
    const own = list.map((k) => rows[k]), level = list.map((k) => levels[k]).filter(Boolean).sort((a, b) => b.wide - a.wide)[0], largest = own.reduce((a, b) => (b.size > a.size + 0.5 ? b : a));
    return { items: own.flatMap((row) => row.items), top: Math.min(...own.map((row) => row.top)), bottom: Math.max(...own.map((row) => row.bottom)), level: level?.y ?? largest.mid, size };
  }).sort((a, b) => a.level - b.level);
}
const textOf = (line) => fragmentText(line.items).replace(/\s+/g, " ").trim();
const alternativeRow = /^(?:OR|Or|or|ALTERNATIVELY|Alternatively|Alternative|Alt\.?|Alternative (?:method|solution)s?(?: \d)?|(?:OR|Or) alternative (?:method|solution)s?)\s*[:.,]?$/;

// The marks of a part: one anchor for each printed row of the marks column.
// A total ("[5]") under or beside them is kept apart.
function anchorsOf(items) {
  const anchors = [], totals = [], wholes = [];
  for (const row of fragmentRows(items)) {
    let own = row, text = rowText(row);
    // "Total: 7" under a question's marks.
    const sum = /^[[(]?\s*Total\s*:?\s*(\d{1,3})\s*(?:marks?)?\s*[\])]?$/i.exec(text);
    if (sum) { wholes.push({ value: Number(sum[1]), text, items: row }); continue; }
    const last = row.at(-1), closing = /[[(]\s*(\d{1,2})\s*[\])]\s*$/.exec(text);
    if (closing) {
      const at = row.length > 1 && /^\s*[[(]?\s*\d{0,2}\s*[\])]\s*$/.test(last.text) ? row.findIndex((item) => /^\s*[[(]/.test(item.text) && item.box[0] <= last.box[0]) : text === closing[0].trim() ? 0 : -1;
      if (at >= 0) {
        const items = row.slice(at);
        totals.push({ value: Number(closing[1]), text: closing[0].trim(), mid: median(items.map((item) => middle(item.box))), items });
        own = row.slice(0, at); text = rowText(own);
      } else {
        // (The total in one span with its mark: "B1ft [3]".)
        totals.push({ value: Number(closing[1]), text: closing[0].trim(), mid: middle(last.box), items: [] });
        text = text.slice(0, closing.index).trim();
      }
    }
    if (!own.length) continue;
    const top = Math.min(...own.map((i) => i.box[1])), bottom = Math.max(...own.map((i) => i.box[3])), mid = median(own.map((i) => middle(i.box))), before = anchors.at(-1), size = Math.max(...own.map((i) => i.size));
    const close = before && top - before.bottom < 0.9 * size;
    const allocation = allocationOf(text), words = !allocation.some(isMark);
    // "B2, 1," over "0"; "DB" over "2,1,0"; a word under its mark ("A1" over "ft", "AG").
    if (close && ((/,\s*$/.test(before.text) && /^\d+(?:\s*,\s*\d+)*,?$/.test(text)) || (/^\*?D?(?:SC|[MABCSEP])$/.test(before.text) && /^\d/.test(text)) || words)) {
      before.text += (/^\*?D?(?:SC|[MABCSEP])$/.test(before.text) ? "" : " ") + text;
      before.items.push(...own); before.bottom = bottom;
      continue;
    }
    anchors.push({ top, bottom, mid, text, items: [...own], size });
  }
  for (const anchor of anchors) anchor.allocation = allocationOf(anchor.text);
  return { anchors, totals, wholes };
}

// Each line of a column to its mark. A mark takes the line it stands beside;
// in a ruled cell with one mark every line is that mark's. Lines without a mark
// between two marked ones part at the widest white between them; where they are
// set evenly, working leads to the mark below it and a note's further lines
// follow the mark above.
function sharesOf(lines, anchors, name, bounds) {
  const shares = anchors.map(() => []);
  if (!anchors.length) return shares;
  const bandOf = (y) => bounds.filter((bound) => bound < y).length, groups = new Map();
  for (const line of lines) { const band = bandOf(line.level); groups.set(band, [...(groups.get(band) ?? []), line]); }
  for (const [band, list] of groups) {
    const here = anchors.map((anchor, k) => ({ anchor, k })).filter(({ anchor }) => bandOf(anchor.mid) === band);
    if (!here.length) {
      let k = anchors.findLastIndex((anchor) => bandOf(anchor.mid) < band);
      shares[Math.max(0, k)].push(...list);
      continue;
    }
    if (here.length === 1) { shares[here[0].k].push(...list); continue; }
    const owner = new Map(), size = list[0].size, claimed = new Set();
    for (const { anchor, k } of here) {
      const beside = list.filter((line) => anchor.mid > line.top - 0.2 * size && anchor.mid < line.bottom + 0.2 * size).sort((a, b) => Math.abs(a.level - anchor.mid) - Math.abs(b.level - anchor.mid))[0];
      if (!beside) continue;
      if (!owner.has(beside)) { owner.set(beside, k); claimed.add(k); }
    }
    // A mark with no line of its own takes one just above or below it that no mark stands beside.
    for (const { anchor, k } of here) {
      if (claimed.has(k)) continue;
      const free = list.filter((line) => !owner.has(line) && Math.max(line.top - anchor.mid, anchor.mid - line.bottom) < 0.9 * size &&
        ![...owner].some(([other, at]) => (other.level < line.level && at > k) || (other.level > line.level && at < k)))
        .sort((a, b) => Math.abs(a.level - anchor.mid) - Math.abs(b.level - anchor.mid))[0];
      if (free) { owner.set(free, k); claimed.add(k); }
    }
    for (let k = 0; k < list.length;) {
      if (owner.has(list[k])) { k++; continue; }
      let end = k;
      while (end < list.length && !owner.has(list[end])) end++;
      const run = list.slice(k, end), before = k ? owner.get(list[k - 1]) : null, after = end < list.length ? owner.get(list[end]) : null;
      if (before == null || after == null) {
        const only = before ?? after ?? here.reduce((best, value) => (Math.abs(value.anchor.mid - run[0].level) < Math.abs(best.anchor.mid - run[0].level) ? value : best)).k;
        for (const line of run) owner.set(line, only);
      } else {
        const gaps = [...run, list[end]].map((line, n) => line.top - (n ? run[n - 1] : list[k - 1]).bottom), widest = Math.max(...gaps);
        const even = widest - Math.min(...gaps) < 0.35 * size, at = even ? (name === "answer" ? 0 : run.length) : gaps.indexOf(widest);
        run.forEach((line, n) => owner.set(line, n >= at || alternativeRow.test(textOf(line)) ? after : before));
      }
      k = end;
    }
    for (const line of list) shares[owner.get(line)].push(line);
  }
  return shares.map((list) => list.sort((a, b) => a.level - b.level));
}

// Marks a part's own codes come to, for telling a part's printed total from
// the question's: codes in brackets are marks of another route.
const worth = (anchors) => anchors.reduce((sum, { allocation }) => sum + allocation.filter((token) => isMark(token) && !token.bracketed && !/^[[(]/.test(token.text)).reduce((n, token) => n + (token.value ?? 0), 0), 0);

// evidence: [{ pageText, tables, paths, images }] per page; grid: what the
// modern reader made of the same pages (its page kinds, levels and issues).
export function readRuledScheme(evidence, grid) {
  const pages = evidence.map((page, index) => {
    const frame = readingFrame(page.pageText), edges = (page.tables?.edges ?? []).map((e) => {
      const b = frame.box([e.x0, e.top, e.x1, e.bottom]);
      b.vertical = b[3] - b[1] > b[2] - b[0];
      return b;
    });
    return { index, page, data: page.pageText, frame, frames: framesOf(edges) };
  });
  const across = (frame, glyph) => (glyph[0] + glyph[2]) / 2 > frame.xs[0] && (glyph[0] + glyph[2]) / 2 < frame.xs.at(-1);
  for (const page of pages) {
    placed(page);
    // The box at the head of the page (Page n, Mark Scheme, Syllabus, Paper) is no table of answers.
    page.frames = page.frames.filter((frame) => !(/Syllabus/.test(fragmentText(frame.items)) && /Mark Scheme/i.test(fragmentText(frame.items))) && frame.bottom - frame.top > 12);
  }
  // Print that runs through a rule is cut there.
  const recut = (page, cut) => { page.data = cutSpans(page.data, cut); placed(page); };
  for (const page of pages) if (page.frames.length) recut(page, (glyphs) => {
    const boxes = glyphs.map((glyph) => page.frame.box(glyph.bbox)), y = middle(boxes[0]), table = page.frames.find((frame) => y > frame.top - 2 && y < frame.bottom + 2 && across(frame, boxes[0]));
    if (!table) return [];
    // A label set in one span with the answer after it ("(ii) x = 3") is a piece of its own.
    const label = inlineStart.exec(glyphs.map((glyph) => glyph.c).join("")), cuts = [];
    if (label) { let length = 0, at = 0; while (at < glyphs.length && length < label[0].length) length += glyphs[at++].c.length; cuts.push(at); }
    return [...cuts, ...table.xs.slice(1, -1).flatMap((x) => {
      const at = boxes.findIndex((box, k) => glyphs[k].c.trim() && (box[0] + box[2]) / 2 > x), before = at > 0 ? boxes.slice(0, at).filter((box, k) => glyphs[k].c.trim()).at(-1) : null;
      return before && boxes[at][0] - before[2] > 0.25 * glyphs[at].size && before[2] < x + 2 && boxes[at][0] > x - 2 ? [at] : [];
    })];
  });
  // The tables' own headings ("Qu | Solution | Part Marks").
  for (const page of pages) for (const frame of page.frames) {
    frame.page = page.index;
    const rows = fragmentRows(frame.items);
    let heading = false;
    for (const row of rows.slice(0, 5)) {
      const cells = new Map();
      for (const item of row) cells.set(item.column, [...(cells.get(item.column) ?? []), item]);
      const words = [...cells.values()].map((cell) => rowText(cell).replace(/\s+/g, " ").trim());
      if (!words.every((word) => headerWord.test(word) || headerWord.test(word.replace(/ /g, "")))) break;
      if (!heading && words.length < 2) break;
      heading = true;
      for (const item of row) item.header = true;
    }
  }
  const layouts = [];
  for (const frame of pages.flatMap((page) => page.frames)) {
    const layout = layouts.find((value) => alike(value.frames[0].xs, frame.xs));
    if (layout) layout.frames.push(frame); else layouts.push({ frames: [frame] });
    frame.layout = layout ?? layouts.at(-1);
  }
  for (const layout of layouts) Object.assign(layout, rolesOf(layout.frames));
  // Marks printed at the right of the answers with no rule before them
  // ("= 3ma²   M1 A1 | 5 | [5]"): their own column begins where they start.
  for (const layout of layouts) {
    const at = layout.roles.indexOf("answer"), marks = layout.roles.indexOf("marks");
    if (at < 0 || (marks >= 0 && layout.stats[marks].code >= 3)) continue;
    const starts = [];
    for (const frame of layout.frames) for (const row of fragmentRows(frame.items.filter((item) => item.column === at && !item.header))) {
      let k = row.length;
      while (k > 0 && kindOf(rowText(row.slice(k - 1))) === "code") k--;
      if (k < row.length) starts.push(row[k].box[0]);
      else { const tail = /\s{2,}(\(?(?:\*?D?[MAB]\d[√a-z*]*\s*)+\)?)\s*$/.exec(row.at(-1).text); if (tail) starts.push(row.at(-1).box[2] - tail[1].length * 0.5 * row.at(-1).size); }
    }
    if (starts.length < 4) continue;
    const sorted = starts.sort((a, b) => a - b), x = sorted.find((start) => sorted.filter((other) => other >= start - 1 && other < start + 50).length >= 0.75 * sorted.length);
    if (x == null) continue;
    for (const frame of layout.frames) { frame.xs = [...frame.xs.slice(0, at + 1), x - 3, ...frame.xs.slice(at + 1)]; frame.soft = at + 1; }
    layout.soft = at + 1;
  }
  const softened = layouts.filter((layout) => layout.soft != null);
  for (const page of pages) if (page.frames.some((frame) => frame.soft != null)) {
    const heads = new Set(page.items.filter((item) => item.header).map((item) => item.line + ":" + item.text));
    recut(page, (glyphs) => {
      const boxes = glyphs.map((glyph) => page.frame.box(glyph.bbox)), y = middle(boxes[0]), table = page.frames.find((frame) => frame.soft != null && y > frame.top - 2 && y < frame.bottom + 2);
      if (!table) return [];
      const at = boxes.findIndex((box, k) => glyphs[k].c.trim() && box[0] > table.xs[table.soft] - 6);
      return at > 0 && kindOf(glyphs.slice(at).map((glyph) => glyph.c).join("")) === "code" ? [at] : [];
    });
    for (const item of page.items) if (heads.has(item.line + ":" + item.text)) item.header = true;
    for (const frame of page.frames) {
      frame.page = page.index;
      if (frame.soft != null) for (const row of fragmentRows(frame.items.filter((item) => item.column === frame.soft && !item.header)))
      {
        // (Only the marks at the row's end stay: the answer's last word may reach past the line.)
        let k = row.length;
        while (k > 0 && ["code", "total"].includes(kindOf(rowText(row.slice(k - 1)))) && (["code", "total"].includes(kindOf(row[k - 1].text)) || /^\s*(?:ft|FT|dep|cao|AG|oe|[√✓*])\s*$/.test(row[k - 1].text))) k--;
        for (const item of row.slice(0, k)) item.column = frame.soft - 1;
      }
    }
  }
  for (const layout of softened) {
    Object.assign(layout, rolesOf(layout.frames));
    if (!layout.stats[layout.soft].rows) continue;
    layout.roles = layout.roles.map((role, k) => (k === layout.soft ? "marks" : role === "marks" || (k > layout.soft && role === "guidance" && layout.stats[k].number + layout.stats[k].total >= 0.6 * layout.stats[k].rows) ? "total" : role));
  }
  // The tables that hold the answers: a column of marks beside a column of print.
  const usable = layouts.filter((layout) => layout.roles.includes("marks") && layout.roles.includes("answer"));
  if (!usable.length) return null;
  const columnsOf = ({ roles }) => {
    const all = (name) => roles.flatMap((role, k) => (role === name ? [k] : [])), marks = roles.indexOf("marks"), answers = all("answer");
    // Two columns of print before the marks ("Commentary | Solution"): the one beside the marks is the answer.
    const answer = answers.filter((k) => k < marks).at(-1) ?? answers[0];
    return { label: all("label"), answer, marks, totals: all("total"), guidance: [...answers.filter((k) => k !== answer), ...all("guidance")].sort((a, b) => a - b) };
  };
  const entries = [];
  let state = { question: null, side: "", path: [] }, current = null, misfits = 0, strays = 0;
  for (const page of pages) {
    const mine = page.frames.filter((frame) => usable.includes(frame.layout)).sort((a, b) => a.top - b.top);
    if (!mine.length) continue;
    const bars = readingEvidence(page.page).paths.map((path) => path.visibleBox ?? path.bbox).filter((box) => box && box[3] - box[1] <= 1.5 && box[2] - box[0] > 2);
    for (const frame of mine) {
      const cols = columnsOf(frame.layout), body = frame.items.filter((item) => !item.header);
      if (!body.length) continue;
      for (const item of body) item.page = page.index;
      const main = median(body.map((item) => item.size)), of = (list) => body.filter((item) => list.includes(item.column)), before = current;
      const taken = new Set(), loose = [], under = [], starts = [], candidates = [], level = (row) => median(row.map((item) => middle(item.box))), flat = (row) => rowText(row).replace(/\s+/g, " ").trim();
      for (const all of fragmentRows(of(cols.label))) {
        // (The question's total under or beside its number: "1 [4]".)
        const row = all.filter((item) => !totalRow.test(item.text.trim()));
        under.push(...all.filter((item) => !row.includes(item)));
        if (!row.length) continue;
        if (labelRow.test(flat(row))) candidates.push({ items: row, text: flat(row), column: true, mid: level(row) });
        else loose.push(...row);
      }
      // Labels at the head of an answer's line: "(ii) …" at a hanging indent, "5 (i) …", a bold number where the table has no column of labels.
      const margin = Math.min(...of([cols.answer]).map((item) => item.left ?? item.box[0]));
      for (const row of fragmentRows(of([cols.answer]))) {
        let n = 0;
        while (n < row.length && inlineLabel.test(flat(row.slice(0, n + 1)))) n++;
        if (!n) continue;
        const items = row.slice(0, n), text = flat(items);
        // A bare number is one at the column's margin, set apart from the answer by white or by its face.
        if (!/[(A-Z]/.test(text)) {
          const spanOf = (item) => page.data.lines[item.line].spans[item.span], own = spanOf(items[0]), after = row[1] && spanOf(row[1]), heavy = (span) => Boolean((span.flags ?? 0) & 16) || /bold|black|heavy/i.test(span.font ?? ""),
            gap = row[1] ? (row[1].left ?? row[1].box[0]) - ((items[0].left ?? items[0].box[0]) + 0.55 * items[0].size * text.length) : Infinity;
          if (cols.label.length || n > 1 || (items[0].left ?? items[0].box[0]) > margin + 4) continue;
          if (gap < 0.6 * items[0].size && !(after && (own.font !== after.font || heavy(own) !== heavy(after))) && !(heavy(own) && gap > 0.25 * items[0].size)) continue;
        }
        candidates.push({ items, text, column: false, mid: level(row) });
      }
      candidates.sort((a, b) => (Math.abs(a.mid - b.mid) < 3 ? (a.column ? 0 : 1) - (b.column ? 0 : 1) || a.items[0].box[0] - b.items[0].box[0] : a.mid - b.mid));
      for (const candidate of candidates) {
        // "11 EITHER" and "OR"; "11 (e)" and "(o)" where a question opens with them.
        const lettered = /^(\d{1,2})?\s*\(\s*([eo])\s*\)\s*((?:\(\s*[a-z]+\s*\)\s*)*)$/i.exec(candidate.text), either = lettered?.[2].toLowerCase() === "e",
          worded = /^(\d{1,2})?\s*\.?\s*(?:(EITHER|OR)\b|(?<=\d)([EO])\b)\s*(.*)$/i.exec(candidate.text), word = worded && (worded[2]?.toUpperCase() ?? (worded[3] === "E" ? "EITHER" : worded[3] === "O" ? "OR" : null)),
          side = word ?? (lettered && candidate.column && (either ? lettered[1] != null && Number(lettered[1]) !== state.question : state.side === "E" && !state.path.some((level) => level.value === "n")) ? (either ? "EITHER" : "OR") : undefined);
        if (word) candidate.text = ((worded[1] ?? "") + " " + worded[4]).trim();
        if (lettered && side) candidate.text = ((lettered[1] ?? "") + " " + lettered[3]).trim();
        const label = labelOf(candidate.text.replace(/\s*\b(?:EITHER|OR)\b\s*/gi, " ").trim());
        const refuse = () => { if (candidate.column) loose.push(...candidate.items); if (!side) misfits += 1; };
        if (side === "OR" && state.side !== "E") { refuse(); continue; }
        if (side) label.side = side[0];
        if (!candidate.column && label.number != null && !label.parts.length && Number(label.number) === state.question) continue;
        let next = follow(state, label);
        // "4" and then "(ii)": the print above was (i).
        if (!next && label.number == null && !label.side && !state.path.length && current && current.name === state.question + state.side && /^(?:ii|b)$/.test(label.parts[0] ?? "")) {
          const opened = { ...state, path: [label.parts[0] === "ii" ? { kind: "roman", value: "i" } : { kind: "letter", value: "a" }] };
          next = follow(opened, label);
          if (next) current.name = nameOf(opened);
        }
        // "2 (i) (ii)": one answer for two parts, entered under the first.
        let joint = null;
        if (!next && label.parts.length > 1) {
          const head = follow(state, { ...label, parts: label.parts.slice(0, -1) }), last = head && follow(head, { number: null, parts: label.parts.slice(-1) });
          if (last) { joint = nameOf(head); next = last; }
        }
        if (!next) {
          // The numbers must run on: a table that starts or carries on elsewhere is not read here.
          if (label.number != null && (candidate.column || label.parts.length || ++strays > 2)) return null;
          refuse();
          continue;
        }
        state = next;
        for (const item of candidate.items) taken.add(item);
        if (current && current.name === nameOf(next)) current.labelItems.push(...candidate.items);
        else { current = { name: joint ?? nameOf(next), joint: joint ? candidate.text : null, page: page.index, labelItems: [...candidate.items], segments: [] }; entries.push(current); }
        starts.push({ y: candidate.mid, entry: current });
      }
      for (const start of starts) start.begin = start.side = start.note = start.y - 0.6 * main;
      // A part's printed total closes its marks and notes, wherever the next label stands beside its answer.
      const rowsOf = (list) => fragmentRows(list).map((row) => ({ row, mid: level(row), bottom: Math.max(...row.map((item) => item.box[3])) }));
      const closing = [...rowsOf(of([cols.marks])).filter(({ row }) => /[[(]\s*\d{1,2}\s*[\])]\s*$/.test(rowText(row))), ...rowsOf(of(cols.totals))].sort((a, b) => a.mid - b.mid);
      starts.forEach((start, k) => {
        const last = k ? closing.findLast((total) => total.mid > starts[k - 1].y - 2 && total.mid < start.begin) : null;
        if (!last) return;
        start.side = Math.min(start.begin, last.bottom + 0.5);
        // (Notes under the total are the next part's from its first mark on.)
        const marked = of([cols.marks]).filter((item) => item.box[1] > start.side && middle(item.box) < start.begin);
        if (marked.length) start.note = Math.min(...marked.map((item) => middle(item.box))) - 0.6 * main;
      });
      const [left, right] = [frame.xs[cols.answer], frame.xs[cols.answer + 1]];
      const rules = [...new Set(frame.level.filter((b) => b[0] < left + 8 && b[2] > right - 8).map((b) => Math.round(middle(b))))].sort((a, b) => a - b);
      const segments = new Map(), segmentOf = (entry) => segments.get(entry) ?? segments.set(entry, { page: page.index, cols, rules, left, right, from: Infinity, to: -Infinity, answer: [], guidance: [], marks: [], totals: [], whole: [] }).get(entry);
      const reach = (entry, from, to) => { if (!entry) return; const segment = segmentOf(entry); segment.from = Math.min(segment.from, from); segment.to = Math.max(segment.to, to); };
      reach(before, frame.top, starts[0]?.begin ?? frame.bottom);
      starts.forEach((start, k) => reach(start.entry, start.begin, starts[k + 1]?.begin ?? frame.bottom));
      const ownerAt = (y, side) => (starts.findLast((start) => (side ? start[side] : start.begin) <= y) ?? { entry: before }).entry;
      const barsIn = (k) => bars.filter((b) => b[0] > frame.xs[k] - 2 && b[2] < frame.xs[k + 1] + 2 && b[2] - b[0] < 0.6 * (frame.xs[k + 1] - frame.xs[k]) && b[1] > frame.top && b[3] < frame.bottom);
      for (const line of linesOf([...of([cols.answer]).filter((item) => !taken.has(item)), ...loose], barsIn(cols.answer))) { const entry = (starts.findLast((start) => start.y > line.top && start.y < line.bottom) ?? { entry: ownerAt(line.level, false) }).entry; if (entry) segmentOf(entry).answer.push(line); }
      // (The question's total at the right end of its last note: "… seen [5]".)
      const ending = new Set(cols.guidance.flatMap((k) => of([k]).filter((item) => totalRow.test(item.text.trim()) && /^\[/.test(item.text.trim()) && item.box[2] > frame.xs[k + 1] - 0.2 * (frame.xs[k + 1] - frame.xs[k]))));
      for (const item of ending) { const entry = ownerAt(middle(item.box), "note"); if (entry) segmentOf(entry).whole.push(item); }
      for (const k of cols.guidance) for (const line of linesOf(of([k]).filter((item) => !ending.has(item)), barsIn(k))) { const entry = ownerAt(line.level, "note"); if (entry) segmentOf(entry).guidance.push(line); }
      for (const item of of([cols.marks])) { const entry = ownerAt(middle(item.box), "side"); if (entry) segmentOf(entry).marks.push(item); }
      for (const item of under) { const entry = ownerAt(middle(item.box) + 0.6 * main, false); if (entry) segmentOf(entry).whole.push(item); }
      for (const item of of(cols.totals)) { const entry = ownerAt(middle(item.box), "side"); if (entry) segmentOf(entry).totals.push(item); }
      for (const [entry, segment] of segments) entry.segments.push(segment);
    }
  }
  // One complete run of questions, most of them with marks, on every page from the first table on.
  const first = pages.findIndex((page) => page.frames.some((frame) => usable.includes(frame.layout)));
  for (const page of pages.slice(first)) {
    if (page.frames.some((frame) => usable.includes(frame.layout))) continue;
    if (fragmentRows(page.items.filter((item) => item.box[1] > 0.12 * page.frame.height && item.box[3] < 0.9 * page.frame.height)).length > 6) return null;
  }
  if (entries.length < 3 || misfits > Math.max(2, 0.1 * entries.length)) return null;

  // Marks set at the height of the question's number, the first part's answer lower beside a tall fraction: the part's marks.
  for (let at = entries.length - 2; at >= 0; at--) {
    const entry = entries[at], next = entries[at + 1], from = entry.segments.at(-1), to = next.segments[0];
    if (!next.name.startsWith(entry.name + "(") || entry.segments.length !== 1 || from.answer.length || !to || to.page !== from.page || to.cols !== from.cols) continue;
    for (const name of ["guidance", "marks", "totals", "whole"]) to[name].unshift(...from[name]);
    to.from = Math.min(to.from, from.from);
    next.labelItems.unshift(...entry.labelItems);
    next.page = entry.page;
    entries.splice(at, 1);
  }

  const cellRuns = schemeCellRuns(evidence.map((page, index) => ({ ...page, pageText: pages[index].data })));
  const regions = (items) => [...new Set(items.map((item) => item.page))].sort((a, b) => a - b).flatMap((index) => regionsOf(items.filter((item) => item.page === index), index));
  const built = entries.map((entry) => {
    const points = [], part = [], whole = [];
    for (const segment of entry.segments) {
      const { anchors, totals, wholes } = anchorsOf(segment.marks), rows = [];
      part.push(...totals);
      whole.push(...wholes);
      segment.cols.totals.forEach((column, rank) => {
        for (const row of fragmentRows(segment.totals.filter((item) => item.column === column))) {
          const value = /\d{1,2}/.exec(rowText(row))?.[0];
          (rank ? whole : part).push({ value: value == null ? null : Number(value), text: rowText(row), items: row });
        }
      });
      for (const item of segment.whole) whole.push({ value: Number(/\d+/.exec(item.text)[0]), text: item.text.trim(), items: [item] });
      segment.guidance.sort((a, b) => a.level - b.level);
      const tops = [...segment.answer, ...segment.guidance].flatMap((line) => [line.top, line.bottom]), bounds = segment.rules.filter((y) => y > Math.min(...tops) + 2 && y < Math.max(...tops) - 2);
      // A bare figure under the marks with no print beside it, greater than all above it: a total.
      const beside = (anchor, lines) => lines.filter((line) => anchor.mid > line.top - 2 && anchor.mid < line.bottom + 2), worded = (line) => /^(?:paper )?total(?: marks?)?:?$/i.test(textOf(line));
      while (anchors.length > 1 && /^\d{1,3}$/.test(anchors.at(-1).text) && Number(anchors.at(-1).text) > worth(anchors.slice(0, -1)) && [...beside(anchors.at(-1), segment.answer), ...beside(anchors.at(-1), segment.guidance)].every(worded)) {
        const last = anchors.pop();
        part.push({ value: Number(last.text), text: last.text, items: last.items });
        segment.answer = segment.answer.filter((line) => !(worded(line) && beside(last, [line]).length));
      }
      if (!anchors.length) {
        if (segment.answer.length || segment.guidance.length) rows.push({ text: "", allocation: [], marks: [], answer: segment.answer, guidance: segment.guidance });
      } else {
        const answer = sharesOf(segment.answer, anchors, "answer", bounds), guidance = sharesOf(segment.guidance, anchors, "guidance", bounds);
        anchors.forEach((anchor, k) => rows.push({ text: anchor.text.replace(/\s+/g, " "), allocation: anchor.allocation, marks: anchor.items, answer: answer[k], guidance: guidance[k], anchor }));
      }
      // Each point's share of the answer column, down to the next point: a figure may stand there.
      const top = (row) => Math.min(row.anchor?.top ?? Infinity, ...row.answer.map((line) => line.top));
      rows.forEach((row, k) => {
        const cell = { page: segment.page, box: [segment.left, k ? top(row) - 1 : segment.from, segment.right, k + 1 < rows.length ? top(rows[k + 1]) - 1 : segment.to] };
        points.push({ ...row, page: segment.page, cell: cell.box[3] > cell.box[1] ? cell : null, answer: row.answer.flatMap((line) => line.items), guidance: row.guidance.flatMap((line) => line.items) });
      });
    }
    const tokens = points.flatMap((point) => point.allocation.filter(isMark)), sum = worth(points), coded = tokens.some(isCode), printed = part.filter((total) => total.value != null), diagnostics = [];
    let maximum = null, origin = null, total = null, question = whole.find((value) => value.value != null) ?? null;
    // The parts' totals and then the question's, one under the other: the last is the question's.
    if (printed.length > 1 && printed.at(-1).value >= printed.slice(0, -1).reduce((n, value) => n + value.value, 0)) question ??= printed.pop();
    if (printed.length === 1 && (!sum || printed[0].value <= sum)) { maximum = total = printed[0].value; origin = "printed_total"; }
    // A total over several parts, or over the whole question, stands beside its last mark.
    else if (printed.length === 1) { diagnostics.push({ kind: "group_total", value: printed[0].value, text: printed[0].text }); question ??= printed[0]; }
    else if (printed.length > 1) { maximum = printed.reduce((n, value) => n + value.value, 0); origin = "sum_of_printed_totals"; }
    if (maximum == null && tokens.length === 1 && tokens[0].value != null) { maximum = tokens[0].value; origin = "single_allocation"; }
    else if (maximum == null && !coded && tokens.length > 1 && tokens.every((token) => token.value != null)) { maximum = sum; origin = "sum_of_scalar_points"; diagnostics.push({ kind: "scalar_points_sum", value: sum }); }
    if (entries.filter((other) => other.name === entry.name).length > 1) diagnostics.push({ kind: "repeated_label" });
    if (points.some((point) => point.allocation.some((token) => token.kind === "text"))) diagnostics.push({ kind: "unparsed_allocation" });
    if (!tokens.length) diagnostics.push({ kind: "no_allocation" });
    if (entry.joint) diagnostics.push({ kind: "joint_label", text: entry.joint });
    const totals = [...part, ...whole].flatMap((value) => value.items), all = [...entry.labelItems, ...totals, ...points.flatMap((point) => [...point.marks, ...point.answer, ...point.guidance])];
    return {
      items: all, tokens: tokens.length,
      printed_label: entry.name, page_index: entry.page, pages: [...new Set([entry.page, ...all.map((item) => item.page)])].sort((a, b) => a - b), model: "point",
      maximum_marks: maximum, maximum_origin: origin, printed_total: total,
      answer_text: points.map((point) => fragmentText(point.answer)).filter(Boolean).join("\n"),
      guidance_text: points.map((point) => fragmentText(point.guidance)).filter(Boolean).join("\n") || null,
      points: points.map((point) => {
        const figure = point.cell ? cellRuns.figure(point.cell) : false;
        return { allocation_text: point.text, allocation: point.allocation, answer: fragmentText(point.answer), guidance: fragmentText(point.guidance) || null, alternative: 0,
          answer_runs: cellRuns(point.answer, figure ? point.cell : null), guidance_runs: cellRuns(point.guidance), ...(figure ? { answer_figure: true } : {}),
          regions: { marks: regions(point.marks), answer: regions(point.answer), guidance: regions(point.guidance) } };
      }),
      alternatives: [],
      label_regions: regions(entry.labelItems),
      total_regions: total != null ? regions(printed[0].items) : [],
      regions: regions(all),
      diagnostics,
      ...(question ? { question_total_text: question.text } : {}),
    };
  });
  // A number printed over its first part ("4" and "(a)" under it) is no entry of its own.
  const kept = built.filter((entry, at) => entry.points.length || !built[at + 1]?.printed_label.startsWith(entry.printed_label));
  built.forEach((entry, at) => {
    if (kept.includes(entry)) return;
    const next = built.slice(at + 1).find((other) => kept.includes(other));
    next.items.push(...entry.items);
    next.label_regions = [...entry.label_regions, ...next.label_regions];
  });
  if (kept.length < 3 || kept.filter((entry) => entry.tokens).length < 0.6 * kept.length) return null;
  const owned = new Set(kept.flatMap((entry) => entry.items.map((item) => JSON.stringify([item.page, item.line, item.span]))));
  const unassigned = pages.map(({ data }, index) => ({
    page_index: index,
    line_ids: Object.entries(data.lines).filter(([id, line]) => line.spans.some((span, at) => (span.decoded_text ?? span.text ?? "").trim() && !owned.has(JSON.stringify([index, id, at])))).map(([id]) => id),
  }));
  const kinds = grid.pages.map((page) => (kept.some((entry) => entry.pages.includes(page.page_index)) ? { ...page, kind: "marking_table" } : page));
  return { entries: kept.map(({ items, tokens, ...entry }) => entry), levels: grid.levels, pages: kinds, unassigned, issues: grid.issues };
}
