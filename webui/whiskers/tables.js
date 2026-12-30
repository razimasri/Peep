// Adapted from pdfplumber 0.11.10 table.py and utils/{clustering,geometry,text}.py.
// See ../pdfplumber-LICENSE.txt. Input is positional evidence, not PDF content.
import { white } from "./drawing-geometry.js";
const compare = (a, b) => a[0] - b[0] || a[1] - b[1];
const key = (x, y) => x + "," + y;
const corners = ([x, y, r, b]) => [key(x, y), key(x, b), key(r, y), key(r, b)];
const edge = (orientation, x0, top, x1, bottom, type) => ({ orientation, x0, top, x1, bottom, type });
const bounds = objects => objects.reduce(([x, y, r, b], o) => [
  Math.min(x, o.x0), Math.min(y, o.top), Math.max(r, o.x1), Math.max(b, o.bottom),
], [Infinity, Infinity, -Infinity, -Infinity]);
const overlap = (a, b) => Math.min(a[2], b[2]) >= Math.max(a[0], b[0]) &&
  Math.min(a[3], b[3]) >= Math.max(a[1], b[1]);

function cluster(items, value, tolerance) {
  const groups = [];
  let previous = -Infinity;
  for (const item of [...items].sort((a, b) => value(a) - value(b))) {
    const current = value(item);
    if (current > previous + tolerance) groups.push([]);
    groups.at(-1).push(item);
    previous = current;
  }
  return groups;
}

function wordEdges(words, orientation, threshold) {
  if (orientation === "h") {
    const rows = cluster(words, w => w.top, 1).filter(group => group.length >= threshold).map(bounds);
    if (!rows.length) return [];
    const x = Math.min(...rows.map(r => r[0]));
    const r = Math.max(...rows.map(r => r[2]));
    return rows.flatMap(([, top, , bottom]) => [edge("h", x, top, r, top), edge("h", x, bottom, r, bottom)]);
  }
  const groups = [w => w.x0, w => w.x1, w => (w.x0 + w.x1) / 2]
    .flatMap(value => cluster(words, value, 1)).sort((a, b) => b.length - a.length);
  const boxes = [];
  for (const group of groups) {
    if (group.length < threshold) break;
    const box = bounds(group);
    if (!boxes.some(other => overlap(box, other))) boxes.push(box);
  }
  if (!boxes.length) return [];
  boxes.sort(compare);
  const top = Math.min(...boxes.map(b => b[1]));
  const bottom = Math.max(...boxes.map(b => b[3]));
  const right = Math.max(...boxes.map(b => b[2]));
  return [...boxes.map(b => b[0]), right].map(x => edge("v", x, top, x, bottom));
}

function merge(edges, orientation, snap, join) {
  const [axis, other, start, end] = orientation === "h" ?
    ["top", "bottom", "x0", "x1"] : ["x0", "x1", "top", "bottom"];
  // Edges snap together only when they overlap (or nearly meet, within
  // `join`) along their length and the group spans at most `snap` across.
  // Snapping by position alone chains through dense hatching (lines 2 pt
  // apart), so every rule on the page, however far away, was averaged to one
  // position; a chain within one region still drags its lines together.
  const snapped = [];
  let open = [];
  for (const e of [...edges].sort((a, b) => a[axis] - b[axis])) {
    open = open.filter(group => e[axis] - group.first <= snap);
    // Every open group the edge overlaps becomes one with it.
    const [group, ...more] = open.filter(group => group.edges.some(other =>
      e[start] <= other[end] + join && other[start] <= e[end] + join));
    if (group) {
      group.edges.push(e, ...more.flatMap(other => other.edges));
      for (const other of more) other.edges = [];
      open = open.filter(other => !more.includes(other));
    } else {
      const created = { first: e[axis], edges: [e] };
      open.push(created);
      snapped.push(created);
    }
  }
  const placed = snapped.filter(({ edges: group }) => group.length).flatMap(({ edges: group }) => {
    const position = group.reduce((sum, e) => sum + e[axis], 0) / group.length;
    return group.map(e => ({ ...e, [axis]: position, [other]: e[other] + position - e[axis] }));
  });
  return cluster(placed, e => e[axis], 0).flatMap(group => {
    const joined = [];
    for (const e of group.sort((a, b) => a[start] - b[start])) {
      const last = joined.at(-1);
      if (!last || e[start] > last[end] + join) joined.push(e);
      else last[end] = Math.max(last[end], e[end]);
    }
    return joined;
  });
}

