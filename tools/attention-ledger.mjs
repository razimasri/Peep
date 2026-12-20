#!/usr/bin/env node
// Private work ledgers for the attention-register development programme.
// attention.json is read only. addressed.json, in-progress.json and
// deferred.json in the same folder belong to this programme alone.
// Every write holds an exclusive lock file and replaces ledgers atomically.
//
//   node tools/attention-ledger.mjs status   DB
//   node tools/attention-ledger.mjs snapshot DB
//   node tools/attention-ledger.mjs claim    DB payload.json   {fingerprint, workstream, entries, intended_investigation, components}
//   node tools/attention-ledger.mjs complete DB payload.json   addressed record (same fingerprint releases its claim)
//   node tools/attention-ledger.mjs defer    DB payload.json   deferred record (same fingerprint releases its claim)
//   node tools/attention-ledger.mjs release  DB FINGERPRINT    drop a claim without recording completion
//   node tools/attention-ledger.mjs reconcile DB [HOURS]       clear claims already addressed/deferred; report stale ones
import { createHash, randomUUID } from "node:crypto";
import { copyFile, mkdir, open, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { hostname } from "node:os";
import { join } from "node:path";

const LEDGERS = { addressed: "addressed.json", progress: "in-progress.json", deferred: "deferred.json" };
const LOCK = "ledger.lock", STALE_LOCK_MS = 10 * 60_000;
const owner = `${hostname()}:${process.pid}`;
const now = () => new Date().toISOString();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function readJson(path, fallback) {
  try { return JSON.parse(await readFile(path, "utf8")); }
  catch (error) { if (error.code === "ENOENT") return fallback; throw error; }
}

async function writeAtomic(path, value) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  await writeFile(temporary, JSON.stringify(value, null, 2) + "\n", "utf8");
  await rename(temporary, path);
}

async function withLock(db, work) {
  const path = join(db, LOCK);
  for (let attempt = 0; ; attempt++) {
    try {
      const handle = await open(path, "wx");
      await handle.writeFile(JSON.stringify({ owner, at: now() }));
      await handle.close();
      break;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      const age = Date.now() - (await stat(path).catch(() => ({ mtimeMs: Date.now() }))).mtimeMs;
      if (age > STALE_LOCK_MS) { await rm(path, { force: true }); continue; }
      if (attempt > 120) throw new Error(`Ledger lock held: ${path}`);
      await sleep(500);
    }
  }
  try { return await work(); } finally { await rm(path, { force: true }); }
}

const empty = (key) => ({ version: 1, programme: "attention-development", updated: null, [key]: [] });

async function load(db) {
  return {
    addressed: await readJson(join(db, LEDGERS.addressed), empty("records")),
    progress: await readJson(join(db, LEDGERS.progress), empty("claims")),
    deferred: await readJson(join(db, LEDGERS.deferred), empty("records")),
  };
}

// Addressed/deferred are written before the claim is dropped, so an interruption
// leaves a claim that reconcile clears, never a lost outcome.
async function save(db, ledgers, names) {
  for (const name of names) {
    ledgers[name].updated = now();
    await writeAtomic(join(db, LEDGERS[name]), ledgers[name]);
  }
}

const upsert = (list, record) => {
  const index = list.findIndex((item) => item.fingerprint === record.fingerprint);
  if (index < 0) list.push(record); else list[index] = { ...record, history: [...(list[index].history ?? []), { ...list[index], history: undefined }] };
};

async function payload(path) {
  const value = JSON.parse(await readFile(path, "utf8"));
  if (!value.fingerprint) throw new Error("Payload needs a fingerprint.");
  return value;
}

