// Read a bounded catalogue request in native SQLite, off the server thread.
import { closeSync, constants, openSync, readFileSync, readSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { readAssetPage, readCataloguePage, readFileSubjects, readPaperTree, readSyllabusDirectory } from '../../webui/question-catalogue.js';

const { file, request } = JSON.parse(readFileSync(0, 'utf8'));
const header = Buffer.alloc(4);
const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW);
try {
  if (readSync(fd, header, 0, header.length, 24) !== header.length) throw new Error('Incomplete SQLite header');
} finally { closeSync(fd); }
const db = new DatabaseSync(file, { readOnly:true });
function statement(sql) {
  const query = db.prepare(sql);
  query.setReturnArrays(true);
  return query;
}
const adapter = {
  changeCounter: () => header.readUInt32BE(),
  exec(sql, args = []) { return [{ values:statement(sql).all(...args) }]; },
  execute({ sql, bind, callback }) {
    for (const row of statement(sql).iterate(...bind)) if (callback(row) === false) break;
  }
};
function read() {
  if (request.operation === 'syllabuses') return { syllabuses:readSyllabusDirectory(adapter) };
  if (request.operation === 'papers') return { tree:readPaperTree(adapter) };
  if (request.operation === 'fileSubjects') return { subjects:readFileSubjects(adapter) };
  if (request.operation === 'assets') return { assets:readAssetPage(adapter, request.filters) };
  return { page:readCataloguePage(adapter, request) };
}
try {
  db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; PRAGMA busy_timeout=0; BEGIN');
  console.log(JSON.stringify(read()));
} finally { db.close(); }
