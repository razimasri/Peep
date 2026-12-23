import { tick } from "./busy.js";
import { developerMode } from "./development-engine.js";
import { versions } from "./whiskers/versions.js";
import { icon, icons } from "./icons.js";
import { subjects } from "./whiskers/ib-identification.js";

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

const names = {
  Cambridge: { s: "May/June", m: "February/March", w: "October/November" },
  IB: { may: "May", nov: "November" },
};

export const sessionLabel = (board, code) => Object.hasOwn(names[board] ?? {}, code) ? names[board][code] : code;

// IB subject codes (BIOLO, CHEMI) are stored identity only: the interface
// shows the subject's name. Other boards show their code, then the title.
const ibNames = Object.fromEntries(Object.entries(subjects).map(([name, code]) => [code, name[0].toUpperCase() + name.slice(1)]));
export function syllabusLabel(board, code, title) {
  if (board !== "IB") return [code, title].filter(Boolean).join(" · ");
  return title || ibNames[code] || code;
}

const languageNames = { "": "English", de: "German", es: "Spanish", fr: "French" };
export const languageName = (code) => languageNames[code] ?? code;
export function paperLabel(identity, title) {
  if (!identity) return "";
  const [board, syllabus, year, series, component, variant, language] = identity;
  const code = board === "IB" ? [syllabus && syllabusLabel(board, syllabus, title), component, variant].filter(Boolean).join(" ")
    : [syllabus, [component, variant].filter(Boolean).join("")].filter(Boolean).join("/");
  return [code, sessionLabel(board, series), year, language && languageName(language)].filter(Boolean).join(" · ");
}

export function element(tag, text = "", className = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

// An exam board as a plain text badge in Peep's own style. Board logos are
// trademarks and are never used; the name alone identifies the source.
const boardBadgeText = { IB: "IB", Cambridge: "Cambridge" };
export function boardBadge(board) {
  const badge = element("span", boardBadgeText[board] ?? board, "board-badge");
  badge.dataset.board = board;
  badge.title = board === "IB" ? "International Baccalaureate" : board === "Cambridge" ? "Cambridge International" : board;
  return badge;
}

export function button(label, action) {
  const node = element("button", label);
  node.type = "button";
  node.onclick = action;
  return node;
}

export { icon };

// The assessment type a paper's recorded format establishes: assessment_format.
// format_key as whiskers/records.js writes it. Other keys, including legacy and
// per-component ones, establish none; nothing is inferred from component numbers.
const recordedFormats = { "cambridge-mcq": "multiple-choice", "cambridge-written": "written" };
export const recordedAssessments = new Set(Object.values(recordedFormats));

// One type when every format given is recorded and they agree, otherwise null.
export function assessmentType(formats) {
  const types = new Set(formats.map((key) => recordedFormats[key] ?? null));
  return types.size === 1 ? [...types][0] : null;
}

// A fixed-width slot holding an assessment type icon, or empty, so rows align.
export function typeSlot(type) {
  const slot = element("span", "", "type-slot");
  if (icons[type]) {
    slot.title = icons[type].label;
    slot.append(icon(type, { label: icons[type].label }));
  }
  return slot;
}

function copyIcon() {
  return icon("copy");
}

export function extractionRecordDetails(summary, report, currentComponents, copyLabel = "Copy extraction record") {
  const details = diagnosticDetails(summary, report, copyLabel, true);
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

export function diagnosticDetails(summary, report, copyLabel = "Copy diagnostics", iconOnly = false) {
  const details = element("details");
  details.hidden = !developerMode;
  const text = JSON.stringify(report, null, 2);
  const status = element("span");
  status.setAttribute("role", "status");
  const copy = button(copyLabel, async () => {
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = "Copied";
      tick(status);
    } catch {
      status.textContent = "Could not copy. Select the text below to copy it.";
    }
  });
  if (iconOnly) {
    copy.replaceChildren(copyIcon());
    copy.className = "copy-record-button";
    copy.setAttribute("aria-label", copyLabel);
    copy.title = copyLabel;
  }
  details.append(element("summary", summary), copy, status, element("pre", text));
  return details;
}

export async function digest(file) {
  const hash = await crypto.subtle.digest("SHA-256", file instanceof ArrayBuffer || ArrayBuffer.isView(file)
    ? file : await file.arrayBuffer());
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
