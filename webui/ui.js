import { developerMode } from "./development-engine.js";
import { versions } from "./whiskers/versions.js";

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
  const title = showingImports ? "Import progress" : "Scanning the import folder";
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

export function extractionRecordDetails(summary, report, currentComponents, copyLabel = "Copy extraction record") {
  const details = diagnosticDetails(summary, report, copyLabel);
  if (report.importer?.startsWith("whiskers-js-")) currentComponents = versions().components;
  if (!currentComponents) return details;

  const saved = report.components ?? {};
  const states = new Map();
  function assess(name) {
    if (states.has(name)) return states.get(name);
    const component = saved[name] ?? {};
    const savedVersion = component.version;
    const currentVersion = currentComponents[name];
    const known = Number.isInteger(savedVersion) && savedVersion > 0;
    const incompatible = known && currentVersion !== undefined && savedVersion > currentVersion;
    const directBehind = known && currentVersion !== undefined && savedVersion < currentVersion;
    const inputChanged = Object.entries(component.inputs ?? {}).some(([input, version]) =>
      currentComponents[input] !== undefined && version !== currentComponents[input]);
    const invalidatedBy = Object.keys(component.inputs ?? {}).filter((input) => assess(input).stale);
    const stale = !known || incompatible || directBehind || inputChanged || invalidatedBy.length > 0;
    const state = {
      stale,
      status: incompatible || !known ? "invalidated" : invalidatedBy.length || inputChanged ? "invalidated" : directBehind ? "behind" : "current",
      savedVersion,
      currentVersion,
      invalidatedBy,
    };
    states.set(name, state);
    return state;
  }

  const row = element("span", "", "extraction-version-row");
  row.setAttribute("aria-label", "Extraction component versions");
  for (const [name, component] of Object.entries(saved)) {
    const state = assess(name);
    const box = element("span", String(component.version ?? "?"), `extraction-version extraction-version-${state.status}`);
    box.tabIndex = 0;
    const current = state.currentVersion === undefined ? "unknown" : String(state.currentVersion);
    const stored = state.savedVersion === undefined ? "unknown" : String(state.savedVersion);
    const detail = state.invalidatedBy.length ? `invalidated by ${state.invalidatedBy.join(", ")}`
      : state.status === "behind" ? `${current - stored} revision(s) behind` : state.status;
    box.dataset.tooltip = `${name} · stored ${stored} · current ${current}${detail === "current" ? "" : ` · ${detail}`}`;
    box.setAttribute("aria-label", box.dataset.tooltip);
    row.append(box);
  }
  const summaryNode = details.querySelector("summary");
  summaryNode.append(row);
  return details;
}

export function diagnosticDetails(summary, report, copyLabel = "Copy diagnostics") {
  const details = element("details");
  details.hidden = !developerMode;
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
  const hash = await crypto.subtle.digest("SHA-256", file instanceof ArrayBuffer || ArrayBuffer.isView(file)
    ? file : await file.arrayBuffer());
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
