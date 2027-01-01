// Patterned bars: hatching, dots and the like printed inside a bar or its key
// swatch. A paper lays them as a repeated cell, as that cell's own ink when
// one is enough, or as small pictures; each is cut to the bar by a clip of the
// bar's box. A pattern is known by what repeats, not by how it was printed, so
// that the bars of one series and their swatch agree.
import { drawnPaths } from "./printed-ink.js";
import { placesOf, rowsOf } from "./near.js";
import { penInPoints, subpaths, white, boxOf, centre, dist } from "./drawing-geometry.js";

// A page may hold more ink than a call takes arguments.
const addAll = (list, more) => { for (const one of more) list.push(one); };
const r2 = (v) => Math.round(v * 100) / 100;
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const MARK = 3; // the largest dot or speck, in points

// The lines of one direction, evenly spaced: how they turn (degrees, 0 to 180,
// clockwise on the page), how far apart they stand and a point on one. Else null.
// Lines all dashed alike have their `dash`, and `stagger` where every second one
// starts half a dash on.
function family(lines, dashes = new Map()) {
  const turn = ([p, q]) => ((Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI + 360) % 180, first = turn(lines[0]);
  const near = (v) => Math.abs(((v - first + 270) % 180) - 90) <= 2;
  if (!lines.every((l) => near(turn(l)))) return null;
  const [c, s] = [Math.cos((first * Math.PI) / 180), Math.sin((first * Math.PI) / 180)], off = lines.map(([p]) => p[1] * c - p[0] * s).sort((a, b) => a - b);
  const gaps = off.slice(1).map((v, i) => v - off[i]).filter((v) => v > 0.2), step = gaps.length ? median(gaps) : 0;
  if (step < 0.8 || step > 20 || gaps.filter((v) => Math.abs(v / step - Math.round(v / step)) <= 0.15).length < 0.8 * gaps.length) return null;
  const [on, gap] = dashes.get(lines[0]) ?? [], period = on + gap;
  const dash = period > 0 && lines.every((l) => dashes.get(l)?.[0] === on && dashes.get(l)?.[1] === gap);
  const half = ([p]) => { const t = (((p[0] - lines[0][0][0]) * c + (p[1] - lines[0][0][1]) * s) / period) % 1; return Math.abs(Math.abs(t) - 0.5) <= 0.15; };
  const row = ([p]) => Math.round((p[1] * c - p[0] * s - lines[0][0][1] * c + lines[0][0][0] * s) / step) % 2 !== 0;
  const stagger = dash && lines.some(row) && lines.every((l) => row(l) === half(l));
  return { turn: Math.round(first >= 179 ? 0 : first), step: r2(step), at: lines[0][0].map(r2), ...(dash ? { dash: [r2(on), r2(gap)] } : {}), ...(stagger ? { stagger: true } : {}) };
}

// What a clip holds, as a pattern: lines of one or two directions, or marks
// standing in a cell. cell: its width and height where it was laid as one.
function patternOf(paths, cell) {
  const lines = [], specks = [], dashes = new Map();
  let width = 0;
  for (const path of paths.map(penInPoints)) {
    if (path.paint === "endPath" || !path.bbox || white(path)) continue;
    for (const points of subpaths(path)) {
      const box = boxOf(points), size = Math.max(box[2] - box[0], box[3] - box[1]);
      if (size <= MARK) specks.push({ at: centre(box), box, ...(path.paint === "stroke" && points.length <= 3 && points.length > 1 ? { lean: Math.sign((points[1][0] - points[0][0]) * (points[1][1] - points[0][1])), width: path.lineWidth ?? 0 } : {}), size: Math.max(size, path.paint === "stroke" ? path.lineWidth ?? 0 : 0) });
      else if (path.paint === "stroke" && points.length === 2) { lines.push(points); if (path.dash?.length === 2) dashes.set(points, path.dash); width = Math.max(width, path.lineWidth ?? 0); } else return null;
    }
  }
  if (lines.length && specks.length) return null;
  if (lines.length) {
    const flat = (l) => ((Math.atan2(l[1][1] - l[0][1], l[1][0] - l[0][0]) * 180) / Math.PI + 360) % 180, first = flat(lines[0]);
    const along = (l) => Math.abs(((flat(l) - first + 270) % 180) - 90) <= 2, same = lines.filter(along), rest = lines.filter((l) => !along(l));
    const found = [same, rest].filter((list) => list.length).map((list) => family(list, dashes));
    return found.every(Boolean) ? { lines: found.sort((a, b) => a.turn - b.turn), width: r2(width) } : null;
  }
  // Specks that touch are one mark (a small star drawn stroke by stroke).
  const marks = [], markAt = placesOf(1);
  for (const speck of specks) {
    const mark = markAt.near(speck.at).find((one) => dist(one.at, speck.at) <= 1);
    if (mark) { mark.leans = [...(mark.leans ?? [mark.lean]), speck.lean]; mark.box = boxOf([mark.box.slice(0, 2), mark.box.slice(2), speck.box.slice(0, 2), speck.box.slice(2)]); mark.at = centre(mark.box); } else marks.push(speck);
    markAt.add((mark ?? speck).at, mark ?? speck);
  }
  if (marks.length < 2) return null;
  // Marks laid without a cell repeat along their rows and columns.
  let period = cell;
  if (!period) {
    // The common one of the shortest: a mark cut or doubled at an edge stands off its row.
    const least = (k) => {
      const sorted = [...marks].sort((p, q) => p.at[k] - q.at[k]), row = rowsOf();
      // From the far end back: the nearest further on in the row, and any about as near.
      let low = Infinity, near = [];
      for (const m of sorted.reverse()) {
        const ahead = row.all(m.at[1 - k]);
        for (let i = ahead.length - 1; i >= 0; i--) {
          const gap = ahead[i].at[k] - m.at[k];
          if (gap > 1.25 * low) break;
          if (gap > 1 && Math.abs(ahead[i].at[1 - k] - m.at[1 - k]) <= 0.4) { near.push(gap); low = Math.min(low, gap); }
        }
        row.add(m.at[1 - k], m);
      }
      return near.length ? median(near.filter((v) => v <= 1.25 * low)) : null;
    };
    period = [least(0), least(1)];
    if (period.includes(null)) return null;
  }
  const [x, y] = marks[0].at, dots = [];
  for (const { at } of marks) {
    const own = [(((at[0] - x) % period[0]) + period[0]) % period[0], (((at[1] - y) % period[1]) + period[1]) % period[1]];
    if (!dots.some((other) => [0, 1].every((k) => { const d = Math.abs(other[k] - own[k]); return Math.min(d, period[k] - d) <= 0.5; }))) dots.push(own.map(r2));
  }
  // Two short strokes leaning either way through one place are a cross.
  const cross = marks.filter(({ leans }) => leans?.length === 2 && leans.includes(1) && leans.includes(-1)).length >= 0.8 * marks.length;
  return { dots, cell: period.map(r2), size: r2(median(marks.map(({ size }) => size))), at: [r2(x), r2(y)], ...(cross ? { mark: "cross", width: r2(marks[0].width) } : {}) };
}

// Whether two patterns are one, allowing for how each was printed.
function alike(a, b) {
  const close = (p, q, by) => Math.abs(p - q) <= by * Math.max(p, q);
  if (a.lines && b.lines) return a.lines.length === b.lines.length && a.lines.every((l, i) => Math.abs(((l.turn - b.lines[i].turn + 270) % 180) - 90) <= 4 && close(l.step, b.lines[i].step, 0.15));
  const thick = ({ dots, cell }) => dots.length / (cell[0] * cell[1]);
  return Boolean(a.dots && b.dots) && close(thick(a), thick(b), 0.25) && close(a.size, b.size, 0.35);
}

// The patterns of a page: where each is laid (its clip's box), which of the
// page's patterns it is, and the ink it accounts for.
export function barPatterns({ operations = [], paths: printed = [], unseen = [], images = [] } = {}) {
  const paths = drawnPaths({ paths: printed, unseen });
  const at = new Map(), kinds = [], found = [], areas = [], open = [];
  for (const path of paths) { if (!at.has(path.seqno)) at.set(path.seqno, []); at.get(path.seqno).push(path); }
  const pictures = new Map(images.map((image) => [image.seqno, image]));
  let tile = null;
  // Masks of stripes, each with the plain picture painted through it.
  const striped = (list) => list.some(({ hatch }) => hatch) && list.every(({ hatch, kind }) => hatch || kind === "fillImage");
  const close = (clip) => {
    if (!clip?.box && !(clip?.outline && !clip.ink.length && striped(clip.pictures))) return;
    const box = clip.box ?? clip.outline.bbox;
    let pattern = clip.tile ? clip.tile : clip.ink.length >= 2 ? patternOf(clip.ink) : null;
    // A picture of stripes tells its own hatching.
    const hatch = !pattern && !clip.ink.length && clip.pictures.find((picture) => picture.hatch)?.hatch;
    if (hatch) pattern = { lines: [{ turn: Math.round(hatch.turn), step: r2(hatch.step), at: box.slice(0, 2).map(r2) }], width: r2(hatch.width) };
    // A picture turned on the page is hatching along its rows; what it shows is not in the evidence.
    if (!pattern && !clip.ink.length && clip.pictures.length) {
      const [a, b] = clip.pictures[0].matrix, turn = Math.round(((Math.atan2(b, a) * 180) / Math.PI + 360) % 180);
      if ((turn % 90 > 5 && turn % 90 < 85) || (turn === 90 && clip.pictures.length > 1)) pattern = { lines: [{ turn, step: 4, at: clip.box.slice(0, 2).map(r2) }], width: 0.5, assumed: true };
    }
    if (!pattern) return;
    let kind = kinds.findIndex((one) => alike(one, pattern));
    if (kind < 0) kind = kinds.push(pattern) - 1;
    // An area of any other outline, filled with a picture of stripes ("the shaded region").
    if (!clip.box) areas.push({ path: clip.outline, box, kind, seqnos: clip.seqnos });
    else found.push({ box: clip.box, kind, seqnos: clip.seqnos, last: clip.seqnos.reduce((a, b) => Math.max(a, b), 0) });
  };
  for (const { op, seqno, xStep, yStep, matrix } of operations) {
    const own = at.get(seqno) ?? [], top = open.at(-1);
    if (tile) {
      if (op === "endTile") {
        const holder = open.at(-1), [a, b, c, d] = tile.matrix, cell = [Math.hypot(tile.xStep * a, tile.yStep * c), Math.hypot(tile.xStep * b, tile.yStep * d)];
        if (holder) { holder.tile = Math.min(...cell) > 0.5 ? patternOf(tile.ink, cell) : null; addAll(holder.seqnos, tile.ink.map((path) => path.seqno)); }
        tile = null;
      } else tile.ink.push(...own);
      continue;
    }
    if (op === "beginTile") tile = { matrix, xStep, yStep, ink: [] };
    else if (op.startsWith("clip")) {
      const path = own.find((one) => one.paint === "endPath"), square = path && path.segments.length <= 6 && path.segments.every(([s]) => "MLZ".includes(s));
      // A clip within another shares its ink with it.
      open.push({ box: square ? path.bbox : null, outline: square ? null : path, ink: [], pictures: pictures.has(seqno) ? [pictures.get(seqno)] : [], seqnos: pictures.has(seqno) ? [seqno] : [] });
    } else if (op === "popClip") {
      const clip = open.pop(), under = open.at(-1);
      close(clip);
      if (under) { addAll(under.ink, clip.ink); addAll(under.pictures, clip.pictures); addAll(under.seqnos, clip.seqnos); under.tile ??= clip.tile; }
    } else if (top) {
      if (own.length) { top.ink.push(...own); top.seqnos.push(...own.map((path) => path.seqno)); }
      if (pictures.has(seqno)) { top.pictures.push(pictures.get(seqno)); top.seqnos.push(seqno); }
    }
  }
  return { kinds, found, areas };
}

// The pattern laid in a bar of this box, or undefined.
export const patternIn = (patterns, box) => patterns?.found.findLast((one) => one.box.every((v, k) => Math.abs(v - box[k]) <= 1));

// Marks drawn one by one in a box, with no clip round them (rows of crosses), as
// one of the page's patterns, added to them when new. Null when there are too few.
export function markedIn(patterns, [x0, y0, x1, y1], paths) {
  if (!patterns) return null;
  const small = paths.filter(({ bbox, paint }) => bbox && paint !== "endPath" && x0 - 1.5 <= bbox[0] && y0 - 1.5 <= bbox[1] && bbox[2] <= x1 + 1.5 && bbox[3] <= y1 + 1.5 && Math.max(bbox[2] - bbox[0], bbox[3] - bbox[1]) <= MARK);
  const pattern = small.length >= 4 ? patternOf(small) : null;
  if (!pattern?.dots) return null;
  let kind = patterns.kinds.findIndex((one) => alike(one, pattern) || (one.dots && Math.abs(one.size - pattern.size) <= 0.2 && one.cell.every((v, k) => Math.abs(v - pattern.cell[k]) <= 0.1 * v)));
  if (kind < 0) kind = patterns.kinds.push(pattern) - 1;
  // Marks cut at a bar's end stand off their rows: the plainest reading is the pattern.
  else if (pattern.dots.length < (patterns.kinds[kind].dots?.length ?? 0)) patterns.kinds[kind] = pattern;
  return { fill: "pattern:" + kind, over: Math.max(...small.map((path) => path.seqno)), paths: small };
}