const commands = {
  async status(db) {
    const { addressed, progress, deferred } = await load(db);
    return {
      addressed: addressed.records.map((r) => [r.fingerprint, r.disposition]),
      in_progress: progress.claims.map((c) => [c.fingerprint, c.claimed_by, c.claimed_at]),
      deferred: deferred.records.map((r) => [r.fingerprint, r.reason]),
    };
  },
  async snapshot(db) {
    const source = join(db, "attention.json");
    const bytes = await readFile(source);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const observed = now(), folder = join(db, "attention-snapshots");
    await mkdir(folder, { recursive: true });
    const name = `attention-${observed.replace(/[:.]/g, "-")}-${sha256.slice(0, 12)}.json`;
    await writeFile(join(folder, name), bytes);
    const parsed = JSON.parse(bytes.toString("utf8"));
    return withLock(db, async () => {
      const index = await readJson(join(folder, "index.json"), { snapshots: [] });
      index.snapshots.push({ file: name, sha256, observed, register_updated: parsed.updated, count: parsed.count });
      await writeAtomic(join(folder, "index.json"), index);
      return index.snapshots.at(-1);
    });
  },
  async claim(db, file) {
    const claim = await payload(file);
    return withLock(db, async () => {
      const ledgers = await load(db);
      const held = ledgers.progress.claims.find((c) => c.fingerprint === claim.fingerprint);
      if (held) throw new Error(`Already claimed by ${held.claimed_by} at ${held.claimed_at}`);
      const done = ledgers.addressed.records.find((r) => r.fingerprint === claim.fingerprint);
      if (done && !claim.reopen_reason) throw new Error(`Already addressed (${done.disposition}); give reopen_reason to revisit.`);
      ledgers.progress.claims.push({ ...claim, claimed_by: claim.claimed_by ?? owner, claimed_at: now() });
      await save(db, ledgers, ["progress"]);
      return { claimed: claim.fingerprint };
    });
  },
  async complete(db, file) {
    const record = await payload(file);
    return withLock(db, async () => {
      const ledgers = await load(db);
      upsert(ledgers.addressed.records, { ...record, recorded_at: now() });
      ledgers.deferred.records = ledgers.deferred.records.filter((r) => r.fingerprint !== record.fingerprint || record.keep_deferred);
      ledgers.progress.claims = ledgers.progress.claims.filter((c) => c.fingerprint !== record.fingerprint);
      await save(db, ledgers, ["addressed", "deferred", "progress"]);
      return { addressed: record.fingerprint };
    });
  },
  async defer(db, file) {
    const record = await payload(file);
    return withLock(db, async () => {
      const ledgers = await load(db);
      upsert(ledgers.deferred.records, { ...record, last_reviewed: record.last_reviewed ?? now() });
      ledgers.progress.claims = ledgers.progress.claims.filter((c) => c.fingerprint !== record.fingerprint);
      await save(db, ledgers, ["deferred", "progress"]);
      return { deferred: record.fingerprint };
    });
  },
  async release(db, fingerprint) {
    return withLock(db, async () => {
      const ledgers = await load(db);
      ledgers.progress.claims = ledgers.progress.claims.filter((c) => c.fingerprint !== fingerprint);
      await save(db, ledgers, ["progress"]);
      return { released: fingerprint };
    });
  },
  async reconcile(db, hours = "12") {
    return withLock(db, async () => {
      const ledgers = await load(db);
      const settled = new Set([...ledgers.addressed.records, ...ledgers.deferred.records].map((r) => r.fingerprint));
      const cleared = ledgers.progress.claims.filter((c) => settled.has(c.fingerprint)).map((c) => c.fingerprint);
      ledgers.progress.claims = ledgers.progress.claims.filter((c) => !settled.has(c.fingerprint));
      if (cleared.length) await save(db, ledgers, ["progress"]);
      const limit = Date.now() - Number(hours) * 3_600_000;
      const stale = ledgers.progress.claims.filter((c) => Date.parse(c.claimed_at) < limit)
        .map((c) => ({ fingerprint: c.fingerprint, claimed_by: c.claimed_by, claimed_at: c.claimed_at }));
      return { cleared_settled_claims: cleared, stale_claims_to_recover: stale };
    });
  },
};

const [command, db, argument, extra] = process.argv.slice(2);
if (!commands[command] || !db) {
  console.error("Usage: node tools/attention-ledger.mjs status|snapshot|claim|complete|defer|release|reconcile DB [ARG]");
  process.exit(2);
}
commands[command](db, argument, extra).then(
  (result) => console.log(JSON.stringify(result, null, 2)),
  (error) => { console.error(error.message); process.exit(1); },
);
