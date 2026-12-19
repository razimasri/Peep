// A radical sign drawn as strokes (a hook, a steep rising stroke, then the
// overbar) over printed characters is text: "√" before the radicand, whose
// characters are marked `radical`. Its strokes leave the artwork; other
// strokes sharing a path with it (a fraction bar) stay.

// Stroked paths of straight lines, as page-space subpaths.
function polylines(path) {
  if (path.paint !== "stroke" || !path.segments?.length) return null;
  const [a, b, c, d, e, f] = path.matrix ?? [1, 0, 0, 1, 0, 0],
    point = (x, y) => [a * x + c * y + e, b * x + d * y + f],
    subpaths = [];
  for (const [op, ...values] of path.segments) {
    if (op === "M") subpaths.push({ path, start: subpaths.length, points: [point(values[0], values[1])], segments: [] });
    else if (op === "L" && subpaths.length) subpaths.at(-1).points.push(point(values[0], values[1]));
    else return null;
    subpaths.at(-1).segments.push([op, ...values]);
  }
  return subpaths;
}

const near = (p, q, tolerance = 1) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= tolerance;

export function readRadicals(evidence) {
  const raw = evidence.pageText?.raw;
  if (!raw) return;
  const pieces = evidence.paths.flatMap((path) => polylines(path) ?? []),
    read = new Set();
  for (const piece of pieces) {
    const points = piece.points;
    if (points.length < 3 || read.has(piece)) continue;
    const [foot, top, end] = points.slice(-3),
      rise = [top[0] - foot[0], foot[1] - top[1]];
    // Steep rising stroke, then the overbar running right.
    if (!(rise[0] > 0 && rise[1] >= rise[0] * 2 && Math.abs(end[1] - top[1]) <= 0.2 && end[0] - top[0] >= 2)) continue;
    const bar = { x0: top[0], x1: end[0], y: top[1] }, height = foot[1] - top[1];
    // The radicand: ink under the overbar, above the foot, on one line.
    let radicand = null, key = null;
    for (const [line, chars] of Object.entries(raw)) {
      const under = chars.filter((char) => {
        const middle = (char.bbox[0] + char.bbox[2]) / 2;
        return char.c.trim() && foot[0] < middle && middle <= bar.x1 &&
          char.bbox[1] >= bar.y - 1 && char.bbox[3] <= foot[1] + height * 0.3;
      });
      if (under.length) {
        if (radicand) { radicand = null; break; }
        radicand = under;
        key = line;
      }
    }
    if (!radicand) continue;
    // The hook: up to two strokes chained back from the foot.
    const hook = [];
    let joint = foot;
    for (let step = 0; step < 2; step++) {
      const next = pieces.find((other) =>
        other !== piece && !hook.includes(other) && !read.has(other) &&
        near(other.points.at(-1), joint) && other.points.every(([x, y]) => x <= foot[0] + 0.5 && y >= top[1]));
      if (!next) break;
      hook.push(next);
      joint = next.points[0];
    }
    for (const part of [piece, ...hook]) read.add(part);
    const chars = raw[key],
      size = Math.max(...radicand.map((char) => char.size)),
      main = radicand.reduce((p, q) => (q.size > p.size ? q : p)),
      left = Math.min(foot[0], ...hook.flatMap((part) => part.points.map(([x]) => x))),
      bbox = [left, top[1], foot[0], foot[1]],
      sign = { c: "√", origin: [left, main.origin[1]], bbox, font: "drawn outline", size };
    for (const char of radicand) char.radical = true;
    chars.splice(chars.indexOf(radicand[0]), 0, sign);
    const line = evidence.pageText.lines[key];
    if (line) {
      line.spans = [...line.spans, { text: "√", font: "drawn outline", font_id: "drawn", flags: 0, size, origin: sign.origin, bbox, drawn: true }]
        .sort((p, q) => p.bbox[0] - q.bbox[0]);
      line.text = line.spans.map((span) => span.text).join("").trim();
      line.bbox = [Math.min(line.bbox[0], left), Math.min(line.bbox[1], top[1]), line.bbox[2], line.bbox[3]];
    }
  }
  if (!read.size) return;
  // Drop read strokes; a path keeps any strokes that were not read.
  const byPath = new Map();
  for (const piece of pieces) {
    if (!byPath.has(piece.path)) byPath.set(piece.path, []);
    byPath.get(piece.path).push(piece);
  }
  evidence.paths = evidence.paths.flatMap((path) => {
    const parts = byPath.get(path);
    if (!parts?.some((part) => read.has(part))) return [path];
    const kept = parts.filter((part) => !read.has(part));
    if (!kept.length) return [];
    const xs = kept.flatMap((part) => part.points.map(([x]) => x)),
      ys = kept.flatMap((part) => part.points.map(([, y]) => y));
    const bbox = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
      clip = path.visibleBox;
    return [{
      ...path,
      segments: kept.flatMap((part) => part.segments),
      bbox,
      // What stays visible is the kept strokes within the old clip.
      ...(clip ? { visibleBox: [Math.max(bbox[0], clip[0]), Math.max(bbox[1], clip[1]), Math.min(bbox[2], clip[2]), Math.min(bbox[3], clip[3])] } : {}),
    }];
  });
}
