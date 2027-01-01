// Assess the same selected branches and revision as the rendered copy. Keep
// the findings, not a second copy of every reading, while the preview is open.
import { missingAnswers, partNames } from "./exam-parts.js";
import { examDuplicates } from "./question-duplicates.js";
import { questionMarks } from "./question-summary.js";

const known = value => Number.isFinite(value) && value >= 0;
const questions = numbers => numbers.map(n => "Q" + n).join(", ");

function inspect({ item, section, evidence }, index) {
  const number = index + 1, name = "Q" + number;
  if (!evidence) return { number, name, unavailable: true };
  const { detail, question, chosen } = evidence, revision = chosen?.revision ?? question.revision;
  const links = detail.answers ?? [], parts = [];
  function collect(part) { parts.push(part); part.parts.forEach(collect); }
  detail.parts.forEach(collect);
  const options = parts.flatMap(part => part.choices.map(choice => choice.label.trim()));
  const answers = links.filter(link => link.text?.trim() || link.guidance?.trim() || link.points?.length);
  const missing = missingAnswers(detail.parts, item.paths, answers);
  const letters = new Set(links.map(link => link.text?.trim()));
  const letter = letters.size === 1 ? [...letters][0] : null;
  const alignment = [];
  if (missing.length) alignment.push(missing[0] ? "no answer for " + partNames(missing) : "no linked answer");
  else if (options.length && !options.includes(letter)) alignment.push("no single key matching a printed option");
  for (const link of links) {
    const part = parts.find(part => part.path === link.part);
    if (!part) alignment.push("answer outside the selected parts");
    else if (known(link.marks) && known(part.marks) && link.marks !== part.marks)
      alignment.push(`scheme gives ${link.marks} marks, paper gives ${part.marks}${part.path ? " for " + partNames([part.path]) : ""}`);
  }
  return { number, name, revision, marks: questionMarks(detail.parts), alignment: [...new Set(alignment)],
    fallback: item.revision != null && (item.pinUnavailable || revision !== item.revision),
    proposed: links.some(link => link.review === "proposed"),
    assets: Boolean(section.querySelector("figure figcaption, .missing-asset, .math-unavailable, .native-partial")) ||
      [...section.querySelectorAll("img")].some(image => !image.complete || !image.naturalWidth),
    references: [...section.querySelectorAll("[data-figures]")].map(node => node.dataset.figures).join(", "),
    options, letter };
}

export async function inspectExam(bank, sections) {
  const rows = sections.map(inspect);
  const revisions = [...new Set(rows.map(row => row.revision).filter(Number.isInteger))];
  const checked = revisions.length ? await bank.checkedRevisions(revisions).then(list => new Set(list), () => null) : null;
  const repeats = examDuplicates(sections.map(entry => entry.item));
  return { rows, checked, repeats };
}

// Check both numbering routes: an entry on the page or a cell in the compact key.
export function inspectPages(paper, layout, rows) {
  const numbers = [], pages = [], keys = new Map();
  for (const cell of paper.querySelectorAll(".exam-key th")) {
    if (!cell.textContent) continue;
    const number = Number(cell.textContent);
    if (keys.has(number) || !rows[number - 1]) numbers.push("Unexpected or repeated key number " + cell.textContent);
    keys.set(number, cell.nextElementSibling?.textContent);
  }
  const printed = [...paper.querySelectorAll(".exam-preview-question > .exam-preview-number")];
  let index = 0;
  for (const { number, name, letter, references } of rows) {
    if (keys.has(number)) {
      if (keys.get(number) !== letter) numbers.push(name + ": answer key does not match the linked entry");
    } else if (Number(printed[index++]?.lastChild?.textContent) !== number) numbers.push(name + ": missing or out of order");
    if (references) numbers.push(name + ": check reference to " + references);
  }
  if (printed.length > index) numbers.push("Extra numbered entries on the page.");
  const labels = [...paper.querySelectorAll(".exam-sheet .sheet-number")].reverse();
  if (!layout.pages || labels.length !== layout.pages || labels.some((node, i) => Number(node.textContent.replace(/\D/g, "")) !== i + 1))
    pages.push("Page numbers are missing or out of sequence.");
  for (const page of layout.tall) pages.push(`Page ${page}: content exceeds the page height.`);
  for (const { page, share } of layout.gaps) pages.push(`Page ${page}: ${Math.round(share * 100)}% unused. Check the break.`);
  return { numbers, pages };
}

