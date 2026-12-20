// Wording cues that say printed content is deliberately wrong (schema/native-formats.md
// §10). Hints only, from the question's own words: a missed cue is acceptable, a
// wrong hint is not. A cue is a sentence-initial lead word followed, within a few
// words, by a cue phrase. Any excluded phrase in the sentence vetoes it.
export const INTENT_CUES = Object.freeze({
  "cambridge/en": Object.freeze({
    deliberate_error: Object.freeze([
      { id: "what_is_wrong", lead: ["state", "identify", "explain", "describe"], within: 8, cue: ["what is wrong", "what is incorrect"] },
      { id: "find_the_error", lead: ["find", "identify", "spot", "state"], within: 6, cue: ["the error in", "the mistake in", "the error", "the mistake"] },
      { id: "balance", lead: ["balance"], within: 2, cue: ["the equation"] },
      { id: "correct_the", lead: ["correct"], within: 2, cue: ["the following", "the equation", "the statement", "the sentence"] },
    ]),
    exclude: Object.freeze([
      "source of error", "sources of error", "percentage error", "systematic",
      "random error", "experimental error", "zero error", "uncertainty", "error bar",
    ]),
  }),
});

const words = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}\s']/gu, " ").split(/\s+/).filter(Boolean);

// texts: [{ block, text }] in reading order. Returns [{ block, intent, rule, sentence }].
export function intentCues(texts, set) {
  const found = [];
  if (!set) return found;
  for (const { block, text } of texts)
    for (const sentence of String(text ?? "").trim().split(/(?<=[.?!:])\s+/)) {
      const flat = " " + words(sentence).join(" ") + " ";
      if (set.exclude.some((phrase) => flat.includes(" " + phrase + " "))) continue;
      const tokens = words(sentence);
      for (const [intent, rules] of Object.entries(set).filter(([key]) => key !== "exclude"))
        for (const rule of rules) {
          if (!rule.lead.includes(tokens[0])) continue;
          const after = " " + tokens.slice(1, 1 + rule.within + 3).join(" ") + " ";
          const hit = rule.cue.some((phrase) => {
            const at = after.indexOf(" " + phrase + " ");
            return at >= 0 && words(after.slice(0, at)).length <= rule.within;
          });
          if (hit) {
            found.push({ block, intent, rule: rule.id, sentence: sentence.trim() });
            break;
          }
        }
    }
  return found;
}
