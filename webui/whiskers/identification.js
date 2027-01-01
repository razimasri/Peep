// Faithful port of identification.py, routing.py and kernel.resolve_route at 1ba451e.
import { isAnswerKey } from "./boards/ib/scheme.js";
import { isWrittenMarkscheme } from "./boards/ib/markscheme.js";
import { isMathsMarkscheme, isTextMarkscheme } from "./boards/ib/maths-markscheme.js";
import { hasIbEvidence, identifyIbDocument } from "./ib-identification.js";
import { identifySubjectReport } from "./boards/ib/report-cover.js";
import { correctFlaw } from "./known-flaws.js";
import { hasText } from "./picture-only.js";
const kinds = {
  qp: "question_paper",
  ms: "mark_scheme",
  er: "examiner_report",
  gt: "grade_threshold",
  ci: "confidential_instructions",
  eq: "erratum",
  pm: "pre_release_material",
  notice: "administrative_notice",
  sy: "syllabus",
  // An insert or resource booklet, a listening transcript: kept as resources
  // of their paper, not extracted.
  in: "resource",
  qr: "resource",
  // Speaking tests: the teacher's notes are staff material, a role-play or
  // candidate card is the candidate's. A separate answer booklet.
  tn: "confidential_instructions",
  rp: "resource",
  ab: "resource",
};
// Printed Cambridge types kept unextracted as material of exactly one paper.
export const cambridgeMaterialTypes = Object.freeze(["in", "qr", "rp", "ab"]);
// Kinds kept unextracted under the paper their cover names. The kind stays with
// the document, so staff material (confidential instructions, notices) is listed
// in the catalogue but never beside a question or in an export.
const materialKinds = ["pre_release_material", "confidential_instructions", "erratum", "administrative_notice"];
// Whether an identified document is material of a paper: these kinds, a Cambridge
// insert or transcript, or an IB resource, source or text booklet.
export const isPaperMaterial = (kind, type) => materialKinds.includes(kind) ||
  (kind === "resource" && (cambridgeMaterialTypes.includes(type) || type === "resource"));
// Filename roles of Cambridge recordings: no printed identity, so the filename
// is a claim to confirm, never verification.
export const cambridgeRecordingTypes = Object.freeze(["sf", "su"]);
const aliases = { pre: "pm", spm: "pm", sp: "qp", sm: "ms", ir: "ci", ts: "qr", rpc: "rp", si: "in", rb: "in", sci: "ci", srp: "rp", sin: "in", pr: "pm" };
const roles = "qp|ms|er|gt|ci|eq|pm|pre|spm|sp|sm|ir|sy|in|qr|ts|sf|su|tn|rpc|rp|ab|sci|si|rb|srp|sin|pr|notice";
const metadata = (values) => ({
  syllabus: [],
  session: null,
  year: null,
  type: null,
  paper: null,
  timezone: null,
  ...values,
});
const stem = (name) =>
  name
    .split(/[\\/]/)
    .at(-1)
    .replace(/\.[^.]*$/, "");
