// Versions of one paper. A translation has the same questions, so the list shows
// each question once, in the reader's language. An IB region, time zone, option or
// booklet has its own questions: all stay listed, and the preview switches between
// them. Pure projections of stored identities, rebuilt with the question index.
import { FLAGS } from "./browse-questions.js";
import { paperKey } from "./ui.js";

const LANGUAGE_KEY = "peep:paper-language", VARIANT_KEY = "peep:paper-variants";
const stored = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const store = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} };

// "" is the original, which for a translated paper is English (schema: paper_entry).
export const languageOf = (question) => question.entries[0]?.paper[6] ?? "";
// Questions of a paper share their entries, so each paper's key is made once.
const placementKeys = { 5: new WeakMap(), 6: new WeakMap() };
function placementKey(entries, length) {
  const known = placementKeys[length];
  if (!known.has(entries)) known.set(entries, entries.length === 1 && entries[0].paper[1] != null
    ? paperKey(entries[0].paper.slice(0, length)) : "");
  return known.get(entries);
}

// The reader's languages, best first: the one last chosen, the system's, English.
function languageOrder() {
  const chosen = stored(LANGUAGE_KEY);
  const system = (navigator.languages ?? [navigator.language]).map((tag) => String(tag).split("-")[0].toLowerCase());
  return [...new Set([...(typeof chosen === "string" ? [chosen] : []), ...system.map((code) => code === "en" ? "" : code), ""])];
}
export const chooseLanguage = (language) => store(LANGUAGE_KEY, language);

// Most translated IB papers print no time zone though their English papers have one
// each. The numbers printed in the questions tell which it translates: the zones set
// different questions. Without enough evidence it stays a paper of its own.
const numbers = new WeakMap();
function numbersOf(question) {
  if (!numbers.has(question)) {
    const counts = new Map();
    for (const [number] of (question.text ?? "").matchAll(/\d+/g)) counts.set(number, (counts.get(number) ?? 0) + 1);
    numbers.set(question, counts);
  }
  return numbers.get(question);
}
// Mean share of printed numbers two papers' questions have in common, by question
// number, over questions with at least four between them; 0 for fewer than three.
export function paperLikeness(a, b) {
  let sum = 0, compared = 0;
  for (const [label, question] of a) {
    const other = b.get(label);
    if (!question || !other) continue;
    const mine = numbersOf(question), theirs = numbersOf(other);
    let shared = 0, total = 0;
    for (const number of new Set([...mine.keys(), ...theirs.keys()])) {
      const x = mine.get(number) ?? 0, y = theirs.get(number) ?? 0;
      shared += Math.min(x, y);
      total += Math.max(x, y);
    }
    if (total < 4) continue;
    sum += shared / total;
    compared++;
  }
  return compared < 3 ? 0 : sum / compared;
}
const LIKENESS = 0.2;
const zoned = /(?:^| )TZ\d$/;

// Move each unzoned translation beside the zone's paper it translates.
function placeUnzoned(papers) {
  const zones = new Map();
  for (const key of papers.keys()) {
    const paper = JSON.parse(key);
    if (paper[0] !== "IB" || !zoned.test(paper[5])) continue;
    const plain = paperKey([...paper.slice(0, 5), paper[5].replace(zoned, "")]);
    zones.set(plain, [...zones.get(plain) ?? [], key]);
  }
  for (const [plain, keys] of zones) {
    const languages = papers.get(plain);
    if (!languages || languages.has("")) continue;
    for (const [language, labels] of [...languages]) {
      const scores = keys.filter((key) => papers.get(key).has("") && !papers.get(key).has(language))
        .map((key) => [paperLikeness(labels, papers.get(key).get("")), key]).sort(([a], [b]) => b - a);
      if (!scores.length || scores[0][0] < LIKENESS || scores[1]?.[0] > scores[0][0] / 2) continue;
      papers.get(scores[0][1]).set(language, labels);
      languages.delete(language);
    }
  }
}

const translations = new WeakMap();
// The same question in each language held, English first; [] when there is one.
export const translationsOf = (question) => translations.get(question) ?? [];
// Where a question is listed: a translation with its original, whose time zone it may not print.
export const placementsOf = (question) => (translationsOf(question).find((other) => !languageOf(other)) ?? question).entries;

