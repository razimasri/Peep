// Script/chemistry helpers from cambridge_notation.py, store_paper12_math.py,
// and written_notation.join_raised_powers at 1ba451e.
import { union } from "./geometry.js";
import { mhchem } from "./chemistry.js";

const normalDigits = "0123456789+-";
export const superscripts = "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻";
export const subscripts = "₀₁₂₃₄₅₆₇₈₉₊₋";
export const superscript = (text) =>
  translate(text, normalDigits, superscripts);
export const subscript = (text) => translate(text, normalDigits, subscripts);
const translate = (text, from, to) =>
  Array.from(text, (char) => {
    const index = from.indexOf(char);
    return index < 0 ? char : to[index];
  }).join("");
const normalize = (line) =>
  line.spans
    .map((span) => span.decoded_text ?? span.text)
    .join("")
    .trim();
export function scriptFragments(line) {
  const normal = line.spans.reduce((a, b) => (b.size > a.size ? b : a));
  return line.spans.map((span) => {
    const source = span.decoded_text ?? span.text,
      // Papers print a script's minus as a hyphen, an en dash or a minus sign.
      text = normalize({ spans: [span] }).replace(/[–−]/g, "-");
    const shift = normal.origin[1] - span.origin[1];
    if (
      span.size < normal.size * 0.85 &&
      Math.abs(shift) >= 1.1 &&
      /^[\d+-]+$/.test(text)
    ) {
      return [
        source.replace(
          source.trim(),
          translate(text, normalDigits, shift > 0 ? superscripts : subscripts),
        ),
        span.flags,
      ];
    }
    return [source, span.flags];
  });
}
export function scriptText(line) {
  return scriptFragments(line)
    .map(([text]) => text)
    .join("")
    .replace(/\s+(?=[₀₁₂₃₄₅₆₇₈₉⁰¹²³⁴⁵⁶⁷⁸⁹])/g, "")
    .trim();
}
export function scriptLatex(text, symbols, operator) {
  return text.replace(
    new RegExp("[" + symbols + "]+", "g"),
    (value) => operator + "{" + translate(value, symbols, normalDigits) + "}",
  );
}
// Chemistry is mhchem (see chemistry.js): digits after a symbol are subscripts there.
export const chemicalLatex = (text) => mhchem(text);
// Function names printed upright in mathematics, longest first so "sinh" is
// not "sin" and "h". LaTeX lacks \sech, \cosech and \cosec.
export const mathFunctions = ["arcsin", "arccos", "arctan", "cosech", "cosec", "sinh", "cosh", "tanh", "sech", "coth",
  "sin", "cos", "tan", "sec", "cot", "exp", "log", "lim", "arg", "ln"];
export const functionLatex = (name) =>
  ["cosech", "cosec", "sech"].includes(name) ? "\\operatorname{" + name + "}" : "\\" + name + " ";
