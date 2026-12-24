// Checks one copy of a library database off the server's main thread
// (backup.mjs): its checksum, SQLite's own integrity check and what it holds.
import { workerData, parentPort } from 'node:worker_threads';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { pipeline } from 'node:stream/promises';

const { file, open } = workerData;
const hash = createHash('sha256');
await pipeline(createReadStream(file, { highWaterMark:4 * 1024 * 1024 }), hash);
const result = { sha256:hash.digest('hex') };
if (open) {
  const { DatabaseSync } = await import('node:sqlite');
  const database = new DatabaseSync(file, { readOnly:true });
  try {
    const found = database.prepare('PRAGMA integrity_check(5)').all().map(row => row.integrity_check);
    if (found.join() !== 'ok') result.damage = found.join('; ').slice(0, 500);
    else for (const table of ['paper', 'question', 'document']) result[table + 's'] = database.prepare(`SELECT count(*) AS n FROM ${table}`).get().n;
  } finally { database.close(); }
}
parentPort.postMessage(result);
