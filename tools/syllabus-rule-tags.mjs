#!/usr/bin/env node
// Syllabus tags that follow from a rule, with no model: the command words of a
// saved edition found in the words of its papers' question parts and, where the
// edition classifies its command words under objectives (IB guides), those
// objectives. A paper in another language takes the tags of its English version. Reads the library and writes a tags file (schema/ai-document,
// Tags) for the library's import folder; it never changes a library. With "all" it reads every paper of the
// syllabus, of any year: a question bank tags its history with the syllabus taught now.
//   node tools/syllabus-rule-tags.mjs LIBRARY/database/bank.sqlite BOARD CODE FIRST_EXAM_YEAR [all] > out.peep-tags.json
import { readLibrary } from "./whiskers.mjs";
import { editionPaperEntries } from "../webui/syllabus-projection.js";
import { SHOWN_REVISION, TAG_CONTRACT } from "../webui/syllabus-tags.js";

const [bank, board, code, first, every] = process.argv.slice(2);
if (!bank || !board || !code || !/^\d{4}$/.test(first ?? "") || (every && every !== "all")) {
  process.stderr.write("Usage: node tools/syllabus-rule-tags.mjs LIBRARY/database/bank.sqlite BOARD CODE FIRST_EXAM_YEAR [all] > out.peep-tags.json\n");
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
  // After a lead-in: "Using a diagram, explain …", "Use the graph to determine …".
  const inner = (phrase) => new RegExp("(?:,\\s+|^Use\\b[^.?!]*?\\sto\\s+)" + phrase[0].toLowerCase() + pattern(phrase).source.slice(2), "u");
  for (const word of words) word.inner = inner(word.phrase);
  const syllabus = { board, code, first_exam_year: Number(first) }, found = [];
  const entries = every ? rows(db, `SELECT pe.paper_id, pe.exam_year, pe.series_code, pe.component_code, pe.variant_code, pe.language
    FROM paper_entry pe JOIN syllabus_edition e ON e.id=pe.edition_id JOIN syllabus s ON s.id=e.syllabus_id WHERE s.awarding_body=? AND s.code=?
    GROUP BY pe.paper_id ORDER BY pe.exam_year, pe.series_code, pe.component_code, pe.variant_code, pe.language`, [board, code]) : editionPaperEntries(db, edition);
  const parts = (paper) => rows(db, `SELECT q.source_key, p.id, p.part_path FROM question q JOIN question_part p ON p.revision_id=${SHOWN_REVISION}
    WHERE q.paper_id=? AND coalesce(p.response_kind, '') NOT IN ('single_choice', 'multiple_choice')
      AND NOT EXISTS (SELECT 1 FROM question_choice c WHERE c.part_id=p.id) ORDER BY q.id, p.part_path`, [paper]);
  // Multiple-choice parts give no instruction of their own.
  const read = (paper, named) => new Map(parts(paper).map(([key, part, path]) => {
    const text = rows(db, "SELECT plain_text FROM content_block WHERE part_id=? AND choice_id IS NULL AND kind='text' ORDER BY position", [part])
      .map(([each]) => each ?? "").join("\n");
    const seen = new Set(), tagged = [];
    // A sentence starts the part, or follows the end of another, with a capital letter.
    for (const sentence of text.split(/(?<=[.?!:;])\s+|\n+/).map((each) => each.trim()).filter((each) => /^\p{Lu}/u.test(each))) {
      let word = words.find(({ test }) => test.test(sentence)), led = "";
      if (!word) {
        const [first] = words.map((each) => ({ each, at: each.inner.exec(sentence) })).filter(({ at }) => at).sort((a, b) => a.at.index - b.at.index);
        if (first) [word, led] = [first.each, sentence.slice(0, first.at.index + first.at[0].length).replace(/\s+/g, " ")];
      }
      if (!word || seen.has(word.address)) continue;
      const relation = seen.size ? "supporting" : "primary";
      seen.add(word.address);
      const tag = { paper: named, question: key, part_path: path, syllabus, relation, ...(led ? { confidence: 0.8 } : {}) };
      tagged.push({ ...tag, address: word.address, rationale: led ? `A sentence of the part instructs "${led.length > 60 ? "… " + led.slice(-50) : led}".` : `A sentence of the part begins "${word.phrase}".` });
      for (const objective of word.objectives) if (!seen.has(objective)) {
        seen.add(objective);
        tagged.push({ ...tag, address: objective, rationale: `The syllabus classifies the command term "${word.title}" under this objective.` });
      }
    }
    return [key + "\n" + path, tagged];
  }));
  const english = new Map();
  for (const [paper, year, series, component, variant, language] of entries) if (!language) {
    const own = read(paper, { board, code, year, series, paper: component, variant });
    english.set([year, series, component, variant].join("\n"), own);
    found.push(...[...own.values()].flat());
  }
  // A paper in another language asks what its English version asks, part for part;
  // with no English version in the library it is read as it stands.
  for (const [paper, year, series, component, variant, language] of entries) if (language) {
    const named = { board, code, year, series, paper: component, variant, language }, own = english.get([year, series, component, variant].join("\n"));
    if (!own) found.push(...[...read(paper, named).values()].flat());
    else for (const [key, , path] of parts(paper)) for (const tag of own.get(key + "\n" + path) ?? [])
      found.push({ ...tag, paper: named, confidence: Math.min(tag.confidence ?? 1, 0.7), rationale: `From the English version of this part. ${tag.rationale}` });
  }
  return found;
});
process.stdout.write(JSON.stringify({ contract: TAG_CONTRACT, version: 1, producer: { kind: "rule", ref: "tools/syllabus-rule-tags.mjs@2" }, tags }, null, 1) + "\n");
