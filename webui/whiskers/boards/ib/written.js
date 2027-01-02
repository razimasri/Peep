// IB Diploma written papers (Paper 2, Paper 3, Paper 1B of the sciences): the
// IB stages of the ib/written extractor, registered as the ib_written_layout
// component in versions.js. The kernel calls these hooks before the shared
// written layout, which then reads parts, marks, sections and answer space as
// for Cambridge. Evidence: benchmark/ib-development.md.
import { readingText } from "../../cover-text.js";

// Question numbers ("1.") stand on the text block's left edge, 42.5 pt from the
// page edge, where Cambridge prints them at 49.6 pt.
export const textEdge = 42.5;
// Part labels: "(a)" at 70.9 pt and "(i)" at 99.2 pt, which measured from the
// Cambridge edge (+7.1 pt) is 106.3 pt; the shared layout's limit is 105 pt.
export const partMargin = 112;
const partEdge = 70.9;
// Marks "[4]" are right-aligned on the text block's right edge, 552.8 pt; a
// bracketed number ending short of it is figure text, such as array indices
// "[23] [24]" (Computer science P1 HL M25).
export const markEdge = 550;
// "(a) and (b)." opening a line continues a sentence (Computer science P1 SL
// M21 13(d)); it does not return to part (a).
export const joinedReferences = true;
// Papers to 2015 label questions by their section or option: "A1." under
// "SECTION A" (Physics P2), "D1." under "Option D — Evolution" (Paper 3).
export const letteredQuestions = true;
// Pages of text before the first question are the sources it asks about.
export const sourceText = true;
// Some papers centre the A4 text block on a larger page (Mathematics AA SL P2
// N21: 637 pt wide, numbers at 63.5 pt); its edges move by half the difference.
export const pageShift = (width) => Math.max(0, (width - 595.3) / 2);

// Page 1 is the IB licence page and page 2 the cover; neither holds questions.
export function frontPage(lines) {
  return Object.values(lines).some((line) =>
    // The licence page of 2019 and 2020 names no copyright holder.
    /^(?:Candidate session number$|© International Baccalaureate Organization \d{4}$|No part of this product may be reproduced in any form )/.test(line.text.trim()) &&
    line.bbox[1] < 200);
}

// A booklet set in two scripts repeats the paper after a title page per
// script: "Simplified version", then "Traditional version" (Chinese B P2 M25), to
// 2020 after the subject: "Chinese A: language and literature – Simplified version";
// "CHINESE A1 – TRADITIONAL VERSION" (Chinese A1 and A2 to 2012).
export function versionPage(lines) {
  return Object.values(lines).some((line) => /^(?:[^–]{4,60} – )?(?:Simplified|Traditional) version$/.test(line.text.trim()) ||
    /^Chinese A[12] [–-] (?:Simplified|Traditional) version$/i.test(line.text.trim()));
}

// Language A1 and A2 (examined to 2012). Paper 1 sets two texts to comment on
// (A1) or two sections of two texts to compare (A2); Paper 2 sets essay
// questions by genre. The writing each language is printed in: a paper whose
// letters read otherwise is set in a font that maps its glyphs to Latin
// letters (Hindi "kivata maoM p`yau@t"), or drawn as images. Others are Latin.
const scripts = Object.fromEntries(Object.entries({
  Cyrillic: "belarusian bulgarian macedonian mongolian russian serbian tajik ukrainian",
  Greek: "modern greek", Hebrew: "hebrew", Armenian: "armenian", Georgian: "georgian",
  Arabic: "arabic,kurdish,pashto,persian,urdu", Han: "chinese", Hangul: "korean", Thaana: "dhivehi",
  Devanagari: "hindi marathi nepali", Bengali: "bengali", Gurmukhi: "punjabi", Oriya: "oriya", Tamil: "tamil",
  Telugu: "telugu", Kannada: "kannada", Malayalam: "malayalam", Sinhala: "sinhalese", Thai: "thai", Lao: "lao",
  Tibetan: "dzongkha tibetan", Myanmar: "burmese", Khmer: "khmer", Ethiopic: "amharic tigrinya",
}).flatMap(([script, names]) => (script === "Greek" ? [names] : names.split(/[ ,]/)).map((name) => [name, script])));
// Scripts whose text was compared with the page and reads right (Arabic script:
// Arabic, Kurdish and Pashto; Persian and Urdu A1 papers are images). Marathi and Thai
// lose or repeat signs; the others have no paper with readable text yet.
const checkedScripts = new Set(["Latin", "Cyrillic", "Greek", "Hebrew", "Han", "Hangul", "Tibetan", "Arabic"]);
// What the stages below need to know of an A1 or A2 paper; null for any other.
export function languagePaper({ subject_name: name, paper } = {}) {
  const [, language, group] = /^(.+) (A[12])$/i.exec(name ?? "") ?? [];
  if (!language) return null;
  const script = scripts[language.toLowerCase()] ?? "Latin";
  const letters = language.toLowerCase() === "japanese" ? "[\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}ー々]" : "\\p{Script=" + script + "}";
  return { checked: checkedScripts.has(script), commentary: /P1$/.test(paper ?? ""), compares: group.toUpperCase() === "A2" && /P1$/.test(paper ?? ""),
    letters: new RegExp(letters, "gu"), body: "", lines: 0, upright: 0 };
}
// Language A Literature Paper 2 to 2020 sets its questions by genre as A1 Paper 2
// does (genreHeading). Papers from 2021 are not covered.
export const genrePaper = ({ subject_name: name, paper, edition } = {}) =>
  / A: literature$/i.test(name ?? "") && /P2$/.test(paper ?? "") && edition?.[1] <= 2020;
// Language A Literature, or Language and literature, in a script written from right
// to left; null for any other paper. Its question numbers stand at the right edge
// (rightNumber); printed collects them, for rightToLeftFault.
export function rightToLeftPaper({ subject_name: name, paper } = {}) {
  const [, language] = /^(.+) A: (?:language and )?literature$/i.exec(name ?? "") ?? [];
  return language && /P[12]$/.test(paper ?? "") && ["Arabic", "Hebrew", "Thaana"].includes(scripts[language.toLowerCase()])
    ? { essays: /P2$/.test(paper), printed: new Set() } : null;
}
// A Paper 2 whose numbers were not all read would hold several questions in one.
// Every Paper 2 sets four questions or more.
export function rightToLeftFault({ essays, printed }, parts) {
  const read = new Set(parts.filter((part) => !part.path).map((part) => Number(part.question)));
  return essays && read.size && (read.size < 4 || [...printed].some((number) => !read.has(number)))
    ? "The paper's questions were not all found (" + read.size + " read)." : null;
}
// Papers of the subjects examined to 2021 and of History and Business and
// management to 2017 set every question number bold on the text edge. Those
// printed are kept and compared with the questions read (numberFault). A source
// of History P1 may hold a numbered list there ("1. notes that contributions
// …", Arab–Israeli conflict M13), in the text's own face: only bold opens one.
const earlierSubjects = new Set(["MATHEMATICS", "MATHEMATICALSTUDIES", "FURTHERMATHEMATICS", "HISTI",
  "INFORMATIONTECHNOLOGYINAGLOBALSOCIETY", "LITERATUREANDPERFORMANCE"]);
export const numberedPaper = ({ subject, paper, edition } = {}) =>
  earlierSubjects.has(subject) || (["HISTX", "BUSMT"].includes(subject) && edition?.[1] <= 2017)
    ? { boldOnly: /^HIST/.test(subject) && /P1$/.test(paper ?? ""), once: /^MATHEMATICAL|MATHEMATICS$/.test(subject), printed: [], divisions: [] } : null;
