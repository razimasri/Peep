import katex from "./vendor/katex/katex.mjs";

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
    // Opt out of MathML's automatic mathematical-italic glyph substitution
    // for Latin variables printed in a sans-serif face in the source.
    const variableSpans = sourceSpans.filter(source => /[A-Za-z]/.test(source.text ?? ""));
    if (variableSpans.length && variableSpans.every(source =>
      /^(?:Arial|Helvetica|Liberation\s?Sans|DejaVu\s?Sans)/i.test(source.font ?? ""))) {
      for (const variable of span.querySelectorAll("mi:not([mathvariant]), .katex-html :is(.mathnormal, .mathit)")) {
        if (!/^[A-Za-z]$/.test(variable.textContent) || variable.childElementCount) continue;
        if (variable.localName === "mi") variable.setAttribute("mathvariant", "normal");
        variable.classList.add("source-sans-variable");
      }
    }
  } catch {
    // Preserve unsupported notation without breaking the rest of the question.
    span.textContent = latex;
    span.classList.add("math-unavailable");
    span.title = "This formula could not be typeset. Showing its stored LaTeX.";
  }
  return span;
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
