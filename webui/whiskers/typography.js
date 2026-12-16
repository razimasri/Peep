// Pure ports of measured-pitch and offset-digit rules in evidence.py at 1ba451e.
import { union } from "./geometry.js";
const alpha = (value) => /^\p{L}$/u.test(value);
const alnum = (value) => /^[\p{L}\p{N}]$/u.test(value);
const space = (value) => /^\s+$/u.test(value);
const round = (value) => Math.round(value * 1000) / 1000;
function median(values) {
  const ordered = [...values].sort((a, b) => a - b),
    middle = ordered.length >> 1;
  return ordered.length % 2
    ? ordered[middle]
    : (ordered[middle - 1] + ordered[middle]) / 2;
}
export function fixedPitchEvidence(input) {
  const text = input.map((c) => c.c).join("");
  const leader = text.search(/(?:[.\u2026]\s*){5,}/);
  const chars =
    leader < 0
      ? input
      : input.slice(0, Array.from(text.slice(0, leader)).length);
  if (
    chars.length < 8 ||
    new Set(chars.filter((c) => !space(c.c)).map((c) => c.c)).size < 5 ||
    chars.filter((c) => alpha(c.c)).length < 2
  )
    return null;
  const steps = chars.slice(1).map((c, i) => c.origin[0] - chars[i].origin[0]);
  const pitch = median(steps);
  if (
    pitch <= 0 ||
    steps.filter((step) => Math.abs(step - pitch) <= pitch * 0.03).length <
      steps.length * 0.95
  )
    return null;
  return { advance: round(pitch), samples: steps.length };
}
export function inlineFixedPitch(chars, advances) {
  if (advances.size !== 1) return [];
  const advance = [...advances][0],
    text = chars.map((c) => c.c),
    runs = [];
  let start = null;
  for (let index = 0; index <= chars.length; index++) {
    const char = chars[index];
    let matches =
      char &&
      (space(char.c) ||
        Math.abs(char.bbox[2] - char.bbox[0] - advance) <= advance * 0.03);
    if (matches && index && start !== null) {
      const previous = chars[index - 1];
      matches =
        (space(previous.c) ||
          Math.abs(char.origin[0] - previous.origin[0] - advance) <=
            advance * 0.03) &&
        Math.abs(char.origin[1] - previous.origin[1]) <= advance * 0.03;
    }
    if (matches) {
      start ??= index;
      continue;
    }
    if (start !== null) {
      const value = text.slice(start, index).join("").trim();
      if (
        Array.from(value).length >= 4 &&
        new Set(value).size >= 3 &&
        (!start || !alnum(text[start - 1])) &&
        (index === text.length || !alnum(text[index]))
      ) {
        runs.push({
          start,
          end: index,
          monospace: true,
          font_family: "monospace",
          advance,
        });
      }
      start = null;
    }
  }
  return runs;
}
function digitLines(line, groups, spans) {
  return groups.map((group, index) => {
    const box = union(group.map((c) => c.bbox)).map(
      (v) => Math.round(v * 100) / 100,
    );
    const span = {
      ...spans[index],
      text: group
        .map((c) => c.c)
        .join("")
        .trim(),
      origin: group[0].origin,
      bbox: box,
    };
    return { ...line, text: span.text, bbox: box, spans: [span] };
  });
}
export function splitOffsetDigits(line, chars) {
  const { spans } = line;
  const text = chars.map((c) => c.c).join("");
  if (
    spans.length === 2 &&
    spans.every((s) => /^\d+$/.test(s.text.trim())) &&
    spans[0].size < 0.85 * spans[1].size &&
    spans[1].origin[1] - spans[0].origin[1] > 0.4 * spans[0].size &&
    text === spans.map((s) => s.text).join("")
  ) {
    const cut = Array.from(spans[0].text).length;
    const groups = [chars.slice(0, cut), chars.slice(cut)].map((group) =>
      group.filter((c) => !space(c.c)),
    );
    if (
      groups.every((group) => group.length) &&
      groups[1][0].bbox[0] - groups[0].at(-1).bbox[2] > spans[1].size
    ) {
      return digitLines(line, groups, spans);
    }
  }
  if (
    spans.length !== 1 ||
    chars.length !== 2 ||
    !/^\d{2}$/.test(spans[0].text) ||
    text !== spans[0].text
  )
    return [line];
  const [first, second] = chars;
  if (
    Math.abs(first.origin[1] - second.origin[1]) < 0.55 * spans[0].size ||
    second.bbox[0] < first.bbox[2] - 0.1
  )
    return [line];
  return digitLines(line, [[first], [second]], [spans[0], spans[0]]);
}
