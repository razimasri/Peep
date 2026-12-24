// Formulas for exported exams. MathJax's MathML is reduced to a small tree
// without its spacing tricks, then written as ordinary text where that is
// enough (H₂O, 5 m s⁻¹, y = 2x + 1), or as an equation Word or Writer can edit.
export const escapeXml = text => String(text).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
  .replace(/[&<>"]/g, sign => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[sign]);

const relations = /^[=≠≈≡≃≅∼<>≤≥≪≫≦≧⩽⩾∝∈∉⊂⊆⊃⊇→←↔⇌⇄⇒⇐⇔⟶⟵⟷↦⟹⟺⇋∣∥⊥:]$/u, binary = /^[+−\-±∓×÷∗∩∪⋅·∘∧∨]$/u;
const row = items => items.length === 1 ? items[0] : { kind: "row", items };
const isEmpty = tree => !tree || (tree.kind === "row" && !tree.items.length);

function sequence(nodes) {
  const items = [];
  for (const node of nodes) {
    let tree = read(node);
    if (isEmpty(tree)) continue;
    // mhchem hangs scripts on an invisible letter: H₂ is "H", then an empty base with 2.
    if (tree.kind === "script" && isEmpty(tree.base)) {
      if (isEmpty(tree.sub) && isEmpty(tree.sup)) continue;
      const last = items.at(-1);
      if (last && !(last.kind === "token" && (last.tag === "mo" && !/^[)\]}]$/.test(last.text))) && last.kind !== "space") {
        if (last.kind === "script" && !last.under && !(last.sub && tree.sub) && !(last.sup && tree.sup)) { last.sub ??= tree.sub; last.sup ??= tree.sup; }
        else items[items.length - 1] = { ...tree, base: last };
        continue;
      }
      tree = { ...tree, before: true };
    } else if (items.at(-1)?.before && isEmpty(items.at(-1).base)) {
      items.at(-1).base = tree;
      continue;
    }
    if (tree.kind === "row" && !tree.closed) items.push(...tree.items); else items.push(tree);
  }
  return items;
}

function read(node) {
  const [a, b, c] = node.children;
  switch (node.localName) {
    case "mi": case "mn": case "mo": case "mtext": case "ms": {
      const text = node.textContent.replace(/[\u2061-\u2064]/g, "");
      if (!text) return null;
      if (/^[\u00a0 ]+$/.test(text)) return { kind: "space", width: .25 * text.length };
      const variant = node.getAttribute("mathvariant") ?? (node.localName === "mi" && [...text].length === 1 ? "italic" : "normal");
      const alone = node.localName === "mo" && node.parentElement.childElementCount === 1 && node.parentElement.getAttribute("data-mjx-texclass") === "ORD";
      return { kind: "token", tag: node.localName, text, italic: /italic/.test(variant), bold: /bold/.test(variant), variant, alone,
        side: node.getAttribute("data-mjx-texclass") };
    }
    case "mspace": {
      const width = parseFloat(node.getAttribute("width")) || 0;
      return width > .1 ? { kind: "space", width } : null;
    }
    case "mphantom": case "annotation": case "annotation-xml": return null;
    case "mfrac": return { kind: "fraction", top: read(a), bottom: read(b), bare: /^0/.test(node.getAttribute("linethickness") ?? "") };
    case "msqrt": return { kind: "root", body: row(sequence(node.children)) };
    case "mroot": return { kind: "root", body: read(a), degree: read(b) };
    case "msub": return { kind: "script", base: read(a), sub: orNull(read(b)) };
    case "msup": return { kind: "script", base: read(a), sup: orNull(read(b)) };
    case "msubsup": return { kind: "script", base: read(a), sub: orNull(read(b)), sup: orNull(read(c)) };
    case "munder": return { kind: "stack", base: read(a), under: read(b) };
    case "mover": return { kind: "stack", base: read(a), over: read(b) };
    case "munderover": return { kind: "stack", base: read(a), under: read(b), over: read(c) };
    case "mtable": return { kind: "table", rows: [...node.children].map(line => [...line.children].filter(cell => cell.localName === "mtd").map(cell => row(sequence(cell.children)))) };
    case "menclose": return { kind: "enclosed", notation: node.getAttribute("notation") ?? "", body: row(sequence(node.children)) };
    default: {
      const items = sequence(node.children), first = items[0], last = items.at(-1);
      const fenced = node.localName === "mrow" && first?.side === "OPEN" && last?.side === "CLOSE" || /INNER/.test(node.getAttribute("data-mjx-texclass") ?? "") && first?.side === "OPEN";
      if (fenced && items.some(tall)) return { kind: "fence", open: first.text, close: last.side === "CLOSE" ? last.text : "", body: row(items.slice(1, last.side === "CLOSE" ? -1 : undefined)) };
      return row(items);
    }
  }
}
const orNull = tree => isEmpty(tree) ? null : tree;
const tall = tree => tree?.kind === "fraction" || tree?.kind === "table" || tree?.kind === "fence" || tree?.kind === "stack" ||
  (tree?.kind === "row" && tree.items.some(tall)) || (tree?.kind === "root" && tall(tree.body));

