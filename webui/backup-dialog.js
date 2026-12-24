// "Backups…" (Hosted): copies of the library's database, made now or on a
// schedule by the server (tools/hosted/backup.mjs), and putting one back.
import { button, element } from "./ui.js";
import { count, size } from "./export-dialog.js";
import { hostedViewer, request } from "./server-files.js";

const $ = (id) => document.getElementById(id);
const when = (date) => new Date(date).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

export function installBackupDialog(currentBank, notify) {
  const dialog = $("backup-dialog");
  let bank, following = false;
  const server = async (body) => (await request("backups", bank.handle.path, body && { method: "POST", body: JSON.stringify(body) })).json();

  function show(state) {
    const { folder, sameDisk, every, keep, backups, failed, running, progress, error, done, restored, kept } = state, bar = $("backup-progress");
    $("backup-start").disabled = $("backup-options").disabled = running || !folder;
    $("backup-cancel").hidden = !running;
    $("backup-every").value = every;
    $("backup-keep").value = keep;
    $("backup-place").textContent = !folder
      ? "No backup folder is set yet. On the server, write the path of an existing folder, best on another drive, into ~/.config/peep-hosted/backup-root, then open this again."
      : `Saved in ${folder} on the server.${sameDisk ? " This is on the same drive as the library, so it does not protect against losing that drive." : ""}`;
    bar.hidden = !running;
    if (running && progress.value) { bar.max = progress.max; bar.value = progress.value; } else bar.removeAttribute("value");
    $("backup-status").textContent = running ? `${progress.label}${progress.unit ? ` · ${size(progress.value)} of ${size(progress.max)}` : ""}…`
      : error ? "Not finished. " + error
      : restored ? `Restored. The database it replaced is kept as ${kept}, in the library’s database folder.`
      : failed ? `The last backup failed on ${when(failed.at)}. ${failed.message}`
      : done ? "Backed up and checked." : "";
    $("backup-list").replaceChildren(...backups.length ? backups.map((backup) => {
      const row = element("li"), restore = button("Restore…", () => void put(backup));
      restore.disabled = Boolean(running);
      restore.setAttribute("aria-label", `Restore the backup of ${when(backup.created)}`);
      row.append(element("strong", when(backup.created)),
        element("span", `${count(backup.questions, "question")} · ${count(backup.papers, "paper")} · ${size(backup.size)}${backup.scheduled ? " · scheduled" : ""}`, "muted"), restore);
      return row;
    }) : [element("li", folder ? "No backups yet." : "", "muted")]);
  }
  // The server carries on when this dialog or tab closes.
  async function follow(first) {
    if (following) return;
    following = true;
    try {
      let state = await first;
      for (show(state); state.running; show(state)) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        state = await server();
      }
      return state;
    } catch (error) { $("backup-status").textContent = error.message; }
    finally { following = false; }
  }
  async function put({ id, created }) {
    if (!window.confirm(`Replace this library’s database with the backup of ${when(created)}?\n\nAnything saved since then leaves the library: papers imported, corrections and notes. The present database is kept beside it.`)) return;
    const state = await follow(server({ action: "restore", id }));
    if (state?.restored !== id) return;
    window.alert(`Restored the backup of ${when(created)}. Peep will now reload.`);
    location.reload();
  }
  const save = async () => {
    try { show(await server({ action: "settings", every: Number($("backup-every").value), keep: Number($("backup-keep").value) })); }
    catch (error) { $("backup-status").textContent = error.message; }
  };
  $("backup-every").onchange = $("backup-keep").onchange = save;
  $("backup-start").onclick = () => void follow(server({ action: "start" }));
  $("backup-cancel").onclick = () => void server({ action: "cancel" }).catch((error) => { $("backup-status").textContent = error.message; });
  $("backup-library").onclick = () => {
    bank = currentBank();
    if (!bank?.handle) return;
    dialog.showModal();
    void follow(server());
  };
  // A failed backup is said once as the library opens, not only in the dialog.
  return async (opened) => {
    $("backup-library").hidden = !hostedViewer || !opened.handle;
    if (!hostedViewer || !opened.handle || following) return;
    bank = opened;
    const state = await server().catch(() => null);
    if (state?.failed && currentBank() === opened) notify(`The last backup of this library failed: ${state.failed.message} See Backups in the Catalogue.`);
  };
}
