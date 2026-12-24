// Underlines drawn as rules under printed text ("the underlined substance").
// The underline is part of the text's meaning, not artwork: the covered
// characters are marked `underline` and the rule leaves evidence.paths, so no
// figure captures it.
import { isItalic } from "./text-styles.js";

// The horizontal segments of a path, in page space, or null when any part of
// it is not a horizontal rule. A thin filled bar counts as one segment.
function rules(path) {
  const [a, b, c, d, e, f] = path.matrix ?? [1, 0, 0, 1, 0, 0],
    point = (x, y) => [a * x + c * y + e, b * x + d * y + f];
  if (/fill/.test(path.paint ?? "") && path.bbox) {
    const [x0, y0, x1, y1] = path.bbox;
    return path.paint === "fill" && y1 - y0 <= 1.2 && x1 - x0 >= (y1 - y0) * 3
      ? [{ x0, x1, y: (y0 + y1) / 2 }]
      : null;
  }
  if (path.paint !== "stroke" || !path.segments?.length) return null;
  const found = [];
  for (let index = 0; index < path.segments.length; index += 2) {
    const [move, line] = [path.segments[index], path.segments[index + 1]];
    if (move?.[0] !== "M" || line?.[0] !== "L") return null;
    const [p, q] = [point(move[1], move[2]), point(line[1], line[2])];
    if (Math.abs(p[1] - q[1]) > 0.2 || Math.abs(p[0] - q[0]) < 2) return null;
    found.push({ x0: Math.min(p[0], q[0]), x1: Math.max(p[0], q[0]), y: (p[1] + q[1]) / 2 });
  }
  return found;
}

// A line of text set under a rule as a denominator (or the lower line of a
// stacked "quantity / unit" title): its letters' bodies lie below the rule,
// its font box (which stands about a third of an em above capitals, so it
// may reach above the rule) within an em of it, and nothing on its baseline
// runs on past either end of the rule. The next line of prose under an
// underlined word runs on past the rule on the same baseline; text beside a
// fraction (an "=", a whole number) sits on the main line, higher.
function denominator(rule, chars, over) {
  const under = chars.filter((char) => over(char) && char.origin[1] - rule.y >= 0.5 * char.size &&
    char.bbox[1] - rule.y <= char.size);
  if (!under.length) return false;
  const em = Math.max(...under.map((char) => char.size)),
    baseline = (char) => under.some((other) => Math.abs(char.origin[1] - other.origin[1]) <= 0.05 * em);
  return !chars.some((char) => char.c.trim() && !over(char) && baseline(char) &&
    char.bbox[2] > rule.x0 - 0.5 * em && char.bbox[0] < rule.x1 + 0.5 * em);
}

// A mean's bar over a letter of the next line (X̄ set under the middle of a
// word): the rule covers only part of a word, and one italic letter stands
// under it, the rule 0.45–1.05 em above its baseline, 0.3–1.1 em wide and
// within a quarter em of its sides (written-math.js meanBars reads it).
function meanBar(rule, chars, covered, raw) {
  const at = chars.indexOf(covered[0]), end = chars.indexOf(covered.at(-1));
  const letter = (char) => char && /\p{L}/u.test(char.c);
  if (!letter(chars[at - 1]) && !letter(chars[end + 1])) return false;
  return Object.values(raw).some((line) => line.some((char) => {
    const middle = (char.bbox[0] + char.bbox[2]) / 2, em = char.size, rise = (char.origin[1] - rule.y) / em,
      width = rule.x1 - rule.x0;
    return /^\p{L}$/u.test(char.c) && isItalic(char) && middle > rule.x0 && middle < rule.x1 && rise >= 0.45 && rise <= 1.05 &&
      width >= 0.3 * em && width <= 1.1 * em && rule.x0 >= char.bbox[0] - 0.25 * em && rule.x1 <= char.bbox[2] + 0.25 * em;
  }));
}

// The characters a rule underlines: ink whose centre lies over the rule, the
// rule starting and ending with that run, just below its baseline. A line set
// under the rule within its ends makes it a fraction bar, not an underline.
function underlined(rule, raw) {
  const over = (char) => {
    const middle = (char.bbox[0] + char.bbox[2]) / 2;
    return char.c.trim() && rule.x0 - 0.5 <= middle && middle <= rule.x1 + 0.5;
  };
  if (Object.values(raw).some((chars) => denominator(rule, chars, over))) return null;
  for (const chars of Object.values(raw)) {
    const covered = chars.filter(over);
    if (!covered.length) continue;
    const main = covered.reduce((p, q) => (q.size > p.size ? q : p)),
      size = main.size,
      first = Math.min(...covered.map((char) => char.bbox[0])),
      last = Math.max(...covered.map((char) => char.bbox[2])),
      drop = rule.y - main.origin[1];
    if (
      drop >= -0.05 * size && drop <= 0.45 * size &&
      Math.abs(rule.x0 - first) <= size * 0.5 && Math.abs(rule.x1 - last) <= size * 0.5 &&
      covered.every((char) => char.bbox[1] < rule.y)
    )
      return meanBar(rule, chars, covered, raw) ? null : covered;
  }
  return null;
}

// A rule whose end meets another drawn rule (a cell border, a continuing
// rule) is ruling, such as a table's bottom edge under its last cell's text,
// not an underline: an underline ends in open space.
function joined(rule, path, paths) {
  const ends = [rule.x0, rule.x1];
  return paths.some((other) => {
    if (other === path || other.paint === "endPath" || !other.bbox) return false;
    const [x0, y0, x1, y1] = other.bbox;
    if (Math.min(x1 - x0, y1 - y0) > 1.5) return false;
    return y0 - 1 <= rule.y && rule.y <= y1 + 1 &&
      ends.some((x) => x0 - 1 <= x && x <= x1 + 1);
  });
}

export function readUnderlines(evidence) {
  const raw = evidence.pageText?.raw;
  if (!raw) return;
  const read = new Set();
  for (const path of evidence.paths) {
    const found = rules(path);
    if (!found?.length || found.some((rule) => joined(rule, path, evidence.paths))) continue;
    const marks = found.map((rule) => underlined(rule, raw));
    // A path is an underline only when every rule in it underlines text.
    if (marks.some((covered) => !covered)) continue;
    for (const covered of marks) for (const char of covered) char.underline = true;
    read.add(path.seqno);
  }
  if (read.size) evidence.paths = evidence.paths.filter((path) => !read.has(path.seqno));
}
