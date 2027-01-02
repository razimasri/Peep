// Optional analysis, with one vote per matching question, not one per mark.
// Hold question text and answer links for only the current batch.
import { detailsOf, demandsOf } from "./question-demands.js";
import { difficultyEvidence, measuredDifficulty, numericTask } from "./question-difficulty.js";
import { rows } from "./question-rows.js";
import { suggestionFacts } from "./scheme-questions.js";
import { tasksOf } from "./question-tasks.js";

const levels = ["Easy", "Medium", "Hard", "Mixed", "Unknown"];
const forms = ["Calculation or reading a value", "Definition", "Explanation", "Diagram", "Data interpretation", "Other or unknown"];
const empty = names => Object.fromEntries(names.map(name => [name, 0]));
const counts = totals => Object.entries(totals).map(([name, count]) => ({ name, count }));

// Signs of a task, not claims about how it must be solved. Read the stem
// and shared prompts, not words that happen to be in a choice of answers.
function stylesOf(detail, paths, asks) {
  const blocks = [], selected = [];
  let drawn = false;
  function visit(parts) {
    for (const part of parts ?? []) {
      const path = part.path;
      if (!paths.length || !path || paths.some(p => p === path || p.startsWith(path + "/") || path.startsWith(p + "/"))) {
        selected.push({ ...part, parts: [] });
        blocks.push(...(part.blocks ?? []));
        drawn ||= part.choices?.some(c => c.blocks?.some(b => b.kind === "figure"));
      }
      visit(part.parts);
    }
  }
  visit(detail?.parts);
  const stem = blocks.filter(b => b.kind === "text").map(b => (b.runs ?? []).map(run => run.text ?? "").join("")).join("\n");
  const commands = new Set(asks.map(a => a.command));
  const styles = [];
  if (selected.some(part => part.choices?.length) && numericTask(difficultyEvidence({ parts: selected })) ||
      commands.has("calculate") || commands.has("work out") || /\b(?:calculate|work out|show your working|perform a calculation)\b/i.test(stem)) styles.push("Calculation or reading a value");
  if (commands.has("define") || /\b(?:define|definition of|what is meant by|what does .{1,60} mean|give the meaning of)\b/i.test(stem)) styles.push("Definition");
  if (commands.has("explain") || /\b(?:explain|why|which .{0,32}explains|give (?:a |one |two )?reasons? for)\b/i.test(stem)) styles.push("Explanation");
  if (drawn || blocks.some(b => b.kind === "figure") || /\b(?:diagram|sketch|draw a labelled)\b/i.test(stem)) styles.push("Diagram");
  if (blocks.some(b => b.kind === "graph") || /\b(?:(?:using|use|from|interpret|read|according to) (?:the |these )?(?:data|results|graph|table|chart|fig\.)|trend|correlation|which row)\b/i.test(stem))
    styles.push("Data interpretation");
  return styles.length ? styles : ["Other or unknown"];
}

// Also used to compare a draft's selected parts with the same population.
export function questionDemand(detail, tier, paths = []) {
  const asks = demandsOf(detail, tier, paths);
  const found = new Set(asks.map(a => a.level ?? "unknown"));
  const value = found.size > 1 ? "mixed" : asks[0]?.level ?? "unknown";
  const sources = new Set(asks.filter(a => a.level).map(a =>
    measuredDifficulty(detail.performance, a.path) ? "reported" : "estimated"));
  const source = detail?.performance?.some(p => p.teacher) ? "teacher"
    : sources.size > 1 || (found.size > 1 && found.has("unknown")) ? "mixed" : [...sources][0] ?? "unrated";
  return { difficulty: value[0].toUpperCase() + value.slice(1), source, styles: stylesOf(detail, paths, asks) };
}

// Only use a single, consistent answer letter actually present among the
// options of this revision. Do not infer a key from the percentages.
function linkedKeys(db, revisions) {
  const keys = new Map();
  if (revisions.length) for (const [revision, answer] of rows(db, `SELECT p.revision_id, trim(m.answer_text)
    FROM question_part p JOIN part_mark_entry l ON l.part_id=p.id JOIN mark_entry m ON m.id=l.entry_id
    WHERE p.revision_id IN (SELECT value FROM json_each(?)) AND l.review_state IN ('approved','proposed')
    GROUP BY p.revision_id HAVING count(DISTINCT coalesce(trim(m.answer_text),''))=1`, [JSON.stringify(revisions)]))
    if (/^[A-H]$/.test(answer)) keys.set(revision, answer);
  return keys;
}

