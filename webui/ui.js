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

export function downloadResult(filename, result) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(result, null, 2)], { type: "application/json" }));
  const download = element("a");
  download.href = url;
  download.download = filename.replace(/\.pdf$/i, "") + ".json";
  download.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function digest(file) {
  const hash = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