export function operatorLatex(text) {
  return text
    .replaceAll("×", "\\times ")
    .replaceAll("÷", "\\div ")
    .replaceAll("−", "-")
    .replaceAll("–", "-")
    .replaceAll("→", "\\rightarrow ");
}
export function applyWrittenScripts(page, lines, raw, parts) {
  for (const part of parts) {
    const blocks = part.blocks.get(page) ?? [];
    for (const block of blocks) {
      if (block.kind !== "text" || block.lines.length !== 1) continue;
      const line = lines[block.lines[0]],
        original = normalize(line),
        value = part.text_overrides.get(block);
      if (!value || original.split(value).length !== 2) continue;
      const start = original.indexOf(value),
        styled = scriptText(line);
      if (Array.from(styled).length === Array.from(original).length)
        part.text_overrides.set(
          block,
          styled.slice(start, start + value.length),
        );
      else if (value === original) part.text_overrides.set(block, styled);
    }
    joinRaisedPowers(blocks, lines, raw, part.text_overrides);
    const live = new Set([...part.blocks.values()].flat());
    for (const mapping of [part.text_overrides, part.formulas]) {
      for (const block of mapping.keys())
        if (!live.has(block)) mapping.delete(block);
    }
  }
}
function joinRaisedPowers(blocks, lines, raw, text) {
  const candidates = blocks.filter(
    (block) =>
      block.kind === "text" &&
      !block.owner &&
      block.lines.length === 1 &&
      text.get(block),
  );
  const consumed = new Set();
  for (const raised of [...candidates].sort((a, b) => a.box[0] - b.box[0])) {
    if (consumed.has(raised) || raised.lines.length !== 1) continue;
    const first = lines[raised.lines[0]].spans[0],
      exponent = first.text.trim();
    if (!/^[+-]?[0-9]+$/.test(exponent)) continue;
    const styled = translate(exponent, normalDigits, superscripts);
    let tail = text.get(raised);
    if (tail === exponent) tail = styled;
    else if (!tail.startsWith(styled)) continue;
    for (const base of candidates) {
      if (
        base === raised ||
        consumed.has(base) ||
        base.lines.length !== 1 ||
        base.choice !== raised.choice
      )
        continue;
      let value = text.get(base);
      if (!/[\p{L}\p{N}_)]$/u.test(value)) continue;
      const line = lines[base.lines[0]],
        normal = line.spans.at(-1),
        size = normal.size,
        baseline = normal.origin[1];
      const gap = first.origin[0] - base.box[2],
        shift = baseline - first.origin[1];
      if (
        !(
          gap >= -0.1 * size &&
          gap <= 0.23 * size &&
          0.45 * size <= first.size &&
          first.size < 0.85 * size &&
          0.22 * size <= shift &&
          shift <= 0.72 * size
        )
      )
        continue;
      const unit = value.match(/\b(?:[cmkµ]?m)$/);
      if (unit) {
        if (/^[A-Za-z]{2}/.test(tail.slice(styled.length)))
          tail = styled + " " + tail.slice(styled.length);
        const ink = (raw[base.lines[0]] ?? []).filter((glyph) =>
            glyph.c.trim(),
          ),
          n = unit[0].length;
        if (
          ink.length > n &&
          ink
            .slice(-n)
            .map((glyph) => glyph.c)
            .join("") === unit[0]
        ) {
          const left = ink[ink.length - n - 1].bbox[2],
            right = ink[ink.length - n].bbox[0];
          const amounts = candidates.filter(
            (block) =>
              !consumed.has(block) &&
              block.choice === base.choice &&
              left <= block.box[0] &&
              block.box[0] < block.box[2] &&
              block.box[2] <= right &&
              /^\d+(?:\.\d+)?$/.test(text.get(block)) &&
              Math.abs(lines[block.lines[0]].spans[0].origin[1] - baseline) <
                0.1 * size,
          );
          if (amounts.length === 1) {
            const amount = amounts[0];
            value =
              value.slice(0, unit.index) + text.get(amount) + " " + unit[0];
            base.lines.push(...amount.lines);
            consumed.add(amount);
          }
        }
      }
      text.set(base, value + tail);
      base.lines.push(...raised.lines);
      base.box = union([base.box, raised.box]);
      consumed.add(raised);
      break;
    }
  }
  blocks.splice(
    0,
    blocks.length,
    ...blocks.filter((block) => !consumed.has(block)),
  );
  for (const block of consumed) text.delete(block);
}
// A line whose scripts are letters or symbols (Mr, ΔH⦵c) has no plain-text
// form, so it is written as LaTeX: a single base letter is a quantity symbol
// (italic M, H); words, units and script letters, which are descriptors (the
// r of Mr, the c of ΔHc), are upright text. Null when every script is digits
// and signs.
const symbolLatex = { "Δ": "\\Delta ", "∆": "\\Delta ", "δ": "\\delta ", "⦵": "\\ominus ", "×": "\\times ", "÷": "\\div ", "−": "-", "–": "-" };
// variables: the letters are italic products of quantities (mv, Fx), not words.
const latexPiece = (text, script = false, variables = false) =>
  text
    .replace(script ? /([A-Za-z]+(?: [A-Za-z]+)*)|( +)|(.)/gu : /([A-Za-z]{2,}(?: [A-Za-z]{2,})*)|( +)|(.)/gu, (_, word, space, char) =>
      word ? (variables ? word.replace(/ /g, "") : "\\text{" + word + "}") : space ? (variables ? " " : "\\ ") : symbolLatex[char] ?? char);
// An upright function name (cos θ) as its operator.
const functionName = (text, italic) => !italic && /^(?:sin|cos|tan|ln|log|exp)$/.test(text.trim())
  ? "\\" + text.trim() + " " : null;
