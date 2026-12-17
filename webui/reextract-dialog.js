import { prepareJsRevisionReview } from "./revision-preflight.js";
import { openSqlite } from "./peep-folders.js";
import { readQuestion } from "./browse-questions.js";
import { button, diagnosticDetails, element } from "./ui.js";
import { developerMode } from "./development-engine.js";

// Only the explicit Replace action commits the exact result shown here.
export async function reextractDialog(bank, source, renderParts, refresh, visibleQuestion, canCommit) {
  const dialog = element("dialog", "", "debugger-dialog");
  const status = element("p", "Re-extracting into a private review image…");
  status.setAttribute("role", "status");
  const body = element("div", "", "dialog-body");
  const header = element("header", "", "panel-header");
  const close = button("Close", () => dialog.close());
  header.append(element("h2", "Re-extract · " + source.name), close);
  dialog.append(header, body); body.append(status);
  const controller = new AbortController();
  let db, inspection, stopped = false, sequence = 0, saving = false;
  dialog.addEventListener("cancel", event => { if (saving) event.preventDefault(); });
  const urls = [];
  dialog.addEventListener("close", () => {
    stopped = true; sequence++; controller.abort(); inspection?.close(); db?.close();
    urls.forEach(url => URL.revokeObjectURL(url)); dialog.remove();
  }, { once: true });
  document.body.append(dialog); dialog.showModal();
  try {
    const review = await prepareJsRevisionReview(bank, source, controller.signal, visibleQuestion);
    if (stopped || bank.closed) return;
    const { candidate, original: file } = review;
    const SQL = await openSqlite(); if (stopped) return;
    db = new SQL.Database(candidate.image); db.run("PRAGMA query_only=ON; PRAGMA trusted_schema=OFF");
    status.textContent = "Re-extracted · " + candidate.extractionStatus + ". Review the result, then replace the saved extraction. Previous revisions are retained; extraction review status is not changed.";
    const replace = button("Replace saved extraction", async () => {
      if (saving || !canCommit()) { status.textContent = "Finish the current import and keep this library selected before replacing."; return; }
      saving = true; replace.disabled = true; close.disabled = true;
      status.textContent = "Replacing saved extraction…";
      try {
        const result = await review.commit();
        status.textContent = "Saved " + result.verification.questionCount + " replacement revisions · " + result.extractionStatus +
          ". Previous revisions retained." + (result.warning ? " " + result.warning : "");
        if (result.reloaded) {
          try { await refresh(); }
          catch (error) { status.textContent += " Saved, but refresh failed; reopen the library. " + error.message; }
        }
      } catch (error) {
        status.textContent = (error.name === "PublicationUnknown" ? "Save outcome unknown; reopen before retrying. " : "Replacement not completed. ") + error.message;
      } finally { saving = false; close.disabled = false; }
    });
    header.prepend(replace);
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
  }
}
