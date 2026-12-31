// The styled exam as a plain document, for the Word, OpenDocument and LaTeX
// files. It is read from the same rendered questions as the pages, before page
// breaks, so wording, numbering, marks and answer space agree with the preview.
//
// Blocks: { type }
//   para     { runs, align, indent, marks, bold }     marks: "[3]" at the right edge
//   part     { label, blocks, room }                  room: the label's column (px) where it is not the usual one
//   choices  { items: [{ label, blocks }] }
//   figure   { image: { png, width, height }, align } sizes in CSS px
//   columns  { widths, cells: [blocks] }              side by side, widths as shares
//   table    { rows: [[{ blocks, colspan, rowspan, header }]], widths, ruled }
//   line     { blank, marks }                         one line to write on, or open working
//   answer   { start, before, after, above, marks }   "tension = ........ N"
//   box      { blocks }                               a ruled answer box
// Runs: text { text, bold, italic, underline, sub, sup, mono }, break,
//   math { latex, source, display, tree, text }, blank { width },
//   image { image, drop }: drop is how far below the baseline it ends (px),
//   for a printed symbol Peep could not name or a formula holding one.
import { mathML } from "./math.js";
import { mathText, mathTree } from "./exam-math.js";
import { renumberFigures } from "./exam-figures.js";
import { nativeTable } from "./question-layout.js";

// Only the Word export copy changes. Keep the printed picture unless the
// selected reading supplied a complete table that can be rebuilt as cells.
export function prepareWordTables(section, tables) {
  if (!tables?.models.length) return;
  for (const figure of section.querySelectorAll("figure[data-word-table]")) {
    const model = tables.models[figure.dataset.wordTable];
    if (!model?.cells.some(row => row.length)) continue;
    const wrap = document.createElement("div");
    wrap.className = "table-scroll question-table";
    try {
      wrap.append(nativeTable(model));
      renumberFigures(wrap, tables.numbers);
    } catch {
      // Unusable cell or header metadata must not cost the paper its picture.
      continue;
    }
    figure.replaceWith(wrap);
  }
}

const DPI = 300;
const ligatures = { "ﬀ": "ff", "ﬁ": "fi", "ﬂ": "fl", "ﬃ": "ffi", "ﬄ": "ffl", "ﬅ": "st", "ﬆ": "st" };

const dataUrl = async url => {
  const blob = await (await fetch(url)).blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
};

// \pu is MathJax's own: LaTeX gets what MathJax makes of it.
async function withoutUnits(latex) {
  let out = "", at = 0;
  for (let start; (start = latex.indexOf("\\pu{", at)) >= 0;) {
    let end = start + 4, depth = 1;
    while (depth && end < latex.length) { const sign = latex[end++]; if (sign === "\\") end++; else if (sign === "{") depth++; else if (sign === "}") depth--; }
    const unit = latex.slice(start, end), found = await mathML(unit).then(mml => new DOMParser().parseFromString(mml, "application/xml").querySelector("mrow[data-latex]")?.getAttribute("data-latex"), () => null);
    out += latex.slice(at, start) + (found ?? `\\mathrm{${unit.slice(4, -1)}}`);
    at = end;
  }
  return out + latex.slice(at);
}