// Why such a paper must not be saved as read, or null.
export function numberFault({ printed, divisions, once }, parts, maxima) {
  // "Part A [Maximum mark: 8]" of one task takes its printed mark.
  const divided = parts.filter((part) => /^part-[a-z]$/.test(part.path));
  if (divided.length !== divisions.length) return "A question is printed in parts (Part A, Part B) that were not all told apart.";
  divided.forEach((part, index) => {
    if (!parts.some((other) => other.question === part.question && other.path.startsWith(part.path) && other.marks != null)) part.marks = divisions[index].marks;
  });
  const read = new Set(parts.filter((part) => !part.path).map((part) => String(part.question)));
  // History route 1 P1 to May 2011 numbers Section B from 1 again.
  if (["1", "2"].every((number) => printed.filter((item) => item === number).length > 1))
    return "Each section of this paper numbers its questions from 1, which is not supported yet.";
  if (printed.some((number) => !read.has(number))) return "The paper's questions were not all found (" + read.size + " read).";
  // Mathematical studies P1 TZ2 M12 in Spanish numbers two questions 12.
  const repeated = once && printed.find((number, index) => printed.indexOf(number) !== index);
  if (repeated) return "Question number " + repeated + " is printed twice.";
  for (const [question, total] of maxima) {
    const marks = parts.filter((part) => String(part.question) === question && part.marks != null).map((part) => part.marks);
    if (marks.length && marks.reduce((sum, mark) => sum + mark, 0) !== total) return "The marks read in question " + question + " do not add up to its printed total (" + total + ").";
  }
  return null;
}
// Its text after the cover, for languageFault.
export function readLanguageText(paper, lines) {
  if (Object.values(lines).some((line) => /^Blank page$/i.test(clean(line.text)))) return;
  for (const line of Object.values(lines)) {
    // Furigana and the like (under 7 pt) are not the body's text.
    if (line.bbox[1] < 60 || line.bbox[1] >= 780 || !line.text.trim() || line.spans.every((span) => span.size < 7) || furniture.test(clean(line.text))) continue;
    paper.body += line.text + "\n";
    paper.lines++;
    if (Math.abs(line.direction?.[1] ?? 0) > 0.5) paper.upright++;
  }
}
// A bold heading may be drawn a second time as outlines over its own text
// (Chinese and Japanese papers): those paths are the text, not a figure.
export function tracedText(path, lines) {
  const box = path.bbox;
  return Boolean(box) && box[3] - box[1] > 2 && Object.values(lines).some((line) => line.text.trim() && line.bbox[3] - line.bbox[1] < 32 &&
    box[0] >= line.bbox[0] - 2 && box[2] <= line.bbox[2] + 2 && box[1] >= line.bbox[1] - 2 && box[3] <= line.bbox[3] + 2);
}
const easternDigits = "٠١٢٣٤٥٦٧٨٩";
// Why an A1 or A2 paper must not be saved as read, or null.
export function languageFault(paper, parts) {
  const count = (text, pattern) => text.match(pattern)?.length ?? 0;
  // An archive copy with a passage taken out: "Content removed for copyright reasons."
  if (/^\s*(?:Content removed for copyright reasons|El contenido se ha eliminado por cuestiones de derecho)/im.test(paper.body))
    return "The archive copy withholds a passage for copyright reasons.";
  const own = count(paper.body, paper.letters), all = count(paper.body, /\p{L}/gu);
  if (own < 100 && all < 100) return "The question text is printed as images; the file holds no text to read.";
  if (own < 0.9 * all) return "The question text is set in a font without a usable character map; its letters read wrongly.";
  if (count(paper.body, /\ufffd/g) > 0.005 * all) return "Some characters of the question text have no character map.";
  if (!paper.checked) return "Text in this language's script is not read reliably yet.";
  if (paper.upright > 0.1 * paper.lines) return "The passages are set vertically, which is not supported yet.";
  const roots = parts.filter((part) => !part.path);
  const text = (root) => parts.filter((part) => part.question === root.question).flatMap((part) => Object.values(part.pages).flat().map((block) => block.text ?? "")).join("\n");
  if (roots.length && (paper.commentary ? roots.length !== 2 : roots.length < 5))
    return "The paper's questions were not all found (" + roots.length + " read).";
  if (roots.some((root) => count(text(root), paper.letters) < (paper.commentary ? 60 : 12))) return "A question of the paper has no readable text.";
  // Text lost between the page and the questions (a passage around ruled tables,
  // Chinese A2 P1 SL M11). What stands above the first question is not theirs.
  const opening = paper.body.search(paper.compares ? /^.{0,10}(?:[AΑ]|甲[组部])\s*$/mu : /^\.?(?:1|١|一)(?:[.、]|\s*$)/mu);
  const printed = count(paper.body.slice(Math.max(0, opening)), /\p{L}/gu);
  const kept = roots.reduce((total, root) => total + count(text(root), /\p{L}/gu), 0);
  if (roots.length && opening >= 0 && kept < 0.95 * printed) return "Part of the paper's text was not placed in its questions.";
  // A number that opened nothing: "10. …" or "10" alone after question 9.
  const eastern = [...String(roots.length + 1)].map((digit) => easternDigits[digit]).join("");
  const next = new RegExp("^(?:" + (roots.length + 1) + "|" + eastern + ")(?:\\.\\s|\\.?$)", "m");
  if (roots.length && !paper.commentary && next.test(text(roots.at(-1)))) return "The paper's questions were not all found (" + roots.length + " read).";
  return null;
}

// Continuation notes and page furniture inside the text block. Mathematics
// heads each question with its total, "[Maximum mark: 6]", which its parts'
// marks already give. Translated papers (M25) print them in German, French or
// Spanish: "[Maximale Punktzahl: 5]", "(Suite de la question 3)", "Véase al dorso".
// French sets a no-break space before the colon: "[Note maximale : 5]".
const maximumMark = "(?:Maximum mark|Total mark|Maximale Punktzahl|Note maximale|Puntuación máxima)\\s?:";
// Option papers (sciences P3) head and foot each page with the option's own
// notes: "(Option A continues on the following page)", "(Option A, question 4
// continued)", "End of Option A", and their translations.
const optionNote = "\\((?:Option [A-Z](?:, question \\d+)? continue[sd]\\b[^()]*|L['’]option [A-Z] continue\\b[^()]*|Suite de l['’]option [A-Z]|Option [A-Z], suite de la question \\d+|" +
  "La opción [A-Z] continúa\\b[^()]*|Opción [A-Z]: continuación|Continuación: opción [A-Z], pregunta \\d+|" +
  "Fortsetzung (?:von )?Wahlpflichtbereich [A-Z]\\b[^()]*|Wahlpflichtbereich [A-Z], Fortsetzung Frage \\d+)\\)$|" +
  "(?:End of|Fin de l['’]|Fin de la|Ende von)\\s?(?:Option|opción|Wahlpflichtbereich) [A-Z]$|";
const totalMark = new RegExp("^\\[" + maximumMark + "\\s+(\\d+)\\]$", "i");
const furniture = new RegExp("^(?:\\[" + maximumMark + "\\s+\\d+\\]$|" + optionNote +
  "\\((?:Question [A-K]?\\d+(?:, part \\d)? continued|Fortsetzung Frage \\d+|Suite de la question [A-K]?\\d+(?:, partie \\d)?|Pregunta [A-K]?\\d+(?:, parte \\d)?: continuación)\\)$|" +
  "\\((?:This question continues on (?:the following page|page \\d+)|Auf die vorliegende Frage wird auf (?:der nächsten Seite|Seite \\d+) weiter eingegangen|" +
  "Suite de la question à la page (?:suivante|\\d+)|Esta pregunta continúa en la página (?:siguiente|\\d+))\\)$|" +
  "(?:Turn over|Bitte umblättern|Tournez la page|Véase al dorso)$|Turn over \\/ Tournez la page \\/ Véase al dorso$|Notes\\/Notas:?$|" +
  "(?:All other texts, graphics and illustrations|Alle anderen Texte, Grafiken und Illustrationen|Tous les autres textes, graphiques et illustrations\\s:|Los demás textos, gráficos e ilustraciones:) ©|" +
  "Please do not write on this page\\.?$|(?:Do not write solutions on this page|Schreiben Sie keine Lösungen auf diese Seite|N’écrivez pas vos solutions sur cette page|No escriba soluciones en esta página)\\.?$|" +
  "Answers must be written within the answer boxes provided\\.?$|Answers written on this page will not be marked\\.?$)", "i");
