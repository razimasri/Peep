import { cambridgeEvidence, cambridgeMaterialTypes, cambridgeRecordingTypes, completeCover, identifyDocument, identifySurveyMap, isVariantNotice, parseFileName, resolveRoute } from "./identification.js";
import { probeMp3 } from "./media.js";
import { gridLines, isMapNotice, isMapSheet } from "./survey-map.js";
import { components } from "./versions.js";
import { ibSourcePath, isIbLicencePage, mypSubjects, paperVariant, parseIbRecordingName, subjects as ibSubjects } from "./ib-identification.js";
import { isReportTitlePage, parseReportCover } from "./boards/ib/report-cover.js";
import { bundledPapers } from "./bundled-papers.js";
import { boardIdentification } from "./board-identification.js";
import { hasText } from "./picture-only.js";

export function checkBasename(filename) {
  if (
    !filename ||
    [".", ".."].includes(filename) ||
    /[/\\:\0]/.test(filename)
  ) {
    throw new Error("Submit a source basename, not a filesystem path.");
  }
}
// The repository files originals by qualification. An unknown qualification
// keeps the original IGCSE folder, where every Cambridge paper was once filed,
// unless its code tells: 8xxx and 9xxx syllabuses are AS and A Level (a mark
// scheme or threshold sheet of one the syllabus index lacks: 8670).
const QUALIFICATION_FOLDERS = { IGCSE: "IGCSE", AS_A_LEVEL: "A-Level", O_LEVEL: "O-Level" };
// A stored path is valid under any qualification folder: banks keep originals
// filed before the split, and ones a later reorganisation moved.
export function isSourcePath(path, metadata) {
  return Object.keys(QUALIFICATION_FOLDERS).some((name) => path === sourcePath(metadata, name));
}
const codeFolder = (code) => /^[89]\d{3}$/.test(code) ? "A-Level" : "IGCSE";
// Where an original filed under IGCSE by mistake belongs, or null.
export function refiledPath(path) {
  const [, code] = /^Cambridge\/IGCSE\/(\d{4})(?:\+\d{4})*\//.exec(path) ?? [];
  return code && codeFolder(code) !== "IGCSE" ? path.replace("/IGCSE/", "/" + codeFolder(code) + "/") : null;
}
export function sourcePath(metadata, qualification, extension = ".pdf") {
  // IB sessions are "may" and "nov"; Cambridge's are single letters.
  if (["may", "nov"].includes(metadata.session)) return ibSourcePath(metadata, extension);
  const codes = [...new Set(metadata.syllabus)].sort();
  // Each original of a paper shared by two syllabi keeps its own name (its
  // filename's syllabus leads the list) in their shared folder.
  const name =
    (["qp", "ms"].includes(metadata.type) ? metadata.syllabus[0] : codes[0]) +
    "_" +
    metadata.session +
    metadata.year +
    "_" +
    (metadata.insert ? "i" + metadata.insert : metadata.type) +
    (metadata.paper ? "_" + metadata.paper + (metadata.timezone ?? "") : "") +
    extension;
  const parts = [
    "Cambridge",
    QUALIFICATION_FOLDERS[qualification] ?? codeFolder(codes[0]),
    codes.join("+"),
    String(2000 + Number(metadata.year)),
    name,
  ];
  if (
    parts.some(
      (part) => !part || [".", ".."].includes(part) || /[/\\:]/.test(part),
    )
  )
    throw new Error("Invalid source repository identity.");
  return parts.join("/");
}

// Where a syllabus's PDF is filed: beside its papers, by the first year its
// edition is examined, which stays the same when a last year becomes known. It
// keeps its publisher's name; another PDF of that name there gets a folder named
// by its digest. edition: { board, code, qualification, first }.
const safePart = (part) => String(part).replace(/[/\\:\0]/g, "_");
export function syllabusFolder({ board, code, qualification, first }) {
  const subject = board === "Cambridge" ? [board, QUALIFICATION_FOLDERS[qualification] ?? codeFolder(code), code] : [board === "IB" ? "IBO" : board, code];
  const folder = [...subject, "Syllabus", first].map(safePart);
  if (folder.some((part) => !part || [".", ".."].includes(part))) throw new Error("Invalid syllabus repository identity.");
  return folder.join("/");
}
export function syllabusPaths({ filename, sha256 }, edition) {
  const folder = syllabusFolder(edition), name = safePart(filename);
  checkBasename(name);
  return [`${folder}/${name}`, `${folder}/${sha256.slice(0, 8)}/${name}`];
}

