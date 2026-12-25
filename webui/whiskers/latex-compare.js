// LaTeX normaliser and similarity for comparing Whiskers' LaTeX with a second
// reading of the same printed formula (second-opinion.js). Equivalent
// spellings compare equal: spacing commands, \left/\right and size commands,
// font wrappers (\mathrm, \text, \operatorname, \mathbf ...), redundant braces,
// \dfrac/\tfrac, function names (\sin is "sin"), Unicode against commands
// (θ, −, ×, ⩽, Ω, ⦵), mhchem \ce{} (H2O is H_2O; -> and <=> arrows), \pu{}
// (s-1 is s^{-1}; 6.0E-3 is 6.0\times10^{-3}) and punctuation at either end.
// Bold is ignored: the two readers disagree on it too often to compare.
import { matchingBlocks } from "./sequence-matcher.js";

const UNI = {
  α: "\\alpha", β: "\\beta", γ: "\\gamma", δ: "\\delta", ε: "\\epsilon", θ: "\\theta",
  λ: "\\lambda", μ: "\\mu", π: "\\pi", ρ: "\\rho", σ: "\\sigma", τ: "\\tau", φ: "\\phi",
  ω: "\\omega", Δ: "\\Delta", Ω: "\\Omega", Σ: "\\Sigma", Φ: "\\Phi", ν: "\\nu", η: "\\eta",
  ψ: "\\psi", χ: "\\chi", κ: "\\kappa", ζ: "\\zeta", ξ: "\\xi", Λ: "\\Lambda", Γ: "\\Gamma",
  Θ: "\\Theta", Π: "\\Pi", Ψ: "\\Psi", µ: "\\mu", ϕ: "\\phi", ϑ: "\\theta",
  "−": "-", "–": "-", "‐": "-", "\u2011": "-", "×": "\\times", "÷": "\\div", "·": "\\cdot", "∙": "\\cdot", "⋅": "\\cdot",
  "≤": "\\leq", "⩽": "\\leq", "≥": "\\geq", "⩾": "\\geq", "≠": "\\neq", "≈": "\\approx", "±": "\\pm",
  "∓": "\\mp", "→": "\\rightarrow", "↦": "\\mapsto", "⇌": "\\rightleftharpoons", "⇋": "\\rightleftharpoons", "∞": "\\infty",
  "√": "\\sqrt", "∑": "\\sum", "∫": "\\int", "∂": "\\partial", "⦵": "\\ominus", "⊖": "\\ominus", "⊙": "\\odot", "°": "^\\circ",
  "′": "'", "″": "''", "∈": "\\in", "∝": "\\propto", "⟶": "\\rightarrow", "…": "\\ldots", "∆": "\\Delta",
  ℓ: "l", "½": "\\frac{1}{2}", "¼": "\\frac{1}{4}", "¾": "\\frac{3}{4}", "⁻": "^-", "⁺": "^+",
  "∩": "\\cap", "∪": "\\cup", "∅": "\\emptyset", "⊂": "\\subset", "⊆": "\\subseteq", "∉": "\\notin", "≡": "\\equiv", "∠": "\\angle",
  "∥": "\\parallel", "⊥": "\\perp", "⇒": "\\Rightarrow", "∼": "\\sim",
};
const SUPS = { "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9" };
const SUBS = { "₀": "0", "₁": "1", "₂": "2", "₃": "3", "₄": "4", "₅": "5", "₆": "6", "₇": "7", "₈": "8", "₉": "9", "₊": "+", "₋": "-" };
const ALIAS = {
  "\\dfrac": "\\frac", "\\tfrac": "\\frac", "\\cfrac": "\\frac", "\\leqslant": "\\leq", "\\le": "\\leq",
  "\\geqslant": "\\geq", "\\ge": "\\geq", "\\ne": "\\neq", "\\to": "\\rightarrow", "\\longrightarrow": "\\rightarrow",
  "\\rightleftarrows": "\\rightleftharpoons", "\\leftrightharpoons": "\\rightleftharpoons", "\\varepsilon": "\\epsilon",
  "\\varphi": "\\phi", "\\varPi": "\\Pi", "\\varDelta": "\\Delta", "\\varOmega": "\\Omega", "\\vartheta": "\\theta", "\\cdots": "\\ldots", "\\bullet": "\\cdot", "\\Sigma": "\\sum", "\\bar": "\\overline", "\\dots": "\\ldots", "\\lt": "<", "\\gt": ">",
  "\\%": "%", "\\$": "\\dollar", "\\_": "_blank", "\\{": "(", "\\}": ")", "\\lbrace": "(", "\\rbrace": ")", "\\vert": "|",
  // A picture reader writes a sans-serif 0 as \omicron.
  "\\mid": "|", "\\lvert": "|", "\\rvert": "|", "\\ast": "*", "\\prime": "'", "\\omicron": "0",
  "\\degree": "\\circ", "\\upmu": "\\mu",
  "\\Updelta": "\\Delta", "\\minus": "-", "\\varOmega": "\\Omega", "\\mho": "\\Omega", "\\ohm": "\\Omega",
  "\\langle": "<", "\\rangle": ">", "\\lbrack": "[", "\\rbrack": "]", "\\colon": ":", "\\varnothing": "\\emptyset", "\\pounds": "£", "\\textsterling": "£", "\\neg": "-",
};
const set = (text) => new Set(text.trim().split(/\s+/).map((name) => "\\" + name));
const DROP = new Set([...set(`left right big Big bigg Bigg bigl bigr Bigl Bigr biggl biggr Biggl Biggr middle displaystyle textstyle
  scriptstyle limits nolimits quad qquad enspace thinspace space nonumber tiny small normalsize large Large
  scriptsize footnotesize hfill protect relax phantom smash allowbreak mathopen mathclose mathord mathbin mathrel mathpunct`), "\\,", "\\;", "\\:", "\\!", "\\ "]);
