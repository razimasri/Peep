// Pages for the exam preview and for print. The paper stays one continuous
// flow: breaks are chosen from measured heights, then a spacer before each
// page's first block pushes it to the next sheet. Screen and print share that
// geometry (print only drops the gap between sheets), so they break alike.
import { element } from "./ui.js";

const mm = 96 / 25.4;
const flows = ".exam-preview-question, .exam-preview-details, .exam-preview-entry, .question-content, .question-part, .answer-entry, .answer-space";
const captions = /^\s*(?:Fig(?:ure|\.)?|Table)\s*[\d(A-Z]/;

// Lines of a paragraph as { top, bottom }, from the boxes of its content.
function linesOf(paragraph) {
  const range = document.createRange();
  range.selectNodeContents(paragraph);
  const lines = [];
  for (const rect of [...range.getClientRects()].filter(({ height, width }) => height && width).sort((a, b) => a.bottom - b.bottom)) {
    const line = lines.at(-1);
    if (line && rect.top < line.bottom - Math.min(rect.height, line.bottom - line.top) * .4) { line.top = Math.min(line.top, rect.top); line.bottom = Math.max(line.bottom, rect.bottom); }
    else lines.push({ top: rect.top, bottom: rect.bottom });
  }
  return lines;
}

// Moves what starts at or below `y` into a copy of the paragraph after it. A
// formula moves whole: a line of working is often nothing else.
function splitParagraph(paragraph, y) {
  const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT), range = document.createRange();
  while (walker.nextNode()) {
    const node = walker.currentNode, formula = node.nodeType === Node.ELEMENT_NODE;
    if (formula) {
      if (!node.matches(".math") || !(node.getClientRects()[0]?.top >= y - 2)) continue;
      range.setStartBefore(node);
    } else {
      if (node.parentElement.closest("svg, .math")) continue;
      range.selectNodeContents(node);
      if (![...range.getClientRects()].some(rect => rect.width && rect.top >= y - 2)) continue;
      let low = 0, high = node.length;
      while (low < high) {
        const middle = (low + high) >> 1;
        range.setStart(node, middle);
        range.setEnd(node, middle + 1);
        const rect = [...range.getClientRects()].at(-1);
        if (rect && rect.top >= y - 2) high = middle; else low = middle + 1;
      }
      range.setStart(node, low);
    }
    range.setEndAfter(paragraph.lastChild);
    const rest = paragraph.cloneNode(false);
    rest.append(range.extractContents());
    rest.classList.add("continued");
    paragraph.after(rest);
    return rest;
  }
  return null;
}

// Moves `child` and what follows it into a copy of its container after it.
function splitBefore(container, child) {
  const rest = container.cloneNode(false), list = child.parentElement;
  let into = rest;
  if (list !== container) {
    // A table: its heading rows are repeated above the moved ones.
    for (const node of container.children) {
      if (node === list || node.contains(list)) break;
      if (node.matches("thead, colgroup, caption")) rest.append(node.cloneNode(true));
    }
    into = list.cloneNode(false);
    rest.append(into);
  }
  while (child) { const next = child.nextElementSibling; into.append(child); child = next; }
  rest.classList.add("continued");
  container.after(rest);
  return rest;
}

