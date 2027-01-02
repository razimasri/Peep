#!/usr/bin/env node
// Import progress in the terminal: node tools/hosted/progress.mjs [--once]
// Reads the server's last report only; it never opens or claims the library.
import { appendFileSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join, basename } from 'node:path';
import { progressFile } from './progress-file.mjs';

const config = process.env.PEEP_CONFIG ?? join(process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), 'peep-hosted');
const file = progressFile(config);
const once = process.argv.includes('--once');
const number = value => value == null ? '?' : Number(value).toLocaleString('en');
const span = seconds => seconds < 60 ? `${Math.round(seconds)}s` : seconds < 3600 ? `${Math.floor(seconds / 60)}m ${Math.round(seconds % 60)}s`
  : seconds < 172800 ? `${Math.floor(seconds / 3600)}h ${Math.floor(seconds % 3600 / 60)}m` : `${(seconds / 86400).toFixed(1)} days`;
// Names come from files: nothing in them may steer the terminal.
const plain = text => String(text ?? '').replace(/[\x00-\x1f\x7f-\x9f]/g, '');

// When the running importer started: its container's own start.
let started, startedAt = -Infinity;
function importerStart() {
  if (performance.now() - startedAt < 30000) return started;
  startedAt = performance.now();
  const docker = (...args) => execFileSync('docker', args, { encoding:'utf8', timeout:5000, stdio:['ignore', 'pipe', 'ignore'] }).trim();
  try {
    const id = docker('ps', '-q', '--filter', 'name=^peep-import-', '--filter', 'label=peep.server=' + /-([0-9a-f]+)\.json$/.exec(file)[1]).split('\n')[0];
    started = id ? Date.parse(docker('inspect', '-f', '{{.State.StartedAt}}', id)) || undefined : undefined;
  } catch { started = undefined; }
  return started;
}

// Documents in the import folder the importer has still to check: file names
// against the server's own list of checked files. A check by an earlier version
// counts as none where the importer checks again (intake.js boardsCurrent); the
// list's last check tells the running version. Once a minute; no file is opened.
const SAMPLE = 60000, WINDOW = 6 * 3600000, ENOUGH = 10 * 60000;
let folder, folderAt = -Infinity;
function importFolder() {
  if (performance.now() - folderAt < SAMPLE) return folder;
  folderAt = performance.now();
  try {
    const library = JSON.parse(readFileSync(join(config, 'importer.json'), 'utf8')).path;
    const root = join(readFileSync(join(config, 'root'), 'utf8').trim(), library);
    const checks = new Map();
    let latest;
    for (const line of readFileSync(join(config, 'import-checked.jsonl'), 'utf8').split('\n')) {
      let row;
      try { row = JSON.parse(line); } catch { continue; }
      if (!row.path) continue;
      if (row.gone) { checks.delete(row.path); continue; }
      const { runtime, boards, classification } = row;
      if (runtime) latest = { runtime, boards };
      checks.set(row.path, { runtime, boards, settled:(classification?.board ?? 'Cambridge') === 'Cambridge' && classification?.validation?.state === 'verified' });
    }
    const looked = path => {
      const check = checks.get(path);
      return check && check.runtime === latest?.runtime && (check.settled || check.boards === latest.boards);
    };
    let total = 0, left = 0;
    const walk = path => {
      for (const entry of readdirSync(join(root, path), { withFileTypes:true })) {
        const child = path + '/' + entry.name;
        // Syllabuses and their readings are not in the importer's walk.
        if (entry.isDirectory()) { if (child !== 'import/syllabi') walk(child); }
        else if (/\.(pdf|mp3|zip)$/i.test(entry.name)) { total++; if (!looked(child)) left++; }
      }
    };
    walk('import');
    folder = { total, left };
  } catch { folder = undefined; }
  return folder;
}

// Both counts once a minute while a monitor is open, in the same memory folder
// as the report, so closing the monitor does not lose what it measured.
const historyFile = file?.replace(/\.json$/, '-queue.jsonl');
function measured(start, at, queue, files, more) {
  let samples = [];
  try {
    samples = readFileSync(historyFile, 'utf8').split('\n').filter(Boolean)
      .flatMap(line => { try { return [JSON.parse(line)]; } catch { return []; } });
  } catch { /* None yet. */ }
  const kept = samples.filter(sample => sample.at > at - WINDOW), last = kept.at(-1);
  if (!last || at - last.at >= SAMPLE || last.start !== start) {
    kept.push({ start, at, left:queue, check:files, ...more });
    try {
      if (kept.length <= samples.length) writeFileSync(historyFile, kept.map(sample => JSON.stringify(sample) + '\n').join(''), { mode:0o600 });
      else appendFileSync(historyFile, JSON.stringify(kept.at(-1)) + '\n', { mode:0o600 });
    } catch { /* Measured again next time. */ }
  }
  return kept;
}

