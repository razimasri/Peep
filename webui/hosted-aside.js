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
export const isAside = key => aside.has(key);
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