function intersectionsToCells(horizontal, vertical, xTolerance, yTolerance) {
  const points = new Map();
  // An edge is known by its coordinates, written out once for each edge.
  const name = e => JSON.stringify([e.x0, e.top, e.x1, e.bottom]);
  const hNames = horizontal.map(name);
  for (const v of vertical) {
    const vName = name(v);
    for (let index = 0; index < horizontal.length; index += 1) {
      const h = horizontal[index], x = v.x0, y = h.top;
      if (y < v.top - yTolerance || y > v.bottom + yTolerance ||
          x < h.x0 - xTolerance || x > h.x1 + xTolerance) continue;
      const id = key(x, y);
      if (!points.has(id)) points.set(id, { x, y, v: new Set(), h: new Set() });
      const point = points.get(id);
      point.v.add(vName);
      point.h.add(hNames[index]);
    }
  }
  const connects = (a, b, axis) => {
    for (const id of a[axis]) if (b[axis].has(id)) return true;
    return false;
  };
  const sorted = [...points.values()].sort((a, b) => a.x - b.x || a.y - b.y);
  // The points of each row and column, in the sorted order, so a corner is
  // compared with its own row and column and not with every point.
  const rows = new Map(), columns = new Map();
  for (const p of sorted) {
    (rows.get(p.y) ?? rows.set(p.y, []).get(p.y)).push(p);
    (columns.get(p.x) ?? columns.set(p.x, []).get(p.x)).push(p);
  }
  const cells = [];
  for (const p of sorted) {
    const right = rows.get(p.y).filter(q => q.x > p.x && connects(p, q, "h"));
    const below = columns.get(p.x).filter(q => q.y > p.y && connects(p, q, "v"));
    search: for (const b of below) {
      for (const r of right) {
        const br = points.get(key(r.x, b.y));
        if (br && connects(br, r, "v") && connects(br, b, "h")) {
          cells.push([p.x, p.y, r.x, b.y]);
          break search;
        }
      }
    }
  }
  return { points, cells };
}

function groupCells(cells) {
  let remaining = [...cells];
  const groups = [];
  while (remaining.length) {
    const current = [remaining.shift()];
    const touching = new Set(corners(current[0]));
    let count;
    do {
      count = current.length;
      remaining = remaining.filter(cell => {
        const vertices = corners(cell);
        if (!vertices.some(p => touching.has(p))) return true;
        current.push(cell);
        vertices.forEach(p => touching.add(p));
        return false;
      });
    } while (current.length > count);
    if (current.length > 1) groups.push(current);
  }
  const firstCorner = group => group.map(c => [c[1], c[0]]).sort(compare)[0];
  return groups.sort((a, b) => compare(firstCorner(a), firstCorner(b)));
}

function cellGroups(cells, axis) {
  const other = 1 - axis;
  const positions = [...new Set(cells.map(c => c[axis]))].sort((a, b) => a - b);
  return cluster(cells, c => c[other], 0).map(group => {
    const index = new Map(group.map(c => [c[axis], c]));
    return { cells: positions.map(p => index.get(p) ?? null), bbox: cellBounds(group) };
  });
}

const cellBounds = cells => bounds(cells.map(([x0, top, x1, bottom]) => ({ x0, top, x1, bottom })));
const inside = (c, [x, y, r, b]) => {
  const midX = (c.x0 + c.x1) / 2, midY = (c.top + c.bottom) / 2;
  return x <= midX && midX < r && y <= midY && midY < b;
};

const NARROW_SPACE = /^[\u2009\u200a\u202f]$/;

function textRows(chars, xTolerance, yTolerance) {
  return cluster(chars, c => c.top, yTolerance).map(line => {
    const words = [];
    let word = [];
    let prior;
    const end = () => {
      while (word.length && NARROW_SPACE.test(word.at(-1).text)) word.pop();
      if (word.length) words.push(word);
    };
    for (const c of line.sort((a, b) => a.x0 - b.x0)) {
      // A narrow space (digit group "20 000") stays inside its word as printed.
      const narrow = NARROW_SPACE.test(c.text);
      if ((!c.text.trim() && !narrow) || (prior && (c.x0 < prior.x0 || c.x0 > prior.x1 + xTolerance))) {
        end();
        word = [];
      }
      if (c.text.trim() || (narrow && word.length)) word.push(c);
      prior = c;
    }
    end();
    return words;
  });
}