// A drawing made into a picture sees none of the page's styles or fonts.
let fonts;
function fontFaces() {
  return fonts ??= Promise.all([...document.styleSheets].flatMap(sheet => {
    try { return [...sheet.cssRules].filter(rule => rule instanceof CSSFontFaceRule).map(rule => [rule, sheet.href ?? location.href]); } catch { return []; }
  }).map(async ([rule, base]) => {
    const source = /url\(["']?([^"')]+)/.exec(rule.style.getPropertyValue("src"))?.[1];
    const family = rule.style.getPropertyValue("font-family").replace(/["']/g, "");
    if (!source) return null;
    const data = await dataUrl(new URL(source, base)).catch(() => null);
    return data && { family, css: `@font-face{font-family:"${family}";font-weight:${rule.style.getPropertyValue("font-weight") || "normal"};font-style:${rule.style.getPropertyValue("font-style") || "normal"};src:url("${data}")}` };
  })).then(found => found.filter(Boolean));
}

const DRAWN = ["fill", "fill-opacity", "fill-rule", "stroke", "stroke-width", "stroke-opacity", "stroke-dasharray", "stroke-linecap", "stroke-linejoin", "opacity",
  "color", "font-family", "font-size", "font-style", "font-weight", "letter-spacing", "word-spacing", "line-height", "white-space", "text-anchor", "dominant-baseline", "text-align",
  "display", "visibility", "vertical-align", "position", "left", "top", "right", "bottom", "transform", "transform-origin", "overflow", "background-color",
  "margin-top", "margin-right", "margin-bottom", "margin-left", "padding-top", "padding-right", "padding-bottom", "padding-left", "width", "height",
  "align-items", "justify-content", "flex-direction", "box-sizing"];
const PATHS = DRAWN.slice(0, 10).concat("display", "visibility", "transform", "transform-origin");

async function drawing(svg) {
  const copy = svg.cloneNode(true), families = new Set();
  const sources = [svg, ...svg.querySelectorAll("*")], copies = [copy, ...copy.querySelectorAll("*")];
  sources.forEach((node, at) => {
    if (at && node.closest("defs")) return;
    const style = getComputedStyle(node), html = node.namespaceURI !== "http://www.w3.org/2000/svg", names = html || node.matches("svg, text, tspan, foreignObject") ? DRAWN : PATHS;
    if (html || node.matches("text, tspan")) for (const name of style.fontFamily.split(",")) families.add(name.trim().replace(/["']/g, ""));
    copies[at].setAttribute("style", names.filter(name => html || !["width", "height", "left", "top", "right", "bottom"].includes(name))
      .map(name => [name, style.getPropertyValue(name)]).filter(([, value]) => value && value !== "auto").map(([name, value]) => `${name}:${value}`).join(";"));
  });
  copy.querySelectorAll(".math-source, .second-reading-note").forEach(node => node.remove());
  for (const image of copy.querySelectorAll("image, img")) for (const name of ["href", "xlink:href", "src"]) {
    const url = image.getAttribute(name);
    if (url && !url.startsWith("data:")) image.setAttribute(name, await dataUrl(url));
  }
  // Formulas in labels draw shared glyphs by name; the names must be here too.
  for (const use of copy.querySelectorAll("use")) {
    const id = (use.getAttribute("href") ?? use.getAttribute("xlink:href") ?? "").slice(1);
    if (id && !copy.querySelector(`#${CSS.escape(id)}`)) {
      const glyph = document.getElementById(id);
      if (glyph) { const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs"); defs.append(glyph.cloneNode(true)); copy.prepend(defs); }
    }
  }
  const css = (await fontFaces()).filter(face => families.has(face.family)).map(face => face.css).join("");
  if (css) { const style = document.createElementNS("http://www.w3.org/2000/svg", "style"); style.textContent = css; copy.prepend(style); }
  return copy;
}

async function picture(node) {
  const { width, height } = node.getBoundingClientRect();
  if (!width || !height) return null;
  let image = node;
  if (node.localName === "svg") {
    const copy = await drawing(node);
    copy.setAttribute("width", width);
    copy.setAttribute("height", height);
    copy.style.cssText += `;max-width:none;max-height:none;width:${width}px;height:${height}px;margin:0`;
    image = new Image();
    image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(copy));
    await image.decode();
  }
  const scale = Math.min(DPI / 96, 6000 / Math.max(width, height)), canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("A figure could not be made into a picture.");
  return { png: new Uint8Array(await blob.arrayBuffer()), width, height, alt: node.getAttribute("aria-label") || node.getAttribute("alt") || "" };
}

const skipped = ".visually-hidden, .exam-question-tools, .exam-preview-marks, .exam-preview-number, .page-spacer, .exam-sheet, .part-label, .native-type-tag, .math-source, .visually-held, button, script, style";
const inlineTags = "span, em, strong, b, i, u, sub, sup, a, br, code, small, .math";
const alignment = node => ({ center: "center", right: "right", end: "right" })[getComputedStyle(node).textAlign] ?? "left";

export async function readExam(cover, sections, settings) {
  const maths = [], work = [], holders = [];
  // Loose pieces of a line, read together. Kept out of the layout, and in the
  // page until their pictures are made.
  function hold(parent, nodes) {
    const holder = document.createElement("span");
    holder.style.position = "absolute";
    holder.className = "visually-held";
    holder.append(...nodes.map(node => node.cloneNode(true)));
    parent.append(holder);
    holders.push(holder);
    return holder;
  }

  // A drawing that stands on the line of its text.
  function inlinePicture(svg, alt) {
    const run = { kind: "image", drop: -parseFloat(getComputedStyle(svg).verticalAlign) || 0 };
    work.push(async () => { run.image = await picture(svg); if (run.image) run.image.alt = alt; });
    return run;
  }

  function runsOf(root, base = {}) {
    const runs = [];
    let marks = null;
    const walk = node => {
      if (node.nodeType === Node.TEXT_NODE) {
        const style = getComputedStyle(node.parentElement), kept = /^(?:pre|break-spaces)/.test(style.whiteSpace);
        const data = node.data.replace(/[ﬀ-ﬆ]/g, sign => ligatures[sign]), pieces = kept ? data.split("\n") : [data.replace(/[ \t\n\r]+/g, " ")];
        pieces.forEach((text, at) => {
          if (at) runs.push({ kind: "break" });
          if (text) runs.push({ kind: "text", text, bold: base.bold || parseInt(style.fontWeight) >= 600, italic: style.fontStyle !== "normal",
            underline: Boolean(node.parentElement.closest("u")) || /underline/.test(style.textDecorationLine), mono: /mono|courier/i.test(style.fontFamily.split(",")[0]),
            sub: Boolean(node.parentElement.closest("sub")), sup: Boolean(node.parentElement.closest("sup")) });
        });
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      if (node.matches(".part-marks")) { marks = node.textContent.trim(); return; }
      if (node.matches(skipped)) return;
      if (node.localName === "br") return void runs.push({ kind: "break" });
      if (node.matches(".unread-symbol")) return void runs.push(inlinePicture(node.querySelector("svg"), node.getAttribute("aria-label")));
      if (node.matches(".math")) {
        // A formula with such a symbol goes in as it is drawn.
        const lines = node.querySelector(".unread-symbol") ? [...node.querySelectorAll("mjx-container > svg")] : [];
        if (lines.length) return void runs.push(...lines.map(svg => inlinePicture(svg, node.dataset.latex)));
        const run = { kind: "math", latex: node.dataset.latex, display: "display" in node.dataset };
        maths.push(run);
        return void runs.push(run);
      }
      if (node.matches(".question-fill-answer")) return void runs.push({ kind: "blank", width: node.getBoundingClientRect().width });
      if (node.matches("svg, img")) {
        const run = { kind: "image" };
        work.push(async () => { run.image = await picture(node); });
        return void runs.push(run);
      }
      for (const child of node.childNodes) walk(child);
    };
    for (const child of root.childNodes) walk(child);
    // One space between words, none at the ends of a line.
    const tidy = [];
    for (const run of runs) {
      const last = tidy.at(-1);
      if (run.kind === "text" && !run.mono) {
        if ((!last || last.kind === "break" || (last.kind === "text" && / $/.test(last.text))) && run.text.startsWith(" ")) run.text = run.text.slice(1);
        if (!run.text) continue;
      }
      if (run.kind === "text" && last?.kind === "text" && ["bold", "italic", "underline", "sub", "sup", "mono"].every(name => last[name] === run[name])) last.text += run.text;
      else tidy.push(run);
    }
    const end = tidy.at(-1);
    if (end?.kind === "text" && !(end.text = end.text.trimEnd())) tidy.pop();
    return { runs: tidy, marks };
  }

  function para(node, extra = {}) {
    const { runs, marks } = runsOf(node, extra);
    if (!runs.length && !marks) return null;
    const style = getComputedStyle(node);
    return { type: "para", runs, marks, align: alignment(node), indent: Math.max(0, parseFloat(style.marginInlineStart) || 0), ...extra };
  }

  function answerRow(row, marks = null) {
    const lines = [...row.children], at = lines.findIndex(node => !node.matches(".question-answer-label"));
    const join = nodes => runsOf(hold(row, nodes)).runs;
    const outer = row.closest(".answer-space, .question-part")?.getBoundingClientRect() ?? row.getBoundingClientRect(), own = row.getBoundingClientRect();
    return { type: "answer", marks, start: Math.max(0, own.left - outer.left), before: join(at < 0 ? lines : lines.slice(0, at)),
      after: join(at < 0 ? [] : lines.slice(at + 1).filter(node => node.matches(".question-answer-label"))) };
  }

  function figure(node) {
    const blocks = [];
    for (const child of node.children) {
      if (child.matches("figcaption")) { const caption = para(child); if (caption && !/^Loading/.test(child.textContent)) blocks.push({ ...caption, align: "center" }); continue; }
      if (!child.matches("svg, img")) { blocks.push(...read(child)); continue; }
      const block = { type: "figure" }, own = child.getBoundingClientRect(), outer = node.getBoundingClientRect();
      const before = own.left - outer.left, after = outer.right - own.right;
      block.align = before > 8 && Math.abs(before - after) < 12 ? "center" : before > after + 12 ? "right" : "left";
      work.push(async () => { block.image = await picture(child); });
      blocks.push(block);
    }
    return blocks;
  }

  function columns(node) {
    const widths = [], cells = [];
    for (const child of node.children) {
      const width = child.getBoundingClientRect().width, blocks = child.localName === "span" ? [para(child)].filter(Boolean) : read(child);
      if (!blocks.length && cells.length) { widths[widths.length - 1] += width; continue; }
      widths.push(width);
      cells.push(blocks);
    }
    const total = widths.reduce((sum, width) => sum + width, 0) || 1;
    return cells.length > 1 ? [{ type: "columns", widths: widths.map(width => width / total), cells }] : cells[0] ?? [];
  }

  function table(node) {
    const rows = [...node.rows].map(row => [...row.cells].map(cell => ({ blocks: read(cell), colspan: cell.colSpan, rowspan: cell.rowSpan,
      header: cell.localName === "th", open: cell.classList.contains("question-table-open") })));
    const widest = [...node.rows].find(row => [...row.cells].every(cell => cell.colSpan === 1) && row.cells.length === Math.max(...[...node.rows].map(each => each.cells.length)));
    const widths = widest && [...widest.cells].map(cell => cell.getBoundingClientRect().width), total = widths?.reduce((sum, width) => sum + width, 0);
    return { type: "table", rows, widths: total ? widths.map(width => width / total) : null, width: node.getBoundingClientRect().width };
  }

  function space(node) {
    const blocks = [];
    for (const child of node.children) {
      if (child.matches(".answer-line")) blocks.push({ type: "line", blank: child.matches(".answer-blank"), marks: null });
      else if (child.matches(".question-answer-row")) blocks.push(answerRow(child));
      else if (child.matches(".answer-end")) {
        const marks = child.querySelector(".part-marks")?.textContent.trim() ?? null, row = child.querySelector(".question-answer-row"), line = child.querySelector(".answer-line");
        blocks.push(row ? answerRow(row, marks) : { type: "line", blank: !line || line.matches(".answer-blank"), marks });
      }
    }
    return node.matches(".answer-box") ? [{ type: "box", blocks }] : blocks;
  }

  function read(container) {
    const blocks = [];
    let loose = null;
    const end = () => {
      if (!loose) return;
      const block = para(hold(container, loose));
      if (block) blocks.push({ ...block, align: alignment(container), indent: 0, bold: container.localName === "th" });
      loose = null;
    };
    for (const node of [...container.childNodes]) {
      const element = node.nodeType === Node.ELEMENT_NODE;
      if (node.nodeType === Node.TEXT_NODE ? node.data.trim() || loose : element && node.matches(inlineTags) && !node.matches(".part-heading, .part-label, .choice-label") && !node.matches(skipped)) { (loose ??= []).push(node); continue; }
      end();
      if (!element || node.matches(skipped)) continue;
      if (node.matches(".question-part.labelled-part")) blocks.push({ type: "part", label: node.querySelector(":scope > .part-label")?.textContent.trim() ?? "", blocks: read(node),
        ...(node.matches(".answer-point") && { room: parseFloat(getComputedStyle(node).paddingLeft) }) });
      else if (node.matches(".part-heading")) blocks.push(para(node, { bold: true }));
      else if (node.matches(".part-marks")) blocks.push({ type: "para", runs: [], marks: node.textContent.trim(), align: "left", indent: 0 });
      else if (node.matches(".question-text-row, .question-figure-row")) blocks.push(...columns(node));
      else if (node.matches("p, pre, h1, h2, h3, h4, h5")) blocks.push(para(node, node.matches("p, pre") ? {} : { bold: true }));
      else if (node.matches("figure")) blocks.push(...figure(node));
      else if (node.matches("svg, img")) { const block = { type: "figure", align: "left" }; work.push(async () => { block.image = await picture(node); }); blocks.push(block); }
      else if (node.matches(".choice-list")) blocks.push({ type: "choices", items: [...node.children].map(item => ({
        label: item.querySelector(":scope > .choice-label")?.textContent.trim() + (item.closest("[data-style=ib]") ? "." : ""), blocks: read(item.querySelector(":scope > div")) })) });
      else if (node.matches("ul, ol")) blocks.push({ type: "choices", items: [...node.children].map((item, at) => ({ label: node.localName === "ol" ? `${at + 1}.` : "•", blocks: read(item) })) });
      else if (node.matches("table")) blocks.push(table(node));
      else if (node.matches(".answer-space")) blocks.push(...space(node));
      else if (node.matches(".question-answer-row")) blocks.push(answerRow(node));
      else if (node.matches(".question-answer-marks")) {
        const row = node.querySelector(".question-answer-row"), marks = node.querySelector(".part-marks")?.textContent.trim() ?? null;
        blocks.push(row ? answerRow(row, marks) : { type: "line", blank: true, marks });
      } else blocks.push(...read(node));
    }
    end();
    return blocks.filter(Boolean);
  }

  const exam = {
    ...settings,
    title: cover.querySelector("h3")?.textContent ?? "Exam",
    school: cover.querySelector(".exam-preview-school")?.textContent ?? "",
    lines: [...cover.querySelectorAll(".exam-preview-document, .exam-preview-total")].map(node => node.textContent),
    student: [...cover.querySelectorAll(".exam-preview-student p")].map(node => {
      const text = [...node.childNodes].filter(child => child.nodeType === Node.TEXT_NODE).map(child => child.data);
      return { label: text[0], after: text[1] ?? "", wide: node.matches(".student-name") };
    }),
    instructions: [...cover.querySelectorAll(".exam-preview-instructions li")].map(node => node.textContent),
    key: [...cover.querySelectorAll(".exam-boundaries, .exam-key")].flatMap(read),
    questions: [...sections].map(([section, newPage]) => ({ number: section.querySelector(".exam-preview-number").lastChild.data + (section.dataset.style === "ib" ? "." : ""),
      heading: section.previousElementSibling?.matches(".exam-section-heading") ? section.previousElementSibling.textContent : null,
      ib: section.dataset.style === "ib", newPage, blocks: read(section.querySelector(".exam-preview-details")) })),
    serif: [...sections.keys()].filter(section => /serif/i.test(getComputedStyle(section.querySelector(".question-content") ?? section).fontFamily) &&
      !/sans/i.test(getComputedStyle(section.querySelector(".question-content") ?? section).fontFamily)).length * 2 > sections.size,
  };
  for (const run of maths) {
    run.source = await withoutUnits(run.latex);
    try {
      run.tree = mathTree(await mathML(run.latex, run.display));
      run.text = mathText(run.tree);
    } catch { run.text = [{ kind: "text", text: run.latex }]; }
  }
  for (const step of work) await step();
  for (const holder of holders) holder.remove();
  return exam;
}
