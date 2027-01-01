// IB subject reports: one document a subject and session, with the grade
// boundaries of its papers and the examiners' comments on them. Identified by
// what is printed alone: the running heading ("May 2015 subject reports",
// "Rapports pédagogiques de mai 2015") and the subject's name under it.
// The filename gives only the time zone of a report that says its papers had
// several and not which it is on.
import { subjectCode, subjects } from "../../ib-identification.js";

// Without accents, capitals or punctuation: "FRANÇAIS A : LITTÉRATURE" → "francais a litterature".
export const plainName = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/ı/g, "i").replace(/&/g, " and ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const sessions = { may: "may", mai: "may", mayo: "may", mayis: "may", nov: "nov", november: "nov", novembre: "nov", noviembre: "nov" };
const month = "(may|mai|mayo|mayis|nov|november|novembre|noviembre)";
// "May 2015 subject reports", "SUBJECT REPORTS – NOV 2005", "Informe general de
// la asignatura, mayo de 2012", "May 2018 extended essay reports".
const headings = [
  ["", "subject reports?"], ["", "extended essay(?: and tok)? reports?"],
  ["fr", "rapports? pedagogiques?"], ["fr", "rapport sur les memoires"],
  ["es", "informes? (?:general(?:es)? )?(?:de (?:las? )?)?asignaturas?|informes generales"], ["es", "informe general de la monografia"],
  ["de", "fach(?:bereichs)?berichte?|fachhandbucher"], ["tr", "ders raporlari"],
].map(([language, name]) => ({ language, essay: /essay|memoires|monografia/.test(name), name: new RegExp(`\\b(?:${name})\\b`) }));
const dated = new RegExp(`\\b${month} (?:de )?(20\\d\\d)\\b`, "g");

// Names other than the English one each subject is stored under, and shorter ones.
const names = {
  "biology": ["biologie", "biologia"],
  "chemistry": ["chimie", "quimica", "chemie"],
  "physics": ["physique", "fisica", "physik"],
  "computer science": ["informatique", "informatica", "informatik"],
  "design technology": ["technologie du design", "tecnologia del diseno"],
  "environmental systems and societies": ["environmental systems", "environmental systems and society", "systemes de l environnement et societes", "systemes environnementaux et societes", "sistemas ambientales y sociedades", "sistemas ambientales"],
  "sports, exercise and health science": ["sports exercise health science", "sport exercise and health science",  "ciencias del deporte el ejercicio y la salud"],
  "business management": ["business and management", "gestion empresarial", "empresa y gestion", "gestion des entreprises", "entreprise et gestion"],
  "economics": ["economie", "economia", "wirtschaft", "wirtschaftswissenschaften"],
  "geography": ["geographie", "geografia"],
  "global politics": ["politica global", "politique mondiale"],
  "history": ["histoire", "historia", "geschichte"],
  "philosophy": ["philosophie", "filosofia"],
  "psychology": ["psychologie", "psicologia"],
  "social and cultural anthropology": ["social cultural anthropology", "anthropologie sociale et culturelle", "antropologia social y cultural"],
  "world religions": [],
  "mathematics: analysis and approaches": ["mathematiques analyse et approches", "matematicas analisis y enfoques", "mathematik analyse und ansatze"],
  "mathematics: applications and interpretation": ["mathematiques applications et interpretation", "matematicas aplicaciones e interpretacion"],
  "Mathematics": ["maths", "mathematiques", "matematicas", "matematicos", "mathematik"],
  "Mathematical studies": ["maths studies", "math studies", "etudes mathematiques", "estudios matematicos"],
  "Further mathematics": ["further maths", "mathematiques complementaires", "ampliacion de matematicas", "matematicas adicionales"],
  "Information technology in a global society": ["itgs", "tisg", "information technology in a global society itgs", "tecnologia de la informacion en una sociedad global", "technologie de l information dans une societe globale"],
  "Literature and performance": ["literatura y representacion teatral", "litterature et representation theatrale"],
  "Text and performance": [],
  "Visual arts": ["arts visuels", "artes visuales"],
  "Theatre": ["theatre arts", "teatro"],
  "Film": ["cine", "cinema"],
  "Music": ["musique", "musica", "musik"],
  "Dance": ["danse", "danza"],
  "Classical Greek": [], "Latin": [],
  "Turkey in the 20th century": ["turkey in the twentieth century", "20 yuzyilda turkiye"],
  "Theory of knowledge": ["theorie de la connaissance", "teoria del conocimiento", "erkenntnistheorie", "认识论"],
  "Extended essay": ["extended essays", "extended essay and tok", "memoire", "memoires", "monografia", "monografias"],
};
const known = new Map(Object.entries(names).flatMap(([name, others]) => [plainName(name), ...others].map((each) => [each, name])));
const languages = Object.fromEntries(Object.entries({
  English: "anglais ingles englisch", French: "francais frances franzosisch", Spanish: "espagnol espanol spanisch", German: "allemand aleman deutsch",
  Chinese: "chinois chino", Italian: "italien italiano", Japanese: "japonais japones", Portuguese: "portugais portugues", Russian: "russe ruso", Arabic: "arabe",
  Catalan: "catala",
}).flatMap(([name, others]) => others.split(" ").map((each) => [each, name])));

const levelWords = [["B", /\b(?:hl (?:and )?sl|sl (?:and )?hl|(?:higher|standard)(?: level)? and (?:higher|standard) level|ns (?:et )?nm|ns (?:y )?nm|nm y ns)\b/],
  ["H", /\b(?:hl|higher level|ns|niveau superieur|nivel superior|leistungsstufe)\b/], ["S", /\b(?:sl|standard level|nm|niveau moyen|nivel medio|grundstufe)\b/]];
const zoneWords = /\b(?:tz|time ?zone|zone horaire|zona horaria|fuseau horaire|zeitzone|zone|variant|variante|v) ?(\d)\b/;
// The regions of time zones 1 and 2, printed beside or in place of their number.
const americas = /\bib ?na\b|\bib ?la\b|\b(?:ib|bi) (?:latin america|north america|amerique|america)|\biba\b/, others = /\bib ?ap\b|\bib ?aem\b|\b(?:ib|bi) (?:africa|afrique|afrika|asi)/;
const zoneOf = (text) => text.match(zoneWords)?.[1] ?? (americas.test(text) ? others.test(text) ? null : "1" : others.test(text) ? "2" : null);

// A printed subject line as { name, code, level, zone }, or null.
export function reportSubject(line) {
  // "BiologieTZ2", "Italian ab initio SL May 2016", "Modern Greek A: … (LAL)".
  const apart = line.replace(/(\p{Ll})(TZ\d)/gu, "$1 $2"), zone = zoneOf(plainName(apart));
  let text = plainName(apart.replace(/\((?:IB|BI|regi)[^)]*\)?/gi, " ").replace(/\((?:LAL|ESS|SEHS)\)/g, " ").replace(/^Subject: |\bsubject report\b/gi, "")).replace(dated, " ");
  text = text.replace(new RegExp(zoneWords, "g"), " ").replace(/\b(?:ibna|ibla|ibap|ibaem)\b( and\b)?/g, " ").replace(/ +/g, " ").trim();
  let level = null;
  for (const [each, words] of levelWords) if (words.test(text)) { level ??= each; text = text.replace(words, " ").replace(/ +/g, " ").trim(); }
  const listed = known.get(text);
  // A language: "Francais A : langue et littérature", "Chinese B - Mandarin".
  const [, language, course, field] = /^(\p{L}+(?: \p{L}+)?) (ab initio|a1|a2|a|b)(?: (.+))?$/u.exec(text
    .replace(/ ab(?: intio)?$/, " ab initio").replace(/\blit$/, "literature")
    // "Arabic Language and Literature" leaves out the A.
    .replace(/^((?:modern )?\p{L}+) ((?:language and )?literature)$/u, "$1 a $2")) ?? [];
  let name = listed;
  if (!name && language && (course !== "a" || field)) {
    const proper = (languages[language] ?? language).replace(/(?:^| )\p{L}/gu, (letter) => letter.toUpperCase());
    const part = !field ? "" : course === "b" ? /^(?:mandarin|cantonese)$/.test(field) ? ` - ${field[0].toUpperCase()}${field.slice(1)}` : null
      : /^(?:litterature|literatura|literature|literatur)$/.test(field) ? ": literature"
      : /^(?:langue|lengua|language|sprache) (?:et|y|and|und) (?:litterature|literatura|literature|literatur)$/.test(field) ? ": language and literature" : null;
    if (part !== null) name = `${proper} ${course === "ab initio" ? course : course.toUpperCase()}${part}`;
  }
  if (!name) return null;
  return { name: name[0].toUpperCase() + name.slice(1), code: subjects[name] ?? subjectCode(name), level: level === "B" ? null : level, zone: zone && zone !== "0" ? "TZ" + zone : null };
}

