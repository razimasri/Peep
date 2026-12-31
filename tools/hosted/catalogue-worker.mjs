// Read a bounded catalogue request in native SQLite, off the server thread.
import { closeSync, constants, openSync, readFileSync, readSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { enrichQuestionPage, readQuestionPage } from '../../webui/browse-questions.js';
import { questionTotal } from '../../webui/library-listing.js';
import { readAssetPage, readFileSubjects, readSyllabusDirectory } from '../../webui/question-catalogue.js';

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
  if (request.operation === 'fileSubjects') return { subjects:readFileSubjects(adapter) };
  if (request.operation === 'assets') return { assets:readAssetPage(adapter, request.filters) };
  const { snapshot, limit, move, aroundId, after, before, last, count } = request;
  const position = { limit, aroundId, after, before, last };
  if (move?.direction === 'last') position.last = true;
  if (move?.direction === 'prev' || move?.direction === 'next')
    position[move.direction === 'prev' ? 'before' : 'after'] = { snapshot, id:move.edge };
  let page = readQuestionPage(adapter, snapshot, position);
  if (count) {
    const total = questionTotal(adapter);
    if (move && total && !page.rows.length)
      page = readQuestionPage(adapter, snapshot, { limit, last:move.direction === 'next' });
    const start = page.prev && !page.next ? total - page.rows.length : page.prev
      ? statement('SELECT count(*) FROM question WHERE id < ?').get(page.rows[0].id)[0] : 0;
    if (!start) page.prev = null;
    if (start + page.rows.length === total) page.next = null;
    Object.assign(page, { total, start });
  }
  return { page:enrichQuestionPage(adapter, page) };
}
try {
  db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; PRAGMA busy_timeout=0; BEGIN');
  console.log(JSON.stringify(read()));
} finally { db.close(); }
