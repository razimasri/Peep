// IB Diploma filename and printed-cover identification. Evidence and decisions:
// benchmark/ib-development.md. Identification only: IB documents get no route.
// 10: case studies and pre-released statements (pre_release_material).
// 11: translated papers (German, Spanish, French); Spanish markschemes are
// identified but left unverified.
// 12: covers to 2015: answer-box labels and digits around the level, a
// language subject's own reference, a translation printing TZ0.
// 13: Classical Greek's reference code (GREEK); Latin's French name.
// 14: markschemes to 2015: "MARKSCHEME" and "MARKING NOTES" in capitals, a
// name printed over several lines in three languages, references of A1 and A2
// subjects and of paper options.
// 15: the licence page of May 2019 to November 2020.
// 16: question papers of A1 and A2 subjects, whose reference may name the
// language by its library code (Croatian SCR, Pilipino TGL, Modern Greek GRE).
// 17: subjects examined to 2021 whose reference code is not their name's
// (Mathematics, Mathematical studies, Further mathematics, ITGS, Literature and
// performance), Business and management, History by route, and papers set by
// option, booklet or region as variants of their paper (paperVariant).
// 19: question papers of languages that go by two codes (Japanese, Mandarin,
// Malay) or by a library code ("Croatian A: literature"), school based syllabuses (Classical
// Greek and Roman studies, Art history) and booklets headed "Resource booklet".
// 20: a cover PDF.js misreads is read again as extraction reads it (catalogue.js),
// and the codes of more school based syllabuses. The new stamp also checks again
// the Cambridge files not recognised before: reports without a cover and
// threshold sheets naming no publisher (identification.js).
// 21: markschemes of listening and reading comprehension (references SLI, SRE),
// "Marking notes" with the year on a line of its own, names repeating their
// letter ("Japanese B / Japonais B / Japonés B"); Music's listening paper and
// score booklet; History's source booklets; case studies headed "Paper 3 – case
// study: …" and their translations; a cover for both levels in a file named by
// one; translated markschemes, kept without reading their answers. The new stamp
// also checks again the Cambridge files not recognised before: speaking notes
// and cards, specimen inserts and transcripts, answer sheets (identification.js).
// 22: reading comprehension without a time zone is a paper of its own beside
// listening comprehension (paperVariant "RE"); PDFs only the second reader
// opens, and notices in place of a document (catalogue.js).
// 23: the cover overrules the filename; a language without its course is the
// course of its reference (A1, A2, B); a markscheme printing no time zone keeps
// its filename's; covers known to misprint their paper (known-flaws.js).
// 24: the text booklet of reading comprehension takes that paper's variant too.
// 25: what a cover leaves out or PDF reading broke is completed from its own
// reference where the filename names the same paper; the reference's last letter
// tells a markscheme; recordings known by their reference. The new stamp also
// checks again the Cambridge files not recognised before (identification.js).
// 26: subject reports (boards/ib/report-cover.js).
import { correctFlaw } from "./known-flaws.js";
export const IB_IDENTIFICATION_REVISION = 26;

// Printed subject names and the IB codes their pre-2023 markscheme references use.
// Any other subject is identified by its printed name (subjectCode below).
export const subjects = {
  "biology": "BIOLO",
  "chemistry": "CHEMI",
  "physics": "PHYSI",
  "computer science": "COMSC",
  "design technology": "DESTE",
  "environmental systems and societies": "ENVSO",
  "sports, exercise and health science": "SPEXS",
  "sports, exercise health science": "SPEXS", // May 2018 markschemes.
  "mathematics: analysis and approaches": "MATHX",
  "mathematics: applications and interpretation": "MATHY",
  // Individuals and societies (codes from 2021–2022 markscheme references;
  // Digital society, first examined in 2024, prints none: its code is from its name).
  "business management": "BUSMT",
  "economics": "ECONO",
  "geography": "GEOGR",
  "global politics": "GLPOL",
  "history": "HISTX",
  // Medieval Europe and the Islamic world, examined to 2016. Route 2 is "history".
  "history route 1": "HISTI",
  "philosophy": "PHILO",
  "psychology": "PSYCH",
  "social and cultural anthropology": "SOCAN",
  "world religions": "WLDRE",
};
// Earlier names of these subjects.
const formerSubjects = { "history route 2": "HISTX", "business and management": "BUSMT" };
// Subjects identified by their name's code, printed in any case ("mathematics").
const namedSubjects = Object.fromEntries(["Mathematics", "Mathematical studies", "Further mathematics",
  "Information technology in a global society", "Literature and performance"].map((name) => [name.toLowerCase(), name]));
// The code of a name in lower case, and the name to keep when it is not listed.
const knownSubject = (name) => subjects[name] ?? formerSubjects[name]
  ? { code: subjects[name] ?? formerSubjects[name], name: null }
  : namedSubjects[name] ? { code: subjectCode(name), name: namedSubjects[name] } : null;
const levels = {
  "higher level": "H",
  "standard level": "S",
  "higher level and standard level": "B",
  // Individuals and societies covers (History P1 M24, Business management P1 M25).
  "higher and standard level": "B",
  "higher & standard level": "B",
  "higher / standard level": "B",
  "standard / higher level": "B",
  "standard and higher level": "B",
  // Some covers print the level without "level" (Physics HL markscheme, N24).
  "higher": "H",
  "standard": "S",
};
const fileLevels = { HL: "H", SL: "S", HLSL: "B" };
// A subject outside the list gets a code from its printed name, case and
// punctuation ignored: "Digital society", "Digital Society" → DIGITALSOCIETY.
export const subjectCode = (name) =>
  name.normalize("NFD").toUpperCase().replace(/[^A-Z0-9]/g, "");
