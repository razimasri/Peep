import { element } from "./ui.js";
import { appendBlockRuns } from "./question-typography.js";
import { samePage, singleRegion, textTurn } from './spatial.js';
import { mathSettled, setMathFont } from "./math.js";
import { placeSymbols } from "./whiskers/unread-symbols.js";

// Figure labels remain semantic choices, but their visible content is already
// composed into the figure. Keep partially represented choices in the list.
export function choiceIsComposed(choice, composedBlocks) {
  return choice.blocks.length > 0 && choice.blocks.every(block => composedBlocks.has(block.id));
}

// A table replaces a label only when its own cell text and geometry account for
// it. An external caption or an uncertain match must stay visible.
export function tableContainsLabel(table, component, label) {
  if (!table.table || !label) return false;
  const outer = singleRegion(table), inner = singleRegion({regions:[component.region]});
  if (!samePage(outer, inner)) return false;
  const [x0,y0,x1,y1] = outer.box, [a,b,c,d] = inner.box;
  if (a < x0 || b < y0 || c > x1 || d > y1) return false;
  const normalize = value => String(value ?? '').replace(/\s+/g, ' ').trim();
  const text = normalize((label.runs ?? []).map(run => run.text ?? '').join(''));
  return Boolean(text) && table.table.cells.some(row => row.some(cell => normalize(cell) === text));
}

