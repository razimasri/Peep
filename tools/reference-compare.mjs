#!/usr/bin/env node
// Compare a Whiskers extraction with a reference interpretation of the same
// PDF (schema/ai-document, question_paper profile). Development check only:
// it writes nothing and treats the reference as evidence, not truth.
//
//   node tools/reference-compare.mjs SOURCE.pdf REFERENCE.json [--words N]
//
// Reports per question/part: marks, word recall (reference words found in the
// extraction) and precision (extracted words found in the reference), the
// extracted words that differ, and the extracted words that occur nowhere in
// the reference: the likeliest decoding or ordering errors.
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { runDocument } from "./whiskers.mjs";
import { digest } from "../webui/whiskers/catalogue.js";
import { matchingBlocks } from "../webui/whiskers/sequence-matcher.js";

const [pdf, referencePath, ...rest] = process.argv.slice(2);
if (!pdf || !referencePath) {
  console.error("Usage: node tools/reference-compare.mjs SOURCE.pdf REFERENCE.json [--words N]");
  process.exit(2);
}
const shown = Number(rest[rest.indexOf("--words") + 1]) || 6;
const data = new Uint8Array(await readFile(pdf));
const reference = JSON.parse(await readFile(referencePath, "utf8"));
if (reference.profile?.name !== "question_paper") throw new Error("The reference is not a question_paper interpretation.");
const sha256 = await digest(data);
const bound = reference.sources?.find((source) => source.sha256 === sha256);
if (!bound) throw new Error("The reference does not name this PDF's SHA-256 " + sha256 + ".");

// Words for comparison: NFC, no tatweel or answer-line dots, and a second form
// without combining marks so vowelling differences can be told apart. Scripts
// written without spaces (Han, kana) are compared character by character.
const unspaced = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const words = (text) =>
  (text.normalize("NFC").replace(/\u0640/g, "")
    .match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[^\s\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+/gu) ?? [])
    .map((word) => word.replace(/^[^\p{L}\p{N}\ufffd]+|[^\p{L}\p{N}\p{M}\ufffd]+$/gu, ""))
    .filter((word) => /[\p{L}\p{N}\ufffd]/u.test(word));
const join = (list) => list.reduce((text, word) =>
  text + (text && !(unspaced.test(word) && unspaced.test(text.at(-1))) ? " " : "") + word, "");
// Runs where the two word lists disagree, as "reference → extraction".
function differences(left, right) {
  const runs = [];
  let i = 0, j = 0;
  for (const block of matchingBlocks(left.map(bare), right.map(bare))) {
    if (block.a > i || block.b > j)
      runs.push(`${join(left.slice(i, block.a)) || "∅"} → ${join(right.slice(j, block.b)) || "∅"}`);
    i = block.a + block.size;
    j = block.b + block.size;
  }
  return runs;
}
const bare = (word) => word.normalize("NFD").replace(/\p{M}/gu, "").normalize("NFC");

function flatten(questions, textOf) {
  const parts = new Map();
  const walk = (question, list) => {
    for (const part of list ?? []) {
      parts.set(question + (part.path ? "/" + part.path : ""), { marks: part.marks ?? null, text: textOf(part) });
      walk(question, part.parts);
    }
  };
  for (const question of questions) walk(String(question.label), question.parts);
  return parts;
}
// Choices count as part text: Whiskers keeps printed options in the blocks.
const printed = (content) => (content ?? []).map((item) => item.printed ?? "").join(" ");
const referenceParts = flatten(reference.questions, (part) =>
  [printed(part.content), ...(part.choices ?? []).map((choice) => choice.label + " " + printed(choice.content))].join(" "));

const result = await runDocument(data, basename(pdf), { command: "extract" });
if (result.status !== "succeeded") {
  console.log("Extraction", result.status + ":", (result.errors ?? []).map((error) => error.message).join("; "));
  process.exit(1);
}
const extractedParts = flatten(result.questions, (part) =>
  (part.blocks ?? []).map((block) => block.printed ?? "").join(" "));

const vocabulary = new Set([...referenceParts.values()].flatMap((part) => words(part.text).map(bare)));
const totals = { referenceWords: 0, found: 0, extractedWords: 0, matched: 0, marks: 0, marksCompared: 0 };
const strays = new Map();
console.log(`${basename(pdf)}  sha256 ${sha256.slice(0, 12)}…  reference by ${reference.producer?.model ?? "unknown"}`);
for (const key of new Set([...referenceParts.keys(), ...extractedParts.keys()])) {
  const want = referenceParts.get(key), got = extractedParts.get(key);
  if (!want || !got) {
    console.log(`${key.padEnd(8)} ${want ? "missing from the extraction" : "not in the reference"}`);
    continue;
  }
  const left = words(want.text), right = words(got.text);
  const exact = matchingBlocks(left, right).reduce((sum, block) => sum + block.size, 0);
  const loose = matchingBlocks(left.map(bare), right.map(bare)).reduce((sum, block) => sum + block.size, 0);
  totals.referenceWords += left.length;
  totals.extractedWords += right.length;
  totals.found += loose;
  totals.matched += exact;
  if (want.marks != null && got.marks != null) {
    totals.marksCompared++;
    if (want.marks === got.marks) totals.marks++;
  }
  const differing = differences(left, right);
  for (const word of right) if (!unspaced.test(word) && !vocabulary.has(bare(word))) strays.set(word, (strays.get(word) ?? 0) + 1);
  const recall = left.length ? Math.round((100 * loose) / left.length) : 100;
  const precision = right.length ? Math.round((100 * loose) / right.length) : 100;
  const marks = want.marks === got.marks ? "" : `  marks ${got.marks ?? "-"} (reference ${want.marks ?? "-"})`;
  if (recall < 100 || precision < 100 || marks)
    console.log(`${key.padEnd(8)} recall ${recall}% precision ${precision}%${marks}` +
      (differing.length ? "\n    " + differing.slice(0, shown).map((run) => run.length > 120 ? run.slice(0, 117) + "…" : run).join("\n    ") : ""));
}
const pct = (a, b) => (b ? Math.round((1000 * a) / b) / 10 : 100);
console.log(`\nWords: recall ${pct(totals.found, totals.referenceWords)}%, precision ${pct(totals.found, totals.extractedWords)}% ` +
  `(ignoring vowel marks); exact including marks ${pct(totals.matched, totals.referenceWords)}%.`);
console.log(`Marks agree on ${totals.marks} of ${totals.marksCompared} parts that both give.`);
console.log(`Extracted words found nowhere in the reference (${strays.size}): ` +
  [...strays].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([word, count]) => (count > 1 ? `${word}×${count}` : word)).join(" "));
