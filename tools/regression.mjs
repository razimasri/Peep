#!/usr/bin/env node
// E7: compare committed Whiskers versions without opening a library.
import { execFileSync, fork } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { appendFile, mkdir, mkdtemp, readFile, realpath, rm, rmdir, stat } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, resolve, sep } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const root = fileURLToPath(new URL("../", import.meta.url));
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  base: { type: "string" }, full: { type: "boolean" }, repeat: { type: "boolean" },
  merge: { type: "boolean" }, scope: { type: "boolean" }, looks: { type: "boolean" }, diff: { type: "string" }, workers: { type: "string" }, help: { type: "boolean" },
} });
const smoke = !values.full;
const rank = name => createHash("sha256").update(name).digest("hex");
const slug = file => basename(file).toLowerCase().slice(0, -4);

// Select from metadata only. File names remain significant to identification.
async function select(list) {
  const fitted = new Set();
  for (const path of ["benchmark/extraction-errors.md", "webui/whiskers/glyph-outlines.js"]) {
    const text = await readFile(join(root, path), "utf8");
    for (const match of text.matchAll(/\d{4}_[msw]\d{2}_qp_\d{1,2}\b/gi)) fitted.add(match[0].toLowerCase());
  }
  const groups = new Map(), seen = new Set();
  let heavy;
  const input = createInterface({ input: createReadStream(list), crlfDelay: Infinity });
  for await (const line of input) {
    if (!line.trim()) continue;
    let row;
    try { row = JSON.parse(line); } catch { throw Error("Invalid paper list JSON at entry " + (seen.size + 1)); }
    if (!row.path || !/\.pdf$/i.test(row.path) || /(^|[\\/])import[\\/]/i.test(row.path))
      throw Error("List only approved original PDFs outside import/.");
    const file = resolve(dirname(list), row.path);
    if (seen.has(file)) throw Error("Duplicate path in paper list");
    seen.add(file);
    const name = slug(file), match = name.match(/^(\d{4})_[msw](\d\d)_qp_(\d)/);
    const year = row.year ?? (match && 2000 + Number(match[2]));
    const group = JSON.stringify([values.scope ? row.outside ?? null : null, row.board ?? (match ? "Cambridge" : "other"), row.subject ?? match?.[1],
      row.type ?? match?.[3], year ? Math.floor(year / 5) : null, !!row.fitted || fitted.has(name)]);
    const paper = { file, path: row.path, blind: !!row.blind, rank: rank(row.path), fitted: !!row.fitted || fitted.has(name),
      // Outside the declared scopes, as tools/update-preview.mjs --list found it.
      outside: row.outside, family: JSON.stringify([row.board ?? (match ? "Cambridge" : "other"), row.type ?? match?.[3]]) };
    if (name === "0460_s18_qp_23") heavy = paper;
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(paper);
  }
  const papers = [...groups.values()].flat();
  if (!papers.length) throw Error("Empty paper list");
  if (values.diff) {
    const paper = papers.find(p => p.path === values.diff);
    if (!paper || paper.blind) throw Error("No non-blind paper with that path");
    return [paper];
  }
  if (!smoke || papers.length <= 200) return papers;
  const order = (a, b) => a.rank.localeCompare(b.rank);
  if (values.scope && papers.some(paper => paper.outside)) {
    // Half from outside the scopes: a change there means a scope is wrong.
    const all = [...groups.values()], outside = pick(all.filter(group => group[0].outside), 100, order, null);
    return [...outside, ...pick(all.filter(group => !group[0].outside), 200 - outside.length, order, heavy?.outside ? null : heavy)];
  }
  return pick([...groups.values()], 200, order, heavy);
}
function pick(groups, limit, order, heavy) {
  const buckets = groups.map(group => group.sort(order));
  const chosen = new Set(heavy ? [heavy] : []);
  // Include small boards even when a large board has hundreds of strata.
  const rounds = buckets.flatMap(group => group.map((paper, round) => ({ paper, round })))
    .sort((a, b) => a.round - b.round || order(a.paper, b.paper));
  const families = new Set();
  for (const { paper } of rounds) {
    if (chosen.size >= limit) break;
    if (!families.has(paper.family)) chosen.add(paper);
    families.add(paper.family);
  }
  // Reserve space for fitted cases, then take one per stratum per round.
  for (const { paper } of rounds) if (paper.fitted && chosen.size < limit / 4) chosen.add(paper);
  for (const { paper } of rounds) if (chosen.size < limit) chosen.add(paper);
  return [...chosen];
}

