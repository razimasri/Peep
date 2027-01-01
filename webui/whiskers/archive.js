// Bounded ZIP ingestion ported from importers/catalogue.py at 1ba451e.
// fflate performs decompression; directory validation and limits are Peep's.
import { Inflate } from "../vendor/fflate-0.8.4/browser.js";
import { openBundle } from "./bundled-papers.js";
import { largestArchive } from "./archive-limits.js";
import { checkBasename, digest, inspectDocument } from "./catalogue.js";

const defaults = {
  compressed_bytes: 64 * 1024 * 1024,
  members: 256,
  member_bytes: 32 * 1024 * 1024,
  expanded_bytes: 128 * 1024 * 1024,
  compression_ratio: 200,
  path_depth: 16,
};
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++)
    value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  return value;
});
function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}
function safePath(name, mode, flags, method, limits) {
  if (!name || /[\0\\:]/.test(name) || name.startsWith("/"))
    throw new Error("Unsafe archive member path.");
  const parts = name.replace(/\/$/, "").split("/");
  if (
    parts.length > limits.path_depth ||
    parts.some(
      (part) =>
        !part ||
        part === "." ||
        part === ".." ||
        /[ .]$/.test(part) ||
        /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(part) ||
        /[\x00-\x1f<>"|?*]/.test(part),
    )
  )
    throw new Error("Unsafe archive member path or excessive path depth.");
  if (![0, 0x8000, 0x4000].includes(mode & 0xf000))
    throw new Error("Archive links and special files are not supported.");
  if (flags & 1)
    throw new Error("Encrypted archive members are not supported.");
  if (![0, 8].includes(method))
    throw new Error("Unsupported ZIP compression method.");
  return parts.join("/");
}
function directory(data, limits) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let end = data.length - 22;
  const minimum = Math.max(0, end - 65535);
  while (
    end >= minimum &&
    (view.getUint32(end, true) !== 0x06054b50 ||
      end + 22 + view.getUint16(end + 20, true) !== data.length)
  )
    end--;
  if (end < minimum) throw new Error("Invalid ZIP directory.");
  if (view.getUint16(end + 4, true) || view.getUint16(end + 6, true))
    throw new Error("Multi-volume ZIP is unsupported.");
  const count = view.getUint16(end + 10, true);
  if (count !== view.getUint16(end + 8, true) || count === 65535)
    throw new Error("ZIP64 or split directory is unsupported.");
  if (count > limits.members)
    throw new Error("ZIP exceeds the member count limit.");
  const size = view.getUint32(end + 12, true),
    start = view.getUint32(end + 16, true);
  if (start + size !== end) throw new Error("Invalid ZIP directory bounds.");
  const entries = [],
    seen = new Set();
  let offset = start,
    total = 0;
  for (let index = 0; index < count; index++) {
    if (offset + 46 > end || view.getUint32(offset, true) !== 0x02014b50)
      throw new Error("Invalid ZIP directory entry.");
    const flags = view.getUint16(offset + 8, true),
      method = view.getUint16(offset + 10, true);
    const compressed = view.getUint32(offset + 20, true),
      expanded = view.getUint32(offset + 24, true);
    const length = view.getUint16(offset + 28, true),
      extra = view.getUint16(offset + 30, true);
    const comment = view.getUint16(offset + 32, true),
      local = view.getUint32(offset + 42, true);
    if (offset + 46 + length + extra + comment > end)
      throw new Error("Invalid ZIP entry bounds.");
    const rawName = data.subarray(offset + 46, offset + 46 + length);
    // ASCII is identical in CP437/UTF-8. Reject unsupported legacy high bytes
    // instead of inventing filenames; the UTF-8 path is decoded strictly.
    if (!(flags & 0x800) && rawName.some((byte) => byte > 127))
      throw new Error(
        "Legacy ZIP filename encoding requires explicit conversion.",
      );
    const name = new TextDecoder("utf-8", { fatal: true }).decode(rawName);
    const path = safePath(
      name,
      view.getUint32(offset + 38, true) >>> 16,
      flags,
      method,
      limits,
    );
    const key = path.toLowerCase().replaceAll("ß", "ss").replaceAll("ς", "σ");
    if (seen.has(key))
      throw new Error("ZIP contains duplicate or case-colliding member paths.");
    seen.add(key);
    total += expanded;
    if (expanded > limits.member_bytes || total > limits.expanded_bytes)
      throw new Error("ZIP exceeds the expanded size limit.");
    if (expanded > Math.max(1, compressed) * limits.compression_ratio)
      throw new Error("ZIP exceeds the compression ratio limit.");
    if (local + 30 > start || view.getUint32(local, true) !== 0x04034b50)
      throw new Error("Invalid ZIP local header.");
    const localLength = view.getUint16(local + 26, true),
      localExtra = view.getUint16(local + 28, true);
    const payload = local + 30 + localLength + localExtra;
    if (
      payload + compressed > start ||
      view.getUint16(local + 6, true) !== flags ||
      view.getUint16(local + 8, true) !== method ||
      localLength !== rawName.length ||
      rawName.some((byte, i) => data[local + 30 + i] !== byte)
    )
      throw new Error("ZIP local header disagrees with its directory.");
    entries.push({
      name,
      path,
      method,
      compressed,
      expanded,
      payload,
      crc: view.getUint32(offset + 16, true),
    });
    offset += 46 + length + extra + comment;
  }
  if (offset !== end)
    throw new Error("ZIP entry count disagrees with its directory.");
  return entries;
}
function base64(data) {
  let text = "";
  for (let offset = 0; offset < data.length; offset += 16384) {
    text += String.fromCharCode(...data.subarray(offset, offset + 16384));
  }
  return btoa(text);
}
function inflateEntry(data, entry, limits) {
  const compressed = data.subarray(
    entry.payload,
    entry.payload + entry.compressed,
  );
  let payload;
  if (entry.method === 0) payload = compressed.slice();
  else {
    payload = new Uint8Array(entry.expanded);
    let written = 0;
    const inflater = new Inflate((chunk) => {
      if (written + chunk.length > payload.length)
        throw new Error("ZIP member exceeds its declared size.");
      payload.set(chunk, written);
      written += chunk.length;
    });
    // Bound transient output even for a false central-directory size.
    for (let offset = 0; offset < compressed.length; offset += 1024) {
      inflater.push(
        compressed.subarray(offset, offset + 1024),
        offset + 1024 >= compressed.length,
      );
    }
    if (written !== payload.length)
      throw new Error("ZIP member size disagrees with its directory.");
  }
  if (
    payload.length !== entry.expanded ||
    payload.length > limits.member_bytes ||
    crc32(payload) !== entry.crc
  ) {
    throw new Error(
      "ZIP member size or checksum disagrees with its directory.",
    );
  }
  return payload;
}
export async function expandArchive(
  data,
  filename,
  adapters,
  { limits: overrides = {}, router_path = "auto" } = {},
) {
  checkBasename(filename);
  const limits = { ...defaults, ...overrides };
  if (
    Object.values(limits).some(
      (value) => !Number.isSafeInteger(value) || value < 0,
    )
  )
    throw new Error("Invalid ZIP limits.");
  if (data.length > limits.compressed_bytes)
    throw new Error("ZIP exceeds the compressed size limit.");
  const entries = directory(data, limits);
  const containerHash = await digest(data),
    members = [];
  for (const entry of entries) {
    if (entry.name.endsWith("/")) continue;
    const payload = inflateEntry(data, entry, limits);
    const name = entry.path.split("/").at(-1);
    let classification;
    try {
      classification = await inspectDocument(payload, name, adapters, {
        router_path,
      });
    } catch (error) {
      classification = {
        sha256: await digest(payload),
        kind: "other",
        media_type: "application/pdf",
        issue: error.message,
        readable: false,
        capability: { state: "unsupported" },
        extraction: { state: "not_attempted" },
      };
    }
    members.push({
      filename: name,
      member_path: entry.path,
      classification,
      data_base64: base64(payload),
      origin: {
        container_sha256: containerHash,
        member_path: entry.path,
        original_filename: name,
      },
    });
  }
  return { sha256: containerHash, members, nested_expansion: false };
}