// Unicode scripts and their plain characters, for notation-neutral matching.
const SCRIPTS = ["⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿ₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎", "0123456789+-=()n0123456789+-=()"];
// One key for "H⁺", "H+" and \ce{H+}: scripts made plain, TeX commands, braces
// and script marks dropped, minus signs unified, whitespace folded.
function notationKey(value) {
  return Array.from(String(value ?? ""), c => {
    const index = SCRIPTS[0].indexOf(c);
    return index < 0 ? c : SCRIPTS[1][index];
  }).join("")
    .replace(/\\(?:ce|pu|mathrm|text|mathit|mathbf)\s*\{/g, "{")
    .replace(/\\[a-zA-Z]+\s*/g, " ")
    .replace(/[{}^_]/g, "")
    .replace(/[−–]/g, "-")
    .replace(/\s+/g, " ").trim();
}

// Avoid repeating semantic choice rows already displayed in a table. Cell text
// and choice text are compared notation-neutrally: formulas by their source.
export function choiceInTable(choice, blocks) {
  const normalize = notationKey;
  if (!choice.blocks.length || choice.blocks.some(block => block.asset || block.table ||
      block.kind !== "text")) return false;
  const texts = choice.blocks.map(block => normalize(block.runs.map(run => run.text ?? run.latex ?? "").join("")))
    .filter(text => text !== normalize(choice.label));
  const text = normalize(texts.join(" "));
  if (!text) return false;
  // PDF reading order can put the right cell before the left cell. Match
  // complete cell contents in either order while preserving wording inside cells.
  const matchesCells = (remaining, cells) => {
    if (!cells.length) return !remaining;
    return cells.some((cell, index) =>
      (remaining === cell || remaining.startsWith(cell + " ")) &&
      matchesCells(remaining.slice(cell.length).trimStart(), cells.filter((_, i) => i !== index)));
  };
  return blocks.some(block => block.table?.cells.some(row =>
    normalize(row[0]) === normalize(choice.label) &&
    matchesCells(text, row.slice(1).map(normalize).filter(Boolean))));
}

export function nativeTable(model) {
  const table = element("table", "", "question-semantic-table");
  const headers = Array.isArray(model.header_rows) ? model.header_rows : [];
  // Cells printed bold, as extraction read them (cell_bold, aligned with cells).
  const bold = (row, column) => Array.isArray(model.cell_bold) && model.cell_bold[row]?.[column] === true;
  // Cells with scripts as text and formula runs (cell_runs, aligned with cells;
  // null where the plain cell text is enough). Older banks have none.
  const runs = (row, column) => {
    const value = Array.isArray(model.cell_runs) ? model.cell_runs[row]?.[column] : null;
    return Array.isArray(value) && value.length ? value : null;
  };
  if (headers.length) {
    const head = element("thead");
    const occupied = [];
    const columns = Math.max(0, ...model.cells.map(row => row.length),
      ...headers.flatMap(row => row.map(cell => cell.column + (cell.colspan ?? 1))));
    headers.forEach((cells, index) => {
      const row = element("tr");
      const byColumn = new Map(cells.map(cell => [cell.column, cell]));
      for (let column = 0; column < columns;) {
        if ((occupied[column] ?? 0) > index) { column++; continue; }
        const cell = byColumn.get(column);
        // A header cell holding the first matrix row's text takes its runs.
        const headerRuns = cell && cell.text === model.cells[0]?.[column] ? runs(0, column) : null;
        const th = element("th", headerRuns ? "" : cell?.text ?? "");
        // Header text wraps as one paragraph, as plain header text does.
        if (headerRuns) appendBlockRuns(th, {kind: "text"},
          {runs: headerRuns.map(run => run.text != null ? {...run, text: run.text.replace(/\n/g, " ")} : run)});
        th.colSpan = cell?.colspan ?? 1;
        th.rowSpan = cell?.rowspan ?? 1;
        th.scope = th.colSpan > 1 ? "colgroup" : "col";
        // A single header row is the first matrix row; tiers have no cell weights.
        if (cell && headers.length === 1 && th.colSpan === 1 && bold(0, column)) th.style.fontWeight = "bold";
        for (let offset = 0; offset < th.colSpan; offset++) occupied[column + offset] = index + th.rowSpan;
        column += th.colSpan;
        row.append(th);
      }
      head.append(row);
    });
    table.append(head);
  }
  const body = element("tbody");
  // Header metadata replaces the first matrix row, including multi-tier headers.
  const first = headers.length ? 1 : 0;
  // Merged cells (cell_spans) and places printed without a box (open_cells).
  const spans = new Map(), covered = new Set(), open = new Set((model.open_cells ?? []).map(place => place.join(":")));
  for (const {row, column, rowspan, colspan} of model.cell_spans ?? []) {
    spans.set(row + ":" + column, {rowspan, colspan});
    for (let r = row; r < row + rowspan; r++) for (let c = column; c < column + colspan; c++)
      if (r !== row || c !== column) covered.add(r + ":" + c);
  }
  model.cells.slice(first).forEach((cells, offset) => {
    const row = element("tr");
    cells.forEach((value, column) => {
      const place = (first + offset) + ":" + column, span = spans.get(place);
      if (covered.has(place)) return;
      const cell = element("td");
      if (span) { cell.colSpan = span.colspan; cell.rowSpan = span.rowspan; }
      if (open.has(place)) cell.className = "question-table-open";
      if (bold(first + offset, column)) cell.style.fontWeight = "bold";
      const cellRuns = runs(first + offset, column);
      if (cellRuns) {
        appendBlockRuns(cell, {kind: "text"}, {runs: cellRuns});
        row.append(cell);
        return;
      }
      let previousLeader = false;
      String(value ?? "").split("\n").forEach((line, index) => {
        const isLeader = /^\s*(?:[.\u00b7\u2026]\s*){5,}$/.test(line);
        if (index && !isLeader && !previousLeader) cell.append(document.createTextNode("\n"));
        previousLeader = isLeader;
        // Dotted response leaders are writing spans, not wrapping prose.
        if (isLeader) {
          const span = element("span", "", "table-answer-span");
          const leader = element("span", line.trim(), "table-answer-leader");
          leader.setAttribute("aria-hidden", "true");
          span.setAttribute("role", "img");
          span.setAttribute("aria-label", "Answer space");
          span.append(leader);
          cell.append(span);
        } else cell.append(document.createTextNode(line));
      });
      row.append(cell);
    });
    body.append(row);
  });
  table.append(body);
  return table;
}

export function labelFontSize(lineHeight, spans = []) {
  if (!Array.isArray(spans)) spans = [];
  const sizes = spans.filter(s => /\S/.test(s.text ?? "") && Number.isFinite(s.size) && s.size > 0).map(s => s.size);
  const sourceSize = sizes.length && Math.max(...sizes) <= Math.min(...sizes) * 1.1
    ? Math.min(...sizes) : null;
  return sourceSize ?? lineHeight / 1.25;
}

// unlabelled: compose a figure with no labels too (a native drawing has no other way in).
export function compositeFigure(block, parent, blocks, image, current, unlabelled = false) {
  const region = singleRegion(block);
  if (!block.asset || !region) return false;
  const drawn = unlabelled && (block.native ?? []).find(object => ["geometry", "wave", "optics"].includes(object.format));
  const clear = Boolean(drawn) && !drawn.value?.shaded;
  const labels = (block.components ?? []).filter(c => c.kind === "label" &&
    samePage(c.region, region) &&
    singleRegion({regions:[c.region]}) && blocks.has(c.block_id));
  if (!labels.length && !unlabelled) return false;
  // Retained SVG already contains the ordered vector/raster paints. Its viewport
  // is the owner's source region, not the bounds of the vector component.
  const [x0, y0, x1, y1] = region.box;
  const bounds = labels.reduce((b, c) => [Math.min(b[0], c.region.box[0]), Math.min(b[1], c.region.box[1]),
    Math.max(b[2], c.region.box[2]), Math.max(b[3], c.region.box[3])], [...region.box]);
  const [left, top, right, bottom] = bounds;
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", `0 0 ${right-left} ${bottom-top}`);
  svg.style.cssText = `display:block;width:100%;max-width:${(right-left)*4/3}px;height:auto;overflow:visible`;
  svg.setAttribute("aria-label", "Figure from the question paper");
  const artwork = document.createElementNS(ns, "image");
  for (const [key, value] of Object.entries({x:x0-left,y:y0-top,width:x1-x0,height:y1-y0,preserveAspectRatio:"none"})) artwork.setAttribute(key, value);
  svg.append(artwork);
  const fittedLabels = [];
  // Slanted category names saved without their spans' direction take the angle
  // their chart's axis recorded.
  const slants = new Map((block.native ?? []).flatMap(object => (object.links ?? []).filter(link => link.role === "tick_label").flatMap(link => {
    const axis = object.value?.axes?.find(axis => axis.categories?.some(category => category.key === link.element_key));
    const angle = object.value?.layout?.axes?.[axis?.key]?.label_angle;
    return Number.isFinite(angle) ? [[link.block_id, angle]] : [];
  })));
  // Source geometry places labels: each printed line of a label sits at its
  // own spans' box. Joined labels (an origin "0" on each axis, stacked or
  // offset lines) are one semantic block but not one rectangle. The region
  // box remains the fallback when lines and spans cannot be paired.
  const placements = labels.flatMap(c => {
    const label = blocks.get(c.block_id);
    if (label.kind === "response_space") return [{c, label}];
    const lines = [[]];
    for (const run of label.spatial_runs ?? label.runs ?? []) {
      if (run.text == null) { lines.at(-1).push(run); continue; }
      let symbols = run.symbols;
      run.text.split("\n").forEach((piece, i) => {
        if (i) lines.push([]);
        if (piece) lines.at(-1).push({...run, text: piece, symbols});
        symbols = symbols?.slice(piece.split("\ufffd").length - 1);
      });
    }
    const rows = [];
    for (const span of (label.source_spans ?? []).filter(span => /\S/.test(span.text ?? ""))) {
      const b = span.bbox;
      if (!Array.isArray(b) || b.length !== 4 || !b.every(Number.isFinite)) return [{c, label}];
      const row = rows.at(-1), middle = (b[1] + b[3]) / 2;
      if (row && row.box[1] <= middle && middle <= row.box[3]) {
        row.box = [Math.min(row.box[0], b[0]), Math.min(row.box[1], b[1]), Math.max(row.box[2], b[2]), Math.max(row.box[3], b[3])];
        row.spans.push(span);
      } else rows.push({box: [...b], spans: [span]});
    }
    if (lines.length < 2 || rows.length !== lines.length) return [{c, label}];
    return rows.map((row, i) => ({
      c: {...c, region: {...c.region, box: row.box}},
      label: {...label, runs: lines[i], spatial_runs: undefined, source_spans: row.spans},
    }));
  });
  const drawnLabels = new Map();
  for (const {c, label} of placements) {
    if (label.kind === "response_space") {
      const [x, y, r, b] = c.region.box;
      const line = document.createElementNS(ns, "line");
      for (const [key, value] of Object.entries({x1:x-left, x2:r-left, y1:b-top-(b-y)*.25,
        y2:b-top-(b-y)*.25, stroke:"currentColor", "stroke-dasharray":"1 2", "aria-label":"Answer space"})) {
        line.setAttribute(key, value);
      }
      svg.append(line);
      continue;
    }
    const runs = label.spatial_runs ?? label.runs ?? [];
    const [x,y,r,b] = c.region.box;
    const sourceSpans = (label.source_spans ?? []).filter(span => /\S/.test(span.text ?? ""));
    const matrices = sourceSpans.map(span => span.text_matrix);
    const matrix = matrices.length && matrices.every(m => Array.isArray(m) && m.length === 4 && m.every(Number.isFinite)) &&
      matrices.every(m => m.every((v, i) => Math.abs(v - matrices[0][i]) < .01)) ? matrices[0] : null;
    // Turned text uses a level box as long and high as its line, turned about
    // the recorded centre: a quarter turn swaps the printed box's sides; a
    // slanted line is about 4/3 of its size high (as its font box is).
    const turn = textTurn(sourceSpans) || slants.get(c.block_id) || 0, turned = Math.abs(turn) > 1;
    // PDF text can be overprinted (for example a number with a halo).
    // Draw coincident plain-text copies once, without hiding source records.
    if (runs.length && runs.every(run => typeof run.text === "string" && !run.latex && !run.symbols?.length)) {
      const key = runs.map(run => run.text).join("");
      const copies = drawnLabels.get(key) ?? [];
      if (copies.some(copy => Math.abs(copy.turn - turn) <= 0.1 &&
          copy.box.every((edge, i) => Math.abs(edge - c.region.box[i]) <= 0.1))) continue;
      copies.push({turn, box: c.region.box});
      drawnLabels.set(key, copies);
    }
    const [cos, sin] = [Math.cos, Math.sin].map(f => Math.abs(f(turn * Math.PI / 180)));
    const lineHigh = turned && sin < .99 ? 4/3 * labelFontSize(Math.min(r-x, b-y), sourceSpans) : r-x;
    const width = !turned ? r-x : sin > cos ? (b-y - lineHigh*cos) / sin : (r-x - lineHigh*sin) / cos, height = turned ? lineHigh : b-y;
    const cx = (x+r)/2-left, cy = (y+b)/2-top;
    const foreign = document.createElementNS(ns, "foreignObject");
    for (const [key,value] of Object.entries({x:turned ? cx-width/2 : x-left,y:turned ? cy-height/2 : y-top,width,height})) foreign.setAttribute(key,value);
    if (turned) foreign.setAttribute('transform', `rotate(${turn} ${cx} ${cy})`);
    const text = element("div", "", "figure-label");
    const lines = runs.map(run => run.text ?? run.latex ?? "").join("").split("\n");
    const lineHeight = height/Math.max(1, lines.length);
    // Font bounding boxes can vary between PDF fonts even at the same point
    // size. Do not let an unusually tall box enlarge an otherwise uniform label.
    const size = labelFontSize(lineHeight, label.source_spans);
    text.style.cssText = `font-size:${size}px;line-height:${lineHeight}px;white-space:pre;overflow-wrap:normal`;
    // Letters printed over the lines of a drawing keep a little paper round them.
    if (clear) text.classList.add("over-lines");
    if (matrix && !turned) {
      const [a, b, c, d] = matrix;
      // PDF coordinates point up; CSS coordinates point down. Only apply a
      // horizontal shear here when the baseline itself is horizontal.
      if (a > 0 && d > 0 && Math.abs(b) < a * .01 && Math.abs(c / d) > .02 && Math.abs(c / d) < 2) {
        text.style.transform = `skewX(${-Math.atan(c / d)}rad)`;
        text.dataset.sourceTransform = text.style.transform;
        text.style.transformOrigin = 'left bottom';
      }
    }
    if (sourceSpans.length && sourceSpans.every(span => (span.flags & 16) || /bold/i.test(span.font ?? ""))) {
      text.style.fontWeight = "bold";
    }
    foreign.style.overflow = "visible";
    fittedLabels.push({text, size, width, height, maths: runs.some(run => run.latex)});
    text.style.width = "max-content";
    // Simple assignment arrows are inline glyphs in a source-positioned label.
    // MathML adds its own line box, which can inflate the measured height and
    // collapse the entire label when fitted into a single source line.
    const labelRuns = runs.map(run => run.latex === '\\leftarrow' ? {text:'←'} : run);
    appendBlockRuns(text, label, {runs:labelRuns, codeLines:false});
    // Beside labels in the page's own font, a formula of unknown font matches them.
    for (const formula of text.querySelectorAll(".math")) setMathFont(formula, "auto", "sans-serif");
    if (sourceSpans.length && sourceSpans.every(span => span.fixed_pitch)) {
      text.style.fontFamily = '"Nimbus Mono PS", monospace';
    }
    foreign.append(text);
    svg.append(foreign);
  }
  const figure = element("figure");
  const status = element("figcaption", "Loading figure…");
  artwork.addEventListener("error", () => {
    if (current()) { status.textContent = "Figure unavailable. See the original PDF."; figure.append(status); }
  });
  figure.append(svg,status);
  parent.append(figure);
  const fitLabels = () => {
    if (!current()) return;
    for (const {text, size, width, height, maths} of fittedLabels) {
      text.style.fontSize = `${size}px`;
      // Words set apart on one line (the leaves of a stem-and-leaf diagram)
      // keep their places: the gaps between them fill the printed width.
      const gaps = !maths && /\S {2,}\S|^(?:\S )+\S$/.test(text.textContent) && !text.textContent.includes("\n") ? text.textContent.trim().split(" ").length - 1 : 0;
      text.style.wordSpacing = "";
      if (gaps && width > text.scrollWidth + 1) text.style.wordSpacing = `${(width - text.scrollWidth) / gaps}px`;
      // Measure the rendered notation, including scripts and fractions.
      // Its size comes in whole pixels and a formula has its own side bearings,
      // a large share of one letter or a small fraction: a formula may pass its
      // printed box by a little, evenly on both sides, before it is shrunk.
      const slack = maths ? size / 3 : 0;
      const scale = Math.min(1, (width + slack) / Math.max(text.scrollWidth, 1),
        (height + slack / 2) / Math.max(text.scrollHeight, 1));
      const over = maths ? Math.max(0, text.scrollWidth * scale - width) / 2 : 0;
      // Scale the whole line box, including its fixed source line-height and
      // any embedded notation, rather than shrinking only the font within it.
      text.style.transform = `${over ? `translateX(${-over}px) ` : ''}${text.dataset.sourceTransform ?? ''} scale(${scale})`;
      text.style.transformOrigin = 'left top';
    }
  };
  fitLabels();
  void document.fonts.ready.then(fitLabels);
  // Formulas typeset asynchronously; fit again once they have their size.
  void mathSettled().then(fitLabels);
  void image(block.asset).then(url => {
    if (!current()) return;
    if (url) { artwork.setAttribute("href",url); status.remove(); }
    else status.textContent = "Figure unavailable. See the original PDF.";
  }).catch(() => { if (current()) status.textContent = "Figure unavailable. See the original PDF."; });
  return true;
}

// Older browser envelopes already retain these canonical records even though
// their presentation projection omitted geometry. Enrich in memory only.
export function spatialQuestion(question, records) {
  if (!records?.source_region) return question;
  const regions = new Map(records.source_region.map(r => [r.id, {
    document: r.document_id, page: r.page_index, box: [r.x0,r.y0,r.x1,r.y1],
  }]));
  const files = new Map((records.local_file ?? []).map(f => [f.id, {path:f.relative_path, media_type:f.media_type}]));
  const blocks = new Map();
  function copyParts(parts) {
    return parts.map(p => ({...p, blocks: copyBlocks(p.blocks),
      choices:p.choices.map(c => ({...c, blocks:copyBlocks(c.blocks)})), parts:copyParts(p.parts)}));
  }
  function copyBlocks(items) {
    return items.map(b => { const copy={...b}; blocks.set(b.id,copy); return copy; });
  }
  const result = {...question, parts:copyParts(question.parts)};
  for (const link of records.block_source ?? []) {
    const block=blocks.get(link.block_id), region=regions.get(link.region_id);
    if (!block || !region || block.regions) continue;
    block.regions=(records.block_source ?? []).filter(r=>r.block_id===link.block_id)
      .sort((a,b)=>a.position-b.position).map(r=>regions.get(r.region_id)).filter(Boolean);
  }
  const grouped = new Map();
  for (const c of records.figure_component ?? []) {
    if (!grouped.has(c.figure_block_id)) grouped.set(c.figure_block_id,[]);
    grouped.get(c.figure_block_id).push(c);
  }
  for (const [id, components] of grouped) {
    const block=blocks.get(id);
    if (!block) continue;
    block.components=components.sort((a,b)=>a.position-b.position).map(c=>({kind:c.kind,
      region:regions.get(c.source_region_id), ...(c.label_block_id!=null ? {block_id:c.label_block_id} : {}),
      ...(files.has(c.asset_file_id) ? {asset:files.get(c.asset_file_id)} : {})}));
  }
  const sourceBlocks = new Map((records.content_block ?? []).map(b=>[b.id,b]));
  for (const components of grouped.values()) for (const c of components) {
    const block=blocks.get(c.label_block_id), source=sourceBlocks.get(c.label_block_id);
    if (!block || !source || block.spatial_runs) continue;
    let symbols = null;
    try { ({ source_spans: block.source_spans, symbols } = JSON.parse(source.payload_json ?? "{}")); } catch { /* Legacy payload. */ }
    const characters=Array.from(source.plain_text ?? ''), runs=[];
    let position=0;
    for (const m of (records.content_math ?? []).filter(m=>m.block_id===block.id).sort((a,b)=>a.char_start-b.char_start)) {
      if (m.char_start>position) runs.push({text:characters.slice(position,m.char_start).join('')});
      runs.push({latex:m.latex}); position=m.char_end;
    }
    if(position<characters.length) runs.push({text:characters.slice(position).join('')});
    block.spatial_runs=placeSymbols(runs, symbols);
  }
  return result;
}
