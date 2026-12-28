import { union } from "./geometry.js";
import { bracketSides, braceExtension } from "./brackets.js";
import { splitOffsetDigits } from "./typography.js";

// Adapt PDF.js's own text-content line boundaries and font metrics. No
// per-character boxes are invented from proportional string interpolation.
export function pageText(evidence, registry) {
  const lines = [],
    raw = new Map(),
    missing = new Set();
  let spans = [];
  function flush() {
    if (!spans.length) return;
    const text = spans
      .map((span) => span.text)
      .join("")
      .trim();
    if (text) {
      const box = union(spans.map((span) => span.bbox));
      const direction = spans[0].direction;
      const line = { text, bbox: box, direction, spans };
      const glyphs = evidence.textRuns.flatMap((run) =>
        run.glyphs
          .filter(
            (g) =>
              g.text !== null &&
              g.bbox &&
              spans.some((span) => span.font_id === run.font) &&
              g.origin[0] >= box[0] - 0.1 &&
              g.origin[0] <= box[2] + 0.1 &&
              g.origin[1] >= box[1] - 0.1 &&
              g.origin[1] <= box[3] + 0.1,
          )
          .map((g) => ({
            c: g.text,
            bbox: g.bbox,
            origin: g.origin,
            font: evidence.fonts[run.font]?.name ?? run.font,
            size: run.size,
          })),
      );
      const complete =
        glyphs
          .map((g) => g.c)
          .join("")
          .replace(/\s+/g, "") ===
        spans
          .map((span) => span.text)
          .join("")
          .replace(/\s+/g, "");
      if (!complete)
        missing.add(
          "Some logical text lines lack an exact observed glyph association",
        );
      for (const fragment of splitOffsetDigits(line, complete ? glyphs : [])) {
        lines.push(fragment);
        raw.set(
          fragment,
          complete
            ? glyphs.filter(
                (g) =>
                  (g.bbox ? (g.bbox[0] + g.bbox[2]) / 2 : g.origin[0]) >= fragment.bbox[0] - 0.1 &&
                  (g.bbox ? (g.bbox[0] + g.bbox[2]) / 2 : g.origin[0]) <= fragment.bbox[2] + 0.1,
              )
            : [],
        );
      }
    }
    spans = [];
  }
  for (const item of evidence.textContent.items) {
    if (typeof item.str !== "string") continue;
    if (!item.str) {
      if (item.hasEOL) flush();
      continue;
    }
    const font = evidence.textContent.styles[item.fontName];
    if (font?.vertical || item.dir === "ttb") {
      flush();
      missing.add("Vertical text line normalization");
      continue;
    }
    const transform = item.pageTransform;
    if (!transform) {
      missing.add("Missing text-content page transformation");
      continue;
    }
    const size = Math.hypot(transform[2], transform[3]);
    const baselineScale = Math.hypot(transform[0], transform[1]);
    if (!size || !baselineScale) continue;
    const direction = [
      transform[0] / baselineScale,
      transform[1] / baselineScale,
    ];
    if (!Number.isFinite(font?.ascent) || !Number.isFinite(font?.descent)) {
      missing.add("Missing font ascent/descent for logical text bounds");
      continue;
    }
    const width = item.width * evidence.userUnit;
    const baseline = transform.slice(4);
    const topOffset = [transform[2] * font.ascent, transform[3] * font.ascent];
    const bottomOffset = [
      transform[2] * font.descent,
      transform[3] * font.descent,
    ];
    const points = [topOffset, bottomOffset].flatMap(([x, y]) => [
      [baseline[0] + x, baseline[1] + y],
      [
        baseline[0] + x + direction[0] * width,
        baseline[1] + y + direction[1] * width,
      ],
    ]);
    const box = union(points.map(([x, y]) => [x, y, x, y]));
    const descriptor = evidence.fonts[item.fontName];
    const name = descriptor?.name ?? item.fontName;
    const span = {
      text: item.str,
      font: name,
      font_id: item.fontName,
      size,
      origin: baseline,
      bbox: box,
      bbox_kind: "font-metrics",
      flags: (descriptor?.italic ? 2 : 0) | (descriptor?.bold ? 16 : 0),
      text_matrix: transform.slice(0, 4),
      direction,
    };
    const decoded = registry.normalise(item.str, name);
    if (decoded !== item.str) span.decoded_text = decoded;
    const measuredRuns = evidence.textRuns.filter(
      (run) =>
        run.font === item.fontName &&
        run.glyphs.length &&
        run.glyphs.every((glyph) => glyph.text !== null) &&
        run.glyphs.map((glyph) => glyph.text).join("") === item.str &&
        Math.hypot(
          run.glyphs[0].origin[0] - baseline[0],
          run.glyphs[0].origin[1] - baseline[1],
        ) < 0.1,
    );
    if (measuredRuns.length === 1) {
      if (measuredRuns[0].fixed_pitch)
        span.fixed_pitch = measuredRuns[0].fixed_pitch;
      if (measuredRuns[0].style_ranges)
        span.style_ranges = measuredRuns[0].style_ranges;
    }
    if (spans.length) {
      const previous = spans.at(-1);
      const dot =
        previous.direction[0] * direction[0] +
        previous.direction[1] * direction[1];
      const normal = [-direction[1], direction[0]];
      const interval = (bounds) => {
        const values = [
          [bounds[0], bounds[1]],
          [bounds[2], bounds[1]],
          [bounds[2], bounds[3]],
          [bounds[0], bounds[3]],
        ].map(([x, y]) => x * normal[0] + y * normal[1]);
        return [Math.min(...values), Math.max(...values)];
      };
      const a = interval(previous.bbox),
        b = interval(span.bbox);
      // hasEOL is not emitted at every independent text-object boundary.
      // Split physically disjoint bands/orientations, retaining overlapping
      // superscript/subscript spans on their surrounding line.
      if (dot < 0.999 || Math.min(a[1], b[1]) < Math.max(a[0], b[0])) flush();
    }
    spans.push(span);
    if (item.hasEOL) flush();
  }
  flush();
  lines.sort(
    (a, b) =>
      Math.round(a.bbox[1] / 3) - Math.round(b.bbox[1] / 3) ||
      a.bbox[0] - b.bbox[0],
  );
  const entries = lines.map((line, index) => [String(index + 1), line]);
  return {
    width: evidence.width,
    height: evidence.height,
    rotation: evidence.rotation,
    printed_label: evidence.printed_label ?? null,
    lines: Object.fromEntries(entries),
    raw: Object.fromEntries(
      entries.map(([key, line]) => [
        key,
        raw
          .get(line)
          .map((glyph) => ({
            ...glyph,
            c: registry.normalise(glyph.c, glyph.font),
          })),
      ]),
    ),
    missing: [...missing],
  };
}