// numbers: digit scripts count too (inside a fraction part, "λ₁" or "x²"
// is notation; in a prose line they are left to the unit and number rules),
// and base letters printed only in italic are variables (Fx², not "Fx").
export function scriptLineLatex(line, { numbers = false } = {}) {
  const spans = line.spans.map((span) => ({ span, text: (span.decoded_text ?? span.text).replace(/\s+/g, " ") })),
    ink = spans.filter(({ text }) => text.trim());
  if (!ink.length) return null;
  const normal = ink.reduce((a, b) => (b.span.size > a.span.size ? b : a)).span;
  let letters = false, latex = "", base = "", upright = false;
  // In a fraction part each span is read by its own style: italic letters
  // are variables, upright words text, upright function names operators.
  const segments = [];
  const flush = (value) => numbers
    ? segments.splice(0).map(([piece, italic], index, all) =>
        functionName(piece, italic) ?? latexPiece(index === all.length - 1 ? piece.replace(/\s+$/, value) : piece, false, italic)).join("")
    : latexPiece(base.replace(/\s+$/, value), false, false);
  for (const { span, text } of spans) {
    const shift = normal.origin[1] - span.origin[1];
    if (text.trim() && span.size < normal.size * 0.85 && Math.abs(shift) >= 1.1) {
      if (numbers || !/^[\d+\-–−]+$/.test(text.trim())) letters = true;
      // A raised o, ° or θ on ΔH, ΔG or ΔS is the standard-state sign ⦵; a
      // script attaches to the symbol before it, across padding spaces.
      const standard = shift > 0 && /^[o°θ⊖⦵]$/.test(text.trim()) && /[Δ∆][HGSU]\s*$/.test(base);
      latex += flush("") + (shift > 0 ? "^{" : "_{") +
        (standard ? "\\ominus" : latexPiece(text.trim(), true).trim()) + "}";
      base = /\s$/.test(text) ? " " : "";
      if (base) segments.push([base, true]);
      upright = false;
    } else {
      base += text;
      segments.push([text, Boolean(span.flags & 2) || !/[A-Za-z]/.test(text)]);
      if (/[A-Za-z]/.test(text) && !(span.flags & 2)) upright = true;
    }
  }
  latex += flush(base.match(/\s+$/)?.[0] ?? "");
  if (numbers && !letters && /[A-Za-z]/.test(base)) letters = true;
  // "=" is spaced by LaTeX itself.
  latex = latex.replace(/(?:\\ )*=(?:\\ )*/g, " = ");
  return letters ? latex.trim().replace(/^(?:\\ )+|(?:\\ ?)+$/g, "").trim() : null;
}
// Symbols with letter or symbol scripts inside prose (ΔH⦵c, Mr): the short
// token before the scripts plus the scripts, as [printed text, LaTeX]. The
// token must hold a letter, so ordinals ("1st") stay text.
export function scriptClusters(line) {
  const text = (span) => span.decoded_text ?? span.text,
    ink = line.spans.filter((span) => text(span).trim());
  if (!ink.length) return [];
  const normal = ink.reduce((a, b) => (b.size > a.size ? b : a)),
    script = (span) =>
      Boolean(text(span).trim()) && span.size < normal.size * 0.85 && Math.abs(normal.origin[1] - span.origin[1]) >= 1.1,
    letters = (span) => script(span) && !/^[\d+\-–−]+$/.test(text(span).trim()),
    found = [];
  for (let index = 1; index < line.spans.length; index++) {
    const before = line.spans[index - 1];
    if (!letters(line.spans[index]) || script(before)) continue;
    let token = text(before).match(/[^\s,;:()]{1,3}$/)?.[0];
    if (!token || !/\p{L}/u.test(token)) continue;
    // A Δ printed tight before the symbol, in its own span, is part of it (∆Hf).
    const delta = text(line.spans[index - 2] ?? { text: "" }).match(/[Δ∆δ]$/)?.[0];
    if (delta && token === text(before)) token = delta + token;
    let last = index;
    while (last + 1 < line.spans.length && script(line.spans[last + 1])) last++;
    const scripts = line.spans.slice(index, last + 1),
      latex = scriptLineLatex({ spans: [{ ...before, text: token, decoded_text: undefined }, ...scripts] });
    if (latex) found.push([token + scripts.map((span) => text(span).trim()).join(""), latex]);
    index = last;
  }
  return found;
}
