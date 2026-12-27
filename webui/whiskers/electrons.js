// Native electron diagrams (schema/native-formats.md §5 "Dot-and-cross and
// electron-shell diagrams"): the atoms of a drawing, the electrons on each
// shell or beside each symbol, and those shared between two atoms, as printed.
// Learned from 0971 and 0654 papers (D12): shells as circles round a symbol,
// overlapping where atoms share electrons, or symbols with their marks alone
// (Lewis style). Empty shells, for the student to fill in, are read as empty.
// Pure: geometry in, an "electron_diagram" value out, or null when the figure
// is not one. What cannot be explained is listed under `unrepresented`, never
// guessed; the counts are the paper's and are never corrected.
import { subpaths, white } from "./chart-series.js";
import { boxBox, boxOf, centre, dist, mid, point, pointBox, r1, segDist } from "./circuit.js";
import { bracket, namedBy } from "./molecule.js";

const ELEMENTS = /^(?:H|He|Li|Be|B|C|N|O|F|Ne|Na|Mg|Al|Si|P|S|Cl|Ar|K|Ca|Br|I)$/;
const CHARGE = /^(?:\d?\s?[+–−-]|[+–−-]\s?\d)$/;
const SUPER = { "⁺": "+", "⁻": "-", "²": "2", "³": "3", "⁴": "4" };
const dark = ({ color }) => !color?.length || (color.length === 4 ? Math.max(color[3], (color[0] + color[1] + color[2]) / 3) >= 0.5 : color.reduce((a, b) => a + b, 0) / color.length < 0.5);

// A closed curve of one radius: { at, radius }, or null.
function round(points) {
  if (points.length < 8) return null;
  const [x0, y0, x1, y1] = boxOf(points), at = [(x0 + x1) / 2, (y0 + y1) / 2], radius = (x1 - x0 + y1 - y0) / 4;
  return dist(points[0], points.at(-1)) <= 1.5 && points.every((p) => Math.abs(dist(p, at) - radius) <= Math.max(0.6, 0.04 * radius)) ? { at, radius } : null;
}

// A cross drawn as the outline of its two arms: twelve corners, the same turned
// half round, four of them close to the middle. Its arms, or null.
function outlined(points) {
  const corners = points.filter((p, i) => points.findIndex((q) => dist(p, q) <= 0.05) === i);
  const [x0, y0, x1, y1] = boxOf(points), at = [(x0 + x1) / 2, (y0 + y1) / 2], w = x1 - x0;
  if (corners.length !== 12 || w < 2 || w > 13 || Math.abs(w - (y1 - y0)) > 0.8) return null;
  if (!corners.every(([x, y]) => corners.some((q) => dist(q, [2 * at[0] - x, 2 * at[1] - y]) <= 0.4)) || corners.filter((p) => dist(p, at) <= 0.2 * w).length !== 4) return null;
  const tips = corners.filter((p) => dist(p, at) > 0.35 * w), ends = tips.flatMap((p, i) => tips.slice(i + 1).filter((q) => dist(p, q) <= 0.3 * w).map((q) => mid(p, q)));
  if (ends.length !== 4) return null;
  const [a, ...rest] = ends, far = rest.reduce((p, q) => (dist(a, q) > dist(a, p) ? q : p));
  return [[a, far], rest.filter((p) => p !== far)];
}

