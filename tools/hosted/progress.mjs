#!/usr/bin/env node
// Import progress in the terminal: node tools/hosted/progress.mjs [--once]
// Reads the server's last report only; it never opens or claims the library.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, basename } from 'node:path';
import { progressFile } from './progress-file.mjs';

const file = progressFile(process.env.PEEP_CONFIG ?? join(process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), 'peep-hosted'));
const once = process.argv.includes('--once');
const number = value => value == null ? '?' : Number(value).toLocaleString('en');
const span = seconds => seconds < 60 ? `${Math.round(seconds)}s` : seconds < 3600 ? `${Math.floor(seconds / 60)}m ${Math.round(seconds % 60)}s`
  : seconds < 172800 ? `${Math.floor(seconds / 3600)}h ${Math.floor(seconds % 3600 / 60)}m` : `${(seconds / 86400).toFixed(1)} days`;
// Names come from files: nothing in them may steer the terminal.
const plain = text => String(text ?? '').replace(/[\x00-\x1f\x7f-\x9f]/g, '');

function lines() {
  let state;
  try { state = JSON.parse(readFileSync(file, 'utf8')); }
  catch { return ['No report from the importer yet. Is Hosted running?']; }
  const { workers = {}, output = {}, imports = {}, updates = {}, finished = [] } = state;
  const age = (Date.now() - state.at) / 1000, recent = output.recent ?? 0;
  const left = (imports.remaining ?? 0) + (updates.remaining ?? 0);
  const status = age > 20 ? `NO REPORT for ${span(age)}` : state.error ? `ERROR: ${plain(state.error)}` : state.reopen ? 'Stopped: library needs reopening'
    : state.paused ? 'Paused' : 'Running';
  const rows = [
    `Peep importer   ${status}   ${new Date().toLocaleTimeString()}`, '',
    `Queue       ${number(left)}   (${number(imports.remaining)} to import${imports.scanning ? ', still finding files' : ''} · ${number(updates.remaining)} to read again)`,
    `Speed       ${recent} saves in the last 5 min${recent ? `   (about ${number(recent * 12)} an hour)` : ''}`,
    ...(recent && left && !state.paused && age <= 20 ? [`Time left   about ${span(left / recent * 300)} at this speed`] : []),
    `Last save   ${output.last == null ? 'none yet' : span(output.last + age) + ' ago'}`,
    `Saved       ${number(output.papers)} papers · ${number(output.schemes)} schemes · ${number(output.updates)} read again · ${number(output.readings)} syllabuses   (since the importer started)`,
    `Attention   ${number((imports.attentionTotal ?? 0) + (updates.attentionTotal ?? 0))}`, '',
    `Now         ${plain(basename(imports.now ?? updates.now ?? '')) || '-'}`,
    `Step        ${plain(workers.stage) || '-'}${workers.seconds == null ? '' : ` (${span(workers.seconds)})`}`,
    `Workers     ${workers.extracting ?? 0} extracting · ${workers.checking ?? 0} checking · ${workers.prepared ?? 0} ready to save`,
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
