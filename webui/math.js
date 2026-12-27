// Maths typesetting. Stored LaTeX (with mhchem \ce and \pu) is laid out by
// MathJax 4 as SVG, using MathJax's own layout and font data: STIX2 beside
// serif text and Fira beside sans-serif text. MathJax computes every position
// itself, so a formula draws the same in every browser. All files are served
// from vendor/mathjax-4.1.3; nothing is fetched from elsewhere.
import { drawSymbols, latexWithSymbols } from "./unread-symbol.js";

const ROOT = new URL("./vendor/mathjax-4.1.3", import.meta.url).href;
// x-heights (em) of the page text fonts: STIX Two Text and Peep Exam Sans.
// Giving MathJax the surrounding ex makes 1em of maths equal 1em of text.
const X_HEIGHT = { serif: 0.473, "sans-serif": 0.536 };
// No menu, expression explorer, speech, Braille or semantic enrichment. The
// menu component applies its own settings over the document options even with
// the menu disabled, so its settings are switched off too.
const OPTIONS = {
  enableMenu: false, enableSpeech: false, enableBraille: false, enableExplorer: false,
  enableExplorerHelp: false, enableEnrichment: false, enableComplexity: false,
  menuOptions: { settings: {
    enrich: false, speech: false, braille: false, collapsible: false, assistiveMml: false,
    help: false, inTabOrder: false,
  } },
};
// mhchem draws an unlabelled reaction arrow as its own long arrow glyph. Use
// the maths font's ordinary arrows instead, as printed papers do; arrows with
// conditions above or below still stretch to fit them. The stored LaTeX keeps
// mhchem's semantic arrows (->, <=>).
const NATIVE_ARROWS = {
  mhchemlongrightarrow: "\\rightarrow", mhchemlongleftarrow: "\\leftarrow",
  mhchemlongleftrightarrow: "\\leftrightarrow", mhchemlongrightleftharpoons: "\\rightleftharpoons",
  mhchemlongleftrightarrows: "\\leftrightarrows",
};
let engine;

// A sentence's line may break inside a formula, but not inside its short brackets: (A − B)x.
function keepBrackets(node) {
  const children = node.childNodes ?? [], open = [];
  children.forEach((child, at) => {
    if (!child) return;
    if (child.isKind("mo") && child.getText() === "(") open.push(at);
    else if (child.isKind("mo") && child.getText() === ")" && open.length) {
      const from = open.pop();
      if (at - from <= 10) for (const inner of children.slice(from, at + 1)) if (inner.isKind("mo")) inner.attributes.set("linebreak", "nobreak");
    }
    keepBrackets(child);
  });
}

function loadEngine() {
  engine ??= new Promise((resolve, reject) => {
    window.MathJax = {
      loader: {
        load: ["[tex]/mhchem"],
        paths: {
          mathjax: ROOT, fonts: ROOT + "/fonts",
          "mathjax-stix2": "[fonts]/mathjax-stix2-font", "mathjax-fira": "[fonts]/mathjax-fira-font",
        },
      },
      // An unknown command is an error, shown as the stored LaTeX, not red text.
      tex: {
        packages: { "[+]": ["mhchem"], "[-]": ["noundefined"] }, macros: NATIVE_ARROWS,
        formatError: (jax, error) => { throw error; },
      },
      output: { font: "mathjax-stix2" },
      svg: { fontCache: "local" },
      options: OPTIONS,
      startup: { typeset: false },
    };
    const script = document.createElement("script");
    script.src = ROOT + "/tex-svg-nofont.js";
    script.onload = resolve;
    script.onerror = () => reject(new Error("The maths typesetter could not be loaded."));
    document.head.append(script);
  }).then(async () => {
    const MJ = window.MathJax;
    await MJ.startup.promise;
    await MJ.loader.load("[mathjax-fira]/svg");
    const fonts = MJ._.output.fonts;
    const Fira = fonts["mathjax-fira"].svg_ts.MathJaxFiraFont;
    // mhchem's arrow glyphs install into the configured font only; add them
    // to the Fira font class too, before its renderer is created.
    const saved = [MJ.config.svg.font, MJ.startup.document];
    MJ.config.svg.font = "mathjax-fira";
    MJ.startup.document = { outputJax: null };
    try { fonts["mathjax-mhchem"]?.svg?.install?.(); }
    finally { [MJ.config.svg.font, MJ.startup.document] = saved; }
    const TeX = MJ._.input.tex_ts.TeX, SVG = MJ._.output.svg_ts.SVG;
    const tex = MJ.startup.input[0].parseOptions.options;
    const sans = MJ._.mathjax.mathjax.document(document, {
      ...OPTIONS,
      InputJax: new TeX({ packages: tex.packages, macros: NATIVE_ARROWS, formatError: tex.formatError }),
      OutputJax: new SVG({ fontData: Fira, fontCache: "local", dynamicPrefix: "[mathjax-fira]/svg/dynamic" }),
    });
    document.head.append(MJ.svgStylesheet());
    for (const input of [MJ.startup.document.inputJax[0], sans.inputJax[0]]) input.postFilters.add(({ data }) => keepBrackets(data.root));
    return { serif: MJ.startup.document, "sans-serif": sans, retry: MJ._.util.Retries.handleRetriesFor };
  });
  return engine;
}

// The formula as MathML, for files whose readers set maths themselves.
export async function mathML(latex, display = false) {
  await loadEngine();
  return window.MathJax.tex2mmlPromise(latex.replace(/\u00b5/g, "\u03bc"), { display });
}

