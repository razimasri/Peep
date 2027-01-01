// Building from a structure must not carry pupils' questions, audio or original
// reference pages into another paper. Keep the constraints and print style.
import { makeSingle, topicId } from "./teaching-plan.js";
import { sharesOf } from "./exam-mix.js";
import { duplicateIndex } from "./question-duplicates.js";
import { FLAGS } from "./browse-questions.js";

export function structureOf(paper, topics, title) {
  const copy = makeSingle(), step = copy.steps[0], set = step.sets[0], target = set.papers[0];
  copy.title = set.title = target.title = title;
  step.topics = structuredClone([...new Map(topics.map(topic => [topicId(topic), topic])).values()]);
  const { minutes, takes, mix, settings, excludeHistory } = paper;
  Object.assign(target, structuredClone({ minutes, takes, mix, settings, excludeHistory }));
  if (target.settings) {
    delete target.settings.audioClips;
    delete target.settings.inserts;
  }
  return copy;
}

// Use a component's known pace as a preference, never as a measurement of
// how long a student will take on one question. No per-candidate PDF reads.
export function pacePreference(contents, minutes, marks) {
  if (!minutes || !marks) return undefined;
  const target = minutes / marks, pace = new Map();
  for (const { edition, makeup } of contents.values()) {
    for (const component of makeup?.components ?? []) {
      if (component.parent != null || !component.duration || !component.marks) continue;
      const key = JSON.stringify([edition.board, edition.code, component.code]);
      if (!pace.has(key)) pace.set(key, []);
      pace.get(key).push({ first: edition.first, last: edition.last, value: component.duration / component.marks });
    }
  }
  return question => {
    const known = new Set(question.entries.flatMap(({ paper: [board, code, year, , component] }) =>
      (pace.get(JSON.stringify([board, code, component])) ?? []).filter(p => year >= p.first && (!p.last || year <= p.last)).map(p => p.value)));
    return known.size === 1 ? Math.min(1, Math.abs([...known][0] / target - 1)) : .5;
  };
}

// Reserve the scarcest slots first across all versions. Match each slot by
// marks, type and section; prefer the closest topic and difficulty profile.
export function parallelPapers({ items, sections, pools, asks, count }) {
  const used = duplicateIndex(items.map(item => item.question)), cache = new Map();
  const profile = question => {
    if (!cache.has(question)) {
      const skills = asks(question);
      const mix = ["topic", "level", "command"].map(name => sharesOf(skills, name).shares);
      if (!mix[0].size) {
        const points = [...new Set(skills.flatMap(skill => skill.main))];
        mix[0] = new Map(points.map(point => [point, 1 / points.length]));
      }
      cache.set(question, mix);
    }
    return cache.get(question);
  };
  const overlap = (a, b) => [...a].reduce((sum, [key, share]) => sum + Math.min(share, b.get(key) ?? 0), 0);
  const slots = items.map(({ question, paths, marks }, index) => {
    const target = profile({ ...question, paths, marks }), choice = question.flags & FLAGS.choices;
    // offersFor already removed matches to the original. Check the growing
    // set again only when selecting, not for every candidate in every slot.
    const ranked = pools[sections[index]].filter(other => other.marks === marks &&
      (other.flags & FLAGS.choices) === choice && !other.plan.outside?.length).map(other => {
        const mix = profile(other);
        const [topic, level, command] = target.map((shares, i) => overlap(shares, mix[i]));
        return { question: other, topic, level, score: 4 * topic + 3 * level + command };
      }).filter(match => !target[0].size || match.topic > 0).sort((a, b) => b.score - a.score);
    return { index, ranked };
  }).sort((a, b) => a.ranked.length - b.ranked.length);
  const versions = Array.from({ length: count }, () => []);
  for (const { index, ranked } of slots) for (const version of versions) {
    const match = ranked.find(({ question }) => !used.has(question));
    if (!match) return { missing: index + 1 };
    version[index] = match;
    used.add(match.question);
  }
  return { versions };
}
