export const documentTypes = {
  question_paper: "Question paper",
  mark_scheme: "Mark scheme",
  examiner_report: "Examiner report",
  grade_threshold: "Grade threshold",
  syllabus: "Syllabus",
  confidential_instructions: "Confidential instructions",
  erratum: "Erratum",
  pre_release_material: "Pre-release material",
  administrative_notice: "Administrative notice",
  archive: "ZIP archive",
  resource: "Resource",
  other: "Unidentified document",
};

export const paperKey = (identity) => identity ? JSON.stringify(identity) : "";
export const seriesKey = (identity) => identity ? JSON.stringify(identity.slice(0, 4)) : "";

const activityCounts = new Map();
const activityProgress = new Map();

export function setActivityProgress(source, update) {
  if (source === null) activityProgress.clear();
  else if (update.total !== undefined || activityProgress.has(source)) {
    activityProgress.set(source, { completed: 0, total: 0, active: false, indeterminate: false,
      ...activityProgress.get(source), ...update });
  }
  const imports = activityProgress.get("imports");
  const checks = activityProgress.get("checks");
  const showingImports = imports?.active || (!checks?.active && imports?.total);
  const { total = 0, completed = 0, active = false, indeterminate = false } =
    (showingImports ? imports : checks) ?? {};
  const preparing = active && indeterminate;
  const title = showingImports ? "Import progress" : "Import folder checks";
  const heading = document.getElementById("activity-progress-title");
  if (heading.textContent !== title) heading.textContent = title;
  const progress = document.getElementById("overall-progress");
  progress.max = Math.max(total, 1);
  if (preparing) progress.removeAttribute("value");
  else progress.value = Math.min(completed, total);
  const count = document.getElementById("overall-progress-count");
  const label = preparing ? "Preparing…" : total ? `${completed} of ${total} ${showingImports ? "processed" : "checked"}` : "No work queued";
  if (count.textContent !== label) count.textContent = label;
  const status = document.getElementById("overall-progress-status");
  const message = active ? (showingImports ? "Importing documents" : "Checking the import folder")
    : completed < total ? (showingImports ? "Import stopped" : "Folder check stopped")
    : total ? (showingImports ? "See individual import results below." : "Folder check finished.") : "No import folder work in progress";
  if (status.textContent !== message) status.textContent = message;
}

export function setActivityCount(source, count) {
  activityCounts.set(source, count);
  const total = [...activityCounts.values()].reduce((sum, value) => sum + value, 0);
  const badge = document.getElementById("active-count");
  badge.hidden = !total;
  badge.textContent = total;
}

const names = { s: "May/June", m: "February/March", w: "October/November" };

export const sessionLabel = (board, code) => board === "Cambridge" && Object.hasOwn(names, code) ? names[code] : code;

export function paperLabel(identity) {
  if (!identity) return "";
  const [board, syllabus, year, series, component, variant] = identity;
  const code = [syllabus, [component, variant].filter(Boolean).join("")].filter(Boolean).join("/");
  return [code, sessionLabel(board, series), year].filter(Boolean).join(" · ");
}

export function element(tag, text = "", className = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function button(label, action) {
  const node = element("button", label);
  node.type = "button";
  node.onclick = action;
  return node;
}

export function diagnosticDetails(summary, report, copyLabel = "Copy diagnostics") {
  const details = element("details");
  const text = JSON.stringify(report, null, 2);
  const status = element("span");
  status.setAttribute("role", "status");
  const copy = button(copyLabel, async () => {
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = "Copied";
    } catch {
      status.textContent = "Could not copy. Select the text below to copy it.";
    }
  });
  details.append(element("summary", summary), copy, status, element("pre", text));
  return details;
}

export async function digest(file) {
  const hash = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
