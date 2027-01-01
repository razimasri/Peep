// Which questions to suggest for a paper of a scheme of work (teaching-plan.js).
// It weighs what a set of questions covers: the topics and syllabus points, the
// command terms and the difficulty of its marks, and above all whether two
// questions ask for the same skill. Pure: no DOM, no database.
import { DIMENSIONS, keysOf } from "./exam-mix.js";
import { duplicateIndex } from "./question-duplicates.js";

// The share of marks aimed for at each level where nothing else is known.
export const LEVEL_MIX = { easy: .25, medium: .5, hard: .25 };
const WEIGHTS = { objective: 1.5, topic: 1, command: .7, level: .7, chosen: .5, point: .8, repeat: 6, source: .15, part: .12, item: .8 };

// One thing a question asks for: { path, marks, command, level, topics, main, also,
// objectives, groups }: groups, the topics of the paper's make-up it is on.
// demands: question-demands.js demandsOf. tagsOn: path → the tags of that part,
// as placeTopics gives them. main: the points it is chiefly about; also:
// others the mark scheme accepts in their place.
export function skillsOf(demands, tagsOn, marks, { objectivesOn = () => [], groupOf = () => null } = {}) {
  const known = demands.length ? demands : [{ path: "", marks: null, command: null, level: null }];
  return known.map(demand => {
    const tags = tagsOn(demand.path), of = relations => [...new Set(tags.filter(({ relation }) => relations.includes(relation)).map(({ point }) => point))];
    const main = of(["primary", "combination"]);
    return { ...demand, marks: demand.marks ?? (known.length === 1 ? marks : null) ?? 1, main, also: of(["alternative"]),
      objectives: objectivesOn(demand.path), groups: [...new Set(main.map(groupOf))].filter(Boolean),
      topics: [...new Set(tags.filter(({ needed }) => needed).flatMap(({ places }) => places.map(({ topic }) => topic)))] };
  });
}
// Two parts ask for the same skill when one command term is used on a point
// that one is chiefly about and the other is about or could be.
const sameSkill = (a, b) => a.command === b.command &&
  (a.main.some(point => b.main.includes(point) || b.also.includes(point)) || b.main.some(point => a.also.includes(point)));

// The parts of different questions that ask for the same skill. asked: the
// skills of each question in order. Returns [{ a, b, skills: [of a, of b], point }].
// Multiple-choice questions, which have no command term, are left out: two on one
// point need not ask the same.
export function repeatedSkills(asked) {
  const pairs = [];
  asked.forEach((later, b) => asked.slice(0, b).forEach((earlier, a) => {
    for (const second of later) {
      const first = second.command && earlier.find(skill => sameSkill(skill, second));
      if (first) pairs.push({ a, b, skills: [first, second], point: [...second.main, ...first.main].find(point => [...first.main, ...first.also].includes(point) && [...second.main, ...second.also].includes(point)) });
    }
  }));
  return pairs;
}

// What the questions chosen so far hold, and what one more would cost.
// aims: { objective, topic, command, level }, each { shares: key → share, follow }.
function ledger(total, aims) {
  const held = new Map(), skills = [], sources = new Map();
  const statement = point => point.replace(/\.[a-z]+$/, "");
  const entries = ({ asks }) => asks.flatMap(skill => {
    const share = (list, kind, weight) => list.map(each => [kind + each, skill.marks / list.length, weight]);
    // Cheap while a share is short of its aim, dear beyond it; an aim of nothing dearest.
    const toward = name => { const { shares, follow } = aims[name] ?? {};
      return shares?.size && follow ? share(keysOf(skill, name), name + " ", 1).map(([key, marks]) => { const aim = shares.get(key.slice(name.length + 1)) ?? 0;
        return [key, marks, WEIGHTS[name] * follow / (aim ? aim + .03 : .01)]; }) : []; };
    return [...Object.keys(DIMENSIONS).flatMap(toward), ...share(skill.topics, "chosen ", WEIGHTS.chosen), ...share([...new Set(skill.main.map(statement))], "point ", WEIGHTS.point)];
  });
  // What is not known of a question costs what a fitting one would.
  const unknown = ({ asks }) => asks.reduce((sum, skill) => sum + Object.keys(DIMENSIONS).reduce((all, name) =>
    all + (aims[name]?.shares.size && aims[name].follow && !keysOf(skill, name).length ? WEIGHTS[name] * aims[name].follow * skill.marks : 0), 0), 0);
  const repeated = ({ asks }) => asks.reduce((sum, skill) => sum + (skills.some(other => sameSkill(skill, other)) ? skill.marks : 0), 0);
  return {
    repeated,
    // The marks that would have to be on something else to meet the aims.
    astray() {
      let sum = 0, over = 0;
      for (const [name, { shares, follow }] of Object.entries(aims)) {
        const own = [...held].filter(([key]) => key.startsWith(name + " ")).map(([key, marks]) => [key.slice(name.length + 1), marks]), known = own.reduce((all, [, marks]) => all + marks, 0);
        if (!shares.size || !follow || !known) continue;
        sum += follow * own.reduce((all, [key, marks]) => all + Math.max(0, marks / known - (shares.get(key) ?? 0)), 0);
        over += follow;
      }
      return over ? sum / over * total : 0;
    },
    cost(item) {
      const added = new Map();
      let sum = unknown(item) + WEIGHTS.repeat * repeated(item) + WEIGHTS.source * item.marks * (sources.get(item.question.paper) ?? 0) + (item.rank ? WEIGHTS.part * item.marks : 0) + WEIGHTS.item + item.age;
      for (const [key, marks, weight] of entries(item)) {
        const now = (held.get(key) ?? 0) + (added.get(key) ?? 0);
        sum += weight * ((now + marks) ** 2 - now ** 2) / total;
        added.set(key, (added.get(key) ?? 0) + marks);
      }
      return sum;
    },
    add(item) {
      for (const [key, marks] of entries(item)) held.set(key, (held.get(key) ?? 0) + marks);
      skills.push(...item.asks);
      sources.set(item.question.paper, (sources.get(item.question.paper) ?? 0) + 1);
    },
  };
}

