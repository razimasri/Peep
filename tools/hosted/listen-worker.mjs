// Hears the opening of recordings waiting in a library's import folder and
// compares it with the printed transcripts already in its repository. Reads the
// library only; each finding is one JSON line on stdout (listener.mjs).
// node listen-worker.mjs LIBRARY PROGRAM MODEL THREADS, known findings on stdin.
import { promises as fs, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseFileName } from '../../webui/whiskers/identification.js';
import { listeningSpans } from './listening-spans.mjs';
import { probeMp3 } from '../../webui/whiskers/media.js';

// Raise when the rules below change, so unsettled recordings are heard again.
export const RULES = 3;
// A clear match: most of what was heard is in the transcript, and far less of it
// is in any transcript with other words (roadmap/materials.md, M7).
const SCORE = .7, LEAD = 1.5;
const recordingTypes = ['sf', 'su'];

export function claimOf(name) {
  const m = parseFileName(name);
  if (!m?.syllabus || m.syllabus.length !== 1 || !m.year || !m.session || !m.paper) return null;
  return { type:m.type, code:m.syllabus[0], session:m.session, year:m.year, paper:m.paper, variant:m.timezone ?? '',
    key:`${m.syllabus[0]}_${m.session}${m.year}_${m.paper}${m.timezone ?? ''}` };
}

const letters = text => text.normalize('NFKD').toLowerCase().replace(/[^\p{L}]+/gu, '');
// Hindi by its consonants. The recogniser hears it well but mostly writes it in Urdu
// or Latin letters, so every script is brought to the same few sounds.
const sounds = new Map(Object.entries({ k:'कखکقخ', g:'गघگغ', c:'चछچ', j:'जझجزذضظژ', t:'टठतथٹتطة', d:'डढदधڈد', n:'नणنں', p:'पफپف',
  b:'बभب', m:'मم', r:'रرڑ', l:'लل', s:'शषसسشصث' }).flatMap(([sound, signs]) => [...signs, sound].map(sign => [sign, sound])));
const consonants = text => [...text.normalize('NFKC').normalize('NFD').replace(/[डढ]\u093c/g, 'र').toLowerCase()
  .replace(/sh/g, 's').replace(/ch/g, 'c').replace(/([kgtdpbj])h/g, '$1').replace(/q/g, 'k').replace(/z/g, 'j').replace(/f/g, 'p')]
  .map(sign => sounds.get(sign) ?? '').join('').replace(/(.)\1+/g, '$1');
// Runs of five letters; of three where a letter is a whole syllable or word, of six consonants.
function runs(text, size, plainText) {
  const plain = plainText(text), found = new Set();
  for (let i = 0; i + size <= plain.length; i++) found.add(plain.slice(i, i + size));
  return found;
}
const shared = (a, b) => { let n = 0; for (const run of a) if (b.has(run)) n++; return n; };

// texts: transcript text by paper key, all of one syllabus. Runs that every
// transcript has (the instructions) count for little.
export function library(texts) {
  const joined = [...texts.values()].join('').slice(0, 20000);
  const hindi = (joined.match(/\p{Script=Devanagari}/gu)?.length ?? 0) > joined.length / 10;
  // The English instructions between the lines would read as Hindi sounds.
  const plain = hindi ? consonants : letters, printed = text => hindi ? text.replace(/[a-z]+/gi, '') : text;
  const size = hindi ? 6 : (joined.match(/[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]/gu)?.length ?? 0) > joined.length / 10 ? 3 : 5;
  const papers = new Map([...texts].map(([key, text]) => [key, runs(printed(text), size, plain)]).filter(([, found]) => found.size > 300));
  const count = new Map();
  for (const found of papers.values()) for (const run of found) count.set(run, (count.get(run) ?? 0) + 1);
  return { size, papers, count, plain };
}

export function compare(heard, own, { size, papers, count, plain }) {
  const mine = papers.get(own), said = [...runs(heard, size, plain)].filter(run => count.has(run));
  if (!mine) return null;
  const weight = run => Math.log(1 + papers.size / count.get(run)), total = said.reduce((sum, run) => sum + weight(run), 0) || 1;
  let next = { key:null, score:0 }, score = 0;
  const same = [];
  for (const [key, found] of papers) {
    const value = said.reduce((sum, run) => found.has(run) ? sum + weight(run) : sum, 0) / total;
    if (key === own) score = value;
    // Several papers can print the same words; the filename chooses among those.
    else if (shared(mine, found) > .9 * Math.min(mine.size, found.size)) same.push(key);
    else if (value > next.score) next = { key, score:value };
  }
  return { runs:said.length, score, next, same, clear:said.length >= 150 && score >= SCORE && score >= LEAD * next.score };
}

