// What each marked part of a question asks for: its command term and how
// demanding it is: as an examiner report says candidates found it, or else an
// estimate by rule from its words and marks. Pure: no DOM, no database.
import { difficultyEvidence, measuredDifficulty, rateDifficulty } from "./question-difficulty.js";

export const LEVELS = ["easy", "medium", "hard"];
// Command terms by what they usually ask for: recall, use, or reasoning.
const TERMS = {
  easy: ["state", "name", "give", "identify", "define", "list", "label", "circle", "tick", "underline", "write", "complete", "match", "put", "add"],
  medium: ["describe", "calculate", "determine", "work out", "find", "estimate", "measure", "show", "outline", "compare", "draw", "sketch", "plot", "construct", "balance", "convert", "record", "place"],
  hard: ["explain", "suggest", "deduce", "predict", "evaluate", "discuss", "justify", "analyse", "comment", "contrast", "plan", "design"],
};
const LEVEL = new Map(Object.entries(TERMS).flatMap(([level, terms]) => terms.map(term => [term, level])));
const terms = [...LEVEL.keys()].sort((a, b) => b.length - a.length).join("|");
const FIRST = new RegExp(`^(${terms})\\b`, "i"), LED = new RegExp(`(?:,\\s+|^(?:use|using)\\b[^?!]*?\\sto\\s+|^(?:on|in|using|from)\\s+(?:the\\s+)?(?:Fig\\.|Table)\\s*[\\d.]+,?\\s+)(${terms})\\b`, "i");

// The first instruction in the words, in lower case, or null.
export function commandOf(words) {
  for (const sentence of (words ?? "").split(/(?<=[.?!:;])(?<!\bFigs?\.)\s+|\n+/).map(each => each.trim().replace(/^\([a-z]+\)\s*/i, ""))) {
    const found = sentence.match(FIRST) ?? sentence.match(LED);
    if (found) return found[1].toLowerCase();
  }
  return null;
}
export function levelOf(command, marks) {
  const level = LEVEL.get(command) ?? null;
  if (/^(calculate|determine|work out|find)$/.test(command) && marks >= 3) return "hard";
  if (level === "easy" && marks >= 3) return "medium";
  return level === "hard" && marks === 1 ? "medium" : level;
}

// detail: a question as readQuestion or detailsOf gives it. Returns [{ path,
// marks (null: not printed), command, level }] for its lowest marked parts, or one
// entry for a multiple-choice question. paths: only what is in these parts ([]: all).
export function demandsOf(detail, tier, paths = []) {
  const parts = [];
  (function walk(list) { for (const part of list ?? []) { parts.push(part); walk(part.parts); } })(detail?.parts);
  if (parts.some(part => part.choices?.length)) {
    const { rating } = rateDifficulty(difficultyEvidence(detail, tier));
    return [{ path: "", marks: null, command: null, level: LEVELS.includes(rating) ? rating : null }];
  }
  const marked = parts.filter(({ marks }) => marks != null);
  const own = detail?.performance?.find(row => row.teacher);
  if (!marked.length && own) return [{ path: "", marks: null, command: null, level: own.rating }];
  return marked.filter(({ path }) => !marked.some(other => other.path !== path && (!path || other.path.startsWith(path + "/"))) &&
    (!paths.length || paths.some(each => path === each || path.startsWith(each + "/")))).map(({ path, marks }) => {
    // With the parts below it that have no marks of their own.
    const blocks = parts.filter(part => part.path === path || !path || part.path?.startsWith(path + "/")).flatMap(part => part.blocks ?? []);
    const command = commandOf(blocks.filter(({ kind }) => kind === "text").map(({ runs }) => (runs ?? []).map(run => run.text ?? run.latex ?? "").join("")).join("\n"));
    return { path, marks, command, level: measuredDifficulty(detail.performance, path)?.rating ?? levelOf(command, marks) };
  });
}

// What demandsOf reads, for many questions at once, from the library worker's
// suggestionFacts: revision → { parts, performance }, each part on its own.
export function detailsOf({ parts, blocks, performance = [] }) {
  const details = new Map(), found = new Map();
  for (const [id, revision, path, marks] of parts) {
    const part = { path, marks, blocks: [], choices: [], parts: [] };
    found.set(id, part);
    if (!details.has(revision)) details.set(revision, { parts: [] });
    details.get(revision).parts.push(part);
  }
  for (const [id, choice, label, kind, text] of blocks) {
    const part = found.get(id), block = { kind, runs: [{ text: text ?? "" }] };
    if (choice == null) { part.blocks.push(block); continue; }
    let option = part.choices.find(each => each.id === choice);
    if (!option) part.choices.push(option = { id: choice, label: label ?? "", blocks: [] });
    option.blocks.push(block);
  }
  for (const [revision, said] of performance) if (details.has(revision)) details.get(revision).performance = said;
  return details;
}
