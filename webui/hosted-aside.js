import { request } from "./server-files.js";
import { versions } from "./whiskers/versions.js";

// Hosted only. The importer's browser is new at every start, so the server
// (tools/hosted/import-worker.mjs) remembers the files the page was reading
// when it died or stopped reporting. A file in flight at two such stops in a
// row is set aside: the server names it at the page's start and in the answer
// to each report, and the page leaves it unread until the engine's versions
// change or a person retries it. The viewer lists it, with the retry.
let aside = new Set(globalThis.PEEP_WORKER?.aside ?? []), version = 0;

// stamp: the file's size and date, so a replaced file is read again.
export const importKey = (path, stamp) => "import:" + JSON.stringify([path, stamp]);
export const updateKey = sha256 => "update:" + sha256;
export const opinionKey = signature => "opinion:" + signature;
export const isAside = key => aside.has(key);
// The originals (sha256) whose updates are set aside.
export const asideUpdates = () => [...aside].filter(key => key.startsWith("update:")).map(key => key.slice("update:".length));
// Changes with the list, for plans made from it.
export const asideVersion = () => version;
// The server's current list; true when it differs from the one held.
export function setAside(keys) {
  if (!Array.isArray(keys) || (keys.length === aside.size && keys.every(key => aside.has(key)))) return false;
  aside = new Set(keys);
  version++;
  return true;
}
export const ASIDE_MESSAGE = "The importer stopped twice while reading this file, so Peep set it aside and carried on. "
  + "It is read again when Peep's readers change, or when you choose Try again.";

// A PDF can stop Chromium before the next Activity heartbeat. Wait for the
// server to acknowledge the active set before handing bytes to any reader.
// Concurrent starts in one turn share a message; revisions order replies
// against concurrent finishes and the slower periodic report.
const active = new Map();
let revision = 0, pending;
export const engineId = globalThis.PEEP_WORKER
  ? crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(versions().components)))
    .then(bytes => Array.from(new Uint8Array(bytes, 0, 8), byte => byte.toString(16).padStart(2, "0")).join(""))
  : null;

export function readingSnapshot() {
  return { readingRevision: revision, reading: [...new Map([...active.values()].map(file => [file.key, file])).values()] };
}

function announce() {
  revision++;
  pending ??= engineId.then(async engine => {
    pending = undefined;
    const body = JSON.stringify({ ...readingSnapshot(), engine });
    const response = await request("reading", "", { method: "POST", body });
    await response.body?.cancel();
  });
  return pending;
}

export async function whileReading(key, name, read) {
  if (!globalThis.PEEP_WORKER) return read();
  const token = Symbol();
  active.set(token, { key, name });
  try {
    try { await announce(); }
    catch (cause) {
      throw Object.assign(new Error("Could not register the document with Hosted.", { cause }), { name: "LibraryBusy", host: true });
    }
    return await read();
  } finally {
    active.delete(token);
    // The next heartbeat also reconciles finishes. A failed notification
    // must never turn a successful publication into a failed one.
    void announce().catch(error => console.warn(error.message));
  }
}
