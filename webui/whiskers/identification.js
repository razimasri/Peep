// Faithful port of identification.py, routing.py and kernel.resolve_route at 1ba451e.
import { isAnswerKey } from "./boards/ib/scheme.js";
import { isWrittenMarkscheme } from "./boards/ib/markscheme.js";
import { isMathsMarkscheme, isTextMarkscheme } from "./boards/ib/maths-markscheme.js";
import { hasIbEvidence, identifyIbDocument } from "./ib-identification.js";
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
};
// Printed Cambridge types kept unextracted as material of exactly one paper.
export const cambridgeMaterialTypes = Object.freeze(["in", "qr"]);
// Filename roles of Cambridge recordings: no printed identity, so the filename
// is a claim to confirm, never verification.
export const cambridgeRecordingTypes = Object.freeze(["sf", "su"]);
const aliases = { pre: "pm", spm: "pm", sp: "qp", sm: "ms", ir: "ci", ts: "qr" };
const roles = "qp|ms|er|gt|ci|eq|pm|pre|spm|sp|sm|ir|sy|in|qr|ts|sf|su";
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
  const name = stem(filename)
    .toLowerCase()
    .replace(/\s+\(\d+\)$/, "");
  const head = name.match(/^(\d{4})_([smwy])(\d{2})_(.+)$/);
  if (head) {
    const notice = head[4].endsWith("_notice"),
      tail = notice ? head[4].slice(0, -7) : head[4];
    const conventional = tail.match(
      new RegExp("^(" + roles + ")(?:_(\\d{1,2}))?$"),
    );
    const alternate = tail.match(new RegExp("^(\\d)_(\\d)_(" + roles + ")$"));
    if (!conventional && !alternate) return null;
    const rawRole = conventional ? conventional[1] : alternate[3],
      type = aliases[rawRole] ?? rawRole;
    let [paper, timezone] = conventional
      ? component(conventional[2])
      : [alternate[1], alternate[2]];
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
    : /pre[-_ ]?release/.test(name)
      ? "pm"
      : /mark[-_ ]?scheme/.test(name)
        ? "ms"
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
    ["pm", /^(?:SPECIMEN\s+|INSTRUCTIONS\s*\()?PRE[- ]?RELEASE MATERIAL\b/],
    ["ci", /^(?:SPECIMEN\s+)?(?:SPECIAL\s+)?CONFIDENTIAL INSTRUCTIONS\b/],
    ["gt", /^GRADE THRESHOLDS?\b/],
    ["er", /^(?:PRINCIPAL )?EXAMINER(?:S|’S|'S)? REPORT\b/],
    ["ms", /^(?:SPECIMEN\s+)?MARK(?:ING)?\s*SCHEME\b/],
  ];
  for (const line of upper.split(/\r?\n/)) {
    const found = headings
      .filter(([, pattern]) => pattern.test(line.replace(/^[ \t]*/, "")))
      .map(([type]) => type)
      .sort();
    if (found.length) {
      result.type = found[0];
      break;
    }
  }
  if (!result.type) {
    if (
      /\bSYLLABUS\b/.test(flat) &&
      !codes.length &&
      flat.includes("FOR EXAMINATION")
    )
      result.type = "sy";
    // A listening transcript repeats its paper's cover under its own heading, in
    // capitals at the start of a line (pdf.js may join the duration onto it).
    else if (/^[ \t]*TRANSCRIPT\b/m.test(text)) result.type = "qr";
    // An insert or resource booklet repeats its paper's cover, instructions
    // included. Its own heading is in capitals ("INSERT", "READING BOOKLET
    // INSERT", "INSTRUCTIONS (Resource Booklet)"); a question paper lists
    // "Insert (enclosed)" among its materials in lower case. The printed code
    // is the paper's own (0538/01), with no insert marker. pdf.js may join the
    // printed duration before it ("1 hour 30 minutes INSERT").
    else if (
      /^[ \t]*(?:(?:\d+ hours?[ \t]+)?(?:\d+ minutes[ \t]+)?(?:READING BOOKLET )?INSERT\b|RESOURCE BOOKLET\b|INSTRUCTIONS \(Resource Booklet\))/m.test(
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
  if (/\bSPECIMEN\b/.test(flat)) {
    result.session = "y";
    const year = flat.match(
      /\bFOR EXAMINATION(?:S)?\s+(?:FROM\s+|IN\s+)?(20\d{2})\b/,
    );
    if (year) result.year = year[1].slice(-2);
  } else {
    const date = flat.match(
      /\b(FEBRUARY(?:\s*\/\s*MARCH)?|MARCH|MAY(?:\s*\/\s*JUNE)?|JUNE|OCTOBER(?:\s*\/\s*NOVEMBER)?|NOVEMBER)\s+(?:SESSION\s+)?(20\d{2})\b/,
    );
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
      const window = flat.match(/\b(?:0?1 MARCH\s*[–—-]\s*30 APRIL|MARCH\s*\/\s*APRIL) (20\d{2})\b/);
      if (window) Object.assign(result, { session: "s", year: window[1].slice(-2) });
    }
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
// Cambridge papers of 2008–09 with two variants open with a "Location Entry
// Codes" notice explaining them (0580_w08_qp_02); the printed cover follows.
export const isVariantNotice = (text) =>
  /Location Entry Codes/.test(text) && /variant Question Paper/.test(text.replace(/\s+/g, " "));
const cambridgeEvidence = (text) =>
  /\bCAMBRIDGE\b|\bUCLES\b|\bCIE\b|INTERNATIONAL GCSE/.test(text.toUpperCase()) ||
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
  if ((printed.type && !isVariantNotice(text)) || claims?.type !== "er" || !claims.syllabus.length) return null;
  const header = reportHeader.exec(text), [code] = claims.syllabus;
  const opening = /\bPapers? \d{4}\s*\/\s*\d/i.test(text) &&
    (/^[ \t]*(?:General comments|Contents|Foreword)\b/im.test(text) || /\.{12}/.test(text) || /Question\s+Number\s+Key\b/i.test(text));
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
    codes = new Set([...upper.matchAll(/\b(?:\d{4}\/COMP|CODE\/\d{1,2})\b/g)].map((m) => m[0])),
    papers = new Set([...upper.matchAll(/^[ \t]*PAPER (\d{1,2})\b/gm)].map((m) => String(Number(m[1]))));
  if (codes.size !== 1 || papers.size !== 1 || !papers.has(claims.paper)) return null;
  const [code] = codes, [first, second] = code.split("/");
  const agrees = first === "CODE"
    ? JSON.stringify(component(second)) === JSON.stringify([claims.paper, claims.timezone])
    : first === claims.syllabus[0];
  return agrees ? code : null;
}
export function identifyDocument(filename, text) {
  if (!cambridgeEvidence(text) && hasIbEvidence(text))
    return identifyIbDocument(filename, text);
  const printed = parseFirstPage(text),
    claims = parseFileName(filename),
    issues = [],
    misprint = misprintedCode(text, printed, claims);
  if (misprint)
    Object.assign(printed, { syllabus: [...claims.syllabus], paper: claims.paper, timezone: claims.timezone });
  const report = coverlessReport(text, printed, claims);
  if (report) Object.assign(printed, report);
  // One threshold sheet for two syllabi, "Syllabus 0580/0581": the filename's is its own.
  if (printed.type === "gt" && claims?.syllabus.length === 1 &&
      new RegExp("\\bSYLLABUS \\d{4}/" + claims.syllabus[0] + "\\b").test(text.toUpperCase().replace(/\s+/g, " ")))
    printed.syllabus = [...claims.syllabus];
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
  if (["qp", "pm", "ci", "notice", "in", "qr"].includes(printed.type) && !printed.paper)
    issues.push("Missing or ambiguous printed component.");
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
      if (
        value !== null &&
        JSON.stringify(value) !== "[]" &&
        JSON.stringify(value) !== JSON.stringify(printed[field])
      )
        issues.push("Filename " + field + " disagrees with the printed cover.");
    }
  } else if (/^\d{4}_[smwy]\d{2}_/i.test(stem(filename)))
    issues.push(
      "Unrecognised Cambridge filename structure; review its claims.",
    );
  return {
    kind: kinds[printed.type] ?? "other",
    metadata: printed,
    filename_metadata: claims,
    // misprint: the code as printed, where the filename completed it.
    validation: { state: issues.length ? "unverified" : "verified", issues, ...(misprint ? { misprint } : {}) },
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
