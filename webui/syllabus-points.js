// The points of a syllabus and the address each keeps. A point is anything a
// question can be tagged with, or a link between syllabuses can name: one row of
// syllabus_node. Everything else a reading holds is other content
// (syllabus_other). Both take addresses, so that every level of every list can
// be named (A1.1.1.b). An address is never shown as if it were printed.
// Pure: no DOM, no database. syllabus-projection.js saves what is decided here.

// What a tag on each kind of point is about. A kind not listed is other content.
const FACETS = new Map(Object.entries({
  content: ["discipline", "topic", "example_topic", "outcome", "formula", "required_diagram", "required_calculation"],
  objective: ["assessment_objective"],
  command_term: ["command_word"],
  skill: ["skill", "practical_skill", "mathematical_requirement"],
  nature_of_science: ["nature_of_science_aspect"],
  knowledge: ["knowledge_area", "knowledge_theme", "knowledge_heading", "knowledge_question"],
  concept: ["key_concept", "conceptual_understanding"],
  text: ["set_text"],
  language: ["language_item"],
}).flatMap(([facet, kinds]) => kinds.map((kind) => [kind, facet])));
// Headings have a page of their own; other points are read under them.
export const HEADINGS = ["discipline", "topic", "example_topic", "knowledge_heading"];

// "item" is made by Peep only: one part of a statement, about whatever the point
// above it is about. So is a heading under a point that is not content ("Scope"
// under an area of knowledge).
export const facetOf = (kind, above = null) => above && (kind === "item" || kind === "topic") ? above : FACETS.get(kind) ?? null;
// The facet of each of an edition's points, { id, parent, kind }, by id.
export function facetsOf(points) {
  const byId = new Map(points.map((point) => [point.id, point])), facets = new Map();
  const find = (point) => {
    if (!facets.has(point.id)) {
      const above = byId.get(point.parent);
      facets.set(point.id, facetOf(point.kind, above && find(above)));
    }
    return facets.get(point.id);
  };
  points.forEach(find);
  return facets;
}

const words = (text) => String(text ?? "").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const phrase = (text) => words(text).join(" ");
// How much two wordings share, from 0 to 1: words in common, whatever their endings.
export function alike(a, b) {
  const [x, y] = [a, b].map((text) => new Set(words(text).map((word) => word.slice(0, 5))));
  let both = 0;
  for (const word of x) if (y.has(word)) both++;
  return x.size + y.size ? both / (x.size + y.size - both) : 1;
}

const isList = (block) => block.kind === "list" && Array.isArray(block.data?.items);
// Prose as written; LaTeX kept as data, delimited so it is not mistaken for
// prose. A list that has only its entries is written out one to a line.
export function blockText(blocks) {
  const lines = [];
  for (const block of blocks ?? []) {
    if (block.text) lines.push(block.text);
    else if (isList(block)) block.data.items.forEach((item, i) => lines.push(`${"  ".repeat(block.data.levels?.[i] ?? 0)}${block.data.labels?.[i] ?? "•"} ${item}`));
    if (block.latex) lines.push(`\\(${block.latex}\\)`);
  }
  return lines.join("\n").trim() || null;
}
const firstLine = (text) => text?.split("\n")[0].slice(0, 200);

function groupBy(items, keyOf) {
  const groups = new Map();
  for (const item of items) {
    const key = keyOf(item);
    groups.get(key)?.push(item) ?? groups.set(key, [item]);
  }
  return groups;
}

