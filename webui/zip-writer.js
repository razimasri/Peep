// A streaming ZIP writer. Peep uses the bundled fflate only to decompress;
// this writer makes archives over 4 GiB by adding ZIP64 records
// where a size or offset needs them. Sizes and checksums are given before the
// bytes, so no data descriptors are written and any unzip tool can read it.
const MAX32 = 0xffffffff, MAX16 = 0xffff;

const table = new Uint32Array(256).map((_, n) => {
  for (let bit = 0; bit < 8; bit++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
export function crc32(bytes, crc = 0) {
  crc = ~crc;
  for (let i = 0; i < bytes.length; i++) crc = table[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
  return ~crc >>> 0;
}

function record(fields, ...tail) {
  const size = fields.reduce((sum, [width]) => sum + width, 0);
  const view = new DataView(new ArrayBuffer(size));
  let at = 0;
  for (const [width, value] of fields) {
    if (width === 2) view.setUint16(at, value, true);
    else if (width === 4) view.setUint32(at, value, true);
    else view.setBigUint64(at, BigInt(value), true);
    at += width;
  }
  const parts = [new Uint8Array(view.buffer), ...tail];
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  at = 0;
  for (const part of parts) { bytes.set(part, at); at += part.length; }
  return bytes;
}

export class ZipWriter {
  // write(bytes): async; resolves when the sink is ready for more.
  constructor(write, date = new Date()) {
    this.sink = write;
    this.offset = 0;
    this.entries = [];
    this.time = date.getHours() << 11 | date.getMinutes() << 5 | date.getSeconds() >> 1;
    this.day = Math.max(0, date.getFullYear() - 1980) << 9 | date.getMonth() + 1 << 5 | date.getDate();
  }
  async write(bytes) {
    await this.sink(bytes);
    this.offset += bytes.length;
  }
  directory(name) { return this.add(name.replace(/\/?$/, "/"), { size: 0, crc: 0 }, []); }
  // chunks: the entry's stored bytes, already deflated when compressed (their
  // total length) is given.
  async add(name, { size, crc, compressed }, chunks) {
    const path = new TextEncoder().encode(name);
    const entry = { path, size, crc, offset: this.offset, stored: compressed ?? size, method: compressed == null ? 0 : 8,
      directory: name.endsWith("/") };
    const large = entry.size >= MAX32 || entry.stored >= MAX32;
    const extra = large ? record([[2, 1], [2, 16], [8, entry.size], [8, entry.stored]]) : new Uint8Array();
    await this.write(record([[4, 0x04034b50], [2, large ? 45 : 20], [2, 0x800], [2, entry.method], [2, this.time], [2, this.day],
      [4, crc], [4, large ? MAX32 : entry.stored], [4, large ? MAX32 : entry.size], [2, path.length], [2, extra.length]], path, extra));
    const start = this.offset;
    for await (const chunk of chunks) await this.write(chunk);
    if (this.offset - start !== entry.stored) throw new Error(`${name} changed while it was being exported.`);
    this.entries.push(entry);
  }
  async finish() {
    const start = this.offset;
    for (const entry of this.entries) {
      const wide = [entry.size, entry.stored, entry.offset].filter(value => value >= MAX32);
      const extra = wide.length ? record([[2, 1], [2, wide.length * 8], ...wide.map(value => [8, value])]) : new Uint8Array();
      const mode = entry.directory ? 0o40755 : 0o100644;
      await this.write(record([[4, 0x02014b50], [2, 3 << 8 | 45], [2, wide.length ? 45 : 20], [2, 0x800], [2, entry.method],
        [2, this.time], [2, this.day], [4, entry.crc], [4, Math.min(entry.stored, MAX32)], [4, Math.min(entry.size, MAX32)],
        [2, entry.path.length], [2, extra.length], [2, 0], [2, 0], [2, 0], [4, (mode << 16 | (entry.directory ? 16 : 0)) >>> 0],
        [4, Math.min(entry.offset, MAX32)]], entry.path, extra));
    }
    const size = this.offset - start, end = this.offset, count = this.entries.length;
    if (count >= MAX16 || size >= MAX32 || start >= MAX32) {
      await this.write(record([[4, 0x06064b50], [8, 44], [2, 3 << 8 | 45], [2, 45], [4, 0], [4, 0], [8, count], [8, count], [8, size], [8, start]]));
      await this.write(record([[4, 0x07064b50], [4, 0], [8, end], [4, 1]]));
    }
    await this.write(record([[4, 0x06054b50], [2, 0], [2, 0], [2, Math.min(count, MAX16)], [2, Math.min(count, MAX16)],
      [4, Math.min(size, MAX32)], [4, Math.min(start, MAX32)], [2, 0]]));
    return this.offset;
  }
}

// A small archive held in memory: { path: text or bytes }, in this order.
export async function zipFiles(files, type) {
  const parts = [], zip = new ZipWriter(async bytes => { parts.push(bytes); });
  for (const [name, content] of Object.entries(files)) {
    const bytes = typeof content === "string" ? new TextEncoder().encode(content) : content;
    await zip.add(name, { size: bytes.length, crc: crc32(bytes) }, [bytes]);
  }
  await zip.finish();
  return new Blob(parts, { type });
}
