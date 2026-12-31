// A LaTeX document of an exam (exam-document.js), zipped with its figures.
// It uses the stored LaTeX of each formula and a few small macros of its own,
// and compiles with pdfLaTeX, XeLaTeX or LuaLaTeX unless its first line says so.
import { zipFiles } from "./zip-writer.js";

const PT = 72.27 / 96;
const special = { "\\": "\\textbackslash{}", "{": "\\{", "}": "\\}", "$": "\\$", "&": "\\&", "#": "\\#", "%": "\\%", "_": "\\_", "^": "\\textasciicircum{}", "~": "\\textasciitilde{}", "<": "\\textless{}", ">": "\\textgreater{}", "|": "\\textbar{}" };
const escape = text => text.replace(/[\\{}$&#%_^~<>|]/g, sign => special[sign]).replace(/\u00a0/g, "~").replace(/[\u200b\u2060\ufeff]/g, "");

// Signs printed in running text that a text font may lack.
const signs = { "−": "-", "×": "\\times", "÷": "\\div", "±": "\\pm", "∓": "\\mp", "°": "{}^\\circ", "≤": "\\leq", "≥": "\\geq", "≠": "\\neq", "≈": "\\approx", "≡": "\\equiv", "∝": "\\propto", "∞": "\\infty",
  "→": "\\rightarrow", "←": "\\leftarrow", "↑": "\\uparrow", "↓": "\\downarrow", "↔": "\\leftrightarrow", "⇌": "\\rightleftharpoons", "⇒": "\\Rightarrow", "⇔": "\\Leftrightarrow", "√": "\\surd", "∑": "\\sum", "∫": "\\int", "∂": "\\partial",
  "∆": "\\Delta", "∇": "\\nabla", "∈": "\\in", "∉": "\\notin", "∩": "\\cap", "∪": "\\cup", "⊂": "\\subset", "⊆": "\\subseteq", "∅": "\\emptyset", "∠": "\\angle", "⊥": "\\perp", "∥": "\\parallel", "·": "\\cdot", "⋅": "\\cdot", "∙": "\\cdot", "∗": "*",
  "′": "{}^{\\prime}", "″": "{}^{\\prime\\prime}", "∴": "\\therefore", "∵": "\\because", "∼": "\\sim", "≅": "\\cong", "¬": "\\neg", "∧": "\\wedge", "∨": "\\vee", "⊕": "\\oplus", "□": "\\square", "■": "\\blacksquare", "●": "\\bullet", "○": "\\circ", "▲": "\\blacktriangle", "△": "\\triangle", "✓": "\\checkmark", "✗": "\\times",
  "½": "\\frac{1}{2}", "¼": "\\frac{1}{4}", "¾": "\\frac{3}{4}", "ℓ": "\\ell", "ℏ": "\\hbar", "Ω": "\\Omega",
  "\u00b5": "\\mathrm{\\mu}", "\u2009": "\\,", "\u2002": "\\ ", "\u2003": "\\quad", "\u202f": "\\," };
[..."⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿ"].forEach((sign, at) => { signs[sign] = `{}^{${"0123456789+-=()n"[at]}}`; });
[..."₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎"].forEach((sign, at) => { signs[sign] = `{}_{${"0123456789+-=()"[at]}}`; });
const greek = "alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho varsigma sigma tau upsilon varphi chi psi omega".split(" ");
greek.forEach((name, at) => { signs[String.fromCharCode(0x3b1 + at)] = name === "omicron" ? "o" : name === "epsilon" ? "\\varepsilon" : `\\${name}`; });
for (const name of ["Gamma", "Delta", "Theta", "Lambda", "Xi", "Pi", "Sigma", "Upsilon", "Phi", "Psi", "Omega"]) signs[String.fromCharCode(0x391 + greek.indexOf(name.toLowerCase() === "phi" ? "varphi" : name.toLowerCase()))] = `\\${name}`;
// What pdfLaTeX's usual text fonts print without help.
const printable = /[\u0000-\u007f¡-ÿŒœŠšŸŽž‘’‚“”„†‡•…‰‹›–—€™]/u;

export function latexFile(exam) {
  const figures = [], points = px => `${Math.round(px * PT * 10) / 10}pt`;
  const bold = (text, ib) => ib ? text : `\\textbf{${text}}`;

  function inline(runs) {
    return runs.map(run => {
      if (run.kind === "break") return "\\newline ";
      if (run.kind === "math") return run.display || /\\int(?![A-Za-z])/.test(run.source) ? `$\\displaystyle ${run.source}$` : `$${run.source}$`;
      if (run.kind === "blank") return `\\answerblank{${points(run.width)}}`;
      if (run.kind === "image") return run.image ? `\\raisebox{${run.drop == null ? "-0.3\\height" : points(-run.drop)}}{${include(run.image)}}` : "";
      const [, before, body, after] = /^(\s*)([^]*?)(\s*)$/.exec(run.text);
      if (!body) return run.text;
      let text = escape(body);
      if (run.mono) text = `\\texttt{${text.replace(/ {2,}/g, run => "~".repeat(run.length))}}`;
      if (run.italic) text = `\\textit{${text}}`;
      if (run.bold) text = `\\textbf{${text}}`;
      if (run.underline) text = `\\underline{${text}}`;
      if (run.sub) text = `\\textsubscript{${text}}`;
      if (run.sup) text = `\\textsuperscript{${text}}`;
      return before + text + after;
    }).join("");
  }
  function include(image) {
    const name = `figures/figure-${figures.push(image)}.png`;
    return `\\examfigure{${points(image.width)}}{${name}}`;
  }

  // A part, question or option. Its label stands on a line of its own above a figure or table.
  const item = (label, blocks, ib, name = "examitem", room = 0) => `\\begin{${name}}${room ? `[${points(room)}]` : ""}{${label}}\n${["para", "part", "line", "answer"].includes(blocks[0]?.type) ? "" : "\\labelline\n"}${write(blocks, ib)}\n\\end{${name}}`;

  function write(blocks, ib, cell = false) {
    return blocks.map(block => {
      switch (block.type) {
        case "part": return item(bold(escape(block.label), ib), block.blocks, ib, "examitem", block.room);
        case "para": {
          const text = inline(block.bold ? block.runs.map(run => ({ ...run, bold: true })) : block.runs) + (block.marks ? `\\partmarks{${bold(escape(block.marks), ib)}}` : "");
          if (cell) return text;
          return block.align === "center" ? `{\\centering ${text}\\par}` : block.align === "right" ? `{\\raggedleft ${text}\\par}` : text;
        }
        case "choices": return `\\nopagebreak\\begin{samepage}\n${block.items.map(each => item(bold(each.label === "•" ? "\\textbullet" : escape(each.label), ib), each.blocks, ib)).join("\n")}\n\\end{samepage}`;
        case "figure": return !block.image ? "" : block.align === "center" ? `{\\centering ${include(block.image)}\\par}` : block.align === "right" ? `{\\raggedleft ${include(block.image)}\\par}` : include(block.image);
        case "columns": {
          const share = .96 / block.widths.reduce((sum, width) => sum + width, 0);
          return "\\noindent" + block.cells.map((blocks, at) => `\\begin{minipage}[c]{${(block.widths[at] * share).toFixed(3)}\\linewidth}\\setlength{\\parskip}{.45em}\n${write(blocks, ib)}\n\\end{minipage}`).join("\\hfill\n");
        }
        case "table": return table(block, ib);
        case "line": return `\\${block.blank ? "openline" : "answerline"}${block.marks ? `[${"{"}${bold(escape(block.marks), ib)}${"}"}]` : ""}`;
        case "answer": return `\\answer{${points(block.start)}}{${inline(block.before)}}{${inline(block.after)}${block.marks ? ` ${bold(escape(block.marks), ib)}` : ""}}`;
        case "box": return `\\begin{answerbox}\n${block.blocks.map(each => write([each], ib)).join(" \\\\\n")} \\\\\n\\end{answerbox}`;
      }
      return "";
    }).filter(Boolean).join("\n\n");
  }

  function table(block, ib) {
    const columns = Math.max(1, ...block.rows.map(row => row.reduce((sum, cell) => sum + cell.colspan, 0)));
    const widths = block.widths?.length === columns ? block.widths : Array(columns).fill(1 / columns), whole = Math.min(1, block.width / 640);
    const width = (at, span) => `\\dimexpr${(widths.slice(at, at + span).reduce((sum, each) => sum + each, 0) * whole).toFixed(3)}\\linewidth-2\\tabcolsep\\relax`;
    const open = Array(columns).fill(0);
    const rows = block.rows.map(row => {
      const cells = [];
      let column = 0;
      const covered = () => { while (column < columns && open[column] > 0) { cells.push(""); open[column]--; column++; } };
      for (const cell of row) {
        covered();
        const inner = write(cell.blocks.map(each => cell.header ? { ...each, bold: true } : each), ib, true).replace(/\n\n/g, "\\newline ");
        const down = cell.rowspan > 1 ? `\\multirow{${cell.rowspan}}{*}{\\parbox{${width(column, cell.colspan)}}{${inner}}}` : inner;
        cells.push(cell.colspan > 1 ? `\\multicolumn{${cell.colspan}}{${column ? "" : "|"}p{${width(column, cell.colspan)}}|}{${down}}` : down);
        for (let at = 0; at < cell.colspan; at++) open[column + at] = cell.rowspan - 1;
        column += cell.colspan;
      }
      covered();
      const lines = open.map((left, at) => left > 0 ? "" : `\\cline{${at + 1}-${at + 1}}`).join("");
      return `${cells.join(" & ")} \\\\ ${open.some(left => left > 0) ? lines : "\\hline"}`;
    });
    return `\\noindent\\begin{tabular}{|${widths.map((_, at) => `p{${width(at, 1)}}`).join("|")}|}\n\\hline\n${rows.join("\n")}\n\\end{tabular}`;
  }

  const cover = [];
  if (exam.school) cover.push(`{\\large\\bfseries ${escape(exam.school)}\\par}`);
  cover.push(`{\\LARGE\\bfseries ${escape(exam.title)}\\par}`, ...exam.lines.map(line => `${escape(line)}\\par`));
  const field = (each, width) => `\\parbox{${width}\\linewidth}{\\rule{0pt}{1.8em}${escape(each.label)} \\dotfill\\ ${escape(each.after)}}`;
  for (const each of exam.student.filter(each => each.wide)) cover.push(`\\noindent${field(each, 1)}\\par`);
  const narrow = exam.student.filter(each => !each.wide);
  if (narrow.length) cover.push(`\\noindent${narrow.map(each => field(each, (.97 / narrow.length).toFixed(3))).join("\\hfill\n")}\\par`);
  if (exam.instructions.length) cover.push(`\\begin{itemize}\n${exam.instructions.map(line => `\\item ${escape(line)}`).join("\n")}\n\\end{itemize}`);
  const questions = exam.questions.map((question, at) => `${at && question.newPage ? "\\clearpage\n" : ""}${question.heading ? `\\bigskip{\\large\\bfseries ${escape(question.heading)}\\par}\\nopagebreak\n` : ""}% Question ${at + 1}\n${item(escape(question.number), question.blocks, question.ib, "question")}`);
  const body = `${cover.join("\n")}\n\\bigskip\n\n${write(exam.key, false)}\n\n${questions.join("\n\n")}\n`;

  const used = [...new Set(body)].filter(sign => !/[\u0000-\u007f]/.test(sign));
  // A sign the paper's own font named for itself alone: a box, not an error.
  for (const sign of used) if (/[\ue000-\uf8ff]/.test(sign)) signs[sign] = "\\square";
  const mapped = used.filter(sign => signs[sign]), strange = used.filter(sign => !signs[sign] && !printable.test(sign));
  const font = exam.serif ? ["tgtermes", "TeX Gyre Termes", "mathptmx"] : ["tgheros", "TeX Gyre Heros", "helvet"];
  const size = exam.text >= 24 ? 20 : exam.text >= 18 ? 17 : exam.text;
  const height = exam.questions.every(question => question.ib) ? "7.6mm" : "8.5mm";
  const source = `${strange.length ? `% !TEX program = xelatex\n% Compile with XeLaTeX or LuaLaTeX: the text has signs pdfLaTeX lacks (${strange.join(" ")}).\n` : "% Compile with pdfLaTeX, XeLaTeX or LuaLaTeX.\n"}\\documentclass[${size}pt]{${size >= 10 && size <= 12 ? "article" : "extarticle"}}
\\usepackage[${exam.paper === "Letter" ? "letterpaper" : "a4paper"},margin=${exam.margin}mm]{geometry}
\\usepackage{iftex}
\\ifPDFTeX
  \\usepackage[T1]{fontenc}
  \\usepackage[utf8]{inputenc}
  \\usepackage{textcomp}
  \\IfFileExists{${font[0]}.sty}{\\usepackage{${font[0]}}}{\\usepackage{${font[2]}}}${exam.serif ? "" : "\n  \\renewcommand{\\familydefault}{\\sfdefault}"}
\\else
  \\usepackage[no-math]{fontspec}
  \\IfFontExistsTF{${font[1]}}{\\setmainfont{${font[1]}}}{}
\\fi
\\usepackage{amsmath,amssymb,graphicx,longtable${/\\\\(?:x|b)?cancel/.test(body) ? ",cancel" : ""}${body.includes("\\\\multirow") ? ",multirow" : ""}}
\\usepackage[version=4]{mhchem}
% Signs in the text, by their Unicode numbers.
\\ifPDFTeX
  \\newcommand{\\sign}[2]{\\DeclareUnicodeCharacter{#1}{\\ensuremath{#2}}}
\\else
  \\newcommand{\\sign}[2]{\\catcode"#1=\\active\\begingroup\\lccode\`\\~="#1\\relax\\lowercase{\\endgroup\\protected\\def~}{\\ensuremath{#2}}}
\\fi
${mapped.map(sign => `\\sign{${sign.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}}{${signs[sign]}}`).join("\n")}
\\setlength{\\parindent}{0pt}
\\setlength{\\emergencystretch}{3em}
\\setlength{\\parskip}{${exam.reading === "easy" ? ".7em" : ".45em"}}
\\linespread{${exam.reading === "easy" ? "1.45" : "1.08"}}
${exam.reading === "easy" ? "\\raggedright\n" : ""}\\providecommand{\\degree}{\\ensuremath{{}^\\circ}}

% A question, part or option: \\begin{examitem}[margin]{label} ... \\end{examitem}
\\newenvironment{examitem}[2][2.2em]{\\begin{list}{#2}{\\setlength{\\leftmargin}{#1}\\setlength{\\labelsep}{.2em}\\setlength{\\labelwidth}{\\dimexpr\\leftmargin-\\labelsep\\relax}%
  \\setlength{\\topsep}{.3em}\\setlength{\\partopsep}{0pt}\\setlength{\\itemsep}{0pt}\\setlength{\\parsep}{\\parskip}\\setlength{\\listparindent}{0pt}%
  \\renewcommand{\\makelabel}[1]{##1\\hfil}}\\item\\relax}{\\end{list}}
\\newenvironment{question}[1]{\\bigskip\\begin{examitem}{\\textbf{#1}}}{\\end{examitem}}
\\newcommand{\\labelline}{\\leavevmode\\par\\nobreak\\vspace{-.6\\baselineskip}}
% Marks at the end of the line, or on the next one where they do not fit.
\\newcommand{\\partmarks}[1]{{\\unskip\\nobreak\\hfil\\penalty50\\hskip1em\\null\\nobreak\\hfil\\mbox{#1}\\parfillskip=0pt\\finalhyphendemerits=0\\par}}
% A dotted line, or open space for working, with marks at its end if given.
\\newcommand{\\answerline}[1][]{{\\par\\parskip=0pt\\noindent\\rule{0pt}{${height}}\\dotfill\\ #1\\par}}
\\newcommand{\\openline}[1][]{{\\par\\parskip=0pt\\noindent\\rule{0pt}{${height}}\\hfill#1\\par}}
% \\answer{indent}{text before}{unit after}
\\newcommand{\\answer}[3]{{\\par\\noindent\\rule{0pt}{${height}}\\hspace*{#1}#2 \\dotfill\\ #3\\par}}
\\newcommand{\\answerblank}[1]{\\makebox[#1]{\\dotfill}}
% One row to a line, so that a long box can go on over the page.
\\newenvironment{answerbox}{\\begin{longtable}{|p{\\dimexpr\\textwidth-2\\tabcolsep-2\\arrayrulewidth\\relax}|}\\hline\\endhead\\hline\\endfoot}{\\end{longtable}}
% A figure at its printed width, or the line's if that is smaller.
\\newlength{\\figurewidth}
\\newcommand{\\examfigure}[2]{\\setlength{\\figurewidth}{#1}\\ifdim\\figurewidth>\\linewidth\\setlength{\\figurewidth}{\\linewidth}\\fi\\includegraphics[width=\\figurewidth]{#2}}

\\begin{document}
${body}
\\end{document}
`;
  return zipFiles({ "exam.tex": source, ...Object.fromEntries(figures.map((image, at) => [`figures/figure-${at + 1}.png`, image.png])) }, "application/zip");
}