// MuPDF installs process-global callbacks and uses font pointers as IDs.
// Each paper and checkout needs a fresh process, including named comparisons.
function check(job, timeout) {
  return new Promise(resolve => {
    const child = fork(new URL("./regression-worker.mjs", import.meta.url), [], {
      stdio: ["ignore", "ignore", "ignore", "ipc"], execArgv: ["--max-old-space-size=768"],
    });
    let result;
    const timer = setTimeout(() => finish({ error: "timeout" }), timeout);
    function finish(value) {
      if (result) return;
      result = value;
      clearTimeout(timer);
      child.kill("SIGKILL");
    }
    child.once("message", finish);
    child.once("error", () => finish({ error: "worker" }));
    child.once("close", () => {
      clearTimeout(timer);
      resolve(result ?? { error: "worker" });
    });
    child.send(job);
  });
}

// --looks: how often each function looks at something for each piece a paper
// prints (regression-looks.mjs). A search that compares everything with
// everything grows with the page and stands out. A report: it stops nothing.
const MANY = 10e6, OFTEN = 200;
async function reportLooks(papers, [base, head], workers, session) {
  const limit = smoke ? 45000 : 90000, deadline = smoke ? Date.now() + 600000 : Infinity;
  const functions = new Map(), stopped = [], report = join(session, "looks.jsonl");
  let index = 0, counted = 0, uncounted = 0;
  async function lane() {
    while (index < papers.length && Date.now() + 2 * limit < deadline) {
      const number = index++, paper = papers[number], runs = [];
      for (const version of [base, head]) {
        const target = join(session, `looks-${number}.json`), file = await realpath(paper.file).catch(() => null);
        if (!file || file.split(sep).includes("import")) { runs.push({ error: "ineligible" }); continue; }
        const { error } = await check({ file, version, looks: { target, limit } }, limit + 30000);
        // A reading stopped at the limit has written its counts and no answer.
        const run = await readFile(target, "utf8").then(JSON.parse, () => ({ error: error ?? "worker" }));
        await rm(target, { force: true });
        runs.push(run);
      }
      await appendFile(report, JSON.stringify({ path: paper.path, base: runs[0], head: runs[1] }) + "\n", { mode: 0o600 });
      const [before, after] = runs;
      if (after.stopped) stopped.push(paper.path);
      if (after.error || !after.pieces) { uncounted++; continue; }
      counted++;
      for (const [name, [count, line]] of Object.entries(after.looks)) {
        if (!functions.has(name)) functions.set(name, []);
        functions.get(name).push({ count, line, each: count / after.pieces, path: paper.path,
          was: before.pieces && !before.stopped ? (before.looks[name]?.[0] ?? 0) / before.pieces : null });
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(workers, papers.length) }, lane));
  const rows = [...functions].map(([name, list]) => {
    list.sort((a, b) => b.each - a.each);
    const marked = list.find(({ count, each, was }) => count >= MANY && (each >= OFTEN || (was !== null && each >= 2 * was)));
    return { name, usual: list[list.length >> 1].each, marked: !!marked, ...(marked ?? list[0]) };
  }).sort((a, b) => b.marked - a.marked || b.each - a.each);
  const marked = rows.filter((row) => row.marked), cell = (value, width) => (value === null ? "-" : value.toFixed(1)).padStart(width);
  console.log("Looks for each printed piece, on the paper where it is highest. Base '-': not counted to the end.\n      head     base    usual  million looks");
  for (const row of rows.slice(0, Math.max(12, marked.length))) {
    console.log(cell(row.each, 10) + cell(row.was, 9) + cell(row.usual, 9) + cell(row.count / 1e6, 9) +
      `  ${row.marked ? "STANDS OUT " : ""}${row.name}:${row.line}  ${row.path}`);
  }
  console.log(JSON.stringify({ counted, uncounted: uncounted + papers.length - index, standsOut: marked.length, stopped,
    base: base.commit, head: head.commit, report }));
  if (!counted) process.exitCode = 2;
}

