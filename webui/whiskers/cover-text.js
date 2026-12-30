// A plausible source code can still print a different letter. Keep the
// assembled line (including its spacing) when no span needs correction.
export const readingText = (line) =>
  line.spans && (line.text == null || line.spans.some(span => span.decoded_text != null && span.decoded_text !== span.text))
    ? line.spans.map(span => span.decoded_text ?? span.text).join("")
    : line.text ?? "";
export const coverLineText = readingText;
export const coverText = (pageText) => Object.values(pageText.lines).map(coverLineText).join("\n");
