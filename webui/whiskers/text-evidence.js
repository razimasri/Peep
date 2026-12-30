import { fixedPitchEvidence, inlineFixedPitch } from "./typography.js";
import { undecodable } from "./glyph-identity.js";

// The source is still used to associate MuPDF's two views of a glyph.
// Consumers of the drawing use reading, never a second guess at its code.
export function resolveDrawnText(evidence, registry, identities) {
  const differences = new Map();
  for (const run of evidence.textRuns) {
    const font = evidence.fonts[run.font].name;
    for (const glyph of run.glyphs) {
      const { gid, text } = glyph, slot = run.font + ":" + gid;
      const identity = identities.get(slot);
      const mapped = text == null ? null : registry.normalise(text, font);
      glyph.reading = identity?.text ?? mapped;
      if (identity?.rule === "unread-symbol") glyph.unread = identity.text;
      if (glyph.unprinted || !identity) continue;
      const disagreement = identity.alternatives || identity.profile ||
        (identity.text && identity.text !== mapped && mapped?.trim() && !undecodable(mapped) &&
          ["assignment", "glyph-outline", "glyph-reference"].includes(identity.rule));
      if (!disagreement) continue;
      const group = slot + ":" + text;
      if (!differences.has(group)) differences.set(group, {
        page: evidence.number, font, gid, source: text, mapped,
        reading: glyph.reading, basis: identity.rule ?? identity.reason,
        key: identity.key ?? null, alternatives: identity.alternatives,
        profile: identity.profile, expectedGid: identity.expected,
        origins: [],
      });
      differences.get(group).origins.push(glyph.origin);
    }
  }
  evidence.glyphs.conflicts = [...differences.values()];
}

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
    for (const glyph of run.glyphs)
      glyph.reading ??= glyph.text === null ? "\ufffd" : registry.normalise(glyph.text, font?.name);
    run.decoded_text = run.glyphs.map(glyph => glyph.unread ?? glyph.reading).join("");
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