// MYP on-screen examinations (eAssessment). The IB prints no syllabus codes for
// them: Peep's codes are subjectCode("MYP " + name). Identification does not
// recognise MYP papers yet; the catalogue uses this list to name them.
export const mypSubjects = Object.fromEntries([
  "language and literature", "language acquisition",
  "biology", "chemistry", "physics", "integrated sciences",
  "mathematics", "extended mathematics",
  "geography", "history", "integrated humanities",
  "interdisciplinary learning",
].map((name) => [name, subjectCode("MYP " + name)]));
// The code in a subject's printed reference where its name gives another here:
// "M12/2/GREEK/HP1/ENG/TZ0/XX" on a "CLASSICAL GREEK" cover. Mathematics has one
// for each level.
const referenceCodes = {
  CLASSICALGREEK: { B: "GREEK", H: "GREEK", S: "GREEK" },
  MATHEMATICS: { H: "MATHL", S: "MATME" },
  MATHEMATICALSTUDIES: { S: "MATSD" },
  FURTHERMATHEMATICS: { H: "FURMA", S: "FURMA" },
  INFORMATIONTECHNOLOGYINAGLOBALSOCIETY: { B: "ITGSX", H: "ITGSX", S: "ITGSX" },
  LITERATUREANDPERFORMANCE: { S: "TEXTP" },
  CLASSICALGREEKANDROMANSTUDIES: { S: "CLGRS" },
  ARTHISTORY: { S: "ARTHS" },
  ASTRONOMY: { S: "ASTRO" },
  NATUREOFSCIENCE: { S: "NATSC" },
  PEACEANDCONFLICTSTUDIES: { S: "PCONS" },
  POLITICALTHOUGHT: { S: "POLTH" },
  TEXTANDPERFORMANCE: { S: "TEXTP" },
  WORLDPOLITICSANDINTERNATIONALRELATIONS: { S: "WLDPO" },
};
// Papers set as several booklets of one session, level and number: the options
// of Mathematics P3, the prescribed subjects of History route 2 P1 (S1–S3) and
// the regions of History P3. Each booklet is a variant of its paper, named by the
// code its reference prints ("M10/5/MATHL/HP3/ENG/TZ0/DM"); a cover without that
// code names the booklet ("Paper 3 – calculus"). Names are matched without
// accents, on English, French, Spanish and German covers and in filenames.
const plain = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const paperOptions = {
  "MATHEMATICS HP3": [
    ["DM", /discrete mathematics|mathematiques discretes|matematicas discretas/],
    ["SE", /calculus|series and differential equations|\banalyse\b|\banalisis\b|series et equations differentielles|series y ecuaciones diferenciales/],
    ["SG", /\bsets,? (?:groups|relations)|ensembles, relations|conjuntos, relaciones/],
    ["SP", /statistics and proba|statistiques et proba|estadistica y proba/],
  ],
  "HISTX BP1": [
    ["S1", /^peacemaking|^friedensstiftung|^pacificacion|^retablissement/],
    ["S2", /arab.israeli|israelisch.arabische|arabe.israeli|israelo.arabe/],
    ["S3", /communism in crisis|kommunismus in der krise|comunismo en crisis|communisme en crise/],
  ],
  // To 2016 "Europe and the Middle East" and "Africa", since "Europe" and "Africa and the Middle East".
  "HISTX HP3": [
    ["AF", /\bafri[ckq]/],
    ["AM", /\bameri[ck]|\bamerique/],
    ["AO", /\basi[ae]\b/],
    ["EM", /\beurop\w* (?:and the m|und des nahen|y (?:de )?oriente|et du moyen)/],
    ["EU", /\beurop/],
  ],
};
const optionOf = (syllabus, paper, year, text) => {
  const code = paperOptions[syllabus + " " + paper]?.find(([, name]) => name.test(plain(text)))?.[0] ?? null;
  // Asia and Oceania is AO to 2016 and OC since.
  return code === "AO" && year && Number(year) > 16 ? "OC" : code;
};
export const isReading = ({ paper, booklet, timezone, variant_option }) =>
  /^[HSB]P2$/.test(paper ?? "") && !timezone && !variant_option && /^reading comprehension\b/.test(booklet ?? "");