export function findTables({ edges, chars, width, height }, settings = {}) {
  for (const [name, value] of Object.entries(settings)) {
    if ((name.includes("tolerance") || name.startsWith("edge_min_length") || name.startsWith("min_words_")) &&
        (!Number.isFinite(value) || value < 0)) throw new Error("Invalid table setting: " + name);
  }
  const tolerance = (name, axis) => settings[name + "_" + axis + "_tolerance"] ?? settings[name + "_tolerance"] ?? 3;
  const xText = settings.text_x_tolerance ?? settings.text_tolerance ?? 3;
  const yText = settings.text_y_tolerance ?? settings.text_tolerance ?? 3;
  const words = ["horizontal", "vertical"].some(axis => settings[axis + "_strategy"] === "text") ?
    textRows(chars, xText, yText).flat().map(word => {
      const [x0, top, x1, bottom] = bounds(word);
      return { x0, top, x1, bottom };
    }) : [];
  function axisEdges(axis, orientation, along, across) {
    const strategy = settings[axis + "_strategy"] ?? "lines";
    const explicit = settings["explicit_" + axis + "_lines"] ?? [];
    const length = e => orientation === "h" ? e.x1 - e.x0 : e.bottom - e.top;
    let base;
    switch (strategy) {
      case "lines":
      case "lines_strict":
        base = edges.filter(e => e.orientation === orientation && length(e) >= (settings.edge_min_length_prefilter ?? 1) &&
          (strategy === "lines" || e.type === "line"));
        break;
      case "text":
        base = wordEdges(words, orientation, settings["min_words_" + axis] ?? (orientation === "h" ? 1 : 3));
        break;
      case "explicit":
        if (explicit.length < 2) throw new Error("Explicit strategy requires two or more lines");
        base = [];
        break;
      default: throw new Error("Unknown table strategy: " + strategy);
    }
    const extras = explicit.map(item => typeof item !== "number" ? item :
      orientation === "h" ? edge("h", 0, item, width, item) : edge("v", item, 0, item, height));
    return merge([...base, ...extras.filter(e => e.orientation === orientation)], orientation,
      tolerance("snap", across), tolerance("join", along)).filter(e => length(e) >= (settings.edge_min_length ?? 3));
  }
  const horizontal = axisEdges("horizontal", "h", "x", "y");
  const vertical = axisEdges("vertical", "v", "y", "x");
  const { points, cells } = intersectionsToCells(horizontal, vertical, tolerance("intersection", "x"), tolerance("intersection", "y"));
  const tables = groupCells(cells).map(cells => {
    const rows = cellGroups(cells, 0);
    const columns = cellGroups(cells, 1);
    const values = rows.map(row => row.cells.map(cell => cell === null ? null :
      textRows(chars.filter(c => inside(c, cell)), xText, yText)
        .map(words => words.map(word => word.map(c => c.text).join("")).join(" ")).join("\n")));
    return { cells, bbox: cellBounds(cells), rows, columns, cell_boxes: rows.map(row => row.cells), values };
  // Lines boxing a single label (arrows either side of "Y") are not a table:
  // a table relates at least two values.
  }).filter(table => table.values.flat().filter(value => value?.trim()).length >= 2);
  return { edges: [...horizontal, ...vertical], intersections: [...points.values()].map(p => [p.x, p.y]), cells, tables };
}

function subpaths(segments) {
  const paths = [];
  let points;
  for (const segment of segments) {
    if (segment[0] === "M") {
      points = [];
      paths.push(points);
    }
    if (!points) return [];
    points.push(segment[0] === "Z" ? points[0] : segment.slice(-2));
  }
  return paths;
}

const point = ([x, y], [a, b, c, d, e, f]) => [a * x + c * y + e, b * x + d * y + f];