// What the announcement says against the filename. Silence is not a contradiction.
const months = { march:'m', june:'s', november:'w' }, digits = { one:'1', two:'2', three:'3', four:'4', five:'5' };
// Languages the recogniser knows, by the names exams and announcements use.
const languages = { afrikaans:'af', arabic:'ar', bengali:'bn', chinese:'zh', dutch:'nl', english:'en', french:'fr', german:'de', greek:'el', hindi:'hi',
  indonesian:'id', italian:'it', japanese:'ja', korean:'ko', malay:'ms', mandarin:'zh', portuguese:'pt', russian:'ru', spanish:'es', swahili:'sw',
  tamil:'ta', thai:'th', turkish:'tr', urdu:'ur' };
export const languageOf = subject => languages[/^\p{L}+/u.exec(subject ?? '')?.[0].toLowerCase()];
// "examination in Hindi as a second language"; a name misheard says nothing.
const announced = text => { for (const [, name] of text.matchAll(/\bin (\p{L}+)/gu)) if (languageOf(name)) return name; };
export function contradiction(announcement, claim) {
  const text = announcement.toLowerCase(), found = [];
  const session = /\b(march|june|november)\W{0,3}(20\d\d)\b/.exec(text);
  if (session && (months[session[1]] !== claim.session || session[2].slice(2) !== claim.year)) found.push(session[0]);
  // "Paper two" is often heard as "pay for two".
  const paper = /\b(?:paper|pay for)\W{0,3}(\d|one|two|three|four|five)\b/.exec(text);
  if (paper && (digits[paper[1]] ?? paper[1]) !== claim.paper) found.push(paper[0]);
  const name = announced(text);
  if (name && claim.language && languageOf(name) !== claim.language) found.push('in ' + name);
  return found.join(', ');
}

let program, model, threads, area;
async function hear(bytes, language) {
  const file = join(area, 'opening.mp3');
  await fs.writeFile(file, bytes);
  return new Promise((resolve, reject) => {
    const child = spawn(program, ['-m', model, '-f', file, '-l', language, '-t', threads, '-np', '-nt', '-sns', '-mc', '0', '-bs', '1', '-bo', '1', '-nf'], { stdio:['ignore', 'pipe', 'ignore'] });
    const parts = [];
    child.stdout.on('data', part => parts.push(part));
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve(Buffer.concat(parts).toString().replace(/\s+/g, ' ').trim()) : reject(new Error(`The speech recogniser stopped (${code}).`)));
  });
}

// Full-audio recognition is separate from the identity check. Failure must
// not turn an already verified recording into a rejected import.
async function timedSpans(bytes, language, printed) {
  const path = join(area, "recording.mp3");
  await fs.writeFile(path, bytes);
  const output = join(area, 'timed');
  await fs.rm(output + '.json', { force: true });
  try {
    await new Promise((resolve, reject) => {
      const child = spawn(program, ['-m', model, '-f', path, '-l', language, '-t', threads,
        '-np', '-oj', '-of', output], { stdio: 'ignore' });
      child.on('error', reject);
      child.on('close', code => code === 0 ? resolve() : reject(new Error(`Timestamp recognition stopped (${code}).`)));
    });
    const { transcription } = JSON.parse(await fs.readFile(output + '.json', 'utf8'));
    return listeningSpans(printed, transcription);
  } finally {
    await Promise.all([path, output + '.json'].map(file => fs.rm(file, { force: true })));
  }
}

export async function listen(bytes, claim, transcripts) {
  const probe = probeMp3(bytes);
  if (!probe) throw new Error('Not a readable MP3.');
  // Cut on time without decoding: a decoder finds the next frame by itself.
  const first = probe.evidence.first_frame, rate = probe.duration_ms ? (bytes.length - first) / (probe.duration_ms / 1000) : 16000;
  // The first frame can state the whole recording's length: a cut that kept it
  // would be padded with that much silence.
  const start = first + (probe.evidence.header ? 1500 : 0);
  const cut = (from, to) => bytes.subarray(start + Math.floor(from * rate), start + Math.floor(to * rate));
  // The announcement is in English; the language after it is the exam's, unless
  // another is announced, and found from the sound where neither is known.
  const announcement = await hear(cut(0, 30), 'en');
  const language = languageOf(announced(announcement.toLowerCase())) ?? claim.language ?? 'auto';
  let text = await hear(cut(25, 300), language), match = compare(text, claim.key, transcripts);
  // Some begin with minutes of instructions every paper shares.
  if (!match.clear && match.score > match.next.score) {
    text += ' ' + await hear(cut(300, 600), language);
    match = compare(text, claim.key, transcripts);
  }
  const against = contradiction(announcement, claim);
  const { runs:amount, score, next, same, clear } = match;
  return { result:against ? 'contradicts' : clear ? 'match' : 'unclear', announcement:announcement.slice(0, 300), against, opening:text.slice(0, 300),
    score:Number(score.toFixed(2)), next:next.key, next_score:Number(next.score.toFixed(2)), same, runs:amount };
}