async function main() {
  if (values.help || positionals.length !== 1) {
    console.log("node tools/regression.mjs LIST.jsonl [--base COMMIT | --merge | --repeat] [--scope | --looks] [--diff PATH] [--full] [--workers N]");
    if (!values.help) process.exitCode = 2;
    return;
  }
  const workers = Number(values.workers ?? 2);
  if (!Number.isInteger(workers) || workers < 1 || workers > (smoke ? 2 : 8)) throw Error("Invalid worker count");
  if ([values.base, values.merge, values.repeat].filter(Boolean).length > 1 ||
      (values.diff && (values.merge || values.repeat)) || (values.repeat && !smoke) || (values.scope && (values.repeat || values.merge)) ||
      (values.looks && (values.scope || values.repeat || values.merge || values.diff))) throw Error("Incompatible options");
  const head = git("rev-parse", "HEAD");
  const commit = ref => git("rev-parse", "--verify", "--end-of-options", ref + "^{commit}");
  const bases = values.merge ? [commit("HEAD^1"), commit("HEAD^2")] :
    [values.repeat ? head : values.base ? commit(values.base) : git("merge-base", "origin/main", head)];
  if (!values.repeat && bases.includes(head)) throw Error("No distinct base; specify --base COMMIT or --repeat");
  const papers = await select(resolve(positionals[0]));
  // Hashes made by another worker are not comparable: each worker has its own cache.
  const worker = createHash("sha256").update(await readFile(new URL("./regression-worker.mjs", import.meta.url))).digest("hex");
  const cache = join(homedir(), ".cache", "peep", "e7-v3", process.versions.node, "worker-" + worker.slice(0, 12));
  await mkdir(cache, { recursive: true, mode: 0o700 });
  const session = await mkdtemp(join(cache, "report-"));
  const report = join(session, "changes.jsonl");
  const measurements = join(session, "measurements.jsonl");
  const temp = await mkdtemp(join(tmpdir(), "peep-e7-"));
  const trees = new Map();
  const counts = { selected: papers.length, checked: 0, changed: 0, unread: 0, newlyUnread: 0, incomplete: 0, timeout: 0 };
  const categories = {}, errors = {};
  // Papers the declared scopes rule out, judged on the base commit's own output.
  const scope = values.scope && { outside: 0, outsideChanged: 0, inside: 0, insideChanged: 0 };
  let isOutside;
  try {
    for (const id of new Set([...bases, head])) {
      const path = join(temp, id);
      git("worktree", "add", "--quiet", "--detach", path, id);
      trees.set(id, path);
    }
    const versions = [...bases, head].map(commit => ({ commit, root: trees.get(commit) }));
    if (values.looks) return await reportLooks(papers.filter(paper => !paper.blind), versions, workers, session);
    if (scope) {
      const load = (id, name) => import(pathToFileURL(join(trees.get(id), "webui/whiskers", name)).href);
      const [before, after, state] = await Promise.all([load(bases[0], "versions.js"), load(head, "versions.js"), load(head, "run-state.js")]);
      isOutside = ({ pipeline, facts }) => {
        const steps = state.versionSteps(before.componentSnapshot(pipeline), after.componentSnapshot(pipeline));
        return Boolean(steps && state.unaffected(steps, facts));
      };
    }
    const deadline = smoke ? Date.now() + 600000 : Infinity;
    let index = 0;
    async function lane() {
      while (index < papers.length && Date.now() < deadline) {
        const paper = papers[index++];
        let outcome;
        const runs = [];
        try {
          const file = await realpath(paper.file);
          const info = await stat(file);
          if (file.split(sep).includes("import") || !file.toLowerCase().endsWith(".pdf") || !info.isFile() ||
              (smoke && info.size > 64 * 1024 * 1024)) throw Error("ineligible");
          outcome = { results: [] };
          let key, before;
          for (const version of versions) {
            if (Date.now() >= deadline) { outcome.error = "timeout"; break; }
            const result = await check({ file, version, cache, repeat: values.repeat, diff: !!values.diff, before },
              Math.min(90000, deadline - Date.now()));
            runs.push({ commit: version.commit, cached: !!result.cached, measurement: result.measurement ?? null, error: result.error });
            if (result.error) { outcome.error = result.error; break; }
            if (key && key !== result.key) { outcome.error = "input_changed"; break; }
            key = result.key;
            outcome.results.push(result.hashes);
            before = result.before;
            outcome.lines = result.lines;
          }
        } catch (error) { outcome = { error: error.code ?? "input" }; }
        // Keep measurements out of fingerprints and the changes-only report.
        if (!paper.blind) await appendFile(measurements, JSON.stringify({ path: paper.path, runs, error: outcome.error }) + "\n", { mode: 0o600 });
        let changed;
        if (outcome.error) {
          counts.incomplete++;
          if (outcome.error === "timeout") counts.timeout++;
          errors[outcome.error] = (errors[outcome.error] ?? 0) + 1;
        } else {
          counts.checked++;
          const current = outcome.results.pop(), previous = outcome.results;
          if (!current.ok) counts.unread++;
          if (!current.ok && previous.some(p => p.ok)) counts.newlyUnread++;
          // A paper the base could not read has no run to skip.
          const same = previous.some(p => p.whole === current.whole);
          const outside = scope && previous[0].scope ? isOutside(previous[0].scope) : undefined;
          if (outside !== undefined) {
            scope[outside ? "outside" : "inside"]++;
            if (!same) scope[outside ? "outsideChanged" : "insideChanged"]++;
          }
          if (same) continue;
          paper.wrong = outside;
          counts.changed++;
          const keys = new Set([current, ...previous].flatMap(p => Object.keys(p.parts)));
          changed = [...keys].filter(key => previous.every(p => p.parts[key] !== current.parts[key]));
          if (!changed.length) changed.push(values.merge ? "combination" : "other");
          if (!paper.blind) for (const key of changed) categories[key] = (categories[key] ?? 0) + 1;
          if (outcome.lines) console.log(outcome.lines.join("\n"));
        }
        if (!paper.blind) await appendFile(report, JSON.stringify({ path: paper.path, changed, ...(paper.wrong && { outside: true }), error: outcome.error }) + "\n", { mode: 0o600 });
      }
    }
    const lanes = await Promise.allSettled(Array.from({ length: Math.min(workers, papers.length) }, lane));
    for (const lane of lanes) if (lane.status === "rejected") throw lane.reason;
    counts.incomplete += papers.length - index;
    console.log(JSON.stringify({ ...counts, ...(scope && { scope }), categories, errors, head, bases, reportDirectory: session }));
    if (scope?.outsideChanged) process.exitCode = 3;
    else if (counts.incomplete || counts.checked === counts.unread) process.exitCode = 2;
    else if (counts.changed) process.exitCode = 1;
  } finally {
    for (const path of trees.values()) git("worktree", "remove", path);
    await rmdir(temp);
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 2; });
