// Why a file stays in the import folder, and what would let it import, in plain
// words. { reason, help }: the reason groups files that wait for the same thing.
const types = { qp: "question paper", ms: "mark scheme", er: "examiner report", gt: "grade threshold sheet", ci: "confidential instructions",
  eq: "erratum", pm: "pre-release material", notice: "notice", sy: "syllabus", in: "insert", qr: "transcript", tn: "teacher's notes",
  rp: "candidate's card", ab: "answer booklet", resource: "booklet", sf: "recording", su: "recording" };
const fields = { syllabus: "syllabus", session: "exam series", year: "year", type: "type of document", paper: "paper number", component: "paper number",
  timezone: "variant", option: "option", language: "language", subject: "subject" };
const list = (words) => words.length < 2 ? words.join("") : words.slice(0, -1).join(", ") + " and " + words.at(-1);

// What the checks of the cover (identification.js, ib-identification.js) found wrong.
function unverified(c) {
  const issues = c.validation?.issues ?? [], named = c.filename_metadata, printed = c.metadata ?? {};
  const pick = (pattern) => [...new Set(issues.map((issue) => pattern.exec(issue)?.[1]).filter(Boolean).map((field) => fields[field] ?? field))];
  if (c.picture_pages) return { reason: "Every page is a picture, with no text to read.", help: "A copy with selectable text would import. Peep moves such files to the rejected folder where it can." };
  if (c.cover_unread) return { reason: "The first page has no text Peep can read, so it cannot tell which paper this is.", help: "A copy whose first page has selectable text would import." };
  if (c.kind === "syllabus" || /\bsyllabus\b/i.test(c.issue ?? "") && printed.type === "sy")
    return { reason: "A syllabus comes in with its reading, not by itself.", help: "It is used once a syllabus reading that names it is imported." };
  const differs = pick(/^Filename (\w+) disagrees/);
  if (differs.length === 1 && differs[0] === fields.type && printed.type && named?.type)
    return { reason: `Named as ${types[named.type] ?? named.type}, but its cover prints ${types[printed.type] ?? printed.type}.`, help: "Rename it after what it is." };
  const missing = pick(/^Missing (?:printed|or ambiguous printed) (\w+)/);
  if (missing.length >= 4) return { reason: "Its first page is not an exam cover Peep knows.", help: "If it is an exam document, it waits until Peep learns to read this kind of cover." };
  if (missing.length) return { reason: `Peep could not find the ${list(missing)} on its first page.`, help: "It waits until Peep learns to read this cover, or for a copy that prints it." };
  if (differs.length) return { reason: `Its name and its cover disagree about the ${list(differs)}.`, help: "Check which is right, then rename the file to match its cover." };
  if (issues.some((issue) => /^Unrecogni[sz]ed/.test(issue))) return { reason: "Its cover is clear, but its name is not in a form Peep can compare with it.",
    help: "Rename it in the usual form, such as 0580_s19_qp_22.pdf, or without a paper code." };
  if (issues.some((issue) => /^Printed (?:reference|document number)/.test(issue)))
    return { reason: "The codes printed on its cover disagree with its title.", help: "It waits, so that it is not filed under the wrong paper." };
  return { reason: issues.join(" ") || "Peep could not tell which paper this is.", help: "It waits until Peep can check its cover." };
}

// opened: what taking its documents out left (open-archives.js).
function archiveReason(opened) {
  if (!opened) return { reason: "An archive that Peep has not opened yet.", help: "Peep takes out the papers and recordings inside while it imports." };
  if (opened.error) return { reason: `Peep could not open this archive: ${opened.error}`, help: "Unpack it in the import folder, then remove the archive." };
  if (opened.left) return { reason: opened.taken ? "An archive whose recognised papers are taken out; other files in it have no place in the library yet."
    : "An archive with no paper Peep recognises, such as a practical's source files or an on-screen test.", help: "It stays whole until Peep can use the rest." };
  return { reason: "An archive whose documents are all taken out.", help: "You can remove it. Peep moves such archives to the rejected folder where it can." };
}

export function waitingReason(classification) {
  const c = classification;
  if (!c) return { reason: "Peep could not open this file.", help: "Replace it with an undamaged copy." };
  if (c.kind === "archive") return archiveReason(c.opened);
  if (c.bundle) return c.opened?.error || c.opened?.left ? { reason: `Several papers in one file that Peep could not take apart${c.opened.error ? ": " + c.opened.error : "."}`, help: "Save each paper as a file of its own, then remove this one." }
    : { reason: "Several papers in one file.", help: "Peep separates them while it imports." };
  if (c.media_type?.startsWith("audio/")) return { reason: "The recording's name does not say which paper it belongs to.",
    help: "Rename it like 0510_s19_sf_42.mp3. Hosted also listens to its opening for the paper." };
  if (c.notice_only) return { reason: "Only a notice that the document is not available.", help: "The document itself would import. Peep moves such notices to the rejected folder where it can." };
  if (c.media_type !== "application/pdf") return { reason: "Not an exam document: Peep imports PDFs and MP3 recordings.", help: "Peep has no use for it yet. It may belong to an exam, such as a practical's source files or an on-screen test." };
  if (c.validation?.state !== "verified") return unverified(c);
  if (c.kind === "syllabus") return { reason: "A syllabus comes in with its reading, not by itself.", help: "It is used once a syllabus reading that names it is imported." };
  if (c.kind === "mark_scheme" && !c.paper && !c.capability?.reason) return { reason: "One mark scheme for several papers.", help: "Peep takes one paper's mark scheme in each file. The papers' own files would import." };
  return { reason: c.capability?.reason ?? "Peep has no use for this kind of document yet.", help: "It waits until Peep can use it." };
}
// A failed import's own message, and what would change it.
export function failureReason(failure) {
  if (/^Another original is already stored at|already holds a different/.test(failure))
    return { reason: "The library already has a different file for this document.", help: "Compare the two. If the library's is right, you can remove this one." };
  if (/^This is the mark scheme of the (?:reading|listening) paper/.test(failure))
    return { reason: "The mark scheme of a reading paper whose place in the library is taken by the listening paper, or the reverse.", help: "It imports once Peep keeps the two papers apart." };
  if (failure === "The filename and cover do not match.") return { reason: "Peep's reader could not confirm which paper this is from its cover.", help: "It is tried again when the reader changes." };
  if (/pictures of text|separate pre-printed sheets|withholds a passage|printed twice/.test(failure)) return { reason: failure, help: "Another copy of the paper that prints this as text would import." };
  if (/character map|script is not read|set vertically|not supported yet/.test(failure)) return { reason: failure, help: "It is tried again when Peep learns to read this." };
  return { reason: failure, help: "Peep cannot read this paper reliably yet. It is tried again when the reader changes, or with Try again." };
}
export function openingReason(error) {
  return /empty|zero bytes/i.test(error) ? { reason: "The file is empty.", help: "Replace it with a complete copy." }
    : { reason: "The file is damaged or is not a PDF, so Peep could not open it.", help: "Replace it with an undamaged copy." };
}
export const waitingText = (classification) => { const { reason, help } = waitingReason(classification); return `${reason} ${help}`; };

// files waiting for the same reason, most first: [{ reason, help, files: [path] }].
export function groupWaiting(entries) {
  const groups = new Map();
  for (const { path, reason, help } of entries) {
    if (!groups.has(reason)) groups.set(reason, { reason, help, files: [] });
    groups.get(reason).files.push(path);
  }
  return [...groups.values()].sort((a, b) => b.files.length - a.files.length);
}
