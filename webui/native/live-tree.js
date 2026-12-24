// Live probability trees (schema/native-formats.md D11 level 3): the Native
// drawing of a `complete` tree (tree.js) with outcomes to select. An outcome
// marks its path from the start and reads it out with the probabilities on it,
// multiplied only when all of them are printed. A blank is never filled in.
// Host code.
import { enlivenDrawing, pointList, shape } from "./live-flow-graph.js";
import { treeObject } from "./tree.js";

export const liveTreeObject = treeObject;

// "3/4", "\frac{3}{4}", "0.3" or "1" as [numerator, denominator]; else null.
function fraction(words) {
  const [, a, b] = words.match(/^\\[dt]?frac\s*\{\s*(\d+)\s*\}\s*\{\s*(\d+)\s*\}$/) ?? words.match(/^(\d+)\s*[/⁄]\s*(\d+)$/) ?? [];
  if (b) return Number(b) ? [Number(a), Number(b)] : null;
  const decimal = words.match(/^(\d*)\.(\d+)$|^(\d+)$/);
  return decimal ? decimal[3] ? [Number(decimal[3]), 1] : [Number(decimal[1] + decimal[2]), 10 ** decimal[2].length] : null;
}
const divisor = (a, b) => b ? divisor(b, a % b) : a;

// The tree in words. textOf(block_id) gives a linked block's text.
export function treeWords(object, textOf) {
  const { nodes, branches } = object.value, links = object.links ?? [];
  const text = (key, role) => links.filter(link => link.role === role && link.element_key === key)
    // A letter the PDF does not name (U+FFFD) is no name.
    .map(link => String(textOf(link.block_id) ?? "").replace(/\s+/g, " ").trim()).filter(words => words && !words.includes("\uFFFD")).join(" ");
  const into = new Map(branches.map(branch => [branch.to, branch]));
  const names = new Map(nodes.map(({ key, stage }) => [key, stage ? text(key, "outcome") || "an outcome left to fill in" : "the start"]));
  const path = key => into.has(key) ? [...path(into.get(key).from), into.get(key)] : [];
  const chance = ({ key }) => text(key, "probability").replace(/^\\[dt]?frac\s*\{\s*(\d+)\s*\}\s*\{\s*(\d+)\s*\}$/, "$1/$2");
  const blank = ({ key }) => links.some(link => link.role === "response" && link.element_key === key);
  const say = key => {
    const steps = path(key), chances = steps.map(chance), values = chances.map(fraction);
    const route = steps.map(({ to }) => names.get(to)).join(", then ");
    const empty = steps.some(blank) ? "left to fill in" : "not printed";
    if (!chances.some(Boolean)) return `${route}: ${steps.length > 1 ? "probabilities" : "probability"} ${empty}.`;
    if (chances.some(words => !words)) return `${route}: ${chances.map(words => words || "?").join(" × ")} (? is ${empty}).`;
    if (steps.length < 2 || values.some(value => !value)) return `${route}: ${chances.join(" × ")}.`;
    const [a, b] = values.reduce(([p, q], [r, s]) => [p * r, q * s]), by = divisor(a, b) || 1;
    // Decimals stay decimal, exact in at most their places added together.
    const product = chances.some(words => words.includes("/")) ? b === by ? String(a / by) : `${a / by}/${b / by}` : String(Number((a / b).toFixed(12)));
    return `${route}: ${chances.join(" × ")} = ${product}.`;
  };
  return { names, path, say };
}

// Makes a composited Native tree selectable, in place. box is the figure's
// source region in page points.
export function enlivenTree(figure, object, box, textOf) {
  const { nodes, branches, layout } = object.value, words = treeWords(object, textOf);
  const ends = nodes.filter(({ key }) => layout.outcomes?.[key]);
  const last = nodes.filter(({ key, stage }) => stage && !branches.some(({ from }) => from === key));
  return enlivenDrawing(figure, box, {
    targets: ends.map(({ key }) => ({ key, box: layout.outcomes[key], label: words.path(key).map(({ to }) => words.names.get(to)).join(", then ") })),
    about: key => ({ text: words.say(key), marks: words.path(key).map(branch => shape("polyline", { class: "live-flow-out", points: pointList(layout.branches[branch.key]) })) }),
    hint: "Select an outcome to follow its path from the start.",
    legend: "Probabilities along a path multiply.",
    summary: "Show paths", items: last.map(({ key }) => words.say(key)),
  });
}
