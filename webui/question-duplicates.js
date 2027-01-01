// Compare the question text, not a preview snippet or the source filename.
// Exact matches work even for short stems; a near match needs enough distinct
// adjacent word pairs to avoid treating a stock command as the whole question.
const wordings = new WeakMap();
export function wordingOf(question) {
  if (!wordings.has(question)) {
    const words = (question.text ?? "").toLocaleLowerCase().replace(/\s+/g, " ").trim();
    wordings.set(question, words.length >= 20 ? words : null);
  }
  return wordings.get(question);
}

function pairsOf(text) {
  const words = text?.match(/[\p{L}\p{N}]+/gu);
  if (!words || words.length < 12) return null;
  const pairs = new Set();
  for (let i = 1; i < words.length; i++) pairs.add(words[i - 1] + " " + words[i]);
  return pairs.size < 10 ? null : [...pairs].sort();
}
// At least four fifths of the longer list must be shared. Such a pair has
// a common member within the first fifth (plus one) of both sorted lists;
// index just these prefixes instead of comparing every pair of candidates.
function close(a, b) {
  const need = Math.ceil(.8 * Math.max(a.length, b.length));
  let i = 0, j = 0, count = 0;
  while (Math.min(a.length - i, b.length - j) >= need - count) {
    if (a[i] === b[j]) { if (++count === need) return true; i++; j++; }
    else if (a[i] < b[j]) i++;
    else j++;
  }
  return false;
}
const prefix = pairs => pairs?.slice(0, Math.floor(pairs.length / 5) + 1) ?? [];

export function duplicateIndex(questions = []) {
  const keys = new Map(), words = new Map(), prefixes = new Map();
  function add(question, index) {
    if (!question) return;
    if (question.key && !keys.has(question.key)) keys.set(question.key, index);
    const text = wordingOf(question);
    if (!text || words.has(text)) return;
    words.set(text, index);
    const pairs = pairsOf(text), item = { index, pairs };
    for (const key of prefix(pairs)) {
      if (!prefixes.has(key)) prefixes.set(key, []);
      prefixes.get(key).push(item);
    }
  }
  function match(question) {
    if (!question) return null;
    if (keys.has(question.key)) return { a: keys.get(question.key), kind: "same question" };
    if (!words.size) return null;
    const text = wordingOf(question);
    if (words.has(text)) return { a: words.get(text), kind: "same wording" };
    const pairs = pairsOf(text), seen = new Set();
    for (const key of prefix(pairs)) for (const item of prefixes.get(key) ?? []) {
      if (seen.has(item)) continue;
      seen.add(item);
      if (close(item.pairs, pairs)) return { a: item.index, kind: "similar wording" };
    }
    return null;
  }
  questions.forEach(add);
  return { add, match, has: question => Boolean(match(question)) };
}

// Report a previous match for each later question, never counting it twice.
export function duplicatePairs(questions) {
  const index = duplicateIndex(), found = [];
  questions.forEach((question, b) => {
    const pair = index.match(question);
    if (pair) found.push({ ...pair, b });
    index.add(question, b);
  });
  return found;
}

// Whole-question wording says nothing about the similarity of two parts.
// For part selections, compare the selected paths of the same question only.
export function examDuplicates(items) {
  const pairs = new Map(duplicatePairs(items.map(item => item.paths?.length ? null : item.question)).map(pair => [pair.b, pair]));
  const seen = new Map();
  items.forEach(({ key, paths }, b) => {
    if (!key) return;
    const earlier = seen.get(key) ?? [];
    const a = earlier.find(index => !paths?.length || !items[index].paths?.length || paths.some(path =>
      items[index].paths.some(other => path === other || path.startsWith(other + "/") || other.startsWith(path + "/"))));
    if (a != null) pairs.set(b, { a, b, kind: "same question" });
    earlier.push(b);
    seen.set(key, earlier);
  });
  return [...pairs.values()].sort((x, y) => x.b - y.b);
}
