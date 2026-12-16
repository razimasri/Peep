import { union } from "./geometry.js";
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
                  g.origin[0] >= fragment.bbox[0] - 0.1 &&
                  g.origin[0] <= fragment.bbox[2] + 0.1,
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
