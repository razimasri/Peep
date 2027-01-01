// IB subject reports: the grade boundaries of each paper as printed, and the
// examiners' comments under their headings, in English, French, Spanish or
// German. Input is page text with boxes (mupdf-lines.js). Boundaries are saved
// with the report when it is kept; its comments are read when it is opened.
import { bodyFont, printedLines } from "../../report-layout.js";
import { components as registry } from "../../versions.js";
import { plainName } from "./report-cover.js";

const numbers = { one: 1, two: 2, three: 3, un: 1, une: 1, deux: 2, trois: 3, uno: 1, dos: 2, tres: 3, i: 1, ii: 2, iii: 3 };
const levels = [
  ["B", /\b(?:(?:hl|ns|nivel superior|leistungsstufe|higher(?: level)?) (?:(?:and|et|y|und|y el|et du) )?(?:de(?:l)? )?(?:sl|nm|nivel medio|medio|grundstufe|standard(?: level)?)|(?:sl|nm|nivel medio|medio|standard(?: level)?) (?:(?:and|et|y|y el) )?(?:del? )?(?:hl|ns|nivel superior|superior|higher(?: level)?)|(?:los )?niveles (?:superior y medio|medio y superior)|(?:des )?niveaux (?:superieur et moyen|moyen et superieur)|niveau superieur et (?:du |au )?(?:niveau )?moyen|niveau moyen et (?:du |au )?(?:niveau )?superieur|leistungs und grundstufe)\b(?: level)?/],
  ["H", /\b(?:hl|ns|higher level|nivel superior|niveau superieur|leistungsstufe)\b/],
  ["S", /\b(?:sl|nm|standard level|nivel medio|niveau moyen|grundstufe)\b/],
];
const paperWord = /\b(?:paper|prueba|epreuve|klausur) ?(?:no )?(\d|one|two|three|une?|deux|trois|uno|dos|tres|i{1,3})( ?[ab])?\b|\b(\d) klausur\b/;
const internal = /\b(?:internal assessment|evaluacion interna|evaluation interne|interne bewertung)\b/;
// Assessed work that is neither a numbered paper nor the internal assessment,
// under its English name.
const works = Object.entries({
  "written assignment": "written assignments?|trabajos? escritos?|travail ecrit|travaux ecrits",
  "written task": "written tasks?|tareas? escritas?|taches? ecrites?", "written coursework": "written coursework",
  "production portfolio": "production portfolio|carpeta de produccion", "independent project portfolio": "independent project portfolio|carpeta del proyecto independiente",
  "process portfolio": "process portfolio|carpeta del proceso", "investigation workbook": "investigation workbooks?|carpetas? de investigacion",
  "project": "projects?|proyecto|projet", "portfolio": "portfolio", "solo performing": "solo performing", "group performing": "group performing",
  "composition and analysis": "composition and analysis", "composition": "composition", "creating": "creating", "performing": "performing",
  "musical links investigation": "musical links investigation|musical investigation", "dance performance": "dance performance", "dance investigation": "(?:world )?dance investigation",
  "independent study": "independent study|estudio independiente", "film presentation": "film presentation|presentacion de cine",
  "practical performance proposal": "practical performance proposal|propuesta de representacion(?: practica)?", "research investigation": "research investigation|trabajo de investigacion",
  "research presentation": "research presentation", "director’s notebook": "director s notebook", "collaborative project": "collaborative project",
  "solo theatre piece": "solo theatre piece", "theatre performance and production presentation": "theatre performance and production presentation",
  "comparative study": "comparative study|estudio comparativo", "exhibition": "exhibition|exposicion", "program dossier": "program(?:me)? dossier|dossier del programa",
  "studio work": "studio work|trabajos? de taller", "practical work": "practical work|trabajos practicos|travaux pratiques", "external assessment": "external assessment|evaluacion externa",
  "oral presentation": "oral presentation", "essay": "essays?|l essai|ensayos?|aufsatz", "presentation": "presentations?|presentacion(?:es)?|(?:l |les )?exposes?|prasentation",
}).map(([name, words]) => ({ name, words: new RegExp(`\\b(?:${words})\\b`) })).sort((a, b) => b.name.length - a.name.length);
// What a paper's option is called where nothing parts it from the paper's name.
const options = /^(?:discrete|calculus|sets|statistics|series|africa|america|europe|asia|matematica|conjuntos|estadistica|mathematiques|ensembles|statistiques|analyse)\b/;
// The booklets of one paper, by the code their papers are kept under
// (ib-identification.js paperOptions): of Mathematics and History Paper 3, and the
// prescribed subjects of History Paper 1. History's older "South Asia and the
// Middle East" has no code, and keeps its printed name.
const booklets = {
  P3: [["DM", "Discrete mathematics", /\b(?:discrete|discretes|discreta|discretas)\b/], ["SG", "Sets, relations and groups", /^(?:sets|conjuntos|ensembles)\b/],
    ["SP", "Statistics and probability", /^(?:statisti|estadistica)/], ["SE", "Calculus", /^(?:calculus|series|analyse|analisis)\b(?! (?:des|par|de|of)\b)/],
    ["EM", "Europe and the Middle East", /\beurop\w* (?:and (?:the )?middle|middle|y (?:de )?oriente|oriente|et (?:du )?moyen|moyen|und des nahen)/], ["EU", "Europe", /\beurop/],
    ["AF", "Africa", /\bafri[ckq]/], ["AM", "The Americas", /\bameri[ckq]|\bsudamerika/], [null, null, /^(?:south|l asie meridionale|asie meridionale|asia meridional)|\b(?:middle|moyen|oriente medio)\b/], ["AO", "Asia and Oceania", /\basi[ae]\b|\basien\b/]],
  P1: [["S1", "Peacemaking, peacekeeping", /\b(?:peacemaking|pacificacion|retablissement)\b|\brelaciones internacionales/], ["S2", "The Arab–Israeli conflict", /arab\w* israel|israelo arabe/], ["S3", "Communism in crisis", /communism in crisis|comunismo en crisis|communisme en crise/]],
};
const zone = /\b(?:tz|time ?zone|zona horaria|horaria|zone horaire|horaire|fuseau horaire|zeitzone) ?(\d)\b/;
const filler = /\b(?:and|y|et|und|auf|fur|au|the|de|del|du|des|la|las|los|el|le|les|for|level|section|seccion|route|ruta|module|component|ia|combined|all|external|paper|papers|option|options|section \d)\b/g;
const levelNames = { H: "Higher level", S: "Standard level", B: "Higher and standard level" };

