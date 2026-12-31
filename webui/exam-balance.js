// What the exam in the timeline is made of: source syllabus, Core or Extended,
// the spread of correct answers, repeated questions, and what is unknown.
// Facts come from the open library only; nothing is saved.
import { LEVELS, demandsOf } from "./question-demands.js";
import { TAUGHT } from "./teaching-plan.js";
import { element, syllabusLabel } from "./ui.js";

// Difficulty is rated by question-difficulty.js when the library has it. The
// balance works without it and says so, so each can ship alone.
const rater = import("./question-difficulty.js").catch(() => null);

const TIERS = { core: "Core", extended: "Extended", shared: "Core and Extended" };
const UNKNOWN = "Unknown";
const wording = text => (text ?? "").toLocaleLowerCase().replace(/\s+/g, " ").trim();

function tally(values, order = []) {
  const counts = new Map(order.map(key => [key, 0]));
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].filter(([key, count]) => count || (order.includes(key) && key !== UNKNOWN));
}

// The answer letter of a multiple-choice item, from its linked mark-scheme entries.
function answerLetter(item, detail) {
  if (!detail) return null;
  const answers = (detail.answers ?? []).filter(answer => !item.paths.length ||
    item.paths.some(path => answer.part === path || answer.part?.startsWith(path + "/")));
  const letters = new Set(answers.map(answer => (answer.text ?? "").trim()));
  const [letter] = letters;
  return letters.size === 1 && /^[A-H]$/.test(letter) ? letter : null;
}

// Pure. items: the exam's entries in order; details: Map of revision to the
// question as readQuestion returns it (missing while loading or unavailable);
// difficulty: the question-difficulty.js module or null.
export function examBalance(items, details, difficulty) {
  const rows = items.map((item, index) => {
    const question = item.question;
    const detail = question && details.get(question.revision);
    const entries = question?.entries ?? [];
    const tiers = [...new Set(entries.map(entry => TIERS[entry.tier]).filter(Boolean))];
    const tier = tiers.length === 1 ? tiers[0] : tiers.length ? TIERS.shared : UNKNOWN;
    const rated = detail && difficulty
      ? difficulty.rateDifficulty(difficulty.difficultyEvidence(detail, tiers.length === 1 ? entries.find(entry => TIERS[entry.tier])?.tier : null))
      : null;
    // By marks: a multiple-choice question counts whole.
    const asks = detail ? demandsOf(detail, tiers.length === 1 ? entries.find(entry => TIERS[entry.tier])?.tier : null, item.paths).map(each => ({ ...each, marks: each.marks ?? item.marks ?? 1 })) : [];
    const written = asks.some(({ path }) => path), levels = LEVELS.map(level => [level, asks.reduce((sum, each) => sum + (each.level === level ? each.marks : 0), 0)]).filter(([, marks]) => marks);
    return {
      number: index + 1, source: item.source,
      syllabus: entries.length ? [...new Set(entries.map(entry => syllabusLabel(entry.paper[0], entry.paper[1], entry.title)))].join(" / ") : UNKNOWN,
      tier, answer: answerLetter(item, detail) ?? UNKNOWN,
      difficulty: written ? levels.map(([level, marks]) => `${level[0].toUpperCase() + level.slice(1)} ${marks}`).join(" · ") || UNKNOWN : rated ? rated.rating[0].toUpperCase() + rated.rating.slice(1) : UNKNOWN,
      reasons: written ? [] : rated?.reasons ?? [], asks,
      key: item.key, text: item.paths.length ? "" : wording(question?.text),
    };
  });
  // The same question twice, or the same wording from two papers (a question
  // set in both the Core and the Extended paper, or a twin syllabus).
  const repeats = [];
  const seen = new Map();
  for (const row of rows) {
    for (const mark of [row.key, row.text.length >= 20 ? "text:" + row.text : null]) {
      if (!mark) continue;
      const first = seen.get(mark);
      if (!first) seen.set(mark, row);
      else if (!repeats.some(([a, b]) => a === first && b === row)) repeats.push([first, row]);
    }
  }
  return { rows, repeats };
}

