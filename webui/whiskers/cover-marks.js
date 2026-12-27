// Marks a Cambridge cover states for the paper and for each question, read by
// the layout (unmarked questions) and by publication (the paper's maximum).
const counts = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };

export function coverMarks(cover) {
  const text = (cover ?? "").replace(/\s+/g, " ");
  const answered = /\bChoose one of the topics\b/i.test(text)
    ? 1
    : counts[text.match(/\bAnswer (one|two|three|four|five|six) (?:questions?|essays?)\b/i)?.[1].toLowerCase()] ?? null;
  const printed = text.match(/(?:Maximum Mark:\s*|total mark for this paper is\s+)(\d+)/i);
  // "Your essay will be marked out of 40 with 16 marks for Content and …": one essay, the paper's total.
  const essay = text.match(/\bessay will be marked out of\s+(\d+)/i);
  // "Each question is marked out of 25", "Every essay is marked out of 25",
  // "All questions in this paper carry 20 marks", "Each question is worth 25 marks".
  const per = text.match(/\b(?:Each|Every|All) (?:questions?|essays?) (?:in this paper )?(?:(?:is|are) (?:marked out of|worth)|carr(?:y|ies)) (\d+)\b/i);
  const total = printed ? Number(printed[1]) : essay ? Number(essay[1]) : per && answered ? Number(per[1]) * answered : null;
  // "Answer three questions in total" (75): each question an equal share.
  const share = printed && answered && Number(printed[1]) % answered === 0 ? Number(printed[1]) / answered : null;
  const each = per ? Number(per[1]) : essay ? Number(essay[1]) : share;
  return { total, each };
}
