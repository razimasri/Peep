// What a person decided about the maths second opinion (second-opinion.js): for
// a formula Peep left in pieces, which of the two readings to show (choice on
// its flag, in the run's diagnostics), and the check that a question is right
// as shown (question_check). Background writes go through here, so that a new
// check or a new extraction never undoes a decision.
import { readQuestion } from "../browse-questions.js";
import { rows } from "./records.js";

export const storedOpinion = (diagnostics) => JSON.parse(diagnostics || "[]").find((entry) => entry?.second_opinion)?.second_opinion;

// Older banks have no such table.
const checkedRevisions = (db) => new Set(rows(db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='question_check'").length
  ? rows(db, "SELECT revision_id FROM question_check WHERE withdrawn_at IS NULL").map((row) => row.revision_id) : []);

// The same printed formula in two checks of one reading: most of either box lies in the other.
function sameFormula(a, b) {
  const across = Math.min(a.box[2], b.box[2]) - Math.max(a.box[0], b.box[0]), down = Math.min(a.box[3], b.box[3]) - Math.max(a.box[1], b.box[1]);
  const area = ({ box }) => (box[2] - box[0]) * (box[3] - box[1]);
  return a.page === b.page && across > 0 && down > 0 && across * down > 0.5 * Math.max(area(a), area(b));
}

/**
 * A new check's diagnostic, with what was decided about the run's earlier one.
 * A formula a person chose a reading for keeps the choice, and its flag when
 * the new check has none for it. A question they checked right goes on showing
 * what they saw: its earlier flags or, when Peep showed no second reading
 * then, its own pieces.
 */
export function keepDecisions(db, diagnostic, earlier) {
  const opinion = diagnostic.second_opinion, before = earlier?.questions ?? [], checked = checkedRevisions(db);
  const same = (a, b) => a.question === b.question && a.revision === b.revision;
  const questions = opinion.questions.map((entry) => {
    const old = before.find((other) => same(entry, other))?.flags ?? [];
    if (checked.has(entry.revision)) return old.some((flag) => flag.pieces) ? { ...entry, flags: old }
      : { ...entry, flags: entry.flags.map((flag) => flag.pieces ? { ...flag, choice: "pieces" } : flag) };
    const chosen = old.filter((flag) => flag.choice);
    const flags = entry.flags.map((flag) => {
      const at = chosen.findIndex((other) => sameFormula(flag, other));
      return at < 0 ? flag : { ...flag, choice: chosen.splice(at, 1)[0].choice };
    });
    return { ...entry, flags: [...flags, ...chosen] };
  });
  for (const old of before) if (!questions.some((entry) => same(entry, old))) {
    const flags = old.flags.filter((flag) => flag.choice || (flag.pieces && checked.has(old.revision)));
    if (flags.length) questions.push({ ...old, flags });
  }
  return { ...diagnostic, second_opinion: { ...opinion, questions } };
}

/** Stores a person's choice for one formula: "second" shows the second reading, "pieces" Peep's own. flag: as the person saw it. */
export function chooseReading(db, { question, revision, flag, choice }) {
  if (!["second", "pieces"].includes(choice)) throw new Error("Choose one of the two readings.");
  const [run] = rows(db, `SELECT er.id, er.diagnostics_json FROM question_revision qr JOIN extraction_run er ON er.id=qr.extraction_run_id
    WHERE qr.id=? AND qr.question_id=?`, [revision, question]);
  const diagnostics = JSON.parse(run?.diagnostics_json || "[]");
  const stored = diagnostics.find((entry) => entry?.second_opinion)?.second_opinion.questions
    ?.find((entry) => entry.question === question && entry.revision === revision)?.flags.find((other) => other.pieces && sameFormula(other, flag));
  if (!stored) throw new Error("This formula has been read again since. Reopen the question.");
  stored.choice = choice;
  db.run("UPDATE extraction_run SET diagnostics_json=? WHERE id=?", [JSON.stringify(diagnostics), run.id]);
}

// A reading that cannot be read is no longer the same, and never stops the update.
function readsTheSame(reading, db, before, after) {
  try { return reading(db, before) === reading(db, after); } catch { return false; }
}

const blockIds = (parts) => parts.flatMap((part) => [...part.blocks, ...part.choices.flatMap((choice) => choice.blocks)].map(({ id }) => id).concat(blockIds(part.parts)));

/**
 * After a paper is extracted again: a question that reads exactly as before
 * (reading(db, revision) gives the same) keeps its decided flags under the new
 * run, until that run is checked itself. Call before the checks move.
 */
export function carryDecisions(db, proof, reading) {
  const checked = checkedRevisions(db), carried = [];
  for (const { questionId, candidateRevisionId } of proof.revisions) {
    const earlier = rows(db, `SELECT qr.id, er.diagnostics_json FROM question_revision qr JOIN extraction_run er ON er.id=qr.extraction_run_id
      WHERE qr.question_id=? AND qr.id<>? AND er.diagnostics_json LIKE '%"pieces":%' ORDER BY qr.id DESC`, [questionId, candidateRevisionId]);
    for (const { id, diagnostics_json } of earlier) {
      const entry = storedOpinion(diagnostics_json)?.questions?.find((entry) => entry.question === questionId && entry.revision === id);
      if (!entry?.flags.some((flag) => flag.choice || (flag.pieces && checked.has(id))) || !readsTheSame(reading, db, id, candidateRevisionId)) continue;
      const now = blockIds(readQuestion(db, candidateRevisionId).parts), ids = new Map(blockIds(readQuestion(db, id).parts).map((block, at) => [block, now[at]]));
      carried.push({ ...entry, revision: candidateRevisionId, flags: entry.flags.map((flag) => ({ ...flag, block: ids.get(flag.block),
        ...(flag.pieces ? { pieces: flag.pieces.map((piece) => ({ ...piece, block: ids.get(piece.block) })) } : {}) })) });
      break;
    }
  }
  if (!carried.length) return;
  const [run] = rows(db, "SELECT diagnostics_json FROM extraction_run WHERE id=?", [proof.runId]);
  db.run("UPDATE extraction_run SET diagnostics_json=? WHERE id=?", [JSON.stringify([...JSON.parse(run.diagnostics_json || "[]"),
    { reason: "Maths to check: kept from the extraction before, which read the same.", second_opinion: { state: "carried", questions: carried } }]), proof.runId]);
}