// Formula editors (MathType, MathMagic) write each font run of a formula as
// its own text object, and MuPDF returns a line per object: "6 0 10²³" and
// ". ×" on one baseline with the second's glyphs in the first's gaps, the
// subscripts of "C H Cl g" as lines of their own, a script drawn before its
// base ("ₓP"). Lines that share a baseline and size, whose glyphs fill each
// other's gaps without colliding, are one line; a line touching such a row
// continues it; a smaller line raised or lowered just after a base glyph is
// that glyph's script. A line reads left to right by glyph position; glyphs
// stacked over each other (prescripts, a fraction drawn in one line, an
// accent) keep their drawn order. Gaps without that evidence never join.
const blank = (c) => !c.trim();
// A word of three or more lower-case letters other than a function name:
// prose, which the layouts split from the formulas beside it themselves.
const prose = (text) =>
  (text.match(/\p{Ll}{3,}/gu) ?? []).some((word) => !/^(?:sin|cos|tan|sec|csc|cot|cosec|sinh|cosh|tanh|log|exp|lim|max|min|arg|det)$/.test(word));
const width = (g) => g.x1 - g.x0;
// The start of a part label as the written layout reads it (written-layout.js partPattern).
const partLabel = /^\s*\(([a-z]|[ivx]{2,4}|\d{1,2})\)/;

// A line's characters one to one with its spans' text. A blank at either
// end that the text leaves out (a stepped line's cut, splitSteppedSpans)
// is set aside.
function spanChars(line, chars) {
  const text = line.spans.map((span) => span.text).join(""),
    length = Array.from(text).length;
  let a = 0,
    b = chars?.length ?? 0;
  while (b - a > length && blank(chars[b - 1].c)) b--;
  while (b - a > length && blank(chars[a].c)) a++;
  const list = chars?.slice(a, b) ?? [];
  return list.map((char) => char.c).join("") === text ? list : null;
}

export function lineGlyphs(line, chars) {
  if (!chars?.length || !(line.direction?.[0] > 0.999)) return null;
  chars = spanChars(line, chars);
  if (!chars) return null;
  const glyphs = [];
  let at = 0;
  for (const span of line.spans) {
    const text = Array.from(span.text),
      decoded = span.decoded_text == null ? null : Array.from(span.decoded_text);
    if (decoded && decoded.length !== text.length) return null;
    for (let k = 0; k < text.length; k++) {
      const char = chars[at + k];
      if (!char || char.c !== text[k]) return null;
      glyphs.push({
        char,
        span,
        k,
        decoded: decoded?.[k],
        x0: char.bbox[0],
        x1: char.bbox[2],
        y: char.origin[1],
        size: char.size,
        ink: !blank(char.c),
      });
    }
    at += text.length;
  }
  if (at !== chars.length) return null;
  const ink = glyphs.filter((g) => g.ink);
  if (!ink.length) return null;
  const full = Math.max(...ink.map((g) => g.size));
  const base = ink.filter((g) => g.size >= 0.85 * full);
  const ys = base.map((g) => g.y).sort((a, b) => a - b);
  const baseline = ys[Math.floor(ys.length / 2)];
  return {
    line,
    glyphs,
    ink,
    full,
    baseline,
    base: base.filter((g) => Math.abs(g.y - baseline) <= 0.15 * full),
    x0: Math.min(...ink.map((g) => g.x0)),
    x1: Math.max(...ink.map((g) => g.x1)),
  };
}

// Same baseline and size, no glyph over another, and a glyph of one filling
// at least half of a gap between two glyphs of the other.
export function interleaved(a, b, small = []) {
  const full = Math.max(a.full, b.full);
  if (Math.min(a.full, b.full) < 0.85 * full || Math.abs(a.baseline - b.baseline) > 0.15 * full) return false;
  if (a.x1 <= b.x0 || b.x1 <= a.x0) return false;
  for (const g of a.base)
    for (const h of b.base)
      if (Math.min(g.x1, h.x1) - Math.max(g.x0, h.x0) > 0.3 * Math.min(width(g), width(h))) return false;
  const fills = (host, guest) => {
    const ink = [...host.ink].sort((p, q) => p.x0 - q.x0);
    for (let i = 0; i + 1 < ink.length; i++) {
      const [left, right] = [ink[i].x1, ink[i + 1].x0];
      if (right - left <= 0.05 * full) continue;
      const inside = (g) => (g.x0 + g.x1) / 2 > left && (g.x0 + g.x1) / 2 < right;
      const filled = guest.base.filter(inside).reduce((sum, g) => sum + width(g), 0);
      // Scripts of either line drawn in the gap take their own room.
      const taken = small
        .filter((g) => inside(g) && g.size < 0.85 * full && Math.abs(g.y - host.baseline) <= 0.7 * full)
        .reduce((sum, g) => sum + width(g), 0);
      if (filled >= 0.5 * Math.max(right - left - taken, 0.05 * full)) return true;
    }
    return false;
  };
  return fills(a, b) || fills(b, a);
}

// The gap between two lines on one baseline and size, in em; null otherwise.
function gapBetween(a, b) {
  const full = Math.max(a.full, b.full);
  if (Math.min(a.full, b.full) < 0.85 * full || Math.abs(a.baseline - b.baseline) > 0.15 * full) return null;
  return Math.max(b.x0 - a.x1, a.x0 - b.x1) / full;
}

// Every cluster of the smaller line starts in the right part of a base glyph
// of the row or within 0.15 em after it, and ends before the next one.
export function scriptOf(script, row) {
  const full = Math.max(...row.map((info) => info.full));
  if (script.full > 0.8 * full) return null;
  const baseline = row.find((info) => info.full === full).baseline;
  const offset = Math.abs(script.baseline - baseline);
  if (offset < 0.12 * full || offset > 0.65 * full) return null;
  if (script.ink.some((g) => Math.abs(g.y - script.baseline) > 0.15 * script.full)) return null;
  const base = row
    .flatMap((info) => info.ink)
    .filter((g) => g.size >= 0.85 * full && Math.abs(g.y - baseline) <= 0.15 * full)
    .sort((p, q) => p.x0 - q.x0);
  const ink = [...script.ink].sort((p, q) => p.x0 - q.x0),
    clusters = [];
  for (const g of ink)
    if (clusters.length && g.x0 - clusters.at(-1).at(-1).x1 < 0.3 * script.full) clusters.at(-1).push(g);
    else clusters.push([g]);
  // A script drawn in several runs continues one the row already holds.
  const held = row
    .flatMap((info) => info.ink)
    .filter((g) => g.size <= 0.8 * full && Math.abs(g.y - script.baseline) <= 0.15 * script.full);
  for (const cluster of clusters) {
    const [first, last] = [cluster[0], cluster.at(-1)];
    if (held.some((g) => Math.abs(first.x0 - g.x1) <= 0.05 * full)) continue;
    const before = base.findLast((g) => g.x0 <= first.x0);
    if (!before || first.x0 < before.x0 + 0.4 * width(before) || first.x0 > before.x1 + 0.15 * full) return null;
    const next = base.find((g) => g.x0 > before.x0 && g !== before);
    if (next && last.x1 > next.x0 + 0.3 * width(last)) return null;
  }
  return offset;
}

