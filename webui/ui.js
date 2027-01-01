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

const languageNames = { "": "English", de: "German", es: "Spanish", fr: "French", tr: "Turkish", zh: "Chinese (simplified)", "zh-Hant": "Chinese (traditional)" };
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

// Presentation groups only: unlisted or legacy components remain visible under Other.
const extractionGroups = {
  "Source documents": ["metadata", "classification", "media_probe", "report_layout", "ib_report_layout", "examiner_report_layout", "threshold_layout"],
  "Text and notation": [
    "glyphs", "page_text", "mcq_notation", "written_notation",
    "mcq_typography", "written_typography", "maths_second_opinion",
  ],
  "Question structure": ["mcq_layout", "written_layout", "ib_mcq_layout", "ib_written_layout", "intent_cues"],
  "Figures and charts": [
    "figure_capture", "mcq_artwork", "written_artwork", "flow_graph",
    "circuit_reading", "logic_reading", "venn_reading", "tree_reading", "molecule_reading",
    "electron_reading", "pedigree_reading", "optics_reading", "geometry_reading", "forces_reading",
    "field_reading", "wave_reading", "panel_reading", "chromatogram_reading", "particles_reading",
    "mcq_chart", "written_chart", "chart_series", "pie_reading", "stem_leaf_reading", "pyramid_reading",
  ],
  "Mark schemes": [
    "scheme_layout", "scheme_notation", "ib_scheme_layout", "ib_markscheme_layout",
    "ib_maths_markscheme_layout", "ib_text_markscheme_layout",
  ],
};
const extractionStatusLabels = {
  invalidated: "Invalidated",
  behind: "Behind",
  unassessed: "Not assessed",
  current: "Current",
};

export function extractionRecordDetails(summary, report, currentComponents, copyLabel = "Copy extraction record") {
  const details = diagnosticDetails(summary, report, copyLabel, true);
  details.classList.add("extraction-record");
  if (report.importer?.startsWith("whiskers-js-")) currentComponents = versions().components;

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

  const remaining = new Set(Object.keys(saved));
  if (!remaining.size) return details;

  const groups = Object.entries(extractionGroups).map(([label, names]) =>
    [label, names.filter((name) => remaining.delete(name))]);
  groups.push(["Other", [...remaining]]);

  const badges = element("span", "", "extraction-version-row");
  const componentDetails = element("dl", "", "extraction-component-details");
  for (const [label, names] of groups) {
    if (!names.length) continue;
    const groupStatuses = new Set();
    const list = element("ul");
    for (const name of names) {
      const state = currentComponents ? assess(name) : {
        status: "unassessed", savedVersion: saved[name]?.version, invalidatedBy: [],
      };
      const { status, savedVersion, currentVersion, invalidatedBy } = state;
      groupStatuses.add(status);
      const reason = invalidatedBy.length ? ` · invalidated by ${invalidatedBy.join(", ")}`
        : status === "behind" ? ` · ${currentVersion - savedVersion} revision(s) behind` : "";
      list.append(element("li", `${name} · stored ${savedVersion ?? "unknown"} · current ${currentVersion ?? "unknown"} · ${extractionStatusLabels[status]}${reason}`));
    }
    // Status labels are ordered from most to least significant.
    const status = Object.keys(extractionStatusLabels).find((key) => groupStatuses.has(key));
    badges.append(element("span", `${label}: ${extractionStatusLabels[status]}`, `extraction-version extraction-version-${status}`));
    const description = element("dd");
    description.append(list);
    componentDetails.append(element("dt", label), description);
  }
  details.querySelector("summary").append(badges);
  details.lastElementChild.before(componentDetails);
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

// How long a search waits after the last letter typed. One or two letters match
// almost everything, and more usually follow: those wait longest. In scripts
// where one or two characters are a word they are a search like any other.
const SHORT_WORDS = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}]/u;
export function searchDelay(text) {
  const term = text.trim();
  return term && !/^.{3}/us.test(term) && !SHORT_WORDS.test(term) ? 1200 : 350;
}
