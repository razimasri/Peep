// The opening of a root by its sign and the glyph before it, its index when
// the sign has none of its own (radicals.js: ⁶√x, ⁿ√x).
export const rootOpening = (sign, before) => {
  const index = sign === "∛" ? "3" : sign === "∜" ? "4" : before?.rootIndex ? "56789n"["⁵⁶⁷⁸⁹ⁿ".indexOf(before.c)] : "";
  return index ? "\\sqrt[" + index + "]{" : "\\sqrt{";
};
