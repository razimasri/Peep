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
// Letters that label one drawing can be set as one string, "B C D": a line of
// its own for each, when they are letters no other line of the question gives
// (one printed again over the string is the same letter).
export function separateLetters(lines, raw) {
  const ink = (key) => (raw[key] ?? []).filter((glyph) => glyph.c.trim());
  const rows = Object.entries(lines).filter(([key, line]) => /^[A-D](?:\s+[A-D])+$/.test(line.text.trim()) &&
    ink(key).map((glyph) => glyph.c).join("") === line.text.replace(/\s/g, ""));
  const again = Object.entries(lines).filter(([key, line]) => /^[A-D]$/.test(line.text.trim()) && rows.some(([row]) => row !== key &&
    ink(row).some((glyph) => glyph.c === line.text.trim() && Math.hypot(...[0, 1].map((at) => centre(glyph.bbox)[at] - centre(line.bbox)[at])) < 1.5))).map(([key]) => key);
  const given = new Set(Object.entries(lines).filter(([key, line]) => !again.includes(key) && !rows.some(([, row]) => row === line))
    .map(([, line]) => line.spans.find((span) => span.text.trim())?.text.trim()));
  const letters = rows.flatMap(([key]) => ink(key).map((glyph) => glyph.c));
  if (!rows.length || new Set(letters).size < letters.length || letters.some((letter) => given.has(letter)) ||
    [..."ABCD"].some((letter) => !given.has(letter) && !letters.includes(letter))) return lines;
  const result = { ...lines };
  for (const key of again) delete result[key];
  let next = Math.max(...Object.keys(raw).map(Number), ...Object.keys(lines).map(Number));
  for (const [key, line] of rows) {
    const boxes = ink(key).map((glyph) => glyph.bbox), close = boxes.slice(1).every((box, at) => box[0] - boxes[at][2] < 2 * (box[3] - box[1]));
    ink(key).forEach((glyph, at) => {
      const id = at ? ++next : key, span = line.spans.find((one) => one.bbox[0] <= centre(glyph.bbox)[0] && one.bbox[2] >= centre(glyph.bbox)[0]) ?? line.spans[0];
      raw[id] = [glyph];
      result[id] = { ...line, together: close, text: glyph.c, bbox: glyph.bbox, spans: [{ ...span, text: glyph.c, bbox: glyph.bbox, origin: glyph.origin }] };
    });
  }
  return result;
}
// labels: the letters a question's options carry (mcq-labelled.js reads sets of
// three and shared lists; every other paper prints A–D).
// The line a question opens with, whose left edge is the stem's. A raised figure
// on its row ("… to the isotope ³₂He") can come before it.
export function openingLine(lines) {
  const all = Object.values(lines),
    size = (line) => Math.max(0, ...line.spans.filter((span) => span.text.trim()).map((span) => span.size)),
    main = Math.max(0, ...all.slice(0, 4).map(size));
  return all.find((line) => size(line) >= 0.8 * main) ?? all[0];
}
export function regularChoices(markers, labels = "ABCD") {
  if (Object.keys(markers).sort().join("") !== labels) return false;
  const points = Array.from(labels, (label) => centre(markers[label][1])),
    [a, b, c, d] = points;
  const row = (left, right) =>
    Math.abs(left[1] - right[1]) < 4 && left[0] < right[0];
  const column = (top, bottom) =>
    Math.abs(top[0] - bottom[0]) < 5 && top[1] < bottom[1];
  const all = (test) => points.slice(1).every((point, index) => test(points[index], point));
  return (
    all(row) ||
    all(column) ||
    (points.length === 4 && row(a, b) && row(c, d) && column(a, c) && column(b, d))
  );
}
export function uniqueChoiceLines(lines, labels = "ABCD") {
  const seen = [],
    unique = {};
  for (const [number, line] of Object.entries(lines)) {
    const lead = line.spans.find((span) => span.text.trim()),
      value = lead?.text.trim() ?? "";
    if (
      lead &&
      lead.flags & 16 &&
      labels.includes(value) &&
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
export function choiceMarkers(source, labels = "ABCD") {
  const options = Object.fromEntries(
    Array.from(labels, (label) => [label, []]),
  );
  const bold = Object.fromEntries(Array.from(labels, (label) => [label, []]));
  for (const [number, line] of Object.entries(uniqueChoiceLines(source, labels))) {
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
  if (Object.keys(markers).length === labels.length) return markers;
  const lines = uniqueChoiceLines(source, labels);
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
    const aligned = Array.from(labels)
      .reduce((sets, label) => sets.flatMap((set) => options[label].map((entry) => ({ ...set, [label]: entry }))), [{}])
      .filter((candidate) => regularChoices(candidate, labels));
    if (aligned.length === 1) return aligned[0];
    const separate = aligned.filter(
      (candidate) => !Object.values(candidate).some(glued),
    );
    if (separate.length === 1) return separate[0];
    // A formula can begin with a letter of its own ("C₂H₃BrCl₂"): the labels
    // are the letters that stand alone.
    const alone = separate.filter((candidate) =>
      Object.entries(candidate).every(([label, [number]]) => lines[number].spans.map((span) => span.text).join("").trim() === label));
    if (alone.length === 1) return alone[0];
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
