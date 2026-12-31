import { originalSnapshot } from "./bank-files.js";
import { maximumMarks as ibMaximumMarks } from "./whiskers/boards/ib/records.js";
import { isIbLicencePage } from "./whiskers/ib-identification.js";

const positive = value => Number.isFinite(value) && value > 0;

function agreed(values) {
  const available = new Set(values.filter(positive));
  return available.size === 1 ? available.values().next().value : null;
}

function coverMinutes(cover) {
  // Read time on its own line before the instructions, not a reading-time
  // allowance or a duration mentioned in a question.
  const header = cover.split(/^\s*(?:instructions\b|read these instructions\b)/im)[0];
  const duration = /^\s*(?:(?:duration|time(?: allowed)?)\s*:\s*)?(?:(\d+)\s*(?:hours?|hrs?|h)\s*)?(?:(\d+)\s*(?:minutes?|mins?|m))?\s*$/i;
  return agreed(header.split("\n").map(line => {
    const match = line.match(duration);
    return match ? 60 * Number(match[1] ?? 0) + Number(match[2] ?? 0) : null;
  }));
}

function coverMarks(cover) {
  const match = cover.match(/(?:maximum marks?\s*:\s*|total mark for this paper is\s+)(\d+)\b/i);
  return match ? Number(match[1]) : ibMaximumMarks(cover);
}

async function originalCover(bank, question) {
  const source = [...bank.documents ?? [], ...bank.examSources ?? []].find(doc => doc.kind === "question_paper" && doc.sha256 === question.original);
  if (!source) return "";
  try {
    const { readCover } = await import("./whiskers/pdfjs-source.js");
    const file = await originalSnapshot(bank, source);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const cover = await readCover(bytes);
    return isIbLicencePage(cover) ? await readCover(bytes, 2) : cover;
  } catch {
    return "";
  }
}

export async function paperPace(bank, question) {
  const cover = await originalCover(bank, question);
  let minutes = coverMinutes(cover);
  let marks = positive(question.paperMarks) ? question.paperMarks : coverMarks(cover);
  if (!positive(minutes) || !positive(marks)) {
    const placements = question.entries.map(({ paper }) => paper).filter(([board]) => board === "Cambridge");
    if (placements.length) {
      const evidence = await bank.databaseClient.catalogueReferences(placements).catch(() => null);
      const references = evidence?.references ?? [];
      const components = references.map(ref => ref.component).filter(component => component &&
        (!positive(marks) || !positive(component.max_marks) || component.max_marks === marks));
      if (!positive(minutes)) {
        const scheduled = references.flatMap(ref => ref.timetable ?? []).map(entry => entry.duration_minutes).filter(positive);
        minutes = agreed(scheduled.length ? scheduled : components.map(component => component.duration_minutes));
      }
      if (!positive(marks)) marks = agreed(components.map(component => component.max_marks));
    }
  }
  return positive(minutes) && positive(marks) ? { minutes, marks } : null;
}