// What a line heads, when a component's name is all it says: { level, paper,
// name, title, zone }; title is a paper's option or region. Null for prose.
export function componentHeading(line) {
  // "Higher level paper three – Asia and Oceania": the name, then what it is on.
  const whole = read(plainName(line));
  if (whole && !whole.rest) return whole;
  // "Higher level paper three discrete mathematics".
  if (whole?.kind === "paper" && options.test(whole.rest) && line.length < 90) return { ...whole, title: line.slice(line.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().indexOf(whole.rest.split(" ")[0])) };
  // The level may follow the dash: "Prueba 3: Nivel Superior", "Nivel Medio - Prueba 1".
  const parts = line.split(/\s*[:–—()]\s*|\s+-\s+/).map((part) => part.trim()).filter(Boolean);
  for (let count = parts.length - 1; count > 0; count--) {
    const found = read(plainName(parts.slice(0, count).join(" "))), title = parts.slice(count).join(" – ");
    if (found && !found.rest && found.kind && title.length <= 70 && !/[.?!]$/.test(title)) return { ...found, title };
  }
  // "Prueba 3 (Américas) de la ruta 2 – Nivel Superior": the option between.
  const option = whole?.kind === "paper" && whole.rest && whole.rest.length <= 50 && /[:–—(]/.test(line) ? whole.rest : null;
  return option ? { ...whole, title: option[0].toUpperCase() + option.slice(1) } : null;
}
function read(text) {
  let level = null, rest = text;
  for (const [each, words] of levels) if (words.test(rest)) { level ??= each; rest = rest.replace(words, " "); }
  const tz = zone.exec(rest)?.[1] ?? null;
  rest = rest.replace(zone, " ");
  const route = /\b(?:route|ruta|module|itinerario) (\d)\b/.exec(rest)?.[1] ?? null;
  rest = rest.replace(/\b(?:route|ruta|module|itinerario) \d\b/, " ");
  const paper = paperWord.exec(rest), ia = !paper && internal.exec(rest), work = !paper && !ia && works.find(({ words }) => words.test(rest));
  const found = paper || ia || work && work.words.exec(rest);
  if (!found) return level && !rest.replace(filler, " ").trim() ? { kind: null, level, rest: "" } : null;
  const number = paper && (paper[1] ?? paper[3]), part = paper?.[2]?.trim().toUpperCase() ?? "";
  rest = rest.replace(found[0], " ").replace(/^ ?listening paper\b|\blistening paper\b/, " ").replace(/\bsls slg slc\b|\bslg slc\b|\bsl[sgc]\b/g, " ").replace(filler, " ").replace(/^\s*\d\b/, " ").replace(/ +/g, " ").trim();
  return { kind: paper ? "paper" : ia ? "internal" : "other", level, route,
    paper: paper ? "P" + (numbers[number] ?? number) + part : ia ? "IA" : work.name, zone: tz && tz !== "0" ? "TZ" + tz : null, rest };
}

const overallLine = /^(?:\w+ )?(?:overall grade boundaries|grade boundaries overall|(?:higher|standard) level overall|overall (?:higher|standard) level)|^(?:seuils?|limites|bandas)\b.*\b(?:matieres?|asignatura|globale?s?)\b|^(?:gesamteinstufungsgrenzen|allgemeine zensureneinteilung|generelle festlegung der zensuren)/;
const componentLine = /\bcomponent grade (?:boundaries|boundary)\b|^(?:higher|standard|hl|sl)(?: level)? grade boundaries\b|^(?:seuils?|limites|bandas)\b.*\b(?:composantes?|componente)\b|^(?:einstufungs|zensuren|noten)grenzen\b.*\bkomponente\b/;
// A table's row of grades: 1 to 7, or E to A for the core of the programme.
const gradeRow = /(?:^|\s)(1 2 3 4 5 6 7|E D C B A|N E D C B A)$/;

// The ranges under a row of grades, as [[from, to], ...], from one row or from a
// label and its figures printed apart. Dashes may be any glyph, or lost.
function ranges(rows, start, count) {
  for (let take = 1; take <= 4; take++) for (const from of [start, start + 1, start + 2]) {
    const used = rows.slice(from, from + take);
    if (used.length < take || used.some((row) => gradeRow.test(row.text))) continue;
    // By cells first: "7" alone is a range of one mark.
    const text = used.map((row) => row.text).join(" ").replace(/^[^\d]*/, ""), figures = text.match(/\d+/g) ?? [];
    if (figures.length !== count * 2 || text.replace(/[\d\s]|[^\p{L}\d\s]/gu, "").length > 24) {
      const cells = text.replace(/\s*[-–—−‐]\s*/g, "-").split(/\s+/);
      if (take > 1 || cells.length !== count || !cells.every((cell) => /^\d+(?:-\d+)?$/.test(cell))) continue;
      return { end: from + take, values: cells.map((cell) => { const [low, high = low] = cell.split("-").map(Number); return [low, high]; }) };
    }
    return { end: from + take, values: Array.from({ length: count }, (_, index) => [Number(figures[index * 2]), Number(figures[index * 2 + 1])]) };
  }
  return null;
}

// Rows of every page without what repeats on each: the running head and foot.
function pageRows(pages) {
  const body = bodyFont(pages), read = pages.map((page) => ({ page: page.page, rows: printedLines(page, body) }));
  const plain = (text) => text.replace(/\d+/g, "#"), seen = new Map();
  const edge = (row) => row.top < 66 || row.bottom > 768;
  for (const { rows } of read) for (const row of rows) if (edge(row)) seen.set(plain(row.text), (seen.get(plain(row.text)) ?? 0) + 1);
  const sizes = new Map();
  for (const { lines } of pages) for (const { size, text } of lines) sizes.set(Math.round(size * 2) / 2, (sizes.get(Math.round(size * 2) / 2) ?? 0) + text.length);
  const size = [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 11;
  return read.map(({ page, rows }) => ({ page, rows: rows.filter((row) => !(edge(row) && (seen.get(plain(row.text)) > 1 || /^(?:page|página|seite) ?\d+|^\d+$|©|^International Baccalaureate/i.test(row.text))))
    .map((row) => ({ ...row, large: Math.min(...row.pieces.map((piece) => piece.size)) > size + 0.9 })) }));
}

const gradesIn = (row) => row && gradeRow.exec(row.text.replace(/[:|]/g, " ").replace(/\s+/g, " ").trim());
// A section's title just above a line: one or more close lines in the same style.
function titleAbove(rows, index) {
  const lines = [];
  for (let at = index - 1; at >= 0 && lines.length < 3; at--) {
    const row = rows[at], next = rows[at + 1];
    if (row.text.length > 95 || gradesIn(row) || !/^[\p{L}\d“(]/u.test(row.text) || /\d+ ?[-–] ?\d+ +\d+ ?[-–]/.test(row.text) || /[.;,]$/.test(row.text)) break;
    if (lines.length && (row.page !== next.page || next.top - row.bottom > 7 || row.bold !== next.bold || row.large !== next.large || componentHeading(row.text))) break;
    lines.unshift(row.text);
  }
  return lines.join(" ");
}

// Each table as { overall, level, heading, option, page, grades, values }. Rows run
// on from page to page: a table's marks may be on the page after its grades.
function boundaryTables(read) {
  const tables = [], issues = [], rows = read.flatMap(({ page, rows }) => rows.map((row) => ({ ...row, page })));
  let context = {}, heading = null, after = 0;
  for (let index = 0; index < rows.length; index++) {
    const row = rows[index], { page } = row;
    if (index < after) continue;
    const printed = gradesIn(row);
    if (!printed) {
      const text = plainName(row.text);
      if (text.length > 110) continue;
      const named = componentHeading(row.text);
      const above = () => componentHeading(rows[index - 1]?.text ?? "") ?? componentHeading(titleAbove(rows, index));
      // French reports head a paper's boundaries "par matière" by mistake too.
      if (componentLine.test(text) || (overallLine.test(text) && index && above()?.kind)) {
        // Its level may be in the same line; the component is the line above.
        const up = above(), title = up ? "" : titleAbove(rows, index);
        if (up?.kind) heading = up;
        else if (title) heading = heading?.kind === "paper" ? { ...heading, title, zone: zone.exec(plainName(title))?.[1] ? "TZ" + zone.exec(plainName(title))[1] : heading.zone } : { kind: "other", level: null, paper: title.toLowerCase(), named: title };
        if (named?.kind) heading = named;
        context = { overall: false, level: read_level(text) ?? up?.level ?? heading?.level ?? null, heading };
      } else if (overallLine.test(text)) context = { overall: true, level: read_level(text), heading: null };
      else if (named?.kind) { heading = named; context = { overall: false, level: named.level, heading }; }
      else if (named?.level) context = { ...context, level: named.level, option: null };
      else if (context.overall && text.length < 95 && /^[\p{L}\d]/u.test(row.text) && !/[.,;]$/.test(row.text) && (gradesIn(rows[index + 1]) || gradesIn(rows[index + 2])) && !/^(?:grade|notes?|calificacion|final)\b/.test(text)) {
        const title = titleAbove(rows, index + 1);
        context = { ...context, option: title || row.text, level: read_level(plainName(title || row.text)) ?? context.level };
      }
      continue;
    }
    const grades = printed[1].split(" "), found = ranges(rows, index + 1, grades.length) ?? ranges(rows, index - 1, grades.length);
    const at = { overall: Boolean(context.overall), level: context.level ?? null, heading: context.heading ?? null, option: context.option ?? null, page };
    if (!found) { issues.push({ ...at, why: "its marks could not be read" }); continue; }
    after = Math.max(index + 1, found.end);
    const { values } = found;
    if (values[0][0] !== 0 || values.some(([low, high], each) => high < low || (each && low !== values[each - 1][1] + 1))) {
      issues.push({ ...at, why: `its printed ranges do not follow on (${values.map((pair) => pair.join("–")).join(", ")})` });
      continue;
    }
    tables.push({ ...at, grades, values });
  }
  return { tables, issues };
}
const read_level = (text) => levels.find(([, words]) => words.test(text))?.[0] ?? null;

// What a title adds to its paper's name: nothing when it only repeats the level,
// the zone or the route, or heads a table of answers.
function told(title) {
  if (!title) return null;
  let rest = plainName(title);
  for (const [, words] of levels) rest = rest.replace(words, " ");
  rest = rest.replace(zone, " ").replace(/\b(?:route|ruta|module|itinerarios?|niveau|nivel)(?: \d)?\b|\b(?:only|zona|zone|horaria|horaire|puntuaciones|superieur|[a-z]|\d)\b/g, " ").replace(filler, " ").trim();
  return !rest || /^(?:item analysis|anal[yi]s\w+ (?:des|par|de|of|pormenorizado|questions|items?)|compari?\w+ )/.test(rest) ? null : title.replace(/^\(|\)$/g, (each) => title.includes("(") && title.includes(")") && !/^\(.*\)$/.test(title) ? each : "").replace(/\s*:$/, "");
}

// The identity and printed name of a component: "HP1", "Higher level paper 1".
function component({ kind, level, paper, title, named, zone: tz, route }, printedLevel) {
  const at = printedLevel ?? level ?? null;
  const name = kind === "paper" ? "paper " + paper.slice(1) : kind === "internal" ? "internal assessment" : named ?? paper;
  const full = [at && levelNames[at], name].filter(Boolean).join(" ");
  const [option, called] = (kind === "paper" && title && booklets[paper]?.find(([, , words]) => words.test(plainName(title)))) || [];
  const own = called ?? told(title), by = option ? null : route;
  const extra = [own, by && "route " + by, tz && "time zone " + tz.slice(2)].filter(Boolean).join(", ");
  const key = (at ?? "") + (kind === "other" ? "-" + paper.replace(/[^\p{L}\d]+/gu, "-") : paper);
  return { paper: key, label: [key, by === "1" ? "R1" : null, option ?? own, tz].filter(Boolean).join(" "), name: full[0].toUpperCase() + full.slice(1), ...(extra && { detail: extra }), ...((option || tz) && { variant: [option, tz].filter(Boolean).join(" ") }) };
}

function thresholdsOf(read) {
  const { tables, issues } = boundaryTables(read), byKind = new Map();
  for (const { overall, level, heading, option, grades, values } of tables) {
    // Lowest mark of each grade, best first. The lowest grade starts at 0 and sets none.
    const names = grades.slice(1).reverse(), marks = values.slice(1).map(([low]) => low).reverse();
    const at = level ?? null;
    const row = overall || !heading
      ? { paper: "overall" + (at ?? ""), label: [at ? { H: "HL", S: "SL", B: "HL and SL" }[at] : "Overall", option].filter(Boolean).join(" "), name: "Overall" + (at ? ", " + levelNames[at].toLowerCase() : ""), ...(option && { detail: option }) }
      : component(heading, level);
    const kind = overall || !heading ? "option" : "component", key = kind + names.join();
    if (!byKind.has(key)) byKind.set(key, { kind, grades: names, rows: [] });
    const rows = byKind.get(key).rows;
    // The same boundaries are often printed twice, at the front and above the comments.
    if (!rows.some((each) => each.label === row.label && each.values.join() === marks.join())) rows.push({ ...row, max: values.at(-1)[1], values: marks });
  }
  const missing = issues.map(({ overall, level, heading, option, why }) => `${overall || !heading ? ["Overall", level && levelNames[level].toLowerCase(), option].filter(Boolean).join(", ") : component(heading, level).name}: ${why}`);
  // Two different tables under one name: which is which was not read.
  for (const table of byKind.values()) {
    const counts = Map.groupBy(table.rows, (row) => row.label);
    for (const [label, rows] of counts) if (rows.length > 1) { table.rows = table.rows.filter((row) => row.label !== label); missing.push(`${rows[0].name}: two different sets of boundaries are printed under this name`); }
  }
  return { reader: "ib_report_layout", version: registry.ib_report_layout.version, board: "IB", tables: [...byKind.values()].filter((table) => table.rows.length), issues: missing };
}

const questionStart = /^(?:questions?|preguntas?|q\.?|frage) ?(\d{1,2})(?!\d|\s*[-–,]\s*\d+ ?%)\s*((?:\(?(?:[a-h]|[ivx]{1,4})\)?\s*)*)(?=$|[\s:.–,-])\s*[:.–-]?\s*(.*)$/i;
const summary = /^(?:general comments?|comentarios generales|(?:commentaires|remarques|observations) general|allgemeine (?:kommentare|anmerkungen|bemerkungen))/;
// "aii", "(b) (i)" → "(a)(ii)", as question-part labels are written.
function partLabel(text) {
  const plain = text.toLowerCase().replace(/[^a-z]/g, ""), match = /^([a-h])?((?:x|ix|iv|v?i{0,3}))$/.exec(plain);
  return match && plain ? [match[1], match[2]].filter(Boolean).map((each) => `(${each})`).join("") : "";
}

function commentsOf(read) {
  const papers = [];
  let paper = null, section = null, last = null, at = null, listed = 0;
  const open = (title, kind, page) => { section = { title, kind, page, paragraphs: [] }; paper.sections.push(section); last = null; };
  for (const { page, rows } of read) {
    const contents = rows.slice(0, 8).some((row) => /^(?:table of )?contents$|^table des matieres$|^(?:indice|contenidos?)$/.test(plainName(row.text)));
    for (let index = 0; index < rows.length; index++) {
      const row = rows[index], text = plainName(row.text), above = rows[index - 1], below = rows[index + 1];
      if (contents && /\d$/.test(row.text)) continue;
      const gap = above ? row.top - above.bottom : 20, apart = gap >= 6, heads = row.bold || row.large;
      // Tables of boundaries are read apart from the comments.
      if (gradeRow.test(row.text.replace(/[:|]/g, " ").replace(/\s+/g, " ").trim()) || componentLine.test(text) && text.length < 90 || /^[^\d]{0,25}0 ?[-–—]? ?\d+ \d+ ?[-–—]? ?\d+ \d+/.test(row.text) || /^(?:grade|mark range|note finale|gamme des? notes|calificacion final|puntuaciones|nota final|rango de|zensur|punkt\w+|final|notes?)$/.test(text)) { last = null; continue; }
      if (overallLine.test(text) && text.length < 90) { paper = section = last = null; continue; }
      const named = text.length < 110 && (heads || apart || !index) && !/[.;,]$/.test(row.text) ? componentHeading(row.text) : null;
      if (named?.kind) {
        // A section of the essay or the presentation may be named in passing.
        const key = component(named, null);
        // A sentence that starts with a paper's name is no heading; a long bold line names the paper alone.
        const long = named.kind !== "other" && key.detail && !key.variant && key.detail.split(/\s+/).length > 3;
        if (long && heads) { key.label = key.paper; delete key.detail; }
        if (!(long && !heads) && !(named.kind === "other" && !heads && !componentLine.test(plainName(below?.text ?? "")))) {
          paper = papers.find((each) => each.label === key.label);
          if (!paper) papers.push(paper = { code: "", ...key, title: key.detail ?? "", page, sections: [] });
          section = last = null; at = index; listed = 0;
          continue;
        }
      }
      // What is said before any paper is on the whole session.
      if (!paper && !contents && page + index > 3 && (section || row.text.length > 60)) {
        paper = papers.find((each) => !each.paper);
        if (!paper) papers.push(paper = { code: "", paper: "", label: "", name: "The session as a whole", title: "", page, sections: [] });
        section = last = null;
      }
      if (!paper) continue;
      if (named?.level && named.kind === null && text.length < 40) continue;
      const question = (apart || heads || !index || !last) && questionStart.exec(row.text);
      const label = question && partLabel(question[2]);
      if (question && (heads || question[3] === "" || /[:.–-]/.test(row.text.slice(0, row.text.length - question[3].length).slice(-4)) || label || /^\p{Lu}/u.test(question[3]))) {
        const number = Number(question[1]), title = "Question " + number, rest = question[3].trim(), titled = heads || (rest && rest.length < 90 && !/[.,;]$/.test(rest) && below && below.top - row.bottom >= 5);
        if (section?.kind !== "question" || section.number !== number) { open(titled && rest && !label ? `${title} – ${rest}` : title, "question", page); section.number = number; listed = number; }
        const words = titled && !label ? "" : [label, rest].filter(Boolean).join(" ");
        if (words) { section.paragraphs.push(words); last = { bottom: row.bottom, page }; }
        else last = null;
        continue;
      }
      // "5   A was a popular incorrect response": the number in the margin.
      const margin = row.pieces.length > 1 && /^\d{1,2}\.?$/.test(row.pieces[0].text.trim()) && /^\p{L}/u.test(row.pieces[1].text.trim()) ? Number.parseInt(row.pieces[0].text) : 0;
      if (margin > listed && margin <= 60 && apart && /^[PHSB]*P/.test(paper.paper) && paper.sections.length) {
        open("Question " + margin, "question", page);
        section.number = listed = margin;
        section.paragraphs.push(row.pieces.slice(1).map((piece) => piece.text.trim()).join(" "));
        last = { bottom: row.bottom, page };
        continue;
      }
      if (heads && text.length > 2 && text.length < 130 && !/^[•●▪(]/.test(row.text) && !/[.,;]$/.test(row.text) && /^[\p{Lu}¿]/u.test(row.text.replace(/^\d+\.?\s*/, "")) || (heads && section && !section.paragraphs.length && last === null && section.kind !== "question" && section.title && gap < 9)) {
        // A heading set over several lines.
        if (section && !section.paragraphs.length && section.kind !== "question" && section.title && section.page === page && gap < 9) section.title += " " + row.text;
        else open(row.text.replace(/\s*:$/, ""), summary.test(text) ? "general" : /^(?:section|part|seccion|partie) [a-d]\b/.test(text) ? "comments" : "general", page);
        continue;
      }
      if (!section) open("", "general", page);
      const item = /^(?:[•●▪◦➢-]|\([a-z]\)|\([ivx]+\))(?:\s|$)/.test(row.text);
      const continues = last && !item && (last.page === page ? row.top - last.bottom < 6 : /^[\p{Ll}(]/u.test(row.text) && !/[.:?!]$/.test(section.paragraphs.at(-1)));
      if (continues) section.paragraphs[section.paragraphs.length - 1] += " " + row.text;
      else section.paragraphs.push(row.text);
      last = { bottom: row.bottom, page };
    }
  }
  for (const each of papers) {
    each.sections = each.sections.filter(({ paragraphs }) => paragraphs.length);
    for (const own of each.sections) delete own.number;
  }
  return papers.filter((each) => each.sections.length);
}

export const readBoundaries = (pages) => thresholdsOf(pageRows(pages));
export const readSubjectReport = (pages) => ({ reader: "ib_report_layout", version: registry.ib_report_layout.version, board: "IB", papers: commentsOf(pageRows(pages)) });
