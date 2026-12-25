#!/usr/bin/env node
// Syllabus tags that follow from a rule, with no model: the command words of a
// saved edition found in the words of its papers' question parts and, where the
// edition classifies its command words under objectives (IB guides), those
// objectives. Reads the library and writes a tags file (schema/ai-document,
// Tags) for the library's import folder; it never changes a library.
//   node tools/syllabus-rule-tags.mjs LIBRARY/database/bank.sqlite BOARD CODE FIRST_EXAM_YEAR > out.peep-tags.json
import { readLibrary } from "./whiskers.mjs";
import { editionPaperEntries } from "../webui/syllabus-projection.js";
import { SHOWN_REVISION, TAG_CONTRACT } from "../webui/syllabus-tags.js";

const [bank, board, code, first] = process.argv.slice(2);
if (!bank || !board || !code || !/^\d{4}$/.test(first ?? "")) {
  process.stderr.write("Usage: node tools/syllabus-rule-tags.mjs LIBRARY/database/bank.sqlite BOARD CODE FIRST_EXAM_YEAR > out.peep-tags.json\n");
  process.exit(2);
}
const rows = (db, sql, params) => db.exec(sql, params)[0]?.values ?? [];
// "Show (that)" is "Show that" or "Show"; "Compare / contrast" is either.
const phrases = (title) => title.split("/").flatMap((each) => /\(.*\)/.test(each) ? [each.replace(/[()]/g, ""), each.replace(/\(.*?\)/g, "")] : [each])
  .map((each) => each.replace(/\s+/g, " ").trim()).filter(Boolean);
const pattern = (phrase) => new RegExp("^" + phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+") + "(?![\\p{L}\\p{N}])", "iu");

const tags = await readLibrary(bank, (db) => {
  const edition = rows(db, `SELECT sp.edition_id FROM syllabus_edition_span sp JOIN syllabus_edition e ON e.id=sp.edition_id
    JOIN syllabus s ON s.id=e.syllabus_id WHERE s.awarding_body=? AND s.code=? AND sp.first_exam_year=?`, [board, code, Number(first)])[0]?.[0];
  if (!edition) throw new Error(`The library has no saved edition of ${board} ${code} first examined in ${first}.`);
  // Command words still in the syllabus, longest phrase first, each with the objectives it is classified under.
  const words = rows(db, `SELECT n.id, n.node_key, n.title FROM syllabus_node n JOIN syllabus_edition_span sp ON sp.edition_id=n.edition_id
    LEFT JOIN syllabus_node_detail d ON d.node_id=n.id WHERE n.edition_id=? AND n.kind='command_word' AND coalesce(d.batch_id >= sp.batch_id, 1)`, [edition])
    .flatMap(([id, address, title]) => phrases(title).map((phrase) => ({ address, title, phrase, test: pattern(phrase),
      objectives: rows(db, `SELECT o.node_key FROM syllabus_relation r JOIN syllabus_node o ON o.id=r.to_node_id
        WHERE r.from_node_id=? AND r.predicate='classified_under' AND o.kind='assessment_objective' ORDER BY o.node_key`, [id]).map(([key]) => key) })))
    .sort((a, b) => b.phrase.length - a.phrase.length);
  const syllabus = { board, code, first_exam_year: Number(first) }, found = [];
  for (const [paper, year, series, component, variant, language] of editionPaperEntries(db, edition)) {
    const named = { board, code, year, series, paper: component, variant, ...(language ? { language } : {}) };
    // Multiple-choice parts give no instruction of their own.
    for (const [key, part, path] of rows(db, `SELECT q.source_key, p.id, p.part_path FROM question q JOIN question_part p ON p.revision_id=${SHOWN_REVISION}
        WHERE q.paper_id=? AND coalesce(p.response_kind, '') NOT IN ('single_choice', 'multiple_choice')
          AND NOT EXISTS (SELECT 1 FROM question_choice c WHERE c.part_id=p.id) ORDER BY q.id, p.part_path`, [paper])) {
      const own = rows(db, "SELECT plain_text FROM content_block WHERE part_id=? AND choice_id IS NULL AND kind='text' ORDER BY position", [part])
        .map(([text]) => text ?? "").join("\n");
      const seen = new Set();
      // A sentence starts the part, or follows the end of another, with a capital letter.
      for (const sentence of own.split(/(?<=[.?!:;])\s+|\n+/).map((each) => each.trim()).filter((each) => /^\p{Lu}/u.test(each))) {
        const word = words.find(({ test }) => test.test(sentence));
        if (!word || seen.has(word.address)) continue;
        const relation = seen.size ? "supporting" : "primary";
        seen.add(word.address);
        const tag = { paper: named, question: key, part_path: path, syllabus, relation };
        found.push({ ...tag, address: word.address, rationale: `A sentence of the part begins "${word.phrase}".` });
        for (const objective of word.objectives) if (!seen.has(objective)) {
          seen.add(objective);
          found.push({ ...tag, address: objective, rationale: `The syllabus classifies the command term "${word.title}" under this objective.` });
        }
      }
    }
  }
  return found;
});
process.stdout.write(JSON.stringify({ contract: TAG_CONTRACT, version: 1, producer: { kind: "rule", ref: "tools/syllabus-rule-tags.mjs@1" }, tags }, null, 1) + "\n");