export function mathTree(mml) {
  const root = new DOMParser().parseFromString(mml, "application/xml").documentElement;
  if (root.localName !== "math") throw new Error("Not MathML.");
  return row(sequence(root.children));
}

// As text runs { text, italic, bold, sub, sup }, or null when it needs an equation.
export function mathText(tree) {
  const runs = [];
  let whole = true;
  const put = (text, style, script) => {
    const last = runs.at(-1);
    if (last && last.italic === Boolean(style?.italic) && last.bold === Boolean(style?.bold) && last.script === script) last.text += text;
    else runs.push({ text, italic: Boolean(style?.italic), bold: Boolean(style?.bold), script });
  };
  function walk(item, script, before, after) {
    if (!whole || isEmpty(item)) return;
    if (item.kind === "row") return item.items.forEach((each, at) => walk(each, script, item.items[at - 1], item.items[at + 1]));
    if (item.kind === "space") return put(item.width > .8 ? "\u2003" : "\u00a0", null, script);
    if (item.kind === "token") {
      if (/double-struck|script|fraktur/.test(item.variant)) { whole = false; return; }
      const operand = before && !(before.kind === "token" && before.tag === "mo" && !/^[)\]}!′%]$/.test(before.text));
      const spaced = item.tag === "mo" && !script && !item.alone && (relations.test(item.text) ? before || after : binary.test(item.text) && operand && after && !/^[⋅·]$/.test(item.text));
      if (spaced) return put(`${before ? "\u00a0" : ""}${item.text}${after ? " " : ""}`, null, script);
      if (item.tag === "mo" && item.text === "," && !item.alone && after) return put(", ", null, script);
      put(item.text, item, script);
      // "sin θ", but "f(x)".
      if (item.tag === "mi" && /^[a-z]{2,}$/i.test(item.text) && !item.italic && functions.test(item.text) && after && !(after.kind === "token" && /^[([]$/.test(after.text)) && after.kind !== "space") put("\u00a0", null, script);
      return;
    }
    if (item.kind === "script" && !script && !item.before && item.base) {
      const prime = item.sup?.kind === "token" && /^[′″‴]+$/.test(item.sup.text);
      if (item.sub && item.sup && !prime) { whole = false; return; }
      walk(item.base, script);
      if (item.sub) walk(item.sub, "sub");
      if (item.sup) walk(item.sup, prime ? undefined : "sup");
      if (item.base.kind === "token" && functions.test(item.base.text) && after) put("\u00a0", null);
      return;
    }
    whole = false;
  }
  walk(tree);
  return whole ? runs.map(({ script, ...run }) => ({ kind: "text", ...run, [script ?? "plain"]: true })) : null;
}
const functions = /^(?:sin|cos|tan|sec|csc|cosec|cot|sinh|cosh|tanh|arcsin|arccos|arctan|log|ln|lg|exp|lim|max|min|gcd|det|arg|mod)$/;

