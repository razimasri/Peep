// Native displayed formulae (schema/native-formats.md §5 "Molecular
// structures"): the atoms of a drawn structure and the bonds between them, with
// a SMILES string for each molecule, written as printed. Learned from 0971 and
// 0654 papers (D12): element letters or short groups ("CH₃", "OH", "COOH") as
// text, joined by straight strokes, two or three side by side for a double or
// triple bond. Skeletal formulae, dot-and-cross and shell diagrams are not read.
// Pure: geometry in, a "molecule" value out, or null when the figure is not one.
// What cannot be explained is listed under `unrepresented`, never guessed; a
// structure that breaks the usual valencies is kept as it is printed.
// Structures either side of an arrow are a chemical equation, a "reaction"
// value: the same atoms and bonds, with the species of each side.
import { placesOf } from "./near.js";
import { subpaths, white, boxBox, boxOf, centre, dist, mid, plain, point, pointBox, r1 } from "./drawing-geometry.js";

// Groups printed as one label: their SMILES when bonded once (or as said) and
// their usual bonds; and their SMILES where the string starts with them.
const GROUPS = { CH3: ["C", 1], H3C: ["C", 1], CH2: ["C", 2], H2C: ["C", 2], CH: ["C", 3], HC: ["C", 3], OH: ["O", 1], HO: ["O", 1],
  NH2: ["N", 1], H2N: ["N", 1], NH: ["N", 2], HN: ["N", 2], COOH: ["C(=O)O", 1, "OC(=O)"], HOOC: ["C(=O)O", 1, "OC(=O)"], CHO: ["C=O", 1, "O=C"], OHC: ["C=O", 1, "O=C"],
  CN: ["C#N", 1, "N#C"], NC: ["C#N", 1, "N#C"], C2H5: ["CC", 1], H5C2: ["CC", 1], CH2OH: ["CO", 1, "OC"], HOCH2: ["CO", 1, "OC"],
  // Any group: the R of a general formula.
  R: ["*", 1] };
const VALENCE = { H: [1], C: [4], N: [3, 5], O: [2], F: [1], Cl: [1], Br: [1], I: [1], S: [2, 4, 6], P: [3, 5], Si: [4], B: [3] };
const SIGNS = { "=": 2, "≡": 3, "–": 1, "—": 1, "-": 1, "−": 1 };
const TOKEN = new RegExp(`${Object.keys(GROUPS).sort((a, b) => b.length - a.length).join("|")}|${Object.keys(VALENCE).sort((a, b) => b.length - a.length).join("|")}|[=≡–—−-]`, "g");

// A label's atoms and typed bond signs, each with its share of the label's box;
// null when it says anything else. Lines of a label are read apart.
function tokens(text, [x0, y0, x1, y1]) {
  const lines = text.split("\n"), out = [], high = (y1 - y0) / lines.length;
  for (const [row, raw] of lines.entries()) {
    const line = raw.trim().replace(/[₀-₉]/g, (digit) => String(digit.charCodeAt(0) - 0x2080));
    if (line.replace(TOKEN, "").trim()) return null;
    const wide = (x1 - x0) / Math.max(...lines.map((other) => other.trim().length));
    for (const { 0: symbol, index } of line.matchAll(TOKEN))
      out.push({ symbol, box: [x0 + index * wide, y0 + row * high, x0 + (index + symbol.length) * wide, y0 + (row + 1) * high] });
  }
  return out;
}

// Text that can stand in a displayed formula: "H", "CH₃", "C=".
export const atomText = (value) => value.length <= 9 && Boolean(tokens(value, [0, 0, 1, 1])?.some(({ symbol }) => !SIGNS[symbol]));