export function qualityChecks(exam, evidence, layout, checks) {
  const { rows, checked, repeats } = evidence, { items, targets } = exam;
  const results = [];
  const add = (title, issues) => results.push({ title, issues });
  const affected = (test, note) => {
    const list = rows.filter(test).map(row => row.number);
    return list.length ? [note + ": " + questions(list)] : [];
  };
  add("Numbering and references", layout.numbers);
  add("Pagination", layout.pages);
  add("Rendered content", [...affected(row => row.unavailable, "Could not load"),
    ...affected(row => row.assets, "Missing, unfinished or partial figure, table or formula"),
    ...affected(row => row.fallback, "Saved revision unavailable or unverified")]);
  const marks = [];
  for (const [i, item] of items.entries()) {
    if (!known(item.marks)) marks.push(`Q${i + 1}: marks unknown`);
    else if (known(rows[i].marks) && item.marks !== rows[i].marks) marks.push(`Q${i + 1}: draft ${item.marks}, selected parts ${rows[i].marks}`);
  }
  add("Marks", marks);
  if (known(targets?.marks) || targets?.sections) {
    const gaps = [], plan = exam.sections?.(items);
    function compare(title, group, goal) {
      if (!known(goal)) return;
      if (group.some(item => !known(item.marks))) return gaps.push(title + ": unknown marks");
      const sum = group.reduce((total, item) => total + item.marks, 0);
      if (sum !== goal) gaps.push(`${title}: ${sum} marks, target ${goal}`);
    }
    compare("Exam", items, targets.marks);
    targets.sections?.forEach((goal, index) => compare(`Section ${index + 1}`, items.filter((_, i) => plan?.at[i] === index), goal));
    add("Balance against mark targets", gaps);
  }
  add("Answer links and alignment", rows.flatMap(row => row.unavailable ? [row.name + ": cannot check"] :
    row.alignment.map(issue => row.name + ": " + issue)));
  add("Repeated questions", repeats.map(({ a, b, kind }) => `Q${a + 1} and Q${b + 1}: ${kind}`));
  const keys = rows.filter(row => row.options?.join("") === "ABCD" && row.options.includes(row.letter));
  if (keys.length >= 4) {
    const counts = [..."ABCD"].map(letter => keys.filter(row => row.letter === letter).length);
    const spread = counts.map((n, i) => "ABCD"[i] + ": " + n).join(", ");
    add("A–D balance · " + spread, counts.some(n => !n || n > keys.length / 2) ?
      ["A letter is missing or accounts for more than half the known four-option keys. Check whether this is intentional."] : []);
  }
  add("Source review", [...(checked ? affected(row => !checked.has(row.revision), "No active check for this revision") : ["Revision checks unavailable."]),
    ...affected(row => row.proposed, "Proposed answer links")]);
  if (checks.length) {
    const by = state => [...new Set(checks.filter(check => exam.decisions.get(check.key) === state).map(check => check.number))];
    const pending = by(undefined), flagged = by("Needs attention");
    add("Equations and diagrams", [...(flagged.length ? ["Needs attention: " + questions(flagged)] : []),
      ...(pending.length ? ["Unchecked: " + questions(pending)] : [])]);
  }
  const passed = results.filter(row => !row.issues.length).length;
  return { results, score: `${passed}/${results.length} checks passed` };
}
