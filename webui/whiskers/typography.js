// Pure ports of measured-pitch and offset-digit rules in evidence.py at 1ba451e.
import { union } from "./geometry.js";

// Build ranges only after spacing, bidi and split-line repairs. A changed
// character count cannot safely carry source offsets into decoded text.
export function applyOutlineStyles(spans, chars) {
  if (!chars?.some(c => c.outlineStyle) ||
      chars.map(c => c.c).join("") !== spans.map(s => s.text).join("")) return;
  let start = 0;
  for (const span of spans) {
    const text = Array.from(span.text), own = chars.slice(start, start + text.length);
    start += text.length;
    if (span.decoded_text != null && Array.from(span.decoded_text).length !== text.length) continue;
    const ranges = [];
    for (const [index, { outlineStyle }] of own.entries()) {
      if (!outlineStyle) continue;
      const last = ranges.at(-1);
      if (last?.end === index && last.bold === outlineStyle.bold && last.italic === outlineStyle.italic) last.end++;
      else ranges.push({ start: index, end: index + 1, ...outlineStyle, evidence: "verified_outline" });
    }
    if (!ranges.length) continue;
    span.style_ranges = [...(span.style_ranges ?? []), ...ranges];
    // Layout readers use whole-span flags for headings and labels. Never
    // promote a mixed or partially identified span because one letter is bold.
    const ink = own.filter(c => c.c.trim());
    if (ink.length && ink.every(c => c.bold === true)) span.flags |= 16;
    else if (ink.some(c => c.bold === false)) span.flags &= ~16;
  }
}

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
// The same rule across several spans: a full-size glyph stepping 0.4 em or
// more off the baseline of the full-size glyph before it starts another
// printed line, such as the numerator F of a fraction drawn just above the
// prose it closes ("What is F₁/F₂?", the F level with "What is"). Smaller
// glyphs are scripts and stay with the glyph before them. Each piece keeps
// its own spans, cut at the step.
function splitSteppedSpans(line, chars) {
  const full = Math.max(...chars.filter((c) => !space(c.c)).map((c) => c.size));
  const large = (c) => !space(c.c) && c.size >= 0.85 * full;
  const cuts = [];
  let last = null;
  chars.forEach((c, index) => {
    if (!large(c)) return;
    if (last && Math.abs(c.origin[1] - last.origin[1]) >= 0.4 * full) {
      if (c.bbox[0] < last.bbox[2] - 0.1) cuts.push(-1);
      cuts.push(index);
    }
    last = c;
  });
  if (!cuts.length || cuts.includes(-1)) return [line];
  // Each span's characters, in order, and its decoded text cut alike.
  let at = 0;
  const pieces = line.spans.map((span) => {
    const length = Array.from(span.text).length,
      range = [at, at + length];
    at += length;
    return { span, range };
  });
  if (pieces.some(({ span }) => span.decoded_text != null && Array.from(span.decoded_text).length !== Array.from(span.text).length))
    return [line];
  const bounds = [0, ...cuts, chars.length];
  const result = [];
  for (let g = 0; g + 1 < bounds.length; g++) {
    const [from, to] = [bounds[g], bounds[g + 1]];
    // Blanks at a cut join neither line's text or width (a lone sign keeps
    // its own); their height stays.
    let [first, last] = [from, to];
    while (first < last && space(chars[first].c)) first++;
    while (last > first && space(chars[last - 1].c)) last--;
    const across = first < last ? union(chars.slice(first, last).map((c) => c.bbox)) : null;
    const spans = pieces.flatMap(({ span, range }) => {
      const a = Math.max(from, range[0]), b = Math.min(to, range[1]),
        [ta, tb] = [Math.max(first, a), Math.min(last, b)];
      if (ta >= tb) return [];
      const own = chars.slice(a, b),
        cut = (value) => Array.from(value).slice(ta - range[0], tb - range[0]).join(""),
        bbox = union(own.map((c) => c.bbox));
      [bbox[0], bbox[2]] = [Math.max(bbox[0], across[0]), Math.min(bbox[2], across[2])];
      return [{
        ...span,
        text: cut(span.text),
        ...(span.decoded_text != null ? { decoded_text: cut(span.decoded_text) } : {}),
        origin: own[0].origin,
        bbox,
      }];
    });
    while (spans.length && space(spans.at(-1).text)) spans.pop();
    while (spans.length && space(spans[0].text)) spans.shift();
    if (!spans.length) continue;
    const bbox = union(spans.map((span) => span.bbox)).map((v) => Math.round(v * 100) / 100);
    result.push({ ...line, text: spans.map((span) => span.text).join("").trim(), bbox, spans });
  }
  return result.length > 1 ? result : [line];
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
  // One inked span whose glyphs step 0.4 em or more off their baseline, left
  // to right, is separate printed lines: "1 2" stacked corner to corner, or a
  // repeat-unit "n" set at full size below a bracket's "H" ("H n").
  // Superscript rise (about a third of an em) stays on its line.
  const inked = spans.filter((s) => !space(s.text));
  if (inked.length > 1 && text === spans.map((s) => s.text).join("")) return splitSteppedSpans(line, chars);
  if (inked.length !== 1 || text !== spans.map((s) => s.text).join("")) return [line];
  const groups = [];
  for (const c of chars) {
    const group = groups.at(-1);
    const last = group?.findLast((g) => !space(g.c));
    if (space(c.c)) group?.push(c);
    else if (last && Math.abs(c.origin[1] - last.origin[1]) < 0.4 * inked[0].size) group.push(c);
    else groups.push([c]);
  }
  for (const group of groups) while (space(group.at(-1).c)) group.pop();
  if (
    groups.length < 2 ||
    groups.some((group, index) => index && group[0].bbox[0] < groups[index - 1].at(-1).bbox[2] - 0.1)
  )
    return [line];
  return digitLines(line, groups, groups.map(() => inked[0]));
}