// A count's own change says when it ends: it holds what is added as well as
// what is done. Saves cannot say it: a new import was mostly never in the queue.
function forecast(first, at, left) {
  if (left === 0) return ['  Finish       done'];
  const time = first ? at - first.at : 0;
  if (time < ENOUGH) return [`  Finish       measuring, ready in ${span((ENOUGH - time) / 1000)}`];
  const change = left - first.left, hourly = change / time * 3600000, sign = change > 0 ? '+' : '';
  return [
    `  Change       ${sign}${number(change)} in the last ${span(time / 1000)}   (${sign}${number(Math.round(hourly))} an hour)`,
    change < 0 ? `  Finish       about ${span(left / -change * time / 1000)}, ${new Date(Date.now() + left / -change * time).toLocaleString([], { weekday:'short', day:'numeric', month:'short', hour:'2-digit', minute:'2-digit' })}`
      : `  Finish       no date: ${change ? 'growing' : 'not getting shorter'}`];
}

// What new versions change, papers read again and maths, from the importer's own
// plan (webui/whiskers.js). An importer from before it reported them gives none.
const percent = share => `${Math.floor(share * 100)}%`;
function finding(updates, samples, start, at) {
  const { judged } = updates.progress ?? {};
  if (judged == null) return updates.checking ? ['Finding        documents to read again', ''] : [];
  // Measured since it last began from the start.
  const own = samples.filter(sample => sample.start === start && sample.judged != null), begun = own.findLastIndex((sample, i) => i && sample.judged < own[i - 1].judged);
  const from = own[Math.max(0, begun)], gone = from ? judged - from.judged : 0, time = from ? at - from.at : 0;
  return [`Finding        ${percent(judged)} of the documents compared with the new versions`,
    `  Finish       ${gone > 0 && time >= 2 * SAMPLE ? `about ${span((1 - judged) / gone * time / 1000)}; papers are read again after that` : 'measuring; papers are read again after that'}`, ''];
}
function speed(samples, start, at, updated) {
  const from = samples.find(sample => sample.start === start && sample.updated != null && sample.at > at - 1800000), time = from ? at - from.at : 0;
  return time < 2 * SAMPLE ? 'measuring' : `${number(Math.round((updated - from.updated) / time * 3600000))} an hour   (${number(updated - from.updated)} in the last ${span(time / 1000)})`;
}
function details({ progress, checking, now } = {}, output, samples, start, at) {
  const { counts, held, judged, read, same } = progress ?? {};
  return [`  Speed        ${speed(samples, start, at, output.updates ?? 0)}${checking && judged != null && !now ? ' · in turn with Finding' : ''}`,
    ...(read ? [`  Unchanged    ${number(same)} of ${number(read)} read again gave the stored result and were only noted`] : []),
    ...(counts?.known ? [`  Will change  about ${number(counts.expected)} of ${number(counts.known)} whose kind was read before`] : []),
    ...(counts?.unaffected ? [`  Not needed   ${number(counts.unaffected)} older, but no new version affects them`] : []),
    ...(held ? [`  Held         ${number(held)} for you to look at`] : [])];
}
function maths({ progress, beside } = {}, at) {
  if (!progress?.maths) return [];
  const { left, unsaved, off, since } = progress.maths;
  return [`Maths check    ${off ? plain(off) : left ? `${number(left)} ${left === 1 ? 'paper' : 'papers'} left, by a worker of its own` : 'nothing waits'}${unsaved ? ` · ${number(unsaved)} read, to be saved` : ''}`,
    ...(beside ? [`  Now          ${plain(basename(beside))}${since ? ` (${span(Math.max(0, at - since) / 1000)})` : ''}`] : []), ''];
}
function filling({ progress } = {}) {
  const names = { coverage:'Catalogue', papers:'Explorer by paper', points:'Explorer by syllabus' };
  const left = Object.entries(progress?.filled ?? {}).filter(([, share]) => share != null);
  return left.length ? [`Counts         ${left.map(([name, share]) => `${names[name] ?? plain(name)} ${percent(share)}`).join(' · ')}   (filled between saves, for faster opening)`, ''] : [];
}