// Which totals up to `most` some of these marks add up to.
function totals(marks, most) {
  const reach = new Uint8Array(most + 1);
  reach[0] = 1;
  for (const each of marks) for (let sum = most; sum >= each; sum--) if (reach[sum - each]) reach[sum] = 1;
  return reach;
}

// Questions for a paper from a list: up to `count`, or as near as they can come to
// `marks`; none alike or already chosen. asks: question → skillsOf. Parts of a
// question (a candidate with paths) come only where whole questions do not reach
// ask for the same skill again or stray from the aims, and questions with parts outside the syllabus
// only where nothing else reaches. aims: the make-up to follow (ledger), of a
// paper of `whole` marks. Exams take the newest papers first, class
// and revision material the oldest, which leaves recent papers for the exams.
export function suggest(candidates, { count = Infinity, marks = null, kind, chosen = [], asks, whole = null, pace, aims = { level: { shares: new Map(Object.entries(LEVEL_MIX)), follow: 1 } } }) {
  const year = question => Math.max(0, ...question.entries.map(({ paper }) => Number(paper[2]) || 0));
  const newest = kind === "series" ? -1 : 1, distinct = duplicateIndex(chosen);
  const list = candidates.filter(question => marks == null || Number.isInteger(question.marks) && question.marks > 0)
    .sort((a, b) => newest * (year(a) - year(b))).filter(question => {
      if (distinct.has(question)) return false;
      distinct.add(question);
      return true;
    });
  if (!list.length) return [];
  const first = year(list[0]), item = question => ({ question, marks: question.marks ?? 1, asks: asks(question), age: (question.marks ?? 1) * (.01 * Math.abs(year(question) - first) + (pace?.(question) ?? 0)),
    rank: question.plan.outside?.length ? 2 : question.paths?.length ? 1 : 0 });
  const before = chosen.map(item), pool = list.map(item);
  let wanted = null;
  if (marks != null) {
    const most = Math.max(marks * 2, Math.min(...pool.map(({ marks }) => marks))), reach = totals(pool.map(({ marks }) => marks), most);
    for (let sum = 1; sum <= most; sum++) if (reach[sum] && (wanted == null || Math.abs(sum - marks) < Math.abs(wanted - marks))) wanted = sum;
  }
  const mean = pool.reduce((sum, { marks }) => sum + marks, 0) / pool.length;
  const total = Math.max(whole ?? 0, before.reduce((sum, { marks }) => sum + marks, 0) + (wanted ?? mean * Math.min(count, pool.length)));
  const opened = items => { const book = ledger(total, aims); for (const each of [...before, ...items]) book.add(each); return book; };

  function choose(from) {
    const picked = [];
    let left = [...from], need = wanted;
    for (const book = opened([]); left.length && picked.length < count && need !== 0;) {
      const cost = new Map(left.map(each => [each, book.cost(each) / each.marks]));
      left.sort((a, b) => cost.get(a) - cost.get(b));
      // The best question that still lets the rest reach the marks wanted.
      const best = wanted == null ? left[0] : left.find(each => each.marks <= need && totals(left.filter(other => other !== each).map(({ marks }) => marks), need)[need - each.marks]);
      if (!best) break;
      picked.push(best);
      book.add(best);
      left = left.filter(each => each !== best);
      if (wanted != null) need -= best.marks;
    }
    // Then exchange one for one or two others, or two for one, of the same marks,
    // where that suits the rest better.
    const varied = new Set(from.map(({ marks }) => marks)).size > 1;
    for (let pass = 0, better = true; better && pass < 5; pass++) {
      better = false;
      const outs = picked.map(each => [each]);
      if (varied && picked.length <= 20) for (const [at, a] of picked.entries()) for (const b of picked.slice(at + 1)) outs.push([a, b]);
      for (const out of outs) {
        if (!out.every(each => picked.includes(each))) continue;
        const kept = picked.filter(each => !out.includes(each)), book = opened(kept), marks = out.reduce((sum, each) => sum + each.marks, 0);
        const cost = new Map(left.map(each => [each, book.cost(each)]));
        let best = null, least = out.reduce((sum, each) => { const more = book.cost(each); book.add(each); return sum + more; }, 0) - 1e-6;
        for (const each of left) if (each.marks === marks && cost.get(each) < least) { best = [each]; least = cost.get(each); }
        if (varied && out.length === 1) for (const a of left.filter(each => each.marks < marks).sort((a, b) => cost.get(a) / a.marks - cost.get(b) / b.marks).slice(0, 12)) {
          const two = opened([...kept, a]);
          for (const b of left) if (b !== a && a.marks + b.marks === marks) { const sum = cost.get(a) + two.cost(b); if (sum < least) { best = [a, b]; least = sum; } }
        }
        if (!best || kept.length + best.length > count) continue;
        picked.splice(0, picked.length, ...kept, ...best);
        left = [...left.filter(each => !best.includes(each)), ...out];
        better = true;
      }
    }
    const repeats = picked.reduce((sum, each) => sum + opened(picked.filter(other => other !== each)).repeated(each), 0) / 2;
    return { picked, repeats, off: repeats + opened(picked).astray() };
  }
  if (wanted == null) return choose(pool).picked.sort((a, b) => a.rank - b.rank).map(({ question }) => question);
  let best = null;
  for (const most of [0, 1, 2]) {
    if (best && (most === 2 || best.repeats <= total * .05 && best.off <= total * .12)) break;
    const from = pool.filter(({ rank }) => rank <= most);
    if (!totals(from.map(({ marks }) => marks), wanted)[wanted]) continue;
    const found = choose(from);
    if (!best || found.off < best.off * .8) best = found;
  }
  return best.picked.map(({ question }) => question);
}

