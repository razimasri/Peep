#!/usr/bin/env node
// Links between two saved syllabus editions that follow from identical wording,
// with no model (webui/syllabus-links.js identicalLinks): two editions of one
// syllabus, or two related syllabuses. Reads the library and writes a links file
// (schema/ai-document, Links) for the library's import folder; it never changes
// a library.
//   node tools/syllabus-rule-links.mjs LIBRARY/database/bank.sqlite BOARD CODE FIRST_EXAM_YEAR BOARD CODE FIRST_EXAM_YEAR > out.peep-links.json
import { readLibrary } from "./whiskers.mjs";
import { LINK_CONTRACT, identicalLinks } from "../webui/syllabus-links.js";

const [bank, ...ends] = process.argv.slice(2);
if (!bank || ends.length !== 6 || !/^\d{4}$/.test(ends[2]) || !/^\d{4}$/.test(ends[5])) {
  process.stderr.write("Usage: node tools/syllabus-rule-links.mjs LIBRARY/database/bank.sqlite BOARD CODE FIRST_EXAM_YEAR BOARD CODE FIRST_EXAM_YEAR > out.peep-links.json\n");
  process.exit(2);
}
const edition = ([board, code, first]) => ({ board, code, first: Number(first) });
const links = await readLibrary(bank, (db) => identicalLinks(db, edition(ends.slice(0, 3)), edition(ends.slice(3))));
if (!links.length) { process.stderr.write("No two points of these editions have the same wording.\n"); process.exit(1); }
const count = (relation) => links.filter((link) => link.relation === relation).length;
process.stderr.write(`${links.length} links: ${["equivalent", "narrower", "broader", "overlaps"].map((relation) => `${count(relation)} ${relation}`).join(", ")}\n`);
process.stdout.write(JSON.stringify({ contract: LINK_CONTRACT, version: 1, producer: { kind: "rule", ref: "tools/syllabus-rule-links.mjs@2" }, links }, null, 1) + "\n");