function lines() {
  let state;
  try { state = JSON.parse(readFileSync(file, 'utf8')); }
  catch { return ['No report from the importer yet. Is Hosted running?']; }
  const { workers = {}, output = {}, imports = {}, updates = {}, finished = [] } = state;
  const age = (Date.now() - state.at) / 1000, recent = output.recent ?? 0;
  const status = age > 20 ? `NO REPORT for ${span(age)}` : state.error ? `ERROR: ${plain(state.error)}` : state.reopen ? 'Stopped: library needs reopening'
    : state.paused ? 'Paused' : 'Running';
  const start = importerStart(), running = start && state.at - start;
  const saved = (output.papers ?? 0) + (output.schemes ?? 0) + (output.updates ?? 0) + (output.readings ?? 0);
  const live = age <= 20 && !state.error && !state.paused;
  // A new importer counts its re-reads again from nothing, and reports none until
  // it has; the folder's count carries on.
  const again = updates.remaining ?? 0, counted = Boolean(start && (again || (!imports.scanning && state.at - start > ENOUGH))), files = importFolder();
  const samples = live ? measured(start, state.at, counted ? again : undefined, files?.left, { updated:output.updates ?? 0, judged:updates.progress?.judged ?? undefined }) : [];
  const againFrom = samples.find(sample => sample.start === start && sample.left);
  // Measured from the last time many files were added, or were to be checked again.
  const counts = samples.filter(sample => sample.check != null), rise = counts.findLastIndex((sample, i) => i && sample.check > counts[i - 1].check + 500);
  const from = counts[Math.max(0, rise)], filesFrom = from && { at:from.at, left:from.check };
  const rows = [
    `Peep importer  ${status}   ${new Date().toLocaleTimeString()}`,
    `Started        ${start ? `${span((Date.now() - start) / 1000)} ago, ${new Date(start).toLocaleTimeString()}` : 'unknown'}`, '',
    ...(updates.problem ? [`Problem        ${plain(updates.problem.name)}${updates.problem.retryAt ? `, tries again at ${new Date(updates.problem.retryAt).toLocaleTimeString()}` : ''}`,
      `  Reason       ${plain(updates.problem.detail) || 'not reported'}`, ''] : []),
    `Import folder  ${files ? `${number(files.left)} files still to check   (${number(files.total)} in the folder)` : 'could not be counted'}`,
    ...(live && files ? forecast(filesFrom, state.at, files.left) : []), '',
    ...(live ? finding(updates, samples, start, state.at) : []),
    `Read again     ${counted ? `${number(again)} documents${updates.progress?.judged != null ? ' found so far' : ''}` : 'not counted yet'}`,
    ...(live ? details(updates, output, samples, start, state.at) : []),
    ...(live && counted ? forecast(againFrom, state.at, again) : []), '',
    ...(live ? [...maths(updates, state.at), ...filling(updates)] : []),
    `Since start    ${number(saved)} saves${running > 0 ? `   (${number(Math.round(saved / running * 3600000))} an hour)` : ''}`,
    `Last 5 min     ${number(recent)} saves   (${number(recent * 12)} an hour)`,
    `Last save      ${output.last == null ? 'none yet' : span(output.last + age) + ' ago'}`,
    `Saved          ${number(output.papers)} papers · ${number(output.schemes)} schemes · ${number(output.updates)} read again · ${number(output.readings)} syllabuses`,
    `Attention      ${number((imports.attentionTotal ?? 0) + (updates.attentionTotal ?? 0))}`, '',
    `Now            ${plain(basename(imports.now ?? updates.now ?? '')) || '-'}`,
    `Step           ${plain(workers.stage) || '-'}${workers.seconds == null ? '' : ` (${span(workers.seconds)})`}`,
    `Workers        ${workers.extracting ?? 0} extracting · ${workers.checking ?? 0} checking · ${workers.prepared ?? 0} ready to save`,
  ];
  if (finished.length) rows.push('', 'Recent', ...finished.map(item =>
    `  ${item.at ? new Date(item.at).toLocaleTimeString() : ''}  ${plain(item.outcome)}  ${plain(basename(item.name ?? ''))}`));
  return rows;
}

if (once || !process.stdout.isTTY) console.log(lines().join('\n'));
else {
  const draw = () => {
    const { columns = 80, rows = 24 } = process.stdout;
    process.stdout.write('\x1b[H\x1b[2J' + [...lines(), '', 'Ctrl+C to close (imports carry on)'].slice(0, rows - 1).map(line => line.slice(0, columns)).join('\n'));
  };
  draw();
  setInterval(draw, 2000);
}
