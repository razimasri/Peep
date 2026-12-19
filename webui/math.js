import katex from "./vendor/katex/katex.mjs";
// Chemistry is written with mhchem: \ce{H2SO4}, \ce{2H2 + O2 -> 2H2O}, \ce{^{16}_{8}O}.
import "./vendor/katex/contrib/mhchem.mjs";

// Draw array lines as native table borders. Chromium ignores menclose, rowlines
// and columnlines. KaTeX also names outer array edges transposed: \hline gives
// left/right and column separators give top/bottom.
function nativeTableLines(root) {
  const edges = { left: "borderTop", right: "borderBottom", top: "borderLeft", bottom: "borderRight" };
  const line = style => "0.06em " + style + " currentColor";
  for (const table of root.querySelectorAll("mtable")) {
    const rows = [...table.children];
    const between = name => (table.getAttribute(name) ?? "").split(/\s+/);
    between("rowlines").forEach((style, i) => {
      if (/solid|dashed/.test(style)) for (const cell of rows[i]?.children ?? []) cell.style.borderBottom = line(style);
    });
    between("columnlines").forEach((style, i) => {
      if (/solid|dashed/.test(style)) for (const row of rows) if (row.children[i]) row.children[i].style.borderRight = line(style);
    });
    table.removeAttribute("rowlines"); table.removeAttribute("columnlines");
    const enclosure = table.parentElement;
    if (enclosure?.localName !== "menclose" || enclosure.childElementCount !== 1) continue;
    for (const edge of enclosure.getAttribute("notation").split(/\s+/))
      if (edges[edge]) table.style[edges[edge]] = line("solid");
    enclosure.replaceWith(table);
  }
}

// mhchem right-aligns prescripts (^{16}_{8}O) with mpadded lspace="-1width".
// MathML Core has no width pseudo-unit, so the scripts collapse onto the
// nucleus. Rewrite each to native mmultiscripts with mprescripts.
function nativePrescripts(root) {
  const ns = "http://www.w3.org/1998/Math/MathML";
  const phantomBase = node => node?.localName === "msubsup" &&
    node.firstElementChild?.matches('mpadded[width="0px"]') && node.firstElementChild.firstElementChild?.localName === "mphantom";
  const script = slot => {
    let node = slot?.matches('mpadded[lspace="-1width"]') ? slot : slot?.querySelector(':scope > mpadded[lspace="-1width"]');
    if (!node) return null;
    while (node.localName === "mpadded" && node.childElementCount === 1) node = node.firstElementChild;
    return node;
  };
  for (const scripts of [...root.querySelectorAll("msubsup")]) {
    if (!phantomBase(scripts) || !scripts.querySelector('mpadded[lspace="-1width"]')) continue;
    const nucleus = scripts.nextElementSibling;
    const [, sub, sup] = scripts.children;
    const lower = script(sub), upper = script(sup);
    if (!nucleus || (!lower && !upper)) continue;
    const multi = document.createElementNS(ns, "mmultiscripts");
    const none = () => document.createElementNS(ns, "none");
    multi.append(nucleus, document.createElementNS(ns, "mprescripts"), lower ?? none(), upper ?? none());
    // The preceding all-phantom msubsup only reserved the prescripts' width.
    if (phantomBase(scripts.previousElementSibling) && !scripts.previousElementSibling.querySelector('mpadded[lspace]'))
      scripts.previousElementSibling.remove();
    scripts.replaceWith(multi);
  }
}

// mhchem/\pu emit each upright letter of a unit or formula as its own <mi>,
// which loses the font's spacing ("kJ" collides). Join adjacent upright
// letters into one word, and give text spaces a width independent of the
// text font's narrow no-break space.
function joinUprightLetters(root) {
  const upright = node => node?.localName === "mi" && node.getAttribute("mathvariant") === "normal" &&
    /^[A-Za-zμ]$/.test(node.textContent);
  // \pu{… \mu F}: μ before an upright unit letter is the micro prefix, not
  // a variable; mhchem leaves it italic.
  for (const micro of root.querySelectorAll("mi")) {
    if (micro.textContent === "μ" && !micro.hasAttribute("mathvariant") && upright(micro.nextElementSibling))
      micro.setAttribute("mathvariant", "normal");
  }
  // The formula is not in the document yet, so track merged letters here.
  const merged = new Set();
  for (const letter of [...root.querySelectorAll("mi")]) {
    if (merged.has(letter) || !upright(letter) || upright(letter.previousElementSibling)) continue;
    while (upright(letter.nextElementSibling)) {
      const next = letter.nextElementSibling;
      letter.textContent += next.textContent;
      merged.add(next);
      next.remove();
    }
  }
  const gapFor = text => {
    const gap = document.createElementNS("http://www.w3.org/1998/Math/MathML", "mspace");
    gap.setAttribute("width", `${0.3 * text.length}em`);
    return gap;
  };
  for (const space of [...root.querySelectorAll("mtext")]) {
    if (/^[\s\u00a0]+$/.test(space.textContent)) space.replaceWith(gapFor(space.textContent));
  }
  // KaTeX's DOM output can leave a space as a bare text node inside a layout
  // element, where MathML ignores it; make it a real gap.
  const tokens = new Set(["mi", "mn", "mo", "mtext", "ms", "annotation", "annotation-xml"]);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const bare = [];
  while (walker.nextNode()) {
    const node = walker.currentNode, parent = node.parentElement;
    if (parent?.namespaceURI === "http://www.w3.org/1998/Math/MathML" && !tokens.has(parent.localName) &&
      /^[\s\u00a0]+$/.test(node.data)) bare.push(node);
  }
  for (const node of bare) node.replaceWith(gapFor(node.data));
}

