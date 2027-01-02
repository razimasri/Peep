// The importer's latest report, for tools/hosted/progress.mjs. Kept in memory
// (the user's runtime folder), so neither the library nor a disk is touched.
import { createHash } from 'node:crypto';
import { writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';

export function progressFile(config) {
  const folder = process.env.XDG_RUNTIME_DIR;
  return folder && join(folder, `peep-progress-${createHash('sha256').update(config ?? '').digest('hex').slice(0, 16)}.json`);
}

export function keepProgress(file, state) {
  if (!file) return;
  const { sources, finished = [], workers, output, queue, paused, requestedPause, error, reopen } = state;
  const part = ({ now, beside, remaining, scanning, done, total, attentionTotal, attention, checking, progress } = {}) => {
    // Why library updates wait (webui/whiskers.js), and until when.
    const problem = attention?.find(({ key }) => key === 'update-issue');
    return { now:now?.name, beside:beside?.name, checking, progress, remaining, scanning, done, total, attentionTotal,
      problem:problem && { name:problem.name, detail:problem.detail?.slice(0, 500), retryAt:problem.retryAt } };
  };
  try {
    writeFileSync(file + '.new', JSON.stringify({ at:Date.now(), workers, output, queue, paused:paused || requestedPause, error, reopen,
      imports:part(sources?.imports), updates:part(sources?.updates),
      finished:finished.slice(0, 5).map(({ name, at, outcome }) => ({ name, at, outcome })) }), { mode:0o600 });
    renameSync(file + '.new', file);
  } catch { /* Only a monitor misses it. */ }
}
