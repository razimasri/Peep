// MCQ marker geometry from cambridge.py and mcq_layout.py at 1ba451e.
import { centre } from "./geometry.js";
export function questionMarkers(lines) {
  return Object.values(lines)
    .flatMap((line) =>
      line.spans.filter(
        (span) =>
          span.bbox[0] > 48 &&
          span.bbox[0] < 51 &&
          /^[1-9]\d*$/.test(span.text.trim()),
      ),
    )
    .sort((a, b) => a.bbox[1] - b.bbox[1]);
}
export function regularChoices(markers) {
  if (Object.keys(markers).sort().join("") !== "ABCD") return false;
  const [a, b, c, d] = Array.from("ABCD", (label) => centre(markers[label][1]));
  const row = (left, right) =>
    Math.abs(left[1] - right[1]) < 4 && left[0] < right[0];
  const column = (top, bottom) =>
    Math.abs(top[0] - bottom[0]) < 5 && top[1] < bottom[1];
  return (
    (row(a, b) && row(b, c) && row(c, d)) ||
    (column(a, b) && column(b, c) && column(c, d)) ||
    (row(a, b) && row(c, d) && column(a, c) && column(b, d))
  );
}
export function uniqueChoiceLines(lines) {
  const seen = [],
    unique = {};
  for (const [number, line] of Object.entries(lines)) {
    const lead = line.spans.find((span) => span.text.trim()),
      value = lead?.text.trim() ?? "";
    if (
      lead &&
      lead.flags & 16 &&
      "ABCD".includes(value) &&
      value.length === 1 &&
      line.text.trim() === value
    ) {
      if (
        seen.some(
          ([text, box]) =>
            text === value &&
            box.every((v, i) => Math.abs(v - lead.bbox[i]) < 0.1),
        )
      )
        continue;
      seen.push([value, lead.bbox]);
    }
    unique[number] = line;
  }
  return unique;
}
export function choiceMarkers(source) {
  const options = Object.fromEntries(
    Array.from("ABCD", (label) => [label, []]),
  );
  const bold = Object.fromEntries(Array.from("ABCD", (label) => [label, []]));
  for (const [number, line] of Object.entries(uniqueChoiceLines(source))) {
    const lead = line.spans.find((span) => span.text.trim()),
      label = lead?.text.trim();
    if (!label || !options[label]) continue;
    const marker = [number, lead.bbox];
    options[label].push(marker);
    if (lead.flags & 16) bold[label].push(marker);
  }
  const markers = Object.fromEntries(
    Object.entries(bold)
      .filter(([, entries]) => entries.length === 1)
      .map(([label, entries]) => [label, entries[0]]),
  );
  if (Object.keys(markers).length === 4) return markers;
  const combinations = Object.values(options).reduce(
    (count, entries) => count * entries.length,
    1,
  );
  if (combinations && combinations <= 4096) {
    const aligned = [];
    for (const a of options.A)
      for (const b of options.B)
        for (const c of options.C)
          for (const d of options.D) {
            const candidate = { A: a, B: b, C: c, D: d };
            if (regularChoices(candidate)) aligned.push(candidate);
            if (aligned.length > 1) return markers;
          }
    if (aligned.length === 1) return aligned[0];
  }
  return markers;
}
export function choiceFor(box, markers) {
  const [x, y] = centre(box);
  const eligible = Object.entries(markers)
    .map(([key, [, anchor]]) => [key, centre(anchor)])
    .filter(([, point]) => y >= point[1] - 3);
  if (!eligible.length) return null;
  const band = Math.max(...eligible.map(([, point]) => point[1]));
  return eligible
    .filter(([, point]) => band - point[1] < 4)
    .sort(([, a], [, b]) => Math.abs(a[0] - x) - Math.abs(b[0] - x))[0][0];
}
