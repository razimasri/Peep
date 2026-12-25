// A printed symbol Peep could not name (whiskers/unread-symbols.js), drawn
// from its stored shape: { path, box, advance }, thousandths of an em from the
// glyph's origin on the baseline, y down. The shape came from a PDF, so
// nothing of it is used unless every part has the stored form. A symbol
// without a usable shape stays U+FFFD.
const SVG = "http://www.w3.org/2000/svg";
const LABEL = "symbol not recognised";
const PATH = /^(?:M-?\d{1,5} -?\d{1,5}(?:L-?\d{1,5} -?\d{1,5}|Q-?\d{1,5}(?: -?\d{1,5}){3}|C-?\d{1,5}(?: -?\d{1,5}){5})*Z)+$/;
const size = value => Number.isInteger(value) && Math.abs(value) <= 20000;

// The space a shape takes: { left, right, top, bottom } about its origin, or null.
export function symbolSpace(symbol) {
  const { path, box, advance } = symbol ?? {};
  if (typeof path !== "string" || path.length > 50000 || !PATH.test(path)) return null;
  if (!Array.isArray(box) || box.length !== 4 || !box.every(size) || box[0] >= box[2] || box[1] >= box[3]) return null;
  return { left: Math.min(0, box[0]), right: Math.max(box[2], size(advance) ? advance : 0), top: box[1], bottom: box[3] };
}

function drawn(symbol) {
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", symbol.path);
  path.setAttribute("fill", "currentColor");
  return path;
}

// The symbol in running text: at the text's size, on its baseline, in its colour.
export function symbolElement(symbol) {
  const space = symbolSpace(symbol);
  if (!space) return document.createTextNode("\ufffd");
  const { left, right, top, bottom } = space, em = value => value / 1000 + "em";
  const host = document.createElement("span"), svg = document.createElementNS(SVG, "svg");
  host.className = "unread-symbol";
  host.setAttribute("role", "img");
  host.setAttribute("aria-label", LABEL);
  host.title = LABEL;
  svg.setAttribute("viewBox", [left, top, right - left, bottom - top].join(" "));
  svg.setAttribute("aria-hidden", "true");
  Object.assign(svg.style, { width: em(right - left), height: em(bottom - top), verticalAlign: em(-bottom) });
  svg.append(drawn(symbol));
  // As with a formula, transparent text over the drawing selects and copies.
  const source = document.createElement("span");
  source.className = "math-source";
  source.textContent = "\ufffd";
  Object.assign(source.style, { width: em(right - left), marginLeft: em(left - right), height: "1em", lineHeight: "1em", verticalAlign: em(-bottom) });
  host.append(svg, source);
  return host;
}

// Text whose U+FFFD characters are drawn from `symbols`, taken in order.
export function textWithSymbols(text, symbols) {
  const pieces = document.createDocumentFragment();
  if (!symbols?.length || !text.includes("\ufffd")) {
    pieces.append(text);
    return pieces;
  }
  text.split("\ufffd").forEach((piece, i) => {
    if (i) pieces.append(symbolElement(symbols[i - 1]));
    if (piece) pieces.append(piece);
  });
  return pieces;
}

// In a formula each unread character is set as a private one, which no maths
// font has: MathJax leaves it as a <text> element that says which it is.
const FIRST = 0xe000;
const marked = /[\ue000-\ue0ff]/;
/**
 * LaTeX with a stand-in for each U+FFFD that has a shape, as wide and tall as
 * the shape, or null when none has. `plain` sets the stand-in alone, for
 * formulas in which its box is not allowed.
 */
export function latexWithSymbols(latex, symbols, plain = false) {
  if (!symbols?.length || symbols.length > 256 || !symbols.some(symbolSpace)) return null;
  const depth = []; // what each open brace opened: words (\text, \ce, \pu) or maths
  let out = "", index = 0;
  for (let at = 0; at < latex.length; at++) {
    const char = latex[at];
    if (char === "\\") {
      const command = /^\\(?:[A-Za-z]+|[^])\s*/.exec(latex.slice(at, at + 40))[0];
      out += command;
      at += command.length - 1;
      if (latex[at + 1] === "{") {
        depth.push(depth.at(-1) || /^\\(?:text\w*|mbox|ce|pu|operatorname)\s*$/.test(command));
        out += "{";
        at++;
      }
    } else if (char === "\ufffd") {
      const space = symbolSpace(symbols[index]), sign = String.fromCharCode(FIRST + index++);
      const em = value => Math.max(0, value) / 1000 + "em";
      out += !space ? char : plain || depth.at(-1) ? sign
        : `{\\rlap{${sign}}\\Space{${em(space.right)}}{${em(-space.top)}}{${em(space.bottom)}}}`;
    } else {
      if (char === "{") depth.push(depth.at(-1));
      else if (char === "}") depth.pop();
      out += char;
    }
  }
  return out;
}

// Draws the shapes over the stand-ins of a typeset formula (1000 units an em, as the shapes are).
export function drawSymbols(formula, symbols) {
  for (const text of formula.querySelectorAll("svg text")) {
    if (!marked.test(text.textContent)) continue;
    const symbol = symbols[text.textContent.charCodeAt(0) - FIRST], group = document.createElementNS(SVG, "g"), title = document.createElementNS(SVG, "title");
    if (text.textContent.length > 1 || !symbolSpace(symbol)) { text.textContent = text.textContent.replace(/[\ue000-\ue0ff]/g, "\ufffd"); continue; }
    title.textContent = LABEL;
    group.setAttribute("class", "unread-symbol");
    group.setAttribute("role", "img");
    group.setAttribute("aria-label", LABEL);
    // Within words MathJax places the character by a translation of its own.
    group.setAttribute("transform", (/^translate\([^)]*\)/.exec(text.getAttribute("transform") ?? "")?.[0] ?? "") + " scale(1,-1)");
    group.append(title, drawn(symbol));
    text.replaceWith(group);
  }
}
