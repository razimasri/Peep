// A plausible source code can still print a different letter. Keep the
// assembled line (including its spacing) when no span needs correction.
export const readingText = (line) =>
  line.spans && (line.text == null || line.spans.some(span => span.decoded_text != null && span.decoded_text !== span.text))
    ? line.spans.map(span => span.decoded_text ?? span.text).join("")
    : line.text ?? "";
export const coverLineText = readingText;
export const coverText = (pageText) => Object.values(pageText.lines).map(coverLineText).join("\n");
// The same lines as printed, top to bottom: a file may store its cover's lines
// in another order ("Markscheme / Higher level / Chemistry / May 2019 / Paper 3").
export const printedCoverText = (pageText) => {
  const rows = [];
  for (const line of Object.values(pageText.lines).filter((line) => coverLineText(line).trim()).sort((a, b) => a.bbox[1] - b.bbox[1])) {
    const middle = (line.bbox[1] + line.bbox[3]) / 2, row = rows.at(-1);
    if (row && middle < row.bottom) row.lines.push(line);
    else rows.push({ bottom: line.bbox[3], lines: [line] });
  }
  return rows.flatMap((row) => row.lines.sort((a, b) => a.bbox[0] - b.bbox[0])).map(coverLineText).join("\n");
};
