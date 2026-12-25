// Figure and table numbers in an exam. A paper names its figures after its own
// question numbers ("Fig. 5.1"), so in an exam each caption, and every mention
// of it in the question and its mark scheme, takes the exam's question number
// ("Fig. 3.1"). A mention of a figure the exam question does not hold keeps its
// printed number and is reported. The bank keeps every number as printed.
const NUMBER = String.raw`\d+(?:\.\d+)*`;
const CAPTION = new RegExp(String.raw`^(Fig(?:ure)?|Table)\.?\s*(${NUMBER})(?:(?:\s*[:–—]|\s+-)\s+\S.*|\s*\([^)]*\))?$`, "i");
// "Fig. 5.1", "Figs. 5.1 and 5.2", "Table 2". Only a number with a point
// carries a list on: "Fig. 1 and 3 others" names one figure.
const MENTION = new RegExp(String.raw`\b([Ff]igs?|FIG|Figures?|Tables?)(\.?\s*)(${NUMBER}(?:(?:\s*(?:,|&|–|-|to|and|or)\s*)+\d+(?:\.\d+)+)*)(?![\d.]*\d)`, "g");
const kindOf = word => (/^t/i.test(word) ? "Table" : "Fig.");

const blockText = block => (block.runs ?? []).map(run => run.text ?? run.latex ?? "").join("").trim();
function* blocksOf(parts) {
  for (const part of parts ?? []) {
    yield* part.blocks ?? [];
    for (const choice of part.choices ?? []) yield* choice.blocks ?? [];
    yield* blocksOf(part.parts);
  }
}

// The exam's number for each captioned figure and table of these parts, in
// printed order: "Fig. 5.2" → "3.1" when it is the first one kept in Question 3.
export function figureNumbers(parts, question) {
  const found = new Map();
  for (const block of blocksOf(parts)) {
    const match = block.kind === "text" && CAPTION.exec(blockText(block));
    if (match) found.set(`${kindOf(match[1])} ${match[2]}`, { kind: kindOf(match[1]), printed: match[2].split(".").map(Number) });
  }
  const order = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) return (a[i] ?? -1) - (b[i] ?? -1); return 0; };
  const next = {}, numbers = new Map();
  for (const [name, { kind }] of [...found].sort((a, b) => order(a[1].printed, b[1].printed))) {
    next[kind] = (next[kind] ?? 0) + 1;
    numbers.set(name, `${question}.${next[kind]}`);
  }
  return numbers;
}

// Rewrites the numbers in rendered content. Returns the names it could not match.
export function renumberFigures(root, numbers) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), nodes = [], unmatched = new Set();
  let text = "", block;
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.parentElement.closest(".math, .math-source, .native-type-tag")) continue;
    // A mention may run across bold or italic pieces, never across paragraphs.
    const own = node.parentElement.closest("p, li, td, th, div, figcaption, section");
    if (own !== block) { text += "\0"; block = own; }
    nodes.push({ node, start: text.length });
    text += node.data;
  }
  const changes = [];
  for (const mention of text.matchAll(MENTION)) {
    const from = mention.index + mention[1].length + mention[2].length;
    for (const number of mention[3].matchAll(new RegExp(NUMBER, "g"))) {
      const name = `${kindOf(mention[1])} ${number[0]}`, next = numbers.get(name);
      if (next == null) unmatched.add(name);
      else if (next !== number[0]) changes.push({ start: from + number.index, end: from + number.index + number[0].length, next });
    }
  }
  for (const { start, end, next } of changes.reverse()) {
    let put = next;
    for (const { node, start: at } of nodes) {
      const a = Math.max(0, start - at), b = Math.min(node.data.length, end - at);
      if (a >= b) continue;
      node.data = node.data.slice(0, a) + put + node.data.slice(b);
      put = "";
    }
  }
  return [...unmatched];
}