// Everything a reading holds, in reading order: each node, and each entry of its
// lists. above: what the row hangs from. A point hangs from the nearest point
// above it, anything else from what it is printed under. A point's text leaves
// out its lists, whose words are in their entries; whole has them too.
export function readingEntries(nodes) {
  const below = groupBy([...nodes].sort((a, b) => a.position - b.position), (node) => node.parent_id ?? null);
  const entries = [];
  const add = (entry, whole = entry.text) => {
    const title = entry.title || firstLine(entry.text) || entry.label || firstLine(whole) || (entry.point ? "" : entry.kind);
    entries.push(Object.assign(entry, { title, whole, position: entries.length }));
    return entry;
  };
  const visit = (parentId, above, point, inherited) => {
    for (const node of below.get(parentId) ?? []) {
      // What the reading says this part's addresses begin with (two guides of one edition: SL.1.1, HL.1.1).
      const prefix = dashed(node.attributes?.["peep.address.v1"]?.prefix) || inherited;
      const blocks = node.blocks ?? [], sets = [...(node.content_sets ?? [])].sort(), label = node.printed_label || null;
      let kind = node.kind === "other" ? String(node.attributes?.["peep.other.v1"]?.category ?? "other").trim().replace(/\s+/g, " ") : node.kind, entry;
      if (FACETS.has(node.kind)) {
        // A statement under anything but a heading is one of its parts, like an entry of its list.
        if (kind === "outcome" && point && !HEADINGS.includes(point.kind)) kind = "item";
        entry = add({ id: node.id, node, point: true, kind, facet: facetOf(kind, point?.facet), label, prefix, title: node.title, above: point,
          text: blockText(blocks.filter((block) => !isList(block))), sets: kind === "item" && !sets.length ? point.sets : sets }, blockText(blocks));
      } else entry = add({ id: node.id, node, point: false, kind, facet: null, label, prefix, title: node.title, above, text: blockText(blocks), sets });
      blocks.forEach((block, place) => {
        if (!isList(block)) return;
        const { items, levels = [], labels = [] } = block.data, least = Math.min(...items.map((_, i) => levels[i] ?? 0));
        const open = [];
        items.forEach((text, i) => {
          open.length = Math.min(open.length, (levels[i] ?? 0) - least);
          open.push(add({ id: `${node.id}|${place}.${i}`, node: null, point: entry.point, kind: "item", facet: entry.facet, label: labels[i] || null, prefix, title: null,
            above: open.at(-1) ?? entry, text: String(text).trim(), sets: entry.sets }));
        });
      });
      visit(node.id, entry, entry.point ? entry : point, prefix);
    }
  };
  visit(null, null, null, "");
  return entries;
}

// ---- Addresses ----
// What an address begins with where no point stands above. The first are known
// by their names, so the same command term has the same address everywhere.
const NAMED = { command_word: "CT", key_concept: "KC", nature_of_science_aspect: "NOS", knowledge_area: "AOK", knowledge_theme: "TH", skill: "SK",
  practical_skill: "SK", mathematical_requirement: "SK", set_text: "TX", formula: "F", language_item: "LG" };
const UNNAMED = { assessment_objective: "AO", knowledge_question: "KQ", conceptual_understanding: "CU" };

const plain = (text) => String(text ?? "").normalize("NFKD").replace(/\p{M}/gu, "");
export const dashed = (text) => plain(text).replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
// "(a)." → "a"; "Structure 1.1" → "S1.1"; "Depth study B" → "DSB"; "AO 1" → "AO1"; "A.1.1" stays.
export function compact(label) {
  const parts = plain(label).replace(/[^A-Za-z0-9.]+/g, " ").replace(/^[ .]+|[ .]+$/g, "").split(" "), last = parts.pop();
  return parts.length && parts.every((part) => /^[A-Z]/i.test(part)) && /^([A-Z]|[\d.]+)$/i.test(last)
    ? parts.map((part) => part === part.toUpperCase() ? part : part[0].toUpperCase()).join("") + last : [...parts, last].join("-");
}
// A label that is a code by itself ("B2.1", "1.3", "AO1"), not a place in a list ("3", "a", "Option A").
const isCode = (token) => /^([A-Z]+\.?\d[\w.]*|\d+(\.\w+)+)$/i.test(token);
const codeOf = ({ kind, label, prefix }) => { const token = label && !NAMED[kind] ? compact(label) : ""; return !isCode(token) ? undefined : prefix ? `${prefix}.${token}` : token; };

const letters = (n) => (n > 26 ? letters(Math.floor((n - 1) / 26)) : "") + String.fromCharCode(97 + (n - 1) % 26);
const roman = (n) => [["c", 100], ["xc", 90], ["l", 50], ["xl", 40], ["x", 10], ["ix", 9], ["v", 5], ["iv", 4], ["i", 1]]
  .reduce((text, [sign, value]) => { while (n >= value) { text += sign; n -= value; } return text; }, "");
// The next letter, and one level down roman numerals, by turns: A.1.1.1.d.ii.a.
const step = (above, n) => above && above.split(".").reduce((turns, part) => /^([a-z]{1,2}|[ivxlc]+)$/.test(part) ? turns + 1 : 0, 0) % 2 ? roman(n) : letters(n);
const join = (above, part) => above ? `${above}.${part}` : part;
const again = (address) => (n) => n > 1 ? `${address}-${n}` : address;

