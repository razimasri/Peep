// Shared document eligibility and review. Publication still rechecks the live library.
import { isPaperMaterial } from "./whiskers/identification.js";
import { paperKey, seriesKey } from "./ui.js";
import { hasPapers, levelPapers } from "./whiskers/served-papers.js";
import { failureReason, openingReason, waitingReason, waitingText } from "./waiting-reasons.js";

// Documents that serve a whole series. An IB subject report is both.
const seriesKinds = ["examiner_report", "grade_threshold"];

const originKey = (origin) => JSON.stringify([origin.source_path, origin.container_sha256 ?? null, origin.member_path ?? "", origin.original_filename]);

function catalogueRecord({ file, classification, sha256, path, origins = [], containers = [] }) {
  return {
    file, sha256, name: file.name, kind: classification.kind,
    intake_path: containers.length ? undefined : path, repository_path: classification.repository_path,
    media_type: classification.media_type, identification: classification, origins,
    papers: classification.paper ? [paperKey(classification.paper)] : [],
    series: classification.series ? [seriesKey(classification.series)] : [],
  };
}

// The other original of a paper already in the library whose cover two syllabi
// share (0581_s04_qp_4 beside 0580_s04_qp_4): kept as another source of it.
function sharedOriginal(item, bank) {
  const c = item.classification;
  return !item.provenanceOnly && c?.kind === "question_paper" && c.validation?.state === "verified" &&
    c.metadata?.syllabus?.length > 1 && Boolean(c.paper) && bank.keys.has(paperKey(c.paper)) && !alreadyHasSource(item, bank);
}

function alreadyHasSource(item, bank) {
  if (item.provenanceOnly) return false;
  // One recording can serve several papers (variants 11, 12 and 13): it is
  // kept once and linked to each paper that a file of it names.
  if (recordingClaim(item) && bank.originals.get(item.sha256)?.papers.includes(paperKey(item.classification.paper)) === false) return false;
  return bank.hashes.has(item.sha256) && !(item.classification.route && bank.reusable.has(item.sha256));
}

function supportedPaper(item) {
  const c = item.classification;
  return c?.identification_engine === "whiskers-js" && c.kind === "question_paper" &&
    c.validation?.state === "verified" && c.paper && ["cambridge/mcq", "cambridge/written", "ib/mcq", "ib/written"].includes(c.route) &&
    !item.containers?.length && !item.provenanceOnly && !item.scheme;
}
// A verified standalone mark scheme imports as a source of its question
// paper once that paper is in the library.
function supportedScheme(item) {
  const c = item.classification;
  return c?.identification_engine === "whiskers-js" && c.kind === "mark_scheme" && ["cambridge/scheme", "ib/scheme"].includes(c.route) &&
    c.validation?.state === "verified" && c.paper && !item.containers?.length && !item.provenanceOnly;
}
// Verified source material (case studies, pre-release material, inserts, resource
// booklets, transcripts, confidential instructions) is kept unextracted, linked by
// identity to its paper whether or not that is imported. A Cambridge examiner report or grade
// threshold sheet, and an IB subject report, serves its series (schema/grade-thresholds.md).
function supportedMaterial(item) {
  const c = item.classification;
  const cambridge = (c?.board ?? "Cambridge") === "Cambridge";
  const threshold = (cambridge ? seriesKinds.includes(c?.kind) : c?.kind === "examiner_report") && c.series?.length === 4;
  const material = isPaperMaterial(c?.kind, c?.metadata?.type);
  return c?.identification_engine === "whiskers-js" && ((material && c.validation?.state === "verified" && c.paper) ||
    (threshold && c.validation?.state === "verified") || confirmedRecording(item)) &&
    !item.containers?.length && !item.provenanceOnly;
}
// A recording prints no identity; its strict filename names the paper it
// claims (whiskers/catalogue.js). It is kept only once a person confirms that
// claim for this file, and never while another recording claims the paper.
function recordingClaim(item) {
  const c = item.classification;
  return c?.identification_engine === "whiskers-js" && c.kind === "resource" && c.media_type === "audio/mpeg" &&
    c.evidence === "filename" && c.paper && !item.containers?.length && !item.provenanceOnly;
}
const confirmedRecording = (item) => recordingClaim(item) && !item.rival &&
  (item.confirmed ?? item.record?.confirmed)?.paper === paperKey(item.classification.paper);