// Edges cover only what the clips leave showing (as in layout drawings): a
// hatch clipped to a small shape or a page-edge strip must not reach across
// the page, and wholly hidden paint has none. The clip is widened by half the
// line width, since a line centred on the clip's edge still shows.
function pathEdges(path) {
  if (path.paint === "endPath" || path.visibleBox === null) return [];
  const clip = path.visibleBox, [a, b, c, d] = path.matrix,
    pad = (path.lineWidth ?? 0) * Math.sqrt(Math.abs(a * d - b * c)) / 2;
  const visible = e => {
    if (!clip) return e;
    const [lo, hi] = e.orientation === "h" ? ["x0", "x1"] : ["top", "bottom"],
      [from, to] = e.orientation === "h" ? [clip[0], clip[2]] : [clip[1], clip[3]];
    const start = Math.max(e[lo], from - pad), end = Math.min(e[hi], to + pad);
    return end < start ? null : { ...e, [lo]: start, [hi]: end };
  };
  return subpathEdges(path).map(visible).filter(Boolean);
}

function subpathEdges(path) {
  const paths = subpaths(path.segments);
  return paths.flatMap(points => {
    const placed = points.map(p => point(p, path.matrix));
    const closed = placed.length > 1 && placed[0].every((v, i) => v === placed.at(-1)[i]);
    const straight = paths.length === 1 && path.segments.length === 2 && path.segments[1][0] === "L";
    const segments = placed.slice(1).map((p, i) => [placed[i], p]);
    const aligned = ([a, b]) => Math.abs(a[0] - b[0]) <= 1e-5 || Math.abs(a[1] - b[1]) <= 1e-5;
    const rectangle = closed && segments.length === 4 && segments.every(aligned);
    return segments.filter(aligned).map(([[x, y], [r, b]]) => edge(
      Math.abs(y - b) <= 1e-5 ? "h" : "v", Math.min(x, r), Math.min(y, b),
      Math.max(x, r), Math.max(y, b), straight ? "line" : rectangle ? "rect_edge" : "curve_edge",
    ));
  });
}

// A rule painted as an image: a raster (a one-pixel mask in the typesetter
// that prints them, 9231 2018-19) stretched to a strip at most 2 pt thick and
// at least five times as long as that. Its box, or null. Dotted answer-line
// tiles (rasterAnswerLines) are shorter than 5 pt; pictures are thicker.
// The same typesetter paints the joins of its rules as squares of that
// thickness, which are thin but not long (`long: false`).
export function ruleImage(image, long = true) {
  const box = image.visibleBox === undefined ? image.bbox : image.visibleBox;
  if (!box || image.kind === "clipImageMask") return null;
  const thin = Math.min(box[2] - box[0], box[3] - box[1]),
    length = Math.max(box[2] - box[0], box[3] - box[1]);
  return thin > 0 && thin <= 2 && (!long || length >= 5 * Math.max(thin, 1)) ? box : null;
}

// A painted rule image is a line along its middle.
function imageEdge(image) {
  const box = ruleImage(image);
  if (!box) return null;
  const [x0, top, x1, bottom] = box;
  return x1 - x0 >= bottom - top
    ? edge("h", x0, (top + bottom) / 2, x1, (top + bottom) / 2, "line")
    : edge("v", (x0 + x1) / 2, top, (x0 + x1) / 2, bottom, "line");
}