const SKIPARG = set("hspace vspace phantom hphantom vphantom label tag kern mkern");
const WRAP = set(`mathrm text textrm mathit textit operatorname mathsf textsf mathnormal textnormal mbox mathup
  textup rm it sl sf tt sc cal mathtt texttt emph pmb mathbf textbf boldsymbol bm bf mathbfit boldmath mathop`);
export const FUNCS = new Set(`sin cos tan sec csc cosec cot sinh cosh tanh sech csch cosech coth arcsin arccos arctan ln log
  exp lim max min det arsinh arcosh artanh lg arg deg dim ker gcd sup inf`.split(/\s+/));
const LIMITED = new Set("sum prod int oint bigcup bigcap coprod".split(" "));
const TWOARG = set("frac binom overset underset stackrel");
const ONEARG = set(`sqrt overline underline overrightarrow vec hat bar dot ddot tilde widehat widetilde boxed
  textcircled mathbb mathcal mathring`);
const letter = (text) => /^\p{L}$/u.test(text);

function braceEnd(text, start) {
  let depth = 0;
  for (let j = start; j < text.length; j++) {
    if (text[j] === "{" && (j === 0 || text[j - 1] !== "\\")) depth++;
    else if (text[j] === "}" && (j === 0 || text[j - 1] !== "\\") && --depth === 0) return j;
  }
  return text.length - 1;
}

// Every name{...} in text, replaced by fn(its contents).
function replaceCommand(text, name, fn) {
  let out = "", i = 0;
  for (;;) {
    const k = text.indexOf(name + "{", i);
    if (k < 0) return out + text.slice(i);
    const end = braceEnd(text, k + name.length);
    out += text.slice(i, k) + fn(text.slice(k + name.length + 1, end));
    i = end + 1;
  }
}

