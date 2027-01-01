// Archives in the import folder, and PDFs holding several papers: the papers and recordings in one are copied into
// a folder beside it, "<archive> contents", and import from there like any other
// file. The archive leaves for rejected/ once nothing in it is left behind.
import { copyToImport } from "./peep-folders.js";
import { largestArchive } from "./whiskers/archive-limits.js";
import { digest } from "./ui.js";

// Also a PDF of several papers, each behind its own cover (whiskers/bundled-papers.js).
export const isArchive = (item) => item.classification?.kind === "archive" || item.classification?.bundle === true;

// read: opens the file in a worker (openArchive). known: the hashes among these
// documents that the library holds. Returns { taken, left, kinds }: the documents
// that are now outside the archive or in the library, and what stays only in it.
export async function takeOut(bank, item, { read, known }) {
  if (item.file.size > largestArchive) throw new Error("It is larger than Peep opens.");
  const { documents, left } = await read(item.file);
  const held = await known(documents);
  const folder = [...item.path.split("/").slice(1, -1), item.path.split("/").at(-1) + " contents"];
  const written = new Set();
  for (const document of documents) {
    if (held.has(document.sha256) || written.has(document.sha256)) continue;
    const parts = document.path.split("/"), name = parts.pop();
    const file = new File([document.data], name);
    if (await digest(file) !== document.sha256) throw new Error("A document changed while it was taken out.");
    await copyToImport(bank, file, [...folder, ...parts]);
    written.add(document.sha256);
  }
  const kinds = [...new Set(left.map((path) => /\.([a-z0-9]{1,5})$/i.exec(path)?.[1].toLowerCase() ?? "other"))].sort();
  return { taken: documents.length, written: written.size, left: left.length, kinds };
}
