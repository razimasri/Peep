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
