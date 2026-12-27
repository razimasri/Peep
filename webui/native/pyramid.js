// Native drawing of a population pyramid (schema/native-formats.md §5, chart
// kind "pyramid"): two sides of bars facing away from their bases, the ages
// between or beside them and the scale counting outwards under each side.
// Everything stands where the paper printed it, in page points; the words are
// in the sheet's own text size. Called by renderChart (chart.js), which hands
// over its drawing tools.
const finite = list => Array.isArray(list) && list.every(Number.isFinite);

// Page position of an amount on one side, straight between the printed marks.
function placer(value, side) {
  const lay = value.layout.axes["axis:x"], base = value.layout.axes["axis:y"].bases[side === "left" ? 0 : 1], out = side === "left" ? -1 : 1;
  const amounts = value.axes[0].ticks.map(t => t.value), spots = lay[side];
  if (!finite(spots) || spots.length < 2) return v => base + out * v * lay.per_pt;
  return v => {
    let i = 0;
    while (i < amounts.length - 2 && v > amounts[i + 1]) i++;
    return spots[i] + (v - amounts[i]) * (spots[i + 1] - spots[i]) / (amounts[i + 1] - amounts[i]);
  };
}

export function renderPyramid(object, { svgElement, barAttributes, printedWidth, drawLegend, font, tick, underlay }) {
  const value = object.value, layout = value.layout, xLay = layout.axes["axis:x"], yLay = layout.axes["axis:y"];
  if (!finite(yLay.bases) || !finite(yLay.categories)) return null;
  const [x0, y0, x1, y1] = layout.plot, [left, right] = yLay.bases, rows = yLay.categories;
  const pitch = rows.length > 1 ? Math.abs(rows[0] - rows.at(-1)) / (rows.length - 1) : font * 1.4;
  const reach = [x0, y0, x1, y1], words = [];
  const cover = (a, b, c, d) => { reach[0] = Math.min(reach[0], a); reach[1] = Math.min(reach[1], b); reach[2] = Math.max(reach[2], c); reach[3] = Math.max(reach[3], d); };
  const write = (text, x, y, name, size = font) => {
    const half = String(text).length * size * 0.29 + 2;
    cover(x - half, y - size * 0.7, x + half, y + size * 0.7);
    words.push([text, { class: name, x, y: y + size * 0.35, "text-anchor": "middle", ...(size < font ? { style: `font-size:${size}px` } : {}) }]);
  };
  const printed = (list, name) => { for (const { text, box } of list ?? []) if (finite(box)) write(text, (box[0] + box[2]) / 2, (box[1] + box[3]) / 2, name); };

  // The ages, kept to their rows when the rows are closer than the text.
  value.axes[1].categories.forEach((age, i) => {
    if (Number.isFinite(rows[i])) write(age.label, yLay.labels_at === "centre" ? (left + right) / 2 : yLay.labels_x, rows[i], "tick-label", Math.min(font, pitch * 1.1));
  });
  // The scale: one 0 when both sides stand on one line.
  const above = xLay.labels_at === "top", edge = above ? y0 : y1, down = above ? -1 : 1, marks = [];
  for (const side of ["left", "right"]) (xLay[side] ?? []).forEach((x, i) => {
    if (side === "right" && right - left < 6 && value.axes[0].ticks[i].value === 0) return;
    marks.push(x);
    write(value.axes[0].ticks[i].label, x, edge + down * (tick + font * 0.8), "tick-label");
  });
  printed(xLay.title, "axis-title");
  printed(yLay.title, "axis-title");
  printed(layout.title, "chart-title");
  printed(layout.remarks, "annotation-label");
  for (const series of value.series) {
    const box = layout.series?.[series.key]?.label;
    if (finite(box)) write(series.label, (box[0] + box[2]) / 2, (box[1] + box[3]) / 2, "series-label");
  }
  for (const band of value.bands ?? []) {
    printed(layout.bands?.[band.key]?.text, "annotation-label");
    for (const brace of layout.bands?.[band.key]?.braces ?? []) cover(...brace);
  }
  for (const line of layout.dividers ?? []) cover(line.from, line.y, line.to, line.y);
  for (const box of [...Object.values(layout.legend?.entries ?? {}), layout.legend?.title]) if (finite(box)) cover(box[0] - 2, box[1] - 2, box[2] + 8 + font * 5, box[3] + 2);

  const [a, b, c, d] = [reach[0] - 3, reach[1] - 3, reach[2] + 3, reach[3] + 3];
  const svg = svgElement("svg", { class: "native-chart native-pyramid", viewBox: `${a} ${b} ${c - a} ${d - b}`, role: "img",
    "aria-label": `Population pyramid${value.title ? ": " + value.title : ""}`, style: `--native-width:${c - a}px` });
  underlay?.(svg);
  if (layout.grid?.x) {
    const grid = svgElement("g", { class: "gridline-major" }, svg);
    for (const x of layout.grid.x) svgElement("line", { x1: x, y1: y0, x2: x, y2: y1 }, grid);
  }
  const ages = new Map(value.axes[1].categories.map((age, i) => [age.label, i]));
  for (const series of value.series) {
    const place = placer(value, series.side), style = layout.series?.[series.key] ?? {}, height = style.height_pt ?? pitch;
    const base = series.side === "left" ? left : right, group = svgElement("g", { class: "bar", ...barAttributes(style) }, svg);
    for (const bar of series.bars) {
      const y = rows[ages.get(bar.category)], end = place(bar.value);
      if (Number.isFinite(y) && Number.isFinite(end) && bar.value > 0)
        svgElement("rect", { x: Math.min(base, end), y: y - height / 2, width: Math.abs(end - base), height }, group);
    }
  }
  const line = (x1, y1, x2, y2, name = "axis") => svgElement("line", { class: name, ...(name === "axis" ? printedWidth(yLay.width) : {}), x1, y1, x2, y2 }, svg);
  for (const x of new Set([left, right])) line(x, y0, x, y1);
  line(x0, edge, left, edge);
  line(right, edge, x1, edge);
  for (const x of marks) line(x, edge, x, edge + down * tick, "tick");
  for (const { y, from, to } of layout.dividers ?? []) line(from, y, to, y, "leader dashed");
  for (const band of value.bands ?? []) for (const [bx0, by0, bx1, by1] of layout.bands?.[band.key]?.braces ?? []) {
    // The point of the brace is on the side of its words.
    const [near] = layout.bands[band.key].text.map(({ box }) => box).sort((p, q) => Math.abs(p[1] + p[3] - by0 - by1) - Math.abs(q[1] + q[3] - by0 - by1));
    const [from, tip] = near && near[0] < bx0 ? [bx1, bx0] : [bx0, bx1], mid = (from + tip) / 2, cy = (by0 + by1) / 2, r = Math.min(6, (by1 - by0) / 4);
    svgElement("path", { class: "leader", fill: "none", d: `M${from} ${by0}Q${mid} ${by0} ${mid} ${by0 + r}V${cy - r}Q${mid} ${cy} ${tip} ${cy}Q${mid} ${cy} ${mid} ${cy + r}V${by1 - r}Q${mid} ${by1} ${from} ${by1}` }, svg);
  }
  const labels = svgElement("g", { class: "labels" }, svg);
  for (const [text, attributes] of words) svgElement("text", attributes, labels).textContent = text;
  drawLegend(svg, value, layout, labels);
  return svg;
}