// A translation may keep the English heading ("SUBJECT REPORTS – MAY 2005 /
// CHIMIE"): its text tells. Chinese is written in two scripts, each with its own report.
const common = { fr: /\b(?:les?|des|une|dans|sont|pour)\b/gi, es: /\b(?:los|las|una|del|para|con)\b/gi, de: /\b(?:und|der|die|nicht|eine|wurden?)\b/gi, tr: /\b(?:ve|bir|bu|için)\b|[ığş]/gi, "": /\b(?:the|of|and|was|were|this)\b/gi };
export function writtenIn(text, subject) {
  if ((text.match(/\p{Script=Han}/gu)?.length ?? 0) > 15 && !/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)) return /[學國語與對應寫體數]/.test(text) ? "zh-Hant" : "zh";
  // A report on a language may be written in it: that is no translation.
  if (!subject || / (?:A|A1|A2|B|ab initio)\b/.test(subject.name)) return null;
  const counts = Object.entries(common).map(([language, words]) => [language, text.match(words)?.length ?? 0]).sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 6 && counts[0][0] || null;
}

function heading(line) {
  const text = plainName(line), chinese = /^(20\d\d) ?年 ?(5|11) ?月(?:评估期)?学科报告/.exec(line.replace(/\s+/g, " ").trim());
  if (chinese) return { language: "zh", dates: [[chinese[2] === "5" ? "may" : "nov", chinese[1]]], rest: line.replace(/^.*?报告/, "") };
  const found = text.length < 180 && headings.find(({ name }) => name.test(text));
  return found ? { language: found.language, essay: found.essay, dates: datesOf(text), rest: text.replace(found.name, " ").replace(dated, " ").replace(/ +/g, " ").trim().replace(/^(?:de|et|du|subject) |^(?:de|et|du|subject)$/, "") } : null;
}
// "November 2008 / May 2009": one report on both; "novembre/mai 2012" gives no year for the first.
const datesOf = (text) => [...text.matchAll(dated)].map(([, name, year]) => [sessions[name], year]);

