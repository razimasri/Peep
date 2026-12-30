// Each proposed boundary must occur in both the printed script and the
// timed recognition. Do not interpolate or pick between repeated cues.
const numbers = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
  "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
const number = "(\\d{1,2}|" + numbers.slice(1).join("|") + ")";
const cue = new RegExp("^\\s*(?:now (?:look at|listen to) )?questions?\\s+" + number + "(?:\\s*(to|[–-]|and)\\s*" + number + ")?(?=[\\s.,:;!?]|$)", "i");
const finish = /^\s*(?:that is|this is) the end of (?:the |this )?(?:test|examination|listening)/i;

function labels(text) {
  if (finish.test(text)) return "end";
  const match = cue.exec(text);
  if (!match) return;
  const value = word => Number(word) || numbers.indexOf(word.toLowerCase());
  const first = value(match[1]), last = match[3] ? value(match[3]) : first;
  if (match[2]?.toLowerCase() === "and" && last > first) return [first, last].join(",");
  if (first > 0 && last >= first) return Array.from({ length: last - first + 1 }, (_, index) => first + index).join(",");
}

export function listeningSpans(printed, segments) {
  const script = printed.split(/\r?\n/).map(labels).filter(Boolean);
  const timed = segments.map(({ text, offsets }) => ({ key: labels(text), start: offsets?.from }))
    .filter(({ key, start }) => key && Number.isFinite(start) && start >= 0);
  const result = [];
  for (let index = 0; index + 1 < script.length; index++) {
    const key = script[index], next = script[index + 1];
    if (key === "end" || script.indexOf(key) !== script.lastIndexOf(key) ||
        script.indexOf(next) !== script.lastIndexOf(next)) continue;
    const starts = timed.filter(segment => segment.key === key);
    const ends = timed.filter(segment => segment.key === next);
    if (starts.length !== 1 || ends.length !== 1) continue;
    const at = timed.indexOf(starts[0]);
    if (timed[at + 1] !== ends[0] || ends[0].start <= starts[0].start) continue;
    result.push({ questions: key.split(",").map(Number), start: starts[0].start / 1000, end: ends[0].start / 1000 });
  }
  return result;
}
