// A cover's text, for identification and routing. A line whose font keeps no
// codes reads as its letters' outlines were decoded; every other line is as
// the file stores it.
export const coverLineText = (line) =>
  line.text.includes("\ufffd") ? line.spans.map((span) => span.decoded_text ?? span.text).join("") : line.text;
export const coverText = (pageText) => Object.values(pageText.lines).map(coverLineText).join("\n");