// Everything that can start a page: { top, bottom, start(), cost, item }.
// cost: how bad a break before it is. start() makes that break possible and
// returns the element which then opens the page.
function blocksOf(paper, pageHeight) {
  const blocks = [];
  let previous = null, item = null;
  const box = (node) => node.getBoundingClientRect();
  function level(target) {
    if (target.matches(".exam-preview-question")) return 0;
    if (!target.matches(".question-part, .answer-entry")) return 75;
    let depth = 0;
    for (let node = target.parentElement; node && node !== paper; node = node.parentElement) if (node.matches(".labelled-part, .answer-entry")) depth++;
    return 12 + 10 * depth;
  }
  function add(node, target, cost, options = {}) {
    const { top, bottom } = options.at ?? box(node);
    blocks.push({ node, top: options.at ? top : box(target).top, bottom, cost, item, start: options.start ?? (() => target), space: node.closest(".answer-space") });
    previous = node;
  }
  function atom(node, target) {
    let cost = node.matches(".exam-section-heading") ? 0 : level(target);
    const text = node.textContent;
    if (previous?.matches(".part-heading, .question-section-instruction, .exam-section-heading, .exam-preview-cover, h3, h4, .exam-total-marks:first-child")) cost += 600;
    if (node.matches(".exam-total-marks") && previous) cost += 600;
    if (node.matches("figure, table, .question-table") && previous?.matches("p")) cost += 60;
    if (previous?.matches("figure") && captions.test(text) && text.length < 160) cost += 500;
    if (previous?.matches("p") && captions.test(previous.textContent) && previous.textContent.length < 160 && node.matches("figure, table, .question-table")) cost += 500;
    if (previous?.matches("p") && /:\s*$/.test(previous.textContent)) cost += 80;
    if (node.matches(".choice-list")) {
      const options = [...node.children];
      add(options[0], target, cost + 200, { at: { top: box(node).top, bottom: box(options[0]).bottom } });
      for (const option of options.slice(1)) add(option, option, 110, { start: () => splitBefore(node, option) });
      return;
    }
    const table = node.matches("table") ? node : node.matches(".question-table") ? node.querySelector("table") : null;
    const rows = table ? [...table.querySelectorAll(":scope > tbody > tr")] : [];
    if (rows.length > 3 && box(node).height > pageHeight * .45) {
      add(rows[0], target, cost, { at: { top: box(node).top, bottom: box(rows[0]).bottom } });
      for (const [index, row] of rows.entries()) if (index) add(row, row, index === 1 || index === rows.length - 1 ? 200 : 60, { start: () => {
        const rest = splitBefore(table, row);
        if (table === node) return rest;
        const shell = node.cloneNode(false);
        shell.append(rest);
        node.after(shell);
        return shell;
      } });
      return;
    }
    if (node.matches("p") && !node.querySelector("figure, img")) {
      const lines = linesOf(node), formulas = [...node.querySelectorAll(".math")].map(box);
      const parted = ({ top }) => formulas.some(formula => formula.top < top - 2 && formula.bottom > top + 2);
      if (lines.length >= 4) {
        add(node, target, cost, { at: { top: box(target).top, bottom: lines[0].bottom } });
        for (const [index, line] of lines.entries()) if (index) add(node, node, parted(line) ? 900 : index < 2 || index > lines.length - 2 ? 400 : 45,
          { at: { top: line.top, bottom: index === lines.length - 1 ? box(node).bottom : line.bottom }, start: () => splitParagraph(node, line.top) });
        return;
      }
    }
    add(node, target, cost);
  }
  function walk(node, opening) {
    const space = node.matches(".answer-space");
    const start = previous;
    let first = opening ?? node;
    if (space) {
      const rows = [...node.children].filter(child => box(child).height), top = box(node).top;
      const tail = box(node).bottom - (rows.length ? box(rows.at(-1)).bottom : 0);
      rows.forEach((row, index) => {
        const bottom = box(row).bottom + (index === rows.length - 1 ? tail : 0);
        // The question keeps at least two lines of its answer space with it.
        if (!index) add(row, first, start ? 300 : level(first), { at: { top, bottom } });
        else add(row, row, rows.length < 15 ? 600 : index < 2 || index === rows.length - 1 ? 250 : 60, { at: { top: box(row).top, bottom }, start: () => splitBefore(node, row) });
      });
      return;
    }
    for (const child of node.children) {
      if (child.matches(".part-label, .exam-preview-number, .exam-question-tools, .visually-hidden") || !box(child).height) continue;
      const before = previous;
      if (child.matches(flows)) walk(child, first === node || first === opening ? first : null);
      else atom(child, first ?? child);
      if (previous !== before) first = null;
    }
  }
  for (const child of paper.children) {
    if (child.matches(".exam-sheet") || !box(child).height) continue;
    item = child.matches(".exam-preview-question") ? child : null;
    const from = blocks.length;
    if (item) walk(child, child); else atom(child, child);
    // A question without parts stays on one page, above all one with options to
    // compare, as in printed papers. Only one too long for a page is divided.
    if (item && !item.querySelector(".labelled-part, .answer-space, .answer-entry") && blocks.length > from &&
      blocks.at(-1).bottom - blocks[from].top <= pageHeight * (item.querySelector(".choice-list") ? 1 : .5))
      for (const block of blocks.slice(from + 1)) block.cost += 300;
  }
  return blocks;
}

// The cheapest set of breaks: full pages, at the least harmful places.
function choose(blocks, height) {
  const count = blocks.length, best = Array(count + 1).fill(0), next = Array(count).fill(count);
  for (let first = count - 1; first >= 0; first--) {
    best[first] = Infinity;
    let room = 0;
    const seen = new Set();
    for (let last = first; last < count; last++) {
      const block = blocks[last];
      if (last > first && block.forced) break;
      const used = block.bottom - blocks[first].top;
      if (used > height && last > first) break;
      if (block.space && !seen.has(block.space)) { seen.add(block.space); room += (block.space.getBoundingClientRect().height) * .5; }
      const after = last + 1, end = after === count;
      const left = Math.max(0, height - used - room) / height;
      const cost = 100 + (used > height ? 5000 : 0) + (end ? 0 : (blocks[after].forced ? 0 : 160 * left * left + blocks[after].cost)) + best[after];
      if (cost < best[first]) { best[first] = cost; next[first] = after; }
    }
  }
  const starts = [];
  for (let at = 0; at < count; at = next[at]) starts.push(at);
  return starts;
}

