import { fixedPitchEvidence, inlineFixedPitch } from "./typography.js";

// Annotate existing renderer runs only. These are not claimed to be MuPDF
// semantic lines; glyph ambiguity and missing layout boxes remain explicit.
export function annotateTextRuns(evidence, registry) {
  const pitches = new Map();
  for (const run of evidence.textRuns) {
    const font = evidence.fonts[run.font];
    const chars = run.glyphs
      .filter((glyph) => glyph.text !== null && glyph.bbox)
      .map((glyph) => ({
        c: glyph.text,
        origin: glyph.origin,
        bbox: glyph.bbox,
      }));
    const sameSource =
      chars.length === run.glyphs.length &&
      chars.every((char) => Array.from(char.c).length === 1);
    run.decoded_text = run.glyphs
      .map((glyph) =>
        glyph.text === null
          ? "\ufffd"
          : registry.normalise(glyph.text, font?.name),
      )
      .join("");
    if (!sameSource) continue;
    const pitch = fixedPitchEvidence(chars);
    if (!pitch) continue;
    run.fixed_pitch = pitch;
    const key = JSON.stringify([run.font, run.size]);
    if (!pitches.has(key)) pitches.set(key, new Set());
    pitches.get(key).add(pitch.advance);
  }
  for (const run of evidence.textRuns) {
    if (
      run.fixed_pitch ||
      run.glyphs.some(
        (glyph) =>
          !glyph.bbox ||
          glyph.text === null ||
          Array.from(glyph.text).length !== 1,
      )
    )
      continue;
    const chars = run.glyphs.map((glyph) => ({
      c: glyph.text,
      origin: glyph.origin,
      bbox: glyph.bbox,
    }));
    const advances =
      pitches.get(JSON.stringify([run.font, run.size])) ?? new Set();
    // Canonical inline rule uses layout glyph widths. Ink hulls are not
    // equivalent, so do not manufacture monospace ranges from these boxes.
    if (run.glyphs.every((glyph) => glyph.bboxKind === "layout")) {
      const ranges = inlineFixedPitch(chars, advances);
      if (ranges.length) run.style_ranges = ranges;
    }
    if (chars.length < 2 || advances.size !== 1) continue;
    const advance = [...advances][0];
    if (
      chars
        .slice(1)
        .every(
          (char, index) =>
            Math.abs(char.origin[0] - chars[index].origin[0] - advance) <=
              advance * 0.03 &&
            Math.abs(char.origin[1] - chars[index].origin[1]) <=
              run.size * 0.03,
        )
    ) {
      run.fixed_pitch = { advance, samples: chars.length - 1 };
    }
  }
  return evidence;
}