// Pieces of glyphs in reading order: runs of one span cut where another
// glyph sits in their gap, ordered by position unless stacked.
function readingOrder(glyphs, joined) {
  const ink = glyphs.filter((g) => g.ink),
    pieces = [];
  for (const g of ink) {
    const piece = pieces.at(-1),
      last = piece?.at(-1);
    // In a joined line a run of one span is also cut where it steps back or
    // another glyph of its own sits in its gap ("( )x" set around the x).
    const cut =
      !piece ||
      last.span !== g.span ||
      (joined && g.x0 < last.x0) ||
      ink.some(
        (other) =>
          (joined ? other !== g && other !== last : other.span !== g.span) &&
          (other.x0 + other.x1) / 2 > Math.min(last.x1, g.x0) - 0.01 &&
          (other.x0 + other.x1) / 2 < Math.max(last.x1, g.x0) + 0.01 &&
          g.x0 - last.x1 > 0.05 * g.size,
      );
    if (cut) pieces.push([g]);
    else piece.push(g);
  }
  const bounds = pieces.map((piece, index) => ({
    index,
    piece,
    x0: Math.min(...piece.map((g) => g.x0)),
    x1: Math.max(...piece.map((g) => g.x1)),
    size: Math.max(...piece.map((g) => g.size)),
    y: piece[0].y,
  }));
  const group = bounds.map((_, index) => index);
  const find = (i) => (group[i] === i ? i : (group[i] = find(group[i])));
  for (const p of bounds)
    for (const q of bounds) {
      if (q.index <= p.index) continue;
      const overlap = Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0);
      if (overlap <= 0.25 * Math.min(p.x1 - p.x0, q.x1 - q.x0)) continue;
      if (Math.min(p.size, q.size) < 0.85 * Math.max(p.size, q.size)) {
        // A smaller piece starting in the right part of the larger glyph it
        // overlaps is that glyph's script and follows it.
        const [large, small] = p.size > q.size ? [p, q] : [q, p];
        const under = large.piece.findLast((g) => g.x0 <= small.x0);
        if (under && small.x0 >= under.x0 + 0.4 * width(under)) continue;
      }
      group[find(q.index)] = find(p.index);
    }
  const groups = new Map();
  for (const p of bounds) {
    const key = find(p.index);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }
  return [...groups.values()]
    .sort((a, b) => Math.min(...a.map((p) => p.x0)) - Math.min(...b.map((p) => p.x0)) || a[0].index - b[0].index)
    .flatMap((members) => members.flatMap((p) => p.piece));
}

// A formula editor may draw a decimal point before the digit to its left
// ("9.78" as ".", then "9" stepping back, then "78"): the point follows that
// digit when it lies between the digit and the next glyph on one baseline.
function pointsAfterDigits(ink) {
  const order = [...ink],
    moved = new Set();
  for (let i = 0; i + 1 < order.length; i++) {
    const [point, digit] = [order[i], order[i + 1]],
      [before, next] = [order[i - 1], order[i + 2]],
      size = digit.size;
    if (!/^[.,]$/.test(point.char.c) || !/^\d$/.test(digit.char.c)) continue;
    if (Math.abs(point.y - digit.y) > 0.15 * size || point.size < 0.85 * size || point.size > size / 0.85) continue;
    if (digit.x1 > point.x0 + 0.05 * size || (before && before.x1 > digit.x0 + 0.05 * size)) continue;
    if (next && next.x0 < point.x1 - 0.05 * size) continue;
    order.splice(i, 2, digit, point);
    moved.add(point);
    i++;
  }
  return moved.size ? { order, moved } : null;
}

// One line from the glyphs of several (or one reordered): spaces whose box
// another glyph now fills are dropped, and a space is kept where 0.15 em or
// more stays open there or between two lines. A glyph moved within its own
// span (moved) fills that span's spaces too.
function rebuild(members, order, union, moved = new Set()) {
  const glyphs = members.flatMap((info) => info.glyphs);
  const centre = (g) => (g.x0 + g.x1) / 2;
  const covered = (s) => glyphs.some((g) => g.ink && (g.span !== s.span || moved.has(g)) && centre(g) > s.x0 + 0.01 && centre(g) < s.x1 - 0.01);
  const member = new Map();
  for (const info of members) for (const g of info.glyphs) member.set(g, info);
  // A space that stays open follows the last glyph left of its middle; a
  // filled one is dropped.
  const kept = new Map(),
    dropped = [];
  for (const s of glyphs.filter((g) => !g.ink)) {
    if (covered(s)) {
      dropped.push(s);
      continue;
    }
    const anchor = order.findLast((g) => centre(g) < centre(s));
    if (anchor) (kept.get(anchor) ?? kept.set(anchor, []).get(anchor)).push(s);
  }
  // Elsewhere a space is new where a filled space or a join between two
  // lines leaves room open: 0.125 em between full-size glyphs, 0.2 em after
  // a script, never before one (scripts sit against their base). An
  // operator set alone between two other glyphs is spaced alike on both
  // sides when the narrower side is open by half that.
  const open = (g, next, share) => {
    if (!next || next.size < 0.85 * g.size) return false;
    const room = next.x0 - g.x1,
      size = Math.max(g.size, next.size);
    if (room < share * (g.size < 0.85 * next.size ? 0.2 : 0.125) * size) return false;
    return member.get(next) !== member.get(g) || dropped.some((s) => s.x0 < next.x0 && s.x1 > g.x1);
  };
  const gaps = order.map((g, index) => kept.get(g) ?? (open(g, order[index + 1], 1) ? "new" : null));
  const operator = (g) => /^[×·+\-−–=±∓→←⇌⇋<>≤≥≈]$/u.test(g.char.decoded ?? g.char.c);
  order.forEach((g, index) => {
    if (!index || index + 1 >= order.length || !operator(g)) return;
    const [previous, next] = [order[index - 1], order[index + 1]];
    if (member.get(previous) === member.get(g) || member.get(next) === member.get(g)) return;
    if (gaps[index - 1] && !gaps[index] && open(g, next, 0.5)) gaps[index] = "new";
    else if (gaps[index] && !gaps[index - 1] && open(previous, g, 0.5)) gaps[index - 1] = "new";
  });
  const sequence = [];
  order.forEach((g, index) => {
    sequence.push(g);
    if (gaps[index] === "new") sequence.push({ synthetic: true, after: g, next: order[index + 1] });
    else if (gaps[index]) sequence.push(...gaps[index]);
  });
  if (!sequence.length) return null;
  const spans = [],
    chars = [];
  let current = null;
  for (const entry of sequence) {
    if (entry.synthetic) {
      const { after: g, next } = entry;
      const char = {
        c: " ",
        origin: [g.x1, g.char.origin[1]],
        bbox: [g.x1, Math.min(g.char.bbox[1], next.char.bbox[1]), next.x0, Math.max(g.char.bbox[3], next.char.bbox[3])],
        font: g.char.font,
        size: g.size,
      };
      chars.push(char);
      current.text += " ";
      if (current.decoded_text != null) current.decoded_text += " ";
      current.bbox = union([current.bbox, char.bbox]);
      continue;
    }
    chars.push(entry.char);
    if (current && current.source === entry.span && entry.k > current.last) {
      current.text += entry.char.c;
      if (current.decoded_text != null) current.decoded_text += entry.decoded;
      current.bbox = union([current.bbox, entry.char.bbox]);
      current.last = entry.k;
      current.count++;
      continue;
    }
    const { fixed_pitch, ...rest } = entry.span;
    current = {
      ...rest,
      text: entry.char.c,
      ...(entry.span.decoded_text != null ? { decoded_text: entry.decoded } : {}),
      origin: [...entry.char.origin],
      bbox: [...entry.char.bbox],
      source: entry.span,
      last: entry.k,
      count: 1,
    };
    spans.push(current);
  }
  const result = spans.map(({ source, last, count, ...span }) =>
    count === Array.from(source.text).length && span.text === source.text && source.fixed_pitch
      ? { ...span, fixed_pitch: source.fixed_pitch }
      : span,
  );
  const line = members[0].line;
  return {
    line: {
      ...line,
      text: result.map((span) => span.text).join("").trim(),
      bbox: union(members.map((info) => info.line.bbox)),
      spans: result,
    },
    chars,
  };
}

