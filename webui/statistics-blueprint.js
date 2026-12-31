// Compare selections, not marks: a group of parts added together is one slot.
// As in Statistics, a slot can count towards several main topics or styles.
import { FLAGS } from "./browse-questions.js";
import { detailsOf } from "./question-demands.js";
import { questionDemand } from "./statistics-demand.js";
import { aboutOf } from "./syllabus-tags.js";
import { element } from "./ui.js";

const revisionOf = item => item.checkingMarks ? null : item.displayRevision ?? item.question?.revision;
const needsParts = item => item.paths?.length || revisionOf(item) !== item.question?.revision;

async function draftCounts(items, bank, demand) {
  const ids = new Set(), revisions = new Set();
  for (const item of items) {
    const revision = revisionOf(item);
    if (!item.question || revision == null) continue;
    if (/^saved:\d+$/.test(item.key)) ids.add(Number(item.key.slice(6)));
    if (demand || needsParts(item)) revisions.add(revision);
  }
  const [tags, facts] = await Promise.allSettled([
    ids.size ? bank.examTopics([...ids]) : [],
    revisions.size ? bank.suggestionFacts([...revisions]) : null,
  ]);
  const byKey = new Map(), details = facts.value ? detailsOf(facts.value) : new Map();
  for (const tag of tags.value ?? []) {
    if (!tag.topic) continue;
    const key = "saved:" + tag.question;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push({ ...tag, topic: tag.code + " · " + tag.topic });
  }
  const types = new Map(), topics = new Map(), difficulty = new Map(), styles = new Map();
  const add = (map, name) => map.set(name, (map.get(name) ?? 0) + 1);
  for (const item of items) {
    const { question, paths = [] } = item, revision = revisionOf(item), detail = details.get(revision);
    const available = question && revision != null && (!needsParts(item) ||
      detail && paths.every(path => detail.parts.some(part => part.path === path)));
    if (!available) add(types, "Unavailable");
    else {
      const choices = needsParts(item) ? detail.parts.some(part => part.choices.length &&
        (!paths.length || !part.path || paths.some(path => part.path === path || part.path.startsWith(path + "/") || path.startsWith(part.path + "/"))))
        : question.flags & FLAGS.choices;
      add(types, choices ? "Multiple choice" : "Written");
    }
    if (!available || tags.status === "rejected" || !/^saved:\d+$/.test(item.key)) add(topics, "Unavailable");
    else {
      const names = aboutOf({ paths }, byKey.get(item.key) ?? [], "topic");
      for (const name of names.length ? names : ["Untagged"]) add(topics, name);
    }
    if (!demand) continue;
    if (!available || !detail) {
      add(difficulty, "Unavailable");
      add(styles, "Unavailable");
      continue;
    }
    const tiers = new Set(question.entries.map(entry => entry.tier));
    const result = questionDemand(detail, tiers.size === 1 ? [...tiers][0] : null, paths);
    add(difficulty, result.difficulty);
    for (const name of new Set(result.styles)) add(styles, name);
  }
  return { types, topics, difficulty, styles, errors: [tags, facts].filter(result => result.status === "rejected").map(result => result.reason.message) };
}

// Mutually exclusive types and levels share out the leftover slots by largest
// remainder. Overlapping topics and styles have independent rounded targets.
function targets(rows, total, length, overlap) {
  const result = new Map();
  const fractions = rows.map(({ name, count }) => {
    const exact = length * count / total;
    result.set(name, overlap ? Math.round(exact) : Math.floor(exact));
    return { name, remainder: exact % 1 };
  });
  if (!overlap) {
    const left = length - [...result.values()].reduce((a, b) => a + b, 0);
    for (const { name } of fractions.sort((a, b) => b.remainder - a.remainder).slice(0, left)) result.set(name, result.get(name) + 1);
  }
  return result;
}

