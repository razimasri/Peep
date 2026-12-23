// MCQ marker geometry from cambridge.py and mcq_layout.py at 1ba451e.
import { centre, union } from "./geometry.js";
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
// A question number typed in two pieces ("1" | "2") is one number.
export function joinNumbers(lines) {
  return Object.fromEntries(Object.entries(lines).map(([key, line]) => {
    const [first, second, ...rest] = line.spans;
    return second && first.bbox[0] >= 40 && first.bbox[0] < 62 && /^[1-9]$/.test(first.text) &&
      /^\d\s*$/.test(second.text) && Math.abs(second.bbox[0] - first.bbox[2]) < first.size * 0.1
      ? [key, { ...line, spans: [{ ...first, text: first.text + second.text, bbox: union([first.bbox, second.bbox]) }, ...rest] }]
      : [key, line];
  }));
}
// Papers of 2002-2004 print the number anywhere from 43 to 57 pt, not always
// at one place in a paper, and may name bold only through a font: a number
// left of the stem's indent counts when it carries on from the last question
// read. Used when it finds more questions than the standard edge.
export function runningMarkers(lines, last) {
  const found = [];
  const leads = Object.values(lines)
    .map((line) => line.spans.find((span) => span.text.trim()))
    .filter((span) => span && span.bbox[0] >= 40 && span.bbox[0] < 62 && /^[1-9]\d*$/.test(span.text.trim()))
    .sort((a, b) => a.bbox[1] - b.bbox[1]);
  for (const span of leads) if (Number(span.text) === last + found.length + 1) found.push(span);
  return found;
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
  const lines = uniqueChoiceLines(source);
  // A printed label is never touching text before it. A unit such as "C"
  // (coulomb) follows its value's exponent on the same row.
  const glued = ([number]) => {
    const line = lines[number],
      height = line.bbox[3] - line.bbox[1];
    return Object.entries(lines).some(
      ([other, { bbox }]) =>
        other !== number &&
        Math.min(line.bbox[3], bbox[3]) - Math.max(line.bbox[1], bbox[1]) > height * 0.5 &&
        line.bbox[0] - bbox[2] >= -0.5 &&
        line.bbox[0] - bbox[2] <= height * 0.3,
    );
  };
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
          }
    if (aligned.length === 1) return aligned[0];
    const separate = aligned.filter(
      (candidate) => !Object.values(candidate).some(glued),
    );
    if (separate.length === 1) return separate[0];
  }
  return markers;
}
// With `lead` (a board printing each letter at the left of its option, the
// option to its right: IB), content belongs to the row's last letter whose
// left edge it lies right of; content left of every letter keeps the nearest.
export function choiceFor(box, markers, lead = false) {
  const [x, y] = centre(box);
  const eligible = Object.entries(markers)
    .map(([key, [, anchor]]) => [key, centre(anchor), anchor[0]])
    .filter(([, point]) => y >= point[1] - 3);
  if (!eligible.length) return null;
  const band = Math.max(...eligible.map(([, point]) => point[1]));
  const row = eligible.filter(([, point]) => band - point[1] < 4);
  const before = lead ? row.filter(([, , left]) => left - 1 <= x).sort((a, b) => b[2] - a[2]) : [];
  if (before.length) return before[0][0];
  return row.sort(([, a], [, b]) => Math.abs(a[0] - x) - Math.abs(b[0] - x))[0][0];
}

// Text on the line of a row of choice letters reads after its letter: a
// piece lying wholly between one letter and the next belongs to the letter on
// its left, even when it ends nearer the next ("7.2 × 10⁻⁸" | "C" before "B").
// Letters centred over their pictures keep the nearest letter.
export function textChoiceFor(box, markers, lead = false) {
  const nearest = choiceFor(box, markers, lead);
  if (nearest === null) return null;
  const row = markers[nearest][1];
  if (Math.min(box[3], row[3]) - Math.max(box[1], row[1]) <= (row[3] - row[1]) / 2)
    return nearest;
  const band = Object.entries(markers)
    .map(([key, [, anchor]]) => [key, anchor])
    .filter(([, anchor]) => Math.abs(centre(anchor)[1] - centre(row)[1]) < 4)
    .sort(([, a], [, b]) => a[0] - b[0]);
  const index = band.findLastIndex(([, anchor]) => anchor[2] <= box[0]);
  if (index < 0) return nearest;
  const next = band[index + 1];
  return !next || box[2] <= next[1][0] ? band[index][0] : nearest;
}