// Lays `paper` out on sheets. Returns
// heights includes the space before each question, measured before page breaks.
export function paginate(paper, { size: [width, height], margin, forced = () => false }) {
  const inner = (height - 2 * margin) * mm - 6, gap = 24;
  paper.style.setProperty("--sheet-width", width + "mm");
  paper.style.setProperty("--sheet-height", height + "mm");
  paper.style.setProperty("--sheet-margin", margin + "mm");
  paper.style.setProperty("--sheet-gap", gap + "px");
  for (const picture of paper.querySelectorAll("figure > :is(img, svg)")) picture.style.maxHeight = inner * .82 + "px";
  // A box spans the page's text width however deep its part is.
  const left = paper.getBoundingClientRect().left + margin * mm;
  for (const box of paper.querySelectorAll(".answer-box")) box.style.marginInlineStart = left - box.parentElement.getBoundingClientRect().left - parseFloat(getComputedStyle(box.parentElement).paddingLeft) + "px";

  const blocks = blocksOf(paper, inner);
  const heights = new Map();
  let seen = null, headed = null, previousBottom, startAt;
  for (const block of blocks) {
    if (block.item && block.item !== seen) startAt = previousBottom ?? block.top;
    if (block.item) heights.set(block.item, block.bottom - startAt);
    previousBottom = block.bottom;
    // A question that starts a page takes the heading of its section with it.
    if (block.node.matches(".exam-section-heading")) headed = block.node.nextElementSibling;
    block.forced = block.item ? block.item !== seen && block.item !== headed && forced(block.item) : block.node.matches(".exam-section-heading") && forced(headed);
    seen = block.item ?? seen;
  }
  const starts = choose(blocks, inner), pages = [], result = { pages: starts.length, gaps: [], tall: [], heights };
  starts.forEach((start, page) => {
    const end = (starts[page + 1] ?? blocks.length) - 1;
    pages.push({ start, end, left: inner - (blocks[end].bottom - blocks[start].top) });
    if (pages[page].left < -1) result.tall.push(page + 1);
  });
  // From the last break back, so that earlier measurements stay true.
  const openers = starts.map(() => null);
  const spaces = pages.map(({ start, end }) => [...new Set(blocks.slice(start, end + 1).map(block => block.space).filter(Boolean))]);
  for (let page = pages.length - 1; page > 0; page--) openers[page] = blocks[pages[page].start].start();

  // Spare room goes to the answer spaces of the page, a line at a time to the one
  // with the least room for its marks, and none to one with plenty.
  pages.forEach((page, index) => {
    if (index === pages.length - 1) return;
    const own = spaces[index].filter(space => !(spaces[index + 1] ?? []).includes(space) && !(spaces[index - 1] ?? []).includes(space))
      .map(space => ({ space, line: space.querySelector(space.matches(".answer-set") ? ":scope > .answer-line" : ".answer-line") })).filter(({ line }) => line)
      .map(each => ({ ...each, height: each.line.getBoundingClientRect().height, more: Math.ceil(each.space.querySelectorAll(".answer-line").length * .5) }))
      .map(each => ({ ...each, lines: each.space.querySelectorAll(".answer-line").length, need: !each.space.dataset.marks ? null : "working" in each.space.dataset ? Number(each.space.dataset.marks) + 2 : 1.5 * each.space.dataset.marks + 1 }));
    for (let grown = true; grown;) {
      grown = false;
      for (const each of own.sort((a, b) => (a.need ? a.lines / a.need : 1) - (b.need ? b.lines / b.need : 1))) {
        if (!each.more || each.need && each.lines >= 1.25 * each.need || page.left < each.height + 2) continue;
        const line = each.line.cloneNode(false);
        // Under its own label in a set answer, otherwise at the top.
        if (each.space.matches(".answer-set")) each.line.before(line); else each.space.prepend(line);
        each.more--;
        each.lines++;
        page.left -= each.height;
        grown = true;
        break;
      }
    }
    const next = blocks[pages[index + 1].start];
    if (page.left > inner * .35 && !next.forced) result.gaps.push({
      page: index + 1, share: page.left / inner, left: page.left,
      // Never insert a question into a break within another question.
      item: next.item !== blocks[page.end].item ? next.item : null,
    });
  });

  openers.forEach((opener, page) => {
    if (!opener) return;
    opener.classList.add("page-start");
    const spacer = element("div", "", "page-spacer");
    opener.before(spacer);
    const wanted = paper.getBoundingClientRect().top + page * (height * mm + gap) + margin * mm;
    spacer.style.setProperty("--space", wanted - gap - opener.getBoundingClientRect().top + "px");
  });
  paper.style.height = `calc(${pages.length} * ${height}mm + ${pages.length - 1} * var(--sheet-gap))`;
  pages.forEach((page, index) => {
    const sheet = element("div", "", "exam-sheet"), item = blocks[page.end].item, style = (item ?? blocks[page.start].item)?.dataset.style;
    sheet.style.top = `calc(${index} * (${height}mm + var(--sheet-gap)))`;
    if (style) {
      sheet.dataset.style = style;
      sheet.append(element("span", style === "ib" ? `– ${index + 1} –` : String(index + 1), "sheet-number"));
      const following = pages[index + 1] && blocks[pages[index + 1].start];
      if (style === "ib") { if (following && following.item === item && item) sheet.append(element("span", "(This question continues on the following page)", "sheet-foot")); }
      else if (following && index % 2 === 0) sheet.append(element("span", "[Turn over", "sheet-foot"));
    } else sheet.append(element("span", String(index + 1), "sheet-number"));
    paper.prepend(sheet);
  });
  return result;
}
