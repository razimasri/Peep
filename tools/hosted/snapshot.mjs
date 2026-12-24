// Copies a live library database while the importer keeps saving to it, for
// exports (exporter.mjs) and backups (backup.mjs). The file is read in small
// pieces, each inside the server's own write gate, and pages that a save
// changes meanwhile are copied again; the last pass runs in the gate, so the
// copy equals one saved version. Plain reads only: SQLite never opens the live
// file and no lock is taken, so a save waits for one piece at most.
import { promises as fs, constants } from 'node:fs';

const PIECE = 8 * 1024 * 1024;

// Page ranges of a sqlite-v1 patch (databasePatch in webui/server-files.js).
function patchedRanges(patch) {
  const ranges = [];
  let at = 12;
  for (let left = patch.readUInt32BE(8); left; left--) {
    const length = patch.readUInt32BE(at + 8);
    ranges.push([Number(patch.readBigUInt64BE(at)), length]);
    at += 12 + length;
  }
  return ranges;
}

// serial: the server's write gate. stamp(path): a file's version.
export function snapshots({ serial, stamp }) {
  const copies = new Set();
  return {
    // Resolves to the version copied. live() throws once the copy is no longer wanted.
    async take(file, target, { live, report }) {
      for (let attempt = 0; attempt < 4; attempt++) {
        const copy = { file, dirty:[], stale:false };
        copies.add(copy);
        let source, out;
        try {
          source = await serial(async () => {
            copy.version = await stamp(file);
            return fs.open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
          });
          out = await fs.open(target, 'w', 0o600);
          // Runs inside the gate. False when the file is no longer the one being copied.
          const sound = async () => !copy.stale && await stamp(file) === copy.version;
          async function piece(offset, length) {
            const bytes = Buffer.allocUnsafe(length);
            let done = 0;
            while (done < length) {
              const { bytesRead } = await source.read(bytes, done, length - done, offset + done);
              if (!bytesRead) break;
              done += bytesRead;
            }
            return bytes.subarray(0, done);
          }
          const write = async (bytes, offset) => {
            for (let done = 0; done < bytes.length;) done += (await out.write(bytes, done, bytes.length - done, offset + done)).bytesWritten;
          };
          const { size } = await source.stat();
          let ok = true;
          for (let at = 0; ok && at < size; at += PIECE) {
            live();
            const bytes = await serial(async () => (ok = await sound()) && piece(at, Math.min(PIECE, size - at)));
            if (ok) await write(bytes, at);
            report({ label:'Copying the library without stopping imports', value:Math.min(at + PIECE, size), max:size, unit:'bytes' });
          }
          // Copy what saves changed; the last few MiB inside the gate.
          while (ok) {
            live();
            const done = await serial(async () => {
              if (!(ok = await sound())) return false;
              const { size:end } = await source.stat();
              for (let budget = PIECE; budget > 0 && copy.dirty.length;) {
                const [offset, length] = copy.dirty.shift(), count = Math.min(length, budget, Math.max(0, end - offset));
                if (count) await write(await piece(offset, count), offset);
                if (count < length && offset + count < end) copy.dirty.unshift([offset + count, length - count]);
                budget -= count;
              }
              if (copy.dirty.length) return false;
              await out.truncate(end);
              return true;
            });
            if (done) return copy.version;
          }
        } finally { copies.delete(copy); await out?.close(); await source?.close(); }
      }
      throw new Error('The library kept being replaced while it was copied. Try again.');
    },
    // The server reports every write to a library database, inside the gate.
    async wrote(file, patch) {
      for (const copy of copies) {
        if (copy.file !== file) continue;
        if (!patch) { copy.stale = true; continue; }
        copy.dirty.push(...patchedRanges(patch));
        copy.version = await stamp(file);
      }
    },
  };
}
