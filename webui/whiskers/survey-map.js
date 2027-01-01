// The survey map of a geography paper (0460 Paper 2): an A3 sheet given out beside
// the paper's ordinary insert. It prints no syllabus or paper, at most a page on how
// to print it ("Survey Map. In order to preserve the scale …"), so its filename says
// which paper it is for and the paper's own questions confirm it: each grid
// reference they give ("at 280815") must lie on the map.
const notice = /^\s*Survey Map\b[^]{0,80}\bpreserve the scale\b/;
const scale = /\b1 ?: ?(?:10|25|50) ?000\b/;
export const isMapNotice = (text) => notice.test(text);
export const isMapSheet = (text) => isMapNotice(text) || (scale.test(text) && gridLines(text).length > 1);

// The numbers of a map's grid lines, each printed at both edges: runs of four or
// more that follow on, past 99 to 00. [[72, 73, …], [23, 24, …]]
export function gridLines(text) {
  const count = new Map();
  for (const [number] of text.matchAll(/(?<![\d.,:/])\d\d(?![\d.,/°'’])/g)) count.set(+number, (count.get(+number) ?? 0) + 1);
  const found = (number) => count.get(number) > 1, runs = [];
  for (let start = 0; start < 100; start++) {
    if (!found(start) || found((start + 99) % 100)) continue;
    const run = [start];
    for (let next = (start + 1) % 100; found(next); next = (next + 1) % 100) run.push(next);
    if (run.length > 3) runs.push(run);
  }
  return runs;
}

// The reason a map is not taken as its paper's, or null. questions: the paper's text.
export function mapDisagrees(grid, questions) {
  const references = [...new Set(questions.match(/(?<!\d)\d{6}(?!\d)/g) ?? [])];
  const on = (digits) => grid.some((run) => run.includes(+digits));
  if (!/\bmaps?\b/i.test(questions)) return "Its question paper does not ask about a map.";
  const outside = references.filter((each) => !on(each.slice(0, 2)) || !on(each.slice(3, 5)));
  // With only one direction of the grid readable, a reference that fits still tells; one that does not says nothing.
  if (!references.length || (grid.length < 2 && (!grid.length || references.length < 2 || outside.length)))
    return "This survey map prints no paper, and Peep cannot compare it with the grid references in its question paper.";
  return outside.length
    ? `This survey map is not its question paper's: grid reference ${outside[0]} in the questions is not on it. The filename may name the wrong paper.` : null;
}