// Space glyphs in a row that together take no more than one normal space
// of the text beside them (0.3 em), or that are drawn over one another, are
// one space: a space set twice or in two halves is not a wider gap
// ("2.5  A", "+87  cm³"). Spaces apart from each other keep their count.
// A formula editor may build a tall bracket or brace from pieces stacked at
// one x, each piece a run of its own (MathMagic: ⎛ ⎜ ⎝ for "(", ⎧ ⎪ ⎨ ⎪ ⎩
// for "{", ⌠ ⎮ ⌡ for "∫"). A whole stack, top to bottom with its pieces touching, whose
// runs hold nothing else, is one bracket glyph, as an editor's single tall
// glyph is: the stack's box, its baseline a quarter em below the middle.
// Only pieces read from reviewed outlines (an editor's font printing them as
// letters), from their glyph names or in the in-house maths extension font
// are joined; Symbol-font pieces, a known encoding, stay pieces, which the
// multiple-choice layout assembles itself (mcq-math.js).
const bracketPieces = [
  ...bracketSides.map(({ pieces, char, brace }) => brace
    ? [pieces[0], braceExtension, pieces[2], char, pieces[1]]
    : [pieces[0], pieces[1], pieces[2], char]),
  ["⌠", "⎮", "⌡", "∫"],
];
export function stackedBrackets(lines, raw) {
  const shown = (char) => char.decoded ?? char.c,
    piece = (char) => (["glyph-outline", "glyph-name"].includes(char.decoded_by) || /^(?:New)?MathExtn$/.test(char.font ?? "")) &&
      /^[\u239b-\u23ae\u2320\u2321]$/u.test(shown(char)),
    holder = new Map();
  let mixed = false;
  for (const line of lines) {
    const chars = raw.get(line) ?? [];
    let at = 0;
    const runs = line.spans.map((span) => {
      const own = chars.slice(at, (at += Array.from(span.text).length));
      return { span, own };
    });
    if (at !== chars.length || runs.some(({ span, own }) => own.map((char) => char.c).join("") !== span.text)) continue;
    for (const run of runs) {
      const ink = run.own.filter((char) => char.c.trim());
      if (ink.length && ink.every(piece)) for (const char of ink) holder.set(char, { line, run, runs });
      else if (ink.some((char) => piece(char) && char.decoded_by !== "glyph-outline")) mixed = true;
    }
  }
  // A page where such a piece shares its run with other ink (Word sets the
  // top of a bracket in the run of the matrix's first entry) keeps all its
  // named pieces as pieces: half its brackets joined would be worse, and the
  // matrix reader takes the pieces as they are.
  if (mixed) for (const char of [...holder.keys()]) if (char.decoded_by !== "glyph-outline") holder.delete(char);
  if (!holder.size) return lines;
  let stacks = [];
  const taken = new Set();
  for (const [top, extension, bottom, bracket, middle] of bracketPieces)
    for (const start of holder.keys()) {
      if (shown(start) !== top || taken.has(start)) continue;
      const stack = [start];
      while (shown(stack.at(-1)) !== bottom) {
        const last = stack.at(-1);
        const next = [...holder.keys()]
          .filter((char) => !taken.has(char) && !stack.includes(char) && Math.abs(char.bbox[0] - last.bbox[0]) < 0.5 &&
            Math.abs(char.size - last.size) < 0.01 && char.origin[1] >= last.origin[1] && char.bbox[1] <= last.bbox[3] + 0.3 * last.size)
          // (The last extension may be printed over the bottom piece.)
          .sort((a, b) => a.origin[1] - b.origin[1] || (shown(a) === bottom) - (shown(b) === bottom))[0];
        if (!next || ![extension, bottom, middle].includes(shown(next))) break;
        stack.push(next);
      }
      const kinds = stack.map(shown);
      if (kinds.at(-1) !== bottom || (middle && kinds.filter((c) => c === middle).length !== 1)) continue;
      for (const char of stack) taken.add(char);
      stacks.push({ stack, bracket });
    }
  // A run is taken out only when every piece in it is in a whole stack.
  for (let changed = true; changed; ) {
    changed = false;
    const used = new Set(stacks.flatMap(({ stack }) => stack));
    const partial = new Set([...holder].filter(([char]) => !used.has(char)).map(([, { run }]) => run));
    const kept = stacks.filter(({ stack }) => !stack.some((char) => partial.has(holder.get(char).run)));
    if (kept.length !== stacks.length) [stacks, changed] = [kept, true];
  }
  // A round bracket's extension piece with no other piece over or under it
  // is a plain upright bar: the modulus signs of |a – b| are set with it.
  {
    const used = new Set(stacks.flatMap(({ stack }) => stack)), all = [...holder.keys()];
    for (const run of new Set([...holder.values()].map(({ run }) => run))) {
      const ink = run.own.filter((char) => char.c.trim());
      if (!ink.every((char) => /^[⎜⎟]$/.test(shown(char)) && char.decoded_by === "glyph-name" && !used.has(char) &&
          !all.some((other) => other !== char && Math.abs(other.bbox[0] - char.bbox[0]) < 0.5 && Math.abs(other.origin[1] - char.origin[1]) < 3 * char.size))) continue;
      for (const char of ink) char.decoded = "|";
      run.span.decoded_text = run.own.map(shown).join("");
    }
  }
  if (!stacks.length) return lines;
  const out = new Set(stacks.flatMap(({ stack }) => stack.map((char) => holder.get(char).run)));
  const gone = new Set();
  for (const { line, runs } of new Set([...holder.values()].filter(({ run }) => out.has(run)))) {
    if (gone.has(line)) continue;
    const left = runs.filter((run) => !out.has(run));
    if (!left.some(({ own }) => own.some((char) => char.c.trim()))) {
      gone.add(line);
      continue;
    }
    line.spans = left.map(({ span }) => span);
    line.text = line.spans.map((span) => span.text).join("").trim();
    line.bbox = union(line.spans.map((span) => span.bbox));
    raw.set(line, left.flatMap(({ own }) => own));
  }
  const result = lines.filter((line) => !gone.has(line));
  for (const { stack, bracket } of stacks) {
    const first = stack[0], { line, run } = holder.get(first), box = union(stack.map((char) => char.bbox));
    // (An integral's boxes are its font's, not its ink: it runs from 0.7 em
    // over its first piece's origin to its last piece's.)
    if (bracket === "∫") [box[1], box[3]] = [first.origin[1] - 0.7 * first.size, stack.at(-1).origin[1]];
    const char = {
      ...first,
      origin: [first.origin[0], (box[1] + box[3]) / 2 + 0.25 * first.size],
      bbox: box,
      decoded: bracket,
      decoded_by: "bracket-pieces",
    };
    const joined = {
      text: first.c,
      bbox: box,
      direction: line.direction,
      spans: [{ ...run.span, text: first.c, decoded_text: bracket, origin: [...char.origin], bbox: box }],
    };
    result.push(joined);
    raw.set(joined, [char]);
  }
  return result;
}

