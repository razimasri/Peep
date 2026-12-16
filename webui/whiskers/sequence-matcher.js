// Adapted from CPython v3.14.0 Lib/difflib.py, SequenceMatcher.
// Copyright (c) 2001 Python Software Foundation; All Rights Reserved.
// See python-LICENSE.txt. Changes: ESM, Unicode code-point arrays, and only
// matching blocks with isjunk=None/autojunk=False (the Whiskers settings).
export function matchingBlocks(left, right) {
  const a = Array.from(left),
    b = Array.from(right),
    positions = new Map();
  for (let j = 0; j < b.length; j++) {
    if (!positions.has(b[j])) positions.set(b[j], []);
    positions.get(b[j]).push(j);
  }
  function longest(alo, ahi, blo, bhi) {
    let bestA = alo,
      bestB = blo,
      bestSize = 0,
      previous = new Map();
    for (let i = alo; i < ahi; i++) {
      const current = new Map();
      for (const j of positions.get(a[i]) ?? []) {
        if (j < blo) continue;
        if (j >= bhi) break;
        const size = (previous.get(j - 1) ?? 0) + 1;
        current.set(j, size);
        if (size > bestSize) {
          bestA = i - size + 1;
          bestB = j - size + 1;
          bestSize = size;
        }
      }
      previous = current;
    }
    return { a: bestA, b: bestB, size: bestSize };
  }
  const pending = [[0, a.length, 0, b.length]],
    matches = [];
  while (pending.length) {
    const [alo, ahi, blo, bhi] = pending.pop();
    const match = longest(alo, ahi, blo, bhi);
    if (!match.size) continue;
    matches.push(match);
    if (alo < match.a && blo < match.b)
      pending.push([alo, match.a, blo, match.b]);
    if (match.a + match.size < ahi && match.b + match.size < bhi) {
      pending.push([match.a + match.size, ahi, match.b + match.size, bhi]);
    }
  }
  matches.sort((x, y) => x.a - y.a || x.b - y.b || x.size - y.size);
  const merged = [];
  for (const match of matches) {
    const last = merged.at(-1);
    if (
      last &&
      last.a + last.size === match.a &&
      last.b + last.size === match.b
    )
      last.size += match.size;
    else merged.push({ ...match });
  }
  merged.push({ a: a.length, b: b.length, size: 0 });
  return merged;
}