const schemeWaits = { reason: "A mark scheme whose question paper is not in the library.", help: "Add that question paper; the scheme then imports by itself." };
const levelSchemeWaits = { reason: "A mark scheme of an HL and an SL paper that are not both in the library.", help: "Add those question papers; the scheme then imports by itself." };
const waitsForPaper = (item) => levelPapers(item.classification?.paper).length ? levelSchemeWaits : schemeWaits;
// Why a file stays in the import folder: { reason, help }, or null.
function waitsFor(item) {
  if (item.record?.failure) return failureReason(item.record.failure);
  if (item.record?.error || !item.classification) return item.message ? openingReason(item.record?.error ?? item.message) : null;
  if (item.conflict) return { reason: "Several files here are the same paper.", help: "Import the copy you want; the others can go." };
  if (item.duplicate) return item.stored || item.message?.startsWith("Already") ? { reason: "The library or this folder already has the same file.", help: "Nothing to import. You can remove this copy." }
    : { reason: "The library already has this paper from a different file.", help: "Compare the two. If the library's is right, you can remove this one." };
  if (item.waiting) return waitsForPaper(item);
  if (item.awaiting) return { reason: "A recording named by its filename only.", help: "Confirm that it belongs to that paper. Hosted also confirms clear matches itself." };
  return item.unsupported ? waitingReason(item.classification) : null;
}

function category(item) {
  if (item.include) return "ready";
  if (item.awaiting) return "confirm";
  if (item.waiting) return "waiting";
  if (!item.classification || item.record?.failure || item.conflict || item.excluded || item.classification.readable === false) return "attention";
  if (item.duplicate) return "duplicate";
  if (item.unsupported) return "unsupported";
  return "attention";
}

// "0510 · m24 · paper 22 · 53:51": what the filename claims, for a person to confirm.
function recordingSummary(c) {
  const [, code, year, series, component, variant] = c.paper;
  const ms = c.media?.duration_ms;
  const length = ms == null ? "length unknown" : `${Math.floor(ms / 60000)}:${String(Math.round(ms / 1000) % 60).padStart(2, "0")}`;
  return `Filename claims ${code} · ${series}${String(year).slice(-2)} · paper ${component}${variant} · ${length}. Confirm only if this recording belongs to that paper.`;
}

// Copies are the same bytes; of a recording, for the same paper.
const copyKey = (item) => item.sha256 + (recordingClaim(item) ? paperKey(item.classification.paper) : "");