// A combining mark that leads a line but is drawn over a glyph of another
// line (the dots of a recurring decimal, "0.27" then "̇ ̇ as a fraction.":
// MuPDF reads the marks with the text after them) goes to that line, after
// the letter or digit it is drawn over. All of a line's leading marks, or none.
// `read` gives a glyph's character as decoded.
export function marksOverGlyphs(lines, raw, read = (char) => char.c) {
  const mark = (char) => /^[\u0300-\u036f]$/.test(read(char));
  const plain = (line) => {
    const all = raw.get(line);
    if (!all || line.direction[0] < 0.999 ||
        line.spans.some((span) => span.decoded_text != null && Array.from(span.decoded_text).length !== Array.from(span.text).length)) return null;
    return spanChars(line, all);
  };
  // A span's text and decoded text are rewritten from its glyphs.
  const edit = (line, chars, change) => {
    let start = 0;
    for (const span of line.spans) {
      const at = start, length = Array.from(span.text).length, list = chars.slice(at, at + length).flatMap((char, k) => change(at + k, char));
      start += length;
      if (list.length === length) continue;
      span.text = list.map((char) => char.c).join("");
      span.decoded_text = list.map(read).join("");
    }
    line.spans = line.spans.filter((span) => span.text.trim());
    line.text = line.spans.map((span) => span.text).join("").trim();
  };
  const emptied = new Set();
  for (const line of lines) {
    if (!raw.get(line)?.some(mark)) continue;
    const chars = plain(line);
    let end = 0;
    while (chars && end < chars.length && (mark(chars[end]) || !read(chars[end]).trim())) end++;
    const leading = (chars ?? []).slice(0, end).filter(mark);
    if (!leading.length) continue;
    const moves = leading.map((char) => {
      const hosts = lines.flatMap((other) => {
        if (other === line || emptied.has(other)) return [];
        const list = plain(other);
        return (list ?? []).filter((h) => /^[\p{L}\p{N}]$/u.test(read(h)) && Math.min(h.size, char.size) >= 0.85 * Math.max(h.size, char.size) &&
          char.origin[0] >= h.bbox[0] && char.origin[0] <= h.bbox[2] && Math.abs(h.origin[1] - char.origin[1]) <= 0.5 * h.size)
          .map((h) => ({ other, list, h }));
      });
      return hosts.length === 1 ? { char, ...hosts[0] } : null;
    });
    if (moves.some((move) => !move)) continue;
    const last = chars.indexOf(leading.at(-1)), gone = new Set(chars.slice(0, last + 1));
    edit(line, chars, (k, char) => (k <= last ? [] : [char]));
    raw.set(line, raw.get(line).filter((char) => !gone.has(char)));
    if (line.spans.length) line.bbox = union(line.spans.map((span) => span.bbox));
    else emptied.add(line);
    for (const { char, other, h } of moves) {
      const list = plain(other), at = list.indexOf(h), all = raw.get(other);
      const placed = { ...char, origin: [char.origin[0], h.origin[1]], bbox: [char.origin[0], h.bbox[1], char.origin[0], h.bbox[3]] };
      edit(other, list, (k, c) => (k === at ? [c, placed] : [c]));
      all.splice(all.indexOf(h) + 1, 0, placed);
    }
    // The rest of the line, set on from the end of the line its marks went
    // to, is that line's: MuPDF broke one line at the marks.
    const [{ other, h }] = moves, rest = raw.get(line), ink = rest.find((char) => read(char).trim()), tail = raw.get(other).at(-1);
    if (line.spans.length && ink && moves.every((move) => move.other === other) && Math.abs(ink.origin[1] - h.origin[1]) <= 0.15 * h.size &&
        Math.min(ink.size, h.size) >= 0.85 * Math.max(ink.size, h.size) &&
        rest[0].bbox[0] >= tail.bbox[2] - 0.1 * h.size && rest[0].bbox[0] - tail.bbox[2] < 0.5 * h.size) {
      other.spans.push(...line.spans);
      other.text = other.spans.map((span) => span.text).join("").trim();
      other.bbox = union([other.bbox, line.bbox]);
      raw.get(other).push(...rest);
      emptied.add(line);
    }
  }
  return emptied.size ? lines.filter((line) => !emptied.has(line)) : lines;
}

// A word set after a Greek letter or a closing bracket of another font with
// a gap and no space character ("the value of μ" then "has", "f(θ)" then
// "is", 0.15 em or more apart) is spaced from it: the gap is the word space
// the typesetter left. So is one after a closing modulus sign, a double-struck
// letter or the maths font's own z ("|2x − 3|" then "and", "ℝ" then "by").
export function greekWordGaps(lines, raw) {
  for (const line of lines) {
    const all = raw.get(line);
    if (!all || line.direction[0] < 0.999 || line.spans.some((span) => span.decoded_text != null && Array.from(span.decoded_text).length !== Array.from(span.text).length)) continue;
    const chars = spanChars(line, all);
    if (!chars) continue;
    let start = 0;
    const added = [];
    line.spans.forEach((span, index) => {
      const end = (start += Array.from(span.text).length), last = chars[end - 1], next = chars[end], after = chars[end + 1];
      if (!last || !next || !after || !line.spans[index + 1] || last.font === next.font) return;
      const em = Math.max(last.size, next.size), gap = next.bbox[0] - last.bbox[2];
      const shown = last.decoded ?? last.c, closing = shown === "|" && chars.slice(0, end).filter((char) => (char.decoded ?? char.c) === "|").length % 2 === 0;
      if (!(/^[\u0391-\u03a9\u03b1-\u03c9)\]}\u2102\u2115\u211a\u211d\u2124]$/u.test(shown) || closing || (shown === "z" && last.decoded_by === "glyph-name")) || !/^\p{Ll}$/u.test(next.c) || !/^\p{Ll}$/u.test(after.c) ||
          after.font !== next.font || Math.abs(next.origin[1] - last.origin[1]) > 0.05 * em || Math.min(last.size, next.size) < 0.85 * em ||
          gap < 0.15 * em || gap > 0.8 * em) return;
      added.push([span, last, { ...last, c: " ", origin: [last.bbox[2], last.origin[1]], bbox: [last.bbox[2], last.bbox[1], next.bbox[0], last.bbox[3]] }]);
    });
    if (!added.length) continue;
    for (const [span, last, space] of added) {
      delete space.decoded;
      delete space.decoded_by;
      span.text += " ";
      if (span.decoded_text != null) span.decoded_text += " ";
      all.splice(all.indexOf(last) + 1, 0, space);
    }
    line.text = line.spans.map((span) => span.text).join("").trim();
  }
  return lines;
}