// Peep's own reading of an archive in the import folder: larger than a supplied
// one may be, since only its documents are expanded and kept.
const importLimits = { ...defaults, compressed_bytes: largestArchive, members: 2048,
  member_bytes: 512 * 1024 * 1024, expanded_bytes: 4096 * 1024 * 1024 };
const largestDocument = 64 * 1024 * 1024, documentsTogether = 384 * 1024 * 1024;
// What a computer adds beside the files, never content.
const litter = /(?:^|\/)(?:__MACOSX\/.*|\._[^/]*|\.DS_Store|Thumbs\.db|desktop\.ini)$/i;
const isPdfData = (data) => new TextDecoder().decode(data.subarray(0, 5)) === "%PDF-";

// The documents inside an archive that the import could use as they are: PDFs
// whose cover says what they are, and recordings named for their paper. One
// archive inside it is opened too, no deeper. Nothing else is expanded or run.
// Returns { documents: [{ path, sha256, classification, data }], left: [path] },
// left being what stays only in the archive.
export async function openArchive(data, filename, adapters, options = {}, nested = false) {
  checkBasename(filename);
  // A PDF of several papers is opened the same way (bundled-papers.js).
  if (isPdfData(data)) return openBundle(data, filename, { openPages: adapters.openPages, digest, inspect: (part, name) => inspectDocument(part, name, adapters, options) });
  if (data.length > importLimits.compressed_bytes) throw new Error("ZIP exceeds the compressed size limit.");
  const documents = [], left = [];
  let expanded = 0;
  for (const entry of directory(data, importLimits)) {
    if (entry.name.endsWith("/") || litter.test(entry.path)) continue;
    const name = entry.path.split("/").at(-1), zip = /\.zip$/i.test(name);
    if (!/\.(?:pdf|mp3|zip)$/i.test(name) || entry.expanded > largestDocument) { left.push(entry.path); continue; }
    expanded += entry.expanded;
    if (expanded > documentsTogether) throw new Error("ZIP exceeds the expanded size limit.");
    const payload = inflateEntry(data, entry, importLimits);
    if (zip && !isPdfData(payload)) {
      if (nested) { left.push(entry.path); continue; }
      let inner;
      try { inner = await openArchive(payload, name, adapters, options, true); }
      catch { left.push(entry.path); continue; }
      documents.push(...inner.documents.map((item) => ({ ...item, path: entry.path + "/" + item.path })));
      left.push(...inner.left.map((path) => entry.path + "/" + path));
      continue;
    }
    const c = await inspectDocument(payload, name, adapters, options).catch(() => null);
    if (c && !c.notice_only && (c.validation?.state === "verified" || (c.evidence === "filename" && c.paper)))
      documents.push({ path: entry.path, sha256: c.sha256, classification: c, data: payload.buffer });
    else left.push(entry.path);
  }
  return { documents, left };
}
