// Reading order of a line that contains right-to-left script, recovered from
// glyph positions. PDF producers draw Arabic either glyph by glyph in visual
// order or in logical order, often both on one line; only the drawn positions
// are reliable. This is the part of the Unicode Bidirectional Algorithm a
// printed line needs: one paragraph level, numbers and Latin as left-to-right
// runs, neutrals resolved by their neighbours, mirrored brackets.

const rightToLeftLetter = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}]/u;
const mark = /^\p{M}+$/u;
const mirrored = { "(": ")", ")": "(", "[": "]", "]": "[", "{": "}", "}": "{", "<": ">", ">": "<", "«": "»", "»": "«" };

export const hasRightToLeft = (text) => /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}]/u.test(text);

// R: right-to-left letter; L: other letter; N: digit; O: neutral.
const kind = (c) =>
  /\p{N}/u.test(c) ? "N" : rightToLeftLetter.test(c) && /\p{L}/u.test(c) ? "R" : /\p{L}/u.test(c) ? "L" : "O";

// A ligature glyph gives its letters in reading order (lam then alef for "لا"),
// but only the first has the glyph's width; the others are blank-width at its
// right edge, where position alone would read them before it ("األقل" for
// "الأقل"). They stay with the letter whose right edge they stand on. MuPDF
// lists them after it, or, where it turned a run drawn left to right around,
// before it in reverse. Returns letter -> the rest of its ligature, in order.
// `expanded` holds the characters no glyph of their own was drawn for: in
// Nastaliq a letter's own glyph may also have no width.
function ligatureTails(bases, read, expanded) {
  const tails = new Map();
  const blank = (char) => expanded.has(char);
  const heads = (base, x, font) => base && base.font === font && kind(read(base)) === "R" && base.bbox[2] - base.bbox[0] > 0.05 && Math.abs(base.bbox[2] - x) < 0.05;
  for (let index = 0; index < bases.length; index++) {
    if (!blank(bases[index])) continue;
    const start = index, { bbox: [x], font } = bases[index];
    while (index + 1 < bases.length && blank(bases[index + 1]) && bases[index + 1].font === font && Math.abs(bases[index + 1].bbox[0] - x) < 0.05) index++;
    const letters = bases.slice(start, index + 1);
    if (heads(bases[start - 1], x, font)) tails.set(bases[start - 1], letters);
    else if (heads(bases[index + 1], x, font)) tails.set(bases[index + 1], letters.reverse());
  }
  return tails;
}

// Characters ({c, bbox}) in drawing order to characters in logical order.
// Levels are resolved on the visual sequence; rule L2 (reverse every run at or
// above each odd level, highest first) is its own inverse, so applying it to
// the visual order yields the logical order.
export function logicalOrder(chars, expanded = new Set()) {
  // A reviewed reading (char.decoded) says what a glyph is: a mark mapped to a
  // letter is still a mark.
  const read = (char) => char.decoded ?? char.c;
  const bases = chars.filter((char) => !mark.test(read(char)));
  if (!bases.length) return chars;
  // A combining mark belongs to the letter it is drawn over: the letter drawn
  // just before it, else just after it, when the mark lies over that letter;
  // otherwise the nearest letter by centre. Never a space.
  const clusters = new Map(bases.map((base) => [base, [base]]));
  const centre = (char) => (char.bbox[0] + char.bbox[2]) / 2;
  // Unmapped glyphs (U+FFFD) are letters too: in Arabic they are mostly ligatures.
  const isLetter = (other) => /[\p{L}\p{N}\ufffd]/u.test(read(other));
  const letters = bases.filter(isLetter);
  const over = (x, base) => base && base.bbox[0] - 1 <= x && x <= base.bbox[2] + 1;
  chars.forEach((char, index) => {
    if (!mark.test(read(char))) return;
    const x = centre(char);
    const before = chars.slice(0, index).reverse().find(isLetter),
      after = chars.slice(index + 1).find(isLetter);
    const base = over(x, before) ? before : over(x, after) ? after
      : (letters.length ? letters : bases).reduce((best, other) =>
          Math.abs(centre(other) - x) < Math.abs(centre(best) - x) ? other : best);
    clusters.get(base).push(char);
  });
  const tails = ligatureTails(bases, read, expanded), tail = new Set([...tails.values()].flat());
  const visual = bases
    .filter((base) => !tail.has(base))
    .map((base) => ({ base, kind: kind(base.c), x: (base.bbox[0] + base.bbox[2]) / 2 }))
    .sort((a, b) => a.x - b.x);
  const count = (type) => visual.filter((item) => item.kind === type).length;
  const rtl = count("R") >= count("L");
  // Rule W7: a number after a Latin letter reads as Latin. "After" is to the
  // right in a right-to-left line, to the left otherwise.
  const strongBefore = (index) => {
    const step = rtl ? 1 : -1;
    for (let at = index + step; at >= 0 && at < visual.length; at += step)
      if (visual[at].kind === "R" || visual[at].kind === "L") return visual[at].kind;
    return rtl ? "R" : "L";
  };
  // Direction each item lends to neutrals beside it: numbers count as R (N1).
  const lends = visual.map((item, index) =>
    item.kind === "O" ? null : item.kind === "N" ? (strongBefore(index) === "L" ? "L" : "R") : item.kind,
  );
  const neighbour = (index, step) => {
    for (let at = index + step; at >= 0 && at < visual.length; at += step) if (lends[at]) return lends[at];
    return rtl ? "R" : "L";
  };
  const even = rtl ? 2 : 0;
  const level = visual.map((item, index) => {
    if (item.kind === "R") return 1;
    if (item.kind === "L") return even;
    if (item.kind === "N") return lends[index] === "L" ? even : 2;
    const before = neighbour(index, -1), after = neighbour(index, 1);
    const direction = before === after ? before : rtl ? "R" : "L";
    return direction === "R" ? 1 : even;
  });
  let order = visual.map((item, index) => ({ base: item.base, level: level[index] }));
  for (let at = Math.max(...level); at >= 1; at--) {
    const next = [];
    for (let index = 0; index < order.length; ) {
      if (order[index].level < at) {
        next.push(order[index++]);
        continue;
      }
      let end = index;
      while (end < order.length && order[end].level >= at) end++;
      next.push(...order.slice(index, end).reverse());
      index = end;
    }
    order = next;
  }
  // A bracket in a right-to-left run is drawn mirrored, and producers name
  // either the drawn shape or the logical character, even on one line. Its
  // place in the logical text decides: before a word it opens, after one it
  // closes. Changed in place, so callers keep their references.
  const word = (char) => char && /[\p{L}\p{N}\ufffd.!?؟،"«»]/u.test(char.c);
  order.forEach(({ base, level: at }, index) => {
    if (!(at % 2) || !mirrored[base.c]) return;
    const before = order[index - 1]?.base,
      after = order[index + 1]?.base;
    const opens = word(after) && !word(before),
      closes = word(before) && !word(after);
    if (opens === closes) return;
    const pair = /[()]/.test(base.c) ? "()" : /[[\]]/.test(base.c) ? "[]" : /[{}]/.test(base.c) ? "{}" : /[<>]/.test(base.c) ? "<>" : "«»";
    base.c = pair[opens ? 0 : 1];
  });
  return order.flatMap(({ base }) => [base, ...(tails.get(base) ?? [])].flatMap((char) => clusters.get(char)));
}