export function singleSpaces(lines, raw) {
  for (const line of lines) {
    const all = raw.get(line);
    if (!all || line.direction[0] < 0.999 || line.spans.some((span) => span.fixed_pitch)) continue;
    const chars = spanChars(line, all);
    if (!chars) continue;
    if (line.spans.some((span) => span.decoded_text != null && Array.from(span.decoded_text).length !== Array.from(span.text).length))
      continue;
    // A comma or full stop painted before the word it closes ("," then "h",
    // drawn "h,") is read after it.
    let from = 0;
    for (let k = 0; k + 1 < line.spans.length; k++) {
      const [mark, word] = [line.spans[k], line.spans[k + 1]], n = Array.from(mark.text).length, m = Array.from(word.text).length;
      const [own, after] = [chars.slice(from, from + n), chars.slice(from + n, from + n + m)];
      const at = own.length === 1 && /^[,.;]$/.test(own[0].c) ? own[0] : null, end = Math.max(...after.map((char) => char.bbox[2]));
      if (at && after.length && after.every((char) => char.c.trim() && Math.abs(char.origin[1] - at.origin[1]) < 0.05 * at.size && char.origin[0] < at.origin[0]) &&
          Math.abs(at.bbox[0] - end) < 0.2 * at.size && all[all.indexOf(at) + 1] === after[0]) {
        line.spans.splice(k, 2, word, mark);
        chars.splice(from, 1 + m, ...after, at);
        all.splice(all.indexOf(at), 1 + m, ...after, at);
        line.text = line.spans.map((span) => span.text).join("").trim();
        from += m;
      } else from += n;
    }
    const drop = new Set();
    // A control character the pen does not move on (InDesign's "indent to
    // here", U+0007, after "step 2" and its tab) prints nothing.
    chars.forEach((char, i) => {
      const next = chars[i + 1];
      if (/^[\x00-\x08\x0b\x0c\x0e-\x1f]$/.test(char.c) && !char.decoded && next && Math.abs(next.origin[0] - char.origin[0]) < 0.01 * char.size &&
          Math.abs(next.origin[1] - char.origin[1]) < 0.01 * char.size) drop.add(i);
    });
    for (let i = 0; i < chars.length; i++) {
      if (chars[i].c !== " " || chars[i + 1]?.c !== " ") continue;
      let j = i;
      while (chars[j + 1]?.c === " ") j++;
      const beside = [chars[i - 1], chars[j + 1]].filter((char) => char?.c.trim());
      const size = Math.max(...beside.map((char) => char.size));
      if (beside.length) {
        let [x0, x1] = [chars[i].bbox[0], chars[i].bbox[2]];
        for (let k = i + 1; k <= j; k++) {
          const [a, b] = [chars[k].bbox[0], chars[k].bbox[2]];
          if (a < x1 - 0.1 * (b - a) || Math.max(x1, b) - x0 <= 0.3 * size) {
            drop.add(k);
            x1 = Math.max(x1, b);
          } else [x0, x1] = [a, b];
        }
      }
      i = j;
    }
    if (!drop.size) continue;
    let start = 0;
    for (const span of line.spans) {
      const at = start,
        kept = (text) => Array.from(text).filter((_, k) => !drop.has(at + k)).join("");
      start += Array.from(span.text).length;
      if (span.decoded_text != null) span.decoded_text = kept(span.decoded_text);
      span.text = kept(span.text);
    }
    line.text = line.spans.map((span) => span.text).join("").trim();
    const dropped = new Set([...drop].map((index) => chars[index]));
    raw.set(line, all.filter((char) => !dropped.has(char)));
  }
  return lines;
}