// The address of a point met for the first time. free(series): the first of a
// series that nothing has; its second argument is the point's own code.
function proposePoint(entry, free, codes) {
  const { kind, label, node } = entry, above = entry.above?.address;
  // Things known by their names keep one address whatever part of the reading names them.
  const prefix = NAMED[kind] ?? ([entry.prefix, UNNAMED[kind]].filter(Boolean).join(".") || undefined);
  const base = above ?? prefix, token = label && compact(label), code = codeOf(entry);
  if (NAMED[kind]) {
    const name = token && /\d|^.$/.test(token) ? token : dashed(node?.title || label).toLowerCase().split("-").slice(0, 6).join("-");
    if (name) return free(again(join(base, name)));
  } else if (token) return code !== undefined && codes.has(code) ? free(again(code), code) : free(again(join(base, token)));
  // A heading without a label takes the initials of its title: "Focus points" is
  // OA.1.FP. A single word whose letter is taken gives more of its own: Poetry P, Prose PR.
  const title = (HEADINGS.includes(kind) && plain(node?.title).match(/[A-Za-z0-9]+/g)) || [];
  const initials = (n) => title.length === 1 && n <= Math.min(title[0].length, 4) ? title[0].slice(0, n).toUpperCase()
    : title.slice(0, 4).map((word) => word[0].toUpperCase()).join("") + (n > 1 ? n : "");
  return free((n) => join(base, title.length ? initials(n) : step(base, n)));
}
// Other content: what it is printed under, its category and a number
// (A1.1.2:guidance.1); below another such row, and for an entry of a list, a
// label or letter (rule.4.b, paper-1.a).
function proposeOther({ kind, label, node, above }, free) {
  if (!above || (node && (above.point || above.ref))) {
    const base = (above ? above.address + ":" : "") + kind.replace(/[^A-Za-z0-9-]+/g, "_");
    return free((n) => `${base}.${n}`);
  }
  const token = label && compact(label);
  return free(token ? again(`${above.address}.${token}`) : (n) => `${above.address}.${step(above.address, n)}`);
}

// What an entry or a saved row says, title first where the title is not the text's own beginning.
const wording = (title, text) => !text ? title ?? "" : phrase(text).startsWith(phrase(title)) ? text : `${title} ${text}`;
const figures = (text) => words(text).filter((word) => /\d/.test(word)).join(" ");

// Two sentences that begin alike and end on different things ("No other changes
// have been made to the assessment model." and "… to the specimen papers.").
export function endsApart(a, b) {
  const [x, y] = [words(a), words(b)];
  while (x.length && x[0] === y[0]) { x.shift(); y.shift(); }
  return x.length > 0 && y.length > 0 && !x.some((word) => y.includes(word));
}

// Pairs entries with saved rows: by label with alike wording, then by the same
// wording, then by close wording. Never by place in a list.
function pair(entries, rows) {
  const left = new Set(rows.filter((row) => !row.met));
  const near = (entry, row) => Math.max(...entry.says.map((text) => alike(text, row.says[0])));
  const sameLabel = (entry, row) => compact(entry.label) === compact(row.label);
  // Two changes that differ in a number, a version or what they end on are two changes.
  const apart = (entry, row) => entry.family !== row.family || (entry.family === "change" &&
    (figures(entry.says[0]) !== figures(row.says[0]) || entry.says.every((text) => endsApart(text, row.says[0])) || (entry.version && row.version && entry.version !== row.version)));
  const take = (score) => {
    for (const entry of entries) {
      let best = null, most = 0;
      if (!entry.saved) for (const row of left) {
        const value = apart(entry, row) ? 0 : score(entry, row);
        if (value > most) [best, most] = [row, value];
        if (most === 1) break;
      }
      if (!best) continue;
      entry.saved = best; best.met = true; left.delete(best);
    }
  };
  const over = (value, least) => value > least ? value : 0;
  take((entry, row) => entry.label && row.label && sameLabel(entry, row) ? over(near(entry, row), 0.4) : 0);
  take((entry, row) => entry.says.some((text) => text && phrase(text) === phrase(row.says[0])) ? 1 : 0);
  take((entry, row) => !entry.label || !row.label || sameLabel(entry, row) ? over(near(entry, row), 0.6) : 0);
}

