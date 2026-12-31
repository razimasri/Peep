#!/usr/bin/env node
// Counts what an engine change would read again, on a backup or copy of a
// library (schema/extraction-versioning.md, "Before a change ships"). Read-only.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const root = fileURLToPath(new URL("../", import.meta.url));
const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  base: { type: "string" }, list: { type: "string" }, originals: { type: "string" }, by: { type: "string" }, json: { type: "boolean" }, help: { type: "boolean" } } });
const DIMENSIONS = ["role", "board", "syllabus", "component", "route", "band"];
if (values.help || positionals.length !== 1 || (values.list && !(values.base && values.originals)) || (values.by && !DIMENSIONS.includes(values.by))) {
  console.log(`node tools/update-preview.mjs BACKUP.sqlite [--base COMMIT] [--by ${DIMENSIONS.join("|")}] [--json]
       node tools/update-preview.mjs BACKUP.sqlite --base COMMIT --list OUT.jsonl --originals DIR
  Counts what this checkout would read again, and why. --base compares with a
  commit's versions; --by adds what earlier re-reads changed.
  --list writes the question papers found under DIR for tools/regression.mjs
  --scope, each marked inside or outside the scopes declared since COMMIT.`);
  process.exit(values.help ? 0 : 2);
}
const path = await realpath(positionals[0]);
// A library in use is never opened: it stands beside its originals or has
// journal files. immutable reads take no lock, so they are for still files only.
if (existsSync(join(dirname(path), "repository")) || existsSync(join(dirname(dirname(path)), "repository")) ||
    ["-journal", "-wal", "-shm"].some((end) => existsSync(path + end)) || existsSync(path + ".crswap"))
  throw new Error("This looks like a library in use. Give a backup or a copy outside the library folder.");
const file = new DatabaseSync(pathToFileURL(path).href + "?mode=ro&immutable=1", { readOnly: true });
// The planner's queries, in the browser library's shape (sqlite.js).
const db = { exec(sql, params = []) {
  const statement = file.prepare(sql);
  statement.setReturnArrays(true);
  const found = statement.all(...params);
  return found.length ? [{ columns: statement.columns().map((column) => column.name), values: found }] : [];
} };
const started = performance.now();
const load = (from, name) => import(pathToFileURL(join(from, "webui/whiskers", name)).href);
const [{ assess, metricsOf, updateCounts }, { crossed, identityFacts, runFacts, scopeOf, unaffectedRuns, versionSteps }, { changeRate, changeSummary }] =
  await Promise.all(["maintenance.js", "run-state.js", "change-metrics.js"].map((name) => load(root, name)));
const assessments = assess(db), counts = updateCounts(assessments), metrics = metricsOf(assessments);

// Each version crossed: how many older papers it stands before, how many it
// makes due by itself, and how many of those it is the only reason for.
const steps = new Map(), reasons = { "older versions": 0, "changed glyph readings, engine or provider": 0, "another engine": 0 };
const parse = (text) => text.split(", ").map((part) => { const [, name, from, to] = part.match(/^(\S+) (\d+)>(\d+)$/); return [name, Number(from), Number(to)]; });
for (const item of assessments.values()) {
  if (item.due) reasons[item.unknown ? "another engine" : item.steps ? "older versions" : "changed glyph readings, engine or provider"]++;
  if (!item.steps) continue;
  const versions = crossed(parse(item.steps)), open = versions.filter(([name, version]) => !Array.isArray(scopeOf(name, version)?.affects));
  for (const [name, version] of versions) {
    const key = name + " " + version, entry = steps.get(key) ?? steps.set(key, { version: key, papers: 0, whole: 0, only: 0, due: 0,
      scope: scopeOf(name, version) ? Array.isArray(scopeOf(name, version).affects) ? "declared" : "all papers" : "not declared" }).get(key);
    entry.papers++;
    if (item.due) entry.due++;
    if (item.due && open.length === 1 && open[0][0] === name && open[0][1] === version) entry.only++;
  }
}
const byStep = [...steps.values()].map(({ whole, ...entry }) => entry).sort((a, b) => b.papers - a.papers || a.version.localeCompare(b.version, undefined, { numeric: true }));

