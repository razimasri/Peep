// The files Hosted's importer has checked (webui/intake-queue.js `kept`), one
// library at a time. A disposable cache in the configuration folder: a first
// line names the library, then one line per changed row; the last line of a path
// holds, and { path, gone } ends it. Reading writes the file anew without the
// lines that no longer hold. Losing it costs only another check of the folder.
// The row with an empty path is the covers read again (webui/server-files.js keptCovers).
import { promises as fs } from 'node:fs';
import { join } from 'node:path';

export function checkedFiles(config) {
  const file = join(config, 'import-checked.jsonl');
  let library, tail = Promise.resolve();
  const next = operation => { const result = tail.then(operation); tail = result.catch(() => {}); return result; };
  const header = path => JSON.stringify({ library:path }) + '\n';
  async function replace(path, lines) {
    await fs.writeFile(file + '.new', header(path) + lines, { mode:0o600 });
    await fs.rename(file + '.new', file);
    library = path;
  }
  async function load(path) {
    const [first, ...lines] = (await fs.readFile(file, 'utf8').catch(() => '')).split('\n');
    const rows = new Map();
    let same = false;
    try { same = JSON.parse(first).library === path; } catch { /* None yet. */ }
    if (same) for (const line of lines) {
      if (!line) continue;
      // A line cut off by a stop is left out.
      try { const row = JSON.parse(line); if (row.gone) rows.delete(row.path); else rows.set(row.path, line); } catch {}
    }
    const kept = [...rows.values()].map(line => line + '\n').join('');
    await replace(path, kept);
    return kept;
  }
  return {
    read: path => next(() => load(path)),
    write: (path, rows, removed) => next(async () => {
      if (library !== path) await load(path);
      const lines = [...rows, ...removed.map(path => ({ path, gone:true }))].map(row => JSON.stringify(row) + '\n').join('');
      // Begins a line of its own after one that was cut off.
      if (lines) await fs.appendFile(file, '\n' + lines);
    })
  };
}