// A swap should preserve what the original question assessed. Compare each
// option with the same remaining paper, not with the other possible swaps.
export function swapChoices(candidates, old, rest, { asks, whole, aims = {} }, reduceRepeats = false) {
  const original = asks(old), distinct = duplicateIndex([...rest, old]);
  const book = ledger(whole || rest.reduce((sum, q) => sum + (q.marks ?? 1), old.marks ?? 1), aims);
  for (const question of rest) book.add({ question, asks: asks(question) });
  const repeated = book.repeated({ asks: original });
  const topics = skills => new Set(skills.flatMap(skill => skill.groups.length ? skill.groups : skill.topics));
  const points = new Set(original.flatMap(skill => skill.main)), areas = topics(original);
  const levels = skills => {
    const counts = new Map();
    for (const { level, marks } of skills) if (level) counts.set(level, (counts.get(level) ?? 0) + marks);
    return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
  };
  const level = levels(original), ranked = [];
  for (const question of candidates) {
    const marks = question.marks, gap = old.marks == null ? 0 : Math.abs(marks - old.marks);
    if (!Number.isInteger(marks) || marks < 1 || gap > (reduceRepeats ? 0 : 2)) continue;
    const skills = asks(question), item = { question, marks, asks: skills, age: 0, rank: question.paths?.length };
    if (reduceRepeats && book.repeated(item) >= repeated) continue;
    const point = skills.some(skill => skill.main.some(key => points.has(key)));
    const topic = point || [...topics(skills)].some(key => areas.has(key));
    const sameLevel = level && levels(skills) === level;
    const reasons = [point ? "Same point" : topic ? "Shared topic" : "", sameLevel ? "Same difficulty" : "", marks === old.marks ? "Same marks" : ""].filter(Boolean);
    ranked.push({ question, reasons, gap, outside: Boolean(question.plan.outside?.length),
      fit: 2 * Number(topic) + Number(point) + Number(Boolean(sameLevel)), cost: book.cost(item) / marks });
  }
  ranked.sort((a, b) => a.outside - b.outside || a.gap - b.gap || b.fit - a.fit || a.cost - b.cost);
  const chosen = [];
  for (const row of ranked) {
    if (distinct.has(row.question)) continue;
    distinct.add(row.question);
    chosen.push(row);
    if (chosen.length === 3) break;
  }
  return chosen;
}

// The classic Exchange action only replaces like marks for fewer repeats.
export function alternative(candidates, old, rest, options) {
  return swapChoices(candidates, old, rest, options, true)[0]?.question ?? null;
}
