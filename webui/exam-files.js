// Editable files of an exam: Word (which Google Docs opens), OpenDocument, LaTeX.
import { readExam } from "./exam-document.js";
import { examFlow } from "./exam-flow.js";
import { latexFile } from "./exam-latex.js";
import { openDocument } from "./exam-odt.js";
import { wordFile } from "./exam-docx.js";

export const examFormats = {
  docx: { label: "Word or Google Docs (.docx)", title: "For Google Docs, upload the file to Google Drive and open it with Google Docs",
    note: "For Google Docs, upload it to Google Drive and open it there.", write: exam => wordFile(examFlow(exam)) },
  odt: { label: "OpenDocument (.odt)", title: "For LibreOffice Writer", note: "Page breaks can differ from this preview.", write: exam => openDocument(examFlow(exam)) },
  zip: { label: "LaTeX (.zip)", title: "The document and its figures, for Overleaf or a LaTeX program", note: "Unzip it, or upload it to Overleaf as a project.", write: latexFile },
};

export async function downloadExam(format, name, cover, sections, settings, signal) {
  const exam = await readExam(cover, sections, settings);
  if (signal.aborted) return;
  const file = await examFormats[format].write(exam);
  saveFile(file, name, format);
}

export function saveFile(file, name, extension) {
  const link = document.createElement("a"), url = URL.createObjectURL(file);
  link.href = url;
  link.download = `${name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").trim() || "Exam"}.${extension}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