const pending = new Set(), outcomes = new WeakMap(), tickets = new WeakMap();

// Typeset (or re-typeset) a formula span in one font family. Only the latest
// request for a span is applied.
function typeset(span, family) {
  const latex = span.dataset.latex, display = span.hasAttribute("data-display"), ticket = {};
  const symbols = span.dataset.symbols ? JSON.parse(span.dataset.symbols) : null;
  tickets.set(span, ticket);
  const ex = 16 * (X_HEIGHT[family] ?? X_HEIGHT.serif);
  const job = loadEngine()
    // The micro sign (U+00B5) has no upright glyph in the maths fonts, so a unit
    // prefix (\pu{5 µg} → \mathrm{µg}) drew slanted. Draw it as the Greek mu,
    // which \mathrm keeps upright; the stored LaTeX keeps the micro sign.
    // Symbols Peep could not name are drawn as printed (unread-symbol.js),
    // where the formula leaves room for them.
    // An integral in a sentence is drawn at its full printed size.
    .then(({ retry, ...documents }) => {
      const size = !display && /\\int(?![A-Za-z])/.test(latex) ? "\\displaystyle " : "";
      const convert = text => retry(() => documents[family].convert(size + text.replace(/\u00b5/g, "\u03bc"), { display, em: 16, ex }));
      const drawn = latexWithSymbols(latex, symbols);
      return drawn ? convert(drawn).catch(() => convert(latexWithSymbols(latex, symbols, true))).catch(() => convert(latex)) : convert(latex);
    })
    .then(node => {
      if (tickets.get(span) !== ticket) return true;
      if (symbols) drawSymbols(node, symbols);
      overlaySource(node, latex, display);
      span.replaceChildren(node);
      span.classList.remove("math-unavailable");
      span.removeAttribute("title");
      return true;
    }, () => {
      if (tickets.get(span) !== ticket) return false;
      // Preserve unsupported notation without breaking the rest of the question.
      span.textContent = latex;
      span.classList.add("math-unavailable");
      span.title = "This formula could not be typeset. Showing its stored LaTeX.";
      return false;
    });
  outcomes.set(span, job);
  pending.add(job);
  void job.finally(() => pending.delete(job));
}

// A drawn formula has no text to select. Lay its LaTeX, transparent, over each
// line of the drawing (MathJax splits inline formulas at break points), so it
// highlights with the surrounding text and copies as TeX. Each overlay takes
// its line's box from the SVG's own attributes and adds no width.
function overlaySource(container, latex, display) {
  const lines = [...container.children].filter(child => child.localName === "svg");
  const text = display ? `$$${latex}$$` : `$${latex}$`;
  const widths = lines.map(svg => parseFloat(svg.getAttribute("width")) || 0);
  const total = widths.reduce((sum, width) => sum + width, 0) || 1;
  let start = 0, covered = 0;
  lines.forEach((svg, index) => {
    covered += widths[index];
    const end = index === lines.length - 1 ? text.length : Math.round(text.length * covered / total);
    const overlay = document.createElement("span");
    overlay.className = "math-source";
    overlay.textContent = text.slice(start, end);
    start = end;
    const width = svg.getAttribute("width"), height = svg.getAttribute("height");
    const after = svg.style.marginRight || "0px";
    Object.assign(overlay.style, {
      width, height, lineHeight: height, verticalAlign: svg.style.verticalAlign || "0",
      marginLeft: `calc(-1 * (${width} + ${after}))`, marginRight: after,
    });
    svg.after(overlay);
  });
}

// Resolves to whether the formula typeset; layout code can wait for it.
export function mathRendered(span) {
  return outcomes.get(span) ?? Promise.resolve(!span.classList.contains("math-unavailable"));
}

// Resolves once every formula requested so far has been typeset.
export async function mathSettled() {
  while (pending.size) await Promise.allSettled([...pending]);
}

// LaTeX remains canonical. Typeset only explicit math runs; never scan prose.
// symbols: the shapes of its U+FFFD characters, in order.
export function mathElement(latex, { display = false, sourceSpans = [], symbols = null } = {}) {
  const span = document.createElement("span");
  span.className = "math";
  span.dataset.latex = latex;
  if (display) span.dataset.display = "";
  if (symbols?.length) span.dataset.symbols = JSON.stringify(symbols);
  // Preserve source evidence per formula; a preview override can change it later.
  // The family most of its letters and digits are printed in: a paper may set
  // one letter, such as the l of Cl, in another font.
  const printed = { serif: 0, 'sans-serif': 0 };
  let letters = 0;
  for (const { text, font } of sourceSpans) {
    const count = (text ?? '').match(/[A-Za-z0-9]/g)?.length ?? 0;
    letters += count;
    if (/(?:Arial|Helvetica|Liberation\s?Sans|DejaVu\s?Sans|sans)/i.test(font ?? '')) printed['sans-serif'] += count;
    else if (/(?:Times|Georgia|STIX|Liberation\s?Serif|DejaVu\s?Serif|serif)/i.test(font ?? '')) printed.serif += count;
  }
  const family = Object.keys(printed).find(name => printed[name] > letters / 2);
  if (family) span.dataset.sourceMathFont = family;
  setMathFont(span, 'auto', null);
  return span;
}

// Serif formulas use STIX2, sans-serif formulas Fira; switching re-typesets.
export function setMathFont(formula, selection, observed) {
  const family = selection === 'auto' ? (formula.dataset.sourceMathFont || observed || 'serif') : selection;
  if (formula.dataset.mathFont === family) return;
  formula.dataset.mathFont = family;
  typeset(formula, family);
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
