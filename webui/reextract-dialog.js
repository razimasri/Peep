import { ExtractionClient } from "./extraction-client.js";
import { readFileSnapshot } from "./file-snapshot.js";
import { checkSidecars } from "./library-storage.js";
import { openSqlite } from "./peep-folders.js";
import { readQuestion } from "./browse-questions.js";
import { button, diagnosticDetails, digest, element } from "./ui.js";
import { developerMode } from "./development-engine.js";

// Explicit, private review. No activation request or database writer is used.
export async function reextractDialog(bank, source, renderParts) {
  const dialog = element("dialog", "", "debugger-dialog");
  const status = element("p", "Re-extracting into a private review image…");
  status.setAttribute("role", "status");
  const body = element("div", "", "dialog-body");
  const header = element("header", "", "panel-header");
  header.append(element("h2", "Re-extract · " + source.name), button("Close", () => dialog.close()));
  dialog.append(header, body); body.append(status);
  const client = new ExtractionClient(({ phase }) => { status.textContent = "Re-extracting · " + phase; });
  let db, inspection, stopped = false, sequence = 0;
  const urls = [];
  dialog.addEventListener("close", () => {
    stopped = true; sequence++; client.cancel(); inspection?.close(); db?.close();
    urls.forEach(url => URL.revokeObjectURL(url)); dialog.remove();
  }, { once: true });
  document.body.append(dialog); dialog.showModal();
  try {
    const handle = bank.dbHandle;
    if (bank.closed || !handle || source.kind !== "question_paper") throw new Error("Open a writable question-paper library first.");
    await checkSidecars(bank.dbDirectory, handle.name);
    const original = await readFileSnapshot(() => bank.files.read("repository/" + source.path), "original PDF");
    if (!original || original.size !== source.size || await digest(original) !== source.sha256)
      throw new Error("Original missing or changed. The library has not been modified.");
    const baseline = await readFileSnapshot(() => handle.getFile(), "library database", { bytes: true });
    if (stopped) return;
    const file = new File([original], source.name, { type: "application/pdf" });
    const candidate = await client.preparePrivateRevision(baseline, file);
    if (stopped || bank.closed || bank.dbHandle !== handle) return;
    if (candidate.status !== "revision_candidate" || candidate.publication?.eligible !== false ||
        candidate.documentId !== source.id || candidate.verification.sourceSha256 !== source.sha256 ||
        await digest(candidate.image) !== candidate.verification.candidateSha256)
      throw new Error("Private revision verification failed. The library has not been modified.");
    const SQL = await openSqlite(); if (stopped) return;
    db = new SQL.Database(candidate.image); db.run("PRAGMA query_only=ON; PRAGMA trusted_schema=OFF");
    status.textContent = "Re-extracted · " + candidate.extractionStatus + ". Private preview only; saved revisions are unchanged. Review-required output cannot replace them.";
    const choose = document.createElement("select"); choose.setAttribute("aria-label", "Re-extracted question");
    for (const link of candidate.verification.revisions) {
      const label = db.exec("SELECT printed_label FROM question WHERE id=?", [link.questionId])[0].values[0][0];
      choose.add(new Option("Question " + label, String(link.candidateRevisionId)));
    }
    const content = element("div", "", "question-content"), overlay = element("div");
    body.append(choose, content, overlay, diagnosticDetails("Private re-extraction diagnostics", {
      source: source.name, status: candidate.extractionStatus, verification: candidate.verification,
      publication: candidate.publication,
    }));
    function show() {
      const current = ++sequence; inspection?.close(); inspection = null;
      content.replaceChildren(); overlay.replaceChildren();
      const revision = readQuestion(db, Number(choose.value), source.id);
      renderParts(revision.parts, content, async ({ path, media_type }) => {
        if (stopped || current !== sequence) return null;
        const bytes = db.exec("SELECT c.content FROM local_file f JOIN file_content c ON c.file_id=f.id WHERE f.relative_path=?", [path])[0]?.values[0]?.[0];
        if (!bytes) return null;
        const url = URL.createObjectURL(new Blob([bytes], { type: media_type })); urls.push(url); return url;
      });
      if (developerMode) overlay.append(button("Debug re-extracted question", async () => {
        const { pdfjsInspection } = await import("./pdfjs-inspection.js");
        if (stopped || current !== sequence) return;
        inspection?.close(); overlay.replaceChildren();
        inspection = pdfjsInspection(file, revision.page, revision); overlay.append(inspection.panel);
      }));
      else overlay.append(element("p", "Enable Developer mode in Settings to inspect source regions and record corrections."));
    }
    choose.onchange = show; show();
  } catch (error) {
    if (!stopped) status.textContent = (error.name === "RevisionHeld" ? "Held for review: " : "Re-extraction failed: ") + error.message;
  } finally { client.cancel(); }
}