const chemistry = (body) => " " + body.replaceAll("<=>", " \\rightleftharpoons ").replaceAll("<->", " \\leftrightarrow ")
  .replaceAll("->", " \\rightarrow ").replaceAll("<-", " \\leftarrow ")
  .replace(/(?<![\w}.])(\d+)\/(\d+)(?=\s)/g, "\\frac{$1}{$2}") // a fractional coefficient: 1/2 O2
  .replace(/(?<=[A-Za-z0-9)\]])\*(?=\s*\d*[A-Z])/g, " \\cdot ") // water of crystallisation: CuSO4*5H2O
  .replace(/(?<![\\}])_(?=[A-Za-z\s(])/g, "\\_") // an answer blank: _FeS
  .replace(/(?<=[A-Za-z)\]])(\d+)/g, "_{$1}") // digits after an element or bracket
  .replace(/(?<=[A-Za-z)\]])([+-])(?=\s|$|\))/g, "^{$1}") + " "; // a bare trailing charge

// Unit exponents (s-1, g/cm3) and powers of ten (6.0E-3).
const quantity = (body) => " " + body.split(/\s+/).filter(Boolean).map((word) => /^[^\d\s]/.test(word)
  ? word.replace(/(?<=^|[/.*(])([A-Za-zΩµ]+)(-?\d+)(?=$|[/.*)])/g, "$1^{$2}")
  : word.replace(/(\d)[eE]([+-]?\d+)$/, "$1\\times10^{$2}")).join(" ") + " ";

function parse(tokens, start, nested) {
  const out = [];
  let i = start;
  while (i < tokens.length) {
    const token = tokens[i];
    if (token === "{") {
      const [group, next] = parse(tokens, i + 1, true);
      out.push(group);
      i = next;
    } else if (token === "}") {
      if (nested) return [out, i + 1];
      i++;
    } else {
      out.push(token);
      i++;
    }
  }
  return [out, i];
}

// Braces only where an operator takes the group as its argument.
function emit(node, out) {
  for (let i = 0; i < node.length; i++) {
    const token = node[i];
    if (Array.isArray(token)) {
      emit(token, out);
      continue;
    }
    out.push(token);
    const scripted = token === "^" || token === "_";
    const count = TWOARG.has(token) ? 2 : ONEARG.has(token) || scripted ? 1 : 0;
    if (token === "\\sqrt" && node[i + 1] === "[") {
      let j = i + 1;
      for (; j < node.length && node[j] !== "]"; j++) out.push(Array.isArray(node[j]) ? "" : node[j]);
      out.push("]");
      i = j;
    }
    for (let n = 0; n < count && i + 1 < node.length; n++) {
      const argument = node[++i];
      if (!Array.isArray(argument)) {
        out.push(argument);
        continue;
      }
      const inner = [];
      emit(argument, inner);
      if (!inner.length && scripted) out.pop(); // x_{} is x
      else if (inner.length === 1) out.push(inner[0]);
      else out.push("{", ...inner, "}");
    }
  }
}

