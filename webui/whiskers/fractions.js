// Shared tests for a printed fraction bar. Readers decide which ink to test,
// how far it may overhang and whether the surrounding row can give it up.
import { gridRuleTest } from "./geometry.js";

// Written paths include endPath and use grid junctions. MCQ paths are
// already filtered and use a different grid test.
export function writtenGridRuleTest(paths) {
  return gridRuleTest(paths.filter((path) => path.paint !== "endPath" && path.bbox).map((path) => path.bbox), 1, true);
}

const middle = (box) => (box[0] + box[2]) / 2;

// Overlap (even a small part of a glyph) is not the same as having its
// centre within the bar's span, or being centred on the bar itself.
export const overlapsBar = (bar, box) => box[0] < bar[2] && box[2] > bar[0];
export const withinBarSpan = (bar, box, slack = 0) =>
  bar[0] - slack <= middle(box) && middle(box) <= bar[2] + slack;
export const barOffset = (bar, box) => Math.abs(middle(box) - middle(bar));

// A larger piece at least 1.2 times the nearest numerator's size and more
// than half its own size above it belongs to the preceding row.
export const aboveNumerator = (piece, nearest) =>
  piece.size >= 1.2 * nearest.size && nearest.origin[1] - piece.origin[1] > 0.5 * piece.size;

// Both terms are already typeset. Signs, roots, scripts and any conversion
// of printed words or Greek letters belong to the enclosing reader.
export const fractionLatex = (top, bottom, command = "\\frac") =>
  command + "{" + top + "}{" + bottom + "}";

export const digitFractionLatex = ({ over, under }) =>
  fractionLatex(over.map((g) => g.c).join(""), under.map((g) => g.c).join(""));

// Single-glyph fractions use text style in scheme bands only.
export function vulgarFractions(command) {
  return {
    "½": fractionLatex(1, 2, command), "⅓": fractionLatex(1, 3, command),
    "⅔": fractionLatex(2, 3, command), "¼": fractionLatex(1, 4, command),
    "¾": fractionLatex(3, 4, command),
  };
}
