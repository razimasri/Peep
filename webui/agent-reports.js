// Development aid: hand debugger reports to an agent through the library's
// database/agent-reports.json. Transient queue like attention.json; the
// correction itself is saved to the library separately (SQLite stays the source).
const NAME = "agent-reports.json";
const NOTE = "Debugger reports for an agent, one entry per source file, question revision and debugger session. " +
  "\"report\" is a peep-extraction-intent v7 report and \"notes\" are a person's whole-question notes (also open in question_flag): " +
  "read benchmark/extraction-errors.md (and its reading rules) before acting. Entries carry no page evidence: locate by source.sha256, " +
  "page and geometry; the full capture is in human_correction. Set status to \"addressed\" (with a short \"resolution\") or " +
  "\"deferred\" when done; the debugger shows that answer to the person. Peep replaces an entry only when the same debugger session reports again.";

// The queue entry for one debugger session on one question revision. It
// carries the report, the corrections and the person's whole-question notes,
// never the page evidence behind them (every object, font and glyph outline
// of each corrected page, megabytes a report): each correction keeps its own
// object, and human_correction keeps the full capture. With neither
// corrections nor notes the entry is empty, which withdraws it.
export function agentReportEntry({ source, revision = null, session, question = null, report = null, corrections = null, notes = [] }) {
  const entry = { key: [source.sha256, revision ?? "", session].join(":"),
    source: { filename: source.filename, sha256: source.sha256 }, revision, question };
  if (corrections) {
    const { originalEvidence, pageCaptures, savedRevision, ...kept } = corrections;
    const { diagnostics_json, ...run } = savedRevision?.run ?? {};
    entry.report = report;
    entry.corrections = { ...kept, savedRevision: savedRevision ? { ...savedRevision, run } : null };
  }
  if (notes.length) entry.notes = notes;
  return entry;
}
const empty = entry => entry.report == null && !entry.notes?.length;
const answered = report => ["addressed", "deferred"].includes(report?.status);

// What the queue says about one question of one source, newest first:
// open, addressed (with the developer's resolution) or deferred.
export function questionReports(reports, { sha256, question }) {
  return reports.filter(report => report?.source?.sha256 === sha256 && (report.question ?? null) === (question ?? null))
    .map(({ key, status, resolution, reported }) => ({ key, status: answered({ status }) ? status : "open",
      resolution: resolution ?? "", reported: reported ?? "" }))
    .sort((a, b) => b.reported.localeCompare(a.reported));
}

async function readText(folder) {
  try { return await (await (await folder.getFileHandle(NAME)).getFile()).text(); }
  catch (error) { if (error?.name !== "NotFoundError") throw error; return null; }
}
function parse(text) {
  if (!text?.trim()) return [];
  const parsed = JSON.parse(text);
  if (!Array.isArray(parsed?.reports)) throw new Error("no reports list");
  return parsed.reports;
}
// One writer at a time, across this tab's saves and other tabs.
const locked = work => globalThis.navigator?.locks ? navigator.locks.request("peep-agent-reports", work) : work();

// The queue as it stands, for showing its answers; empty when there is none
// or it does not parse. Never writes.
export async function readAgentReports(bank) {
  if (!bank?.dbDirectory) return [];
  try { return parse(await readText(bank.dbDirectory)); } catch { return []; }
}

// Files this session's entry as open, replacing its earlier one, and resolves
// to the queue's reports. An empty entry withdraws the session's entry
// instead. An empty entry, or onlyOpen, leaves an entry the developer has
// already answered as it is.
export function writeAgentReport(bank, entry, { onlyOpen = false } = {}) {
  return locked(async () => {
    const folder = bank?.dbDirectory;
    if (!folder) throw new Error("Open a writable library first.");
    if (await bank.handle.queryPermission({ mode: "readwrite" }) !== "granted")
      throw new Error("Peep has no write permission for the library folder.");
    const text = await readText(folder);
    let reports = [];
    try { reports = parse(text); }
    catch {
      // Never discard a file that does not parse: keep a copy first.
      const copy = await (await folder.getFileHandle(`agent-reports.invalid-${new Date().toISOString().replace(/[:.]/g, "-")}.json`,
        { create: true })).createWritable();
      await copy.write(text); await copy.close();
    }
    const now = new Date().toISOString();
    const index = reports.findIndex(report => report?.key === entry.key);
    if ((empty(entry) || onlyOpen) && (index < 0 || answered(reports[index]))) return reports;
    if (empty(entry)) reports.splice(index, 1);
    else reports.splice(index < 0 ? reports.length : index, 1, { ...entry, reported: now, status: "open" });
    try {
      const writer = await (await folder.getFileHandle(NAME, { create: true })).createWritable();
      await writer.write(JSON.stringify({ updated: now, library: bank.name ?? null, note: NOTE, reports }, null, 2));
      await writer.close();
    } catch (error) { throw new Error("Could not write " + NAME + " (a sync client may hold it): " + error.message); }
    return reports;
  });
}