export async function digest(data) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", data)),
    (byte) => byte.toString(16).padStart(2, "0"),
  ).join("");
}

// The catalogue's reference for any board: Cambridge from its syllabus index; IB
// as the Middle Years Programme for its on-screen examination codes, otherwise
// the Diploma Programme, with subjects named in IB identification; other boards
// from board_syllabi.json (boards by board then code). That file also maps board
// spellings to keys (aliases) and gives every qualification code its label and
// stage, so a new board or qualification is a data change. Kept out of
// inspection, whose Cambridge-only reference chooses repository paths.
const named = (subjects) => Object.fromEntries(Object.entries(subjects).map(([name, code]) => [code, name]));
const ibSubjectNames = named(ibSubjects), mypSubjectNames = named(mypSubjects);
function boardReference([board, code, ...rest], index, references) {
  if (!code) return {};
  if (board === "Cambridge") return syllabusReference([board, code, ...rest], index);
  if (board === "IB") {
    const myp = mypSubjectNames[code], name = myp ?? ibSubjectNames[code];
    return { qualification: myp ? "IB_MYP" : "IB_DP", ...(name && { subject: name[0].toUpperCase() + name.slice(1) }) };
  }
  const record = references.boards?.[board]?.[code];
  return record ? { subject: record.subject, qualification: record.qualification } : {};
}
export function catalogueReference(placement, index, references = {}) {
  const board = references.aliases?.[placement[0]] ?? placement[0];
  const reference = boardReference([board, ...placement.slice(1)], index, references);
  const qualification = references.qualifications?.[reference.qualification];
  if (!Object.keys(reference).length) return reference;
  return { ...reference, board, ...(qualification && { qualification_label: qualification.label, stage: qualification.stage }) };
}

export function syllabusReference(placement, index) {
  const [board, code, year, session, paper, variant] = placement;
  const record = board === "Cambridge" ? index[code] : null;
  if (!record) return {};
  const info = { subject: record.subject, qualification: record.qualification };
  if (record.typography_default) info.typography = record.typography_default;
  if (!year || session === "y") return info;
  for (const edition of record.editions ?? []) {
    if (
      edition.exam_year_from > year ||
      edition.exam_year_to < year ||
      edition.components_status !== "verified_assessment_overview"
    )
      continue;
    Object.assign(info, {
      edition: edition.edition_id,
      source: edition.source,
    });
    if (paper) {
      const found = edition.components.find((c) => c.number === paper);
      if (found) info.component = found;
      else
        info.advisory =
          "Check paper " +
          paper +
          ": not listed in the " +
          edition.edition_id +
          " assessment overview.";
    }
    break;
  }
  const series = { s: "june", w: "november", m: "march" }[session];
  for (const observation of record.timetable_observations ?? []) {
    const value = observation.component_code.replace(/^0/, "");
    if (
      observation.exam_year === year &&
      observation.series === series &&
      paper &&
      value[0] === paper &&
      (value.slice(1) || null) === (variant || null)
    ) {
      (info.timetable ??= []).push(observation);
    }
  }
  return info;
}

// A recording prints nothing: a strict Cambridge filename (0510_m24_sf_22), or the
// reference IB names its own by, names the paper it claims, and stays unverified
// until it is confirmed.
function identifyRecording(result, filename, media, syllabusIndex) {
  const ib = parseIbRecordingName(filename), board = ib ? "IB" : "Cambridge";
  const claims = ib ?? parseFileName(filename);
  const named = claims && cambridgeRecordingTypes.includes(claims.type) && claims.syllabus.length === 1 &&
    claims.year && claims.paper;
  const issue = named
    ? "A recording prints no identity; only its filename names the paper. Confirm it before keeping it."
    : "The filename does not name the paper this recording belongs to.";
  const recording = {
    ...result, kind: "resource", media_type: "audio/mpeg", ...(ib && { board }),
    media: { ...media, prober: "whiskers-js/media", prober_version: components.media_probe.version },
    identification_components: { ...boardIdentification[board] ?? { metadata: 1 } },
    identification_engine: "whiskers-js",
    metadata: claims, filename_metadata: claims, evidence: named ? "filename" : null,
    validation: { state: "unverified", issues: [issue] }, issue,
  };
  if (named) {
    recording.series = [board, claims.syllabus[0], 2000 + Number(claims.year), claims.session];
    recording.paper = [...recording.series, claims.paper, claims.timezone ?? ""];
    const reference = syllabusReference(recording.paper, syllabusIndex);
    if (Object.keys(reference).length) recording.syllabus_reference = reference;
    recording.capability.reason = "Recording for its paper, named by its filename only; it is kept once you confirm it.";
  }
  return recording;
}