export function joinInterleavedLines(lines, raw) {
  const infos = lines.map((line) => lineGlyphs(line, raw.get(line)));
  let group, find, join;
  const near = (a, b, reach) =>
    Math.abs(a.baseline - b.baseline) <= reach * Math.max(a.full, b.full) &&
    a.x0 <= b.x1 + 0.5 * Math.max(a.full, b.full) &&
    b.x0 <= a.x1 + 0.5 * Math.max(a.full, b.full);
  // A line printed twice over itself (an outline or shadow effect) is left
  // to the layout as MuPDF gave it.
  const twin = (a, b) => a.line.text === b.line.text && a.line.bbox.every((v, k) => Math.abs(v - b.line.bbox[k]) < 0.1);
  const order = infos
    .map((info, index) => index)
    .filter((index) => infos[index] && !infos.some((other, k) => other && k !== index && twin(infos[index], other)));
  // Glyphs of one size and baseline over each other never join.
  const collide = (p, q) =>
    p.ink.some((g) =>
      q.ink.some(
        (h) =>
          Math.min(g.size, h.size) >= 0.85 * Math.max(g.size, h.size) &&
          Math.abs(g.y - h.y) <= 0.15 * g.size &&
          Math.min(g.x1, h.x1) - Math.max(g.x0, h.x0) > 0.3 * Math.min(width(g), width(h)),
      ),
    );
  // Rows: interleaved lines. A line or row within half an em of a row, on
  // its baseline, continues it, and a smaller line (or row) fitting a row as
  // a script joins the nearest. Lines without that evidence keep MuPDF's
  // lines (the layouts read those pieces as they are).
  const small = order.flatMap((index) => infos[index].ink);
  // Rows are assembled twice: a row that reaches an equals sign is an
  // equation, which the written layout reads from its pieces, so the second
  // pass keeps only its interleaved lines and their scripts.
  const assemble = (barred) => {
    group = lines.map((_, index) => index);
    find = (i) => (group[i] === i ? i : (group[i] = find(group[i])));
    join = (i, j) => (group[find(j)] = find(i));
    const seeds = [];
    for (const i of order)
      for (const j of order)
        if (j > i && near(infos[i], infos[j], 0.15) && interleaved(infos[i], infos[j], small)) {
          join(i, j);
          seeds.push(i);
        }
    // A degree sign alone in its line, raised in the box of a space of a
    // line on its row, is that line's ("623 °C" with ° in a Symbol line of
    // its own, set into the space before C).
    for (const d of order) {
      const ink = infos[d].ink;
      if (ink.length !== 1 || (ink[0].decoded ?? ink[0].char.c) !== "°") continue;
      const [degree] = ink,
        centre = (degree.x0 + degree.x1) / 2;
      const hosts = order.filter((r) => {
        if (r === d || infos[r].full < degree.size) return false;
        const raised = (infos[r].baseline - degree.y) / infos[r].full;
        return raised >= 0.1 && raised <= 0.65 &&
          infos[r].glyphs.some((g) => !g.ink && g.x0 - 0.01 <= centre && centre <= g.x1 + 0.01 && Math.abs(g.y - infos[r].baseline) <= 0.15 * infos[r].full);
      });
      if (hosts.length === 1) join(hosts[0], d);
    }
    // The standard-state sign alone in its line (a small o or ⦵), raised
    // right after the H, G, S, E or U that ends a line of its row, is that
    // line's, and the row runs on from it: "ΔH", "o", "f , and the …".
    for (const d of order) {
      const ink = infos[d].ink;
      if (ink.length !== 1 || !/^[o⦵⊖]$/u.test(ink[0].decoded ?? ink[0].char.c)) continue;
      const [sign] = ink;
      // (Or the symbol stands inside the line, the sign over the space after it: "ΔG⦵ = −36.2 kJ mol⁻¹".)
      const hosts = order.filter((r) => {
        if (r === d) return false;
        const full = infos[r].full, raised = (infos[r].baseline - sign.y) / full;
        return sign.size < 0.85 * full && raised >= 0.12 && raised <= 0.75 && infos[r].ink.some((g, k, all) =>
          /^[HGSEU]$/.test(g.decoded ?? g.char.c) && g.size >= 0.85 * full && Math.abs(g.y - infos[r].baseline) <= 0.15 * full &&
          sign.x0 >= g.x1 - 0.1 * full && sign.x0 <= g.x1 + 0.35 * full &&
          !all.some((h) => h !== g && h.size >= 0.85 * full && h.x0 < sign.x1 - 0.1 * full && h.x1 > sign.x0 + 0.1 * full && Math.abs(h.y - infos[r].baseline) <= 0.15 * full));
      });
      if (hosts.length !== 1) continue;
      join(hosts[0], d);
      seeds.push(hosts[0]);
    }
    const seeded = (root) => seeds.some((index) => find(index) === root);
    const components = () => {
      const roots = [...new Set(order.map(find))];
      const parts = new Map(roots.map((root) => [root, order.filter((index) => find(index) === root).map((index) => infos[index])]));
      const combined = new Map(
        roots.map((root) => {
          const members = parts.get(root),
            full = Math.max(...members.map((info) => info.full));
          return [
            root,
            {
              full,
              baseline: members.find((info) => info.full === full).baseline,
              ink: members.flatMap((info) => info.ink),
              x0: Math.min(...members.map((info) => info.x0)),
              x1: Math.max(...members.map((info) => info.x1)),
              prose: members.some((info) => prose(info.line.text)),
              barred: order.some((index) => find(index) === root && barred.has(index)),
            },
          ];
        }),
      );
      return { roots, parts, combined };
    };
    const attachScripts = () => {
      const { roots, parts, combined } = components();
      const attach = [];
      for (const s of roots) {
        let best = null;
        for (const r of roots) {
          if (r === s || !seeded(r) || attach.some(([script]) => script === r) || !near(combined.get(s), combined.get(r), 0.7)) continue;
          const offset = scriptOf(combined.get(s), parts.get(r));
          if (offset != null && (!best || offset < best[1])) best = [r, offset];
        }
        if (best) attach.push([s, best[0]]);
      }
      for (const [s, r] of attach) join(r, s);
      return attach.length > 0;
    };
    // A row takes a line or row on its baseline whose nearer end lies within
    // half an em of its own, scripts included; neither may hold prose, unless
    // the line begins with the script of the row's last glyph (MuPDF ends
    // "from 8 ms" of "8 m s⁻¹" before the "⁻¹ to" that follows it). That
    // script may also follow or sit under the script of the row's last
    // full-size glyph: a lowered "cell" or "f" after the raised ⦵ of E⦵ or
    // ΔH⦵ starts a line of its own, prose rows included. A raised and a
    // lowered script with no base before them, digits stacked over digits,
    // or a script with a third line's small glyph over or under it are a
    // case fraction (¹₃π, −³₂π, x^{5/2}).
    const scriptLed = (row, line) => {
      const last = row.ink.reduce((a, g) => (g.x1 > a.x1 ? g : a)),
        first = line.ink.reduce((a, g) => (g.x0 < a.x0 ? g : a)),
        offset = (g) => Math.abs(g.y - row.baseline) / row.full,
        start = (first.x0 - last.x1) / row.full,
        // (The standard-state sign over a label stands a little higher: 0.67 em in 9701 s24 Paper 42.)
        script = (g) => g.size < 0.85 * row.full && offset(g) >= 0.12 && offset(g) <= (/^[o⦵⊖]$/u.test(g.decoded ?? g.char.c) && g.y < row.baseline ? 0.75 : 0.65);
      if (!script(first) || start > 0.15) return false;
      // A script with another small glyph stacked over or under it, from a
      // third line, is a case fraction's part (the 2 of x^{5/2}).
      const own = new Set([...row.ink, ...line.ink]);
      if (small.some((g) => !own.has(g) && g.size < 0.85 * row.full &&
          Math.min(g.x1, first.x1) - Math.max(g.x0, first.x0) > 0.5 * Math.min(width(g), width(first)) &&
          Math.abs(g.y - first.y) > 0.3 * row.full && Math.abs(g.y - first.y) < 1.2 * row.full))
        return false;
      if (last.size >= 0.85 * row.full) return start >= -0.05;
      const base = row.ink.filter((g) => g.size >= 0.85 * row.full && g.x1 <= last.x0 + 0.05 * row.full)
        .reduce((a, g) => (!a || g.x1 > a.x1 ? g : a), null);
      // Digits stacked over digits are a case fraction too (−³₂π).
      const digit = (g) => /\d/.test(g.decoded ?? g.char.c);
      return script(last) && first.x0 >= last.x0 - 0.15 * row.full && Boolean(base) && !(digit(last) && digit(first)) &&
        last.x0 - base.x1 <= 0.2 * row.full && row.ink.every((g) => g.x1 <= base.x1 + 0.01 || script(g)) &&
        (/^\p{L}$/u.test(first.decoded ?? first.char.c) && last.y < row.baseline && first.y > row.baseline ? "label" : true);
    };
    const powerLed = (row, line) => {
      const last = row.ink.reduce((a, g) => (g.x1 > a.x1 ? g : a)),
        first = line.ink.reduce((a, g) => (g.x0 < a.x0 ? g : a)),
        read = (g) => g.decoded ?? g.char.c;
      return /^[-−–]$/.test(read(first)) && first.y < row.baseline && /^\p{L}$/u.test(read(last)) && last.size >= 0.85 * row.full &&
        !(last.span?.flags & 2) && !last.char.italic && ![...row.ink, ...line.ink].some((g) => read(g) === "=");
    };
    const continueRows = () => {
      let any = false;
      for (let changed = true; changed; ) {
        changed = false;
        const { roots, parts, combined } = components();
        for (const a of roots) {
          for (const b of roots) {
            if (a === b || find(a) === find(b)) continue;
            const [p, q] = [combined.get(a), combined.get(b)];
            if (!near(p, q, 0.15)) continue;
            const gap = gapBetween(p, q);
            if (gap == null || gap > 0.5 || collide(p, q)) continue;
            // (An equation's rows stay in pieces, but a lowered label under
            // a raised sign is its symbol's: the cell of "E⦵" / "cell = …".)
            const led = scriptLed(p, q);
            // (So is a raised sign that opens a line against a row ending in
            // an upright letter, neither holding the equals sign: the ⁻¹ of
            // "T = … is 14.2 m s⁻¹.", whose sentence came in pieces.)
            if ((p.barred || q.barred) && led !== "label" && !(led === true && powerLed(p, q))) continue;
            if (!led && (!seeded(a) || gap < -0.03 || p.prose || q.prose)) continue;
            join(a, b);
            changed = any = true;
          }
        }
      }
      return any;
    };
    for (let round = 0; round < 4; round++) {
      const grown = continueRows();
      if (!attachScripts() && !grown && round) break;
    }
    continueRows();
    const groups = new Map();
    for (const index of order) {
      const key = find(index);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(index);
    }
    return groups;
  };
  const first = assemble(new Set());
  const equations = new Set(
    [...first.values()].filter((indices) => indices.length > 1 && indices.some((index) => /=/.test(infos[index].line.text))).flat(),
  );
  const groups = equations.size ? assemble(equations) : first;
  const replaced = new Map();
  for (const indices of groups.values()) {
    const parts = indices.map((index) => infos[index]);
    if (parts.some((info) => /[\u0590-\u08ff]/.test(info.line.text))) continue;
    const all = parts.flatMap((info) => info.glyphs);
    let ordered = readingOrder(all, indices.length > 1);
    const drawn = all.filter((g) => g.ink);
    const points = indices.length === 1 ? pointsAfterDigits(drawn) : null;
    if (points) ordered = points.order;
    else if (indices.length === 1) {
      // Alone, a line is reordered only to put a script drawn before its
      // base after it ("ₓP"); its full-size glyphs keep MuPDF's order (the
      // layouts read a bracket pair drawn before its letter themselves).
      if (ordered.every((g, index) => g === drawn[index])) continue;
      const large = (list) => list.filter((g) => g.size >= 0.85 * parts[0].full);
      const [a, b] = [large(ordered), large(drawn)];
      if (a.some((g, index) => g !== b[index])) continue;
    }
    const built = rebuild(parts, ordered, union, points?.moved);
    if (!built) continue;
    // A joined line never begins like a part label ("( )" and "x" of f(x)
    // read "(x)") unless one of its lines did or words follow it ("(t) of X"):
    // the layout would take it as one.
    const label = partLabel.exec(built.line.text);
    if (label && !/\p{Ll}{2}/u.test(built.line.text.slice(label[0].length)) && !parts.some((info) => partLabel.test(info.line.text)))
      continue;
    indices.forEach((index, n) => replaced.set(index, n ? null : built));
  }
  if (!replaced.size) return lines;
  const result = [];
  lines.forEach((line, index) => {
    if (!replaced.has(index)) return result.push(line);
    const built = replaced.get(index);
    if (!built) return;
    raw.set(built.line, built.chars);
    result.push(built.line);
  });
  return result;
}