// The variant in a paper's key: its option, its time zone, or both, "EU TZ1".
export const paperVariant = (metadata) => [metadata.variant_option, metadata.timezone].filter(Boolean).join(" ");
// A printed subject name: letters, spaces and ":,'-&()", no digits (but the
// "A1" and "A2" of language subjects to 2012) or box labels.
const subjectName = (line) =>
  line && line.length <= 60 && /^\p{Lu}[\p{L} :,'’&()-]*(?: A[12])?$/u.test(line) &&
  !/^(?:Mark ?scheme|Marking notes|Candidate|Instructions)\b/i.test(line) &&
  !/^(?:January|February|March|April|May|June|July|August|September|October|November|December)\b/.test(line);
const fileSubjects = Object.fromEntries(
  Object.entries({ ...subjects, ...formerSubjects, ...Object.fromEntries(Object.keys(namedSubjects).map((name) => [name, subjectCode(name)])),
    itgs: subjectCode("Information technology in a global society") }).map(([name, code]) => [
    name.replace(/[:,]/g, "").replace(/\s+/g, "_"),
    code,
  ]),
);
// Examinations of the May session can start in late April (Physics 1B, 29 April 2025).
const months = { april: "may", may: "may", october: "nov", november: "nov" };
const metadata = (values) => ({
  syllabus: [],
  session: null,
  year: null,
  type: null,
  paper: null,
  timezone: null,
  ...values,
});
const component = (level, paper) =>
  level && paper ? level + "P" + paper : null;
// A recognised level line means the cover was read, so a missing subject is out of scope.
const readLevel = (text) =>
  /^\s*(?:Higher|Standard)(?: level)?(?: and standard level| ?\/ ?standard level)?\s*$/im.test(text);
// The dash before a booklet's name may end in a tab read as a control character.
const bookletName = (name) => name?.replace(/^[\x00-\x1f]+/, "").toLowerCase() ?? null;
const zone = (tz) => (tz && tz !== "TZ0" ? tz : null);
// Translated papers (May 2025: German, Spanish, French; ib-development.md) print
// the cover in their own language after the licence notice: "Mathematik: Analyse
// und Ansätze / Leistungsstufe / 1. Klausur / 15. Mai 2025", "Biología / Nivel
// Superior / Prueba 1A / 12 de mayo de 2025", "Histoire / Niveau supérieur /
// Épreuve 3 – histoire de l’Europe / 6 mai 2025". Translated subject names are
// listed in English (subjects above, or the English cover's printed name).
// Spanish markschemes: "Esquema de calificación / Mayo de 2025 / Biología / Nivel medio".
const translations = {
  de: {
    file: "German", reference: "GER",
    levels: { "leistungsstufe": "H", "grundstufe": "S", "leistungs- und grundstufe": "B" },
    paper: /^(?:(\d[AB]?)\. Klausur|Klausur (\d[AB]?))(?:\s*[–-]\s*(.+))?$/i,
    listening: null, score: null, material: null, resource: null, source: /^quellenhandbuch$/, region: /^(?:aspekte der )?geschichte /,
    months: { april: "may", mai: "may", oktober: "nov", november: "nov" },
    subjects: { "biologie": "biology", "chemie": "chemistry", "geschichte": "history", "geschichte bereich 2": "history route 2",
      "mathematik: analyse und ansätze": "mathematics: analysis and approaches" },
  },
  es: {
    file: "Spanish", reference: "SPA", markscheme: /^Esquema de calificación$/i,
    levels: { "nivel superior": "H", "nivel medio": "S", "nivel superior y nivel medio": "B", "nivel medio y nivel superior": "B", "nivel medio / superior": "B" },
    paper: /^Prueba ?(\d[AB]?)()(?:\s*[–-]\s*(.+))?$/i,
    listening: /^prueba de comprensión auditiva$/i, score: /^cuadernillo de partituras?$/i,
    material: /^(?:(estudio de caso)|enunciado previamente publicado) ?: (\S.*)$/i,
    use: /\bpara us(?:o|ar) en ((?:mayo|noviembre)(?: y (?:mayo|noviembre))?) de (20\d{2})\b/i, served: /\bprueba (?:(\d[AB]?) de nivel (superior|medio)(?: y (?:de )?nivel (superior|medio))?|de nivel (superior|medio) (\d[AB]?))/gi,
    resource: /^cuadernillo de consulta$/, source: /^cuadernillo de fuentes$/, region: /^(?:aspectos de la )?historia /,
    months: { abril: "may", mayo: "may", octubre: "nov", noviembre: "nov" },
    subjects: { "biología": "biology", "química": "chemistry", "física": "physics", "informática": "computer science",
      "tecnología del diseño": "design technology", "sistemas ambientales y sociedades": "environmental systems and societies",
      "ciencias del deporte, el ejercicio y la salud": "sports, exercise and health science",
      "matemáticas: análisis y enfoques": "mathematics: analysis and approaches",
      "matemáticas: aplicaciones e interpretación": "mathematics: applications and interpretation",
      "gestión empresarial": "business management", "economía": "economics", "geografía": "geography",
      "política global": "global politics", "historia": "history",
      "historia itinerario 1": "history route 1", "historia itinerario 2": "history route 2", "empresa y gestión": "business and management",
      "matemáticas": "mathematics", "estudios matemáticos": "mathematical studies",
      "tecnología de la información en una sociedad global": "information technology in a global society", "filosofía": "philosophy", "psicología": "psychology",
      "antropología social y cultural": "social and cultural anthropology", "religiones del mundo": "world religions",
      "sociedad digital": "Digital society", "música": "Music", "latín": "Latin", "literatura y representación teatral": "literature and performance" },
  },
  fr: {
    file: "French", reference: "FRE",
    levels: { "niveau supérieur": "H", "niveau moyen": "S", "niveau supérieur et niveau moyen": "B", "niveau moyen et niveau supérieur": "B" },
    paper: /^Épreuve (\d[AB]?)()(?:\s*[–-]\s*(.+))?$/i,
    listening: /^épreuve de (?:perception musicale|compréhension auditive)$|^épreuve d[’']écoute$/i, score: /^livret de partitions$/i,
    material: /^(?:(étude de cas)|énoncé publié à l[’']avance) ?: (\S.*)$/i,
    use: /(?<!\p{L})[àa] utiliser en ((?:mai|novembre)(?: et (?:mai|novembre))?) (20\d{2})\b(?!(?:,| et) )/iu, served: /(?:\bniveau (supérieur|moyen) )?épreuve (\d[AB]?)(?: (?:du |de )?niveau (supérieur|moyen))?/gi,
    resource: /^livret de documentation$/, source: /^recueil de sources$/, region: /^(?:aspects de l[’'])?histoire /,
    months: { avril: "may", mai: "may", octobre: "nov", novembre: "nov" },
    subjects: { "biologie": "biology", "chimie": "chemistry", "physique": "physics", "informatique": "computer science",
      "technologie du design": "design technology", "systèmes de l’environnement et sociétés": "environmental systems and societies",
      "science du sport, de l’exercice et de la santé": "sports, exercise and health science",
      "mathématiques: analyse et approches": "mathematics: analysis and approaches",
      "mathématiques: applications et interprétation": "mathematics: applications and interpretation",
      "gestion des entreprises": "business management", "économie": "economics", "géographie": "geography",
      "politique mondiale": "global politics", "histoire": "history",
      "histoire module 2": "history route 2", "commerce et gestion": "business and management",
      "mathématiques": "mathematics", "études mathématiques": "mathematical studies", "philosophie": "philosophy", "psychologie": "psychology",
      "religions du monde": "world religions", "latin": "Latin", "technologies de l’information dans une société globale": "information technology in a global society",
      "société numérique": "Digital society", "musique": "Music" },
  },
};
// The filename's language word ("[German]", "_Spanish") for each translation.
const translationFiles = Object.fromEntries(Object.entries(translations).map(([code, { file }]) => [file, code]));
// A translated cover's level line, the subject above it and the paper below it.
function parseTranslatedCover(lines, result) {
  for (const [language, words] of Object.entries(translations)) {
    const at = lines.findIndex((line) => words.levels[line.toLowerCase()]);
    if (at < 0) continue;
    result.language = language;
    for (const span of [1, 2, 3]) {
      if (at - span < 0) break;
      const name = words.subjects[lines.slice(at - span, at).join(" ").toLowerCase().replace(/\s+([:,])/g, "$1")];
      if (!name) continue;
      const known = knownSubject(name);
      result.syllabus = [known?.code ?? subjectCode(name)];
      if (!known || known.name) result.subject_name = known?.name ?? name;
      break;
    }
    const paper = lines[at + 1]?.match(words.paper);
    if (paper) {
      result.paper = component(words.levels[lines[at].toLowerCase()], (paper[1] || paper[2]).toUpperCase());
      result.booklet = bookletName(paper[3]);
      result.booklet_lines = result.booklet && result.booklet + " " + (lines[at + 2] ?? "").toLowerCase();
    }
    // The type rules read English booklet words: "resource booklet", "source
    // booklet" (History P1; no type, as in English) and a History Paper 3 region.
    if (words.listening?.test(lines[at + 1] ?? "")) result.paper = component(words.levels[lines[at].toLowerCase()], "1");
    const score = words.score?.test(lines[at + 1] ?? "");
    if (score) result.paper = component(words.levels[lines[at].toLowerCase()], "1");
    const booklet = score ? "score booklet" : !result.booklet ? null : words.resource?.test(result.booklet) ? "resource booklet"
      : words.source.test(result.booklet) ? "source booklet"
      : words.region.test(result.booklet) ? "history of " + result.booklet : result.booklet;
    return { ...words, booklet };
  }
  return null;
}

// The sessions a case study serves: "mayo y noviembre", "May and November".
function setSessions(result, use, names) {
  result.sessions = use[1].toLowerCase().split(/ (?:and|y|et) /).map((month) => names[month]);
  result.session = result.sessions[0];
  result.year = use[2].slice(-2);
}
// A translated case study without a level line: "Gestión Empresarial / Estudio de
// caso: Accord / Para uso en noviembre de 2019 / … para la prueba 1 de Nivel
// Superior y para la prueba 1 de Nivel Medio".
function parseTranslatedMaterial(lines, flat, result) {
  for (const [language, words] of Object.entries(translations)) {
    const at = lines.findIndex((line) => words.material?.test(line));
    if (at < 1) continue;
    const use = words.use.exec(flat), name = words.subjects[lines[at - 1].toLowerCase()];
    // One number may serve two levels: "la prueba 1 de Nivel Superior y Nivel Medio".
    const served = [...flat.matchAll(words.served)].flatMap((m) => m.slice(1).filter((part) => /^\p{L}/u.test(part ?? "")).map((level) => ({
      paper: m.slice(1).find((part) => /^\d/.test(part ?? "")), level: level.toLowerCase() })));
    const papers = new Set(served.map((one) => one.paper)), both = new Set(served.map((one) => one.level)).size === 2;
    if (!name || !use || papers.size !== 1) return;
    const known = knownSubject(name), [, study, title] = words.material.exec(lines[at]);
    Object.assign(result, { language, type: "pm", material: study ? "case_study" : "pre_released_statement", title,
      syllabus: [known?.code ?? subjectCode(name)], paper: component(both ? "B" : served[0].level === "superior" || served[0].level === "supérieur" ? "H" : "S", [...papers][0]) });
    if (!known || known.name) result.subject_name = known?.name ?? name;
    setSessions(result, use, words.months);
    return;
  }
}

// Question papers are distributed with a licence notice before the cover. The
// notice of May 2019 to November 2020 names no copyright holder: "No part of this
// product may be reproduced … without written permission from the IB."
export function isIbLicencePage(text) {
  const flat = text.replace(/\s+/g, " ");
  return (
    ((/© International Baccalaureate Organization \d{4}/.test(flat) && /All rights reserved/.test(flat)) ||
      /No part of this product may be reproduced\b.*\bwithout written permission from the IB\b/.test(flat)) &&
    !/^\s*Mark ?scheme\s*$/im.test(text) &&
    !/^\s*(?:Higher|Standard) level\b/m.test(text)
  );
}
// The dash of a document number is sometimes a glyph without a mapping, read as
// one to three arbitrary characters: "2224�œ�6002M" (MuPDF), "2224ௗ±ௗ6002M"
// (PDF.js). Never digits, spaces or Latin letters ("2024 May 2024" is a date).
const numberDash = " ?(?:[–-]|[^\\dA-Za-z\\s]{1,3}) ?";
// A printed reference: M21/4/PHYSI/HPM/ENG/TZ1/XX/M; A1 and A2 subjects
// "M12/1/A1ENG/SP1/ENG/TZ1/XX/M"; a paper's option or region in place of XX,
// "M10/5/MATHL/HP3/ENG/TZ0/DM/M", "N13/3/HISTX/HP3/SPA/TZ0/AM/M", or a booklet "S1" (History route 2 P1).
// Reading and listening comprehension, both Paper 2 of a language: "M21/2/ABJPN/SRE/JPN/TZ0/XX/M", "SLI".
const printedReference =
  /\b([MN])(\d{2})\/\d\/([A-Z][A-Z\d][A-Z]{3})\/([HSB])(?:P([0-9M][AB]?)|RE|LI)\/([A-Z]{3})\/(TZ\d)\/([A-Z][A-Z\d])(?:\/(M|Q|T|SC|CS|RE))?\b/;
// "M 16 /3/GEOGR/BP2/ FRE/TZ0/XX/RE", "m15/6/MUSIC/BP1/eng/TZ0/XX/SC".
const referenceIn = (flat) => printedReference.exec(flat) ??
  printedReference.exec(flat.toUpperCase().replace(/\b([MN]) (?=\d{2} ?\/)/g, "$1").replace(/ ?\/ ?/g, "/"));
// Markscheme covers name no publisher; their IB reference or document number does.
// Some May 2025 Biology markschemes print the number without M ("2225 – 6014").
export function hasIbEvidence(text) {
  const flat = text.replace(/\s+/g, " ");
  return (
    /INTERNATIONAL BACCALAUREATE|BACCALAURÉAT INTERNATIONAL/i.test(flat) ||
    Boolean(referenceIn(flat)) ||
    (/^\s*(?:Mark ?scheme|Marking\s+notes(?: Zone \d)?|Esquema\s+de\s+calificación)\s*$/im.test(text) &&
      (new RegExp("\\b[28]\\d{3}" + numberDash + "\\d ?\\d ?\\d ?\\d(?: ?M)?\\b").test(flat) ||
        // No other board's scheme names one of these levels and a paper; the
        // reference may be misprinted ("M21/2/ABENGHP1/ENG") or left out.
        (/^\s*(?:(?:Higher|Standard) ?level|Nivel (?:superior|medio))\b/im.test(text) && /\b(?:Paper|Prueba) ?\d/i.test(flat))))
  );
}

const fileGrammar =
  /^(.+?)_paper_(\d[AB]?)(?:_+(?!TZ\d_|(?:HL|SL|HLSL)(?:_|$))([A-Za-z][^[]*?))?_+(?:(TZ\d)_+)?(?:\[([^\]]+)\]_)?(HL|SL|HLSL)(?:_(markscheme|ms))?(?:_([A-Za-z]+))?(?:\s*\(\d+\))?$/;
export function parseIbFileName(filename) {
  const stem = filename
    .split(/[\\/]/)
    .at(-1)
    .replace(/\.[^.]*$/, "")
    .replace(/_(Spanish|French|German)_(markscheme)$/, "_$2_$1");
  // Music's one written paper has no number: "Music_listening_paper_SL",
  // "Music_HLSL_markscheme", "Music___score_booklet_HLSL_French".
  const unnumbered = stem.match(/^(Music)_+(?:(listening_paper|scores?_booklet)_+)?(HL|SL|HLSL)(?:_(markscheme))?(?:_([A-Za-z]+))?(?:\s*\(\d+\))?$/);
  if (unnumbered && Boolean(unnumbered[2]) !== Boolean(unnumbered[4]))
    return metadata({ syllabus: ["MUSIC"], subject_name: "Music", type: unnumbered[4] ? "ms" : unnumbered[2] === "listening_paper" ? "qp" : "resource",
      paper: component(fileLevels[unnumbered[3]], "1"), language: unnumbered[5] ?? "English" });
  const m = stem.match(fileGrammar);
  if (!m) return null;
  const [, subject, paper, descriptor, tz, bracketLanguage, level, ms, suffix] =
    m;
  const language = (bracketLanguage ?? suffix ?? "English").replace(/^Spa$/, "Spanish");
  const booklet = descriptor?.replace(/_+/g, " ");
  const code = fileSubjects[subject.toLowerCase()];
  // "Mathematics_paper_3_Calculus_HL", "History_route_2_paper_1_Communism_in_crisis_1976-89_HLSL".
  const option = optionOf(code, component(fileLevels[level], paper), null, booklet ?? "");
  return metadata({
    syllabus: code ? [code] : [],
    type: ms
      ? "ms"
      : /^(?:case study|pre-released statement)$/.test(booklet ?? "")
        ? "pm"
      : /resources? booklet|text booklet/.test(booklet ?? "")
        ? "resource"
        : !booklet || option || /(?:^| )question booklet$|^history of /.test(booklet)
          ? "qp"
          : null,
    paper: component(fileLevels[level], paper),
    timezone: zone(tz),
    language,
    subject_name: subject.replace(/_+/g, " "),
    ...(option && { option }),
  });
}

// IB names a listening paper's recording by the reference the paper prints, in
// small letters without its slashes: M24/2/ABSWA/HLI/SWA/TZ0/XX/L is
// "m242abswahliswatz0xxl.mp3" (AB: language B; AN: ab initio). Chinese says by the
// subject's code (CMA, CCA), its language (MAN) or the place after the zone (MA, CA)
// which is spoken.
const recordingLanguages = {
  ara: "Arabic", dan: "Danish", dut: "Dutch", eng: "English", fin: "Finnish", fre: "French", ger: "German", heb: "Hebrew",
  hin: "Hindi", ind: "Indonesian", ita: "Italian", jpn: "Japanese", kor: "Korean", mal: "Malay", man: "Mandarin", nor: "Norwegian",
  por: "Portuguese", rus: "Russian", spa: "Spanish", swa: "Swahili", swe: "Swedish", tam: "Tamil", cma: "Mandarin", cca: "Cantonese",
};
export function parseIbRecordingName(filename) {
  const m = /^([mn])(\d{2})2(ab|an)([a-z]{3})([hs])li([a-z]{3})tz(\d)(xx|ma|ca)l(?:\s*\(\d+\))?\.mp3$/i.exec(filename.split(/[\\/]/).at(-1))?.map((part) => part.toLowerCase());
  if (!m) return null;
  const [, month, year, course, code, level, language, tz, option] = m;
  const spoken = code === "chi" ? { ma: "Mandarin", ca: "Cantonese" }[option === "xx" ? language.slice(0, 2) : option] : recordingLanguages[code];
  if (!spoken) return null;
  // As its papers' covers name the subject: Kiswahili since 2023.
  const name = course === "ab" && ["Mandarin", "Cantonese"].includes(spoken) ? `Chinese B ${spoken}`
    : `${spoken === "Swahili" && Number(year) > 22 ? "Kiswahili" : spoken} ${course === "ab" ? "B" : "ab initio"}`;
  return metadata({ syllabus: [subjectCode(name)], subject_name: name, session: month === "m" ? "may" : "nov", year, type: "sf",
    paper: component(level.toUpperCase(), "2"), timezone: zone("TZ" + tz), booklet: "listening comprehension", spoken });
}

// Language subjects print their covers in English, French and Spanish. The
// English heading is put first as the usual lines: name, level, "Paper n".
//  - Question papers: "English B – Higher level – Paper 1" on one line.
//  - Markschemes: a date "May / Mai / Mayo de 2025", then the name ("English A:
//    literature" above its translations, or "English / Anglais / Inglés B"), then
//    the level, alone with "Paper / Épreuve / Prueba 1" below, or as "Standard
//    level – Paper 2 – Listening comprehension" (Spanish ab initio M25).
const levelWords = "(?:Standard (?:/|and) Higher level|(?:Higher|Standard)(?: level)?(?: and standard level)?)";
// Covers to 2015 print the name's three languages over one to four lines:
// "GERMAN / ALLEMAND / ALEMÁN A1", "PORTUGUESE / PORTUGAIS / | PORTUGUÉS B",
// "ENGLISH / ANGLAIS / INGLÉS A: | LANGUAGE AND LITERATURE / | LANGUE ET … ".
const trilingualName = /^([^\/]+?) \/ [^\/]+ \/ [^\/]+? (A1|A2|A|B|ab initio)(?:: ([^\/]+?) \/ .+)?$/i;
const levelAndPaper = new RegExp("^(" + levelWords + ")(?: – (Paper \\d[AB]?(?: – .+)?))?$", "i");
function trilingualHeading(lines) {
  const one = new RegExp("^(.+?) ?– (" + levelWords + ") – (Paper \\d[AB]?(?: – .+)?)$", "i");
  const heading = lines.map((line) => one.exec(line)).find(Boolean);
  if (heading) return [heading[1].replace(/^\p{Ll}/u, (letter) => letter.toUpperCase()), ...heading.slice(2, 4)];
  // "Danish / Danois/ Danés B"; "Japanese B / Japonais B / Japonés B" repeats the letter.
  lines = lines.map((line) => !/\p{L} ?\/ ?\p{L}/u.test(line) ? line
    : line.replace(/ ?\/ ?/g, " / ").replace(/^([^/]+?) (A1|A2|B|ab initio) \/ ([^/]+?) \2 \/ ([^/]+?) \2$/i, "$1 / $3 / $4 $2"));
  const date = lines.findIndex((line) => /^(?:April|May|October|November) \/ /i.test(line));
  // Language A names have their two translations between name and level.
  const at = date < 0 ? -1 : lines.findIndex((line, index) => index > date + 1 && index <= date + 7 && levelAndPaper.test(line));
  if (at < 0) return null;
  const level = levelAndPaper.exec(lines[at]);
  // A variety below the name, "Cantonese / Cantonais / Cantonés", is part of the
  // subject, as question papers print it: "Chinese B (Cantonese)".
  const variety = lines.slice(date + 2, at).map((line) => /^(\S+) \/ \S+ \/ \S+$/.exec(line)).find(Boolean);
  const joined = trilingualName.exec(lines.slice(date + 1, at).join(" "));
  const name = joined ? joined[1] + " " + joined[2] + (joined[3] ? ": " + joined[3] : "") : lines[date + 1].replace(/^(.+?) \/ .+ \/ \S+(.*)$/, "$1$2") + (variety ? " (" + variety[1] + ")" : "");
  const paper = level[2] ?? lines.slice(at + 1).map((line) =>
    /^Paper \/ \S+ \/ \S+ (\d[AB]?)$/i.exec(line)).find(Boolean)?.[1];
  return paper ? [name, level[1], /^Paper/.test(paper) ? paper : "Paper " + paper] : null;
}

// Covers to 2015 with answer boxes print the box label between the subject and
// the level, and the boxes' digits around the paper line: "CHEMISTRY / Candidate
// session number / HIGHER LEVEL / 0 / 0 / PAPER 2" (M11), "BIOLOGÍA / Número de
// convocatoria del alumno / NIVEL SUPERIOR / …", "CHIMIE / Numéro de session du
// candidat / …", "BIOLOGIE / Prüfungsnummer des Kandidaten / LEISTUNGSSTUFE / …".
// The examination code's boxes print one digit or the dash per line.
const boxFurniture = /^(?:\d|[–-]|School based syllabus|Candidate session number|Número de convocatoria del alumno|Numéro de session du candidat|Prüfungsnummer des Kandidaten)$/i;
// A name printed in capitals ("LATIN", "ESTONIAN A: LITERATURE") is kept as later
// covers print it: "Latin", "Estonian A: literature" (a lone A or B stays).
const printedName = (name) => /\p{Ll}/u.test(name) ? name
  : name.toLowerCase().replace(/^\p{L}|(?<=\s)[ab](?=[12]?(?:$|[\s:]))/gu, (letter) => letter.toUpperCase());

export function parseIbCover(text) {
  const all = text
    .replaceAll("\u200b", "")
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const flat = all.join(" ");
  const lines = all.filter((line) => !boxFurniture.test(line))
    .map((line) => line.replace(/^(Higher|Standard)level\b/i, "$1 level").replace(/^(A|B) ?:(?=\p{L})/u, "$1: "));
  // "November / Novembre / Noviembre de" prints its year on the next line.
  const split = lines.findIndex((line, index) => /^(?:April|May|October|November) ?\/ .*[\p{L}/]$/iu.test(line) && /^(?:\p{L}+ )?(?:de )?20 ?\d ?\d$/u.test(lines[index + 1] ?? ""));
  if (split >= 0) lines.splice(split, 2, lines[split] + " " + lines[split + 1]);
  const result = metadata({});
  const heading = trilingualHeading(lines);
  if (heading) lines.unshift(...heading);
  // The file may store the level before the subject printed over it: "Standard
  // level / Biology / Paper 2" (markschemes of November 2016 and 2018).
  const early = lines.findIndex((line, index) => levels[line.toLowerCase()] && knownSubject((lines[index + 1] ?? "").toLowerCase()) &&
    /^Paper\s*\d/i.test(lines[index + 2] ?? "") && !knownSubject((lines[index - 1] ?? "").toLowerCase()));
  if (early >= 0) lines.splice(early, 2, lines[early + 1], lines[early]);
  const at = lines.findIndex((line) => levels[line.toLowerCase()]);
  const translated = at < 0 ? parseTranslatedCover(lines, result) : null;
  if (at >= 0) {
    const level = levels[lines[at].toLowerCase()];
    for (const span of [1, 2, 3]) {
      if (at - span < 0) break;
      const name = lines
        .slice(at - span, at)
        .join(" ")
        .toLowerCase()
        // PDF.js may read "Mathematics : analysis and approaches".
        .replace(/\s+([:,])/g, "$1");
      const known = knownSubject(name);
      if (known) {
        result.syllabus = [known.code];
        if (known.name) result.subject_name = known.name;
        break;
      }
    }
    // PDF.js may join the name to the box label before it: "Candidate session
    // number 24EP01 Environmental systems and societies".
    const joined = at > 0 && Object.keys(subjects).find((name) =>
      /\bnumber\b|\d/i.test(lines[at - 1]) && lines[at - 1].toLowerCase().replace(/\s+([:,])/g, "$1").endsWith(" " + name));
    if (!result.syllabus.length && joined) result.syllabus = [subjects[joined]];
    // An unlisted name is one line; a markscheme cover prints it between the date
    // and the level, over two lines when long: "May 2012 / INFORMATION TECHNOLOGY
    // IN A / GLOBAL SOCIETY / Standard Level" (ITGS to 2014).
    const dated = lines.findLastIndex((line, index) => index < at && /^(?:May|November) 20\d{2}$/i.test(line));
    const name = dated >= 0 && at - dated === 3 ? lines.slice(dated + 1, at).join(" ") : lines[at - 1];
    if (!result.syllabus.length && subjectName(name)) {
      result.syllabus = [subjectCode(name)];
      result.subject_name = printedName(name);
    }
    const paper = lines[at + 1]?.replace(/ TZ\d$/, "").match(/^Paper\s*(\d[AB]?)(?:\s*[–-]\s*(.+))?$/i);
    // Music sets one written paper, unnumbered, and a booklet of its scores; their
    // reference numbers them 1: "N19/6/MUSIC/BP1/ENG/TZ0/XX/SC".
    const unnumbered = lines[at + 1]?.match(/^(?:Listening paper|(Scores? booklet))(?: \d+ pages\b.*)?$/i);
    if (unnumbered) {
      result.paper = component(level, "1");
      if (unnumbered[1]) result.booklet = "score booklet";
    }
    if (paper) {
      result.paper = component(level, paper[1].toUpperCase());
      result.booklet = bookletName(paper[2]);
      result.booklet_lines = result.booklet && result.booklet + " " + (lines[at + 2] ?? "").toLowerCase();
    }
  }
  // French B M25: "Marking notes Zone 1".
  const markscheme = lines.some((line) => /^(?:Mark ?scheme|Marking notes(?: Zone \d)?)$/i.test(line) || translated?.markscheme?.test(line)) || referenceIn(flat)?.[9] === "M";
  // Language B and ab initio "Paper 2 – Reading comprehension" prints the same
  // heading on both booklets; the instructions name them: "Question and answer
  // booklet – Instructions to candidates" or "Text booklet – …" (English B M25).
  const instructions = lines.map((line) => /^(Question and answer|Text) booklet – Instructions to candidates$/i.exec(line)?.[1].toLowerCase()).find(Boolean);
  const booklet = translated ? translated.booklet : result.booklet;
  // "Paper 3 – case study: the road to driverless cars" (ITGS, Computer science).
  const studied = translated?.material ?? /^(?:(case study)|pre-released statement) ?: (\S.*)$/i;
  const study = studied.exec(result.booklet ?? "");
  if (study) {
    result.material = study[1] ? "case_study" : "pre_released_statement";
    result.title = study[2];
    delete result.booklet;
  }
  result.type = markscheme
    ? "ms"
    : study ? "pm"
    : (booklet && /resources? booklet|text booklet|^(?:source|score) booklet$|^(?:article|artículo)$/.test(booklet)) || instructions === "text" ||
        lines.some((line) => /^(?:article|artículo|resource booklet|livret de (?:ressources|documentation)|cuadernillo de consulta)$/i.test(line)) // ITGS P2's article: "Paper 2 – article" since 2018.
      ? "resource"
      : result.paper && (!booklet || booklet === "listening comprehension" || instructions === "question and answer" ||
          // History P3 regions: "Paper 3 – history of Europe"; Literature and performance names both its papers.
          /^(?:aspects of the )?history of |^(?:poetry|poesía|prose and performance|prosa y representación teatral)$/.test(booklet) ||
          optionOf(result.syllabus[0], result.paper, null, result.booklet_lines ?? ""))
        ? "qp"
        : null;
  // PDF.js splits digit groups by kerning ("8 May 20 24", "2 2 24 – 6201");
  // dates and document numbers are read with those pieces rejoined.
  const digits = flat.replace(/(\d) (?=\d)/g, "$1");
  const date = digits.match(
    /\b(?:\d{1,2} )?(April|May|October|November)(?: ?\/ ?| )(20\d{2})\b/i,
  ) ?? digits.match(/\b(April|May|October|November)(?: ?\/ ?[^\/\d]+?)+ ?\/? ?(20\d{2})\b/i);
  if (date) {
    result.session = months[date[1].toLowerCase()];
    result.year = date[2].slice(-2);
  }
  // Case studies and pre-released statements: the subject, then "Case study: The
  // perfect chatbot" or "Pre-released statement: Myt PLC (Myt)", "For use in May
  // and November 2025", and the papers served: "required for higher level paper
  // 1 and standard level paper 1" (Business management M25). Source material only.
  const material = lines.findIndex((line) => /^(?:Case study|Pre-released statement) ?: \S/i.test(line));
  if (at < 0 && material > 0) {
    const [which, title] = lines[material].split(/ ?: (.*)/);
    result.type = "pm";
    result.material = /^case study$/i.test(which) ? "case_study" : "pre_released_statement";
    result.title = title;
    const name = lines[material - 1].toLowerCase().replace(/\s+([:,])/g, "$1");
    const known = knownSubject(name);
    if (known) {
      result.syllabus = [known.code];
      if (known.name) result.subject_name = known.name;
    } else if (subjectName(lines[material - 1])) {
      result.syllabus = [subjectCode(lines[material - 1])];
      result.subject_name = printedName(lines[material - 1]);
    }
    const served = [...(flat.match(/\brequired for (.+?)(?:\.|$)/i)?.[1] ?? "")
      .matchAll(/\b(higher|standard) level paper (\d[AB]?)\b/gi)];
    const papers = new Set(served.map((m) => m[2].toUpperCase()));
    const both = new Set(served.map((m) => m[1].toLowerCase())).size === 2;
    if (papers.size === 1)
      result.paper = component(both ? "B" : levels[served[0][1].toLowerCase() + " level"], [...papers][0]);
    const use = digits.match(/\bFor use in ((?:May|November)(?: and (?:May|November))?) (20\d{2})\b/);
    if (use) {
      result.sessions = use[1].split(" and ").map((month) => months[month.toLowerCase()]);
      result.session = result.sessions[0];
      result.year = use[2].slice(-2);
    }
  }
  // A list's bullets may fall inside its sentence: "niveau • supérieur épreuve 1".
  if (at < 0) parseTranslatedMaterial(lines, digits.replace(/ y?•(?= )/g, ""), result);
  // "For use in May and November 2019", under a level and paper line.
  const forUse = study && (translated?.use ?? /\bFor use in ((?:May|November)(?: and (?:May|November))?) (20\d{2})\b/i).exec(digits);
  if (forUse) setSessions(result, forUse, translated?.months ?? months);
  // "15. Mai 2025", "12 mai 2025", "12 de mayo de 2025", "Mayo de 2025".
  const translatedDate = translated && !date && !forUse &&
    digits.match(new RegExp("\\b(" + Object.keys(translated.months).join("|") + ")(?: de)? (20\\d{2})\\b", "i"));
  if (translatedDate) {
    result.session = translated.months[translatedDate[1].toLowerCase()];
    result.year = translatedDate[2].slice(-2);
  }
  // Markschemes to May 2023: M21/4/PHYSI/HPM/ENG/TZ1/XX/M.
  // One case study serves both sessions: "M&N10/3/BUSMT/BP1/ENG/TZ0/XX/CS".
  const reference = referenceIn(flat);
  if (reference) {
    result.reference = reference[0];
    result.reference_claims = {
      session: reference.input[reference.index - 1] === "&" ? null : reference[1] === "M" ? "may" : "nov",
      year: reference[2],
      syllabus: [reference[3]],
      paper: component(reference[4], !reference[5] ? "2" : reference[5] === "M" ? "1" : reference[5]),
      language: reference[6],
      // What the reference says the document is; a question paper's ends after
      // the option, or in Q where a text booklet goes with it.
      document: reference[9] ?? null,
    };
    if (reference.input[reference.index - 1] === "&") result.reference_claims.sessions = ["may", "nov"];
    result.timezone = zone(reference[7]);
    // "MA" on a "Chinese B (Mandarin)" cover repeats the variety of its name.
    const variety = / \((\p{L}{2})\p{L}*\)$/u.exec(result.subject_name ?? "")?.[1].toUpperCase();
    if (reference[8] !== "XX" && reference[8] !== variety) result.option = reference[8];
    // A Mathematics P3 markscheme prints its option where others print the
    // subject: "May 2017 / Calculus / Higher level / Paper 3", to 2014 below
    // "MATHEMATICS".
    if (result.type === "ms" && reference[3] === "MATHL" && result.paper === "HP3" && result.syllabus.length) {
      const name = result.subject_name ?? "";
      if (optionOf("MATHEMATICS", "HP3", null, name)) {
        result.syllabus = ["MATHEMATICS"];
        result.subject_name = "Mathematics";
        result.booklet = name.toLowerCase().replace(/^mathematics /, "");
        result.booklet_lines = result.booklet;
      }
    }
  }
  const named = optionOf(result.syllabus[0], result.paper, result.year, result.booklet_lines ?? "");
  delete result.booklet_lines;
  if (["qp", "ms"].includes(result.type)) {
    const option = result.option ?? named;
    if (option && paperOptions[result.syllabus[0] + " " + result.paper]) result.variant_option = option;
    if (named && option !== named) result.option_disagrees = true;
  }
  // Later markschemes and all question papers: 2225 – 6720, markscheme 2225 – 6720M
  // (PDF.js may read "2225 – 65 07 M").
  const number = digits.match(new RegExp("\\b([28]\\d(\\d{2}))" + numberDash + "(\\d{4})(?: ?(M))?\\b"));
  if (number) {
    number[4] ??= "";
    result.document_number = number[1] + " – " + number[3] + number[4];
    result.number_claims = {
      session: number[1][0] === "2" ? "may" : "nov",
      year: number[2],
      markscheme: number[4] === "M",
    };
  }
  return result;
}

// What a cover's heading leaves unread, its printed reference says: Music's score
// booklets put the date between level and booklet, a case study may not name
// its paper, and a booklet may have lost its cover. The filename must name the
// same subject, paper, language and kind of document.
const referenceTypes = { M: "ms", Q: "qp", T: "resource", SC: "resource", RE: "resource", CS: "pm" };
function completeFromReference(printed, claims) {
  const own = printed.reference_claims, code = claims?.syllabus[0] ?? (claims?.subject_name && subjectCode(claims.subject_name));
  if (!own || !code || (printed.syllabus.length && printed.syllabus[0] !== code)) return;
  const type = own.document ? referenceTypes[own.document] : "qp";
  const codes = referenceCodes[code] ? Object.values(referenceCodes[code]) : [code];
  const language = own.language === "ENG" ? null : Object.keys(translations).find((each) => translations[each].reference === own.language);
  if (!codes.includes(own.syllabus[0]) || claims.paper?.slice(1) !== own.paper?.slice(1) || type !== claims.type ||
    (translations[language]?.file ?? "English") !== claims.language || (own.language !== "ENG" && !language)) return;
  const missing = ["syllabus", "session", "year", "type", "paper"].filter((field) => !printed[field]?.length);
  // A question paper prints its date; "Practice examination 2022" is no session's.
  if (!missing.length || (type === "qp" && missing.includes("session"))) return;
  const values = { ...own, syllabus: [code], type, session: own.session ?? own.sessions?.[0] };
  for (const field of missing) printed[field] = values[field];
  if (missing.includes("syllabus")) printed.subject_name ??= claims.subject_name;
  if (missing.includes("session") && own.sessions) printed.sessions = own.sessions;
  if (language) printed.language ??= language;
  if (own.document === "SC") printed.booklet = "score booklet";
  if (type === "pm") printed.material ??= "case_study";
  printed.reference_evidence = missing;
}

export function identifyIbDocument(filename, text) {
  const printed = parseIbCover(text),
    claims = parseIbFileName(filename),
    flaw = correctFlaw(printed, text),
    // The cover overrules the filename (identification.js).
    issues = [], overruled = [];
  completeFromReference(printed, claims);
  for (const field of ["syllabus", "session", "year", "type", "paper"]) {
    if (!printed[field] || (Array.isArray(printed[field]) && !printed[field].length))
      issues.push("Missing printed " + field + ".");
  }
  if (!printed.syllabus.length && readLevel(text))
    issues.push("IB subject not in the supported scope yet.");
  // A language subject's reference names it by group and language, then repeats
  // the language: "M13/1/AXEST/HP1/EST/TZ0/XX" (Estonian A: literature), "N13/2/
  // ABFRE/HP1/FRE/TZ0/XX" (French B). That code is not the name code the subject
  // gets here, and the language is the subject's own, as its printed name begins.
  // Some go by two codes: "ABJAP/SP2/JPN", "ABMAN/SP1/MND", "ABMAL/SP1/MAY",
  // A1, A2 and later "A: literature" (AX) and "A: language and literature" (AY)
  // papers have the language's library code there ("A1CRO/HP1/SCR",
  // "A2PIL/HP1/TGL", "AXSLN/SP1/SLV", "AYMGR/SP1/GRE"), so the group and the filename's subject,
  // which must be the printed one, tell that the reference is the subject's own.
  // A language alone is no subject: a name run together, "English / Anglais /
  // InglésB", or one printed without its course, "RUSSIAN – HIGHER LEVEL" above
  // "RUSSE A1". The group of its own reference names the course:
  // "N20/2/ABENG/SP1/ENG" is B, "M11/1/A1RUS/HP1/RUS" is A1.
  const course = { AB: "B", A1: "A1", A2: "A2" }[printed.reference_claims?.syllabus[0].slice(0, 2)];
  if (course && /^\p{L}+$/u.test(printed.subject_name ?? "")) {
    printed.subject_name = printedName(printed.subject_name) + " " + course;
    printed.syllabus = [subjectCode(printed.subject_name)];
  }
  const languageCode = (code) => ({ JPN: "JAP", MND: "MAN", MAY: "MAL", KIS: "SWA" })[code] ?? code;
  const former = / [aA]([12])$/.exec(printed.subject_name ?? "")?.[1];
  const group = former ?? { literature: "X", "language and literature": "Y" }[/ A: (.+)$/i.exec(printed.subject_name ?? "")?.[1].toLowerCase()];
  const own = printed.reference_claims;
  const byCode = Boolean(!former && own && printed.subject_name && languageCode(own.syllabus[0].slice(2)) === languageCode(own.language) &&
    languageCode(printed.subject_name.slice(0, 3).toUpperCase()) === languageCode(own.language));
  // Punjabi's font stores Latin letters for its own ("natk"): its later papers
  // stay refused until those are read, or they would be saved as wrong words.
  const ownLanguage = byCode || Boolean(own && group && (former || own.language !== "PAN") && own.syllabus[0].startsWith("A" + group) &&
    claims?.subject_name && subjectCode(claims.subject_name) === printed.syllabus[0]);
  for (const [source, values] of [
    ["reference", printed.reference_claims],
    ["document number", printed.number_claims],
  ]) {
    for (const field of ["session", "year", "syllabus", "paper"]) {
      if (ownLanguage && source === "reference" && field === "syllabus") continue;
      // A case study serves both levels; its reference may name one (N14).
      if (printed.type === "pm" && field === "paper") continue;
      const value = field === "syllabus" ? printed.syllabus.map((code) => referenceCodes[code] ? referenceCodes[code][printed.paper?.[0]] ?? null : code) : printed[field];
      if (values?.[field] && value?.length &&
          JSON.stringify(values[field]) !== JSON.stringify(value))
        // A heading that the filename repeats in full outweighs a slip in the
        // reference ("PHISI"); neither names the session, which stays open.
        (["syllabus", "paper"].includes(field) && source === "reference" && claims?.paper === printed.paper && claims.type === printed.type &&
          printed.syllabus.length && (claims.syllabus[0] ?? subjectCode(claims.subject_name)) === printed.syllabus[0] && !/^A[A-Z\d]PAN|^A.PUN/.test(own.syllabus[0]) ? overruled : issues).push("Printed " + source + " " + field + " disagrees with the cover.");
    }
  }
  // Only the M is a claim: some markschemes print the number without it.
  if (printed.number_claims?.markscheme && printed.type !== "ms")
    issues.push("Printed document number disagrees with the document type.");
  if (printed.reference_claims && !ownLanguage && printed.reference_claims.language !== (translations[printed.language]?.reference ?? "ENG") &&
      // Spanish markschemes printed from the English file keep its ENG.
      !(printed.type === "ms" && printed.reference_claims.language === "ENG" && printed.language && translationFiles[claims?.language] === printed.language))
    issues.push(printed.language ? "Printed reference language disagrees with the cover." : "Only English IB documents are supported yet.");
  // A cover may shorten the language, "Eng A: language and literature" (English
  // A P1 TZ2 M25 markscheme); the filename spells it out.
  const [short] = printed.subject_name?.split(" ") ?? [], [full] = claims?.subject_name.split(" ") ?? [];
  if (short && full && full.length > short.length && full.toLowerCase().startsWith(short.toLowerCase())) {
    printed.subject_name = full + printed.subject_name.slice(short.length);
    printed.syllabus = [subjectCode(printed.subject_name)];
  }
  // Booklets of one paper are told apart by their variant (paperOptions). A
  // scheme that names another option would join a paper it does not mark.
  if (printed.option && printed.type === "ms" && !printed.variant_option)
    issues.push("Papers printed by option or region (" + printed.option + ") are not told apart yet.");
  // Every Mathematics P3 and History P3 is one of several.
  if (!printed.variant_option && printed.paper === "HP3" && ["qp", "ms"].includes(printed.type) &&
      paperOptions[printed.syllabus[0] + " HP3"])
    issues.push("Missing printed option or region.");
  if (printed.option_disagrees) issues.push("Printed reference option disagrees with the cover.");
  delete printed.option_disagrees;
  // A misprinted subject of a question paper ("PORTUGESE / PORTUGAIS / PORTUGUÉS B", M13) would open a new
  // subject. A markscheme joins only a paper the library holds under that name.
  if ((former || (ownLanguage && printed.type === "ms")) && claims?.subject_name && subjectCode(claims.subject_name) !== printed.syllabus[0])
    (printed.type === "ms" ? overruled : issues).push("Filename subject disagrees with the printed cover.");
  // Question papers never print the time zone; the filename is the only claim.
  let variantEvidence = printed.timezone ? "printed" : null;
  if (claims) {
    // A language subject's own papers carry its language ("Spanish_ab_initio_…_Spanish").
    // A translation's cover is printed in the filename's language.
    const translation = translationFiles[claims.language];
    if (printed.language && printed.language !== translation)
      overruled.push("Filename language disagrees with the printed cover.");
    else if (claims.language !== "English" && !translation && !printed.subject_name?.startsWith(claims.language + " "))
      issues.push("Only English IB documents are supported yet.");
    else if (translation && !printed.language && !printed.subject_name?.startsWith(claims.language + " "))
      issues.push("Filename language disagrees with the printed cover.");
    // A 2025 Paper 1B markscheme cover prints only "Paper 1": the filename's
    // 1A or 1B is the more specific claim.
    if (printed.type === "ms" && claims.paper && printed.paper && claims.paper === printed.paper + claims.paper.slice(-1) &&
        /[AB]$/.test(claims.paper)) {
      printed.paper = claims.paper;
      printed.paper_evidence = "filename";
    }
    for (const field of ["syllabus", "type", "paper"]) {
      const value = claims[field];
      // One document for both levels, filed under each: the cover decides.
      if (field === "paper" && printed.paper?.[0] === "B" && value?.slice(1) === printed.paper.slice(1)) continue;
      if (value !== null && JSON.stringify(value) !== "[]" &&
          JSON.stringify(value) !== JSON.stringify(printed[field]))
        // A question paper's cover has no heading that says so: a name for another
        // document still counts, unless the reference, which a markscheme ends in M, says so too.
        (printed[field]?.length && !(field === "type" && printed.type === "qp" && !(own && (referenceTypes[own.document] ?? "qp") === "qp")) ? overruled : issues)
          .push("Filename " + field + " disagrees with the printed cover.");
    }
    // Filenames shorten and vary the names: AO and OC, EM and EU are one region.
    const region = (code) => ({ OC: "AO", EM: "EU" })[code] ?? code;
    if (claims.option && printed.variant_option && region(claims.option) !== region(printed.variant_option))
      overruled.push("Filename option disagrees with the printed cover.");
    // A translation printing TZ0 is one zone's paper: the French and Spanish
    // Psychology P1 SL of May 2010 print TZ0 and set the questions of the English
    // TZ2 paper (its markscheme's, not TZ1's). The filename's zone is the claim.
    // So do markschemes of two zones' papers: Spanish B, Spanish ab initio and
    // Chinese B P1 of May 2023 each answer the paper of their filename's zone.
    if (printed.reference && (printed.language || printed.type === "ms") && !printed.timezone && claims.timezone) {
      printed.timezone = claims.timezone;
      variantEvidence = "filename";
    } else if (printed.reference && claims.timezone !== printed.timezone)
      overruled.push("Filename timezone disagrees with the printed cover.");
    else if (!printed.reference && claims.timezone) {
      printed.timezone = claims.timezone;
      variantEvidence = "filename";
    }
  } else if (/_paper_/i.test(filename))
    (printed.type === "qp" ? issues : overruled).push("Unrecognised IB filename structure; review its claims.");
  if (printed.language && !claims) issues.push("A translated cover needs a filename naming its language.");
  // Reading and listening comprehension of a language are both its Paper 2. A time
  // zone, which only reading prints, tells them apart already.
  if (["qp", "ms", "resource"].includes(printed.type) && isReading(printed)) printed.variant_option = "RE";
  // The markscheme readers know English table headings and notes only: a
  // translated markscheme is kept with its paper, its answers unread (catalogue.js).
  return {
    board: "IB",
    kind: { qp: "question_paper", ms: "mark_scheme", resource: "resource", pm: "pre_release_material" }[printed.type] ?? "other",
    metadata: { ...printed, variant_evidence: variantEvidence },
    filename_metadata: claims,
    validation: { state: issues.length ? "unverified" : "verified", issues: [...new Set(issues)], ...(overruled.length ? { overruled: [...new Set(overruled)] } : {}), ...(flaw ? { flaw: flaw.why } : {}) },
    specimen: false,
  };
}

// A translation is stored beside its original: BIOLO_may25_qp_HP2_TZ2_de.pdf.
export function ibSourcePath(m, extension = ".pdf") {
  const name = [m.syllabus[0], m.session + m.year, m.type, m.paper ?? m.part, m.variant_option, m.timezone, m.language]
    .filter(Boolean)
    .join("_") + extension;
  return ["IBO", m.syllabus[0], String(2000 + Number(m.year)), name].join("/");
}
