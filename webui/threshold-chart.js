// Thresholds over time: one line per grade, averaged over a series' variants.
// Grades are ordered, so they share one hue from dark (highest) to light.
import { seriesMeans } from "./threshold-stats.js";
import { element, sessionLabel } from "./ui.js";

const ramp = ["#0e3d7e", "#0f4a96", "#1757ac", "#1b64be", "#2370cd", "#257de0", "#338ced", "#519ced", "#6aabf1"];
const NS = "http://www.w3.org/2000/svg";
const shape = (tag, attributes, text) => {
  const node = document.createElementNS(NS, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  if (text != null) node.textContent = text;
  return node;
};

// scale: percent to the shown unit.
export function thresholdChart(host, { points, grades, scale, unit, label }) {
  const width = Math.max(320, host.clientWidth), height = 320, left = 40, right = 44, top = 14, bottom = 30;
  const lines = grades.map((grade, index) => ({ grade, color: ramp[grades.length < 2 ? 2 : Math.round(index * (ramp.length - 1) / (grades.length - 1))],
    values: seriesMeans(points, grade) }));
  const times = [...new Map(lines.flatMap(line => line.values).map(value => [value.time, value])).values()].sort((a, b) => a.time - b.time);
  const all = lines.flatMap(line => line.values.map(value => value.value));
  // Round steps in the unit shown, at most seven of them.
  const least = Math.min(...all) * scale, most = Math.max(...all) * scale;
  const tick = [1, 2, 5, 10, 20, 50, 100].find(size => Math.ceil(most / size) - Math.floor(least / size) <= 6) ?? 200;
  const low = Math.floor(least / tick) * tick / scale, high = Math.max(Math.ceil(most / tick), Math.floor(least / tick) + 1) * tick / scale;
  const first = times[0].time, last = times.at(-1).time;
  const x = (time) => last === first ? (left + width - right) / 2 : left + 6 + (time - first) / (last - first) * (width - left - right - 12);
  const y = (value) => top + (high - value) / (high - low || 1) * (height - top - bottom);
  const format = (value) => (unit ? value.toFixed(1) : (value * scale).toFixed(1).replace(/\.0$/, "")) + unit;
  const svg = shape("svg", { viewBox: `0 0 ${width} ${height}`, width, height, role: "img", tabindex: 0, "aria-label": `${label}. Use the arrow keys to read each series; the table below lists every value.` });
  for (let value = low; value <= high + 1e-9; value += tick / scale) {
    svg.append(shape("line", { x1: left, x2: width - right, y1: y(value), y2: y(value), class: "chart-grid" }),
      shape("text", { x: left - 6, y: y(value) + 4, "text-anchor": "end" }, Math.round(value * scale) + unit));
  }
  const years = [...new Set(times.map(value => Number(value.year)))], step = Math.ceil(years.length / Math.max(1, Math.floor((width - left - right) / 48)));
  years.forEach((year, index) => {
    if ((years.length - 1 - index) % step) return;
    const at = times.filter(value => Number(value.year) === year);
    svg.append(shape("text", { x: (x(at[0].time) + x(at.at(-1).time)) / 2, y: height - 8, "text-anchor": "middle" }, year));
  });
  // A paper whose total changed is a different paper: mark it and break the lines.
  times.forEach((value, index) => {
    if (!index || times[index - 1].max === value.max) return;
    const at = (x(times[index - 1].time) + x(value.time)) / 2;
    svg.append(shape("line", { x1: at, x2: at, y1: top, y2: height - bottom, class: "chart-change" }), shape("text", { x: at + 4, y: top + 4 }, `out of ${value.max}`));
  });
  const ends = [];
  for (const { grade, color, values } of lines) {
    if (!values.length) continue;
    let path = "";
    values.forEach((value, index) => { path += `${index && values[index - 1].max === value.max ? "L" : "M"}${x(value.time).toFixed(1)} ${y(value.value).toFixed(1)}`; });
    svg.append(shape("path", { d: path, stroke: color, class: "chart-line" }));
    if (times.length < 40) for (const value of values) svg.append(shape("circle", { cx: x(value.time), cy: y(value.value), r: values.length > 1 ? 3 : 4, fill: color, class: "chart-dot" }));
    ends.push({ grade, y: y(values.at(-1).value) });
  }
  ends.sort((a, b) => a.y - b.y).forEach((end, index) => { if (index) end.y = Math.max(end.y, ends[index - 1].y + 13); });
  for (const end of ends) svg.append(shape("text", { x: width - right + 6, y: end.y + 4, class: "chart-grade" }, end.grade));

  const hair = shape("line", { y1: top, y2: height - bottom, class: "chart-hair", visibility: "hidden" });
  svg.append(hair);
  const tip = element("div", "", "chart-tip");
  tip.setAttribute("role", "status");
  tip.hidden = true;
  let at = -1;
  function show(index) {
    at = index;
    const value = times[index];
    tip.hidden = !value;
    hair.setAttribute("visibility", value ? "visible" : "hidden");
    if (!value) return;
    hair.setAttribute("x1", x(value.time));
    hair.setAttribute("x2", x(value.time));
    const own = points.filter(point => point.time === value.time);
    tip.replaceChildren(element("b", `${sessionLabel("Cambridge", value.series)} ${value.year}`),
      ...lines.flatMap(({ grade, color, values }) => {
        const found = values.find(each => each.time === value.time);
        if (!found) return [];
        const line = element("span"), key = element("i");
        key.style.background = color;
        line.append(key, element("strong", format(found.value)), ` ${grade}`);
        return [line];
      }), element("small", own.length > 1 ? `Average of ${own.length} variants, out of ${value.max}` : `Out of ${value.max}`));
    const centre = x(value.time);
    tip.style.left = `${centre > width / 2 ? centre - 12 - tip.offsetWidth : centre + 12}px`;
  }
  svg.onpointermove = (event) => {
    const box = svg.getBoundingClientRect(), pointer = (event.clientX - box.left) * width / box.width;
    let nearest = 0;
    times.forEach((value, index) => { if (Math.abs(x(value.time) - pointer) < Math.abs(x(times[nearest].time) - pointer)) nearest = index; });
    if (nearest !== at) show(nearest);
  };
  svg.onpointerleave = svg.onblur = () => show(-1);
  svg.onkeydown = (event) => {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!move) return;
    event.preventDefault();
    show(Math.max(0, Math.min(times.length - 1, at < 0 ? times.length - 1 : at + move)));
  };
  host.replaceChildren(svg, tip);
}