const noticeWords = /for copyright reasons[^.]{0,120}\bnot\s+(?:been\s+)?(?:available|included|reproduced)|\bDue to a security breach\b|\bmark scheme was unavailable at the time\b|\bSpecimen material notice\b[^]*\bavailable shortly\b|\bspecimen paper has not been produced\b|\bThis report is not currently available\b/i;
export async function inspectDocument(
  data,
  filename,
  { readCover, readDecodedCover, picturePages, openPages, syllabusIndex = {}, mediaType = () => null },
  { router_path = "auto" } = {},
) {
  checkBasename(filename);
  const result = {
    sha256: await digest(data),
    kind: "other",
    media_type: "application/octet-stream",
    capability: { state: "unsupported" },
    extraction: { state: "not_attempted" },
  };
  // A PDF saved under an archive's name is a PDF.
  const isPdf = new TextDecoder().decode(data.subarray(0, 5)) === "%PDF-";
  if (/\.zip$/i.test(filename) && !isPdf)
    return { ...result, kind: "archive", media_type: "application/zip" };
  if (
    !/\.pdf$/i.test(filename) &&
    !isPdf
  ) {
    const media = /\.mp3$/i.test(filename) ? probeMp3(data) : null;
    if (media) return identifyRecording(result, filename, media, syllabusIndex);
    return {
      ...result,
      kind: "resource",
      media_type: mediaType(filename) ?? "application/octet-stream",
    };
  }
  const identify = async (read) => {
    let cover = await read(data, 1);
    // IB question papers carry a licence notice before the printed cover.
    if (isIbLicencePage(cover)) cover += "\n" + (await read(data, 2));
    // Both variants of the paper follow the notice, each with its own cover. An
    // examiner report opening with it (0450_s07_er) is one report on both.
    const variants = !isIbLicencePage(cover) && isVariantNotice(cover) && parseFileName(filename)?.type !== "er";
    if (variants) cover = await read(data, 2);
    else if (!isIbLicencePage(cover)) ({ cover } = await completeCover(cover, (number) => read(data, number)));
    // A subject report's title page: its heading runs above the page behind it.
    if (isReportTitlePage(cover)) {
      const both = cover + "\n" + (await read(data, 2).catch(() => ""));
      if (parseReportCover(both)) cover = both;
    }
    return { cover, variants, identity: identifyDocument(filename, cover) };
  };
  // A damaged file that extraction's own reader still opens is no loss.
  let found = await identify(readCover).catch(async (error) => {
    if (!readDecodedCover) throw error;
    return identify(readDecodedCover).catch(() => { throw error; });
  });
  // PDF.js breaks some printed words ("H I g HE r l E v E l", "PAPE r 1") that
  // extraction's own reading of the page keeps: a cover not recognised is read
  // again that way, and only a verified reading replaces the first.
  if (found.identity.validation.state !== "verified" && readDecodedCover) {
    const again = await identify(readDecodedCover).catch(() => null);
    if (again?.identity.validation.state === "verified") found = again;
  }
  // A survey map prints no paper, only its own grid.
  if (found.identity.validation.state !== "verified" && readDecodedCover && !cambridgeEvidence(found.cover)) {
    const first = await readDecodedCover(data, 1).catch(() => "");
    if (isMapSheet(first)) {
      const pages = [first];
      if (isMapNotice(first)) for (const number of [2, 3]) pages.push(await readDecodedCover(data, number).catch(() => ""));
      const identity = identifySurveyMap(filename, gridLines(pages.join("\n")));
      if (identity) found = { ...found, identity };
    }
  }
  const { cover, variants } = found;
  Object.assign(result, found.identity, {
    media_type: "application/pdf",
  });
  // "For copyright reasons the survey map accompanying this question paper is
  // not available": one short page in place of the document. A second page, which
  // may be the map as a picture, opens; a missing one does not.
  // So are a paper withheld for a security breach, a mark scheme missing from its
  // CD-ROM, and a specimen or report "not currently available".
  if (cover.length < 800 && noticeWords.test(cover.replace(/\s+/g, " ")) &&
      await readDecodedCover?.(data, 2).then(() => false, () => true)) result.notice_only = true;
  const board = result.board ?? "Cambridge";
  // These revisions identify the port itself, never pretend Python parity.
  result.identification_components = { ...(boardIdentification[board] ?? { metadata: 1 }) };
  result.identification_engine = "whiskers-js";
  // Several papers in one file, each behind its own cover: known by a notice or a
  // cover for them all, or, where the first paper's cover opens a session's
  // schemes to 2004, only by the covers after it.
  if (openPages && (variants || (board === "Cambridge" && result.kind === "mark_scheme" &&
      (!result.metadata.paper || result.validation.state !== "verified" || /SYLLABUS\/COMPONENT:/.test(cover))))) {
    const pages = await openPages(data);
    try { if (bundledPapers(pages.texts)) result.bundle = true; } finally { pages.close(); }
  }
  if (result.validation.state !== "verified") {
    // No text on the cover: is there any inside, or is the file only pictures?
    if (!hasText(cover)) {
      result.cover_unread = true;
      const pages = await picturePages?.(data);
      if (pages) result.picture_pages = pages;
    }
    result.issue =
      result.validation.issues.join(" ") +
      " You can keep the source in the catalogue for reference.";
    return result;
  }
  const m = result.metadata;
  if (board === "IB") result.repository_path = ibSourcePath(m);
  else if (cover.toUpperCase().includes("IGCSE") && m.year) {
    result.repository_path = sourcePath(m);
  }
  // A paper shared by two syllabi is placed under its filename's (primary) one.
  if ((m.syllabus.length === 1 || result.filename_metadata?.syllabus?.[0] === m.syllabus[0]) && m.year) {
    result.series = [
      board,
      m.syllabus[0],
      2000 + Number(m.year),
      m.session,
    ];
    // A translation (IB) is a sibling of its original: its key adds the language.
    if (m.paper) result.paper = [...result.series, m.paper, board === "IB" ? paperVariant(m) : m.timezone ?? "", ...(m.language ? [m.language] : [])];
    const reference = syllabusReference(
      result.paper ?? result.series,
      syllabusIndex,
    );
    if (Object.keys(reference).length) result.syllabus_reference = reference;
    // Theory of knowledge, the arts: subjects the library may know from reports alone.
    else if (board === "IB" && result.kind === "examiner_report") result.syllabus_reference = { subject: m.subject_name, qualification: "IBDP" };
  }
  if (result.bundle) delete result.paper;
  if (variants) {
    // Its cover names the first variant only; the file is not that paper alone.
    delete result.paper;
    result.capability.reason =
      "This file holds both variants of the paper, and its covers do not say which is which; it is kept, not extracted.";
  } else if (board === "IB" && result.kind === "examiner_report") {
    result.capability.reason = "Subject report for its session: its grade boundaries and comments are read.";
  } else if (board === "IB" && result.kind === "pre_release_material") {
    result.capability.reason = "Source material for its paper; it is kept, not extracted.";
  } else if (board === "Cambridge" && cambridgeMaterialTypes.includes(result.metadata?.type)) {
    result.capability.reason = result.metadata.survey_map ? "Survey map for its paper; it is kept once its grid fits the paper's questions." : ({ in: "Insert", qr: "Transcript", rp: "Candidate's card", ab: "Answer booklet" })[result.metadata.type] + " for its paper; it is kept, not extracted.";
  } else if (board === "IB" && !["question_paper", "mark_scheme"].includes(result.kind)) {
    result.capability.reason =
      result.kind === "resource" ? "Booklet for its paper; it is kept, not extracted."
        : "IB documents are identified only; extraction is not available yet.";
  } else if (
    ["question_paper", "mark_scheme"].includes(result.kind) &&
    result.paper
  ) {
    try {
      const route = resolveRoute(filename, cover, {
        router_path: result.kind === "mark_scheme" ? "auto" : router_path,
      });
      result.route = route.path;
      result.capability = { state: "candidate", route: route.path };
    } catch (error) {
      result.capability.reason = error.message;
    }
  }
  return result;
}