// Atoms drawn with every particle as a small circle (electron_reading 2): "+"
// and "n" or empty circles together in the middle of a ring, "-" circles on it.
// The counts are the drawing's; a key elsewhere may say what each circle is.
function drawnAtom(block, page, labels, others, printed, paths, excluded) {
  const frame = [block.box[0] - 3, block.box[1] - 3, block.box[2] + 3, block.box[3] + 3], circles = [];
  for (const path of paths) {
    if (excluded.has(path.seqno) || path.paint === "endPath" || !path.bbox || boxBox(path.bbox, frame) !== 0 || white(path)) continue;
    for (const points of subpaths(path)) {
      const box = boxOf(points), circle = path.paint === "stroke" && points.curved ? round(points) : null;
      if (boxBox(box, frame) !== 0) continue;
      if (!circle || circle.radius < 3) return null;
      if (!circles.some((c) => dist(c.at, circle.at) <= 0.8 && Math.abs(c.radius - circle.radius) <= 0.8)) circles.push(circle);
    }
  }
  const [ring, ...small] = circles.sort((a, b) => b.radius - a.radius);
  if (small.length < 2 || small.some((c) => c.radius > 0.3 * ring.radius || c.radius < 0.6 * small[0].radius)) return null;
  const on = small.filter((c) => Math.abs(dist(c.at, ring.at) - ring.radius) <= 0.4 * c.radius), middle = small.filter((c) => dist(c.at, ring.at) <= 0.5 * ring.radius);
  if (!middle.length || on.length + middle.length !== small.length) return null;
  const signs = new Map(), names = [];
  // Signs of neighbouring circles can be one text ("+ +"), which then crosses them in turn.
  for (const b of labels) {
    const parts = printed(b).replace(/[–−]/g, "-").split(/\s+/), [x0, y0, x1, y1] = b.box, y = (y0 + y1) / 2;
    const under = small.filter((c) => !signs.has(c) && Math.abs(c.at[1] - y) <= c.radius && c.at[0] >= x0 - 1 && c.at[0] <= x1 + 1).sort((p, q) => p.at[0] - q.at[0]);
    if (under.length === parts.length) under.forEach((c, i) => signs.set(c, { block: b, sign: parts[i] }));
    else names.push(b);
  }
  const sign = (c) => signs.get(c)?.sign ?? "";
  if (on.some((c) => !["-", ""].includes(sign(c))) || middle.some((c) => !["+", "n", "p", ""].includes(sign(c))) || !middle.some((c) => sign(c))) return null;
  const count = (list) => [...new Set(list.map(sign))].sort().map((s) => ({ sign: s || "none", count: list.filter((c) => sign(c) === s).length })), key = "atom:1";
  const value = {
    style: "shells",
    atoms: [{ key, shells: [on.length ? [{ mark: "circle", count: on.length }] : []], nucleus: true, particles: count(middle) }], bonds: [],
    ...(names.length ? { unrepresented: [{ key: "electrons", reasons: ["unlinked_label"] }] } : {}),
    layout: { page, box: block.box.map(r1), atoms: { [key]: { at: point(ring.at), shells: [r1(ring.radius)] } }, particles: small.map((c) => ({ at: point(c.at), radius: r1(c.radius) })) },
  };
  const links = [...new Set([...signs.values()].map(({ block: b }) => b))].map((b) => ({ role: "sign", key, block: b })).concat(names.map((b) => ({ role: "label", key: "", block: b })));
  return { value, links, completeness: names.length ? "partial" : "complete" };
}

