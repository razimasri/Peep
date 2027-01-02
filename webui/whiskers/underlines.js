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
// may reach above the rule) within an em of it, its baseline within 1.5 em
// (the next line of a list, under an underlined letter, is farther), and nothing on its baseline
// runs on past either end of the rule. The next line of prose under an
// underlined word runs on past the rule on the same baseline; text beside a
// fraction (an "=", a whole number) sits on the main line, higher.
function denominator(rule, chars, over) {
  const under = chars.filter((char) => over(char) && char.origin[1] - rule.y >= 0.5 * char.size &&
    char.origin[1] - rule.y <= 1.5 * char.size && char.bbox[1] - rule.y <= char.size);
  if (!under.length) return false;
  const em = Math.max(...under.map((char) => char.size)),
    baseline = (char) => under.some((other) => Math.abs(char.origin[1] - other.origin[1]) <= 0.05 * em);
  // (A piece of a tall bracket set beside the fraction, whose foot stands on the denominator's baseline, is no print running on.)
  return !chars.some((char) => char.c.trim() && !/^[\u239b-\u23ae]$/u.test(char.c) && !over(char) && baseline(char) &&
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

// Each line's characters with the extent of what a rule could match in it, so
// a rule is tested only against the lines near it, not the whole page. The
// bounds are those of underlined() and denominator(), a hundredth of a point
// loose; a line without usable numbers is always tested.
function measure(raw) {
  return Object.values(raw).map((chars) => {
    const line = { chars, left: Infinity, right: -Infinity, top: Infinity, low: -Infinity, high: Infinity,
      under: -Infinity, body: Infinity };
    for (const char of chars) {
      const middle = (char.bbox[0] + char.bbox[2]) / 2, y = char.origin[1], size = char.size;
      line.left = Math.min(line.left, middle);
      line.right = Math.max(line.right, middle);
      line.top = Math.min(line.top, char.bbox[1]);
      line.low = Math.max(line.low, y + 0.45 * size);
      line.high = Math.min(line.high, y - 0.05 * size);
      line.under = Math.max(line.under, y - 0.5 * size);
      line.body = Math.min(line.body, char.bbox[1] - size);
    }
    return line;
  });
}
const beside = (rule, line) => line.right < rule.x0 - 0.51 || line.left > rule.x1 + 0.51;

// The characters a rule underlines: ink whose centre lies over the rule, the
// rule starting and ending with that run, just below its baseline. A line set
// under the rule within its ends makes it a fraction bar, not an underline.
function underlined(rule, raw, lines) {
  const over = (char) => {
    const middle = (char.bbox[0] + char.bbox[2]) / 2;
    return char.c.trim() && rule.x0 - 0.5 <= middle && middle <= rule.x1 + 0.5;
  };
  if (lines.some((line) => !(beside(rule, line) || line.under < rule.y - 0.01 || line.body > rule.y + 0.01) &&
    denominator(rule, line.chars, over))) return null;
  for (const line of lines) {
    if (beside(rule, line) || line.top >= rule.y || line.low < rule.y - 0.01 || line.high > rule.y + 0.01) continue;
    const chars = line.chars, covered = chars.filter(over);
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
function joined(rule, path, thin) {
  const ends = [rule.x0, rule.x1];
  return (thin.get(Math.floor(rule.y / BAND)) ?? []).some((other) => {
    if (other === path || other.path === path) return false;
    const [x0, y0, x1, y1] = other.bbox;
    return y0 - 1 <= rule.y && rule.y <= y1 + 1 &&
      ends.some((x) => x0 - 1 <= x && x <= x1 + 1);
  });
}

// The thin drawn rules a rule's end could meet, by the bands of page height
// each reaches (a point beyond its box, as joined() allows), so a rule is
// compared with the rules at its own height and not with every path. An open
// line of level and upright pieces (a graph's two axes, a level and the shaft
// that rises from it) is met at any of its pieces: a level of an energy
// diagram, close under its name, starts on the axis and is no underline.
const BAND = 8;
function pieces(path) {
  const [a, b, c, d, e, f] = path.matrix ?? [1, 0, 0, 1, 0, 0], { segments = [] } = path;
  if (path.paint !== "stroke" || segments.length < 3 || segments.length > 8 || segments.some(([op]) => op !== "M" && op !== "L")) return [path];
  const points = segments.map(([, x, y]) => [a * x + c * y + e, b * x + d * y + f]);
  return points.flatMap((q, i) => {
    const p = points[i - 1];
    return segments[i][0] === "M" ? [] : [{ path, bbox: [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])] }];
  });
}
function thinRules(paths) {
  const bands = new Map();
  for (const other of paths.flatMap((path) => (path.paint === "endPath" || !path.bbox ? [] : pieces(path)))) {
    const [x0, y0, x1, y1] = other.bbox;
    if (Math.min(x1 - x0, y1 - y0) > 1.5 || !Number.isFinite(y0) || !Number.isFinite(y1)) continue;
    for (let band = Math.floor((y0 - 1) / BAND); band <= Math.floor((y1 + 1) / BAND); band += 1)
      (bands.get(band) ?? bands.set(band, []).get(band)).push(other);
  }
  return bands;
}

function plusMinus(sign, { raw, lines }) {
  if ((sign.decoded ?? sign.c) !== "+") return false;
  const id = Object.keys(raw).find((key) => raw[key].includes(sign)), line = lines[id], ink = raw[id].filter((char) => char.c.trim()),
    next = ink[ink.indexOf(sign) + 1], middle = (sign.bbox[0] + sign.bbox[2]) / 2;
  if (!line || !next || !/^[\d.]$/.test(next.c) || next.bbox[0] - sign.bbox[2] > 0.6 * sign.size) return false;
  const span = line.spans.find(({ bbox }) => bbox[0] <= middle && middle <= bbox[2]);
  // Which "+" of the span it is, when the span holds several.
  const at = span && ink.filter((char) => char.c === "+" && char.bbox[0] >= span.bbox[0] - 0.5 && char.bbox[2] <= span.bbox[2] + 0.5).indexOf(sign);
  const parts = span && at >= 0 && span.decoded_text == null ? span.text.split("+") : [];
  if (parts.length < at + 2 || at < 0) return false;
  span.text = parts.slice(0, at + 1).join("+") + "±" + parts.slice(at + 1).join("+");
  sign.c = "±";
  line.text = line.spans.map((item) => item.text).join("").trim();
  return true;
}

// Word underlines a run holding scripts piece by piece: each piece under its
// own glyphs, lower and thinner under a subscript, raised under a superscript
// (H₃O⁺ in three pieces, NH₄⁺ in three). The pieces meet end to end, so each
// alone meets another rule: a chain of single rules, each starting where the
// last ends and within a script's rise of it, is read as one underline at the
// height of its longest piece. Its outer ends must still end in open space.
function chains(paths) {
  const singles = paths.flatMap((path) => {
    const found = rules(path);
    return found?.length === 1 ? [{ path, ...found[0] }] : [];
  }).sort((p, q) => p.x0 - q.x0);
  const next = new Map(), taken = new Set();
  for (const piece of singles) {
    const after = singles.filter((other) => other !== piece && !taken.has(other) && Math.abs(other.x0 - piece.x1) <= 0.6 && Math.abs(other.y - piece.y) <= 8)
      .sort((p, q) => Math.abs(p.y - piece.y) - Math.abs(q.y - piece.y))[0];
    if (after) {
      next.set(piece, after);
      taken.add(after);
    }
  }
  return singles.filter((piece) => next.has(piece) && !taken.has(piece)).map((first) => {
    const members = [first];
    while (next.has(members.at(-1))) members.push(next.get(members.at(-1)));
    return members;
  });
}

// An end of a chain meets a rule outside it.
function chainJoined(members, thin) {
  const own = new Set(members.map((member) => member.path));
  return [[members[0], members[0].x0], [members.at(-1), members.at(-1).x1]].some(([piece, x]) =>
    (thin.get(Math.floor(piece.y / BAND)) ?? []).some((other) => {
      if (own.has(other.path ?? other)) return false;
      const [x0, y0, x1, y1] = other.bbox;
      return y0 - 1 <= piece.y && piece.y <= y1 + 1 && x0 - 1 <= x && x <= x1 + 1;
    }));
}

export function readUnderlines(evidence) {
  const raw = evidence.pageText?.raw;
  if (!raw) return;
  const read = new Set();
  let lines, thin;
  const chained = new Set();
  for (const members of chains(evidence.paths)) {
    thin ??= thinRules(evidence.paths);
    if (chainJoined(members, thin)) continue;
    lines ??= measure(raw);
    const main = members.reduce((p, q) => (q.x1 - q.x0 > p.x1 - p.x0 ? q : p)),
      covered = underlined({ x0: members[0].x0, x1: members.at(-1).x1, y: main.y }, raw, lines);
    if (!covered) continue;
    for (const char of covered) char.underline = true;
    for (const member of members) {
      read.add(member.path.seqno);
      chained.add(member.path);
    }
  }
  for (const path of evidence.paths) {
    if (chained.has(path)) continue;
    const found = rules(path);
    if (found?.length) thin ??= thinRules(evidence.paths);
    if (!found?.length || found.some((rule) => joined(rule, path, thin))) continue;
    lines ??= measure(raw);
    const marks = found.map((rule) => underlined(rule, raw, lines));
    // A path is an underline only when every rule in it underlines text.
    if (marks.some((covered) => !covered)) continue;
    // A lone "+" underlined before a number is a typewritten ± ("± 2°").
    if (marks.length === 1 && marks[0].length === 1 && plusMinus(marks[0][0], evidence.pageText)) {
      read.add(path.seqno);
      continue;
    }
    for (const covered of marks) for (const char of covered) char.underline = true;
    read.add(path.seqno);
  }
  if (read.size) evidence.paths = evidence.paths.filter((path) => !read.has(path.seqno));
}