// Scripts of two glyphs of a row read as one line, a space between them
// where a full-size glyph of the row stands (the "4 3" of a²b⁴c³ over its c,
// the "3 3" of (3 × 10⁻³)³ over its bracket): each is a line of its own, as
// where MuPDF parts them itself. The line's ink is of one size and level,
// raised or lowered against the glyph in its gap. So is the start of a raised
// fraction's part that ends a full-size line while the rest of the part is a
// line of its own (the x of e^{1/(x + 2)}): the last glyph after a space,
// small and raised, run on by a line of its size and level, with ink of its
// size over the middle of the two.
export function partedScripts(lines, raw) {
  const infos = lines.map((line) => lineGlyphs(line, raw.get(line))), out = [];
  for (const [n, line] of lines.entries()) {
    const info = infos[n], ink = info?.ink ?? [], tail = ink.length > 2 && ink.at(-1).size < 0.85 * info.full ? ink.at(-1) : null;
    if (tail && info.glyphs[info.glyphs.indexOf(tail) - 1]?.ink === false && info.baseline - tail.y >= 0.12 * info.full) {
      const level = (g) => Math.abs(g.size - tail.size) <= 0.05 * tail.size, rest = infos.find((other, k) => other && k !== n && other.ink.length &&
        other.ink.every((g) => level(g) && Math.abs(g.y - tail.y) <= 0.02 * tail.size) && other.ink[0].x0 - tail.x1 > -0.1 * tail.size && other.ink[0].x0 - tail.x1 < 0.5 * tail.size);
      const middle = rest && infos.some((other, k) => other && k !== n && other !== rest && other.ink.length && other.ink.every((g) => level(g) && tail.y - g.y >= 0.8 * tail.size && tail.y - g.y <= 1.6 * tail.size) &&
        other.ink[0].x0 > tail.x0 && other.ink[0].x0 < rest.ink.at(-1).x1 + 2 * tail.size);
      if (middle) {
        const at = info.glyphs.indexOf(tail);
        out.push(...piecesOf(line, raw, [info.glyphs.slice(0, at), [tail]]));
        continue;
      }
    }
    if (ink.length < 2 || ink.length > 8 || ink.some((g) => g.size !== info.full || Math.abs(g.y - info.baseline) > 0.02 * info.full)) {
      out.push(line);
      continue;
    }
    // (Against an enlarged bracket the row's own "+ −" is small too: there a
    // letter or digit of the row must be full-size beside it.)
    const beside = (h, left, right) => !/^[()[\]{}|]$/.test(h.decoded ?? h.char.c) || infos.some((other, k) => other && k !== n && other.ink.some((g) =>
      info.full < 0.85 * g.size && /[\p{L}\d]/u.test(g.decoded ?? g.char.c) && Math.abs(g.y - h.y) <= 0.6 * h.size && g.x1 > left.x0 - 3 * h.size && g.x0 < right.x1 + 3 * h.size));
    const between = (left, right) => infos.some((other, k) => other && k !== n && other.baseline !== info.baseline && other.ink.some((h) =>
      info.full < 0.85 * h.size && beside(h, left, right) && (h.x0 + h.x1) / 2 > left.x1 && (h.x0 + h.x1) / 2 < right.x0 &&
      Math.min(h.x1, right.x0) - Math.max(h.x0, left.x1) > 0.7 * width(h) &&
      // (Lowered no further than a subscript: the next line's power, close
      // under this row's letters, is none of its scripts.)
      ((h.y - info.baseline >= 0.12 * h.size && h.y - info.baseline <= 0.9 * h.size) || (info.baseline - h.y >= 0.12 * h.size && info.baseline - h.y <= 0.45 * h.size))));
    const { glyphs } = info, groups = [[]];
    for (const [k, g] of glyphs.entries()) {
      const before = glyphs.slice(0, k).findLast((h) => h.ink);
      if (g.ink && before && !glyphs[k - 1].ink && g.x0 - before.x1 > 0.2 * info.full && between(before, g)) groups.push([]);
      groups.at(-1).push(g);
    }
    if (groups.length < 2) {
      out.push(line);
      continue;
    }
    out.push(...piecesOf(line, raw, groups));
  }
  return out;
}

// A line cut into the given runs of its glyphs, each a line of its own.
function piecesOf(line, raw, groups) {
  return groups.map((group) => {
    while (!group.at(-1).ink) group.pop();
    while (!group[0].ink) group.shift();
    const spans = [];
    for (const g of group) {
      const last = spans.at(-1);
      if (last?.source === g.span) last.list.push(g);
      else spans.push({ source: g.span, list: [g] });
    }
    const made = spans.map(({ source, list }) => ({
      ...source,
      text: list.map((g) => g.char.c).join(""),
      ...(source.decoded_text != null ? { decoded_text: list.map((g) => g.decoded).join("") } : {}),
      origin: list[0].char.origin,
      bbox: [list[0].x0, source.bbox[1], list.at(-1).x1, source.bbox[3]],
    }));
    const part = { ...line, text: made.map((span) => span.text).join("").trim(), bbox: union(made.map((span) => span.bbox)), spans: made };
    raw.set(part, group.map((g) => g.char));
    return part;
  });
}
