// A first difficulty rating for one multiple-choice question: easy, medium,
// hard or unknown, always with the reasons it rests on. Pure: no DOM, no
// database, no AI. It reads only what the library already records, so it
// describes what a question asks a student to do, not how students performed.
// What an examiner report says of the results (measuredDifficulty) outranks it,
// and the teacher's own judgement both.

// Evidence the roadmap names that Peep cannot read yet. Shown beside ratings
// so that a missing reason is not mistaken for an easy question.
export const NOT_ASSESSED = ["number of steps", "unfamiliar context"];

export const RATINGS = ["easy", "medium", "hard", "unknown"];

const blockText = block => (block.runs ?? []).map(run => run.text ?? run.latex ?? "").join("").trim();
const NUMBER = /^[−–+-]?\s*\d[\d\s.,]*(?:\s*[×x]\s*10\s*[−–-]?\s*\d+)?\s*(?:%|°\s?[CF]?|[a-zA-ZµμΩ]{1,4}(?:\s?[/⁄]\s?[a-zA-Z]{1,4}[²³]?|[²³])?)?$/;
const NEGATIVE = /\b(?:not|never|incorrect|incorrectly|false|except|cannot)\b/i;
// "Which statement is correct?" is the ordinary form; only several at once count.
const STATEMENTS = /\bwhich (?:of the )?(?:statements|two|three)\b|\bhow many (?:of the )?statements\b/i;
const COMBINED = /^(?:\d(?:\s*,\s*\d)*\s*(?:and|or)\s*\d|\d only|[A-Z] and [A-Z]|(?:both|all|none)\b.*)$/i;

// What examiner reports say of a part, from question_performance rows: its own,
// else that of the part it is in. null: nothing is said.
export function measuredDifficulty(performance, path = "") {
  // The teacher's whole-question override also applies to its marked parts.
  const own = performance?.find(row => row.teacher);
  if (own) return own;
  for (let at = path; ; at = at.slice(0, Math.max(0, at.lastIndexOf("/")))) {
    const said = (performance ?? []).filter(each => each.path === at), rating = said.find(({ measure }) => measure === "rating");
    // A verdict on a whole question does not say which of its parts it is about.
    if (rating) return { rating: rating.rating, quote: rating.quote, by: rating.by, percent: said.find(({ measure }) => measure === "correct")?.percent ?? null };
    if (!at.includes("/")) return null;
  }
}

// What rateDifficulty reads, from a question as the library worker returns it
// (question-rows.js readQuestion) and its paper's recorded tier.
export function difficultyEvidence(detail, tier) {
  const parts = [];
  (function walk(list) { for (const part of list ?? []) { parts.push(part); walk(part.parts); } })(detail?.parts);
  const answered = parts.filter(part => part.choices?.length);
  const part = answered[0];
  const blocks = parts.flatMap(each => each.blocks ?? []);
  // The option letter is recorded as a block of its own beside the option's content.
  const options = (part?.choices ?? []).map(choice => choice.blocks.map(blockText)
    .filter((text, index, all) => !(all.length > 1 && text === choice.label.trim())).join(" ").trim());
  return {
    measured: measuredDifficulty(detail?.performance),
    singleChoice: answered.length === 1,
    tier: tier ?? null,
    stem: blocks.filter(block => block.kind === "text" || block.kind === "equation").map(blockText).filter(Boolean),
    options,
    pictureOptions: (part?.choices ?? []).some(choice => choice.blocks.some(block => block.kind === "figure" || block.kind === "graph")),
    figure: blocks.some(block => block.kind === "figure"),
    graph: blocks.some(block => block.kind === "graph"),
    table: blocks.some(block => block.kind === "table"),
  };
}

// Numeric choices can also mean reading a value from a figure.
export function numericTask({ stem, options }) {
  return options.length >= 2 && options.every(option => NUMBER.test(option)) && /\d/.test(stem.join(" "));
}

// Returns { rating, reasons, demands }. reasons are sentences for a teacher;
// demands counts the things the question asks beyond recalling one fact.
export function rateDifficulty(evidence) {
  if (evidence?.measured?.teacher) return { rating: evidence.measured.rating, demands: null,
    reasons: [`Teacher: ${evidence.measured.quote}`] };
  if (evidence?.singleChoice && evidence.measured) return { rating: evidence.measured.rating, demands: null,
    reasons: [`Examiner report: “${evidence.measured.quote}”`] };
  if (!evidence?.singleChoice) return unknown("Not read as one multiple-choice question.");
  const stem = evidence.stem.join(" ");
  if (!stem && !evidence.figure) return unknown("No question wording is recorded.");
  if (evidence.options.length < 2) return unknown("Fewer than two answer options are recorded.");

  const demands = [];
  if (/\bcalculate\b/i.test(stem) || numericTask(evidence))
    demands.push("Calculation or reading off a value: the question gives numbers and every option is a number.");
  if (evidence.graph) demands.push("A graph to read.");
  else if (evidence.figure) demands.push("A diagram to read.");
  if (evidence.pictureOptions) demands.push("The options are diagrams or graphs to compare.");
  if (evidence.table) demands.push(/\bwhich row\b/i.test(stem)
    ? "Each option is a row of a table, so several facts must all be right."
    : "A table to read.");
  if (NEGATIVE.test(stem)) demands.push(`Negative wording (“${stem.match(NEGATIVE)[0].toLowerCase()}”).`);
  if (STATEMENTS.test(stem) || evidence.options.filter(option => COMBINED.test(option)).length >= 2)
    demands.push("Several statements or items to judge together.");

  const tier = evidence.tier === "core" ? "Core" : evidence.tier === "extended" ? "Extended" : null;
  const count = demands.length;
  // An Extended paper examines Supplement content, so it starts one step up.
  const rating = tier === "Extended" ? (count >= 2 ? "hard" : "medium")
    : count === 0 ? "easy" : count <= 2 ? "medium" : "hard";
  const reasons = [
    tier ? `${tier} paper.` : "Core or Extended is not recorded for this paper: rated as a Core question.",
    ...(count ? demands : ["Plain recall: no calculation, diagram, table, negative or multi-statement wording found."]),
  ];
  return { rating, reasons, demands: count };
}

function unknown(reason) {
  return { rating: "unknown", reasons: [reason], demands: null };
}