// block: a figure that is neither a chart nor a flow graph; owned: the labels
// it owns; text: their printed text; paths: the page's vector paths; images:
// its raster images; others: the page's text blocks the figure does not own;
// spaces: its answer spaces.
export function electronDiagram(block, page, owned, text, paths, excluded, images = [], others = [], spaces = []) {
  const [bx0, by0, bx1, by1] = block.box, frame = [bx0 - 3, by0 - 8, bx1 + 3, by1 + 8];
  const within = (b, [x0, y0, x1, y1]) => b && b[0] >= x0 && b[1] >= y0 && b[2] <= x1 && b[3] <= y1;
  const reasons = new Set(), links = [], printed = (b) => String(text.get(b) ?? "").trim();

  const drawn = drawnAtom(block, page, owned.filter((b) => b.kind !== "response_space" && b.box && printed(b)), others, printed, paths, excluded);
  if (drawn) return drawn;
  // 1. Ink: shells, electrons (dots, open circles and crosses) and brackets.
  const rings = [], spots = [], arms = [], brackets = [], frames = [], covers = [];
  let odd = 0;
  for (const path of paths) {
    if (excluded.has(path.seqno) || path.paint === "endPath" || !path.bbox || boxBox(path.bbox, frame) !== 0) continue;
    if (white(path)) { if (path.paint !== "stroke" && within(path.bbox, [bx0 - 30, by0 - 30, bx1 + 30, by1 + 30])) covers.push(path.bbox); continue; }
    for (const points of subpaths(path)) {
      if (points.length < 2 || !within(boxOf(points), frame)) continue;
      const circle = points.curved || points.length >= 8 ? round(points) : null, found = bracket(points), cross = points.length >= 12 && points.length <= 14 && outlined(points);
      if (circle && circle.radius >= 8 && path.paint === "stroke") { if (!rings.some((r) => dist(r.at, circle.at) <= 0.8 && Math.abs(r.radius - circle.radius) <= 0.8)) rings.push(circle); }
      else if (circle && circle.radius >= 1 && circle.radius <= 6) spots.push({ ...circle, filled: path.paint !== "stroke" && dark(path) });
      else if (cross) { if (!arms.some((arm) => dist(mid(...arm), mid(...cross[0])) <= 0.9)) arms.push(...cross); }
      else if (found) brackets.push(found);
      else if (points.length === 2 && dist(...points) >= 3 && dist(...points) <= 13) arms.push(points);
      else if (points.length === 5 && dist(points[0], points[4]) <= 0.5 && path.paint === "stroke") frames.push(boxOf(points));
      else odd += 1;
    }
  }
  const marks = [];
  for (const spot of spots) {
    const same = marks.find((mark) => dist(mark.at, spot.at) <= 0.8);
    if (same) { if (spot.filled) same.mark = "dot"; same.size = Math.max(same.size, 2 * spot.radius); }
    else marks.push({ mark: spot.filled ? "dot" : "circle", at: spot.at, size: 2 * spot.radius });
  }
  for (const [i, arm] of arms.entries()) if (!arm.used) {
    const others = arms.filter((other, j) => j > i && !other.used && dist(mid(...arm), mid(...other)) <= 0.9);
    const other = others.find((one) => Math.abs(dist(...one) - dist(...arm)) <= 2 &&
      Math.abs((arm[1][0] - arm[0][0]) * (one[1][0] - one[0][0]) + (arm[1][1] - arm[0][1]) * (one[1][1] - one[0][1])) <= 0.35 * dist(...arm) * dist(...one));
    if (!other) { odd += 1; continue; }
    // The same cross drawn twice is one cross.
    for (const again of [arm, ...others]) again.used = true;
    marks.push({ mark: "cross", at: mid(...arm), size: dist(...arm), arms: [arm, other] });
  }
  // Brackets drawn as a box with its middle painted over.
  for (const [x0, y0, x1, y1] of frames) {
    const cover = covers.find((c) => c[0] > x0 + 2 && c[2] < x1 - 2 && c[1] <= y0 && c[3] >= y1);
    if (!cover) { odd += 1; continue; }
    brackets.push(bracket([[cover[0], y0], [x0, y0], [x0, y1], [cover[0], y1]]), bracket([[cover[2], y0], [x1, y0], [x1, y1], [cover[2], y1]]));
  }

  // 2. Atoms: a symbol in the middle of its shells, or, without shells, an
  // element's symbol among marks.
  const around = [bx0 - 14, by0 - 14, bx1 + 14, by1 + 26];
  const labels = [...owned.filter((b) => b.kind !== "response_space"), ...others.filter((b) => b.kind !== "response_space" && !b.owner && within(b.box, around))].filter((b) => b.box && printed(b));
  const atoms = [], notes = [], style = rings.length ? "shells" : "lewis";
  for (const b of labels) {
    const symbol = printed(b), at = centre(b.box);
    const about = rings.filter((ring) => !ring.atom && dist(ring.at, at) <= Math.max(4, 0.16 * ring.radius)), inside = rings.filter((ring) => dist(ring.at, at) < ring.radius);
    // In a molecule a symbol can stand off the middle of its only shell, clear of the others.
    const shells = about.length ? about : inside.length === 1 && !inside[0].atom && dist(inside[0].at, at) <= 0.5 * inside[0].radius ? inside : [];
    if (/^[A-Z][a-z]?[₂-₈]?$/.test(symbol) && (shells.length || (style === "lewis" && ELEMENTS.test(symbol)))) {
      const atom = { symbol, block: b, at: shells.length ? shells[0].at : at, box: b.box, rings: shells.sort((p, q) => p.radius - q.radius), own: new Map() };
      for (const ring of shells) ring.atom = atom;
      atoms.push(atom);
    } else notes.push(b);
  }
  // Shells round no symbol: round what the nucleus holds ("9p", "9n") or nothing.
  for (const ring of [...rings].sort((p, q) => p.radius - q.radius)) if (!ring.atom) {
    const shells = rings.filter((one) => !one.atom && dist(one.at, ring.at) <= 1).sort((p, q) => p.radius - q.radius);
    const held = notes.filter((b) => dist(centre(b.box), ring.at) <= 0.6 * ring.radius), counted = held.length > 0 && held.every((b) => /^\d{1,3}\s?[pne](?:\s*\d{1,3}\s?[pne])*$/.test(printed(b)));
    if ((held.length && !counted) || (!held.length && shells.length < 2)) continue;
    const [x, y] = ring.at, atom = { at: ring.at, box: [x - 3, y - 3, x + 3, y + 3], rings: shells, own: new Map(), held };
    for (const one of shells) one.atom = atom;
    for (const b of held) notes.splice(notes.indexOf(b), 1);
    atoms.push(atom);
  }
  if (!atoms.length || (style === "lewis" && marks.length < 4)) return null;
  const free = rings.filter(({ atom }) => !atom).length;
  const outer = (atom) => atom.rings.at(-1)?.radius ?? 0;

  // 3. Electrons: on a shell, shared where two outer shells overlap, or, in
  // Lewis style, between two symbols (the marks of a double or triple bond stand
  // in one column) or beside one.
  const bonds = [];
  for (const [i, a] of atoms.entries()) for (const b of atoms.slice(i + 1)) {
    const d = dist(a.at, b.at);
    if (style === "shells" ? d < outer(a) + outer(b) - 2 && d > Math.abs(outer(a) - outer(b)) + 2
      : d <= 45 && !atoms.some((c) => c !== a && c !== b && segDist(c.at, a.at, b.at) < 8)) bonds.push({ ends: [a, b], shared: [] });
  }
  let stray = 0;
  // The marks of a column follow one another, from the line between the symbols.
  const column = (mark, bond) => bond.shared.some(({ at, size }) => dist(at, mark.at) <= 1.4 * (size + mark.size) / 2 + 1.5);
  const line = (mark) => Math.min(...bonds.map(({ ends }) => segDist(mark.at, ends[0].at, ends[1].at)));
  if (style === "lewis" && bonds.length) marks.sort((p, q) => line(p) - line(q));
  for (const mark of marks) {
    if (style === "shells") {
      const near = 0.5 * mark.size + 1.2, inside = (atom) => dist(mark.at, atom.at) <= outer(atom) + near;
      const bond = bonds.filter(({ ends }) => ends.every(inside));
      const on = atoms.flatMap((atom) => atom.rings.map((ring, shell) => ({ atom, shell, off: Math.abs(dist(mark.at, atom.at) - ring.radius) }))).filter(({ off }) => off <= near).sort((p, q) => p.off - q.off);
      if (bond.length === 1) { bond[0].shared.push(mark); mark.on = bond[0]; }
      else if (!bond.length && on.length) { mark.on = on[0].atom; mark.shell = on[0].shell; }
      else stray += 1;
    } else {
      const between = bonds.map((bond) => {
        const [a, b] = bond.ends.map(({ at }) => at), d = dist(a, b), t = ((mark.at[0] - a[0]) * (b[0] - a[0]) + (mark.at[1] - a[1]) * (b[1] - a[1])) / (d * d);
        return { bond, t, off: segDist(mark.at, a, b) };
      }).filter(({ bond, t, off }) => (t > 0.25 && t < 0.75 && off <= 11) || (t > 0.35 && t < 0.65 && off <= 26 && column(mark, bond))).sort((p, q) => p.off - q.off);
      const [near] = atoms.map((atom) => ({ atom, d: pointBox(mark.at, atom.box) })).sort((p, q) => p.d - q.d);
      if (between.length) { between[0].bond.shared.push(mark); mark.on = between[0].bond; }
      else if (near.d <= Math.max(9, 0.6 * (near.atom.box[3] - near.atom.box[1]))) {
        const [dx, dy] = [mark.at[0] - near.atom.at[0], mark.at[1] - near.atom.at[1]];
        mark.on = near.atom;
        mark.side = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? "left" : "right") : dy < 0 ? "top" : "bottom";
      } else stray += 1;
    }
  }
  const placed = marks.length - stray, elements = atoms.every(({ symbol }) => symbol && ELEMENTS.test(symbol));
  if (style === "lewis" ? placed < 4 || !elements || odd > 2
    : (!placed && !(elements && (bonds.length || atoms.some((atom) => atom.rings.length > 1)))) || odd + free + stray > placed + rings.length - free) return null;
  if (odd || free || stray) reasons.add("unread_mark");
  // Lewis neighbours that share nothing are only side by side.
  const shared = bonds.filter((bond) => style === "shells" || bond.shared.length);

  // 4. Order, brackets and charges, names.
  const reach = (atom) => { const r = Math.max(outer(atom), 6); return [atom.at[0] - r, atom.at[1] - r, atom.at[0] + r, atom.at[1] + r]; };
  atoms.sort((p, q) => (Math.abs(p.at[1] - q.at[1]) > 12 ? p.at[1] - q.at[1] : p.at[0] - q.at[0]));
  atoms.forEach((atom, i) => { atom.key = "atom:" + (i + 1); });
  const groups = [];
  for (const atom of atoms) if (!atom.group) {
    const members = [atom];
    atom.group = members;
    for (const one of members) for (const { ends } of shared) if (ends.includes(one)) for (const other of ends) if (!other.group) { other.group = members; members.push(other); }
    groups.push(members);
  }
  const span = (members) => boxOf(members.map(reach).flatMap(([x0, y0, x1, y1]) => [[x0, y0], [x1, y1]]));
  const pairs = [], sorted = brackets.filter(Boolean).filter((one, i, all) => all.findIndex((other) => Math.abs(other.x - one.x) < 1 && Math.abs(other.y0 - one.y0) < 1) === i);
  for (const left of sorted.filter(({ side }) => side > 0)) {
    const right = sorted.filter((one) => one.side < 0 && one.x > left.x && Math.abs(one.y0 - left.y0) <= 2 && !one.used).sort((p, q) => p.x - q.x)[0];
    const members = right && groups.find((all) => { const [x0, , x1] = span(all), y = centre(span(all))[1]; return x0 >= left.x - 3 && x1 <= right.x + 3 && y > left.y0 && y < left.y1; });
    if (!members || members.pair) continue;
    left.used = right.used = true;
    members.pair = [left, right];
    pairs.push({ members, left, right });
  }
  if (sorted.some(({ used }) => !used)) reasons.add("unread_mark");
  const plain = (words) => words.replace(/[⁺⁻²³⁴]/g, (c) => SUPER[c]).replace(/[–−]/g, "-").replace(/\s/g, "");
  // A charge stands at the top right of its brackets, or of its atom.
  const charged = (box) => groups.map((members) => {
    const [, y0, x1] = members.pair ? [0, members.pair[1].y0, members.pair[1].x] : span(members);
    return { members, dx: box[0] - x1, dy: centre(box)[1] - y0 };
  }).filter(({ members, dx, dy }) => dx >= -8 && dx <= 30 && Math.abs(dy) <= (members.pair ? 16 : 24)).sort((p, q) => Math.abs(p.dx) - Math.abs(q.dx))[0]?.members;
  const names = [];
  for (const b of new Set(notes)) {
    const words = printed(b), charge = CHARGE.test(plain(words)) && charged(b.box);
    if (charge && !charge.charge) {
      charge.charge = plain(words).replace(/^([+-])(\d)$/, "$2$1");
      links.push({ role: "charge", key: charge[0].key, block: b });
    } else names.push(b);
  }
  // The space for a charge is drawn where it is printed, beside its brackets.
  const blanks = {}, claims = [];
  for (const b of new Set([...owned.filter(({ kind }) => kind === "response_space"), ...spaces.filter((space) => within(space.box, around) || charged(space.box)?.pair)])) {
    const members = charged(b.box);
    if (!members) { reasons.add("unlinked_label"); continue; }
    links.push({ role: "response", key: members[0].key, block: b });
    claims.push(b);
    (blanks[members[0].key] ??= []).push(b.box.map(r1));
  }
  const whole = groups.map(span), found = names.every((b) => printed(b).length <= 40) && namedBy(names.map((b) => b.box), groups.map((members, i) => (members.pair ? boxOf([[members.pair[0].x, members.pair[0].y0], [members.pair[1].x, members.pair[0].y1]]) : whole[i])));
  if (names.length && !found) reasons.add("unlinked_label");
  names.forEach((b, i) => links.push({ role: "label", key: found ? groups[found[i]][0].key : "", block: b }));
  for (const atom of atoms) for (const b of atom.held ?? [atom.block]) links.push({ role: atom.held ? "nucleus" : "atom", key: atom.key, block: b });
  if (images.some((image) => image.bbox && boxBox(image.bbox, block.box) === 0)) reasons.add("picture");

  const tally = (list) => ["dot", "cross", "circle"].map((mark) => ({ mark, count: list.filter((item) => item.mark === mark).length })).filter(({ count }) => count);
  // A ring close round the symbol with nothing on it is the nucleus, where a
  // wider one follows it.
  const nucleus = (atom) => atom.rings.length > 1 && atom.rings[0].radius <= 13 && !marks.some((mark) => mark.on === atom && mark.shell === 0);
  shared.sort((p, q) => Math.min(...p.ends.map((atom) => atoms.indexOf(atom))) - Math.min(...q.ends.map((atom) => atoms.indexOf(atom))) || Math.max(...p.ends.map((atom) => atoms.indexOf(atom))) - Math.max(...q.ends.map((atom) => atoms.indexOf(atom))));
  shared.forEach((bond, i) => { bond.key = "bond:" + (i + 1); });
  const value = {
    style,
    atoms: atoms.map((atom) => {
      const own = marks.filter((mark) => mark.on === atom), skip = nucleus(atom) ? 1 : 0;
      return { key: atom.key, ...(atom.symbol ? { symbol: atom.symbol } : {}), ...(atom.held?.length ? { holds: atom.held.map(printed).join(" ").replace(/\s+/g, " ") } : {}),
        ...(style === "shells" ? { shells: atom.rings.slice(skip).map((_, i) => tally(own.filter(({ shell }) => shell === i + skip))) }
          : { lone: ["top", "right", "bottom", "left"].flatMap((side) => tally(own.filter((mark) => mark.side === side)).map((entry) => ({ ...entry, side }))) }),
        ...(skip ? { nucleus: true } : {}),
        ...(atom.group.pair && atom.group[0] === atom ? { brackets: true } : {}), ...(atom.group.charge && atom.group[0] === atom ? { charge: atom.group.charge } : {}) };
    }),
    bonds: shared.map(({ key, ends, shared: list }) => ({ key, between: ends.map((atom) => atom.key).sort((p, q) => p.slice(5) - q.slice(5)), shared: tally(list) })),
    ...(reasons.size ? { unrepresented: [{ key: "electrons", reasons: [...reasons] }] } : {}),
    layout: {
      page,
      box: block.box.map(r1),
      atoms: Object.fromEntries(atoms.map((atom) => [atom.key, { box: atom.box.map(r1), at: point(atom.at), ...(atom.rings.length ? { shells: atom.rings.map(({ radius }) => r1(radius)) } : {}) }])),
      marks: marks.filter(({ on }) => on).map(({ mark, at, size, arms: lines, on, shell }) => ({ mark, at: point(at), size: r1(size), on: on.key, ...(shell === undefined ? {} : { shell }),
        ...(lines ? { arms: lines.map(([a, b]) => [point(a), point(b)]) } : {}) })),
      ...(pairs.length ? { brackets: pairs.flatMap(({ left, right }) => [left, right].map(({ points }) => points.map(point))) } : {}),
      ...(Object.keys(blanks).length ? { spaces: blanks } : {}),
    },
  };
  return { value, links, claims, completeness: reasons.size ? "partial" : "complete" };
}
