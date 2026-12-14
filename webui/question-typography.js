// Render only typography saved by canonical extraction; no source PDF is read.
export function applyTypography(parent, styles = []) {
  const byText = new Map();
  for (const style of styles) {
    const prior = byText.get(style.text);
    if (prior === null) continue;
    if (prior && JSON.stringify(prior.runs) !== JSON.stringify(style.runs)) byText.set(style.text, null);
    else byText.set(style.text, style);
  }
  const walker = document.createTreeWalker(parent, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    if (node.parentElement.closest('math, .question-typography, script, style')) continue;
    const style = byText.get(node.data);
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
  for (const paragraph of [...parent.querySelectorAll('p:has(.question-code-line)')]) {
    if (paragraph.closest('.question-code-block')) continue;
    const host = document.createElement('div');
    host.className = 'question-code-block';
    host.tabIndex = 0;
    host.setAttribute('role', 'region');
    host.setAttribute('aria-label', 'Preformatted text');
    paragraph.before(host);
    let next = paragraph;
    while (next?.tagName === 'P' && next.querySelector('.question-code-line')) {
      const following = next.nextElementSibling;
      host.append(next); next = following;
    }
  }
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
