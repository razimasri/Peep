// Where the formulas of a page are printed, for the maths second opinion
// (second-opinion.js): each region is one whole printed formula, whatever
// Whiskers made of it.
//
// The page's characters say what is printed and its ink says where: every
// joined patch of ink is a character's or a drawn line's (a fraction bar, a
// radical, a tall bracket). Words are ordinary prose or may be maths; a formula
// is the maths that hangs together: along a row until prose, a wide gap, an
// answer line or another part's text; above and below a fraction bar; under a
// radical; between tall brackets; in the limits of a sum.
import { FUNCS } from "./latex-compare.js";

export const SCALE = 4; // picture pixels a point
const INK = 170; // darker than this is ink

const union = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
const hull = (boxes) => boxes.reduce(union);
const middle = (box) => [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
const inside = ([x, y], box, slack = 0) => x >= box[0] - slack && x <= box[2] + slack && y >= box[1] - slack && y <= box[3] + slack;
const between = (value, low, high) => value >= low && value <= high;

/** The joined patches of ink of a picture: { labels (a patch number for each pixel, 0 for paper), patches: [, { id, box }] }. */
function inkPatches({ width, height, data, box: [left, top] }) {
  const labels = new Int32Array(width * height), parent = [0];
  const find = (id) => {
    while (parent[id] !== id) id = parent[id] = parent[parent[id]];
    return id;
  };
  const join = (a, b) => {
    a = find(a), b = find(b);
    return a < b ? parent[b] = a : parent[a] = b;
  };
  for (let y = 0, at = 0; y < height; y++)
    for (let x = 0; x < width; x++, at++) {
      if (data[at] >= INK) continue;
      // The pixels before this one: joined to each other already but for the one above to the right.
      let id = x ? labels[at - 1] : 0;
      if (y) {
        id ||= labels[at - width] || (x ? labels[at - width - 1] : 0);
        const next = x < width - 1 && !labels[at - width] ? labels[at - width + 1] : 0;
        if (next) id = id ? join(id, next) : next;
      }
      if (!id) parent.push(id = parent.length);
      labels[at] = id;
    }
  const patches = [];
  for (let y = 0, at = 0; y < height; y++)
    for (let x = 0; x < width; x++, at++) {
      if (!labels[at]) continue;
      const id = labels[at] = find(labels[at]), patch = patches[id] ??= { id, x0: x, y0: y, x1: x, y1: y };
      if (x < patch.x0) patch.x0 = x;
      if (x > patch.x1) patch.x1 = x;
      patch.y1 = y;
    }
  for (const patch of patches.filter(Boolean))
    patch.box = [left + patch.x0 / SCALE, top + patch.y0 / SCALE, left + (patch.x1 + 1) / SCALE, top + (patch.y1 + 1) / SCALE];
  return { labels, patches };
}

// One comparable character: scripts as their digits, every dash a hyphen.
const SCRIPTS = "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿ₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎", PLAIN = "0123456789+-=()n0123456789+-=()";
export const plain = (character) => PLAIN[SCRIPTS.indexOf(character)] ?? ({ "−": "-", "–": "-", "‐": "-", "\u2011": "-" })[character] ?? character;

// The printed characters of a page: [{ c, box, ink, size, base, font }]. The
// box is the character's width on its own line: from its baseline up 0.8 of
// its size and down a quarter. Font boxes can be several lines tall (bracket
// and extension fonts). Spaces are kept: they part words set close.
function pageCharacters(evidence) {
  return evidence.textRuns.flatMap((run) => run.glyphs.flatMap((glyph) => {
    const c = glyph.unread ?? Array.from(glyph.reading ?? glyph.text ?? "")[0], base = glyph.origin?.[1];
    return c && glyph.bbox ? [{ c: plain(c), size: run.size, base, font: run.font, patches: [],
      box: [glyph.bbox[0], base - 0.8 * run.size, glyph.bbox[2], base + 0.25 * run.size] }] : [];
  }));
}

const OPERATOR = /^[=+\-×÷<>≤≥⩽⩾≠≈≡±∓→⇌⟶∝∈·⋅:/]$/u;
const UNREAD = /^[\ufdd0-\ufdef]$/; // a symbol with its shape and no name (unread-symbols.js): often an ellipsis or an operator
const BIG = /[∑Σ∏∫∮⋃⋂]|^lim$/u;
// Words of three letters or more that stand in formulas: units and names of functions and operations.
const UNITS = "mol min rad kPa MPa GPa hPa kHz MHz GHz keV MeV GeV kWh ppm atm mmol kmol".split(" ");
const TERMS = new Set([...FUNCS, ...UNITS, "mod", "var", "Var", "HCF", "LCM", "cis"]);
const FUNCTION = new RegExp(`^(?:${[...FUNCS].join("|")})\\p{L}{1,2}$`, "u"); // sinx in one word with other maths
const SHORT = /^(?:[Aa][nst]|[Bb][ey]|[Ii][fnst]|[Oo][fnr]|[SsTtNnDdGg]o|[WwHhMm]e|[Mm]y|[Uu][ps])$/;
/** Whether text holds an ordinary word: three letters or more that are no term, no elements and no capitals set together. */
export const wordy = (text) => (text.match(/\p{L}{3,}/gu) ?? []).some((run) =>
  !TERMS.has(run) && !(/[\d(+=]/.test(text) && FUNCTION.test(run)) && !/^(?:[A-Z][a-z]?){2,}$/.test(run) && !/^\p{Lu}{3,4}$/u.test(run) && !/^\p{Script=Greek}+$/u.test(run) && !/^[fgh]{3,4}$/.test(run));

// Characters set together on one baseline, as words.
function pageWords(characters) {
  const lines = [];
  for (const character of [...characters].sort((a, b) => a.base - b.base || a.box[0] - b.box[0])) {
    const line = lines.findLast((line) => Math.abs(line.base - character.base) <= 0.6 && Math.abs(line.size - character.size) <= 0.15 * character.size);
    if (line) line.list.push(character);
    else lines.push({ base: character.base, size: character.size, list: [character] });
  }
  return lines.flatMap(({ list }) => {
    const words = [];
    let parted = false;
    for (const character of list.sort((a, b) => a.box[0] - b.box[0])) {
      if (!character.c.trim()) {
        parted = true;
        continue;
      }
      const word = words.at(-1), last = word?.characters.at(-1), gap = last && character.box[0] - last.box[2];
      const dots = (c) => /[.…_]/.test(c);
      // A row of dots is a word of its own, whatever stands against it.
      if (last && dots(last.c) && dots(character.c) ? gap <= character.size : last && !parted && last.font === character.font && gap <= 0.12 * character.size && !(word.characters.length > 3 && word.characters.every((other) => dots(other.c)) !== dots(character.c) && word.characters.slice(-4).every((other) => dots(other.c))))
        word.characters.push(character);
      else words.push({ characters: [character] });
      parted = false;
    }
    return words;
  }).map(({ characters }) => {
    const text = characters.map(({ c }) => c).join(""), size = Math.max(...characters.map((character) => character.size));
    const nominal = hull(characters.map(({ box }) => box)), inks = characters.map(({ ink }) => ink).filter(Boolean);
    const box = inks.length ? hull(inks) : nominal;
    return { characters, text, size, base: characters[0].base, font: characters[0].font, box, row: [Math.min(nominal[1], box[1]), Math.max(nominal[3], box[3])] };
  });
}

// What each word is: "maths" (it may belong to a formula), "prose", or
// "stop" (an answer line, a mark, a part's letter), which ends one as prose does.
function classify(words) {
  const beside = (word, side) => {
    let best = null;
    for (const other of words) {
      if (other === word || Math.min(other.row[1], word.row[1]) - Math.max(other.row[0], word.row[0]) < 0.3 * Math.min(word.size, other.size)) continue;
      const gap = side < 0 ? word.box[0] - other.box[2] : other.box[0] - word.box[2];
      if (gap > -0.2 * word.size && gap < 1.2 * word.size && (!best || gap < best.gap)) best = { word: other, gap };
    }
    return best;
  };
  for (const word of words) {
    const bare = word.text.replace(/^[("'‘“]+|[)"'’”.,;:?!]+$/gu, "");
    word.kind = /[.…_]{4}|…{2}/.test(word.text) || /^\[\d+\]$/.test(word.text) || /^[•●▪]$/u.test(word.text) ? "stop"
      : wordy(word.text) || SHORT.test(bare) ? "prose" : "maths";
  }
  // The fonts whose capitals A and B stand at the start of lines.
  const labels = new Set(words.filter(({ text }) => text === "A").flatMap((a) => words.filter((b) => b.text === "B" && b.font === a.font && Math.abs(b.box[0] - a.box[0]) < 2).map(({ font }) => font)));
  // A narrow character without a name in its font is a bracket; does one have another before it to close?
  const nameless = ({ text, box, size }) => text === "\ufffd" && box[2] - box[0] < 0.35 * size;
  const closing = (word) => {
    let count = 0;
    for (let at = word, steps = 0; steps < 12 && (at = beside(at, -1)?.word) && at.kind === "maths"; steps++) if (nameless(at)) count++;
    return count % 2 === 1;
  };
  // A function's words, P(both are red), are its own. A bracket may have no name in its font.
  for (const open of words)
    if (open.kind === "maths" && (/\p{L}\($/u.test(open.text) || ((open.text === "(" || nameless(open)) && /^\p{L}$/u.test(beside(open, -1)?.word.text ?? "") && beside(open, -1).gap < 0.15 * open.size && (open.text === "(" || !closing(open))))) {
      const held = [];
      for (let at = open; held.length < 7 && (at = beside(at, 1)?.word) && at.kind !== "stop";) {
        held.push(at);
        if (at.text.includes(")") || nameless(at)) break;
      }
      if (held.length && (held.at(-1).text.includes(")") || nameless(held.at(-1)))) for (const word of held) word.kind = "maths";
    }
  for (const word of words) {
    if (word.kind === "stop") continue;
    const before = beside(word, -1), after = beside(word, 1);
    if (word.kind === "prose") {
      // A name set small against a letter (v_max) is its script.
      if (before && before.gap < 0.2 * word.size && word.size < 0.85 * before.word.size && before.word.kind === "maths" && Math.abs(before.word.base - word.base) > 0.5) word.kind = "maths";
    } else if (/^\(?([a-h]|[ivx]+)\)$/.test(word.text) && !before && (!after || after.gap > 0.4 * word.size)) word.kind = "stop";
    // The article: a letter of the sentence's own font before one of its words.
    else if (/^[aAI]$/.test(word.text) && after?.word.kind === "prose" && after.word.font === word.font && !(before?.word.kind === "maths" && !/[.,;:]$/.test(before.word.text))) word.kind = "prose";
    else if (/^[aA]$/.test(word.text) && before?.word.kind === "prose" && before.word.font === word.font && after && after.gap > 0.15 * word.size && !OPERATOR.test(after.word.text)) word.kind = "prose";
    // The x of x-axis.
    else if (/^\(?[a-zA-Z]$/.test(word.text) && after?.word.text[0] === "-" && after.gap < 0.15 * word.size) {
      const hyphen = after.word, name = hyphen.text === "-" ? beside(hyphen, 1) : after;
      if (name?.word.kind === "prose" && name.gap < 0.15 * word.size) {
        word.kind = hyphen.kind = "prose";
        if (before?.word.text === "(") before.word.kind = "prose";
      }
    }
    // An option's letter, in a font of its own before the option.
    else if (/^[A-H]$/.test(word.text) && !before && !after) word.kind = labels.has(word.font) ? "stop" : word.kind;
    // A dash between words.
    else if (word.text === "-" && after?.word.kind === "prose" && (!before || before.word.kind === "prose")) word.kind = "prose";
  }
}

// The drawn ink no character accounts for, by its shape.
function drawnItems(ink, patches, em) {
  const { labels } = ink, items = [];
  for (const patch of patches) {
    const [x0, y0, x1, y1] = patch.box, w = x1 - x0, h = y1 - y0, item = { patch, box: patch.box, row: [y0, y1], size: em };
    if (w < 1.8 && h < 1.8) continue;
    const share = (from, to) => { // of the patch's width that is inked in these rows
      let count = 0;
      for (let x = patch.x0; x <= patch.x1; x++)
        for (let y = from; y <= to; y++) if (labels[y * ink.width + x] === patch.id) { count++; break; }
      return count / (patch.x1 - patch.x0 + 1);
    };
    // An upright arrow is alike on both sides of its thin shaft, from end to end; a bracket, a radical and an integral are not.
    const shaft = () => w > 2.5 && [0.05, 0.25, 0.5, 0.75, 0.95].every((down) => {
      const y = Math.round(patch.y0 + down * (patch.y1 - patch.y0)), inked = [];
      for (let x = patch.x0; x <= patch.x1; x++) if (labels[y * ink.width + x] === patch.id) inked.push(x);
      return (down !== 0.5 || inked.length < 0.45 * (patch.x1 - patch.x0 + 1)) && Math.abs((inked[0] + inked.at(-1)) / 2 - (patch.x0 + patch.x1) / 2) < 0.15 * (patch.x1 - patch.x0);
    });
    if (h <= 2 && w >= 3) item.shape = "rule";
    else if (w <= 14 && h > 1.5 * w && h >= 0.6 * em && h <= 12 * em) item.shape = shaft() ? "line" : "tall";
    else if (h <= 6 * em && w <= 40 * em && w > 0.5 * em && h > 0.5 * em && share(patch.y0, patch.y0 + 5) > 0.3 && share(patch.y1 - 7, patch.y1) < 0.35) item.shape = "radical";
    else if (h <= 0.9 * em && w >= 0.6 * em && w <= 8 * em) item.shape = "arrow";
    else if (w <= 1.6 * em && h <= 1.6 * em) item.shape = "sign";
    else item.shape = "foreign";
    if (item.shape === "rule") item.row = [y0 - 0.35 * em, y1 + 0.35 * em];
    items.push(item);
  }
  return items;
}

/**
 * The formulas of a page. owner(character) names the part whose text a
 * character is, or is null: two parts' text never makes one formula.
 * Returns { characters, regions: [{ characters, box, words }], join, picture }.
 */
export function formulaRegions(image, evidence, owner) {
  const ink = { width: image.width, ...inkPatches(image) }, all = pageCharacters(evidence), characters = all.filter(({ c }) => c.trim());
  const patches = ink.patches.filter(Boolean), free = new Set(patches);
  // The size of the questions' own type, not of the margin's or the scripts'.
  const letters = characters.filter(({ c }) => /\p{L}/u.test(c)), typical = letters.filter(owner);
  const sizes = (typical.length ? typical : letters).map(({ size }) => size).sort((a, b) => a - b), em = sizes[Math.floor(0.75 * sizes.length)] ?? 11;
  // A patch is the character's whose box holds most of it.
  const rows = new Map();
  for (const character of characters)
    for (let y = Math.floor(character.box[1] / 20); y <= Math.floor(character.box[3] / 20); y++) (rows.get(y) ?? rows.set(y, []).get(y)).push(character);
  for (const patch of patches) {
    const [x0, y0, x1, y1] = patch.box;
    if (x1 - x0 > 6 * em || y1 - y0 > 6 * em) continue;
    const bar = y1 - y0 <= 1.6 && x1 - x0 >= 3; // only a sign made of bars has one: under a letter it is a fraction's
    let best = null, most = 0.35;
    for (const character of rows.get(Math.floor((y0 + y1) / 40)) ?? []) {
      if (bar && !/[-=_~≡≈≅÷±∓≤≥⩽⩾≠→←⇌⟶…]/u.test(character.c)) continue;
      const [a, b, c, d] = character.box, across = Math.min(c + 0.5, x1) - Math.max(a - 0.5, x0), down = Math.min(d, y1) - Math.max(b - 1, y0);
      if (across <= 0 || down <= 0) continue;
      const share = across * down / ((x1 - x0) * (y1 - y0));
      if (share > most) most = share, best = character;
    }
    if (!best) continue;
    free.delete(patch);
    best.patches.push(patch);
    best.ink = best.ink ? union(best.ink, patch.box) : patch.box;
  }
  const words = pageWords(all);
  classify(words);
  const drawn = drawnItems(ink, free, em), foreign = new Set(drawn.filter(({ shape }) => shape === "foreign").map(({ patch }) => patch.id));
  // Letters set close under a radical (kag) are a product, not a word.
  for (const { box } of drawn.filter(({ shape }) => shape === "radical"))
    for (const word of words) if (word.kind === "prose" && word.text.length <= 4 && inside([word.box[0], word.box[1]], box) && inside([word.box[2], word.box[3]], box, 1)) word.kind = "maths";
  for (const word of words) word.owner = owner(word);
  const maths = words.filter(({ kind }) => kind === "maths"), marks = drawn.filter(({ shape }) => shape !== "foreign");
  const group = new Map([...words, ...marks].map((item) => [item, item]));
  const find = (item) => {
    while (group.get(item) !== item) item = group.get(item);
    return item;
  };
  const link = (a, b) => group.set(find(a), find(b));
  const operator = (item) => item.shape === "arrow" || (item.shape === "rule" && !item.fraction && !item.over) || (item.text ? OPERATOR.test(item.text) || UNREAD.test(item.text) : false);

  const own = (a, b) => a.owner == null || b.owner == null || a.owner === b.owner;

  // Fractions: a bar with something set close above and below it, none of it wider than the bar.
  const level = (a, b) => Math.min(a.row[1], b.row[1]) - Math.max(a.row[0], b.row[0]) > 0.35 * Math.min(a.row[1] - a.row[0], b.row[1] - b.row[0]);
  const against = (bar, reach, away) => { // the row of items nearest a bar on one side of it, its scripts and fractions with it
    const near = words.concat(marks).filter((item) => item !== bar && item.kind !== "stop" && between(away(item), -2.5, 1.6 * em) && between(middle(item.box)[0], bar.box[0] - 1, bar.box[2] + 1))
      .sort((a, b) => away(a) - away(b)), row = new Set(near.length && away(near[0]) <= reach ? [near[0]] : []);
    for (const item of row) for (const other of near) if (level(item, other)) row.add(other);
    return [...row];
  };
  const above = (bar, reach) => against(bar, reach, (item) => bar.box[1] - item.box[3]);
  const below = (bar, reach) => against(bar, reach, (item) => item.box[1] - bar.box[3]);
  const within = (list, bar) => list.every(({ box }) => box[0] >= bar.box[0] - 3 && box[2] <= bar.box[2] + 3);
  const span = (list) => list.length ? hull(list.map(({ box }) => box)) : [0, 0, 0, 0];
  const width = (box) => box[2] - box[0];
  for (const bar of marks.filter(({ shape }) => shape === "rule")) {
    const over = above(bar, 0.9 * em), under = below(bar, 0.9 * em), long = width(bar.box);
    if (over.length && under.length && within([...over, ...under], bar) && long <= Math.max(width(span(over)), width(span(under))) + 1.6 * em) {
      bar.fraction = true;
      for (const item of [...over, ...under]) link(item, bar);
      continue;
    }
    // A bar over or under maths of its own width: a mean, a vector, a recurring decimal.
    const covered = [below(bar, 0.4 * em), above(bar, 0.3 * em)].find((list) => list.length && list.every((item) => item.kind === "maths") && within(list, bar) && long <= width(span(list)) + 0.6 * em);
    if (covered) for (const item of covered) link(item, bar);
    else if (long > 1.2 * em) bar.shape = "line"; // an answer line or a table's
    bar.over = Boolean(covered);
  }
  // Dashes close in a row with nothing between them are a drawing's line.
  const dashes = marks.filter(({ shape, box, fraction, over }) => ["rule", "sign"].includes(shape) && !fraction && !over && box[3] - box[1] <= 1.5 && width(box) < 0.8 * em).sort((a, b) => a.box[0] - b.box[0]);
  const dashed = dashes.flatMap((a, k) => dashes.slice(k + 1).filter((b) => Math.abs(a.box[1] - b.box[1]) < 0.3 && Math.abs(width(a.box) - width(b.box)) < 0.6 && between(b.box[0] - a.box[2], 0.5, 1.5 * width(a.box)) &&
    !words.some(({ box }) => inside(middle(a.box), [-Infinity, box[1], box[0], box[3]]) && inside(middle(b.box), [box[2], box[1], Infinity, box[3]]))).flatMap((b) => [a, b]));
  for (const dash of dashed) dash.shape = "line";
  // Radicals: a sign and what stands under its bar, which may be drawn apart from it.
  for (const root of [...maths.filter(({ text }) => text.includes("√")), ...marks.filter(({ shape }) => shape === "radical")]) {
    let box = root.box;
    const bar = marks.find((mark) => mark.shape !== "foreign" && mark.box[3] - mark.box[1] <= 2 && Math.abs(mark.box[1] - root.box[1]) <= 3 && mark.box[0] >= root.box[0] && mark.box[0] <= root.box[2] + 2.5);
    if (bar) bar.shape = "rule", link(bar, root), box = union(box, bar.box);
    const under = [...words, ...marks].filter((item) => item !== root && item.kind !== "stop" && item.shape !== "line" && inside(middle(item.box), box));
    if (root.shape && !under.some(({ kind }) => kind === "maths")) root.shape = "line";
    else for (const item of under) link(item, root);
  }
  // Tall brackets and what stands between them.
  const brackets = [...marks.filter(({ shape }) => shape === "tall"), ...words.filter(({ text, box, size }) => /^[()[\]{}|]$/.test(text) || (/^[^√]$/u.test(text) && !BIG.test(text) && box[3] - box[1] > 1.6 * Math.max(size, em) && width(box) < 0.6 * em))]
    .filter(({ box }) => box[3] - box[1] > 1.4 * em).sort((a, b) => a.box[0] - b.box[0]);
  for (const [k, open] of brackets.entries()) {
    const close = brackets.slice(k + 1).find(({ box }) => box[0] > open.box[2] && Math.min(box[3], open.box[3]) - Math.max(box[1], open.box[1]) > 0.7 * Math.max(box[3] - box[1], open.box[3] - open.box[1]));
    if (!close || close.box[0] - open.box[2] > 14 * em) continue;
    let held = [...words, ...marks].filter((item) => item !== open && item !== close && inside(middle(item.box), [open.box[2], Math.min(open.box[1], close.box[1]), close.box[0], Math.max(open.box[3], close.box[3])]));
    if (!held.length || held.some(({ kind }) => kind === "stop" || kind === "prose")) continue;
    // Brackets stand close about their contents; two lines of a drawing do not.
    if (Math.min(...held.map(({ box }) => box[0])) - open.box[2] > 0.8 * em || close.box[0] - Math.max(...held.map(({ box }) => box[2])) > 0.8 * em) continue;
    open.paired = close.paired = true;
    for (const item of [...held, close]) link(item, open);
  }
  // A tall brace with nothing to close it opens a definition by cases: the rows to its right, conditions and words.
  for (const open of brackets) {
    if (open.paired) continue;
    const held = [...words, ...marks].filter((item) => item !== open && item.shape !== "line" && item.shape !== "foreign" && middle(item.box)[0] > open.box[2] && between(middle(item.box)[1], open.box[1] - 0.4 * em, open.box[3] + 0.4 * em)).sort((a, b) => a.box[0] - b.box[0]);
    // The first column, which may be centred: more rows than one.
    const first = held.filter((item, k) => (item.box[0] - open.box[2] < em || (item.box[0] - open.box[2] < 4 * em && !held.slice(0, k).some((other) => level(other, item)))) && (item.shape ? item.shape === "radical" : item.size > 0.85 * em));
    if (!first.some((a) => first.some((b) => a.box[3] < b.box[1] && !marks.some(({ fraction, box }) => fraction && between(box[1], a.box[3] - 1, b.box[1] + 1) && box[0] < a.box[2] && box[2] > a.box[0]))) || !held.length || held[0].box[0] - open.box[2] > em || held.some(({ kind, box }) => kind === "stop" && box[0] - open.box[2] < 2 * em)) continue;
    open.paired = true;
    let right = open.box[2];
    for (const item of held) {
      if (item.kind === "stop" || item.box[0] - right > 7 * em || !own(item, open)) break;
      link(item, open);
      right = Math.max(right, item.box[2]);
    }
  }
  // Limits over and under a sum, an integral or lim.
  // (A maths font may code its Σ as any sign: it is the one set large and wide.)
  for (const sum of maths.filter(({ text, size, box }) => BIG.test(text) || (/^[^\p{L}\p{N}]$/u.test(text) && size > 1.4 * em && width(box) > 0.7 * em)))
    for (const item of maths)
      if (item.size < 0.9 * sum.size && between(middle(item.box)[0], sum.box[0] - em, sum.box[2] + em) &&
          Math.max(sum.box[1] - item.box[3], item.box[1] - sum.box[3]) <= 0.6 * em) link(item, sum);

  // Along a row: neighbours with nothing else between them. An operator reaches further.
  for (const mark of marks) if (mark.shape === "tall" && !mark.paired && mark.box[3] - mark.box[1] > 3 * em) mark.shape = "line"; // an arrow or a line of a drawing
  const rowItems = [...maths, ...words.filter(({ kind }) => kind === "prose"), ...words.filter(({ kind }) => kind === "stop"),
    ...marks.filter(({ shape }) => shape !== "line" && shape !== "sign")].sort((a, b) => a.box[0] - b.box[0]);
  const crossed = (a, b) => { // a line of a drawing or a table stands between them
    const y = Math.round(((Math.max(a.row[0], b.row[0]) + Math.min(a.row[1], b.row[1])) / 2 - image.box[1]) * SCALE);
    for (let x = Math.ceil((a.box[2] - image.box[0]) * SCALE); x < (b.box[0] - image.box[0]) * SCALE; x++)
      if (foreign.has(ink.labels[y * image.width + x])) return true;
    return false;
  };
  const gapOf = (a, b) => b.box[0] - a.box[2];
  const strips = new Map(); // the row items by height, 20 points at a time
  for (const item of rowItems) for (let y = Math.floor(item.row[0] / 20); y <= Math.floor(item.row[1] / 20); y++) (strips.get(y) ?? strips.set(y, []).get(y)).push(item);
  const next = (item, side, reach, blocks = () => true) => { // the nearest items on the row, each with nothing before it
    const beside = new Set();
    for (let y = Math.floor(item.row[0] / 20); y <= Math.floor(item.row[1] / 20); y++)
      for (const other of strips.get(y) ?? []) if (other.box[0] < item.box[2] + reach && other.box[2] > item.box[0] - reach) beside.add(other);
    const near = [...beside].filter((other) => other !== item && level(item, other) &&
      between(side > 0 ? gapOf(item, other) : gapOf(other, item), -0.6 * em, reach) && (middle(other.box)[0] - middle(item.box)[0]) * side > 0 && blocks(other));
    return near.filter((other) => !near.some((nearer) => nearer !== other && level(nearer, other) && nearer.shape !== "sign" &&
      (side > 0 ? gapOf(item, nearer) : gapOf(nearer, item)) > -0.2 * em &&
      (side > 0 ? nearer.box[2] <= other.box[0] + 1 : nearer.box[0] >= other.box[2] - 1)));
  };
  for (const item of rowItems) {
    if (item.kind === "prose" || item.kind === "stop") continue;
    // An arrow belongs to a formula it stands inside.
    const loose = (arrow) => arrow.shape === "arrow" && ![-1, 1].every((side) => next(arrow, side, 2.6 * em).some(({ kind }) => kind === "maths"));
    if (loose(item)) continue;
    if (item.shape === "rule" && !item.fraction && !item.over && width(item.box) > 1.2 * em) continue;
    for (const other of next(item, 1, 2.6 * em)) {
      if (other.kind === "prose" || other.kind === "stop" || !own(item, other) || loose(other) || (other.shape === "rule" && !other.fraction && !other.over && width(other.box) > 1.2 * em)) continue;
      if (/[.;?]$/.test(item.text ?? "") && gapOf(item, other) > 0.2 * em && !operator(other)) continue; // the sentence ends
      // A minus with a wide gap beside it is a number's own sign, or a dash: -2    -1.
      const reach = [item, other].some((end) => operator(end) && end.text !== "-") ? 2.6 : 1;
      if (gapOf(item, other) <= reach * Math.max(item.size, other.size) && !crossed(item, other)) link(item, other);
    }
  }
  // A formula that ends at an operator with a word beyond it (speed = distance ÷
  // time) cannot be told from its sentence: it takes the rest of the line.
  const members = () => {
    const sets = new Map();
    for (const item of group.keys()) (sets.get(find(item)) ?? sets.set(find(item), []).get(find(item))).push(item);
    return [...sets.values()];
  };
  for (const set of members()) {
    if (!set.some(({ kind, fraction }) => kind === "maths" || fraction)) continue;
    for (const side of [-1, 1])
      for (const edge of set) {
        const binary = edge.text && between(edge.size, 0.85 * em, 1.3 * em) && (OPERATOR.test(edge.text) && !(side < 0 && /^[-±:]$/u.test(edge.text)) && !(side > 0 && edge.text === ":"));
        if (!binary || next(edge, side, 2.6 * em, (other) => find(other) === find(edge)).length) continue;
        for (let at = edge, step; (step = next(at, side, at === edge ? 1.6 * em : 0.6 * em)[0]) && step.kind !== "stop" && own(step, edge) && !crossed(...(side > 0 ? [at, step] : [step, at])); at = step) {
          if (at === edge && step.kind !== "prose") break;
          const ends = /[.?!;]$/.test(step.text ?? ""); // the sentence's end, on either side
          if (side < 0 && ends) break;
          if (!set.includes(step)) step.beyond = true;
          link(step, edge);
          if (ends) break;
        }
      }
  }
  const regions = members().filter((set) => set.some(({ characters }) => characters)).map((items) => region(items));
  function region(items) {
    const inked = items.filter(({ patch, characters }) => patch || characters.some(({ ink }) => ink));
    return { items, characters: new Set(items.flatMap((item) => item.characters ?? [])), box: hull((inked.length ? inked : items).map(({ box }) => box)),
      maths: items.some(({ kind, fraction }) => kind === "maths" || fraction), words: items.some(({ kind }) => kind === "prose"),
      // The formula without the rest of its line, when it took that.
      core: items.some(({ beyond }) => beyond) ? items.filter(({ beyond }) => !beyond) : null };
  }
  /** One region of several, or of a drawing's box and all that is printed in it. */
  function join(list, box = null) {
    const items = new Set(list.flatMap(({ items }) => items));
    const area = box ?? hull(list.map(({ box }) => box));
    for (const item of group.keys())
      if (inside(middle(item.box), area, 1) && (box || (item.shape ? item.shape !== "line" : item.kind === "maths"))) items.add(item);
    const joined = region([...items]);
    if (box) joined.box = union(joined.box, box), joined.whole = true;
    return joined;
  }
  /** The ruled drawing whose lines run between these boxes, one above another (rows of a table), or null. */
  function ruled(boxes) {
    const area = hull(boxes), rows = [...boxes].sort((a, b) => a[1] - b[1]);
    for (const { patch, shape, box } of drawn) {
      if (shape !== "foreign" || !inside([area[0], area[1]], box, 2) || !inside([area[2], area[3]], box, 2)) continue;
      const crosses = (above, below) => {
        const x = Math.round((middle(above)[0] - image.box[0]) * SCALE);
        for (let y = Math.floor((above[3] - image.box[1]) * SCALE); y < (below[1] - image.box[1]) * SCALE; y++) if (ink.labels[y * image.width + x] === patch.id) return true;
        return false;
      };
      if (rows.slice(1).every((row, k) => crosses(rows[k], row))) return box;
    }
    return null;
  }
  /** The picture of a region: its own ink, and any drawn mark within it that is no one else's. */
  function picture({ items, box, whole }) {
    const margin = Math.floor(1.5 * SCALE), kept = new Set(items.flatMap((item) => item.patch ? [item.patch.id] : item.characters.flatMap(({ patches }) => patches.map(({ id }) => id))));
    for (const patch of free) if (!foreign.has(patch.id) && !drawn.some((item) => item.patch === patch && item.shape === "line") && inside(middle(patch.box), box)) kept.add(patch.id);
    const bare = items.flatMap((item) => (item.characters ?? []).filter(({ patches }) => !patches.length).map((character) => character.box));
    const x0 = Math.max(0, Math.round((box[0] - image.box[0]) * SCALE)), y0 = Math.max(0, Math.round((box[1] - image.box[1]) * SCALE));
    const x1 = Math.min(image.width, Math.round((box[2] - image.box[0]) * SCALE)), y1 = Math.min(image.height, Math.round((box[3] - image.box[1]) * SCALE));
    if (x1 <= x0 || y1 <= y0) return null;
    const w = x1 - x0 + 2 * margin, h = y1 - y0 + 2 * margin, data = new Uint8Array(w * h).fill(255);
    let any = false;
    // One pixel beyond the ink on each side: the grey edge of its strokes.
    const mine = (x, y) => kept.has(ink.labels[y * image.width + x]);
    for (let y = Math.max(0, y0 - 1); y < Math.min(image.height, y1 + 1); y++)
      for (let x = Math.max(0, x0 - 1); x < Math.min(image.width, x1 + 1); x++) {
        if (image.data[y * image.width + x] === 255) continue;
        const id = ink.labels[y * image.width + x];
        const shown = whole || (id ? kept.has(id) || (foreign.has(id) && bare.some((area) => inside([image.box[0] + x / SCALE, image.box[1] + y / SCALE], area)))
          : [-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => mine(x + dx, y + dy))));
        if (!shown) continue;
        data[(y - y0 + margin) * w + x - x0 + margin] = image.data[y * image.width + x];
        any ||= id > 0;
      }
    return any ? { width: w, height: h, data, box: box.map((value) => Math.round(value * 100) / 100) } : null;
  }
  return { characters, regions, region, join, ruled, picture };
}