export function createDemand(db, history) {
  const tasks = { written: 0, readable: 0, counts: {} };
  const topics = new Map(), difficulty = empty(levels), styles = empty(forms);
  const sources = empty(["teacher", "reported", "estimated", "mixed", "unrated"]);
  const choices = { total: 0, reported: 0, matched: 0, wrong: 0, excluded: 0, letters: {}, top: [] };
  const tiered = rows(db, "PRAGMA table_info(paper_entry)").some(row => row[1] === "tier");
  let total = 0;
  function batch(questions) {
    const revisions = questions.map(q => q.revision).filter(Number.isSafeInteger);
    const details = detailsOf(suggestionFacts(db, { revisions }));
    const tiers = new Map();
    if (tiered) for (const [paper, tier] of rows(db, `SELECT paper_id, tier FROM paper_entry
      WHERE paper_id IN (SELECT value FROM json_each(?)) GROUP BY paper_id HAVING count(DISTINCT coalesce(tier,''))=1`,
      [JSON.stringify([...new Set(questions.map(q => q.paper))])])) tiers.set(paper, tier);
    const options = new Map();
    for (const { choice, revision } of questions) {
      if (!choice) continue;
      const reports = details.get(revision)?.performance?.filter(p => !p.path && p.measure === "option");
      if (reports?.length) options.set(revision, reports);
    }
    const keys = linkedKeys(db, [...options.keys()]);
    for (const { id, revision, paper, choice, names } of questions) {
      const detail = details.get(revision), graded = questionDemand(detail, tiers.get(paper));
      if (!choice) {
        tasks.written++;
        if (detail?.parts.some(part => part.blocks.some(b => b.kind === "text" && b.runs.some(run => run.text?.trim())))) {
          tasks.readable++;
          const instructions = tasksOf(detail), found = new Set(instructions.map(task => task.type));
          if (instructions.some(t => t.type === "plan" && t.marks === 7)) found.add("plan7");
          for (const key of found) tasks.counts[key] = (tasks.counts[key] ?? 0) + 1;
          history.recordTasks(paper, found);
        }
      }
      const examiner = graded.source === "teacher"
        ? questionDemand({ ...detail, performance: detail.performance.filter(p => !p.teacher) }, tiers.get(paper)) : graded;
      total++;
      difficulty[graded.difficulty]++;
      sources[graded.source]++;
      for (const style of graded.styles) styles[style]++;
      for (const name of names.length ? names : ["Untagged"]) {
        if (!topics.has(name)) topics.set(name, { name, count: 0, levels: empty(levels), reported: empty(levels) });
        const topic = topics.get(name);
        topic.count++;
        topic.levels[graded.difficulty]++;
        if (examiner.source === "reported") topic.reported[examiner.difficulty]++;
      }
      if (!choice) continue;
      choices.total++;
      if (!options.has(revision)) continue;
      choices.reported++;
      const key = keys.get(revision), parts = detail.parts.filter(p => p.choices.length);
      if (!key || parts.length !== 1) continue;
      const labels = new Set(parts[0].choices.map(c => c.label.trim()));
      if (!labels.has(key)) continue;
      choices.matched++;
      let wrong = false;
      for (const { option, percent, bound, document } of options.get(revision)) {
        if (option === key) continue;
        if (!/^[A-H]$/.test(option) || !labels.has(option) || bound !== "exact") { choices.excluded++; continue; }
        const letter = choices.letters[option] ??= { count: 0, sum: 0 };
        letter.count++;
        letter.sum += percent;
        wrong = true;
        choices.top.push({ id, option, key, percent, document });
      }
      if (wrong) choices.wrong++;
    }
    choices.top.sort((a, b) => b.percent - a.percent || a.id - b.id || a.option.localeCompare(b.option));
    choices.top.length = Math.min(20, choices.top.length);
  }
  function finish() {
    if (choices.top.length) {
      const refs = new Map(rows(db, `SELECT q.id, p.document_id, p.option_label, q.printed_label, p.report_label, d.original_filename, p.page
        FROM question q JOIN question_performance p ON p.question_id=q.id JOIN document d ON d.id=p.document_id
        WHERE q.id IN (SELECT value FROM json_each(?)) AND p.part_path='' AND p.measure='option'`,
        [JSON.stringify(choices.top.map(row => row.id))]).map(([id, doc, option, label, paper, file, page]) =>
        [[id, doc, option].join(":"), { label, paper, file, page }]));
      for (const row of choices.top) Object.assign(row, refs.get([row.id, row.document, row.option].join(":")));
    }
    return { total, difficulty: counts(difficulty), styles: counts(styles), sources, topics: [...topics.values()], choices,
      tasks: { ...tasks, papers: history.taskPapers() } };
  }
  return { batch, finish };
}