// A page left blank: "Please do not write on this page." and its translations.
const blankPage = /^(?:Please do not write on this page|Bitte schreiben Sie nicht auf dieser Seite|Veuillez ne pas écrire sur cette page|No escriba en esta página)\.?$/i;
// A centred section heading in German or Spanish ("Teil A", "Sección A") reads
// as the English heading; French prints "Section A".
// Papers to 2015 print it in capitals or small capitals: "SECCIÓN A", "Sección a".
const translatedSection = /^(?:Teil|Sección) ([A-Z])$/i;
// A question number printed with its full stop: "1.".
const number = /^([1-9]\d?)\.$/;
// Dotted answer lines whose glyphs carry no Unicode mapping read as "�…",
// possibly with the unit printed after them: "�…�µm" (Biology P1B TZ1 SL M25
// 2(a)), or after a part label or a prompt: "(a)  �…" (Mandarin ab initio
// listening M25 6), "Justification :  �…" (French B P2).
const unmappedLeader = /^(\([a-z]\)\s*|[^\ufffd]{1,24}?\s*:\s*)?(?:\ufffd\s*){5,}([^\ufffd\[]{0,12})$/;

// Some lines open with a control character (a backspace before leaders).
const clean = (text) => text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "").trim();
// Stray control characters at a line's edges ("\u0007Use the chain rule",
// "(i)\u0003", ".\b") and inside part labels ("(\u0007a)", Sports science
// 2021). The shared layout drops a short line with one as unreadable, which
// loses part labels, so they are removed from the line and its spans; any
// other line with control characters inside keeps them.
const controls = /[\x00-\x08\x0b\x0c\x0e-\x1f]/g;
const edgeControls = /^[\x00-\x08\x0b\x0c\x0e-\x1f]+|[\x00-\x08\x0b\x0c\x0e-\x1f]+$/g;
const inner = /[\x00-\x08\x0b\x0c\x0e-\x1f]/;
const labelOnly = /^(?:\((?:[a-z]|[ivx]{2,4})\)|[1-9]\d?\.)$/;
// Parts (f) and (j) are set with a hair or thin space, "(f\u200a)", "(\u2009j)"
// (Physics P2 M10–M14), which the shared layout does not read as a label: their
// text and marks went to the part before.
const spacedLabel = /^(\s*\()(?:[\u2009\u200a]+([a-z]|[ivx]{2,4})[\u2009\u200a]*|([a-z]|[ivx]{2,4})[\u2009\u200a]+)\)/;
function trimControls(line) {
  if (spacedLabel.test(line.text)) {
    const close = (value) => typeof value === "string" ? value.replace(spacedLabel, "$1$2$3)") : value;
    const at = line.spans.findIndex((span) => span.text.trim());
    line = { ...line, text: close(line.text), spans: line.spans.map((span, index) =>
      index === at ? { ...span, text: close(span.text), decoded_text: close(span.decoded_text) } : span) };
  }
  const all = labelOnly.test(line.text.trim().replace(controls, ""));
  const pattern = all ? controls : edgeControls;
  const text = line.text.trim().replace(pattern, "");
  if (text === line.text.trim() || inner.test(text)) return line;
  const strip = (value) => typeof value === "string" ? value.replace(pattern, "") : value;
  return { ...line, text, spans: line.spans.map((span) => ({ ...span, text: strip(span.text), decoded_text: strip(span.decoded_text) })) };
}

// Each question's printed total: "[Maximum mark: 5]" on the row of its number
// "1.". A question without parts has no other mark (mostly Mathematics).
export function questionMaximum(lines, shift = 0) {
  const all = Object.values(lines);
  return all.flatMap((line) => {
    const total = totalMark.exec(clean(line.text));
    const label = total && all.find((other) => Math.abs(other.bbox[0] - textEdge - shift) < 4 &&
      Math.abs(other.bbox[1] - line.bbox[1]) < 4 && number.test(clean(other.text)));
    return label ? [[clean(label.text).match(number)[1], Number(total[1])]] : [];
  });
}

// Essay papers print one mark for every question instead of a mark per part:
// "Each question is worth [15 marks]." on the cover (History P2 M25), or "Each
// question in this section is worth [25 marks]." under a section heading
// (Philosophy P1 M25, wrapped over two lines), or "Each question is allocated
// [1 mark] unless otherwise stated." (Language B listening M25), or "Each task
// is worth [15 marks]." (Spanish ab initio P1 M25). Returns [{ y, marks }].
// Translations (M25): "Chaque question vaut [15 points]", "Chaque question est
// notée sur [20 points]", "Cada pregunta vale [15 puntos]", "… para cada pregunta
// de esta sección es de [15 puntos]", "Für jede Frage sind [15 Punkte] möglich".
const translatedStatement = new RegExp("\\b(?:Chaque\\s+question\\s+(?:vaut|est\\s+notée\\s+sur)|Chacune\\s+des\\s+questions\\s+de\\s+cette\\s+section\\s+est\\s+notée\\s+sur)\\s+\\[(\\d+)\\s*points?\\]|" +
  "\\b(?:Cada\\s+(?:pregunta|texto)\\s+vale|para\\s+cada\\s+pregunta\\s+de\\s+esta\\s+sección\\s+es\\s+de)\\s+\\[(\\d+)\\s*puntos?\\]|\\bFür\\s+jede\\s+Frage\\s+sind\\s+\\[(\\d+)\\s*Punkte\\]", "i");
