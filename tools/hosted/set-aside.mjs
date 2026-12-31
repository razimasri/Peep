// The server's half of webui/set-aside.js: moves one file from a library's
// import/ to the same subfolder of rejected/ and records it there.
import { createHash } from 'node:crypto';
import { createReadStream, promises as fs } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { asideHeader, asideLog, asideName } from '../../webui/set-aside-names.js';

// file: the real path; rel: the same below the served root. pathFor confines
// and refuses links. A hard link then the removal of the old name moves the same
// file without copying it, and fails where the new name is taken.
export async function setAside(pathFor, rel, { library = '', sha256, reason }) {
  const inside = (library ? library + '/' : '') + 'import/';
  if (typeof rel !== 'string' || !rel.startsWith(inside) || !/^[0-9a-f]{64}$/.test(sha256 ?? '') || typeof reason !== 'string' || /[\t\r\n]/.test(reason + rel))
    throw Object.assign(new Error('Invalid file to set aside.'), { status:400 });
  const file = await pathFor(rel), hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  if (hash.digest('hex') !== sha256) throw Object.assign(new Error('The file changed after it was checked.'), { status:409 });
  const base = library ? library + '/' : '';
  let folder = base + 'rejected';
  for (const part of ['', ...dirname(rel.slice(inside.length)).split('/')]) {
    if (part && part !== '.') folder += '/' + part;
    await fs.mkdir(await pathFor(folder, true)).catch(error => { if (error.code !== 'EEXIST') throw error; });
  }
  const directory = await pathFor(folder);
  for (let turn = 1; ; turn++) {
    const name = asideName(basename(rel), turn);
    try { await fs.link(file, join(directory, name)); }
    catch (error) { if (error.code === 'EEXIST') continue; throw error; }
    const date = new Date().toISOString(), to = folder.slice(base.length) + '/' + name;
    try {
      const log = await fs.open(join(await pathFor(base + 'rejected'), asideLog(date)), 'a', 0o600);
      try {
        const row = [date, rel.slice(base.length), to, sha256, reason].join('\t') + '\n';
        await log.writeFile(((await log.stat()).size ? '' : asideHeader) + row);
        await log.sync();
      } finally { await log.close(); }
      await fs.unlink(file);
    } catch (error) {
      await fs.unlink(join(directory, name)); // Not recorded, not moved: the first name still holds it.
      throw error;
    }
    return { to };
  }
}
