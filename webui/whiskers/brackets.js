// Each pair is opening then closing, in the order used by the scheme reader.
// Unicode pieces are top, extension (middle for braces), bottom. Symbol's
// private codes stay separate: only some readers accept them.
export const braceExtension = "⎪";
export const bracketSides = [
  { char: "(", pieces: "⎛⎜⎝", symbol: "\uf8eb\uf8ec\uf8ed", matrix: "pmatrix" },
  { char: ")", pieces: "⎞⎟⎠", symbol: "\uf8f6\uf8f7\uf8f8" },
  { char: "[", pieces: "⎡⎢⎣", symbol: "\uf8ee\uf8ef\uf8f0", matrix: "bmatrix" },
  { char: "]", pieces: "⎤⎥⎦", symbol: "\uf8f9\uf8fa\uf8fb" },
  { char: "{", pieces: "⎧⎨⎩", symbol: "\uf8f1\uf8f2\uf8f3", matrix: "Bmatrix", brace: true },
  { char: "}", pieces: "⎫⎬⎭", symbol: "\uf8fc\uf8fd\uf8fe", brace: true },
];

export const bracketLatex = (char) => char === "{" || char === "}" ? "\\" + char : char;
export const fencedLatex = (left, body, right) =>
  "\\left" + bracketLatex(left) + body + "\\right" + bracketLatex(right);

export const matrixLatex = (environment, rows) =>
  "\\begin{" + environment + "}" + rows.map((row) => row.join(" & ")).join(" \\\\ ") + "\\end{" + environment + "}";
