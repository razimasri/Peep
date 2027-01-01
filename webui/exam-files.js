// Editable files of an exam: Word (which Google Docs opens), OpenDocument, LaTeX.
import { readExam } from "./exam-document.js";
import { examFlow } from "./exam-flow.js";
import { latexFile } from "./exam-latex.js";
import { openDocument } from "./exam-odt.js";
import { wordFile } from "./exam-docx.js";
import { papers } from "./exam-style.js";

export const examFormats = {
  docx: { label: "Word or Google Docs (.docx)", title: "For Google Docs, upload the file to Google Drive and open it with Google Docs",
    note: "For Google Docs, upload it to Google Drive and open it there.", write: exam => wordFile(examFlow(exam)) },
  odt: { label: "OpenDocument (.odt)", title: "For LibreOffice Writer", note: "Page breaks can differ from this preview.", write: exam => openDocument(examFlow(exam)) },
  zip: { label: "LaTeX (.zip)", title: "The document and its figures, for Overleaf or a LaTeX program", note: "Unzip it, or upload it to Overleaf as a project.", write: latexFile },
};

export async function editableFile(format, copy, cover, sections, settings, signal) {
  copy.style.setProperty("--sheet-width", papers[settings.paper][0] + "mm");
  copy.style.setProperty("--sheet-margin", settings.margin + "mm");
  const first = sections.keys().next().value;
  const exam = await readExam(cover, new Map([...sections].map(([section, item]) =>
    [section, section !== first && Boolean(settings.newPage || item.layout?.page)])), settings);
  signal.throwIfAborted();
  return examFormats[format].write(exam);
}

export function saveFile(file, name, extension) {
  const link = document.createElement("a"), url = URL.createObjectURL(file);
  link.href = url;
  link.download = `${name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").trim() || "Exam"}.${extension}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