// Office Math, as Word stores its equations.
export function officeMath(tree) {
  const x = escapeXml;
  const wrap = (name, inner) => `<m:${name}>${inner}</m:${name}>`;
  const val = (name, value) => `<m:${name} m:val="${x(value)}"/>`;
  const run = (text, { italic, bold } = {}) => `<m:r><m:rPr>${val("sty", bold ? italic ? "bi" : "b" : italic ? "i" : "p")}</m:rPr><w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/></w:rPr><m:t xml:space="preserve">${x(text)}</m:t></m:r>`;
  const accents = { "→": "\u20d7", "^": "\u0302", "ˆ": "\u0302", "~": "\u0303", "˜": "\u0303", "˙": "\u0307", "¨": "\u0308" };
  function write(item) {
    if (isEmpty(item)) return "";
    switch (item.kind) {
      case "row": return item.items.map(write).join("");
      case "space": return run(item.width > .8 ? "\u2003" : item.width > .2 ? "\u00a0" : "\u2009");
      case "token": return run(item.text, item);
      case "fraction": return wrap("f", (item.bare ? wrap("fPr", val("type", "noBar")) : "") + wrap("num", write(item.top)) + wrap("den", write(item.bottom)));
      case "root": return wrap("rad", wrap("radPr", item.degree ? "" : val("degHide", "1")) + wrap("deg", write(item.degree)) + wrap("e", write(item.body)));
      case "script": {
        const sub = wrap("sub", write(item.sub)), sup = wrap("sup", write(item.sup)), base = wrap("e", write(item.base));
        if (item.before) return wrap("sPre", sub + sup + base);
        return item.sub && item.sup ? wrap("sSubSup", base + sub + sup) : item.sub ? wrap("sSub", base + sub) : wrap("sSup", base + sup);
      }
      case "stack": {
        let body = write(item.base);
        const over = item.over?.kind === "token" && item.over.text;
        if (over && /^[¯‾―_\u0305]$/.test(over)) body = wrap("bar", wrap("barPr", val("pos", "top")) + wrap("e", body));
        else if (over && accents[over]) body = wrap("acc", wrap("accPr", val("chr", accents[over])) + wrap("e", body));
        else if (item.over) body = wrap("limUpp", wrap("e", body) + wrap("lim", write(item.over)));
        return item.under ? wrap("limLow", wrap("e", body) + wrap("lim", write(item.under))) : body;
      }
      case "fence": return wrap("d", wrap("dPr", val("begChr", item.open) + val("endChr", item.close)) + wrap("e", write(item.body)));
      case "table": {
        const columns = Math.max(1, ...item.rows.map(line => line.length));
        return wrap("m", wrap("mPr", wrap("mcs", wrap("mc", wrap("mcPr", val("count", columns) + val("mcJc", "center"))))) +
          item.rows.map(line => wrap("mr", Array.from({ length: columns }, (_, at) => wrap("e", write(line[at]))).join(""))).join(""));
      }
      case "enclosed": return /strike/.test(item.notation) ? wrap("borderBox", wrap("borderBoxPr", ["hideTop", "hideBot", "hideLeft", "hideRight"].map(name => val(name, "1")).join("") +
        val(/down/.test(item.notation) ? "strikeTLBR" : "strikeBLTR", "1")) + wrap("e", write(item.body))) : write(item.body);
    }
    return "";
  }
  return `<m:oMath>${write(tree)}</m:oMath>`;
}

// Plain MathML, as OpenDocument stores its formulas.
export function plainMathML(tree) {
  const wrap = (name, inner, attributes = "") => `<math:${name}${attributes}>${inner}</math:${name}>`;
  const one = item => isEmpty(item) ? "<math:mrow/>" : item.kind === "row" ? wrap("mrow", item.items.map(one).join("")) : write(item);
  function write(item) {
    switch (item.kind) {
      case "space": return `<math:mspace math:width="${item.width}em"/>`;
      case "token": {
        const usual = item.tag === "mi" && [...item.text].length === 1 ? "italic" : "normal", variant = item.bold ? item.italic ? "bold-italic" : "bold" : item.italic ? "italic" : "normal";
        return wrap(item.tag, escapeXml(item.text), (variant === usual ? "" : ` math:mathvariant="${variant}"`) + (item.tag === "mo" ? ' math:stretchy="false"' : ""));
      }
      case "fraction": return wrap("mfrac", one(item.top) + one(item.bottom), item.bare ? ' math:linethickness="0"' : "");
      case "root": return item.degree ? wrap("mroot", one(item.body) + one(item.degree)) : wrap("msqrt", one(item.body));
      case "script":
        if (item.before) return wrap("mmultiscripts", one(item.base) + "<math:mprescripts/>" + (item.sub ? one(item.sub) : "<math:none/>") + (item.sup ? one(item.sup) : "<math:none/>"));
        return item.sub && item.sup ? wrap("msubsup", one(item.base) + one(item.sub) + one(item.sup)) : wrap(item.sub ? "msub" : "msup", one(item.base) + one(item.sub ?? item.sup));
      case "stack": return item.under && item.over ? wrap("munderover", one(item.base) + one(item.under) + one(item.over))
        : wrap(item.under ? "munder" : "mover", one(item.base) + one(item.under ?? item.over), item.over ? ' math:accent="true"' : "");
      case "fence": return wrap("mrow", (item.open ? wrap("mo", escapeXml(item.open), ' math:fence="true" math:stretchy="true"') : "") + one(item.body) +
        (item.close ? wrap("mo", escapeXml(item.close), ' math:fence="true" math:stretchy="true"') : ""));
      case "table": return wrap("mtable", item.rows.map(line => wrap("mtr", line.map(cell => wrap("mtd", one(cell))).join(""))).join(""));
      case "enclosed": return one(item.body);
    }
    return one(item);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<math:math xmlns:math="http://www.w3.org/1998/Math/MathML"><math:semantics>${wrap("mrow", tree.kind === "row" ? tree.items.map(one).join("") : one(tree))}</math:semantics></math:math>`;
}