function component(code) {
  const value = code?.startsWith("0") ? code.slice(1) : code;
  return value ? [value[0], value.slice(1) || null] : [null, null];
}
export function parseFileName(filename) {
  // A copy's own suffix is not a claim: "0530_s04_rp_3 (1)", "0511_s15_rp_51[1]".
  const name = stem(filename)
    .toLowerCase()
    .replace(/\s*(?:\(\d+\)|\[\d+\])$/, "");
  const head = name.match(/^(\d{4})_([smwy])(\d{2})_(.+)$/);
  if (head) {
    const notice = head[4].endsWith("_notice"),
      tail = notice ? head[4].slice(0, -7) : head[4];
    // A paper's second insert: "0460_s24_i2_22".
    const second = /^in?([2-9])_(\d{1,2})$/.exec(tail);
    if (second) {
      const [paper, timezone] = component(second[2]);
      return metadata({ syllabus: [head[1]], session: head[2], year: head[3], type: "in", insert: second[1], paper, timezone });
    }
    const conventional = tail.match(
      new RegExp("^(" + roles + ")(?:_(\\d{1,2}))?$"),
    );
    const alternate = tail.match(new RegExp("^(\\d)_(\\d)_(" + roles + ")$"));
    if (!conventional && !alternate) return null;
    const rawRole = conventional ? conventional[1] : alternate[3],
      type = aliases[rawRole] ?? rawRole;
    let [paper, timezone] = conventional
      ? component(conventional[2])
      : component(alternate[1] + (alternate[2] === "0" ? "" : alternate[2]));
    if (["er", "gt", "sy"].includes(type) && paper === "0" && timezone === "0")
      paper = timezone = null;
    return metadata({
      syllabus: [head[1]],
      session: head[2],
      year: head[3],
      type: notice ? "notice" : type,
      paper,
      timezone,
    });
  }
  const member = name.match(
    /^(\d{4})_(\d{1,2})_(?:pre_(20\d{2})|([smw])(\d{2})_pm_notice)$/,
  );
  if (member) {
    const [paper, timezone] = component(member[2]);
    return metadata({
      syllabus: [member[1]],
      paper,
      timezone,
      year: member[3]?.slice(-2) ?? member[5],
      session: member[4] ?? null,
      type: member[3] ? "pm" : "notice",
    });
  }
  if (!name.includes("specimen")) return null;
  const year = name.match(/(?<!\d)(20\d{2})(?!\d)/),
    code = name.match(/paper[-_ ]+(\d{1,2})(?!\d)/);
  const [paper, timezone] = component(code?.[1]);
  const type = name.includes("confidential-instructions")
    ? "ci"
    // "teacher-s-notes", "teacher-s-examiner-s-notes".
    : /(?:teacher|examiner)(?:-?s)?-(?:(?:and-)?examiner(?:-?s)?-)?notes|instructions-for-teachers/.test(name)
      ? "tn"
    : /candidate-cards?|role-?play(?!.*mark)/.test(name)
      ? "rp"
    : /pre[-_ ]?release/.test(name)
      ? "pm"
      : /mark[-_ ]?scheme/.test(name)
        ? "ms"
      : /[-_ ]insert\b/.test(name)
        ? "in"
      : /transcript|tapescript/.test(name)
        ? "qr"
        : "qp";
  return metadata({
    session: "y",
    year: year?.[1].slice(-2) ?? null,
    type,
    paper,
    timezone,
  });
}
export function parseFirstPage(text) {
  const upper = text.toUpperCase().replaceAll("\x08", ""),
    flat = upper.replace(/\s+/g, " ");
  let codes = [...upper.matchAll(/\b(\d{4})\s*\/\s*(\d{1,2})\b/g)];
  // Some covers of 2004 print the code only in the printer's job reference:
  // "IB04 11_9691_01/2RP".
  if (!codes.length) codes = [...upper.matchAll(/\bIB\d{2}\s+\d{2}_(\d{4})_(\d{2})\/\d*[RF]P\b/g)];
  const result = metadata({ syllabus: [...new Set(codes.map((m) => m[1]))] });
  const headings = [
    ["notice", /^(?:IMPORTANT|ADMINISTRATIVE)\s+NOTICE\b/],
    ["eq", /^ERRAT(?:UM|A)\b/],
    ["pm", /^(?:SPECIMEN\s+|COPY OF\s+|INSTRUCTIONS\s*\()?PRE[- ]?RELEASE MATERIAL\b|^SET TEXT FOR THE 20\d{2} EXAMINATION\b/],
    ["ci", /^(?:SPECIMEN\s+)?(?:SPECIAL\s+)?CONFIDENTIAL INSTRUCTIONS\b/],
    ["gt", /^GRADE THRESHOLDS?\b/],
    ["er", /^(?:PRINCIPAL )?EXAMINER(?:S|’S|'S)? REPORT\b/],
    ["ms", /^(?:SPECIMEN\s+)?MARK(?:ING)?\s*SCHEME\b/],
  ];
  for (const line of text.replaceAll("\x08", "").split(/\r?\n/)) {
    const found = headings
      .filter(([type, pattern]) => pattern.test(line.replace(/^[ \t]*/, "").toUpperCase()) &&
        // A sentence or list of materials broken before it: "pre-release material is provided with this Question Paper".
        !(type === "pm" && /^\s*[a-z]/.test(line)))
      .map(([type]) => type)
      .sort();
    if (found.length) {
      result.type = found[0];
      break;
    }
  }
  // A page for the exams officer about the pre-release material names it in a
  // heading too; the material itself never carries the notice's own words.
  if (result.type === "pm" &&
      (/^\W*(?:1 )?FOR THE ATTENTION OF THE EXAM(?:S|INATIONS)? OFFICER\b/.test(flat) || /^[ \t]*IMPORTANT NOTICE[ \t]*$/m.test(upper)))
    result.type = "notice";
  if (!result.type) {
    if (
      /\bSYLLABUS\b/.test(flat) &&
      !codes.length &&
      flat.includes("FOR EXAMINATION")
    )
      result.type = "sy";
    // A listening transcript repeats its paper's cover under its own heading, in
    // capitals at the start of a line (pdf.js may join the duration onto it). One without a cover opens with the
    // recording's announcement, "This is the University of Cambridge …".
    else if (/^[ \t]*(?:SPECIMEN )?(?:TRANSCRIPT|TAPE ?SCRIPT)\b/m.test(text)) result.type = "qr";
    // Music's list of the recorded tracks: "Track list – November 2023".
    else if (/\bThis is the University of Cambridge\b/i.test(text)) result.type = "qr";
    else if (/^[ \t]*Track list\s*[–—-]/m.test(text)) result.type = "in";
    // An insert or resource booklet repeats its paper's cover, instructions
    // included. Its own heading is in capitals ("INSERT", "READING BOOKLET
    // INSERT", "INSTRUCTIONS (Resource Booklet)"); a question paper lists
    // "Insert (enclosed)" among its materials in lower case. The printed code
    // is the paper's own (0538/01), with no insert marker. pdf.js may join the
    // printed duration before it ("1 hour 30 minutes INSERT").
    else if (
      /^[ \t]*(?:(?:\d+ hours?[ \t]+)?(?:\d+ minutes[ \t]+)?(?:READING BOOKLET )?INSERT\b|SPECIMEN READING BOOKLET\b|RESOURCE BOOKLET\b|INSTRUCTIONS \(Resource Booklet\))/m.test(
        text,
      )
    )
      result.type = "in";
    else if (
      // 2020 covers answered in a booklet print only "INSTRUCTIONS" and
      // "INFORMATION": "The total mark for this paper is 50."
      /\bQUESTION PAPER\b|\bSPECIMEN PAPER\b|READ THESE INSTRUCTIONS FIRST|\bTHE TOTAL MARK FOR THIS PAPER IS \d/.test(
        flat,
      )
    )
      result.type = "qp";
  }
  if (["gt", "sy"].includes(result.type)) {
    let matches = [...flat.matchAll(/\bSYLLABUS\s+(\d{4})\b/g)];
    if (!matches.length) matches = [...flat.matchAll(/\((\d{4})\)/g)];
    result.syllabus = [...new Set(matches.map((m) => m[1]))];
  }
  const date = flat.match(
      /\b(FEBRUARY(?:\s*\/\s*MARCH)?|MARCH|MAY(?:\s*\/\s*JUNE)?|JUNE|OCTOBER(?:\s*\/\s*NOVEMBER)?|NOVEMBER)\s+(?:SESSION\s+)?(20\d{2})\b/,
    ),
    // Specimens of later years may print only "For examination from 2019"; an
    // added task is no paper ("EXAMPLE OF ALTERNATIVE WRITING TASK").
    from = flat.match(/\b(?:FOR EXAMINATION(?:S)?\s+(?:FROM\s+|IN\s+)?|SPECIMEN FOR )(2 ?0 ?\d ?\d)\b/);
  // Reports and instructions of a dated series mention specimens in passing.
  if ((/\bSPECIMEN\b/.test(flat) && !(date && ["er", "ci"].includes(result.type))) ||
      (from && !date && /FOR EXAMINATION FROM /.test(from[0]) && result.type !== "sy" && !/\bEXAMPLE OF\b/.test(flat))) {
    result.session = "y";
    if (from) result.year = from[1].replaceAll(" ", "").slice(-2);
  } else {
    if (date) {
      result.session =
        date[1].startsWith("F") || date[1] === "MARCH"
          ? "m"
          : /^[ON]/.test(date[1])
            ? "w"
            : "s";
      result.year = date[2].slice(-2);
    } else {
      // Speaking and practical tests of the June series are held over a window:
      // "1 March – 30 April 2004".
      const window = flat.match(/\b(?:0?1 M ?ARCH\s*[–—−-]\s*30 APRIL|MARCH\s*\/\s*APRIL) (20\d{2})\b/);
      if (window) Object.assign(result, { session: "s", year: window[1].slice(-2) });
      // Design papers head each sheet "0445/53 Oct/Nov 2022 1 hour".
      const short = window ? null : flat.match(/\b(OCT\/NOV|FEB\/MAR) (20\d{2})\b/);
      if (short) Object.assign(result, { session: short[1] === "OCT/NOV" ? "w" : "m", year: short[2].slice(-2) });
    }
  }
  // A track list names its paper in words, "Music 0410 – Paper 12".
  const named = result.type === "in" && !codes.length ? [...flat.matchAll(/\b(\d{4}) [–—-] PAPER (\d{2})\b/g)] : [];
  if (named.length) {
    codes = named;
    result.syllabus = [...new Set(named.map((m) => m[1]))];
  }
  if (codes.length && !["er", "gt", "sy"].includes(result.type)) {
    const components = new Map(
      codes.map((m) => {
        const pair = component(m[2]);
        return [JSON.stringify(pair), pair];
      }),
    );
    if (components.size === 1)
      [result.paper, result.timezone] = [...components.values()][0];
  }
  return result;
}
// The component a cover prints for its filename's syllabus, where it prints
// several: two syllabuses number a joint paper differently ("0680/04",
// "5014/02"); instructions serve two papers of one ("9336/02", "9336/03"), the
// filename's being one of them. Returns [paper, variant], or null.
function ownComponent(text, printed, claims) {
  if (printed.paper || !claims?.paper || claims.syllabus.length !== 1 || ["er", "gt", "sy"].includes(printed.type)) return null;
  const own = [...text.matchAll(/\b(\d{4})\s*\/\s*(\d{1,2})\b/g)].filter((m) => m[1] === claims.syllabus[0]),
    parts = [...new Set(own.map((m) => JSON.stringify(component(m[2]))))];
  const claimed = JSON.stringify([claims.paper, claims.timezone]);
  if (parts.length === 1 ? printed.syllabus.length < 2 : !(materialTypes.includes(printed.type) && parts.includes(claimed))) return null;
  return JSON.parse(parts.length === 1 ? parts[0] : claimed);
}
// Cambridge papers of 2008–09 with two variants open with a "Location Entry
// Codes" notice explaining them (0580_w08_qp_02); the printed cover follows.
export const isVariantNotice = (text) =>
  /Location Entry Codes/.test(text) && /variant Question Paper/.test(text.replace(/\s+/g, " "));
export const cambridgeEvidence = (text) =>
  /\bCAMBRIDGE\b|\bUCLES\b|\bCIE\b|INTERNATIONAL GCSE/.test(text.toUpperCase()) ||
  // Nor do mark schemes to 2004 on each paper's own cover, "SYLLABUS/COMPONENT: 9700/01".
  /\bMARK(?:ING)? SCHEME\s+MAXIMUM MARK ?: \d+\s+SYLLABUS\/COMPONENT ?: \d{4}\/\d/.test(text.toUpperCase().replace(/\s+/g, " ")) ||
  /\bPrincipal Examiner Report for Teachers\b/i.test(text.replace(/\s+/g, " ")) ||
  // Threshold sheets to June 2008 name no publisher; their sentence is Cambridge's own.
  /\bGrade thresholds taken for Syllabus \d{4}\b/i.test(text.replace(/\s+/g, " "));
// Examiner reports to 2009 have no cover and print no "Examiner Report": they
// open with their contents, or the first paper's comments or answer key, below
// "Paper 0653/01". Most head the page "0580 Mathematics June 2003", which gives
// the series; one without that line takes it from its filename. Returns what is
// printed and claimed together, or null.
const reportHeader = /^[ \t]*(\d{4}(?:(?:,| and| &) \d{4})*) [^\n]{3,80}? (June|November) (20\d{2})[ \t]*$/m;
function coverlessReport(text, printed, claims) {
  // The "Location Entry Codes" notice names mark schemes too.
  // A comment on "the question paper" is not a paper's own heading.
  if ((printed.type && printed.type !== "qp" && !(printed.type === "er" && !printed.session) && !isVariantNotice(text)) || claims?.type !== "er" || !claims.syllabus.length) return null;
  const header = reportHeader.exec(text), [code] = claims.syllabus;
  const opening = /\bPapers? \d{4}\s*\/\s*\d/i.test(text) &&
    (/^[ \t]*(?:General comments|Comentarios generales|Contents|Foreword)\b/im.test(text) || /\.{12}/.test(text) || /Question\s+Number\s+Key\b|Question\s+Question\s+Key\s+Key\b/i.test(text));
  if (!header && !opening) return null;
  if (!printed.syllabus.includes(code) && !header?.[1].includes(code)) return null;
  return { syllabus: [code], type: "er", paper: null, timezone: null,
    ...(header ? { session: header[2] === "June" ? "s" : "w", year: header[3].slice(-2) }
      : { session: claims.session, year: claims.year, series_evidence: "filename" }) };
}
// A few mark schemes were published with a placeholder in their code on every
// page: "0530/COMP", "CODE/21". The half that is printed and the cover's own
// "Paper 2" must be the filename's; the missing half is then the filename's too.
// Returns what is printed, or null.
function misprintedCode(text, printed, claims) {
  if (printed.type !== "ms" || printed.syllabus.length || claims?.type !== "ms" ||
    claims.syllabus.length !== 1 || !claims.paper) return null;
  const upper = text.toUpperCase(),
    codes = new Set([...upper.matchAll(/\b(?:\d{4}\/COMP|CODE\/\d{1,2})\b/g)].map((m) => m[0]));
  // Schemes of 2005–06 print "0520 Paper 1 (Listening)", without the paper's code.
  const bare = new Set([...upper.matchAll(/^[ \t]*(\d{4})\s+PAPER (\d{1,2})\b/gm)].map((m) => m[1] + " Paper " + Number(m[2])));
  if (!codes.size && bare.size === 1 && !claims.timezone && bare.has(claims.syllabus[0] + " Paper " + claims.paper)) return [...bare][0];
  const
    papers = new Set([...upper.matchAll(/^[ \t]*PAPER (\d{1,2})\b/gm)].map((m) => String(Number(m[1]))));
  if (codes.size !== 1 || papers.size !== 1 || !papers.has(claims.paper)) return null;
  const [code] = codes, [first, second] = code.split("/");
  const agrees = first === "CODE"
    ? JSON.stringify(component(second)) === JSON.stringify([claims.paper, claims.timezone])
    : first === claims.syllabus[0];
  return agrees ? code : null;
}
// Material that repeats its paper's cover, instructions included, under a
// heading of its own: "TEACHERS’ NOTES", "EXAMINER’S NOTES", "INSTRUCTIONS FOR
// TEACHERS/EXAMINERS"; "INSTRUCTIONS" to be given to the
// Examinations Officer or kept from candidates; "CANDIDATE CARD ONE", "Role Play Card One", "Speaking Assessment A" (the notes
// name a range, "Assessment A–J"); "SPECIMEN INSERT", "Sheet 1 of 4" (design
// papers answered on numbered sheets); "TAPESCRIPT", "… COMPREHENSION SCRIPT"; "ANSWER BOOKLET".
const headedRoles = [
  ["tn", /\b(?:TEACHER|EXAMINER)S?\s+NOTES\b|\bINSTRUCTIONS FOR (?:TEACHERS|EXAMINERS)\b/],
  ["ci", /^[ \t]*INSTRUCTIONS\b(?=[^]*(?:To be given to the Exam|any confidential information given\s+does not reach))/m],
  ["rp", /\bCANDIDATE CARDS?\b|\bRole[- ]Play Card\b(?!s)|\bROLE PLAY CARD\b|\bRole[- ]Play [A-Z]\b(?!\s*[–—-])|\bAssessment [A-Z]\b(?!\s*[–—-])/],
  ["in", /^[ \t]*SPECIMEN (?:READING BOOKLET )?INSERT\b|^[ \t]*(?:Specimen )?(?:Answer )?[Ss]heet \d+ of \d+\b/m],
  ["qr", /^[ \t]*(?:SPECIMEN (?:TRANSCRIPT|TAPESCRIPT)|TAPESCRIPT)\b|\bLISTENING COMPREHENSION SCRIPT\b/m],
  ["ab", /^[ \t]*ANSWER BOOKLET\b/m],
  // Enterprise's case study, whose cover is otherwise its paper's (0454_w19_in_11).
  ["in", /^[ \t]*CASE STUDY[ \t]*$/m],
];
const materialTypes = ["in", "qr", "rp", "ab", "tn", "ci", "pm", "eq", "notice"];
// Read only for a file not named as a question paper or mark scheme.
// Or where the cover says nothing else of what it is.
function headedRole(text, claims, printed) {
  if (printed.type && ["qp", "ms"].includes(claims?.type)) return null;
  const plain = text.replace(/[’'‘]/g, "");
  return headedRoles.find(([, heading]) => heading.test(plain))?.[0] ?? null;
}
// A cover with its code, series and length but no heading or instructions that
// say which document it is: the filename's question paper. Older ones print
// "INSTRUCTIONS TO CANDIDATES"; design papers of 2007–17 have no cover at all,
// their first sheet being questions.
const bareExam = (text, printed, claims) =>
  !printed.type && claims?.type === "qp" && Boolean(printed.paper && printed.session && printed.year) && printsExam(text) &&
  /\bINSTRUCTIONS TO CANDIDATES\b|\[\d{1,2}\]/.test(text) &&
  printed.syllabus.includes(claims.syllabus[0]) && printed.paper === claims.paper && printed.timezone === claims.timezone;
const questionSheet = (cover) => !parseFirstPage(cover).type && !/\bINSTRUCTIONS TO CANDIDATES\b/.test(cover);
// A question paper's cover has no heading of its own, only common instructions,
// which an unheaded insert may repeat. Its length or total mark is its own.
const printsExam = (text) => /\b\d+ HOURS?\b|\b\d+ MINUTES\b|\bTHE TOTAL MARK FOR THIS PAPER IS \d/.test(text.toUpperCase().replace(/\s+/g, " "));
// What is read as a document's cover. One without text (drawn in outlines, as
// some papers of 2025 are) or without its code is completed from the line at the
// foot of the pages after it, "© UCLES 2025 0680/11/O/N/25"; a report that opens
// with a page on how to use reports (from 2026) has its heading on the next.
// A page on the re-sit of June 2013 stands before its paper's own cover, and names
// the paper where that cover is another syllabus's.
// readPage(number): that page's text. Returns { cover, pages }, pages being how
// many pages come before the document itself. A multiple-choice paper without cover text
// stays unread: its cover is what says so.
const footer = /(\d{4})\/(\d{1,2})\/?(INSERT\/)?(M\/?J|O\/?N|F\/?M|N|J)\/?(\d\d)/g;
const series = { M: "May/June", J: "May/June", O: "October/November", N: "October/November", F: "February/March" };
export async function completeCover(cover, readPage) {
  const flat = cover.replace(/\s+/g, " ");
  if (/^\s*Principal examiner reports for teachers\b/i.test(flat) && !/Principal Examiner Report for Teachers/i.test(flat))
    return { cover: (await readPage(2).catch(() => "")) + "\n" + cover, pages: 2 };
  if (/\bDue to a security breach\b/.test(flat)) {
    const own = await readPage(2).catch(() => ""), [notice] = parseFirstPage(cover).syllabus,
      [code] = cover.match(/\b\d{4}\/\d{2}\b/) ?? [], [, date] = flat.match(/\bre-sit examination in (June 20\d{2})\b/) ?? [];
    const { syllabus, type } = parseFirstPage(own);
    if (!type) return { cover, pages: 1 };
    const other = code && date && ["qp", "in"].includes(type) && !syllabus.includes(notice);
    return { pages: 2, cover: other
      ? code + "\nMay/" + date + "\n" + own.replace(/\b\d{4}\/\d{2}\b/g, "").replace(/\b(?:May\/June|October\/November) 20\d{2}\b/g, "")
      : own };
  }
  // From 2025 IB sciences set a Paper 1A (multiple choice) and a Paper 1B (written).
  // Some 1B markschemes print "Paper 1" on the cover and the letter in the heading
  // over their instructions: "Subject Details: Physics HL Paper 1B Markscheme".
  if (/\bMarkscheme\b/.test(flat) && /\bPaper 1(?![\dABab])/.test(flat) && !cambridgeEvidence(cover)) {
    for (const number of [2, 3]) {
      const [, letter] = (await readPage(number).catch(() => "")).replace(/\s+/g, " ").match(/\bSubject Details: .{3,60}? Paper 1([AB])\b/) ?? [];
      if (letter) return { cover: cover.replace(/\bPaper 1(?![\dABab])/g, "Paper 1" + letter), pages: 1 };
    }
  }
  const blank = !hasText(cover);
  if (!blank && !(cambridgeEvidence(cover) && parseFirstPage(cover).type === "qp" && !/\d{4}\s*\/\s*\d/.test(cover))) return { cover, pages: 1 };
  const found = new Map(), pages = [];
  for (const number of [2, 3, 4]) {
    const text = await readPage(number).catch(() => null);
    if (text === null) break;
    pages.push(text);
    for (const [, code, paper, insert, month, year] of text.replace(/\s+/g, "").matchAll(footer))
      found.set([code, paper, insert ?? "", month[0], year].join(), { code, paper, insert, month: series[month[0]], year: "20" + year });
  }
  if (found.size !== 1) return { cover, pages: 1 };
  const [{ code, paper, insert, month, year }] = found.values();
  if (!blank) return { cover: cover + "\n" + code + "/" + paper, pages: 1 };
  const options = pages.join("\n").match(/^[ \t]*[A-D](?:[ \t]+\S|[ \t]*$)/gm)?.length ?? 0;
  if (!insert && options >= 8) return { cover, pages: 1 };
  return { cover: [cover, "© UCLES " + year, code + "/" + paper, month + " " + year, insert ? "INSERT" : "QUESTION PAPER"].join("\n").trim(), pages: 1 };
}
// The cover overrules the filename: where both say which document this is and
// differ, the cover's reading is the identity and the difference is recorded in
// validation.overruled. What the cover does not print is no such difference.
// A survey map prints no paper: its filename names it, and the paper's own questions
// confirm it when it is saved (survey-map.js, library-worker.js).
export function identifySurveyMap(filename, grid) {
  const claims = parseFileName(filename);
  if (claims?.type !== "in" || !claims.syllabus.length || !claims.session || !claims.year || !claims.paper) return null;
  return { kind: kinds.in, metadata: { ...claims, survey_map: { grid } }, filename_metadata: claims, evidence: "filename",
    validation: { state: "verified", issues: [] }, specimen: claims.session === "y" };
}
export function identifyDocument(filename, text) {
  if (!cambridgeEvidence(text)) {
    const report = identifySubjectReport(filename, text);
    if (report) return report;
    if (hasIbEvidence(text)) return identifyIbDocument(filename, text);
  }
  const printed = parseFirstPage(text),
    claims = parseFileName(filename),
    issues = [], overruled = [],
    misprint = misprintedCode(text, printed, claims);
  if (misprint)
    Object.assign(printed, { syllabus: [...claims.syllabus], paper: claims.paper, timezone: claims.timezone });
  // A numbered sheet that prints questions is the design paper, not its insert.
  if (/^[ \t]*Sheet \d+ of \d+\b/m.test(text) && bareExam(text, printed, claims)) printed.type = "qp";
  if (!printed.type || printed.type === "qp") printed.type = headedRole(text, claims, printed) ?? printed.type;
  if (bareExam(text, printed, claims)) printed.type = "qp";
  if (claims?.insert && printed.type === "in") printed.insert = claims.insert;
  const own = ownComponent(text, printed, claims);
  if (own) {
    [printed.paper, printed.timezone] = own;
    // The other syllabus's number is another: the paper is filed under this one alone.
    if (printed.syllabus.length > 1) printed.syllabus = [...claims.syllabus];
  }
  // A specimen that prints no year takes its filename's, naming the same paper.
  if (printed.session === "y" && !printed.year && printed.paper && claims?.session === "y" && claims.year &&
      printed.paper === claims.paper && printed.type === claims.type && printed.syllabus.includes(claims.syllabus[0]))
    Object.assign(printed, { year: claims.year, series_evidence: "filename" });
  const report = coverlessReport(text, printed, claims);
  if (report) Object.assign(printed, report);
  // One threshold sheet for two syllabi, "Syllabus 0580/0581": the filename's is its own.
  if (printed.type === "gt" && claims?.syllabus.length === 1 &&
      new RegExp("\\bSYLLABUS \\d{4}/" + claims.syllabus[0] + "\\b").test(text.toUpperCase().replace(/\s+/g, " ")))
    printed.syllabus = [...claims.syllabus];
  // A report names its syllabus in its heading, "0983 Information and
  // Communication Technology June 2024", and may print a sister syllabus's papers.
  if (printed.type === "er" && !report) {
    const [, heading, year] = /^[ \t]*(\d{4}) \D.* (20\d{2})[ \t]*$/m.exec(text) ?? [];
    if (heading && printed.syllabus.length !== 1) printed.syllabus = [heading];
    // "8779 First Language Afrikaans 2012": the series is the filename's, of that year.
    if (heading && !printed.session && claims?.type === "er" && claims.syllabus[0] === heading && claims.year === year.slice(-2))
      Object.assign(printed, { session: claims.session, year: claims.year, series_evidence: "filename" });
  }
  if (!report && !cambridgeEvidence(text))
    issues.push(
      "No Cambridge publisher or qualification evidence on the cover.",
    );
  for (const field of ["syllabus", "session", "year", "type"]) {
    if (
      !printed[field] ||
      (Array.isArray(printed[field]) && !printed[field].length)
    )
      issues.push("Missing printed " + field + ".");
  }
  if (["qp", "pm", "ci", "notice", "in", "qr", "tn", "rp", "ab"].includes(printed.type) && !printed.paper)
    issues.push("Missing or ambiguous printed component.");
  const flaw = correctFlaw(printed, text);
  // A cover shared by two syllabi ("0580/04 0581/04") names the filename's
  // code among its own; that code is the paper's primary syllabus.
  const shared =
    claims?.syllabus?.length === 1 &&
    printed.syllabus.length > 1 &&
    printed.syllabus.includes(claims.syllabus[0]) &&
    Boolean(printed.type) && !["er", "gt", "sy"].includes(printed.type);
  if (shared)
    printed.syllabus = [
      claims.syllabus[0],
      ...printed.syllabus.filter((code) => code !== claims.syllabus[0]).sort(),
    ];
  if (claims) {
    for (const [field, value] of Object.entries(claims)) {
      if (field === "syllabus" && shared) continue;
      // "0460_w09_qp_20": variant 0 is a paper without variants.
      if (field === "timezone" && value === "0" && !printed.timezone) continue;
      // Filenames call the materials of a paper by each other's names (teachers'
      // notes "in" or "ir"): between those the printed heading decides.
      if (field === "type" && materialTypes.includes(value) && materialTypes.includes(printed.type)) continue;
      if (
        value !== null &&
        JSON.stringify(value) !== "[]" &&
        JSON.stringify(value) !== JSON.stringify(printed[field])
      ) {
        // A report or threshold sheet serves its whole series, whatever paper the name adds.
        const series = ["er", "gt"].includes(printed.type) && ["paper", "timezone"].includes(field);
        const clear = series || (field === "type" && printed.type === "qp" ? printsExam(text) : printed[field]?.length);
        (clear ? overruled : issues).push("Filename " + field + " disagrees with the printed cover.");
      }
    }
  } else if (/^\d{4}_[smwy]\d{2}_/i.test(stem(filename)))
    (printed.type === "qp" && !printsExam(text) ? issues : overruled).push(
      "Unrecognised Cambridge filename structure; review its claims.",
    );
  return {
    kind: kinds[printed.type] ?? "other",
    metadata: printed,
    filename_metadata: claims,
    // misprint: the code as printed, where the filename completed it.
    validation: { state: issues.length ? "unverified" : "verified", issues, ...(overruled.length ? { overruled } : {}), ...(misprint ? { misprint } : {}), ...(flaw ? { flaw: flaw.why } : {}) },
    specimen: printed.session === "y",
  };
}
// IB question papers: only multiple choice (Paper 1 of the sciences), told by
// its printed instruction, and their markschemes (answer keys). Other IB
// documents are identified only.
function ibRoute(identity, cover) {
  const m = identity.metadata;
  if (identity.validation.state !== "verified")
    throw new Error("The filename and cover do not match.");
  if (isAnswerKey(m))
    return { path: "ib/scheme", profile_key: "ib-alpha-scheme", edition: [2000 + Number(m.year), 2000 + Number(m.year)], provisional_edition: true };
  // Written markschemes share the scheme route; the kernel reads their table.
  if (isWrittenMarkscheme(m))
    return { path: "ib/scheme", scheme: "written", profile_key: "ib-alpha-markscheme", edition: [2000 + Number(m.year), 2000 + Number(m.year)], provisional_edition: true };
  if (isMathsMarkscheme(m))
    return { path: "ib/scheme", scheme: "maths", ...(m.syllabus[0] === "MATHEMATICALSTUDIES" ? { subject: m.syllabus[0] } : {}), profile_key: "ib-alpha-maths-markscheme", edition: [2000 + Number(m.year), 2000 + Number(m.year)], provisional_edition: true };
  if (isTextMarkscheme(m))
    return { path: "ib/scheme", scheme: "text", subject: m.syllabus[0], timezone: m.timezone ?? null, profile_key: "ib-alpha-text-markscheme", edition: [2000 + Number(m.year), 2000 + Number(m.year)], provisional_edition: true };
  if (m.type !== "qp")
    throw new Error("Only IB question papers and markschemes can be extracted yet.");
  const year = 2000 + Number(m.year);
  // Translations (ib-identification.js): "… die Antwort aus, die Sie für die beste halten",
  // "… la réponse que vous estimez (qui vous semble) la meilleure", "… la respuesta
  // que considere más apropiada (adecuada)".
  if (/choose the answer you consider to be the best|die Antwort aus, die Sie für die beste halten|la réponse (?:que vous estimez|qui vous semble) la meilleure|la respuesta que considere más (?:apropiada|adecuada)/i.test(cover.replace(/\s+/g, " ")))
    return { path: "ib/mcq", profile_key: "ib-alpha-mcq", edition: [year, year], provisional_edition: true };
  return { path: "ib/written", subject: m.syllabus[0], subject_name: m.subject_name, paper: m.paper, profile_key: "ib-alpha-written", edition: [year, year], provisional_edition: true };
}
export function resolveRoute(
  filename,
  cover,
  { router_path = "auto", edition = null } = {},
) {
  const identity = identifyDocument(filename, cover),
    m = identity.metadata;
  if (identity.board === "IB") return ibRoute(identity, cover);
  if (identity.validation.state !== "verified")
    throw new Error("The filename and cover do not match.");
  // Examiner reports are read (capture only) through their own route.
  if (m.type === "er")
    return { path: "cambridge/report", profile_key: "cambridge-alpha-report", edition: [2000 + Number(m.year), 2000 + Number(m.year)], provisional_edition: true };
  if (!["qp", "ms"].includes(m.type))
    throw new Error("Expected a question paper or mark scheme.");
  // Specimens import like any paper, filed under their first examination year.
  if (m.session === "y" && !m.year)
    throw new Error("The specimen cover gives no examination year.");
  if (m.type === "qp" && questionSheet(cover))
    throw new Error("This paper has no cover: its first sheet is already questions, which Peep cannot read yet.");
  let profile = null;
  if (
    /\bCambridge\s+IGCSE\b/i.test(cover) &&
    m.syllabus.length === 1 &&
    m.syllabus[0] === "0654" &&
    m.type === "qp" &&
    m.year === "25" &&
    m.session === "m"
  ) {
    const registered = {
      1: ["mcq", "mcq", /Multiple Choice\s*(?:\(Core\)|Core)/i],
      2: ["mcq", "mcq", /Multiple Choice\s*(?:\(Extended\)|Extended)/i],
      3: ["theory", "written", /Theory\s*\(Core\)/i],
      4: ["theory", "written", /Theory\s*\(Extended\)/i],
      6: ["alternative-practical", "written", /Alternative to Practical/i],
    }[m.paper];
    if (
      registered &&
      cover
        .split(/\r?\n/)
        .some((line) =>
          new RegExp(
            "^Paper\\s+" + m.paper + "\\s+" + registered[2].source + "$",
            "i",
          ).test(line.trim()),
        )
    ) {
      profile = {
        key: "cambridge-igcse-0654-2025-" + registered[0],
        extractor: registered[1],
        edition: [2025, 2027],
      };
    }
  }
  const path =
    router_path === "auto"
      ? m.type === "ms"
        ? "cambridge/scheme"
        : cover.toUpperCase().includes("MULTIPLE CHOICE")
          ? "cambridge/mcq"
          : "cambridge/written"
      : router_path;
  if (
    !["cambridge/mcq", "cambridge/written", "cambridge/scheme"].includes(path)
  )
    throw new Error(
      "Unknown router path. Use auto, cambridge/mcq, cambridge/written or cambridge/scheme.",
    );
  if (
    edition !== null &&
    (!Array.isArray(edition) ||
      edition.length !== 2 ||
      !edition.every(Number.isInteger) ||
      edition[0] > edition[1])
  )
    throw new Error("Supply the first and last syllabus exam years.");
  const year = 2000 + Number(m.year);
  return {
    path,
    profile_key:
      profile && path.endsWith(profile.extractor)
        ? profile.key
        : "cambridge-alpha-" + path.split("/").at(-1),
    edition: edition ?? profile?.edition ?? [year, year],
    provisional_edition: edition === null && !profile,
  };
}
