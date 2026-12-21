import { button, documentTypes, element } from "./ui.js";
import { copyToImport } from "./peep-folders.js";

function match(classification, placement, kind) {
  if (classification.validation?.state !== "verified") return "Identity needs review";
  if ((classification.board ?? "Cambridge") !== placement[0] || classification.kind !== kind) return "Different board or document type";
  const metadata = classification.metadata;
  if (!metadata?.syllabus?.includes(placement[1])) return "Different syllabus";
  const identity = classification.paper ?? classification.series;
  for (const index of [2, 3, 4, 5]) {
    if (placement[index] == null || placement[index] === "") continue;
    // Session-wide reports/thresholds do not need a component.
    if (index >= 4 && !["question_paper", "mark_scheme", "confidential_instructions"].includes(kind)) continue;
    if (String(identity?.[index] ?? "") !== String(placement[index])) return "Different or unconfirmed paper placement";
  }
  return null;
}

export function createSourceDiscovery({ getBank, staged }) {
  const dialog = element("dialog");
  dialog.setAttribute("aria-label", "Find missing sources");
  const header = element("header", "", "panel-header");
  header.append(element("h2", "Find missing sources"));
  const close = button("Close", () => { controller?.abort(); dialog.close(); });
  header.append(close);
  const body = element("div", "", "dialog-body");
  const summary = element("p");
  const status = element("p", "", "muted");
  status.setAttribute("role", "status");
  const candidates = element("div");
  const cancel = button("Cancel", () => { controller?.abort(); status.textContent = "Discovery cancelled. Nothing further will be added."; });
  body.append(summary, status, cancel, candidates);
  dialog.append(header, body);
  document.body.append(dialog);
  let controller;
  dialog.addEventListener("cancel", () => controller?.abort());

  async function json(response) {
    if (!response.ok) {
      const error = await response.json().catch(() => null);
      throw new Error(error?.error ?? "Source service unavailable. Run Peep with tools/serve.mjs for discovery.");
    }
    return response.json();
  }
  async function open(placement, kind) {
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    const bank = getBank();
    candidates.replaceChildren();
    summary.textContent = [placement[0], placement[1], placement[2], placement[3], placement[4], placement[5],
      documentTypes[kind] ?? kind].filter(Boolean).join(" · ");
    status.textContent = "Searching official public sources…";
    cancel.hidden = false;
    dialog.showModal();
    try {
      const result = await json(await fetch("/api/sources/search?code=" + encodeURIComponent(placement[1]), { signal }));
      if (signal.aborted) return;
      if (!result.candidates?.length) {
        status.textContent = "No public candidates found. " + result.note + (result.failures?.length ? " " + result.failures[0] : "");
        return;
      }
      status.textContent = result.candidates.length + " candidates found. Check a candidate to verify its cover before importing.";
      const checks = [], additions = [];
      const checkAll = button("Check candidates", async () => {
        checkAll.disabled = true;
        const limit = Math.min(checks.length, 12);
        for (let index = 0; index < limit && !signal.aborted; index++) {
          status.textContent = "Checking candidate " + (index + 1) + " of " + limit + "…";
          await checks[index]();
        }
        if (!signal.aborted) status.textContent = additions.length + " verified matches ready. " +
          (checks.length > limit ? "Remaining candidates can be checked individually." : "");
      });
      const addAll = button("Add verified matches", async () => {
        addAll.disabled = true;
        for (const add of additions) {
          if (signal.aborted) break;
          await add();
        }
        if (!signal.aborted) addAll.disabled = false;
      });
      addAll.disabled = true;
      candidates.append(checkAll, addAll);
      const hint = candidate => {
        const name = candidate.name.toLowerCase();
        const roles = { question_paper: /question|qp/, mark_scheme: /mark|ms/, examiner_report: /report|er/, syllabus: /syllabus/, grade_threshold: /threshold|gt/ };
        return (roles[kind]?.test(name) ? 3 : 0) + (placement[2] && name.includes(String(placement[2])) ? 2 : 0);
      };
      result.candidates.sort((a, b) => hint(b) - hint(a));
      for (const candidate of result.candidates) {
        const row = element("section", "", "catalogue-document");
        const link = element("a", candidate.name);
        link.href = candidate.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        const note = element("p", "Not checked", "muted");
        const verify = button("Check and download", async () => {
          if (verify.hidden || verify.disabled || signal.aborted) return;
          verify.disabled = true;
          note.textContent = "Downloading and checking printed identity…";
          try {
            const response = await fetch("/api/sources/pdf?url=" + encodeURIComponent(candidate.url), { signal });
            if (!response.ok) { await json(response); return; }
            const file = new File([await response.blob()], candidate.name, { type: "application/pdf" });
            if (signal.aborted) return;
            const classification = await bank.databaseClient.inspect(file);
            if (signal.aborted || bank !== getBank()) return;
            const issue = match(classification, placement, kind);
            if (issue) { note.textContent = issue + " · not added"; return; }
            if (bank.documents.some(doc => doc.sha256 === classification.sha256)) {
              note.textContent = "Already in library"; return;
            }
            note.textContent = "Verified match";
            verify.hidden = true;
            const add = button(bank.handle ? "Add to import folder" : "Save verified PDF", async () => {
              if (add.dataset.added) return;
              add.disabled = true;
              try {
                if (bank !== getBank() || signal.aborted) return;
                if (bank.handle) {
                  if (await bank.handle.requestPermission({ mode: "readwrite" }) !== "granted") throw new Error("Write access was declined.");
                  const copied = await copyToImport(bank, file);
                  note.textContent = copied.added ? "Added to " + copied.path + " · import will check publication" : "Already in import folder";
                  staged();
                  add.dataset.added = "true";
                } else {
                  const url = URL.createObjectURL(file), download = element("a");
                  download.href = url; download.download = file.name; download.click();
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                  note.textContent = "Download requested · add the PDF to your writable library's import folder";
                  add.dataset.added = "true";
                }
              } catch (error) { note.textContent = error.message; add.disabled = false; }
            });
            row.append(add);
            additions.push(add.onclick);
            addAll.disabled = false;
          } catch (error) {
            if (!signal.aborted) note.textContent = error.message;
          } finally { verify.disabled = false; }
        });
        checks.push(verify.onclick);
        row.append(link, note, verify);
        candidates.append(row);
      }
    } catch (error) {
      if (!signal.aborted) status.textContent = error.message;
    } finally { cancel.textContent = signal.aborted ? "Cancelled" : "Cancel checks"; }
  }
  return {
    control(placement, kind) {
      if (placement[0] !== "Cambridge" || !/^\d{4}$/.test(placement[1] ?? "")) return null;
      return button("Find missing sources", () => void open([...placement], kind));
    },
  };
}