// Join translations and return the questions to list, one of each group. A
// question joins its translation only by a printed number that is unique in both
// papers, with the same kind of answer and no disagreement in marks; any other
// stays listed by itself.
export function listVersions(questions) {
  const papers = new Map();
  for (const question of questions) {
    translations.delete(question);
    const key = placementKey(question.entries, 6);
    if (!key) continue;
    if (!papers.has(key)) papers.set(key, new Map());
    const languages = papers.get(key), language = languageOf(question);
    if (!languages.has(language)) languages.set(language, new Map());
    const labels = languages.get(language), label = String(question.label);
    labels.set(label, labels.has(label) ? null : question);
  }
  placeUnzoned(papers);
  const order = languageOrder(), hidden = new Set();
  const rank = (question) => { const at = order.indexOf(languageOf(question)); return at < 0 ? order.length : at; };
  for (const languages of papers.values()) {
    if (languages.size < 2) continue;
    const sorted = [...languages].sort(([a], [b]) => a < b ? -1 : 1);
    const taken = new Set();
    for (const [, labels] of sorted) for (const [label, first] of labels) {
      if (!first || taken.has(first)) continue;
      const group = [first];
      for (const [language, others] of sorted) {
        const other = others.get(label);
        if (!other || taken.has(other) || group.some((member) => languageOf(member) === language)) continue;
        if (group.every((member) => sameQuestion(member, other))) group.push(other);
      }
      for (const member of group) taken.add(member);
      if (group.length < 2) continue;
      const search = group.map((member) => member.search).join(" ");
      const lead = group.reduce((best, member) => rank(member) < rank(best) ? member : best);
      for (const member of group) {
        translations.set(member, group);
        member.search = search;
        if (member !== lead) hidden.add(member);
      }
    }
  }
  return hidden.size ? questions.filter((question) => !hidden.has(question)) : questions;
}

function sameQuestion(a, b) {
  return (a.flags & FLAGS.choices) === (b.flags & FLAGS.choices) &&
    (a.marks == null || b.marks == null || a.marks === b.marks);
}

// IB papers set as several versions, by the code in their variant (paperVariant in
// whiskers/ib-identification.js): "EU", "TZ2", "EU TZ1".
const variantNames = {
  HISTX: { AF: "Africa", AM: "The Americas", AO: "Asia and Oceania", OC: "Asia and Oceania", EM: "Europe and the Middle East", EU: "Europe",
    S1: "Peacemaking", S2: "The Arab–Israeli conflict", S3: "Communism in crisis" },
  MATHEMATICS: { DM: "Discrete mathematics", SE: "Calculus", SG: "Sets, relations and groups", SP: "Statistics and probability" },
};
export function variantName([, syllabus, year, , , variant]) {
  if (!variant) return "No time zone";
  return variant.split(" ").map((code) => {
    if (syllabus === "HISTX" && code === "AF" && Number(year) >= 2017) return "Africa and the Middle East";
    if (code === "RE") return "Reading";
    return variantNames[syllabus]?.[code] ?? code.replace(/^TZ(\d)$/, "Time zone $1");
  }).join(", ");
}

// The History region of the system's time zone; a first guess until one is chosen.
// IB's own time zones are not guessed: their numbers have not meant the same areas.
const middleEast = /^Asia\/(?:Amman|Aden|Baghdad|Bahrain|Beirut|Damascus|Dubai|Gaza|Hebron|Jerusalem|Kuwait|Muscat|Qatar|Riyadh|Tehran)$/;
function systemRegions() {
  let zone = "";
  try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? ""; } catch {}
  if (middleEast.test(zone)) return ["AF", "EM"];
  return { Africa: ["AF"], America: ["AM"], Asia: ["OC", "AO"], Australia: ["OC", "AO"], Pacific: ["OC", "AO"], Europe: ["EU", "EM"] }[zone.split("/")[0]] ?? [];
}

const variantSubject = ([board, syllabus, , , component]) => paperKey([board, syllabus, component]);
export function chooseVariant(paper) {
  store(VARIANT_KEY, { ...stored(VARIANT_KEY), [variantSubject(paper)]: paper[5] });
}
// How well a paper's version suits the reader, smaller first; 2 for no preference.
export function variantRank(paper, choices = stored(VARIANT_KEY) ?? {}) {
  if (paper[0] !== "IB") return 2;
  const chosen = choices[variantSubject(paper)];
  if (chosen != null && chosen === paper[5]) return 0;
  if (chosen == null && paper[1] === "HISTX" && systemRegions().includes(paper[5]?.split(" ")[0])) return 1;
  return 2;
}

// The other versions of a question's paper in the list: [{ paper, question }] in
// variant order, each with the question of the same number, else its first.
export function variantsOf(question, listed) {
  if (question.entries[0]?.paper[0] !== "IB") return [];
  const key = placementKey(placementsOf(question), 5);
  if (!key) return [];
  const versions = new Map();
  for (const other of listed) {
    if (placementKey(placementsOf(other), 5) !== key) continue;
    const paper = placementsOf(other)[0].paper, code = paper[5] ?? "";
    const held = versions.get(code);
    if (!held) versions.set(code, { paper, question: other, exact: other.label === question.label });
    else if (!held.exact && other.label === question.label) Object.assign(held, { question: other, exact: true });
  }
  return versions.size < 2 ? [] : [...versions].sort(([a], [b]) => a < b ? -1 : 1).map(([, version]) => version);
}