async function* files(folder) {
  for (const entry of await fs.readdir(folder, { withFileTypes:true }).catch(() => [])) {
    if (entry.name.startsWith('.')) continue;
    if (entry.isDirectory()) yield* files(join(folder, entry.name));
    else if (entry.isFile()) yield join(folder, entry.name);
  }
}

export async function readTranscript(path) {
  const { Document } = await import('../../webui/vendor/mupdf-1.28.6/dist/mupdf.js');
  const document = Document.openDocument(await fs.readFile(path), 'application/pdf');
  try {
    let text = '';
    for (let i = 0; i < document.countPages(); i++) {
      const page = document.loadPage(i);
      text += page.toStructuredText().asText() + '\n';
      page.destroy();
    }
    return text;
  } finally { document.destroy(); }
}

async function main(root) {
  const known = JSON.parse(await new Response(process.stdin).text() || '{}');
  const say = value => process.stdout.write(JSON.stringify(value) + '\n');
  // A verified transcript is kept under its paper's own name (sourcePath in whiskers/catalogue.js).
  const printed = new Map();
  async function readFolders(code) {
    const cambridge = join(root, 'repository', 'Cambridge'), found = new Map();
    for (const level of await fs.readdir(cambridge).catch(() => []))
      for (const folder of await fs.readdir(join(cambridge, level)).catch(() => []))
        if (folder.split('+').includes(code)) for await (const path of files(join(cambridge, level, folder))) {
          const name = path.split('/').pop(), claim = /_qr_\d+\.pdf$/.test(name) && claimOf(name);
          if (claim) found.set(claim.key, path);
        }
    printed.set(code, found);
  }
  const syllabuses = JSON.parse(await fs.readFile(new URL('../../webui/whiskers/cambridge_syllabi.json', import.meta.url), 'utf8'));
  const waiting = [], seen = [];
  for await (const path of files(join(root, 'import'))) {
    if (!/\.mp3$/i.test(path)) continue;
    const at = relative(root, path), claim = claimOf(path.split('/').pop());
    if (claim) claim.language = languageOf((syllabuses[claim.code] ?? syllabuses.syllabi?.[claim.code])?.subject);
    seen.push(at);
    if (!claim || !recordingTypes.includes(claim.type)) continue;
    const { size, mtimeMs } = await fs.stat(path), modified = Math.floor(mtimeMs), old = known[at];
    if (old && old.size === size && old.modified === modified && (old.rules === RULES || old.result === 'match')) continue;
    if (!printed.has(claim.code)) await readFolders(claim.code);
    if (printed.get(claim.code).has(claim.key)) waiting.push({ path, at, claim, size, modified });
  }
  say({ seen, waiting:waiting.length });
  // Newest first, one syllabus at a time so its transcripts are read once.
  const newest = claim => claim.year + { m:1, s:2, w:3 }[claim.session];
  const codes = new Map();
  for (const item of waiting) codes.set(item.claim.code, [...codes.get(item.claim.code) ?? [], item]);
  for (const [code, items] of codes) {
    const texts = new Map();
    for (const [key, path] of printed.get(code)) texts.set(key, await readTranscript(path).catch(() => ''));
    const transcripts = library(texts);
    for (const { path, at, claim, size, modified } of items.sort((a, b) => newest(b.claim).localeCompare(newest(a.claim)))) {
      const found = { at, size, modified, rules:RULES, paper:claim.key };
      try {
        if (!transcripts.papers.has(claim.key)) throw new Error('Its transcript has too little readable text.');
        const bytes = await fs.readFile(path);
        found.sha256 = createHash('sha256').update(bytes).digest('hex');
        Object.assign(found, await listen(bytes, claim, transcripts));
        if (found.result === 'match') {
          found.transcript = createHash('sha256').update(await fs.readFile(printed.get(code).get(claim.key))).digest('hex');
          try {
            const spans = await timedSpans(bytes, languageOf(announced(found.announcement.toLowerCase())) ?? claim.language ?? 'auto', texts.get(claim.key));
            found.alignment = { version: 1, spans, status: spans.length ? 'proposed' : 'no-clear-cues' };
          } catch (error) {
            found.alignment = { version: 1, spans: [], status: 'failed', message: error.message.slice(0, 200) };
          }
        }
      } catch (error) { Object.assign(found, { result:'failed', message:error.message.slice(0, 200) }); }
      say(found);
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  let root;
  [root, program, model, threads] = process.argv.slice(2);
  area = await fs.mkdtemp(join(tmpdir(), 'peep-listen-'));
  process.once('SIGTERM', () => { rmSync(area, { recursive:true, force:true }); process.exit(); });
  try { await main(root); } finally { await fs.rm(area, { recursive:true, force:true }); }
}
