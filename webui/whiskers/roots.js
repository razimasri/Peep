// The bar of a drawn radical lies in a narrow band at the top. The page
// and scheme readers supply their own points and check the hook and slope
// separately: a filled outline is not the same as a single stroked path.
export function radicalOutline(points) {
  const xs = points.map(([x]) => x), ys = points.map(([, y]) => y),
    [x0, y0, x1, y1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
    height = y1 - y0, band = Math.max(1.2, height * 0.12);
  if (height < 4 || x1 - x0 < height * 0.5) return null;
  const right = points.filter(([x]) => x >= x1 - 0.05);
  if (right.length > 2 || right.some(([, y]) => y > y0 + band)) return null;
  const start = Math.min(...points.filter(([, y]) => y <= y0 + band).map(([x]) => x)),
    foot = points.reduce((p, q) => (q[1] > p[1] ? q : p));
  if (!(foot[0] < start && x1 - start >= 2)) return null;
  return { x0, y0, x1, y1, height, band, start, foot, rightCount: right.length };
}

export const isRootSign = (value) => /^[√∛∜]$/.test(value);

// Only 3 and 4 have their own signs. Other recognised indices travel as
// marked superscripts, distinct from an exponent on the preceding term.
export const indexedRootSign = (digit) => digit === "3" ? "∛" : "∜";
const indices = "56789n", raised = "⁵⁶⁷⁸⁹ⁿ";
export const raisedRootIndex = (index) => raised[indices.indexOf(index)];

const opening = (index) => index ? "\\sqrt[" + index + "]{" : "\\sqrt{";
export const rootLatex = (body, index) => opening(index) + body + "}";

// The opening of a root by its sign and the glyph before it, its index when
// the sign has none of its own (radicals.js: ⁶√x, ⁿ√x).
export const rootOpening = (sign, before) => {
  const index = sign === "∛" ? "3" : sign === "∜" ? "4" : before?.rootIndex ? indices[raised.indexOf(before.c)] : "";
  return opening(index);
};