let base;
if (values.base) {
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  const commit = git("rev-parse", "--verify", "--end-of-options", values.base + "^{commit}");
  const temp = await mkdtemp(join(tmpdir(), "peep-preview-"));
  try {
    git("worktree", "add", "--quiet", "--detach", join(temp, "base"), commit);
    const before = (await load(join(temp, "base"), "maintenance.js")).assess(db), was = (id) => before.get(id)?.due === true;
    const now = [...assessments.values()], added = now.filter((item) => item.due && !was(item.document_id));
    const rates = added.map((item) => changeRate(metrics, item.steps, item.group)).filter(Boolean);
    base = { commit, due: [...before.values()].filter((item) => item.due).length, added: added.length,
      removed: now.filter((item) => !item.due && was(item.document_id)).length,
      expected: rates.length ? Math.round(rates.reduce((sum, { rate }) => sum + rate, 0)) : null, known: rates.length };
    if (values.list) {
      const [then, today] = await Promise.all([load(join(temp, "base"), "versions.js"), load(root, "versions.js")]);
      const items = [], identities = identityFacts(db);
      for (const row of file.prepare(`SELECT d.id,f.relative_path AS path,r.id AS run_id,r.importer_name AS importer,r.configuration_json AS config,r.components_json AS stored
          FROM extraction_run r JOIN document d ON d.id=r.document_id JOIN local_file f ON f.id=d.file_id
          WHERE d.kind='question_paper' AND r.id IN (SELECT max(id) FROM extraction_run GROUP BY document_id)`).iterate()) {
        const path = join(values.originals, row.path), pipeline = row.importer.replace(/^whiskers-js-/, "");
        if (!existsSync(path)) continue;
        const steps = versionSteps(then.componentSnapshot(pipeline), today.componentSnapshot(pipeline));
        const facts = { ...runFacts("question_paper", JSON.parse(row.config), JSON.parse(row.stored)), ...identities.get(row.id) };
        items.push({ run_id: row.run_id, steps: steps ?? [["", 0, 1]], facts, path });
      }
      const outside = unaffectedRuns(db, items);
      await writeFile(values.list, items.map(({ run_id, facts, path }) => JSON.stringify({ path, board: facts.board?.[0], subject: facts.syllabus?.[0],
        type: facts.component?.[0], year: facts.year?.[0], outside: outside.has(run_id) }) + "\n").join(""));
      console.error(`${items.length} papers listed, ${outside.size} outside the scopes.`);
    }
  } finally {
    git("worktree", "remove", "--force", join(temp, "base"));
    await rm(temp, { recursive: true, force: true });
  }
}
const done = [...assessments.values()].filter((item) => item.change);
const report = { library: { documents: assessments.size }, ...counts, reasons, base, steps: byStep, compared: done.length,
  ...(values.by && { by: changeSummary(done, values.by) }), seconds: Math.round((performance.now() - started) / 100) / 10 };
if (values.json) console.log(JSON.stringify(report));
else {
  const n = (value) => value.toLocaleString("en"), line = (...cells) => console.log(cells.join("  "));
  line(`${n(assessments.size)} question papers and mark schemes, ${report.seconds} s`);
  line(`Read again: ${n(counts.due)}. Older but unaffected: ${n(counts.unaffected)}.`);
  for (const [reason, count] of Object.entries(reasons)) if (count) line(`  ${n(count).padStart(7)}`, reason);
  line(counts.known ? `Expected to change: about ${n(counts.expected)} of ${n(counts.known)}; unknown for ${n(counts.unknown)}.` : "Expected to change: unknown, no metrics yet for this update.");
  line(`Sample outside the scopes: ${counts.sample.waiting} to read, ${counts.sample.done} read, ${counts.sample.wrong.length} changed.`);
  if (base) line(`Against ${base.commit.slice(0, 7)}: ${n(base.due)} before; ${n(base.added)} added, ${n(base.removed)} removed. Of those added, ` +
    (base.expected == null ? "how many will change is unknown." : `about ${n(base.expected)} of ${n(base.known)} with metrics will change.`));
  line("\nolder papers  read again  only reason  version (scope)");
  for (const step of byStep.slice(0, 45)) line(n(step.papers).padStart(12), n(step.due).padStart(10), n(step.only).padStart(11), ` ${step.version} (${step.scope})`);
  if (byStep.length > 45) line(`… ${byStep.length - 45} more versions, each with ${n(byStep[45].papers)} papers or fewer`);
  if (report.by) {
    line(`\nearlier re-reads by ${values.by}: papers  changed  parts`);
    for (const { name, papers, changed, rate, parts } of report.by.slice(0, 40)) line(name.padEnd(20), n(papers).padStart(7), rate == null ? `${changed} (too few to rate)` : `${changed} (${Math.round(rate * 100)}%)`,
      Object.entries(parts).sort((a, b) => b[1] - a[1]).map(([part, count]) => `${part} ${count}`).join(", "));
  }
}
file.close();
