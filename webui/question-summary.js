// Totals printed on a part take precedence over its children. A sum is only
// a total when the marks for every child are known.
export function questionMarks(parts) {
  if (!parts.length) return null;
  let sum = 0;
  for (const part of parts) {
    const marks = part.marks ?? questionMarks(part.parts);
    if (marks == null) return null;
    sum += marks;
  }
  return sum;
}

// A multiple-choice paper prints no marks beside its questions: its total,
// less the marks that are printed, is shared equally among them. Unknown
// when a written question also lacks marks or the share is not whole.
export function sharedMarks(paperQuestions, paperMarks) {
  let remaining = paperMarks, unmarked = 0;
  for (const question of paperQuestions) {
    if (question.marks != null) remaining -= question.marks;
    else if (question.assessment !== "multiple-choice") return null;
    else unmarked++;
  }
  const share = remaining / unmarked;
  return Number.isInteger(share) && share > 0 ? share : null;
}
