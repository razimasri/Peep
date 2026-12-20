// Native chart axes of multiple-choice graphs (schema/native-formats.md §5).
// The geometry rules are shared with written papers (chart-axes.js); this only
// adapts an MCQ figure: its owned labels and the drawn paths inside its box.
import { chartOfBlock } from "./chart-axes.js";

// A label block holding several printed lines (a scale joined by
// joinAxisScales) is read as one label per line, each with its own box.
function splitLabels(owned, text, lines) {
  const out = [], pieces = new Map();
  for (const label of owned) {
    const ids = label.lines ?? [];
    if (ids.length < 2) {
      out.push(label);
      continue;
    }
    for (const id of ids) {
      const line = lines[id];
      const piece = { ...label, lines: [id], box: line?.bbox ?? label.box, split_of: label };
      pieces.set(piece, (line?.spans ?? []).map((span) => span.decoded_text ?? span.text).join("").trim());
      out.push(piece);
    }
  }
  return { out, pieces };
}

// Returns the chart of one MCQ graph/figure block, or null.
export function mcqChart(block, number, blocks, text, lines, paths) {
  const owned = blocks.filter((other) => other.owner === block);
  if (!owned.length) return null;
  const { out, pieces } = splitLabels(owned, text, lines);
  const labels = new Map([...out.map((label) => [label, pieces.get(label) ?? text.get(label) ?? ""])]);
  const chart = chartOfBlock(block, number, out, labels, lines, paths, new Set(), { curves: true });
  if (!chart) return null;
  // Pieces of a split block link to the block they came from.
  chart.links = chart.links.map((link) => ({ ...link, block: link.block.split_of ?? link.block }));
  return chart;
}
