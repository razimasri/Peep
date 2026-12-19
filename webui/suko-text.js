// Turns Suko's reply into DOM: LaTeX between $...$ or $$...$$ becomes MathML through the same
// KaTeX renderer as the questions (mathElement); everything else is plain text with
// paragraphs, simple lists, **bold** and `code`. Nothing is inserted as HTML.
import { mathElement } from "./math.js";

// $$..$$ and \[..\] are display maths; $..$ and \(..\) are inline. A single $ must hug its
// content and not be followed by a digit, so prices such as "$5 and $6" stay text.
const MATH = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$(?![\s$])((?:\\.|[^$\\\n])+?)(?<![\s\\])\$(?!\d)/g;
const INLINE = /(\uE000\d+\uE001|\*\*[^*\n]+?\*\*|`[^`\n]+`)/;
const BULLET = /^\s*[-*•]\s+/;
const NUMBERED = /^\s*(\d+)[.)]\s+/;
const HEADING = /^\s{0,3}#{1,6}\s+/;

// Returns the text with each maths run replaced by a private placeholder, plus the runs.
export function extractMath(text) {
  const runs = [];
  const clean = String(text ?? "").replace(/[\uE000\uE001]/g, "");
  const marked = clean.replace(MATH, (_, doubled, bracket, paren, single) => {
    const latex = (doubled ?? bracket ?? paren ?? single).trim();
    if (!latex) return _;
    runs.push({ latex, display: doubled != null || bracket != null });
    return `\uE000${runs.length - 1}\uE001`;
  });
  return { marked, runs };
}

export function renderTutorText(text, { math = mathElement } = {}) {
  const { marked, runs } = extractMath(text);
  const root = document.createElement("div");
  root.className = "suko-text";
  let list = null;
  let block = null;

  const inline = (source, parent) => {
    for (const piece of source.split(INLINE)) {
      if (!piece) continue;
      const placeholder = piece.match(/^\uE000(\d+)\uE001$/);
      if (placeholder) {
        const run = runs[Number(placeholder[1])];
        parent.append(math(run.latex, { display: run.display }));
      } else if (piece.length > 4 && piece.startsWith("**") && piece.endsWith("**")) {
        const strong = document.createElement("strong");
        inline(piece.slice(2, -2), strong);
        parent.append(strong);
      } else if (piece.length > 2 && piece.startsWith("`") && piece.endsWith("`")) {
        const code = document.createElement("code");
        code.textContent = piece.slice(1, -1);
        parent.append(code);
      } else parent.append(piece);
    }
  };
  const startBlock = () => {
    list = null;
    block = document.createElement("p");
    root.append(block);
  };
  const startItem = (tag, number) => {
    if (!list || list.localName !== tag) {
      list = document.createElement(tag);
      if (tag === "ol" && number > 1) list.start = number;
      root.append(list);
    }
    block = document.createElement("li");
    list.append(block);
  };

  let continuing = false;
  for (const line of marked.split("\n")) {
    if (!line.trim()) { block = null; list = null; continuing = false; continue; }
    let content = line;
    let emphasise = false;
    const bullet = line.match(BULLET);
    const numbered = line.match(NUMBERED);
    if (bullet) { startItem("ul"); content = line.slice(bullet[0].length); continuing = false; }
    else if (numbered) { startItem("ol", Number(numbered[1])); content = line.slice(numbered[0].length); continuing = false; }
    else if (HEADING.test(line)) { startBlock(); content = line.replace(HEADING, ""); emphasise = true; continuing = false; }
    else if (!block) startBlock();
    else if (continuing) block.append(document.createElement("br"));
    continuing = true;
    if (emphasise) {
      const strong = document.createElement("strong");
      inline(content.trim(), strong);
      block.append(strong);
      block = null;
      continuing = false;
    } else inline(content.trim(), block);
  }
  return root;
}
