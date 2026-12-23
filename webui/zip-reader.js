// Reads a ZIP through its directory, one entry at a time: a File is only sliced
// and never loaded whole. Understands ZIP64, which exports over 4 GB use.
const MAX32 = 0xffffffff, MAX16 = 0xffff;
const damaged = () => new Error("This ZIP file is damaged or incomplete.");
const viewOf = async (file, start, end) => {
  if (!(start >= 0 && end <= file.size && start <= end)) throw damaged();
  return new DataView(await file.slice(start, end).arrayBuffer());
};
const wide = (view, at) => Number(view.getBigUint64(at, true));

// Map of path -> { path, size, stored, method, crc, offset }, files only.
export async function readZip(file) {
  const tailStart = Math.max(0, file.size - 65557), tail = await viewOf(file, tailStart, file.size);
  let at = tail.byteLength - 22;
  while (at >= 0 && tail.getUint32(at, true) !== 0x06054b50) at--;
  if (at < 0) throw new Error("This is not a ZIP file, or its end is missing. If it was downloaded, download it again.");
  let count = tail.getUint16(at + 10, true), size = tail.getUint32(at + 12, true), start = tail.getUint32(at + 16, true);
  if (count === MAX16 || size === MAX32 || start === MAX32) {
    const locator = tailStart + at - 20, view = await viewOf(file, locator, locator + 20);
    if (view.getUint32(0, true) !== 0x07064b50) throw damaged();
    const record = await viewOf(file, wide(view, 8), wide(view, 8) + 56);
    if (record.getUint32(0, true) !== 0x06064b50) throw damaged();
    count = wide(record, 32); size = wide(record, 40); start = wide(record, 48);
  }
  if (size > 512 * 1024 * 1024) throw damaged();
  const view = await viewOf(file, start, start + size), entries = new Map(), names = new TextDecoder();
  for (let i = 0, p = 0; i < count; i++) {
    if (p + 46 > size || view.getUint32(p, true) !== 0x02014b50) throw damaged();
    const flags = view.getUint16(p + 8, true), nameLength = view.getUint16(p + 28, true), extraLength = view.getUint16(p + 30, true);
    const entry = { method: view.getUint16(p + 10, true), crc: view.getUint32(p + 16, true), stored: view.getUint32(p + 20, true),
      size: view.getUint32(p + 24, true), offset: view.getUint32(p + 42, true) };
    const nameAt = p + 46, extraEnd = nameAt + nameLength + extraLength;
    if (extraEnd > size) throw damaged();
    entry.path = names.decode(new Uint8Array(view.buffer, nameAt, nameLength));
    for (let x = nameAt + nameLength; x + 4 <= extraEnd; x += 4 + view.getUint16(x + 2, true)) {
      if (view.getUint16(x, true) !== 1) continue;
      let field = x + 4;
      for (const key of ["size", "stored", "offset"]) if (entry[key] === MAX32) { entry[key] = wide(view, field); field += 8; }
    }
    if (!entry.path.endsWith("/")) {
      if (flags & 1) throw new Error("This ZIP file is protected by a password. Unzip it first, then choose its folder.");
      entries.set(entry.path, entry);
    }
    p = extraEnd + view.getUint16(p + 32, true);
  }
  return entries;
}

// The entry's stored bytes as a slice of the ZIP.
async function storedBytes(file, entry) {
  const header = await viewOf(file, entry.offset, entry.offset + 30);
  if (header.getUint32(0, true) !== 0x04034b50) throw damaged();
  const start = entry.offset + 30 + header.getUint16(26, true) + header.getUint16(28, true);
  if (start + entry.stored > file.size) throw damaged();
  return file.slice(start, start + entry.stored);
}

// The entry's contents as a stream. The caller checks its length and checksum.
export async function zipStream(file, entry) {
  const bytes = await storedBytes(file, entry);
  if (entry.method === 0) return bytes.stream();
  if (entry.method !== 8) throw new Error("This ZIP file uses a compression Peep cannot read. Unzip it first, then choose its folder.");
  return bytes.stream().pipeThrough(new DecompressionStream("deflate-raw"));
}
export async function zipBlob(file, entry) {
  return entry.method === 0 ? storedBytes(file, entry) : new Response(await zipStream(file, entry)).blob();
}