// A cover instruction without its bullet: M15 covers set a symbol-font bullet
// (U+F09F) and a tab before the text, "\uf09f\tThe maximum mark for …".
const instruction = (text) => clean(text).replace(/^[\p{Co}•▪]\s*/u, "");
// The paper's maximum, "The maximum mark for this examination paper is [30
// marks]." and its translations: [line, match] or undefined.
function paperMaximum(all) {
  return all.map((line) => [line, /^The\s+maximum\s+mark\s+for\s+this\s+examination\s+paper\s+is\s+\[(\d+)\s*marks?\]/i.exec(instruction(line.text)) ??
    translatedMaximum.exec(instruction(line.text))])
    .find(([, match]) => match);
}
const translatedMaximum = /^(?:Die\s+Höchstpunktzahl\s+für\s+diese\s+Prüfungsklausur|Die\s+maximal\s+erreichbare\s+Punktzahl\s+für\s+diese\s+Klausur)\s+ist\s+\[(\d+)\s*Punkte\]|^Le\s+nombre\s+maximum\s+de\s+points\s+pour\s+cette\s+épreuve\s+d’examen\s+est(?:\s+de)?\s+\[(\d+)\s*points?\]|^La\s+puntuación\s+máxima\s+para\s+esta\s+prueba(?:\s+de\s+examen)?\s+es\s+\[(\d+)\s*puntos?\]/i;
// A paper of which the candidate answers one question; each question takes the
// paper's maximum (markStatements). "Answer one question." (English A P2),
// "Complete one task." (English B P1), "Write a guided analysis of text 1 or
// text 2." (English A SL P1); M15 Language A: "Answer one essay question
// only.", "Write a literary commentary on one passage only.", "Write an
// analysis on one text only."; Latin P1 from 2016: "Translate one text in the
// box provided.", "Traduzca un texto…"; Language A HL P1 to 2020: "Choose either question 1 or
// question 2." Only a line that opens so: "Section B: answer
// one question." (sciences) is not one.
export function offersChoice(lines) {
  return Object.values(lines).some((line) => /^(?:Choose\s+either\s+question\s+1\s+or\s+question\s+2\.|Translate\s+one\s+text\b|Traduzca\s+un\s+texto\b|Answer\s+one\s+(?:essay\s+)?question(?:\s+only)?\.|Complete\s+one\s+task\.|Write\s+a\s+guided\s+analysis\s+of\s+(?:text\s+1\s+or\s+text\s+2|one\s+of\s+the\s+following\s+texts)\.|Choose\s+either\s+Section\s+A\s+or\s+Section\s+B\.\s+Write\s+one\s+comparative\s+commentary\.|Write\s+an?\s+(?:guided\s+)?(?:literary\s+)?(?:analysis|commentary)\s+on\s+one\s+(?:passage|text)\s+only\.)/.test(instruction(line.text)) ||
    /^(?:Beantworten\s+Sie\s+eine\s+Frage|Répondez\s+à\s+une\s+question|Conteste\s+(?:a\s+)?una\s+pregunta)\./.test(instruction(line.text)));
}
export function markStatements(lines) {
  const all = Object.values(lines).sort((a, b) => a.bbox[1] - b.bbox[1] || a.bbox[0] - b.bbox[0]);
  const statements = [];
  all.forEach((line, index) => {
    const text = [all[index - 1], line].filter(Boolean).map((item) => clean(item.text)).join(" ");
    const match = /\bEach\s+(?:question|task|text)\s+(?:in\s+this\s+section\s+)?is\s+(?:worth|allocated)\s+\[(\d+)\s*marks?\]/i.exec(text) ??
      translatedStatement.exec(text);
    if (match && /\[\d+\s*(?:marks?|Punkte|points?|puntos?)\]/i.test(clean(line.text)))
      statements.push({ y: line.bbox[1], marks: Number(match.slice(1).find(Boolean)) });
  });
  // A choice of questions gives each the paper's maximum (offersChoice).
  const choice = offersChoice(all);
  const maximum = paperMaximum(all);
  const most = maximum && Number(maximum[1].slice(1).find(Boolean));
  if (choice && maximum) statements.push({ y: maximum[0].bbox[1], marks: most });
  // A paper whose cover sets every text, "Write a guided analysis of text 1." and
  // "… of text 2." (English A HL P1 M25, [40 marks]), shares the maximum
  // equally between them.
  const texts = all.filter((line) => /^Write\s+a\s+guided\s+analysis\s+of\s+text\s+\d\.$/.test(clean(line.text))).length;
  if (!choice && texts > 1 && maximum && most % texts === 0)
    statements.push({ y: maximum[0].bbox[1], marks: most / texts });
  return statements.sort((a, b) => a.y - b.y);
}

// The mark of a paper that is one task (read unnumbered): the paper's maximum
// on the cover, else the task's own, "Your response is worth [30 marks]."
// (Philosophy P3 N10, wrapped), "Su respuesta vale [30 puntos]", "Votre réponse
// sera notée sur [30 points]". Null when the page states neither.
export function taskMarks(lines) {
  const all = Object.values(lines).sort((a, b) => a.bbox[1] - b.bbox[1] || a.bbox[0] - b.bbox[0]);
  const maximum = paperMaximum(all);
  if (maximum) return Number(maximum[1].slice(1).find(Boolean));
  const text = all.map((line) => clean(line.text)).join(" ");
  const own = /\b(?:Your\s+response\s+is\s+worth|Su\s+respuesta\s+vale|Votre\s+réponse\s+(?:vaut|sera\s+notée\s+sur))\s+\[(\d+)\s*(?:marks?|puntos?|points?)\]/i.exec(text);
  return own ? Number(own[1]) : null;
}
// The cover of an older paper (M15, N10) has no licence page and prints its
// imprint at the foot; its instructions name it. A paper is read unnumbered
// only after its cover.
export const coverPage = (lines) => frontPage(lines) ||
  Object.values(lines).some((line) => /^(?:Instructions\s+to\s+candidates|Instructions\s+destinées\s+aux\s+candidats|Instrucciones\s+para\s+los\s+alumnos)$/i.test(clean(line.text)));
// A source withheld from the published paper: its questions may be missing too
// (Psychology P3 M12 prints only this under the stimulus heading), so such a
// paper is never read as one unnumbered question.
export const removedContent = (lines) =>
  Object.values(lines).some((line) => /^Content\s+removed\s+for\s+copyright\s+reasons\.?$/i.test(clean(line.text)));

// Sources print footnotes under a text, numbered by a raised figure at the
// margin: "¹ the United Nations Security Council: …" (Global politics P1 M25,
// 8 pt figure before 15 pt text). Read as "1 the …", the figure would open a
// question. Question numbers are full size and carry a full stop.
// Latin P1 (2012–2014) sets the figure on its own line, tabbed to its note
// ("1" at 42.5 pt, "Martius, a, um: …" at 56.7 pt), and from 2013 at 0.78 of
// the note's height; its baseline is raised by about half the note's size.
const superscripts = "⁰¹²³⁴⁵⁶⁷⁸⁹";
function footnoteMarker(line, lines, shift) {
  const spans = line.spans.filter((span) => clean(span.text));
  const [figure, next] = spans;
  // (A symbol font may keep a sign under a figure's code: its "−" is "3".)
  if (!figure || !/^\d{1,2}$/.test(clean(figure.text)) || !/^\d{1,2}$/.test(clean(figure.decoded_text ?? figure.text))) return null;
  const height = (span) => span.bbox[3] - span.bbox[1];
  // The note beside it: the rest of its line, or the nearest line on its row.
  const note = next ?? Object.values(lines)
    .filter((other) => other !== line && clean(other.text) && other.bbox[0] > figure.bbox[0] && other.bbox[0] < figure.bbox[2] + 20 &&
      Math.min(other.bbox[3], figure.bbox[3]) - Math.max(other.bbox[1], figure.bbox[1]) > height(figure) / 2)
    .sort((a, b) => a.bbox[0] - b.bbox[0])[0]?.spans.find((span) => clean(span.text));
  if (!note) return null;
  // Elsewhere a small raised number may be a nuclide's or an exponent's.
  const raised = Math.abs(line.bbox[0] - textEdge - shift) < 4 && figure.size <= 0.85 * note.size && note.origin[1] - figure.origin[1] >= 0.2 * note.size;
  if (!raised && !(next && height(figure) <= 0.7 * height(next))) return null;
  return [[...clean(figure.text)].map((digit) => superscripts[digit]).join(""),
    ...spans.slice(1).map((span) => clean(span.text))].join(" ");
}

// The end of a line's text as its glyphs were read ("párrafo ➌", where the
// file's own code for the sign is private): the text given is cut from the
// file's codes.
const asRead = (line, text) => {
  const [coded, read] = [line.text, readingText(line)].map((value) => Array.from(value.trim())), own = Array.from(text);
  let same = 0;
  if (coded.length === read.length) while (same < own.length && own.at(-1 - same) === coded.at(-1 - same)) same++;
  return same ? [...own.slice(0, -same), ...read.slice(-same)].join("") : text;
};
const rewrite = (line, given) => {
  const text = asRead(line, given), first = line.spans.findIndex((item) => item.text.trim());
  return { ...line, text, spans: line.spans.map((span, index) =>
    index === first ? { ...span, text, decoded_text: undefined }
      : span.text.trim() ? { ...span, text: "", decoded_text: undefined } : span) };
};