/** The normalised tokens of a LaTeX (or plain printed) string. */
export function tokens(source) {
  if (source == null) return [];
  let s = String(source).trim().replace(/^\$+|\$+$/g, "");
  s = Array.from(s, (c) => SUPS[c] ? "^" + SUPS[c] : SUBS[c] ? "_" + SUBS[c]
    : UNI[c] ? UNI[c] + (letter(UNI[c].slice(-1)) ? " " : "") : c).join("");
  // Wrappers round nothing or round a script (U_{\mathrm{}_{n}}, v_{\boldsymbol{_{A}}}).
  s = s.replace(/\\(?:mathrm|mathbf|boldsymbol|bf|rm)\s*\{\s*\}/g, "").replace(/([_^])\s*\{\s*\\(?:mathrm|mathbf|boldsymbol)\s*\{\s*\1\s*\{([^{}]*)\}\s*\}\s*\}/g, "$1{$2}");
  // A picture reader's other spellings: \root 3 \of{x}, \operatorname*{lim},
  // and a limit set under its name with \underset.
  s = s.replace(/\\root\s*(\{[^{}]*\}|[^\s\\{}]+)\s*\\of(?![a-zA-Z])/g, (_, index) => `\\sqrt[${index.replace(/^\{|\}$/g, "")}]`)
    .replace(/\\operatorname\s*\*/g, "\\operatorname")
    // primes written as a double quote or as \prime in a superscript
    .replace(/"/g, "''").replace(/\^\s*\{\s*((?:\\prime\s*)+)\}/g, (_, primes) => "'".repeat(primes.match(/prime/g).length))
    // a script set twice over (x_{_{n}}) and an empty script
    .replace(/([_^])\s*\{\s*(?:\{\s*\}\s*)?\1\s*(?:\{([^{}]*)\}|([^\s{}\\]))\s*\}/g, "$1{$2$3}")
    // a full stop the reader sets under a display as its denominator
    .replace(/\\c?frac\s*(?=\{)/g, (found, at, all) => {
      const end = braceEnd(all, at + found.length);
      return /^\s*\{\s*[.,]?\s*\}/.test(all.slice(end + 1)) ? "\\peepover" : found;
    }).replace(/\\peepover\s*(\{(?:[^{}]|\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\})*\})\s*\{\s*([.,]?)\s*\}/g, "$1$2").replace(/[_^]\s*\{\s*\}/g, "");
  // Limits set under and over an operator (\underset{r=1}{\overset{n}{\sum}}) are its scripts.
  for (let guard = 0, at; guard < 50 && (at = Math.max(s.lastIndexOf("\\underset", s.length), s.lastIndexOf("\\overset", s.length))) >= 0; guard++) {
    const under = s.startsWith("\\underset", at), open = at + (under ? 9 : 8) + /^\s*/.exec(s.slice(at + (under ? 9 : 8)))[0].length;
    const first = s[open] === "{" ? braceEnd(s, open) : -1;
    const next = first < 0 ? -1 : first + 1 + /^\s*/.exec(s.slice(first + 1))[0].length, second = next >= 0 && s[next] === "{" ? braceEnd(s, next) : -1;
    const body = second < 0 ? "" : s.slice(next + 1, second).trim();
    const operator = /^(?:\\(?:operatorname|mathrm|mathop)\s*\{\s*((?:[a-z]\s*)+)\}|\\([a-zA-Z]+)(?![a-zA-Z]))/.exec(body);
    const name = operator ? (operator[1] ?? operator[2]).replace(/\s/g, "") : "";
    if (!operator || !(FUNCS.has(name) || LIMITED.has(name))) {
      // Not limits: hide this one from the search and go on (restored below).
      s = s.slice(0, at) + "\u0001" + s.slice(at + 1);
      continue;
    }
    const rest = body.slice(operator[0].length);
    s = `${s.slice(0, at)}\\${name}${under ? `_${s.slice(open, first + 1)}${rest}` : `${rest}^${s.slice(open, first + 1)}`}${s.slice(second + 1)}`;
  }
  s = s.replaceAll("\u0001", "\\");
  // A column the reader writes as a binomial, or as aligned rows in brackets, is a matrix.
  for (let guard = 0, at; guard < 50 && (at = s.indexOf("\\binom")) >= 0; guard++) {
    const open = at + 6 + /^\s*/.exec(s.slice(at + 6))[0].length, first = s[open] === "{" ? braceEnd(s, open) : -1;
    const next = first < 0 ? -1 : first + 1 + /^\s*/.exec(s.slice(first + 1))[0].length, second = next >= 0 && s[next] === "{" ? braceEnd(s, next) : -1;
    s = second < 0 ? s.slice(0, at) + "\u0001" + s.slice(at + 1)
      : `${s.slice(0, at)}(\\begin{matrix}${s.slice(open + 1, first)}\\\\${s.slice(next + 1, second)}\\end{matrix})${s.slice(second + 1)}`;
  }
  s = s.replaceAll("\u0001", "\\")
    .replace(/((?:\\left\s*)?[([])\s*\\begin\s*\{aligned\}([^]*?)\\end\s*\{aligned\}/g, "$1\\begin{matrix}$2\\end{matrix}");
  s = replaceCommand(s, "\\ce", chemistry);
  s = replaceCommand(s, "\\pu", quantity);
  s = s.replace(/\\begin\{pmatrix\}/g, "(\\begin{matrix}").replace(/\\end\{pmatrix\}/g, "\\end{matrix})")
    .replace(/\\begin\{bmatrix\}/g, "[\\begin{matrix}").replace(/\\end\{bmatrix\}/g, "\\end{matrix}]")
    .replace(/\\\\\s*(?=\\end\{)/g, "") // a row break before \end
    .replace(/\^\{(\d*)\^\{?([+-])\}?\}/g, "^{$1$2}") // ^{2^{+}} is ^{2+}
    .replace(/\\begin\s*\{array\}\s*\{[^}]*\}/g, "\\begin{matrix}")
    .replace(/\\(begin|end)\{(p|b|v|B|V|small)?matrix\}/g, "\\$1{matrix}")
    .replaceAll("\\end{array}", "\\end{matrix}")
    // a single row set as an array is its cells in order
    .replace(/\\begin\{matrix\}((?:(?!\\begin|\\end|\\\\)[^])*)\\end\{matrix\}/g, " $1 ")
    // a definition by cases: a brace and its rows, however they are set
    .replace(/\\\{\s*\\begin\{(?:matrix|aligned)\}/g, "\\{ ").replace(/\\begin\{cases\}/g, "\\{ ").replace(/\\end\{matrix\}(?=\s*\\right\s*\.)/g, "")
    .replace(/\\(begin|end)\{(aligned|align\*?|gathered|cases)\}/g, "")
    .replace(/\\hline/g, "");
  const raw = s.match(/\\[a-zA-Z]+|\\.|\S/gu) ?? [];
  let out = [];
  for (let i = 0; i < raw.length; i++) {
    if (SKIPARG.has(raw[i])) {
      if (raw[i + 1] !== "{") continue;
      let depth = 0;
      for (i++; i < raw.length; i++) {
        if (raw[i] === "{") depth++;
        if (raw[i] === "}" && --depth === 0) break;
      }
      continue;
    }
    const token = Object.hasOwn(ALIAS, raw[i]) ? ALIAS[raw[i]] : raw[i];
    // A wrapper's group becomes a plain group, flattened by emit.
    if (DROP.has(token) || WRAP.has(token) || token === "&" || token === "~" || token === "$") continue;
    if (token.startsWith("\\") && FUNCS.has(token.slice(1))) out.push(...token.slice(1));
    else out.push(token);
  }
  const simplified = [];
  emit(parse(out, 0, false)[0], simplified);
  out = simplified.filter((token) => token !== "");
  out = out.filter((token, k) => !(token === "^" && (out[k + 1] === "'" || out[k + 1] === "*"))); // x^{\prime} is x'
  const stop = new Set([".", ",", ";", ":", "?"]);
  while (out.length && stop.has(out.at(-1))) out.pop();
  while (out.length && stop.has(out[0])) out.shift();
  return out;
}

/** The canonical string of a formula: equal for equivalent spellings. */
export function normalise(source) {
  let out = "", last = "";
  for (const token of tokens(source)) {
    if (last.startsWith("\\") && letter(last.slice(-1)) && letter(token[0] ?? "")) out += " ";
    out += token;
    last = token;
  }
  return out;
}

function distance(a, b) {
  if (a.length < b.length) [a, b] = [b, a];
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++)
      current.push(Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] !== b[j - 1] ? 1 : 0)));
    previous = current;
  }
  return previous[b.length];
}

/** 1 − token edit distance / longer length, on token lists. */
export function tokenSimilarity(a, b) {
  return !a.length && !b.length ? 1 : 1 - distance(a, b) / Math.max(a.length, b.length);
}
export const similarity = (a, b) => tokenSimilarity(tokens(a), tokens(b));

/** The share of a's tokens found, in order, in b's. */
export function coverage(a, b) {
  const left = tokens(a);
  if (!left.length) return 1;
  return matchingBlocks(left, tokens(b)).reduce((sum, block) => sum + block.size, 0) / left.length;
}