// Which report these opening pages are of, or null when they open no subject
// report. text: the cover, and the page behind it where the cover is a title alone.
export function parseReportCover(text) {
  const lines = text.split("\n").map((line) => line.replace(/[\x00-\x1f]+/g, " ").trim()).filter(Boolean);
  let at = -1, head = null;
  // The heading may print its month on the next line or the one before, or
  // close the page (a title page reads its running heading last).
  // "EXTENDED ESSAY / AND / TOK REPORTS / May 2003" fills a cover.
  const whole = lines.join(" ");
  if (whole.length < 250 && lines.length > 3) lines.push(whole);
  for (let index = 0; index < lines.length && !head; index++) {
    const found = heading(lines[index]);
    if (!found || (!found.dates.length && index > 4)) continue;
    const near = found.dates.length ? found.dates : datesOf(plainName(lines[index + 1] ?? "")).length && lines[index + 1].length < 40 ? datesOf(plainName(lines[index + 1])) : datesOf(plainName(lines[index - 1] ?? ""));
    if (!near.length) continue;
    at = index;
    head = { ...found, dates: near };
  }
  if (!head) {
    // Two reports head their pages "November 2016 Physics"; what follows is a report's.
    const [first = "", second = ""] = lines, dates = datesOf(plainName(first));
    if (dates.length !== 1 || !/^overall grade boundaries/i.test(lines[2] ?? "") || plainName(first).replace(dated, "").trim() !== plainName(second)) return null;
    at = 0; head = { language: "", dates, rest: "" };
  }
  const near = [...lines.slice(at + 1, at + 5), head.rest, ...lines.slice(0, at)].filter((line) => line && !/^[~.\-\s]*$/.test(line));
  let subject = null, subjectLine = null;
  for (const [index, line] of near.entries()) {
    if (line.length > 120) continue;
    subject = reportSubject(line) ?? (near[index + 1]?.length < 40 ? reportSubject(line + " " + near[index + 1]) : null);
    if (subject) { subjectLine = line; break; }
  }
  // A school's own subject ("Brazilian Social Studies"), set out as any other.
  if (!subject && !head.language && !head.essay && /^overall grade boundaries/i.test(lines[at + 2] ?? "") && /^\p{Lu}[\p{L} ,'’&-]{3,50}$/u.test(lines[at + 1])) {
    subjectLine = lines[at + 1];
    const name = subjectLine[0] + subjectLine.slice(1).toLowerCase();
    subject = { name, code: subjectCode(name), level: null, zone: null };
  }
  // The zone may stand on a line of its own, and its regions on another. History
  // names a zone in a heading of its boundaries: that is a paper's, not the report's.
  const around = lines.slice(0, at + 6), stop = around.findIndex((line, index) => index > at && /\b(?:level|paper|boundaries|niveau|nivel|bandas|seuils?)\b/i.test(line) && !reportSubject(line));
  const zone = subject && (subject.zone ?? zoneOf(plainName(around.slice(0, stop < 0 ? undefined : stop).filter((line) => line.length < 90).join(" | "))));
  let part = null;
  if (head.essay && subject?.name !== "Extended essay") {
    // Extended essay reports are written by subject; a report on papers under that heading is its subject's own.
    if (!/\b(?:higher|standard) level\b/i.test(lines.slice(0, 12).join("\n"))) {
      part = subject ?? (/general/i.test(lines.slice(at + 1, at + 3).join(" ")) ? null : { name: lines[at + 1], code: subjectCode(lines[at + 1] ?? "") });
      subject = { name: "Extended essay", code: subjectCode("Extended essay"), level: null, zone: null };
    }
  }
  return { dates: head.dates, language: head.language || writtenIn(text, subject), subject, subject_line: subjectLine, zone: zone ? (zone.startsWith("TZ") ? zone : zone === "0" ? null : "TZ" + zone) : null, part };
}

// Whether a cover may be a report's title page, which prints the subject and the
// publisher alone: its heading is then on the next page.
export const isReportTitlePage = (text) => !/mark ?scheme|All rights reserved|instructions (?:to|for) candidates/i.test(text) && !parseReportCover(text) &&
  text.split("\n").filter((line) => /\p{L}/u.test(line)).slice(0, 3).some((line, index, lines) => reportSubject(line.trim()) || reportSubject(line.trim() + " " + (lines[index + 1] ?? "").trim()));

export function identifySubjectReport(filename, text) {
  const printed = parseReportCover(text);
  if (!printed) return null;
  const issues = [], { subject, dates } = printed, [session, year] = dates.at(-1);
  if (!subject) issues.push("The subject printed on this report is not one Peep knows.");
  const claimed = !printed.zone && /time ?zone|zonas? horaria|variantes regionales|fuseaux? horaire|zones horaires|Zeitzone/i.test(text) && /(?<![A-Za-z])TZ([1-3])(?!\d)/i.exec(filename)?.[1];
  return {
    board: "IB", kind: "examiner_report",
    metadata: {
      syllabus: subject ? [subject.code] : [], subject_name: subject?.name ?? null, session, year: year.slice(2), type: "er", paper: null,
      // Two reports of one subject and session differ by level (Mathematics), by
      // zone, or, for the extended essay, by the essay's subject.
      part: printed.part?.code ?? subject?.level ?? null, ...(printed.part && { part_name: printed.part.name }),
      timezone: claimed ? "TZ" + claimed : printed.zone, ...(claimed && { variant_evidence: "filename" }), language: printed.language,
      ...(dates.length > 1 && { report_sessions: dates.map(([each, of]) => [Number(of), each]) }),
    },
    filename_metadata: null, specimen: false,
    validation: { state: issues.length ? "unverified" : "verified", issues },
  };
}
