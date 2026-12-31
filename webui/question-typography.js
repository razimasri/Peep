import { mathElement } from './math.js';
import { textWithSymbols } from './unread-symbol.js';

// A second reading laid over the pieces Peep had (second-reading.js), quietly
// marked until the question is checked right (maths-checked on its content).
const UNCHECKED = "Second reading of a formula Peep left in pieces. Nobody has checked it.";
function secondReading(formula) {
  const mark = document.createElement('span'), note = document.createElement('span');
  mark.className = 'second-reading';
  mark.title = UNCHECKED;
  note.className = 'visually-hidden second-reading-note';
  note.textContent = ' (second reading, not checked) ';
  mark.append(formula, note);
  return mark;
}
export function markSecondReadings(content, checked) {
  content.classList.toggle('maths-checked', checked);
  for (const mark of content.querySelectorAll('.second-reading')) mark.title = checked ? '' : UNCHECKED;
}

// Apply styles while the original block identity is still available.
export function appendBlockRuns(parent, block, {runs = block.runs ?? [], inline = true, codeLines = true} = {}) {
  if (block.kind === "equation" && block.id != null && !block.asset && runs.length && !runs.some(run => run.latex != null)) {
    const equation = document.createElement("span");
    equation.dataset.reviewEquation = "";
    equation.dataset.sourceBlock = block.id;
    parent.append(equation);
    parent = equation;
  }
  for (const run of runs) {
    if (run.latex != null) {
      const formula = mathElement(run.latex, {display: !inline && block.kind === 'equation', sourceSpans: block.source_spans, symbols: run.symbols});
      if (block.id != null) formula.dataset.sourceBlock = block.id;
      parent.append(run.second ? secondReading(formula) : formula);
      continue;
    }
    const value = run.text ?? '';
    const matches = (block.typography ?? []).filter(style => style.text === value);
    const style = matches.length && matches.every(item => JSON.stringify(item.runs) === JSON.stringify(matches[0].runs)) ? matches[0] : null;
    if (!style && !/ {2,}|\t|\n/.test(value)) { parent.append(textWithSymbols(value, run.symbols)); continue; }
    const wrapper = document.createElement('span');
    wrapper.className = style ? 'question-typography' : 'question-spaced';
    if (/ {2,}|\t|\n/.test(value)) wrapper.classList.add('question-spaced');
    if (codeLines && style?.code_line) {
      wrapper.classList.add('question-code-line');
      wrapper.dataset.codeGroup = String(block.id ?? '');
      const previous = [...parent.querySelectorAll('.question-code-line')].at(-1);
      if (previous && previous.dataset.codeGroup !== wrapper.dataset.codeGroup) parent.append(document.createElement('br'));
    }
    let symbols = run.symbols;
    for (const piece of style?.runs ?? [{text:value}]) {
      let node = textWithSymbols(piece.text, symbols);
      symbols = symbols?.slice(piece.text.split('\ufffd').length - 1);
      if (['serif', 'sans-serif', 'monospace'].includes(piece.font_family)) {
        const family = document.createElement('span'); family.className = `question-font-${piece.font_family}`;
        family.append(node); node = family;
      }
      for (const [flag, tag] of [['monospace','code'], ['italic','em'], ['bold','strong']]) {
        if (piece[flag]) { const host = document.createElement(tag); host.append(node); node = host; }
      }
      wrapper.append(node);
    }
    parent.append(wrapper);
  }
}

export function groupCodeParagraphs(parent) {
  for (const paragraph of [...parent.querySelectorAll('p:has(.question-code-line)')]) {
    if (paragraph.closest('.question-code-block')) continue;
    const host = document.createElement('div');
    host.className = 'question-code-block'; host.tabIndex = 0;
    host.setAttribute('role', 'region'); host.setAttribute('aria-label', 'Preformatted text');
    paragraph.before(host);
    let next = paragraph;
    while (next?.tagName === 'P' && next.querySelector('.question-code-line')) {
      const following = next.nextElementSibling; host.append(next); next = following;
    }
  }
}

// Compatibility helper for callers without block identities.
export function applyTypography(parent, styles = []) {
  const byText = new Map();
  for (const style of styles) {
    const prior = byText.get(style.text);
    if (prior === null) continue;
    if (prior && JSON.stringify(prior[0].runs) !== JSON.stringify(style.runs)) byText.set(style.text, null);
    else if (prior) prior.push(style);
    else byText.set(style.text, [style]);
  }
  const occurrences = new Map();
  const walker = document.createTreeWalker(parent, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    if (node.parentElement.closest('math, .question-typography, script, style')) continue;
    const choices = byText.get(node.data);
    const occurrence = occurrences.get(node.data) ?? 0;
    const style = choices?.[Math.min(occurrence, choices.length - 1)];
    if (choices) occurrences.set(node.data, occurrence + 1);
    const runs = style?.runs;
    if (!runs && !/ {2,}|\t/.test(node.data)) continue;
    const wrapper = document.createElement('span');
    wrapper.className = runs ? 'question-typography' : 'question-spaced';
    if (/ {2,}|\t/.test(node.data)) wrapper.classList.add('question-spaced');
    const pieces = runs ?? [{text: node.data}];
    if (style?.code_line) {
      wrapper.classList.add('question-code-line');
      wrapper.dataset.codeGroup = style.group;
      const previous = [...node.parentElement.querySelectorAll('.question-code-line')].at(-1);
      if (previous && previous.dataset.codeGroup !== wrapper.dataset.codeGroup) node.before(document.createElement('br'));
    }
    for (const run of pieces) {
      let text = document.createTextNode(run.text);
      if (['serif', 'sans-serif', 'monospace'].includes(run.font_family)) {
        const family = document.createElement('span');
        family.className = `question-font-${run.font_family}`;
        family.append(text); text = family;
      }
      for (const [flag, tag] of [['monospace', 'code'], ['italic', 'em'], ['bold', 'strong']]) {
        if (run[flag]) { const host = document.createElement(tag); host.append(text); text = host; }
      }
      wrapper.append(text);
    }
    node.replaceWith(wrapper);
  }
  groupCodeParagraphs(parent);
}

export function typographyBlocks(question) {
  const blocks = [];
  const walk = parts => parts.forEach(p => {
    blocks.push(...p.blocks, ...p.choices.flatMap(c => c.blocks));
    walk(p.parts);
  });
  walk(question.parts);
  return blocks;
}
