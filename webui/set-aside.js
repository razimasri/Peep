// Moves a file the importer can never use from import/ to rejected/, in the same
// subfolder. A move, never a copy and a deletion; a taken name keeps both files.
// Each move is one line of a .tsv in rejected/, enough to undo it.
import { pathParts } from "./bank-files.js";
import { request, serverFiles } from "./server-files.js";
import { asideHeader, asideLog, asideName } from "./set-aside-names.js";
import { digest } from "./ui.js";

// True when this host can move files: Hosted's server, or a browser whose file
// handles can (asked of the file itself).
let unsupported = false;

const missing = (error) => { if (error.name === "NotFoundError") return null; throw error; };

// library: the library's folder handle. item: { path, sha256 }. Returns the new
// path, or null where this host cannot move files (the file stays).
export async function setAside(library, item, reason) {
  const parts = pathParts(item.path, true);
  if (parts[0] !== "import" || parts.length < 2 || item.path.includes("!/")) throw new Error("Invalid import path.");
  if (unsupported) return null;
  if (serverFiles) {
    try {
      const path = [library.path, item.path].filter(Boolean).join("/");
      return (await (await request("aside", path, { method: "POST",
        body: JSON.stringify({ library: library.path, sha256: item.sha256, reason }) })).json()).to;
    } catch (error) {
      if (error.message !== "Unknown server operation.") throw error;
      unsupported = true; // A server from before this rule.
      return null;
    }
  }
  const name = parts.pop();
  let from = library, to = await library.getDirectoryHandle("rejected", { create: true });
  const rejected = to;
  for (const part of parts) from = await from.getDirectoryHandle(part);
  const handle = await from.getFileHandle(name);
  if (typeof handle.move !== "function") { unsupported = true; return null; }
  if (await digest(await handle.getFile()) !== item.sha256) throw new Error("The file changed after it was checked.");
  for (const part of parts.slice(1)) to = await to.getDirectoryHandle(part, { create: true });
  let turn = 1;
  while (await to.getFileHandle(asideName(name, turn)).catch(missing)) turn++;
  const kept = asideName(name, turn), date = new Date().toISOString(), target = ["rejected", ...parts.slice(1), kept].join("/");
  await handle.move(to, kept);
  try {
    const log = await rejected.getFileHandle(asideLog(date), { create: true }), size = (await log.getFile()).size;
    const writer = await log.createWritable({ keepExistingData: true });
    await writer.write({ type: "write", position: size, data: (size ? "" : asideHeader) + [date, item.path, target, item.sha256, reason].join("\t") + "\n" });
    await writer.close();
  } catch (error) {
    await handle.move(from, name); // Not recorded, not moved.
    throw error;
  }
  return target;
}
