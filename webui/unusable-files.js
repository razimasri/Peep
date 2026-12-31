// Files in the import folder that Peep can never use, so that the importer moves
// them to rejected/ (set-aside.js): parts of web pages and programs, empty and
// damaged PDFs, notices printed in place of a document, and pictures of pages.
// Archives, recordings and the source files of practical exams are not among them.
const extension = (path) => /\.([a-z0-9]+)$/i.exec(path)?.[1].toLowerCase() ?? "";
const folder = (path) => path.slice(0, path.lastIndexOf("/"));
const webParts = new Set(["js", "jsm", "mjs", "css", "html", "htm", "xhtml", "xul", "xsl", "xpt", "dll", "exe", "so", "dylib", "jar", "swf", "woff", "woff2", "ttf", "otf", "eot"]);
// Ordinary files that count only inside such a web page or program.
const besideWebParts = new Set(["png", "jpg", "jpeg", "gif", "svg", "ico", "xml", "json", "dtd", "properties", "manifest", "ini", "chk"]);
const partFolder = /\/(?:js|css|scripts?|styles?|fonts?)$/i;

// The folders that hold a web page or program, among these paths: where its
// parts lie, and for a "js" or "css" folder the one it belongs to.
export function webFolders(paths) {
  const folders = new Set();
  for (const path of paths) {
    if (!webParts.has(extension(path))) continue;
    let own = folder(path);
    if (extension(path) !== "html" && extension(path) !== "htm") folders.add(own);
    while (partFolder.test(own)) folders.add(own = folder(own));
  }
  return folders;
}
const inside = (path, folders) => {
  for (let own = folder(path); own.includes("/"); own = folder(own)) if (folders.has(own)) return true;
  return false;
};

// A file still being written or downloaded looks damaged too.
const settled = 24 * 60 * 60 * 1000;

// Why this checked file is of no use, or null. error: why it could not be opened.
export function unusable({ path, file, classification: c, error }, folders, now = Date.now()) {
  if (/\.peep-\w+\.json$/i.test(path)) return null;
  if (error) {
    if (now - file.lastModified < settled || !/\.(?:pdf|crdownload|part)$/i.test(path)) return null;
    if (!file.size) return "The file is empty";
    return /\bInvalid PDF structure\b/.test(error) ? "Damaged, or not a PDF: it could not be opened" : null;
  }
  if (c?.picture_pages) return `Only pictures of pages (${c.picture_pages}), no text to read`;
  if (c?.notice_only) return "Only a notice that the document is not available";
  if (c?.media_type === "application/pdf" || c?.kind !== "resource") return null;
  if (webParts.has(extension(path)) || (besideWebParts.has(extension(path)) && inside(path, folders))) return "Part of a web page or program, not an exam document";
  return null;
}
