// An optional Hosted search request. The parent checks the physical file
// version before and after this short, read-only SQLite transaction.
import { openSync, readSync, readFileSync, closeSync, constants } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { hasQuestionSearch } from '../../webui/library-listing.js';
import { searchBatch, searchTotal } from '../../webui/question-search.js';

const { file, term, edge, reverse, count, locale } = JSON.parse(readFileSync(0, 'utf8'));
function search() {
  // Match the browser's locale-sensitive normalisation; otherwise it must
  // use its own bounded scan.
  if (locale !== Intl.DateTimeFormat().resolvedOptions().locale) return null;
  const header = Buffer.alloc(4);
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    if (readSync(fd, header, 0, header.length, 24) !== header.length) return null;
  } finally { closeSync(fd); }
  const db = new DatabaseSync(file, { readOnly:true });
  try {
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; PRAGMA busy_timeout=0; BEGIN');
    const adapter = {
      changeCounter: () => header.readUInt32BE(),
      exec(sql, args = []) {
        const statement = db.prepare(sql);
        statement.setReturnArrays(true);
        return [{ values:statement.all(...args) }];
      }
    };
    if (!hasQuestionSearch(adapter)) return null;
    const page = searchBatch(adapter, term, edge, reverse);
    return count ? { ...page, total:searchTotal(adapter, term) } : page;
  } finally { db.close(); }
}

console.log(JSON.stringify(search()));