// An equation of displayed formulae (N₂H₄ + O=O → N≡N + 2H–O–H) is one figure,
// though its signs stand between drawings too far apart to be found as one. A
// drawing's box grows sideways over what stands next to it on its row, formula
// text and other drawings, when that holds a "+" or an arrow, letters and more
// drawings. words: { box, text }; drawings: { box, ... }. The row's box and what
// was found, or null.
export function equationRow(start, words, drawings) {
  const formula = (text) => { const rest = text.replace(/\((?:s|l|g|aq)\)|[+→⟶⇌\d₀-₉\s]/g, ""); return text && (!rest || atomText(rest)); };
  const items = [...words.filter(({ text }) => formula(text)), ...drawings], found = new Set();
  let box = start;
  for (let grown = true; grown; ) {
    grown = false;
    for (const item of items) {
      const [, y] = centre(item.box);
      if (found.has(item) || y < start[1] || y > start[3] || item.box[0] > box[2] + 20 || item.box[2] < box[0] - 20) continue;
      found.add(item);
      box = [Math.min(box[0], item.box[0]), Math.min(box[1], item.box[1]), Math.max(box[2], item.box[2]), Math.max(box[3], item.box[3])];
      grown = true;
    }
  }
  const beyond = [...found].filter((item) => item.box[0] >= start[2] || item.box[2] <= start[0]), said = beyond.map(({ text }) => text ?? "").join(" ");
  return /[+→⟶⇌]/.test(said) && /[A-Z]/.test(said) && beyond.some(({ text }) => text === undefined) ? { box, found: [...found] } : null;
}

// The signs of a chemical equation, and the parts of a label that holds some
// ("O=O → N", "+ 2", "N +"): signs, coefficients, formulae and atoms, each with
// its share of the label's box; null when anything else is in it.
const ARROWS = { "→": "forward", "⟶": "forward", "⇌": "equilibrium" };
const FORMULA = /^(?:[A-Z][a-z]?[₀-₉\d]*|\((?:[A-Z][a-z]?[₀-₉\d]*)+\)[₀-₉\d]*)+(?:\s*\((?:s|l|g|aq)\))?$/;
function equationParts(text, [x0, y0, x1, y1]) {
  const out = [], wide = (x1 - x0) / text.length, high = [y0, y1];
  for (const { 0: piece, index } of text.matchAll(/[+→⟶⇌]|[^+→⟶⇌]+/g)) {
    const add = (part, from, length) => out.push({ ...part, box: [x0 + from * wide, high[0], x0 + (from + length) * wide, high[1]] });
    if (/[+→⟶⇌]/.test(piece)) { add({ sign: piece }, index, 1); continue; }
    const [, blank, count, gap, rest] = piece.match(/^(\s*)(\d*)(\s*)(.*?)\s*$/s);
    if (count) add({ count: Number(count) }, index + blank.length, count.length);
    if (!rest) continue;
    const from = index + blank.length + count.length + gap.length, box = [x0 + from * wide, y0, x0 + (from + rest.length) * wide, y1];
    const found = tokens(rest, box);
    if (found?.some(({ symbol }) => !SIGNS[symbol])) out.push({ tokens: found });
    else if (FORMULA.test(rest)) add({ formula: rest }, from, rest.length);
    else return null;
  }
  return out;
}

// The two sides of an equation printed on one row: between its signs stands one
// species each, a structure, a formula, or the same structure several times.
// signs, counts: its signs and coefficients; found: structures and formulae,
// { box, same, ... }. Null when anything does not fit.
function equation(signs, counts, found) {
  const arrows = signs.filter(({ sign }) => ARROWS[sign]), y = arrows.length === 1 && centre(arrows[0].box)[1];
  if (y === false || [...signs, ...counts].some(({ box }) => Math.abs(centre(box)[1] - y) > 6)) return null;
  const x = ({ box }) => centre(box)[0], cuts = [...signs].sort((p, q) => x(p) - x(q)), out = [];
  for (let i = 0; i <= cuts.length; i++) {
    const inside = (item) => x(item) > (i ? x(cuts[i - 1]) : -Infinity) && x(item) < (i < cuts.length ? x(cuts[i]) : Infinity);
    const own = found.filter(inside), number = counts.filter(inside), box = own.length && boxOf(own.flatMap(({ box: [a, b, c, d] }) => [[a, b], [c, d]]));
    if (!own.length || own.some(({ same }) => same !== own[0].same) || number.length > 1 || (number.length && x(number[0]) > box[0]) || box[1] > y || box[3] < y ||
      (i && box[0] < x(cuts[i - 1])) || (i < cuts.length && box[2] > x(cuts[i]))) return null;
    out.push({ side: i <= cuts.indexOf(arrows[0]) ? "reactant" : "product", count: own.length * (number[0]?.count ?? 1), own, number: number[0], box });
  }
  return { species: out, cuts, arrow: arrows[0] };
}

