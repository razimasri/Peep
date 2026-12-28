#!/usr/bin/env node
// E7: compare committed Whiskers versions without opening a library.
import { execFileSync, fork } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { appendFile, mkdir, mkdtemp, readFile, realpath, rmdir, stat } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, resolve, sep } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const root = fileURLToPath(new URL("../", import.meta.url));
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  base: { type: "string" }, full: { type: "boolean" }, repeat: { type: "boolean" },
  merge: { type: "boolean" }, diff: { type: "string" }, workers: { type: "string" }, help: { type: "boolean" },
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
    const group = JSON.stringify([row.board ?? (match ? "Cambridge" : "other"), row.subject ?? match?.[1],
      row.type ?? match?.[3], year ? Math.floor(year / 5) : null, !!row.fitted || fitted.has(name)]);
    const paper = { file, path: row.path, blind: !!row.blind, rank: rank(row.path), fitted: !!row.fitted || fitted.has(name),
      family: JSON.stringify([row.board ?? (match ? "Cambridge" : "other"), row.type ?? match?.[3]]) };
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
  const buckets = [...groups.values()].map(group => group.sort(order));
  const chosen = new Set(heavy ? [heavy] : []);
  // Include small boards even when a large board has hundreds of strata.
  const rounds = buckets.flatMap(group => group.map((paper, round) => ({ paper, round })))
    .sort((a, b) => a.round - b.round || order(a.paper, b.paper));
  const families = new Set();
  for (const { paper } of rounds) {
    if (chosen.size >= 200) break;
    if (!families.has(paper.family)) chosen.add(paper);
    families.add(paper.family);
  }
  // Reserve space for fitted cases, then take one per stratum per round.
  for (const { paper } of rounds) if (paper.fitted && chosen.size < 50) chosen.add(paper);
  for (const { paper } of rounds) if (chosen.size < 200) chosen.add(paper);
  return [...chosen];
}

function worker() {
  let child, count = 0;
  function close() {
    child?.kill("SIGKILL");
    child = null;
    count = 0;
  }
  function check(job, timeout) {
    if (count >= 20 || job.repeat) close();
    child ??= fork(new URL("./regression-worker.mjs", import.meta.url), [], {
      stdio: ["ignore", "ignore", "ignore", "ipc"], execArgv: ["--max-old-space-size=768"],
    });
    count++;
    return new Promise(resolve => {
      const process = child;
      const timer = setTimeout(() => finish({ error: "timeout" }), timeout);
      const crash = () => finish({ error: "worker" });
      function finish(result) {
        clearTimeout(timer);
        process.off("message", finish);
        process.off("exit", crash);
        process.off("error", crash);
        if (result.error) close();
        resolve(result);
      }
      process.once("message", finish);
      process.once("exit", crash);
      process.once("error", crash);
      process.send(job);
    });
  }
  return { check, close };
}

async function main() {
  if (values.help || positionals.length !== 1) {
    console.log("node tools/regression.mjs LIST.jsonl [--base COMMIT | --merge | --repeat] [--diff PATH] [--full] [--workers N]");
    if (!values.help) process.exitCode = 2;
    return;
  }
  const workers = Number(values.workers ?? 2);
  if (!Number.isInteger(workers) || workers < 1 || workers > (smoke ? 2 : 8)) throw Error("Invalid worker count");
  if ([values.base, values.merge, values.repeat].filter(Boolean).length > 1 ||
      (values.diff && (values.merge || values.repeat)) || (values.repeat && !smoke)) throw Error("Incompatible options");
  const head = git("rev-parse", "HEAD");
  const commit = ref => git("rev-parse", "--verify", "--end-of-options", ref + "^{commit}");
  const bases = values.merge ? [commit("HEAD^1"), commit("HEAD^2")] :
    [values.repeat ? head : values.base ? commit(values.base) : git("merge-base", "origin/main", head)];
  if (!values.repeat && bases.includes(head)) throw Error("No distinct base; specify --base COMMIT or --repeat");
  const papers = await select(resolve(positionals[0]));
  const cache = join(homedir(), ".cache", "peep", "e7-v1", process.versions.node);
  await mkdir(cache, { recursive: true, mode: 0o700 });
  const session = await mkdtemp(join(cache, "report-"));
  const report = join(session, "changes.jsonl");
  const temp = await mkdtemp(join(tmpdir(), "peep-e7-"));
  const trees = new Map(), pool = [];
  const counts = { selected: papers.length, checked: 0, changed: 0, unread: 0, newlyUnread: 0, incomplete: 0, timeout: 0 };
  const categories = {}, errors = {};
  try {
    for (const id of new Set([...bases, head])) {
      const path = join(temp, id);
      git("worktree", "add", "--quiet", "--detach", path, id);
      trees.set(id, path);
    }
    const versions = [...bases, head].map(commit => ({ commit, root: trees.get(commit) }));
    const deadline = smoke ? Date.now() + 600000 : Infinity;
    let index = 0;
    async function lane() {
      const runner = worker();
      pool.push(runner);
      while (index < papers.length && Date.now() < deadline) {
        const paper = papers[index++];
        let outcome;
        try {
          const file = await realpath(paper.file);
          const info = await stat(file);
          if (file.split(sep).includes("import") || !file.toLowerCase().endsWith(".pdf") || !info.isFile() ||
              (smoke && info.size > 64 * 1024 * 1024)) throw Error("ineligible");
          const check = versions => runner.check({ file, versions, cache, repeat: values.repeat, diff: !!values.diff },
            Math.max(1, Math.min(90000, deadline - Date.now())));
          if (values.repeat) {
            const first = await check(versions.slice(0, 1));
            outcome = first.error ? first : await check(versions.slice(1));
            if (!outcome.error) outcome.results.unshift(first.results[0]);
          } else outcome = await check(versions);
        } catch (error) { outcome = { error: error.code ?? "input" }; }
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
          if (previous.some(p => p.whole === current.whole)) continue;
          counts.changed++;
          const keys = new Set([current, ...previous].flatMap(p => Object.keys(p.parts)));
          changed = [...keys].filter(key => previous.every(p => p.parts[key] !== current.parts[key]));
          if (!changed.length) changed.push(values.merge ? "combination" : "other");
          if (!paper.blind) for (const key of changed) categories[key] = (categories[key] ?? 0) + 1;
          if (outcome.lines) console.log(outcome.lines.join("\n"));
        }
        if (!paper.blind) await appendFile(report, JSON.stringify({ path: paper.path, changed, error: outcome.error }) + "\n", { mode: 0o600 });
      }
    }
    const lanes = await Promise.allSettled(Array.from({ length: Math.min(workers, papers.length) }, lane));
    for (const lane of lanes) if (lane.status === "rejected") throw lane.reason;
    counts.incomplete += papers.length - index;
    console.log(JSON.stringify({ ...counts, categories, errors, head, bases, reportDirectory: session }));
    if (counts.incomplete || counts.checked === counts.unread) process.exitCode = 2;
    else if (counts.changed) process.exitCode = 1;
  } finally {
    for (const runner of pool) runner.close();
    for (const path of trees.values()) git("worktree", "remove", path);
    await rmdir(temp);
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 2; });
