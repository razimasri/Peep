// Hosted viewer: follow the active library without running the importer here.
import { request } from "./server-files.js";
import { activity } from "./activity.js";
import { showTimings } from "./hosted-performance.js";

const $ = (id) => document.getElementById(id);
const logImportTimings = new URLSearchParams(location.search).get("importTimings") === "1";
export function createImportViewer({ getBank, reload, readingSaved, show }) {
  let poll, generation = 0, revision, refreshing = false, lastRefresh = -Infinity, refreshCost = 0, readingsShown;
  async function remote(action, value) {
    const bank = getBank(), sequence = generation;
    if (!bank?.handle) return;
    try {
      const body = action === "priority" ? { action, priority:value } : action === "confirm" ? { action, recordings:value }
        : action === "approve" ? { action, updates:value } : action === "retry" ? { action, key:value } : { action, paused:value };
      // A status poll left unanswered (a connection lost while the computer
      // slept) must fail, so the next one can succeed.
      const options = action ? { method:"POST", body:JSON.stringify(body) } : { signal:AbortSignal.timeout(20000) };
      const state = await (await request("jobs",bank.handle.path,options)).json();
      if (sequence !== generation) return;
      if (state.inactive) state.error = "Hosted is not watching this library. Pause any other library, then refresh the import folder.";
      if (logImportTimings) showTimings(state);
      show(state);
      $("import-status").textContent = state.error || state.summary || "Connecting to the Ubuntu importer…";
      // Keep polling Activity, but coalesce library downloads while away.
      // Leave revision unchanged so the next visible poll catches up.
      if (revision !== undefined && (document.hidden || !$("settings").hidden)) return;
      // Activity remains live. Coalesce expensive viewer downloads during a
      // burst, then catch up on the first idle report, including after pause.
      // Reading a large library again takes half a minute and holds up the
      // importer's save meanwhile, so wait ten times as long as the last one took.
      if (state.busy && !state.requestedPause && performance.now() - lastRefresh < Math.max(30000, 10 * refreshCost)) return;
      if (state.revision !== undefined && revision !== state.revision && !refreshing) {
        const previous = revision, readingCount = state.output?.readings;
        revision = state.revision;
        if (previous === undefined) readingsShown = readingCount;
        else {
          refreshing = true;
          const started = performance.now();
          try {
            const refreshed = await reload();
            if (sequence !== generation) return;
            if (refreshed === false) revision = previous;
            else {
              if (readingsShown !== readingCount) { readingsShown = readingCount; await readingSaved(); }
              if (sequence !== generation) return;
              lastRefresh = performance.now();
              refreshCost = lastRefresh - started;
              console.info(`[Peep timing] viewer refresh | ms: total=${Math.round(lastRefresh - started)}`);
            }
          } finally { if (sequence === generation) refreshing = false; }
        }
      }
    } catch (error) {
      if (sequence !== generation) return;
      activity.remote({error:error.message});
      $("import-status").textContent = error.message;
    }
  }
  return {
    remote,
    watch() {
      clearInterval(poll);
      void remote("watch");
      // A tick long overdue means the computer slept (a hidden tab's timers
      // still run every minute). A library refresh cut off by the sleep may
      // never settle: stop waiting for it, so this poll catches up at once.
      let last = Date.now();
      poll = setInterval(() => {
        const now = Date.now();
        if (now - last > 90000) { refreshing = false; lastRefresh = -Infinity; }
        last = now;
        void remote();
      }, 3000);
    },
    reset() {
      clearInterval(poll);
      generation++;
      revision = undefined;
      refreshing = false;
      lastRefresh = -Infinity;
      refreshCost = 0;
    },
  };
}