// A square bracket: an upright with a short tick at each end, on one side.
export function bracket(points) {
  if (points.length !== 4) return null;
  const [a, b, c, d] = points, side = Math.sign(a[0] - b[0]);
  return Math.abs(b[0] - c[0]) <= 0.6 && Math.abs(b[1] - c[1]) >= 20 && Math.abs(a[1] - b[1]) <= 0.6 && Math.abs(c[1] - d[1]) <= 0.6 &&
    side && side === Math.sign(d[0] - c[0]) && Math.abs(a[0] - b[0]) <= Math.max(12, 0.2 * Math.abs(b[1] - c[1])) ? { x: b[0], y0: Math.min(b[1], c[1]), y1: Math.max(b[1], c[1]), side, points } : null;
}

// Which drawing each name belongs to: names stand on one side of their
// drawings throughout, under them, over them or beside them, one each. The
// drawings' indices in the order of the names, or null.
export function namedBy(names, boxes) {
  const sides = [([, y0], [, , , Y1]) => y0 - Y1, ([, , , y1], [, Y0]) => Y0 - y1, ([, , x1], [X0]) => X0 - x1, ([x0], [, , X1]) => x0 - X1];
  return sides.map((gap, side) => names.map((name) => {
    const across = side < 2 ? 0 : 1, c = centre(name)[across];
    const [near] = boxes.map((box, i) => ({ i, box })).filter(({ box }) => gap(name, box) >= -6 && gap(name, box) <= 60 && c >= box[across] - 6 && c <= box[across + 2] + 6)
      .sort((p, q) => gap(name, p.box) - gap(name, q.box));
    return near?.i;
  })).find((found) => found.every((i) => i !== undefined) && new Set(found).size === found.length) ?? null;
}

// One molecule in SMILES, hydrogens drawn as atoms written as [H], an open
// bond as *. An atom whose bonds do not add up is bracketed, so no hydrogen is
// implied that the paper does not print.
function smiles(atoms, bonds) {
  const near = new Map(atoms.map((atom) => [atom.key, []]));
  for (const bond of bonds) bond.between.forEach((key, i) => near.get(key).push({ bond, to: bond.between[1 - i] }));
  const heavy = (key) => near.get(key).filter(({ to }) => atoms.find((atom) => atom.key === to).symbol !== "H").length;
  const written = ({ key, symbol }) => {
    const sum = near.get(key).reduce((total, { bond }) => total + bond.order, 0), group = GROUPS[symbol];
    if (symbol === "*") return "*";
    if (group) return sum === group[1] ? (key === start && group[2]) || group[0] : /^[CNO]$/.test(group[0]) ? `[${group[0]}H${symbol.match(/H(\d)/)?.[1] ?? ""}]` : null;
    return symbol !== "H" && symbol !== "Si" && VALENCE[symbol].includes(sum) ? symbol : `[${symbol}]`;
  };
  const sign = (order) => ["", "", "=", "#"][order], seen = new Set(), used = new Set(), closures = new Map();
  let ring = 0;
  // Ring closures first: the bonds a walk of the structure leaves over.
  const start = [...atoms].sort((a, b) => (a.symbol === "H") - (b.symbol === "H") || (a.symbol === "*") - (b.symbol === "*") || heavy(a.key) - heavy(b.key))[0].key;
  const order = new Map(), walk = (key) => {
    seen.add(key);
    for (const { bond, to } of near.get(key)) if (!used.has(bond)) {
      used.add(bond);
      if (seen.has(to)) {
        ring += 1;
        for (const end of bond.between) closures.set(end, (closures.get(end) ?? "") + sign(bond.order) + (ring > 9 ? `%${ring}` : ring));
      } else { order.set(key, [...(order.get(key) ?? []), { bond, to }]); walk(to); }
    }
  };
  walk(start);
  let sound = true;
  const write = (key) => {
    const own = written(atoms.find((atom) => atom.key === key));
    if (own === null) sound = false;
    const next = [...(order.get(key) ?? [])].sort((a, b) => heavy(a.to) - heavy(b.to)).map(({ bond, to }) => sign(bond.order) + write(to));
    return own + (closures.get(key) ?? "") + next.map((branch, i) => (i < next.length - 1 ? `(${branch})` : branch)).join("");
  };
  const out = write(start);
  return sound ? out : null;
}

