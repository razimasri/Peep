// Peep's icon registry. Callers name what an icon means; the registry maps
// each semantic name to a glyph (Lucide, vendored locally) with a tooltip label
// and a legend group. Adding an icon needs only an entry here (and its glyph in
// the vendored module); rendering never changes.
import { glyphs } from "./vendor/lucide-1.94.0/glyphs.js";

const entry = (group) => (glyph, label) => ({ glyph, label, group });
const ui = entry("interface"), status = entry("status"), doc = entry("document"), type = entry("assessment");

// Document entries are keyed by the library's document kind (document.kind).
export const icons = {
  // Interface.
  questions: ui("circle-question-mark", "Questions"),
  catalogue: ui("library", "Catalogue"),
  assessments: ui("clipboard-list", "Assessments"),
  plan: ui("calendar-days", "Scheme of work"),
  settings: ui("sliders-horizontal", "Settings"),
  activity: ui("activity", "Activity"),
  import: ui("import", "Import"),
  library: ui("folder", "Change library"),
  "empty-library": ui("book-text", "Empty library"),
  density: ui("rows-4", "Row density"),
  more: ui("ellipsis", "More options"),
  close: ui("x", "Close"),
  minimise: ui("minus", "Minimise"),
  copy: ui("copy", "Copy"),
  search: ui("search", "Find"),
  "open-external": ui("external-link", "Open in a new tab"),
  "re-extract": ui("rotate-cw", "Re-extract"),
  tutor: ui("bot-message-square", "Suko tutor"),
  debugger: ui("bug", "Debugger"),
  "chevron-left": ui("chevron-left", "Back or collapse"),
  "chevron-right": ui("chevron-right", "Forward or expand"),
  "chevron-down": ui("chevron-down", "Expanded"),
  // Processing feedback. Status colours stay with the text around them.
  check: status("check", "Done"),
  alert: status("triangle-alert", "Needs attention"),
  spinner: status("loader-circle", "Working"),
  // Documents.
  question_paper: doc("file-text", "Question paper"),
  mark_scheme: doc("clipboard-check", "Mark scheme"),
  examiner_report: doc("file-search", "Examiner report"),
  grade_threshold: doc("chart-column", "Grade thresholds"),
  syllabus: doc("book-open-check", "Syllabus"),
  specimen_paper: doc("file-plus", "Specimen paper"),
  insert: doc("paperclip", "Insert"),
  formula_booklet: doc("sigma", "Formula booklet"),
  data_booklet: doc("database", "Data booklet"),
  confidential_instructions: doc("lock-keyhole", "Confidential instructions"),
  timetable: doc("calendar-days", "Timetable"),
  audio_recording: doc("file-audio", "Audio recording"),
  source_files: doc("file-code", "Source files"),
  transcript: doc("message-square-text", "Transcript"),
  erratum: doc("file-warning", "Erratum"),
  pre_release_material: doc("file-clock", "Pre-release material"),
  administrative_notice: doc("megaphone", "Administrative notice"),
  archive: doc("file-archive", "ZIP archive"),
  resource: doc("file-stack", "Resource"),
  unknown: doc("file-question-mark", "Unknown document type"),
  // Assessment types. Only recorded types are ever shown on a paper or question.
  "multiple-choice": type("list-checks", "Multiple choice"),
  written: type("pen-line", "Written paper (type of written questions not recorded)"),
  structured: type("list-ordered", "Structured questions"),
  "short-answer": type("text", "Short answer"),
  "extended-response": type("file-pen-line", "Extended response"),
  "mathematical-problems": type("calculator", "Mathematical problems"),
  "data-response": type("chart-no-axes-combined", "Data response"),
  "case-study": type("briefcase", "Case study"),
  "source-analysis": type("files", "Source analysis"),
  "general-theory": type("file-text", "General theory"),
  programming: type("code", "Programming"),
  "reading-comprehension": type("book-open", "Reading comprehension"),
  translation: type("languages", "Translation"),
  "laboratory-practical": type("flask-conical", "Laboratory practical"),
  "alternative-to-practical": type("clipboard-pen-line", "Alternative to practical"),
  "computer-practical": type("monitor", "Computer practical"),
  fieldwork: type("map", "Fieldwork"),
  "technical-drawing": type("drafting-compass", "Technical drawing"),
  "making-and-construction": type("wrench", "Making and construction"),
  listening: type("headphones", "Listening"),
  speaking: type("mic", "Speaking"),
  "oral-presentation": type("presentation", "Oral presentation"),
  "music-performance": type("music", "Music performance"),
  "drama-performance": type("theater", "Drama performance"),
  "art-and-design": type("palette", "Art and design"),
  coursework: type("folder-open", "Coursework"),
  investigation: type("microscope", "Investigation / internal assessment"),
  "research-essay": type("book-marked", "Research essay"),
  portfolio: type("notebook-pen", "Portfolio"),
  project: type("lightbulb", "Project"),
  "group-project": type("users", "Group project"),
};

const SVG = "http://www.w3.org/2000/svg";
const parsed = new Map();

// A glyph's elements, parsed once from the vendored markup and cloned per use.
function glyph(name) {
  if (!parsed.has(name)) {
    const doc = new DOMParser().parseFromString(`<svg xmlns="${SVG}">${glyphs[name] ?? ""}</svg>`, "image/svg+xml");
    parsed.set(name, doc.documentElement);
  }
  return parsed.get(name);
}

function fill(svg, name) {
  const known = Object.hasOwn(icons, name) && Object.hasOwn(glyphs, icons[name].glyph) ? name : "unknown";
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.classList.add("icon");
  svg.dataset.icon = known;
  svg.replaceChildren(...[...glyph(icons[known].glyph).childNodes].map((node) => document.importNode(node, true)));
  return svg;
}

// Returns a new <svg class="icon" aria-hidden="true" viewBox="0 0 24 24"> for a
// semantic name. options.label gives it role="img" and that accessible name
// instead of aria-hidden; options.size (16, 20 or 24) fixes its pixel size,
// otherwise CSS (.icon) sizes it. An unknown name gives the "unknown" icon.
export function icon(name, options = {}) {
  const svg = fill(document.createElementNS(SVG, "svg"), name);
  if (options.label) {
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", options.label);
  } else svg.setAttribute("aria-hidden", "true");
  if (options.size) for (const side of ["width", "height"]) svg.style[side] = options.size + "px";
  return svg;
}

// Static markup names its icons with <svg class="icon" data-icon="name"
// aria-hidden="true"></svg>; this fills them in once, as the page's first module.
if (typeof document !== "undefined") {
  for (const svg of document.querySelectorAll("svg[data-icon]")) fill(svg, svg.dataset.icon);
}
