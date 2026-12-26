// Which questions to suggest for a paper of a scheme of work (teaching-plan.js).
// It weighs what a set of questions covers: the topics and syllabus points, the
// command terms and the difficulty of its marks, and above all whether two
// questions ask for the same skill. Pure: no DOM, no database.
import { wordingOf } from "./teaching-plan.js";

// The share of marks aimed for at each level.
export const MIX = { easy: .25, medium: .5, hard: .25 };
const WEIGHTS = { topic: 1, point: .8, command: .4, level: .4, repeat: 6, source: .15, part: .4, item: .8 };

// One thing a question asks for: { path, marks, command, level, topics, main, also }.
// demands: question-demands.js demandsOf. tagsOn: path → the tags of that part,
// as placeTopics gives them. main: the points it is chiefly about; also:
// others the mark scheme accepts in their place.
export function skillsOf(demands, tagsOn, marks) {
  const known = demands.length ? demands : [{ path: "", marks: null, command: null, level: null }];
  return known.map(demand => {
    const tags = tagsOn(demand.path), of = relations => [...new Set(tags.filter(({ relation }) => relations.includes(relation)).map(({ point }) => point))];
    return { ...demand, marks: demand.marks ?? (known.length === 1 ? marks : null) ?? 1, main: of(["primary", "combination"]), also: of(["alternative"]),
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
function ledger(total) {
  const held = new Map(), skills = [], sources = new Map();
  const statement = point => point.replace(/\.[a-z]+$/, "");
  const entries = ({ asks }) => asks.flatMap(skill => {
    const share = (list, kind, weight) => list.map(each => [kind + each, skill.marks / list.length, weight]);
    return [...share(skill.topics, "topic ", WEIGHTS.topic), ...share([...new Set(skill.main.map(statement))], "point ", WEIGHTS.point),
      ...(skill.command ? [["command " + skill.command, skill.marks, WEIGHTS.command]] : []),
      ...(skill.level ? [["level " + skill.level, skill.marks, WEIGHTS.level * .25 / MIX[skill.level]]] : [])];
  });
  const repeated = ({ asks }) => asks.reduce((sum, skill) => sum + (skills.some(other => sameSkill(skill, other)) ? skill.marks : 0), 0);
  return {
    repeated,
    cost(item) {
      const added = new Map();
      let sum = WEIGHTS.repeat * repeated(item) + WEIGHTS.source * item.marks * (sources.get(item.question.paper) ?? 0) + (item.rank ? WEIGHTS.part * item.marks : 0) + WEIGHTS.item + item.age;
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
// or ask for the same skill again, and questions with parts outside the syllabus
// only where nothing else reaches. Exams take the newest papers first, class
// and revision material the oldest, which leaves recent papers for the exams.
export function suggest(candidates, { count = Infinity, marks = null, kind, chosen = [], asks }) {
  const year = question => Math.max(0, ...question.entries.map(({ paper }) => Number(paper[2]) || 0));
  const alike = question => wordingOf(question) ?? question.key, newest = kind === "series" ? -1 : 1;
  const taken = new Set(chosen.flatMap(question => [question.key, alike(question)])), seen = new Set();
  const list = candidates.filter(question => !taken.has(question.key) && !taken.has(alike(question)) && (marks == null || Number.isInteger(question.marks) && question.marks > 0))
    .sort((a, b) => newest * (year(a) - year(b))).filter(question => !seen.has(alike(question)) && seen.add(alike(question)));
  if (!list.length) return [];
  const first = year(list[0]), item = question => ({ question, marks: question.marks ?? 1, asks: asks(question), age: .01 * (question.marks ?? 1) * Math.abs(year(question) - first),
    rank: question.plan.outside?.length ? 2 : question.paths?.length ? 1 : 0 });
  const before = chosen.map(item), pool = list.map(item);
  let wanted = null;
  if (marks != null) {
    const most = Math.max(marks * 2, Math.min(...pool.map(({ marks }) => marks))), reach = totals(pool.map(({ marks }) => marks), most);
    for (let sum = 1; sum <= most; sum++) if (reach[sum] && (wanted == null || Math.abs(sum - marks) < Math.abs(wanted - marks))) wanted = sum;
  }
  const mean = pool.reduce((sum, { marks }) => sum + marks, 0) / pool.length;
  const total = before.reduce((sum, { marks }) => sum + marks, 0) + (wanted ?? mean * Math.min(count, pool.length));
  const opened = items => { const book = ledger(total); for (const each of [...before, ...items]) book.add(each); return book; };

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
    // Then exchange any for one of the same marks that suits the others better.
    for (let pass = 0, better = true; better && pass < 3; pass++) {
      better = false;
      for (const [at, old] of picked.entries()) {
        const book = opened(picked.filter(each => each !== old));
        let best = old, least = book.cost(old) - 1e-9;
        for (const each of left) if (each.marks === old.marks && book.cost(each) < least) { best = each; least = book.cost(each); }
        if (best === old) continue;
        picked[at] = best;
        left = [...left.filter(each => each !== best), old];
        better = true;
      }
    }
    const repeats = picked.reduce((sum, each) => sum + opened(picked.filter(other => other !== each)).repeated(each), 0) / 2;
    return { picked, repeats };
  }
  if (wanted == null) return choose(pool).picked.sort((a, b) => a.rank - b.rank).map(({ question }) => question);
  let best = null;
  for (const most of [0, 1, 2]) {
    if (best && (most === 2 || best.repeats <= total * .05)) break;
    const from = pool.filter(({ rank }) => rank <= most);
    if (!totals(from.map(({ marks }) => marks), wanted)[wanted]) continue;
    const found = choose(from);
    if (!best || found.repeats < best.repeats * .6) best = found;
  }
  return best.picked.map(({ question }) => question);
}

// One question to take the place of another: of the same marks, asking less for
// skills the rest of the paper already asks for. null when none does.
export function alternative(candidates, old, rest, options) {
  const { asks } = options, found = suggest(candidates.filter(({ marks }) => marks === old.marks), { ...options, count: 1, marks: old.marks, chosen: rest })[0];
  if (!found) return null;
  const repeats = question => repeatedSkills([...rest.map(asks), asks(question)]).filter(({ b }) => b === rest.length).reduce((sum, { skills }) => sum + skills[1].marks, 0);
  return repeats(found) < repeats(old) ? found : null;
}