const unitEnd = /\[(\d{1,2})\s*(?:marks?|points?|puntos?|Punkte)\]\s*$/;

// The page's lines as the shared written layout should read them. Copies; the
// page evidence is left unchanged.
//  - Furniture and everything from the closing "Disclaimer:"/"References:"
//    block on are dropped.
//  - "1." in the margin (or 7 pt in, in a tick-box table) and a gap label
//    "[ – 1 – ]" in the margin read as the question number "1".
//  - Unmapped dotted leaders read as dots, so they become answer space; a
//    unit printed after them is kept.
//  - Stray control characters at a line's edges are removed.
//  - A footnote marker opening a line reads as a superscript, not a question
//    number.
//  - A page that asks not to be written on is dropped.
//  - A page of nothing but answer lines is a shared answer page (Section B):
//    its lines belong to no single question and are dropped.
// A listening paper heads each recording with a word and a letter at the text
// edge: "Texte B", "Tekst B", "본문 B". Right-to-left papers set it at the right
// edge with its characters reversed: "«ب» صنلا" is "النص «ب»".
function textHeading(line, text, shift, width, lines) {
  // It stands alone on its row ("Source A" has its caption beside it).
  const middle = (item) => (item.bbox[1] + item.bbox[3]) / 2;
  // A heading printed twice over itself (Chinese B listening) is still alone.
  if (Object.values(lines).some((other) => other !== line && clean(other.text) && clean(other.text) !== text &&
    Math.abs(middle(other) - middle(line)) < 4)) return null;
  // "Текст Б", "文本A", "पाठांश क".
  if (Math.abs(line.bbox[0] - textEdge - shift) < 2 &&
    /^(?:\S{2,12}\s+|[\p{Script=Han}\p{Script=Hangul}]{1,4})(?:\p{Lu}|[\u0915-\u0939])$/u.test(text)) return text;
  // With its title: "Text B — Es wird etwas geschehen".
  // "Wahlpflichtbereich D — Evolution" (German Paper 3 options to 2015).
  const titled = Math.abs(line.bbox[0] - textEdge - shift) < 2 && /^(\S{2,18}\s+\p{Lu})\s+—\s+\S/u.exec(text);
  if (titled) return titled[1];
  if (width && Math.abs(width - textEdge - line.bbox[2]) < 2 && /^(?:«\S»|['’]\S)\s+\S{2,8}$/u.test(text))
    return [...text].reverse().join("").replace(/[«»]/g, (mark) => (mark === "«" ? "»" : "«"));
  return null;
}
// Language A: language and literature Paper 1 (M15) heads each text with a
// word and its number, bold and alone on its row at the text edge, where
// Literature Paper 1 prints "1.": "Teks 1", "Текст 1", "Tekst 1", "テキスト 1",
// "第1 篇" (Chinese, in a Heiti face); Arabic sets an ordinal at the right
// edge, "النص الأول" (the first text). Returns the number.
// The shared layout opens the question only while every question so far
// opened by such a heading, so "Figure 1" after numbered questions (Economics
// P2 2010) stays text.
// "Question 1.\t Horace Odes 3.24.25–54" (Latin and Classical Greek P2 to 2015)
// numbers its question likewise; the author and work may stand beside it.
const questionWord = /^(?:Question|Pregunta|Frage)\s+([1-9]\d?)\.(?:\s|$)/;
const ordinals = { "الأول": 1, "الثاني": 2, "الثالث": 3 };
const isBold = (line) => line.spans.some((span) => span.text.trim() && (span.flags & 16 || /bold|gothic|heiti/i.test(span.font ?? "")));
function textNumber(line, text, shift, width, lines) {
  const middle = (item) => (item.bbox[1] + item.bbox[3]) / 2;
  if (!isBold(line)) return null;
  const worded = Math.abs(line.bbox[0] - textEdge - shift) < 2 && questionWord.exec(text);
  if (worded) return Number(worded[1]);
  if (Object.values(lines).some((other) => other !== line && clean(other.text) && Math.abs(middle(other) - middle(line)) < 4)) return null;
  const latin = Math.abs(line.bbox[0] - textEdge - shift) < 2 && /^(?:\p{L}[\p{L}\p{M}]{1,13}\s*([1-9])|第\s*([1-9])\s*篇)$/u.exec(text);
  if (latin) return Number(latin[1] ?? latin[2]);
  const arabic = width && Math.abs(width - textEdge - line.bbox[2]) < 2 && /^النص\s+(\S+)$/u.exec(text);
  return arabic ? ordinals[arabic[1]] ?? null : null;
}
// Physics P2 to 2015 sets Section B questions "in two parts" (once three), each
// under a bold heading on the part margin. To May 2013 each starts again at (a);
// later the labels run on, "Part 2" opening at (d). The heading is "Part 1", its
// title beside it or on the same line ("Part 2\t Transformers"), in French
// "Partie 1", in Spanish "Parte 1". The question's opening names them in a
// sentence, also with a bold label: "Part 2 is about nuclear fusion."
// Mathematics to 2013 heads the two tasks of a question "Part A" and "Part B", each
// lettered from (a), at times with its total beside it ("Part A\t [Maximum mark:  9]").
const letterDivision = new RegExp("^Part ([A-D])(?:\\s*\\[" + maximumMark + "\\s+(\\d+)\\])?$", "i");
function division(line, text, shift, lines, numbered) {
  if (Math.abs(line.bbox[0] - partEdge - shift) >= 2) return null;
  const lettered = numbered && isBold(line) && letterDivision.exec(text);
  if (lettered) {
    const beside = Object.values(lines).find((other) => other !== line && Math.abs(other.bbox[1] - line.bbox[1]) < 4 && totalMark.test(clean(other.text)));
    const marks = lettered[2] ?? (beside && totalMark.exec(clean(beside.text))[1]);
    numbered.divisions.push({ marks: marks ? Number(marks) : null });
    const letter = lettered[1].toUpperCase();
    return { number: letter.charCodeAt(0) - 64, path: "part-" + letter.toLowerCase(), label: "Part " + letter };
  }
  const match = /^(Part(?:ie|e)?)\s*([1-9])(?=\s|$)/.exec(text);
  const [label, next] = line.spans.filter((span) => clean(span.text));
  if (!match || !isBold({ spans: [label] })) return null;
  if (clean(label.text) === match[0] && next && !isBold({ spans: [next] }) && /^(?:is|are|porte|portent|trata|tratan)\b/.test(clean(next.text))) return null;
  return { number: Number(match[2]), label: match[1] + " " + match[2] };
}
// How many parts the question's opening announces: "This question is in two
// parts.", "Cette question est en deux parties.", "Esta pregunta tiene dos partes."
export function announcedParts(text) {
  const match = /\bquestion is in (two|three) parts\b|\bquestion est en (deux|trois) parties\b|\bpregunta (?:tiene|consta de) (dos|tres) partes\b/i.exec(text.replace(/\s+/g, " "));
  return match ? (/^(?:two|deux|dos)$/i.test(match[1] ?? match[2] ?? match[3]) ? 2 : 3) : 0;
}
// Latin and Classical Greek P2 print the passage above the question about it,
// under bold headings at the text edge: "Option A: Vergil" and "Extract 1"
// (from 2016), "Genre: epic" (to 2015). Such a heading introduces the next
// question when that question opens below it on the page with no part label or
// mark between; the shared layout then gives it the heading and the passage.
// ITGS P2 booklets head each question with its criterion, and print the
// question's mark on that row: "Criterion D — A solution to … [8]", "Criterio
// D: Una solución …" (to 2018 in Spanish).
const criterion = /^(?:Criterion|Criterio)\s+\p{Lu}\s*[:—–]\s/u;
const introduction = /^(?:(?:Extract|Extrait|Extracto|Fragmento)\s+\d{1,2}\.?$|(?:Option|Opción)\s+\p{Lu}(?:\s?[:—–]\s|$)|(?:Genre|Género)\s?:\s|Answer either part \(a\) or part \(b\)\.$|Responda la parte \(a\) o bien la parte \(b\)\.$)/u;
// From 2024 (Latin P2) the passage has a page of its own under a centred "Option
// B", closed by "(Option B continues on the following page)", and the question
// about it opens the next page: the heading holds the page for that question.
// There "Answer either part (a) or part (b)." introduces the essay question.
const optionPage = /^(?:Option|Opción) \p{Lu}$/u;
const optionContinues = /^\((?:Option [A-Z] continues|La opción [A-Z] continúa)\b/;
function holdsPage(line, text, shift, width, lines) {
  if (!width || !optionPage.test(text) || !isBold(line) || Math.abs((line.bbox[0] + line.bbox[2]) / 2 - width / 2) > 12) return false;
  const all = Object.values(lines), below = all.filter((other) => other.bbox[1] > line.bbox[1] + 4);
  return below.some((other) => optionContinues.test(clean(other.text))) &&
    !all.some((other) => Math.abs(other.bbox[0] - textEdge - shift) < 4 && /^[1-9]\d?\./.test(clean(other.text))) &&
    !below.some((other) => /^\((?:[a-z]|[ivx]{2,4})\)|\[\d{1,2}\]$/.test(clean(other.text)));
}
function introduces(line, text, shift, lines) {
  const atEdge = (item) => Math.abs(item.bbox[0] - textEdge - shift) < 2;
  if (!atEdge(line) || !(introduction.test(text) || criterion.test(text)) || !isBold(line)) return false;
  const below = Object.values(lines).filter((other) => other.bbox[1] > line.bbox[1] + 4);
  const opening = Math.min(...below.filter((other) => atEdge(other) &&
    (/^[1-9]\d?(?:\.\s|\.?$)/.test(clean(other.text)) || questionWord.test(clean(other.text)))).map((other) => other.bbox[1]));
  return opening < Infinity && !below.some((other) => other.bbox[1] < opening - 4 &&
    /^\((?:[a-z]|[ivx]{2,4})\)|\[\d{1,2}(?:\s*(?:marks?|points?|puntos?|Punkte))?\]$/.test(clean(other.text)));
}
// A2 Paper 1 (to 2012) sets one task per section, "Analyse and compare the
// following two texts.", so its section headings number the questions and
// "Text 1" to "Text 4" are text: "SECTION A", "TEIL B", "ΕΝΟΤΗΤΑ Α", "問題 A",
// "甲组", "القسم الأول", centred near the top of a page.
function comparedSection(line, text, width) {
  if (!width || line.bbox[1] > 130 || Math.abs((line.bbox[0] + line.bbox[2]) / 2 - width / 2) > 12) return null;
  const heading = /^[\p{L}\p{M}]{2,9}\s*([AΑА]|[BΒВБ]|ก|ข)\.?$|^([甲乙])[组部]$/u.exec(text);
  if (heading) return /[AΑАก甲]/u.test(heading[1] ?? heading[2]) ? 1 : 2;
  const arabic = /^القسم\s+(\S+)$/u.exec(text);
  return arabic ? ordinals[arabic[1]] ?? null : null;
}
// A genre heading of A1, A2 and Literature Paper 2 ("Prose: The Novel and Short
// Story"), bold and alone at the text edge, directly over a question number: it
// heads that question, not the one before. It may take two lines.
function genreHeading(line, text, shift, width, lines, numbered) {
  // Korean papers print it in the text's own face.
  // The instruction above question 1 may hold one bold word ("Svör sem eru ekki
  // byggð á …"): a heading is bold throughout.
  const bold = line.spans.every((span) => !clean(span.text) || isBold({ spans: [span] }));
  if (/^\.?\d/.test(text) || !(bold || /^[\p{Script=Hangul}\s]{1,16}$/u.test(text))) return false;
  const middle = (item) => (item.bbox[1] + item.bbox[3]) / 2, rest = Object.values(lines).filter((other) => other !== line && clean(other.text));
  const right = width && Math.abs(width - textEdge - line.bbox[2]) < 4;
  if (!right && Math.abs(line.bbox[0] - textEdge - shift) > 2) return false;
  if (rest.some((other) => Math.abs(middle(other) - middle(line)) < 4)) return false;
  const next = Math.min(...rest.filter((other) => middle(other) > middle(line) + 4).map(middle));
  const row = rest.filter((other) => Math.abs(middle(other) - next) < 4);
  return next - middle(line) < 60 && (row.some(numbered) ||
    (next - middle(line) < 18 && row.length === 1 && genreHeading(row[0], clean(row[0].text), shift, width, lines, numbered)));
}
// Chinese set with pinyin over each character comes one character a line
// (Mandarin ab initio M25: "选", "出", "五"…). Characters touching on one row
// are one line again.
// The first may carry the question number: "13 公" + "寓的居民…". Japanese
// set so comes apart at every kana as well (Japanese A Literature P1 M15:
// "知性" | "か" | "つ" | "て").
const hanEnd = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u3000-\u303f\u30fc\uff00-\uffef…]$/u,
  hanStart = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u3000-\u303f\u30fc\uff00-\uffef…]/u;
function joinCharacters(kept) {
  const pieces = kept.filter(([, line]) => hanEnd.test(clean(line.text)) || hanStart.test(clean(line.text)))
    .sort(([, a], [, b]) => a.bbox[1] - b.bbox[1] || a.bbox[0] - b.bbox[0]);
  const gone = new Set();
  for (let index = 0; index < pieces.length; index++) {
    const [, first] = pieces[index];
    if (gone.has(first)) continue;
    let line = first;
    for (const [, next] of pieces.slice(index + 1)) {
      if (gone.has(next) || Math.abs(next.bbox[1] - line.bbox[1]) > 1.5 || Math.abs(next.bbox[3] - line.bbox[3]) > 1.5) continue;
      if (next.bbox[0] < line.bbox[2] - 1 || next.bbox[0] > line.bbox[2] + 5 ||
        !hanEnd.test(clean(line.text)) || !hanStart.test(clean(next.text))) continue;
      line = { ...line, text: clean(line.text) + clean(next.text), spans: [...line.spans, ...next.spans],
        bbox: [line.bbox[0], Math.min(line.bbox[1], next.bbox[1]), next.bbox[2], Math.max(line.bbox[3], next.bbox[3])] };
      gone.add(next);
    }
    if (line !== first) pieces[index][1] = line;
  }
  for (let index = kept.length - 1; index >= 0; index--) {
    const piece = pieces.find(([key]) => key === kept[index][0]);
    if (gone.has(kept[index][1])) kept.splice(index, 1);
    else if (piece) kept[index] = piece;
  }
}
// Whether a page says it is left blank; the frame round the words is no figure.
export const leftBlank = (lines, paper = null, headings = null) => {
  const texts = Object.values(lines).map((line) => clean(line.text));
  return !(headings && texts.some((text) => totalMark.test(text))) && texts.some((text) => blankPage.test(text) || (paper && /^Blank page$/i.test(text)));
};
export function pageLines(lines, shift = 0, width = null, paper = null, genres = false, rightward = null, headings = null) {
  // A page left blank says so in three languages, wrapped over several lines;
  // nothing on it belongs to a question.
  // Section B of Mathematics SL P1 TZ2 M10 in French prints the notice over its questions.
  const asks = headings && Object.values(lines).some((line) => totalMark.test(clean(line.text)));
  if (leftBlank(lines, paper, headings)) return {};
  const end = Math.min(Infinity, ...Object.values(lines)
    .filter((line) => /^(?:Disclaimer|References|Quellenangaben|Avertissement|Références|Advertencia|Referencias)\s?:?$/i.test(line.text.trim()))
    .map((line) => line.bbox[1]));
  // Right-to-left papers (Arabic B listening M25) set a question number at
  // the right margin as separate glyphs: "1" then "." at the edge. The number
  // is placed where the mirrored layout opens questions, 49.6 pt in.
  // Its digits may come apart too: "1", "0", "." for 10.
  const middle = (line) => (line.bbox[1] + line.bbox[3]) / 2;
  const mirrored = new Map(), dots = new Set(), leading = new Map(), opened = new Set();
  // The "." may instead open the question's text: ".كيف يمثّل…".
  for (const [key, dot] of width ? Object.entries(lines) : []) {
    const alone = clean(dot.text) === ".";
    if (!(alone || /^\.(?!\.)\S/.test(clean(dot.text))) || Math.abs(width - textEdge - dot.bbox[2]) > 12) continue;
    const digits = Object.entries(lines).filter(([, line]) =>
      /^\d{1,2}$/.test(clean(line.text)) && Math.abs(middle(line) - middle(dot)) < 4 &&
      line.bbox[2] <= dot.bbox[2] - 3 && line.bbox[0] > dot.bbox[2] - 32)
      .sort(([, a], [, b]) => a.bbox[0] - b.bbox[0]);
    if (!digits.length) continue;
    // From 18 on, the last digit can open the question's text: "8ماذا…".
    const tail = Object.entries(lines).find(([, line]) =>
      Math.abs(middle(line) - middle(dot)) < 4 && Math.abs(line.bbox[2] - dot.bbox[0]) < 2 &&
      /^\d(?=\D)/.test(clean(line.text)));
    if (tail) leading.set(tail[0], clean(tail[1].text)[0]);
    mirrored.set(digits[0][0], digits.map(([, line]) => clean(line.text)).join("") + (tail ? leading.get(tail[0]) : ""));
    for (const [other] of digits.slice(1)) dots.add(other);
    if (alone) dots.add(key);
    else opened.add(key);
  }
  // Older papers (M15 Language A, Arabic ab initio) set the number as one run,
  // the full stop first: ".1" alone at the right edge (Kurdish A P2: 4 pt in).
  for (const [key, line] of width ? Object.entries(lines) : []) {
    const joined = /^\.([1-9]\d?)$/.exec(clean(line.text));
    if (joined && !mirrored.has(key) && Math.abs(width - textEdge - line.bbox[2]) <= 12) mirrored.set(key, joined[1]);
  }
  // An option's letter lies inside its text's box, which opens with the
  // letter's full stop: "أ" over ".عشرة أشهر.". Read as "أ. عشرة أشهر.".
  const options = new Map();
  for (const [key, letter] of width ? Object.entries(lines) : []) {
    if (!/^[\p{Script=Arabic}\p{Script=Hebrew}]$/u.test(clean(letter.text))) continue;
    const option = Object.entries(lines).find(([other, line]) => other !== key &&
      Math.abs(middle(line) - middle(letter)) < 4 && line.bbox[0] < letter.bbox[0] && line.bbox[2] > letter.bbox[2] &&
      clean(line.text).length > 1);
    if (!option || options.has(option[0])) continue;
    options.set(option[0], clean(letter.text) + ". " + clean(option[1].text).replace(/^\.\s*/, ""));
    dots.add(key);
  }
  // The line opens with a question number, at the left or (mirrored) right.
  const keys = new Map(Object.entries(lines).map(([key, line]) => [line, key]));
  // Arabic A2 Paper 2 numbers with its own digits, on the question's
  // line ("١. \t ناقشوا …") or beside it ("٨\t."). Literature papers set the number
  // and its text on one line in two orders, "10. \t نظریات …" (Persian, Kurdish)
  // and "3\t.הירהורים …" (Hebrew), the number alone in the margin right of the text.
  const rightNumber = (line) => {
    const [, digits, rest] = (rightward && width && Math.abs(width - textEdge - line.bbox[2]) <= 12 &&
      /^([1-9]\d?)\s*\.\s*(\S.*)$/u.exec(clean(line.text))) || [];
    if (!digits || !/[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Thaana}]/u.test(rest)) return null;
    const spans = line.spans.filter((span) => clean(span.text)), text = spans.findIndex((span) => !/^[\d.\s]+$/.test(clean(span.text)));
    if (text < 1 || spans.slice(0, text).map((span) => clean(span.text)).join("") !== digits + ".") return null;
    return Math.min(...spans.slice(0, text).map((span) => span.bbox[0])) - Math.max(...spans.slice(text).map((span) => span.bbox[2])) >= 5
      ? { number: digits, rest } : null;
  };
  const easternNumber = (line) => {
    const placed = rightNumber(line);
    if (placed) return placed;
    const [, digits, rest] = ((paper || rightward) && width && Math.abs(width - textEdge - line.bbox[2]) <= 12 &&
      /^([١-٩][٠-٩]?|[1-9]\d?(?=\.\s+[\p{Script=Arabic}\p{Script=Hebrew}«“"]))\s*\.(?:\s+(\S.*))?$/u.exec(clean(line.text))) || [];
    return digits ? { number: digits.replace(/[٠-٩]/g, (digit) => easternDigits.indexOf(digit)), rest: rest ?? "" } : null;
  };
  const numbers = (line) => mirrored.has(keys.get(line)) || easternNumber(line) !== null ||
    (Math.abs(line.bbox[0] - textEdge - shift) < 4 && /^(?:[1-9]\d?\.(?:\s|$)|[一二三四五六七八九十]{1,2}、)/.test(clean(line.text)));
  const kept = Object.entries(lines).flatMap(([key, line]) => {
    const text = clean(line.text);
    if (line.bbox[1] >= end || furniture.test(text) || dots.has(key) || (asks && blankPage.test(text))) return [];
    const atEdge = line.bbox[0] - textEdge - shift;
    const edgeNumber = headings && atEdge > -8 && atEdge < 4 && /^([1-9]\d?)\.(?:\s|$)/.exec(text);
    if (edgeNumber && isBold({ spans: [line.spans.find((span) => clean(span.text))] })) headings.printed.push(edgeNumber[1]);
    else if (edgeNumber && headings.boldOnly) return [[key, { ...trimControls(line), bare: true }]];
    if (options.has(key)) return [[key, rewrite(line, options.get(key))]];
    const compared = paper?.compares ? comparedSection(line, text, width) : null;
    if (compared) return [[key, { ...line, textNumber: compared }]];
    const section = translatedSection.exec(text);
    if (section) return [[key, rewrite(line, "Section " + section[1].toUpperCase())]];
    // هـ is tabbed to its text, reversed: ".ـه\tيتمنى…".
    const tabbed = width && /^\.([\p{Script=Arabic}\p{Script=Hebrew}\u0640]{1,2})\t\s*(\S.*)$/u.exec(text);
    if (tabbed) return [[key, rewrite(line, [...tabbed[1]].reverse().join("") + ". " + tabbed[2])]];
    // A gap label reads mirrored: "] – 1 – [".
    const mirroredGap = width && /^\]\s*[–-]\s*(\d{1,2})\s*[–-]\s*\[$/.exec(text);
    if (mirroredGap) return [[key, rewrite(line, "[ – " + mirroredGap[1] + " – ]")]];
    if (leading.has(key) || opened.has(key)) return [[key, rewrite(line, text.slice(1).trim())]];
    // A mark there reads mirrored: "]5[" is [5].
    const mirroredMark = width && /^\]\s*(\d{1,2})\s*\[$/.exec(text);
    if (mirroredMark) return [[key, rewrite(line, "[" + mirroredMark[1] + "]")]];
    const introducing = introduces(line, text, shift, lines) || ((genres || (paper && !paper.commentary)) && genreHeading(line, text, shift, width, lines, numbers)) ? { introduces: true }
      : holdsPage(line, text, shift, width, lines) ? { introduces: true, holdsPage: true } : null;
    // A criterion's heading is its question's, never a section of its own.
    // Nor is "SOURCE E" over a cartoon or a removed text in History P1: it is one of the sources.
    const heading = paper || headings?.boldOnly || (introducing && criterion.test(text)) ? null : textHeading(line, text, shift, width, lines);
    if (heading) return [[key, { ...rewrite(line, text.startsWith(heading) ? text : heading), textHeading: heading, ...introducing }]];
    if (introducing) return [[key, { ...line, ...introducing }]];
    const numbered = !paper?.compares && textNumber(line, text, shift, width, lines);
    if (numbered) return [[key, { ...line, textNumber: numbered }]];
    const divided = division(line, text, shift, lines, headings);
    if (divided) return [[key, { ...(divided.path ? rewrite(line, divided.label) : trimControls(line)), division: divided }]];
    if (mirrored.has(key)) {
      rightward?.printed.add(Number(mirrored.get(key)));
      const placed = rewrite(line, mirrored.get(key));
      placed.bbox = [line.bbox[0], line.bbox[1], width - 49.6, line.bbox[3]];
      return [[key, placed]];
    }
    // In a tick-box table the number stands in the first cell, 7 pt in from
    // the margin (English ab initio listening M25: "1." at 50 pt); it is
    // placed at the margin, where the shared layout opens questions.
    const offset = line.bbox[0] - textEdge - shift;
    // A gap fill labels its answers at the margin as the gaps in the text:
    // "[ – 1 – ]" (Portuguese B listening M25).
    const gap = /^\[\s*[–-]\s*(\d{1,2})\s*[–-]\s*\]$/.exec(text);
    if (gap && Math.abs(offset) < 4) return [[key, rewrite(line, gap[1])]];
    // Chinese A2 Paper 2: "一、 怎样通过…" to "十、 …".
    const counted = paper && Math.abs(offset) < 4 && /^([一二三四五六七八九]|十[一二三四五六]?)、\s*(\S.*)$/.exec(text);
    if (counted) {
      const value = [...counted[1]].reduce((total, digit) => total + ("一二三四五六七八九十".indexOf(digit) + 1), 0);
      return [[key, rewrite(line, value + " " + counted[2])]];
    }
    const eastern = easternNumber(line);
    if (eastern) {
      rightward?.printed.add(Number(eastern.number));
      const placed = rewrite(line, (eastern.number + " " + eastern.rest).trim());
      placed.bbox = [line.bbox[0], line.bbox[1], width - 49.6, line.bbox[3]];
      return [[key, placed]];
    }
    // A number tabbed to its text on one line, as Chinese and Japanese
    // booklets set it from 10 on: "10.\t 左边水槽里的水…" (Chinese B P2 M25).
    // A1 and A2 papers set a space there too: "1. \t Diskuto", "10. 请通过".
    const numberedText = paper && /^([1-9]\d?)\.\s+(\S.*)$/.exec(line.text.replace(/^[\x00-\x08\x0b\x0c\x0e-\x1f]+/, "").trim());
    if (numberedText && offset > -4 && offset < 10) {
      const placed = rewrite(line, numberedText[1] + " " + numberedText[2]);
      if (offset >= 4) placed.bbox = [line.bbox[0] - offset, ...line.bbox.slice(1)];
      return [[key, placed]];
    }
    const joined = /^([1-9]\d?)\.\t\s*(\S.*)$/.exec(line.text.replace(/^[\x00-\x08\x0b\x0c\x0e-\x1f]+/, "").trim());
    if (joined && Math.abs(offset) < 4) return [[key, rewrite(line, joined[1] + " " + joined[2])]];
    // Or after a space, the number alone bold: "10. 吃牛排……" (Mandarin ab initio P2 N20).
    const printed = line.spans.filter((span) => clean(span.text));
    const spaced = /^([1-9]\d?)\.\s+(\S.*)$/.exec(text);
    if (spaced && Math.abs(offset) < 4 && printed.length > 1 && clean(printed[0].text) === spaced[1] + "." &&
        isBold({ spans: [printed[0]] }) && !isBold({ spans: [printed[1]] }))
      return [[key, rewrite(line, spaced[1] + " " + spaced[2])]];
    // A bold "10." of these earlier papers may stand 7 pt left of it (FURMA HP1 M18).
    if (number.test(text) && offset > (headings ? -8 : -4) && offset < 10) {
      const placed = rewrite(line, text.match(number)[1]);
      // Japanese A Literature P1 M15 sets "1." and "2." 1.5–3.4 pt left of the
      // edge, outside the shared layout's question margin.
      if (offset >= (paper ? 2.5 : 4) || offset < -1) placed.bbox = [line.bbox[0] - offset, ...line.bbox.slice(1)];
      return [[key, placed]];
    }
    const marker = footnoteMarker(line, lines, shift);
    if (marker) return [[key, rewrite(line, marker)]];
    // A1 and A2 papers print every question number with a full stop, so a bare one
    // at the edge numbers a note ("3\t Hugo Claus: auteur") or a line of the text.
    if (paper && Math.abs(offset) < 8 && /^\d{1,2}(?:\s|$)/.test(text)) return [[key, { ...trimControls(line), bare: true }]];
    const leader = unmappedLeader.exec(text);
    if (leader) return [[key, rewrite(line, (leader[1] ? leader[1].trim() + " " : "") + ".".repeat(20) + (leader[2].trim() ? " " + leader[2].trim() : ""))]];
    // Papers to 2014 print the unit in a part's mark: "[3 marks]", "[3 points]".
    const unitMark = /^\[(\d{1,2})\s*(?:marks?|points?|puntos?|Punkte)\]$/.exec(text);
    if (unitMark && line.bbox[2] - shift >= markEdge) return [[key, rewrite(line, "[" + unitMark[1] + "]")]];
    // Or on the line of the part's text: "… months of operation. [6 marks]" (Business P2 SL N14).
    const last = line.spans.findLastIndex((span) => clean(span.text));
    if (/\S\s*\[\d{1,2}\s*(?:marks?|points?|puntos?|Punkte)\]$/.test(text) && line.bbox[2] - shift >= markEdge && unitEnd.test(clean(line.spans[last].text))) {
      const bare = (value) => typeof value === "string" ? value.replace(unitEnd, "[$1]") : value;
      return [[key, trimControls({ ...line, text: bare(line.text), spans: line.spans.map((span, index) => index === last ? { ...span, text: bare(span.text), decoded_text: bare(span.decoded_text) } : span) })]];
    }
    // Geography's "[2+2]" (two points of two marks, P2 M25) reads as its sum.
    const parts = /^\[(\d{1,2}(?:\s*\+\s*\d{1,2})+)\]$/.exec(text);
    if (parts) return [[key, rewrite(line, "[" + parts[1].split("+").reduce((total, item) => total + Number(item), 0) + "]")]];
    return [[key, trimControls(line)]];
  });
  joinCharacters(kept);
  const body = kept.filter(([, line]) => line.bbox[1] >= 48 && line.bbox[1] < 788 && clean(line.text));
  const answerOnly = body.length > 0 && body.every(([, line]) => /^(?:[.\u2026]\s*){5,}$/.test(clean(line.text)));
  return Object.fromEntries(answerOnly ? kept.filter(([, line]) => !body.some(([, other]) => other === line)) : kept);
}