// block: a figure that is neither a chart nor a flow graph; owned: the labels
// it owns; text: their printed text; paths: the page's vector paths; images:
// its raster images; others: the page's text blocks the figure does not own.
// The points of an outline without those drawn again, or null for more than `most`.
function distinct(points, most) {
  const out = [];
  for (const [i, p] of points.entries()) if (points.findIndex((q) => dist(p, q) < 0.3) === i && out.push(p) > most) return null;
  return out;
}

export function molecule(block, page, owned, text, paths, excluded, images = [], others = []) {
  const [bx0, by0, bx1, by1] = block.box, around = [bx0 - 12, by0 - 14, bx1 + 14, by1 + 14];
  const within = (b, [x0, y0, x1, y1] = around) => b && b[0] >= x0 && b[1] >= y0 && b[2] <= x1 && b[3] <= y1;
  // One path can hold strokes of two figures side by side (0971_w24_qp_12 Q32):
  // each stroke is taken by where it lies.
  const frame = [bx0 - 3, by0 - 3, bx1 + 3, by1 + 3];
  const ink = paths.filter((path) => !excluded.has(path.seqno) && path.paint !== "endPath" && path.bbox && boxBox(path.bbox, frame) === 0 && !white(path));
  const reasons = new Set(), links = [], printed = (b) => String(text.get(b) ?? "").trim();

  // 1. Atoms: labels made of element symbols and groups, with typed bonds.
  const labels = [...owned, ...others.filter((b) => !b.owner && within(b.box))].filter((b) => b.box && printed(b)), atoms = [], typed = [], notes = [];
  // An equation's arrow, typed or drawn: a level line into a solid head.
  const heads = ink.filter((path) => path.paint === "fill").flatMap((path) => subpaths(path).map((points) => ({ path, points: distinct(plain(points), 3) })))
    .filter(({ points }) => points?.length === 3 && Math.max(...points.map(([x]) => x)) - Math.min(...points.map(([x]) => x)) <= 14);
  const shaft = ink.filter((path) => path.paint === "stroke" && !path.dash?.length).flatMap((path) => subpaths(path)).map(plain).filter((points) => points.length === 2 && Math.abs(points[0][1] - points[1][1]) <= 0.6)
    .map((points) => [...points].sort((p, q) => p[0] - q[0]))
    .flatMap((line) => heads.filter(({ points }) => { const tip = [...points].sort((p, q) => q[0] - p[0])[0]; return Math.abs(tip[1] - line[1][1]) <= 1 && line[0][0] < Math.min(...points.map(([x]) => x)) && pointBox(line[1], boxOf(points)) <= 1.5; }).map((head) => ({ line, head })));
  const drawnArrow = shaft.length === 1 ? shaft[0] : null, reacts = drawnArrow || labels.some((b) => /[→⟶⇌]/.test(printed(b)));
  const signs = [], counts = [], formulae = [];
  if (drawnArrow) signs.push({ sign: "→", box: boxOf([...drawnArrow.line, ...drawnArrow.head.points]) });
  for (const b of labels) {
    const parts = reacts && /[+→⟶⇌]|^\d+(?:\s|[A-Z]|$)|^[A-Z][A-Za-z]*[₀-₉]/.test(printed(b)) ? equationParts(printed(b), b.box) : null;
    for (const part of parts ?? []) if (!part.tokens) (part.sign ? signs : part.count ? counts : formulae).push({ ...part, block: b });
    if (parts && !parts.some((part) => part.tokens)) continue;
    const found = parts ? parts.flatMap((part) => part.tokens ?? []) : tokens(printed(b), b.box), row = [];
    if (!found?.some(({ symbol }) => !SIGNS[symbol])) { notes.push(b); continue; }
    for (const { symbol, box } of found) {
      if (SIGNS[symbol]) { typed.push({ order: SIGNS[symbol], box, block: b }); continue; }
      const atom = { symbol, box, block: b, bonds: [] };
      atoms.push(atom);
      row.push(atom);
    }
  }
  if (atoms.length < 2) return null;

  // 2. Bonds: straight strokes from one atom to another.
  const nearest = (p) => {
    const [a, b] = atoms.map((atom) => ({ atom, d: pointBox(p, atom.box) })).filter(({ d }) => d <= 5).sort((s, t) => s.d - t.d || dist(p, centre(s.atom.box)) - dist(p, centre(t.atom.box)));
    return a && !(b && b.d - a.d < 0.3 && Math.abs(dist(p, centre(a.atom.box)) - dist(p, centre(b.atom.box))) < 1) ? a.atom : null;
  };
  const strokes = [], strokeAt = placesOf(0.4), brackets = [], rules = [];
  let marks = 0;
  for (const path of ink) {
    if (path === drawnArrow?.head.path) continue;
    if (path.paint !== "stroke" || path.dash?.length) { if (within(path.bbox, frame)) marks += 1; continue; }
    for (const raw of subpaths(path)) {
      if (!raw.length || !within(boxOf(raw), frame)) continue;
      if (raw.curved) return null;
      const points = plain(raw), found = bracket(points);
      if (found) { if (!brackets.some((b) => Math.abs(b.x - found.x) < 1)) brackets.push(found); continue; }
      // The rules of a table the structures stand in, far longer than a bond.
      if (points.every((p, i) => !i || Math.min(Math.abs(p[0] - points[i - 1][0]), Math.abs(p[1] - points[i - 1][1])) <= 0.6) && points.some((p, i) => i && dist(p, points[i - 1]) >= 80)) { rules.push(points); continue; }
      if (points.length !== 2) { marks += 1; continue; }
      const [a, b] = points;
      if (drawnArrow && drawnArrow.line.every((p) => points.some((q) => dist(p, q) < 0.4))) continue;
      const at = mid(a, b);
      if (strokeAt.near(at).some((s) => Math.min(Math.max(dist(s.a, a), dist(s.b, b)), Math.max(dist(s.a, b), dist(s.b, a))) < 0.4)) continue;
      strokes.push({ a, b, ends: [nearest(a), nearest(b)] });
      strokeAt.add(at, strokes.at(-1));
    }
  }
  const bonds = [], open = [];
  const join = (one, two, order, line) => {
    const known = bonds.find(({ ends }) => ends.includes(one) && ends.includes(two));
    if (known) { known.order += order; if (line) known.lines.push(line); return; }
    const bond = { ends: [one, two], order, lines: line ? [line] : [] };
    bonds.push(bond);
    one.bonds.push(bond);
    two.bonds.push(bond);
  };
  for (const { a, b, ends: [one, two] } of strokes) {
    if (one && two && one !== two) join(one, two, 1, [a, b]);
    else if ((one || two) && one !== two) open.push({ atom: one ?? two, from: one ? a : b, to: one ? b : a });
    else marks += 1;
  }
  const drawn = strokes.length - open.length - marks;
  if (!bonds.length || drawn < strokes.length / 2 || marks > bonds.length) return null;
  for (const { order, box, block: b } of typed) {
    const [, y] = centre(box), level = atoms.filter((atom) => Math.abs(centre(atom.box)[1] - y) <= 4);
    const left = level.filter((atom) => atom.box[2] <= box[0] + 1).sort((p, q) => q.box[2] - p.box[2])[0], right = level.filter((atom) => atom.box[0] >= box[2] - 1).sort((p, q) => p.box[0] - q.box[0])[0];
    if (left && right && box[0] - left.box[2] <= 9 && right.box[0] - box[2] <= 9) join(left, right, order);
    else { reasons.add("unlinked_label"); if (!atoms.some((atom) => atom.block === b)) notes.push(b); }
  }
  if (bonds.some(({ order }) => order > 3)) reasons.add("unread_mark");

  // 3. Open bonds: the two ends of a repeat unit or of a length of a polymer,
  // left and right. Any other loose end is a letter that was not read.
  open.sort((p, q) => p.to[0] - q.to[0]);
  const level = ({ from, to }) => Math.abs(from[1] - to[1]) <= 1;
  const chain = open.length === 2 && open.every(level) && open[0].to[0] < open[0].from[0] && open[1].to[0] > open[1].from[0] &&
    atoms.every(({ box, bonds: own }) => !own.length || (box[2] > open[0].to[0] && box[0] < open[1].to[0]));
  if (open.length && !chain) reasons.add("open_bond");
  if (chain) for (const { atom, from, to } of open) {
    const end = { symbol: "*", box: [to[0] - 1, to[1] - 1, to[0] + 1, to[1] + 1], bonds: [] };
    atoms.push(end);
    join(atom, end, 1, [from, to]);
  }
  const pair = brackets.length === 2 && [...brackets].sort((p, q) => p.x - q.x);
  const repeat = chain && pair && pair[0].side > 0 && pair[1].side < 0 && open[0].to[0] < pair[0].x && open[1].to[0] > pair[1].x ? pair : null;
  if (brackets.length && !repeat) reasons.add("unread_mark");
  if (marks) reasons.add("unread_mark");

  // 4. Letters without a bond: an option letter beside its fellows, or an atom
  // whose bond was not read.
  const letters = notes.some((b) => /^[A-Z]$/.test(printed(b)));
  for (const atom of atoms.filter(({ bonds: own }) => !own.length)) {
    const mates = atoms.filter((other) => other.block === atom.block), alone = mates.length === 1;
    // A formula typed in an equation ("HCl"), not atoms whose bonds are lost.
    if (reacts && !alone && !typed.some((sign) => sign.block === atom.block) && mates.every(({ bonds: own }) => !own.length) && FORMULA.test(printed(atom.block))) {
      if (mates[0] === atom) formulae.push({ formula: printed(atom.block), box: atom.block.box, block: atom.block });
      continue;
    }
    if (letters && alone && /^[A-Z]$/.test(printed(atom.block))) notes.push(atom.block);
    else { reasons.add("loose_atom"); links.push({ role: "label", key: "", block: atom.block }); }
  }
  const kept = atoms.filter(({ bonds: own }) => own.length), molecules = [];
  // Too few bonds: a stroke was lost on the way here, or the paper prints it so;
  // a person looks. Too many (a wrong option) can only be printed that way.
  if (kept.some(({ symbol, bonds: own }) => {
    const usual = symbol === "*" ? [1] : GROUPS[symbol] ? [GROUPS[symbol][1]] : VALENCE[symbol], sum = own.reduce((total, { order }) => total + order, 0);
    return !usual.includes(sum) && sum < (symbol === "N" ? 3 : Math.max(...usual));
  })) reasons.add("few_bonds");
  for (const atom of kept) if (!atom.molecule) {
    const members = [atom];
    atom.molecule = members;
    for (const one of members) for (const { ends } of one.bonds) for (const other of ends) if (!other.molecule) { other.molecule = members; members.push(other); }
    molecules.push(members);
  }
  const span = (members) => boxOf(members.flatMap(({ box: [x0, y0, x1, y1] }) => [[x0, y0], [x1, y1]]));
  // Molecules in rows from the top, each row from the left; atoms likewise.
  const reading = (box) => { const [x, y] = centre(box); return [y, x]; };
  const rows = (items, box) => {
    const sorted = [...items].sort((p, q) => reading(box(p))[0] - reading(box(q))[0]), out = [];
    for (const item of sorted) {
      const line = out.find((other) => { const [a, b] = [box(other[0]), box(item)]; return Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 0.5 * Math.min(a[3] - a[1], b[3] - b[1]); });
      line ? line.push(item) : out.push([item]);
    }
    return out.flatMap((line) => line.sort((p, q) => reading(box(p))[1] - reading(box(q))[1]));
  };
  const whole = rows(molecules, span);
  let count = 0;
  for (const members of whole) for (const atom of rows(members, ({ box }) => box)) atom.key = "atom:" + (count += 1);
  bonds.sort((p, q) => Math.min(...p.ends.map(({ key }) => +key.slice(5))) - Math.min(...q.ends.map(({ key }) => +key.slice(5))) || Math.max(...p.ends.map(({ key }) => +key.slice(5))) - Math.max(...q.ends.map(({ key }) => +key.slice(5))));
  const number = ({ key }) => +key.slice(5);
  const atomList = [...kept].sort((p, q) => number(p) - number(q)).map(({ key, symbol }) => ({ key, symbol }));
  const bondList = bonds.map(({ ends, order }, i) => ({ key: "bond:" + (i + 1), between: [...ends].sort((p, q) => number(p) - number(q)).map(({ key }) => key), order: Math.min(order, 3) }));
  for (const atom of [...kept].sort((p, q) => number(p) - number(q))) if (atom.block) links.push({ role: "atom", key: atom.key, block: atom.block });

  // An equation: its species, side by side with its signs.
  const lines = new Map(whole.map((members, i) => {
    const keys = new Set(members.map(({ key }) => key));
    return [members, { key: "molecule:" + (i + 1), smiles: smiles(atomList.filter(({ key }) => keys.has(key)), bondList.filter(({ between }) => keys.has(between[0]))) }];
  }));
  const equated = reacts && !repeat && equation(signs, counts, [...whole.map((members) => ({ members, box: span(members), same: lines.get(members).smiles })), ...formulae.map((item) => ({ ...item, same: "formula " + item.formula }))]);
  if (equated) {
    let plus = 0;
    for (const cut of equated.cuts) {
      cut.key = cut === equated.arrow ? "arrow" : "plus:" + (plus += 1);
      if (cut.block) links.push({ role: "sign", key: cut.key, block: cut.block });
    }
    equated.species.forEach((one, i) => {
      one.key = "species:" + (i + 1);
      if (one.number) links.push({ role: "count", key: one.key, block: one.number.block });
      for (const { formula, block: b } of one.own) if (formula) links.push({ role: "formula", key: one.key, block: b });
    });
  } else for (const { block: b } of [...signs, ...counts, ...formulae]) b ? notes.push(b) : reasons.add("unread_mark");

  // 5. Other text: the n of a repeat unit, and a name, number or letter for
  // the molecule it stands by.
  const names = [];
  for (const b of new Set(notes)) {
    const words = printed(b);
    // The energy change of an equation, and the conditions over its arrow.
    if (equated && /^[ΔΔ∆]\s*H/.test(words)) { links.push({ role: "energy", key: "reaction", block: b }); continue; }
    if (equated && centre(b.box)[0] > equated.arrow.box[0] - 6 && centre(b.box)[0] < equated.arrow.box[2] + 6 && boxBox(b.box, equated.arrow.box) <= 24) { links.push({ role: "condition", key: "arrow", block: b }); continue; }
    if (repeat && /^n$/i.test(words) && Math.abs(b.box[0] - repeat[1].x) <= 14) { links.push({ role: "count", key: "molecule:1", block: b }); repeat.count = true; continue; }
    // In a table: the letters of its rows and the headings of its columns.
    if (rules.length >= 3) {
      if (/^[A-Z]$/.test(words)) { links.push({ role: "option", key: "", block: b }); continue; }
      if (whole.every((members) => b.box[3] <= span(members)[1] + 2)) { links.push({ role: "heading", key: "", block: b }); continue; }
    }
    names.push(b);
  }
  const placed = names.every((b) => !/[+→⟶⇌]/.test(printed(b)) && printed(b).length <= 40) && namedBy(names.map((b) => b.box), whole.map(span));
  if (names.length && !placed) reasons.add("unlinked_label");
  names.forEach((b, i) => links.push({ role: "label", key: placed ? "molecule:" + (placed[i] + 1) : "", block: b }));
  if (repeat && !repeat.count) reasons.add("unread_mark");
  if (images.some((image) => image.bbox && boxBox(image.bbox, block.box) === 0)) reasons.add("picture");

  const list = whole.map((members, i) => {
    const keys = new Set(members.map(({ key }) => key)), own = atomList.filter(({ key }) => keys.has(key)), line = lines.get(members).smiles;
    if (!line) reasons.add("unread_group");
    return { key: "molecule:" + (i + 1), ...(line ? { smiles: line } : {}), atoms: own.map(({ key }) => key), ...(repeat ? { repeat: true } : {}) };
  });
  const side = (name) => equated.species.filter((one) => one.side === name).flatMap((one) => Array(one.count).fill(one.own[0].same)).join(".");
  const value = {
    // Reaction SMILES say nothing for a species printed as a formula.
    ...(equated && !formulae.length && list.every((one) => one.smiles) ? { smiles: `${side("reactant")}>>${side("product")}` } : {}),
    depiction: "displayed",
    ...(equated ? {
      arrow: ARROWS[equated.arrow.sign],
      species: equated.species.map(({ key, side: where, count: number, own }) => ({ key, side: where, count: number, ...(own[0].formula ? { formula: own[0].formula } : { molecules: own.map(({ members }) => lines.get(members).key) }) })),
    } : {}),
    molecules: list,
    atoms: atomList,
    bonds: bondList,
    ...(reasons.size ? { unrepresented: [{ key: equated ? "reaction" : "molecule", reasons: [...reasons] }] } : {}),
    layout: {
      page,
      box: block.box.map(r1),
      atoms: Object.fromEntries(kept.map(({ key, box }) => [key, box.map(r1)])),
      bonds: Object.fromEntries(bonds.map(({ lines }, i) => ["bond:" + (i + 1), lines.map(([a, b]) => [point(a), point(b)])])),
      ...(equated ? {
        signs: Object.fromEntries(equated.cuts.map(({ key, box }) => [key, box.map(r1)])),
        species: Object.fromEntries(equated.species.map(({ key, box }) => [key, box.map(r1)])),
        ...(drawnArrow ? { arrow: { line: drawnArrow.line.map(point), head: drawnArrow.head.points.map(point) } } : {}),
      } : {}),
      ...(rules.length ? { rules: rules.map((l) => l.map(point)) } : {}),
      ...(repeat ? { brackets: repeat.map(({ points }) => points.map(point)) } : {}),
    },
  };
  return { ...(equated ? { format: "reaction" } : {}), value, links, completeness: reasons.size ? "partial" : "complete" };
}