// LaTeX remains canonical. Typeset only explicit math runs; never scan prose.
export function mathElement(latex, { display = false, sourceSpans = [] } = {}) {
  const span = document.createElement("span");
  span.className = "math";
  span.dataset.latex = latex;
  if (display) span.dataset.display = "";
  try {
    const options = {
      displayMode: display, throwOnError: true,
      trust: false, strict: "ignore", maxSize: 20, maxExpand: 1000,
    };
    katex.render(latex, span, { ...options, output: "mathml" });
    // Some MathML engines clip the padded labels and fail to stretch the
    // arrow. KaTeX's HTML layout uses an SVG shaft sized by the labels.
    if (span.querySelector(':is(mover, munder, munderover) > mo[stretchy="true"][minsize]:first-child')) {
      katex.render(latex, span, { ...options, output: "htmlAndMathml" });
      span.classList.add("math-stretchy");
    }
    nativeTableLines(span);
    nativePrescripts(span);
    joinUprightLetters(span);
    // Preserve source evidence per formula; a preview override can change it later.
    const fonts = sourceSpans.filter(source => /[A-Za-z0-9]/.test(source.text ?? '') && source.font)
      .map(source => source.font);
    if (fonts.length && fonts.every(font => /(?:Arial|Helvetica|Liberation\s?Sans|DejaVu\s?Sans|sans)/i.test(font))) {
      span.dataset.sourceMathFont = 'sans-serif';
    } else if (fonts.length && fonts.every(font => /(?:Times|Georgia|STIX|Liberation\s?Serif|DejaVu\s?Serif|serif)/i.test(font) && !/sans/i.test(font))) {
      span.dataset.sourceMathFont = 'serif';
    }
    setMathFont(span, 'auto', null);
  } catch {
    // Preserve unsupported notation without breaking the rest of the question.
    span.textContent = latex;
    span.classList.add("math-unavailable");
    span.title = "This formula could not be typeset. Showing its stored LaTeX.";
  }
  return span;
}

// Only change unqualified variables; explicit LaTeX variants retain their meaning.
export function setMathFont(formula, selection, observed) {
  const family = selection === 'auto' ? (formula.dataset.sourceMathFont || observed || 'serif') : selection;
  formula.dataset.mathFont = family;
  // Unstretched operators and brackets can be drawn by the text font.
  for (const operator of formula.querySelectorAll('mo')) {
    if (operator.getAttribute('fence') === 'true' || operator.getAttribute('stretchy') === 'true') continue;
    if (/^[+\-−=×÷±∓·,.;:()[\]{}/<>≤≥≈≠%′″]$/.test(operator.textContent)) operator.dataset.textOperator = '';
  }
  for (const variable of formula.querySelectorAll('mi')) {
    if (!/^[A-Za-z]$/.test(variable.textContent) || variable.childElementCount) continue;
    if (!variable.hasAttribute('data-original-mathvariant')) {
      variable.dataset.originalMathvariant = variable.getAttribute('mathvariant') ?? '';
    }
    const original = variable.dataset.originalMathvariant;
    if (original) continue;
    if (family === 'sans-serif') variable.setAttribute('mathvariant', 'normal');
    else variable.removeAttribute('mathvariant');
  }
}

// Browser clipboard serialization flattens subscripts and arrow labels, and
// some paste targets expose the MathML markup. Copy the original TeX instead.
export function installMathCopy(question) {
  document.addEventListener("copy", event => {
    if (event.defaultPrevented || !event.clipboardData) return;
    const selection = document.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount !== 1) return;
    const range = selection.getRangeAt(0).cloneRange();
    if (!question.contains(range.startContainer) || !question.contains(range.endContainer)) return;
    const formulaAt = node => (node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement)
      ?.closest(".math[data-latex]");
    const first = formulaAt(range.startContainer);
    const last = formulaAt(range.endContainer);
    if (first) range.setStartBefore(first);
    if (last) range.setEndAfter(last);
    const fragment = range.cloneContents();
    const formulas = fragment.querySelectorAll(".math[data-latex]");
    if (!formulas.length) return;
    for (const formula of formulas) {
      const latex = formula.dataset.latex;
      if (formula.hasAttribute("data-display")) {
        const block = document.createElement("span");
        block.style.display = "block";
        block.textContent = `$$\n${latex}\n$$`;
        formula.replaceWith(block);
      } else {
        formula.replaceWith(document.createTextNode(`$${latex}$`));
      }
    }
    // innerText preserves the selected paragraphs and table rows. Give the
    // temporary element layout so it can preserve those boundaries.
    const copy = document.createElement("div");
    copy.setAttribute("aria-hidden", "true");
    copy.style.cssText = "position:fixed;left:-10000px;top:0;white-space:pre-wrap";
    copy.append(fragment);
    document.body.append(copy);
    try {
      event.clipboardData.setData("text/plain", copy.innerText.trim());
      event.preventDefault();
    } finally {
      copy.remove();
    }
  });
}
