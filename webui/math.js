import katex from "./vendor/katex/katex.mjs";

// LaTeX remains canonical. Typeset only explicit math runs; never scan prose.
export function mathElement(latex, { display = false } = {}) {
  const span = document.createElement("span");
  span.className = "math";
  try {
    katex.render(latex, span, {
      output: "mathml", displayMode: display, throwOnError: true,
      trust: false, strict: "ignore", maxSize: 20, maxExpand: 1000,
    });
  } catch {
    // Preserve unsupported notation without breaking the rest of the question.
    span.textContent = latex;
    span.classList.add("math-unavailable");
    span.title = "This formula could not be typeset. Showing its stored LaTeX.";
  }
  return span;
}