// Gives entries their addresses, parents first. saved: the edition's rows, each
// { id, key, kind, label, title, text, version, below }, below naming what the
// row hangs from ("node 12", "other 5", "component 1", "route Core" or ""). An
// entry met before (entry.saved) keeps its row and its address. An address once
// given is never given to anything else. isPath: a key saved before there were
// addresses; its row is met the same way and given one.
function address(entries, saved, { propose, isPath, codeOf }) {
  for (const entry of entries) {
    entry.family = entry.facet ?? entry.kind;
    entry.says = [wording(entry.title, entry.text), wording(entry.title, entry.whole)];
    entry.version = entry.node?.attributes?.["peep.change.v1"]?.version ?? null;
  }
  for (const row of saved) row.says = [wording(row.title, row.text)];
  // A code used once names its point, and its wording a change, wherever a later reading puts them.
  const coded = groupBy(entries, codeOf), known = groupBy(saved, codeOf), codes = new Set();
  for (const [code, [entry, ...more]] of coded) {
    if (code === undefined || more.length) continue;
    codes.add(code);
    const [row, ...others] = known.get(code) ?? [];
    if (row && !others.length && row.family === entry.family) { entry.saved = row; row.met = true; }
  }
  const isChange = ({ kind }) => kind === "change";
  pair(entries.filter(isChange), saved.filter(isChange));
  const used = new Set(saved.map((row) => row.key)), rows = groupBy(saved, (row) => row.below);
  const free = (series, own) => { for (let n = 1; ; n++) { const address = series(n); if (!used.has(address) && (address === own || !codes.has(address))) return address; } };
  for (const [above, siblings] of groupBy(entries, (entry) => entry.above)) {
    pair(siblings, rows.get(above ? above.ref ?? (above.saved && `${above.point ? "node" : "other"} ${above.saved.id}`) : "") ?? []);
    for (const entry of siblings) {
      entry.address = entry.saved && !isPath(entry.saved) ? entry.saved.key : propose(entry, free, codes);
      // An address stays once something is tagged with or linked to its point. Until
      // then a label corrected into a code of its own gives that code (a misprinted
      // "A.2.3.4" read again as A2.3.4), and what stands below follows.
      if (entry.address === entry.saved?.key && !entry.saved.held) {
        const code = codeOf(entry), up = entry.above?.moved, old = entry.address;
        if (code !== undefined && codes.has(code) && code !== old && codeOf(entry.saved) !== code) entry.address = free(again(code), code);
        else if (up && old.startsWith(up.from) && ".:".includes(old[up.from.length] ?? "x") && !used.has(up.to + old.slice(up.from.length)))
          entry.address = up.to + old.slice(up.from.length);
        if (entry.address !== old) entry.moved = { from: old, to: entry.address };
      }
      used.add(entry.address);
    }
  }
}
// A point's key saved before there were addresses is a path.
export const isAddress = (key) => !/[/: ]/.test(key);
// saved points give parent, the id of the row above, instead of below.
export function addressPoints(entries, saved = []) {
  const facets = facetsOf(saved);
  for (const row of saved) Object.assign(row, { family: facets.get(row.id), below: row.parent == null ? "" : "node " + row.parent });
  address(entries, saved, { propose: proposePoint, isPath: ({ key }) => !isAddress(key), codeOf });
}
export function addressOthers(entries, saved = []) {
  for (const row of saved) row.family = row.kind;
  address(entries, saved, { propose: proposeOther, isPath: ({ key, kind }) => key.startsWith(kind + ":"), codeOf: () => undefined });
}

// The one point, of { key, label, title }, that a printed code or name means: by
// address or label where one is printed, then by title. "Paper 2" is no code P2.
export function pointNamed(points, name) {
  if (/^(paper|component) \d/i.test(name)) return null;
  const code = compact(name), title = phrase(name);
  for (const fits of [({ key, label }) => label && key === code, ({ label }) => label && compact(label) === code,
    // A name means a thing known by its name before a numbered statement that begins with it ("Describe").
    (point) => !point.label && point.kind !== "item" && phrase(point.title) === title, (point) => phrase(point.title) === title]) {
    const found = points.filter(fits);
    if (found.length === 1) return found[0];
  }
  return null;
}