export function blueprintView(stats, { items = [], bank, share, table, input = {} }) {
  const root = element("section", "", "statistics-blueprint");
  if (!stats.total) return element("p", "No matching questions to base a blueprint on.");
  const size = items.length, length = element("input"), controls = element("div", "", "actions");
  length.type = "number";
  length.min = length.step = "1";
  length.required = true;
  length.value = input.length || size || 40;
  const label = element("label", "Questions in the exam ");
  label.append(length);
  const summary = element("span");
  controls.append(label, summary);
  const body = element("div"), status = element("p", size ? "Reading draft selections…" : "No draft yet. The targets are a starting point.", "muted");
  status.setAttribute("role", "status");
  root.append(controls, element("p", `Based on ${stats.total.toLocaleString()} matching questions across ${stats.papers.toLocaleString()} known papers. Each matching question has equal weight. These are suggestions, not syllabus requirements. Nothing is saved.`, "muted"),
    status, body);
  let draft;
  const count = (n, total) => total ? `${n.toLocaleString()} (${share(n, total)})` : "—";
  function breakdown(title, rows, counts, overlap = false) {
    const goals = targets(rows, stats.total, input.length, overlap);
    const entries = [...rows, ...[...counts.keys()].filter(name => !goals.has(name)).map(name => ({ name, count: 0 }))];
    const lines = [];
    for (const row of entries) {
      const { name } = row, held = counts.get(name) ?? 0, aim = goals.get(name) ?? 0;
      const unknown = ["Unavailable", "Untagged", "Unknown", "Other or unknown"].includes(name);
      if (overlap && !aim && !held && !unknown) continue;
      const diff = size ? 100 * (held / size - row.count / stats.total) : 0;
      const gap = aim - held;
      const points = Math.abs(diff).toLocaleString(undefined, { maximumFractionDigits: 1 });
      const contrast = !size || unknown ? "—" : Math.abs(diff) < .05 ? "Similar" :
        element("strong", `${points} pp ${diff > 0 ? "over" : "under"}`, diff > 0 ? "blueprint-over" : "blueprint-under");
      lines.push([name, name === "Unavailable" ? "—" : count(row.count, stats.total), count(held, size), contrast,
        unknown ? "—" : String(aim), unknown || !size ? "—" : !gap ? "On target" : `${Math.abs(gap)} ${gap > 0 ? "short" : "over"}`]);
    }
    body.append(table([title, "History", "Draft", "Share vs history", "Target", "To target"], lines));
    if (entries.length > lines.length) body.append(element("p", `${entries.length - lines.length} less frequent rows round to zero and are not in the draft.`, "muted"));
  }
  function draw() {
    body.replaceChildren();
    if (!length.validity.valid || !Number.isSafeInteger(length.valueAsNumber)) {
      summary.textContent = "Enter a positive whole number.";
      return;
    }
    input.length = length.valueAsNumber;
    const left = input.length - size;
    summary.textContent = `Draft: ${size} · ${!left ? "At target length" : left > 0 ? left + " to add" : -left + " over length"}`;
    if (!draft) return;
    if (size) body.append(element("p", "Each draft entry counts once, including a selection of parts. Share differences are in percentage points (pp); short or over compares counts with the target length.", "muted"));
    breakdown("Question type", stats.types, draft.types);
    if (stats.demand) {
      body.append(element("p", "Difficulty uses examiner ratings or estimates. Unknown shares are left unallocated, not redistributed.", "muted"));
      breakdown("Difficulty", stats.demand.difficulty, draft.difficulty);
    }
    body.append(element("p", "Topics include proposed tags. Untagged does not mean a topic is absent. Topics and styles can overlap, so their targets need not sum to the exam length.", "muted"));
    breakdown("Syllabus · topic", stats.topics, draft.topics, true);
    if (stats.demand) breakdown("Question style", stats.demand.styles, draft.styles, true);
  }
  length.oninput = draw;
  draw();
  draftCounts([...items], bank, stats.demand).then(result => {
    draft = result;
    if (size) status.textContent = result.errors.length ? "Some draft evidence is unavailable. " + result.errors.join(" ") : "";
    draw();
  }).catch(error => { status.textContent = "Could not compare this draft. " + error.message; });
  return root;
}