/** @param {import("./evidence.js").PageEvidence} evidence */
export function tableInputs(evidence) {
  const chars = [];
  const raw = Object.values(evidence.pageText?.raw ?? {}).flat();
  // A drawn glyph the page text could not match to one drawing (another font
  // record, or drawn twice over itself) keeps no box; the page text's
  // character of the same text at the same origin (to 0.01 pt) gives one of
  // them its box, each page-text character once.
  const at = (text, [x, y]) => text + "," + Math.round(x * 100) + "," + Math.round(y * 100);
  const laid = new Map(raw.filter(char => char.origin && char.bbox).map(char => [at(char.decoded ?? char.c, char.origin), char.bbox]));
  for (const run of evidence.textRuns) {
    for (const glyph of run.glyphs) {
      // An empty reading continues a ligature already emitted by its first glyph.
      const text = glyph.unread ?? glyph.reading ?? glyph.text;
      const key = !glyph.bbox && text && glyph.origin ? at(text, glyph.origin) : null;
      const box = glyph.bbox ?? (key ? laid.get(key) : null);
      if (key) laid.delete(key);
      if (!text || !box) continue;
      const [x0, top, x1, bottom] = box;
      chars.push({ text, x0, top, x1, bottom });
    }
  }
  // Narrow spaces the page text found between glyphs (digit groups) but no
  // glyph drew; a drawn one is already among the glyphs.
  const drawn = new Set(chars.map(c => c.text + "," + Math.round(c.x0 * 10) + "," + Math.round(c.top)));
  for (const char of raw) {
    const text = char.decoded ?? char.c;
    if (!NARROW_SPACE.test(text) || !char.bbox) continue;
    const [x0, top, x1, bottom] = char.bbox;
    if (!drawn.has(text + "," + Math.round(x0 * 10) + "," + Math.round(top))) chars.push({ text, x0, top, x1, bottom });
  }
  const edges = [...evidence.paths.flatMap(pathEdges), ...(evidence.images ?? []).map(imageEdge).filter(Boolean)];
  return { edges, chars, width: evidence.width, height: evidence.height };
}

// Ink inside a ruled table that is not its ruling: a raster, a curve, or a
// segment off every cell edge (a drawing, a structure, an answer box). Rules,
// borders and cell shading lie on cell edges, as do rules painted as images
// (ruleImage). Only paints within the table count.
export function tableInk(cellBoxes, paths, images = []) {
  const cells = cellBoxes.flat().filter(Boolean);
  if (!cells.length) return false;
  const [left, top, right, bottom] = cellBounds(cells),
    xs = cells.flatMap(cell => [cell[0], cell[2]]),
    ys = cells.flatMap(cell => [cell[1], cell[3]]);
  const inTable = box => left - 1.5 <= box[0] && box[2] <= right + 1.5 && top - 1.5 <= box[1] && box[3] <= bottom + 1.5;
  const onEdge = (values, value) => values.some(edge => Math.abs(edge - value) <= 1.5);
  // A thin image along a cell edge is ruling (ruleImage, joins included).
  const ruling = image => {
    const box = ruleImage(image, false);
    if (!box) return false;
    const wide = box[2] - box[0] >= box[3] - box[1], tall = box[3] - box[1] >= box[2] - box[0];
    return (wide && onEdge(ys, (box[1] + box[3]) / 2)) || (tall && onEdge(xs, (box[0] + box[2]) / 2));
  };
  if (images.some(image => image.bbox && inTable(image.bbox) && !ruling(image))) return true;
  return paths.some(path => {
    // A white patch, as behind a minus sign, shows nothing.
    if (!path.bbox || !path.segments || path.paint === "endPath" || !inTable(path.bbox) || (path.paint === "fill" && white(path))) return false;
    if (path.segments.some(segment => segment[0] === "C" || segment[0] === "Q")) return true;
    return subpaths(path.segments).some(points => {
      const placed = points.map(p => point(p, path.matrix));
      return placed.slice(1).some(([x, y], index) => {
        const [x0, y0] = placed[index];
        if (Math.abs(x - x0) <= 0.5 && Math.abs(y - y0) <= 0.5) return false;
        if (Math.abs(y - y0) <= 0.5) return !onEdge(ys, y);
        if (Math.abs(x - x0) <= 0.5) return !onEdge(xs, x);
        return true;
      });
    });
  });
}
// Whether a curve or slanted line runs through the cells and out of the table:
// the ruling is then a graph's axes and guides.
export function crossedByCurve([left, top, right, bottom], paths) {
  return paths.some(path => {
    if (!path.bbox || !path.segments || path.paint === "endPath" || (path.paint === "fill" && white(path))) return false;
    const [x0, y0, x1, y1] = path.bbox;
    if (Math.min(x1, right) - Math.max(x0, left) < 6 || Math.min(y1, bottom) - Math.max(y0, top) < 6 ||
        (x0 >= left - 3 && y0 >= top - 3 && x1 <= right + 3 && y1 <= bottom + 3)) return false;
    return path.segments.some(segment => segment[0] === "C" || segment[0] === "Q") || subpaths(path.segments).some(points =>
      points.slice(1).some(([x, y], index) => Math.abs(x - points[index][0]) > 6 && Math.abs(y - points[index][1]) > 6));
  });
}
