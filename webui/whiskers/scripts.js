// Script/chemistry helpers from cambridge_notation.py, store_paper12_math.py,
// and written_notation.join_raised_powers at 1ba451e.
import { union } from "./geometry.js";
import { isElement, mhchem } from "./chemistry.js";
import { greekLatex } from "./greek.js";
import { isItalic } from "./text-styles.js";

const normalDigits = "0123456789+-";
// The opening of a root by its sign and the glyph before it, its index when
// the sign has none of its own (radicals.js: ⁶√x, ⁿ√x).
export const rootOpening = (sign, before) => {
  const index = sign === "∛" ? "3" : sign === "∜" ? "4" : before?.rootIndex ? "56789n"["⁵⁶⁷⁸⁹ⁿ".indexOf(before.c)] : "";
  return index ? "\\sqrt[" + index + "]{" : "\\sqrt{";
};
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
// A line's full-size span: its largest. Enlarged brackets alone are not
// counted where the line holds a word ("(" at 14.8 pt in "values of tan(β −
// α" of 11 pt, whose runs are no scripts); beside scripts only (")²") the
// bracket is the full size. Tall modulus bars count as brackets ("|2x + 10|"
// with 16 pt bars round 11.5 pt figures, once read "|²x ⁺¹⁰|").
export function largest(spans) {
  const lettered = spans.filter((span) => !/^[()[\]{}|\s]*$/u.test(span.decoded_text ?? span.text));
  return (lettered.some((span) => /\p{L}{3}/u.test(span.decoded_text ?? span.text)) ? lettered : spans).reduce((a, b) => (b.size > a.size ? b : a));
}
export function scriptFragments(line) {
  const normal = largest(line.spans);
  return line.spans.map((span) => {
    const source = span.decoded_text ?? span.text,
      // Papers print a script's minus as a hyphen, an en dash or a minus sign.
      // A hair space may part a script's sign from its digits ("10– 4 F").
      text = normalize({ spans: [span] }).replace(/[–−]/g, "-").replace(/^([+-])[ \u2009\u200a\u202f](?=\d+$)/, "$1");
    // Measured across the writing: along a line turned on its side (a y
    // axis's title) the characters' heights on the page all differ.
    const [dx, dy] = Math.abs(line.direction?.[1] ?? 0) > 0.01 ? line.direction : [1, 0],
      shift = (normal.origin[1] - span.origin[1]) * dx - (normal.origin[0] - span.origin[0]) * dy;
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
// A space before a script is padding (the italic l of Cl prints one that the
// subscript overlaps, or sets it small), except a word gap before a script
// that opens a symbol: a prescript ("atom of ₉F", "ion of ⁵⁶Fe", "as ⁹⁰₃₈Sr",
// or a mass number ending its line after an upright word, its symbol set as
// the next line; after an italic symbol a raised number is its power). A word gap
// is set at the line's size and ends before the script starts. Kept gaps are
// marked "\u0000" here, one per character, so positions stay aligned.
// Chemistry papers print the l of Cl and Al as an italic script l followed by
// a space set small or overlapped by the next glyph: padding, not a word gap
// ("LiAl H₄", "NaCl (aq)"). A variable l before a word has a full space.
function scriptLPadding(spans, index) {
  const space = spans[index], l = spans[index - 1], next = spans[index + 1];
  if (!l || !next || !space.bbox || !next.bbox || (space.decoded_text ?? space.text).trim() || !/^\S/.test(next.decoded_text ?? next.text) ||
      !/l$/.test(l.decoded_text ?? l.text) || !isItalic(l)) return false;
  const lText = l.decoded_text ?? l.text,
    capital = lText.length > 1 ? lText.at(-2) : (spans[index - 2] && !isItalic(spans[index - 2]) ? (spans[index - 2].decoded_text ?? spans[index - 2].text).at(-1) : null);
  if (!capital || !isElement(capital + "l")) return false;
  const width = space.bbox[2] - space.bbox[0];
  return space.size < l.size * 0.85 || space.bbox[2] - next.bbox[0] > width * 0.4;
}
function markedScriptText(line) {
  // (The hair space dropped between a script's sign and its digits keeps its place.)
  const fragments = scriptFragments(line).map(([text], index) =>
      Array.from(line.spans[index].decoded_text ?? line.spans[index].text).length === Array.from(text).length + 1 ? text.replace(/^(\s*[⁺⁻₊₋])/, "$1\u0001") : text),
    normal = largest(line.spans);
  for (let index = 1; index < fragments.length; index++)
    if (scriptLPadding(line.spans, index)) fragments[index] = "\u0001".repeat(fragments[index].length);
  for (let index = 1; index < fragments.length; index++) {
    const before = line.spans[index - 1], span = line.spans[index],
      gap = fragments[index - 1].match(/\s+$/)?.[0];
    const rest = fragments.slice(index + 1).join("");
    if (!gap || !/^[₀₁₂₃₄₅₆₇₈₉⁰¹²³⁴⁵⁶⁷⁸⁹]+$/.test(fragments[index]) ||
        !(/^[₀₁₂₃₄₅₆₇₈₉⁰¹²³⁴⁵⁶⁷⁸⁹]*\p{L}/u.test(rest) ||
          (!rest.trim() && /^[⁰¹²³⁴⁵⁶⁷⁸⁹]+$/.test(fragments[index]) && !isItalic(before))))
      continue;
    if (before.bbox && span.bbox && before.size >= normal.size * 0.85 && span.bbox[0] >= before.bbox[2] - 0.1)
      fragments[index - 1] = fragments[index - 1].slice(0, -gap.length) + "\u0000".repeat(gap.length);
  }
  // A charge or sign script after its symbol is set the same way: the
  // space before it is padding where the sign starts inside it (an italic
  // "V " span's own space under the ⁺ of V⁺), or where it is a hair space
  // the sign touches (Br ⁻).
  for (let index = 1; index < fragments.length; index++) {
    const before = line.spans[index - 1], span = line.spans[index], space = fragments[index - 1];
    if (!/^[⁰¹²³⁴⁵⁶⁷⁸⁹₀₁₂₃₄₅₆₇₈₉]*[⁺⁻₊₋]$/.test(fragments[index].trim()) || !before.bbox || !span.bbox) continue;
    const gap = space.at(-1) ?? "", head = space.length > 1 ? space.slice(0, -1) : fragments[index - 2] ?? "";
    if (!/^[ \u2009\u200a\u202f]$/.test(gap) || !/[\p{L})\]]$/u.test(head)) continue;
    if (gap === " " ? span.bbox[0] <= before.bbox[2] - normal.size * 0.1 : span.bbox[0] - before.bbox[2] <= normal.size * 0.05)
      fragments[index - 1] = space.slice(0, -1) + "\u0001";
  }
  // (So is one between a number and its signed power, the thin space of 10 ⁻²³.)
  return fragments.join("").replace(/\s+(?=[₀₁₂₃₄₅₆₇₈₉⁰¹²³⁴⁵⁶⁷⁸⁹])|(?<=\d)\s(?=[⁺⁻]\u0001?[⁰¹²³⁴⁵⁶⁷⁸⁹])/g, (run) => "\u0001".repeat(run.length));
}
const unmark = (text) => text.replace(/\u0001/g, "").replace(/\u0000/g, " ");
export function scriptText(line) {
  return unmark(markedScriptText(line)).trim();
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
  "sin", "cos", "tan", "sec", "cot", "exp", "log", "lim", "arg", "ln", "lg"];
export const functionLatex = (name) =>
  ["cosech", "cosec", "sech", "Im", "Re"].includes(name) ? "\\operatorname{" + name + "}" : "\\" + name + " ";
export function operatorLatex(text) {
  return text
    .replaceAll("×", "\\times ")
    .replaceAll("÷", "\\div ")
    .replaceAll("−", "-")
    .replaceAll("–", "-")
    .replaceAll("→", "\\rightarrow ");
}
// Small raised or lowered spans of a line. MuPDF ends a line after a
// superscript, and where a charge stacks over a subscript (MnO₄⁻), so the
// layouts join such pieces (mcq-layout.js joins, joinStackedCharges).
export function rowScripts(line) {
  const ink = line.spans.filter((span) => span.text.trim());
  if (!ink.length) return { endsRaised: false, endsLowered: false, startsRaised: false, lowered: false };
  const main = largest(ink),
    shift = (span) =>
      span.size < main.size * 0.85
        ? (span.origin[1] - main.origin[1]) / main.size
        : 0;
  return {
    endsRaised: shift(ink.at(-1)) <= -0.12,
    endsLowered: shift(ink.at(-1)) >= 0.12,
    startsRaised: shift(ink[0]) <= -0.12,
    lowered: ink.some((span) => shift(span) >= 0.12),
  };
}
// An ion charge printed as its own small raised line ("–", "2+") touching the
// end of a formula line: charge line → formula line.
export function ionCharges(lines, assigned) {
  const result = new Map();
  for (const [number, line] of Object.entries(lines)) {
    if (assigned.has(number) || !/^\d?[+\-–−]$/.test(normalize(line))) continue;
    const sign = line.spans.find((span) => span.text.trim());
    const host = Object.entries(lines).find(([other, candidate]) => {
      if (other === number || assigned.has(other)) return false;
      const ink = candidate.spans.filter((span) => span.text.trim());
      if (!ink.length || !/\p{Lu}/u.test(normalize(candidate))) return false;
      const main = ink.reduce((a, b) => (b.size > a.size ? b : a));
      return (
        sign.size < main.size * 0.85 &&
        sign.origin[1] <= main.origin[1] - main.size * 0.12 &&
        sign.origin[1] >= main.origin[1] - main.size &&
        Math.abs(sign.bbox[0] - candidate.bbox[2]) <= main.size * 0.3 &&
        candidate.bbox[0] < sign.bbox[0]
      );
    });
    if (host) result.set(number, host[0]);
  }
  return result;
}
// A charge stacked over a formula's closing subscript ("One MnO₄" | "⁻ ion
// reacts …"): two touching pieces of one printed row, the left ending
// lowered and the right opening with a raised charge, are one line with no
// space between (the MCQ layout's rule, mcq-layout.js joins). A raised digit
// alone is no charge (the ¹ over ₃ of a stacked ⅓).
function joinStackedCharges(blocks, lines, text) {
  const single = (block) => block.kind === "text" && !block.owner && block.lines.length === 1 && text.get(block);
  for (const right of [...blocks]) {
    if (!single(right) || !blocks.includes(right) || !rowScripts(lines[right.lines[0]]).startsRaised ||
        !/^[⁰¹²³⁴⁵⁶⁷⁸⁹]*[⁺⁻]/.test(text.get(right).trimStart())) continue;
    const height = right.box[3] - right.box[1];
    const left = blocks.find((block) => block !== right && single(block) && block.choice === right.choice &&
      Math.min(block.box[3], right.box[3]) - Math.max(block.box[1], right.box[1]) > height * 0.5 &&
      right.box[0] >= block.box[2] - height * 0.3 && right.box[0] - block.box[2] <= height * 0.3 &&
      rowScripts(lines[block.lines[0]]).endsLowered);
    if (!left) continue;
    text.set(left, text.get(left).trimEnd() + text.get(right).trimStart());
    left.lines.push(...right.lines);
    left.box = union([left.box, right.box]);
    blocks.splice(blocks.indexOf(right), 1);
    text.delete(right);
  }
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
      // Scripts are placed character for character: padding dropped before
      // a script (scriptText) shortens the text but moves nothing else.
      const start = original.indexOf(value),
        source = line.spans.map((span) => span.decoded_text ?? span.text).join(""),
        lead = source.length - source.trimStart().length,
        marked = markedScriptText(line);
      if (marked.length === source.length)
        part.text_overrides.set(block, unmark(marked.slice(lead + start, lead + start + value.length)));
    }
    joinStackedCharges(blocks, lines, part.text_overrides);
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
// The standard-state sign ⦵ printed as a raised script-size o, ° or θ (or an
// o overstruck by a dash, "o–" no wider than one glyph) on H, G, S, U or E,
// Δ-prefixed or not: ΔH⦵, S⦵, E⦵. before is the text printed before it.
export function standardState(span, before) {
  const script = (span.decoded_text ?? span.text).trim(),
    overstruck = /^o[–−-]$/.test(script) && span.bbox && span.bbox[2] - span.bbox[0] <= span.size * 0.75;
  return (/^[o°θ⊖⦵]$/.test(script) || overstruck) &&
    /(?:[Δ∆][HGSU]|(?<![\p{L}\p{N}])[EHGS])\s*$/u.test(before);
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
  const normal = largest(ink.map(({ span }) => span));
  let letters = false, latex = "", base = "", upright = false, open = "";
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
      const standard = shift > 0 && standardState(span, base);
      const main = flush(""), side = shift > 0 ? "^{" : "_{", inner = (standard ? "\\ominus" : latexPiece(text.trim(), true).trim()) + "}";
      // (Pieces of one script stay one: the δ and + of Cδ⁺.)
      latex = !main && side === open ? latex.slice(0, -1) + (/\\[A-Za-z]+\}$/.test(latex) && /^[A-Za-z]/.test(inner) ? " " : "") + inner : latex + main + side + inner;
      open = side;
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
  const normal = largest(ink),
    script = (span) =>
      Boolean(text(span).trim()) && span.size < normal.size * 0.85 && Math.abs(normal.origin[1] - span.origin[1]) >= 1.1,
    letters = (span) => script(span) && !/^[\d+\-–−]+$/.test(text(span).trim()),
    found = [];
  for (let index = 1; index < line.spans.length; index++) {
    let at = index - 1, padding = "";
    if (!letters(line.spans[index]) || script(line.spans[at])) continue;
    // The standard-state sign may sit in a padding space after its symbol
    // ("ΔH ⦵c" in one font, its space in another).
    if (at > 0 && !text(line.spans[at]).trim() && standardState(line.spans[index], text(line.spans[at - 1])))
      padding = text(line.spans[at--]);
    const before = line.spans[at];
    let token = text(before).match(/[^\s,;:()]{1,3}$/)?.[0];
    if (!token || !/\p{L}/u.test(token)) continue;
    // A Δ printed tight before the symbol, in its own span, is part of it (∆Hf).
    const delta = text(line.spans[at - 1] ?? { text: "" }).match(/[Δ∆δ]$/)?.[0];
    if (delta && token === text(before)) token = delta + token;
    let last = index;
    while (last + 1 < line.spans.length && script(line.spans[last + 1])) last++;
    const scripts = line.spans.slice(index, last + 1),
      latex = scriptLineLatex({ spans: [{ ...before, text: token, decoded_text: undefined }, ...scripts] });
    // (As the line's text spells it: digits as Unicode scripts, ΔH⦵₁.)
    const printed = scripts.map((span) => (/^[\d+\-–−]+$/.test(text(span).trim())
      ? scriptText({ spans: [{ ...before, text: "x", decoded_text: undefined }, { ...span, text: text(span).trim(), decoded_text: undefined }] }).slice(1)
      : text(span).trim())).join("");
    if (latex) found.push([token + padding + printed, latex]);
    index = last;
  }
  return found;
}
// A script printed in pieces (e^{2t}, 4^{n+2}, 3^{−x}, x_{n+1}, 800e^{kt}):
// smaller glyphs on one raised or lowered baseline, each set against the last,
// are one script whatever they hold. The base is the full-size glyph they are
// set against: a letter that does not end a word, or a number. Digit and sign
// scripts have Unicode forms (scriptText) and a lone letter is a variable's
// script (inline-math.js lineScripts), so only runs mixing letters with
// digits or signs, or raised letters, are returned; raised letters must be
// italic, so ordinals ("1st") stay text. A word is a base in two cases, and
// then a lone raised letter is its script too: an upright function name
// (cos^{n−1}x, sec^{n}x) and an italic symbol that starts with a capital
// (the allele Hb^{A}). glyphs are the line's raw glyphs; first and last are
// ink glyph indices (base start, script end).
// (A glyph smaller again than the run's first and raised or lowered against
// it is a script of the run's own: the 2 of e^{−x²}.)
export const runLatex = (glyphs) => {
  const level = glyphs.find((glyph) => glyph.c.trim() && glyph.size && glyph.origin);
  let inner = "", out = "";
  for (const glyph of glyphs) {
    const shift = level && glyph.size && glyph.origin && glyph.size < level.size * 0.85 ? (level.origin[1] - glyph.origin[1]) / level.size : 0,
      side = shift >= 0.15 && shift <= 0.9 ? "^" : shift <= -0.1 && shift >= -0.6 ? "_" : "";
    if (side !== inner) out += (inner ? "}" : "") + (side ? side + "{" : "");
    inner = side;
    out += /[A-Za-z]/.test(glyph.c) && !(isItalic(glyph) || /slant/i.test(glyph.font ?? ""))
      ? "\\mathrm{" + glyph.c + "}"
      : /[–−-]/.test(glyph.c) ? "-" : glyph.c;
  }
  return (out + (inner ? "}" : "")).replace(/\}\\mathrm\{/g, "");
};
export function scriptRuns(glyphs) {
  const ink = (glyphs ?? []).filter((glyph) => glyph.c.trim()),
    runs = [],
    letter = (glyph) => /^\p{L}$/u.test(glyph?.c ?? ""),
    italic = (glyph) => isItalic(glyph) || /slant/i.test(glyph.font ?? "");
  for (let index = 0; index + 1 < ink.length; index++) {
    const base = ink[index],
      size = base.size,
      first = ink[index + 1],
      shift = (base.origin[1] - first.origin[1]) / size;
    if (
      first.size >= size * 0.85 ||
      !(shift >= 0.2 && shift <= 0.75) && !(shift <= -0.1 && shift >= -0.6) ||
      Math.abs(first.bbox[0] - base.bbox[2]) > size * 0.25
    )
      continue;
    let last = index + 1;
    while (
      last + 1 < ink.length &&
      Math.abs(ink[last + 1].origin[1] - first.origin[1]) <= size * 0.12 &&
      Math.abs(ink[last + 1].size - first.size) <= first.size * 0.2 &&
      ink[last + 1].bbox[0] - ink[last].bbox[2] >= -size * 0.2 &&
      ink[last + 1].bbox[0] - ink[last].bbox[2] <= size * 0.25
    )
      last++;
    const at = index,
      script = ink.slice(at + 1, last + 1),
      value = script.map((glyph) => glyph.c).join(""),
      raisedRun = shift > 0;
    index = last - 1;
    // The base: a number, a letter that is not the end of a word, or a word.
    let from = at,
      name = null;
    const touching = (a, b) =>
      b.bbox[0] - a.bbox[2] < size * 0.15 && Math.abs(a.origin[1] - b.origin[1]) < size * 0.05 && a.size >= size * 0.85;
    if (/^\d$/.test(base.c))
      while (from > 0 && /^[\d.]$/.test(ink[from - 1].c) && touching(ink[from - 1], ink[from])) from--;
    else if (!letter(base)) continue;
    // (An italic letter before an upright one is another symbol: the t of te^{2t}.)
    else if (from > 0 && letter(ink[from - 1]) && touching(ink[from - 1], base) && italic(ink[from - 1]) === italic(base)) {
      while (from > 0 && letter(ink[from - 1]) && touching(ink[from - 1], ink[from])) from--;
      const word = ink.slice(from, at + 1),
        text = word.map((glyph) => glyph.c).join("");
      if (word.every((glyph) => !italic(glyph)) && mathFunctions.includes(text)) name = functionLatex(text).trimEnd();
      else if (!(raisedRun && word.every(italic) && /^\p{Lu}/u.test(text))) continue;
      else name = runLatex(word);
    }
    if (
      (script.length < 2 && !(name && letter(script[0]))) ||
      !/^[\p{L}\d+\-–−]+$/u.test(value) ||
      !/\p{L}/u.test(value) ||
      (!raisedRun && !/[\d+\-–−]/.test(value)) ||
      (raisedRun && script.some((glyph) => /[A-Za-z]/.test(glyph.c) && !italic(glyph)))
    )
      continue;
    const head = ink.slice(from, at + 1);
    if (head[0].c === ".") continue;
    runs.push({
      first: from,
      last,
      latex: greekLatex((name ?? runLatex(head)) + (raisedRun ? "^{" : "_{") + runLatex(script) + "}"),
      box: union([...head, ...script].map((glyph) => glyph.bbox)),
      font_family: base.font,
      font_size: size,
      bounds_evidence: "glyph_boxes",
    });
  }
  return runs;
}
// Script runs in written text blocks, after inline notation. A run replaces
// the formulas inside it (4^{n} of 4^{n+2}) and gives way to one that covers
// or crosses it. Characters are matched to glyphs as inline notation does,
// ignoring spacing and scripts already written in Unicode. Labels a figure
// owns are read too (a fraction bar's group claims S_{2n} over S_{2n+1}): a
// run stays inside its block, so no label leaves its figure.
const plainScript = (char) => {
  if (/[–−]/.test(char)) return "-";
  const index = Math.max(superscripts.indexOf(char), subscripts.indexOf(char));
  return index < 0 ? char : normalDigits[index];
};
export function writtenScriptRuns(page, raw, parts) {
  for (const part of parts)
    for (const block of part.blocks.get(page) ?? []) {
      const value = part.text_overrides.get(block);
      if (block.kind !== "text" || !value) continue;
      const source = [],
        found = [];
      for (const id of block.lines) {
        const ink = (raw[id] ?? []).filter((glyph) => glyph.c.trim()),
          starts = [];
        for (const glyph of ink) {
          starts.push(source.length);
          for (const char of Array.from(glyph.c)) source.push(plainScript(char));
        }
        for (const run of scriptRuns(raw[id]))
          found.push({
            ...run,
            from: starts[run.first],
            to: starts[run.last] + Array.from(ink[run.last].c).length - 1,
          });
      }
      if (!found.length) continue;
      const places = Array.from(value)
          .map((char, index) => [plainScript(char), index])
          .filter(([char]) => char.trim()),
        stored = places.map(([char]) => char).join(""),
        whole = source.join(""),
        at = whole.indexOf(stored);
      if (!stored || at < 0 || whole.indexOf(stored, at + 1) >= 0) continue;
      let formulas = [...(part.formulas.get(block) ?? [])];
      for (const { first, last, from, to, ...run } of found) {
        if (from - at < 0 || to - at >= places.length) continue;
        const start = places[from - at][1],
          end = places[to - at][1] + 1;
        if (formulas.some((span) => span.start < end && start < span.end && (span.start < start || span.end > end)))
          continue;
        formulas = formulas.filter((span) => span.end <= start || span.start >= end);
        formulas.push({ start, end, ...run });
      }
      if (formulas.length) part.formulas.set(block, formulas.sort((a, b) => a.start - b.start));
    }
}
