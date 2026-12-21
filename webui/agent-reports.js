// Development aid: hand debugger reports to an agent through the library's
// database/agent-reports.json. Transient queue like attention.json; the
// correction itself is saved to the library separately (SQLite stays the source).
const NOTE = "Debugger reports for an agent. Each entry is a peep-extraction-intent v7 report: read benchmark/extraction-errors.md " +
  "(and its reading rules) before acting. Set status to \"addressed\" (with a short \"resolution\") or \"deferred\" when done; " +
  "Peep replaces an entry only when the same debugger session reports again.";

export async function writeAgentReport(bank, entry) {
  const folder = bank?.dbDirectory;
  if (!folder) throw new Error("Open a writable library first.");
  if (await bank.handle.queryPermission({ mode: "readwrite" }) !== "granted")
    throw new Error("Peep has no write permission for the library folder.");
  const name = "agent-reports.json";
  let text = null;
  try { text = await (await (await folder.getFileHandle(name)).getFile()).text(); }
  catch (error) { if (error?.name !== "NotFoundError") throw error; }
  let reports = [];
  if (text?.trim()) {
    try {
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed?.reports)) throw new Error("no reports list");
      reports = parsed.reports;
    } catch {
      // Never discard a file that does not parse: keep a copy first.
      const copy = await (await folder.getFileHandle(`agent-reports.invalid-${new Date().toISOString().replace(/[:.]/g, "-")}.json`,
        { create: true })).createWritable();
      await copy.write(text); await copy.close();
    }
  }
  const now = new Date().toISOString();
  const next = { ...entry, reported: now, status: "open" };
  const index = reports.findIndex(report => report?.key === entry.key);
  if (index >= 0) reports[index] = next; else reports.push(next);
  try {
    const writer = await (await folder.getFileHandle(name, { create: true })).createWritable();
    await writer.write(JSON.stringify({ updated: now, library: bank.name ?? null, note: NOTE, reports }, null, 2));
    await writer.close();
  } catch (error) { throw new Error("Could not write " + name + " (a sync client may hold it): " + error.message); }
}