// What an item is about: the values of `name` (subject, topic or objective) in the
// tags of the parts taken, or in those of the whole question where they have none.
// The tags that say what it is chiefly about count; without any, the surest one.
export function aboutOf(item, tags, name) {
  const given = tags.filter(tag => tag[name]), whole = given.filter(({ part }) => !part);
  const own = item.paths.length ? given.filter(({ part }) => part && item.paths.some(path => part === path || part.startsWith(path + "/") || path.startsWith(part + "/"))) : given;
  const from = own.length ? own : whole, chief = from.filter(({ relation }) => relation === "primary");
  const chosen = chief.length ? chief : [...from].sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0)).slice(0, 1);
  return [...new Set(chosen.map(tag => tag[name]))];
}

function line(list, name, counts, note) {
  list.append(element("dt", name));
  const value = element("dd", counts.map(([key, count]) => `${key} ${count}`).join(" · "));
  if (note) value.append(element("span", (counts.length ? " " : "") + note, counts.length ? "muted" : ""));
  list.append(value);
}

// host: an empty <details>. read(revision) resolves to a question's content, and
// topics(ids) to what the syllabus tags of these questions say (examTopics).
export function createBalance(host, { read, topics }) {
  const summary = element("summary", "Balance");
  const body = element("div", "", "exam-balance-body");
  host.classList.add("exam-balance");
  host.replaceChildren(summary, body);
  const details = new Map(), failed = new Set(), about = new Map();
  let items = [], run = 0, shown = null;

  async function draw() {
    if (!host.open) return;
    const current = ++run;
    if (items.some(item => item.checkingMarks)) {
      summary.textContent = "Balance";
      return body.replaceChildren(element("p", "Checking saved revisions…", "muted"));
    }
    const difficulty = await rater;
    if (current !== run) return;
    const missing = [...new Set(items.map(item => item.question?.revision).filter(revision =>
      revision != null && !details.has(revision) && !failed.has(revision)))];
    if (missing.length) {
      body.replaceChildren(element("p", `Reading ${missing.length} question${missing.length === 1 ? "" : "s"}…`, "muted"));
      await Promise.all(missing.map(revision => read(revision).then(detail => details.set(revision, detail), () => failed.add(revision))));
    }
    const untold = [...new Set(items.filter(item => item.question && !about.has(item.key)).map(({ key }) => key))].filter(key => /^saved:\d+$/.test(key));
    if (untold.length) {
      const found = await Promise.resolve(topics(untold.map(key => Number(key.slice(6))))).catch(() => null);
      if (current !== run) return;
      if (found) for (const key of untold) about.set(key, found.filter(({ question }) => "saved:" + question === key));
    }
    if (current !== run) return;
    if (!items.length) return body.replaceChildren(element("p", "Add questions to see the balance.", "muted"));

    const { rows, repeats } = examBalance(items, details, difficulty);
    const list = element("dl", "", "exam-balance-facts");
    line(list, "Source syllabus", tally(rows.map(row => row.syllabus)));
    line(list, "Core or Extended", tally(rows.map(row => row.tier), ["Core", "Extended", UNKNOWN]));
    const letters = ["A", "B", "C", "D"];
    line(list, "Correct answers", tally(rows.map(row => row.answer), [...letters, UNKNOWN]),
      `In order: ${rows.map(row => row.answer === UNKNOWN ? "?" : row.answer).join(" ")}. From linked mark schemes; check each against its original.`);
    line(list, "Repeated questions", [], repeats.map(([a, b]) =>
      `Q${a.number} and Q${b.number}${a.key === b.key ? " (same question)" : " (same wording)"}`).join(" · ") || "None found.");
    // Marks by command term and by level, which question-demands.js reads for written parts too.
    const asked = rows.flatMap(row => row.asks), sum = (of, order) => tally(asked.flatMap(each => Array(each.marks).fill(of(each))), order).filter(([, count]) => count);
    const word = text => text ? text[0].toUpperCase() + text.slice(1) : UNKNOWN;
    line(list, "Command terms", sum(({ command }) => command ? word(command) : null, []).filter(([key]) => key !== null).sort((a, b) => b[1] - a[1]), "In marks. Multiple choice has none.");
    line(list, "Difficulty", sum(({ level }) => word(level), [...LEVELS.map(word), UNKNOWN]), "In marks. From examiner reports where a question is tagged, otherwise an estimate from the wording and marks" + (difficulty ? `; not read: ${difficulty.NOT_ASSESSED.join(", ")}.` : "."));
    // Known for a paper of a scheme of work, which says what has been taught.
    const plans = items.map(item => item.question?.plan?.on(item.paths)).filter(Boolean);
    if (plans.length) line(list, "Taught by then", tally(plans.map(plan => TAUGHT[plan.taught]), Object.values(TAUGHT)).filter(([, count]) => count), "From proposed syllabus tags.");
    // From the syllabus tags: each question under what it is chiefly about.
    const told = name => items.map(item => aboutOf(item, about.get(item.key) ?? [], name)), topicsOf = told("topic");
    const spread = values => { const counts = tally(values.flat()), none = values.filter(each => !each.length).length;
      return [...counts.sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true })), ...none ? [["Untagged", none]] : []]; };
    const subjects = told("subject"), objectives = told("objective"), tagged = "In questions, from syllabus tags, most not yet checked by a person.";
    if (subjects.some(each => each.length)) line(list, "Subjects", spread(subjects));
    line(list, "Topics", topicsOf.some(each => each.length) ? spread(topicsOf) : [], topicsOf.some(each => each.length) ? tagged + " A question chiefly about two topics counts in both." : "None of these questions has syllabus tags yet.");
    if (objectives.some(each => each.length)) line(list, "Assessment objectives", spread(objectives));

    const table = element("table", "", "exam-balance-table");
    const head = table.createTHead().insertRow();
    for (const name of ["", "Source", "Syllabus", "Topic", "Core or Extended", "Answer", "Difficulty"]) head.append(element("th", name));
    const tbody = table.createTBody();
    for (const [index, row] of rows.entries()) {
      const tr = tbody.insertRow();
      for (const value of [`Q${row.number}`, row.source, row.syllabus, topicsOf[index].join(" · ") || UNKNOWN, row.tier, row.answer, row.difficulty]) {
        const cell = tr.insertCell();
        cell.textContent = value;
        if (value === UNKNOWN) cell.className = "exam-balance-unknown";
      }
      if (row.reasons.length) tr.lastChild.append(element("span", " " + row.reasons.join(" "), "muted"));
    }
    const unknown = rows.filter(row => [row.syllabus, row.tier, row.answer].includes(UNKNOWN) ||
      (difficulty && row.difficulty === UNKNOWN)).length;
    summary.textContent = `Balance · ${rows.length} question${rows.length === 1 ? "" : "s"}` +
      (repeats.length ? ` · ${repeats.length} repeated` : "") + (unknown ? ` · ${unknown} with unknowns` : "");
    body.replaceChildren(list, table);
  }

  host.addEventListener("toggle", () => {
    // Tags may have been reviewed since.
    about.clear();
    void draw();
  });
  return {
    update(list) {
      // Redrawn only for a changed exam, so reading the panel is not interrupted.
      const next = JSON.stringify(list.map(item => [item.id, item.displayRevision, item.checkingMarks, item.marks, item.question?.plan?.taught]));
      if (next === shown) return;
      shown = next;
      items = list.map(item => !item.question || item.question.revision === item.displayRevision ? item
        : { ...item, question: { ...item.question, revision: item.displayRevision } });
      if (!host.open) summary.textContent = "Balance";
      void draw();
    },
    clear() {
      details.clear();
      about.clear();
      failed.clear();
      shown = null;
    },
  };
}