function prepareReview(eligible, previous, defaultScheme, bank, paged) {
  const preferredOriginals = new Map();
  for (const item of eligible) {
    if (!item.classification) continue;
    const prior = preferredOriginals.get(copyKey(item));
    if (!prior || (prior.classification.issue && !item.classification.issue)
        || (!prior.classification.route && item.classification.route)) preferredOriginals.set(copyKey(item), item);
  }
  for (const item of eligible) {
    if (!item.classification) continue;
    const preferred = preferredOriginals.get(copyKey(item));
    if (preferred === item) continue;
    preferred.origins = [...new Map([...preferred.origins, ...item.origins].map((origin) => [originKey(origin), origin])).values()];
    preferred.containers = [...new Set([...(preferred.containers ?? []), ...(item.containers ?? [])])];
  }
  for (const item of eligible) {
    if (!item.classification) continue;
    const { route, kind, issue, paper } = item.classification;
    if (paged) {
      const original = bank.originals.get(item.sha256);
      item.savedOriginal = original && { name: original.name, path: original.path, sha256: original.sha256 };
    }
    const savedOrigins = new Set((bank.origins.get(item.sha256) ?? []).map(originKey));
    item.provenanceOnly = alreadyHasSource(item, bank) && item.origins.some((origin) => !savedOrigins.has(originKey(origin)));
    // The library's own original of these bytes, unless it still waits to be read.
    item.stored = item.provenanceOnly || alreadyHasSource(item, bank) ? bank.originals.get(item.sha256) : undefined;
    const duplicate = preferredOriginals.get(copyKey(item)) !== item || alreadyHasSource(item, bank);
    const shared = !duplicate && sharedOriginal(item, bank);
    item.blocked = duplicate || item.classification.readable === false || (!item.provenanceOnly && !shared && route && kind === "question_paper" && bank.keys.has(paperKey(paper)));
    item.excluded = !item.blocked && Boolean(item.record?.excluded);
    item.duplicate = duplicate || (item.blocked && item.classification.readable !== false);
    item.waiting = false;
    item.include = !item.blocked && !item.excluded && !item.record?.failure;
    item.message = item.record?.failure ?? (item.excluded ? "You skipped this file." : duplicate ? "Already in the library or this selection"
      : item.classification.readable === false ? issue ?? "Unreadable source"
      : item.blocked ? "This paper identity already exists with a different original"
      : shared ? "Keep as another original of its paper (shared by two syllabi)"
      : issue ?? (item.provenanceOnly ? "Record additional source location (same file content)"
        : route ? (kind === "mark_scheme" ? "Extract marking information" : bank.reusable.has(item.sha256) ? "Extract questions from catalogued source" : "Extract questions") : "Keep as source"));
  }
  // Recordings claiming the same paper with different bytes are rivals: none is offered for confirmation.
  const claims = new Map();
  for (const item of eligible) {
    if (!recordingClaim(item) || item.blocked) continue;
    const key = paperKey(item.classification.paper);
    claims.set(key, (claims.get(key) ?? new Set()).add(item.sha256));
  }
  for (const item of eligible) {
    item.awaiting = false;
    // A rescan rebuilds the items: keep a confirmation of the same bytes even
    // when browser storage could not record it.
    const prior = previous.get(item.path);
    if (!item.confirmed && prior?.confirmed && prior.sha256 === item.sha256) item.confirmed = prior.confirmed;
    item.rival = recordingClaim(item) && !item.blocked && claims.get(paperKey(item.classification.paper)).size > 1;
    if (recordingClaim(item) && !item.blocked && !confirmedRecording(item)) {
      item.include = false;
      if (item.rival) {
        item.message = "Another recording in the import folder claims the same paper. Keep only the right one in the import folder.";
      } else {
        item.awaiting = true;
        item.message = recordingSummary(item.classification);
      }
      continue;
    }
    if (!item.classification || supportedPaper(item) || ((supportedScheme(item) || supportedMaterial(item)) && !item.blocked)) continue;
    item.blocked = true;
    item.include = false;
    if (!item.duplicate && !item.record?.failure && item.classification.readable !== false) {
      item.unsupported = true;
      item.message = waitingText(item.classification);
    }
  }
  // A mark scheme whose paper is neither in the library nor about to be imported
  // (it failed, or is not here) waits without a turn of its own: a job for each
  // at every start of Hosted's importer held up the scan.
  const arriving = new Set(eligible.filter((item) => item.include && item.classification?.kind === "question_paper" && item.classification.paper)
    .map((item) => paperKey(item.classification.paper)));
  for (const item of eligible) {
    if (!item.include || !supportedScheme(item)) continue;
    if (hasPapers(item.classification.paper, (paper) => bank.keys.has(paperKey(paper)) || arriving.has(paperKey(paper)))) continue;
    item.include = false;
    item.waiting = true;
    const { reason, help } = waitsForPaper(item);
    item.message = reason + " " + help;
  }
  const groups = new Map();
  for (const item of eligible) {
    if (!item.classification?.route || item.classification.kind !== "question_paper" || item.blocked || item.provenanceOnly) continue;
    const key = paperKey(item.classification.paper);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  // Scheme pairing returns with the JS scheme pipeline.
  const availableSchemes = [];
  const byPaper = new Map();
  for (const scheme of availableSchemes) {
    const key = paperKey(scheme.classification.paper);
    if (!byPaper.has(key)) byPaper.set(key, []);
    byPaper.get(key).push(scheme);
  }
  for (const [key, papers] of groups) {
    for (const item of papers) {
      if (papers.length > 1) {
        item.include = false;
        item.conflict = true;
        item.message = "Several files match this paper. Choose the copy to import.";
      }
      if (!["cambridge/mcq", "cambridge/written", "ib/mcq", "ib/written"].includes(item.classification.route)) continue;
      item.schemes = (byPaper.get(key) ?? []).filter(scheme => !scheme.record?.failure && !scheme.record?.excluded);
      const prior = previous.get(item.path);
      if (prior?.sha256 === item.sha256 && prior.schemes?.length) {
        item.scheme = item.schemes.find((scheme) => scheme.sha256 === prior.scheme?.sha256);
      } else if (defaultScheme === null && item.schemes.length === 1) {
        item.scheme = item.schemes[0];
      }
      if (item.record?.scheme !== undefined) {
        item.scheme = item.schemes.find(scheme => scheme.sha256 === item.record.scheme);
      }
      if (defaultScheme) item.scheme = item.schemes.find((scheme) => scheme.sha256 === defaultScheme);
    }
  }
  return eligible;
}

export { alreadyHasSource, catalogueRecord, category, confirmedRecording, prepareReview, recordingClaim,
  sharedOriginal, supportedMaterial, supportedPaper, supportedScheme, waitsFor };
