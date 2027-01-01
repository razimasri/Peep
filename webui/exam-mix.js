// The make-up aimed for in a paper of a scheme of work: which share of its marks
// goes to each assessment objective, topic, command term and level of difficulty.
// It starts from the syllabus's own weightings where it sets them and from recent
// papers otherwise; a teacher's changes are kept with the paper. Pure: no DOM.
//
// mix   { objective, topic, command, level }, each { aims: { key: percent }, follow }
//       and absent where nothing was changed. aims: only what the teacher set.

export const DIMENSIONS = { objective: "Assessment objectives", topic: "Topics", command: "Command terms", level: "Difficulty" };
export const FOLLOW = { 0: "Ignore", 1: "Follow", 3: "Follow closely" };

export function cleanMix(mix) {
  const clean = {};
  for (const name of Object.keys(DIMENSIONS)) {
    const given = mix?.[name];
    if (!given || typeof given !== "object") continue;
    const aims = Object.fromEntries(Object.entries(given.aims ?? {}).filter(([, value]) => Number.isFinite(value) && value >= 0 && value <= 100).slice(0, 200));
    const follow = Object.hasOwn(FOLLOW, given.follow) ? Number(given.follow) : 1;
    if (Object.keys(aims).length || follow !== 1) clean[name] = { aims, follow };
  }
  return Object.keys(clean).length ? clean : null;
}

// The share aimed for of each key, adding up to 1. usual: key → its usual share.
// What the teacher set stands, and the rest keep their proportions in what is left.
export function aimsOf(usual, own = {}) {
  const set = Object.entries(own).map(([key, percent]) => [key, percent / 100]), given = set.reduce((sum, [, share]) => sum + share, 0);
  const rest = [...usual].filter(([key]) => !Object.hasOwn(own, key)), left = rest.reduce((sum, [, share]) => sum + share, 0), room = Math.max(0, 1 - given);
  const aims = new Map([...rest.map(([key, share]) => [key, left ? share / left * room : 0]), ...set]);
  const total = [...aims.values()].reduce((sum, share) => sum + share, 0);
  return total ? new Map([...aims].map(([key, share]) => [key, share / total])) : new Map();
}

// The keys that one skill (question-choice.js skillsOf) has in a dimension.
export const keysOf = (skill, name) => name === "objective" ? skill.objectives ?? [] : name === "topic" ? skill.groups ?? []
  : skill[name] ? [skill[name]] : [];
// The share of the marks of these skills on each key, of those known.
export function sharesOf(skills, name) {
  const held = new Map();
  let known = 0, marks = 0;
  for (const skill of skills) {
    const keys = keysOf(skill, name);
    marks += skill.marks;
    if (!keys.length) continue;
    known += skill.marks;
    for (const key of keys) held.set(key, (held.get(key) ?? 0) + skill.marks / keys.length);
  }
  return { shares: new Map([...held].map(([key, value]) => [key, value / known])), known, marks };
}
// Several shares as one, each [shares, weight].
export function blend(list) {
  const total = list.reduce((sum, [, weight]) => sum + weight, 0), all = new Map();
  for (const [shares, weight] of list) for (const [key, share] of shares) all.set(key, (all.get(key) ?? 0) + share * weight / total);
  return all;
}

// Which of these topics, { id, code, key }, a point such as "0654 P1.2.11" is
// under: the nearest, as its id, or null.
export function groupFinder(groups) {
  const holds = (key, point) => point === key || point.startsWith(key) && (point[key.length] === "." || /\p{L}$/u.test(key) && /\d/.test(point[key.length]));
  const longest = [...groups].sort((a, b) => b.key.length - a.key.length);
  return address => { const at = address.indexOf(" "), code = address.slice(0, at), point = address.slice(at + 1);
    return longest.find(group => group.code === code && holds(group.key, point))?.id ?? null; };
}

// Move one topic slider. Keep the ratios of the others, using their usual
// shares when moving back from 100%. Largest remainders keep integer aims exact.
export function redistribute(shares, usual, key, value) {
  const others = [...usual.keys()].filter(other => other !== key);
  const total = map => others.reduce((sum, other) => sum + (map.get(other) ?? 0), 0);
  const from = total(shares) ? shares : usual, weight = total(from);
  const aims = { [key]: value };
  let left = 100 - value;
  const ranked = others.map(other => {
    const exact = (100 - value) * (weight ? (from.get(other) ?? 0) / weight : 1 / others.length);
    aims[other] = Math.floor(exact);
    left -= aims[other];
    return [other, exact % 1];
  });
  for (const [other] of ranked.sort((a, b) => b[1] - a[1]).slice(0, left)) aims[other]++;
  return aims;
}
