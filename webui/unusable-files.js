// Files in the import folder that Peep can never use, so that the importer moves
// them to rejected/ (set-aside.js): saved web pages with their parts, empty and
// damaged PDFs, notices printed in place of a document, and pictures of pages.
// Archives, recordings, the source files of practical exams (0417, 9626: web pages
// and style sheets among them) and on-screen exams (0460 2014) are not.
const extension = (path) => /\.([a-z0-9]+)$/i.exec(path)?.[1].toLowerCase() ?? "";
const folder = (path) => path.slice(0, path.lastIndexOf("/"));
// What only a published site has beside its pages; a page or a style sheet alone
// may be what an exam hands out.
const siteParts = new Set(["js", "mjs", "woff", "woff2", "eot"]);
const pages = new Set(["js", "mjs", "css", "map", "html", "htm", "woff", "woff2", "ttf", "otf", "eot"]);
const pictures = new Set(["png", "jpg", "jpeg", "gif", "svg", "ico"]);
const partFolder = /\/(?:js|css|scripts?|styles?|fonts?)$/i, resources = /\/(?:resources|assets|static)$/i;
const sourceFiles = /\/[^/]*(?:_sf(?:_|\d|\b)|source ?files?)[^/]*\//i;

// sites: the folders of saved web sites among these paths, one level up from
// their "js" or "css" folder, and from "resources". programs: those holding a
// program, such as the viewer of an on-screen exam with the exam beside it.
export function webFolders(paths) {
  const own = new Set(), sites = new Set(), programs = new Set();
  for (const path of paths) {
    if (extension(path) === "exe") programs.add(folder(path));
    if (!siteParts.has(extension(path))) continue;
    let at = folder(path);
    while (partFolder.test(at)) at = folder(at);
    own.add(at);
    sites.add(resources.test(at) ? folder(at) : at);
  }
  return { own, sites, programs };
}
const inside = (path, folders) => {
  for (let at = folder(path); at.includes("/"); at = folder(at)) if (folders.has(at)) return true;
  return false;
};
const sitePart = (path, { own, sites, programs }) => !sourceFiles.test(path) && !inside(path, programs) &&
  ((pages.has(extension(path)) && inside(path, sites)) || (pictures.has(extension(path)) && inside(path, own)));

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
  if (sitePart(path, folders)) return "Part of a saved web page, not an exam document";
  return null;
}
