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
import { parseIbRecordingName, paperVariant } from '../../webui/whiskers/ib-identification.js';
import { listeningSpans } from './listening-spans.mjs';
import { probeMp3 } from '../../webui/whiskers/media.js';

// Raise when the rules below change, so unsettled recordings are heard again.
export const RULES = 5;
// A clear match: most of what was heard is in the transcript, and far less of it
// is in any transcript with other words (roadmap/materials.md, M7).
const SCORE = .7, LEAD = 1.5, ENOUGH = 150;
const recordingTypes = ['sf', 'su'];

export function claimOf(name) {
  const m = parseFileName(name);
  if (!m?.syllabus || m.syllabus.length !== 1 || !m.year || !m.session || !m.paper) return null;
  return { type:m.type, code:m.syllabus[0], session:m.session, year:m.year, paper:m.paper, variant:m.timezone ?? '',
    key:`${m.syllabus[0]}_${m.session}${m.year}_${m.paper}${m.timezone ?? ''}` };
}

// IB recordings have no printed transcript, but say themselves which paper they
// are: "This recording accompanies the Language B higher level examination,
// paper 2, listening comprehension for Swahili, May 2024."
function ibClaimOf(name) {
  const m = parseIbRecordingName(name);
  return m && { board:'IB', type:m.type, code:m.syllabus[0], session:m.session, year:m.year, paper:m.paper, course:m.subject_name.endsWith('ab initio') ? 'ab initio' : 'B',
    spoken:m.spoken, key:[m.syllabus[0], m.session + m.year, m.paper, paperVariant(m)].filter(Boolean).join('_') };
}
// Each part said must fit the name, and all must be said: one left out or
// misheard leaves the recording to a person.
const misheard = { finish:'finnish', kazak:'kazakh', easyzulu:'isizulu', isisulu:'isizulu', izulu:'isizulu', zulu:'isizulu' };
export function announcedIbPaper(announcement, claim) {
  const text = announcement.toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').replace(/\b(higher|standard) level\b/g, '$1level');
  const course = /\bab ?init\w*/.test(text) ? 'ab initio' : /\blanguage b\b/.test(text) ? 'B' : null;
  const level = /\b(higher|standard)level\b/.exec(text)?.[1], paper = /\bpaper (\d|one|two|three|to|too)\b/.exec(text)?.[1];
  const date = /\b(may|november) (?:of )?(20\d\d)\b/.exec(text), skill = /\blistening compre/.test(text);
  const names = ['cantonese', 'kiswahili', ...Object.keys(languages), ...Object.keys(misheard), ...moreLanguages];
  const said = text.split(' ').map(word => names.includes(word) ? misheard[word] ?? word : null).filter(Boolean);
  const wanted = claim.spoken.toLowerCase(), same = name => name === wanted || (wanted === 'swahili' && name === 'kiswahili');
  // A name can be heard in pieces ("form a lay", "Keiswa Healy"): look for it
  // across the spaces, by its consonants where there are enough of them.
  const named = (/\bcomprehension (.*?)(?= (?:may|november) |$)/.exec(text)?.[1] ?? '').split(' ').slice(0, 5).join('');
  const bare = word => word.replace(/[aeiouy]/g, '').replace(/(.)\1+/g, '$1');
  if (!said.length && (named.includes(wanted) || (bare(wanted).length > 3 && bare(named).includes(bare(wanted))))) said.push(wanted);
  const against = [];
  if (course && course !== claim.course) against.push(course === 'B' ? 'Language B' : course);
  if (level && (claim.paper[0] === 'H') !== (level === 'higher')) against.push(level + ' level');
  if (paper && !['2', 'two', 'to', 'too'].includes(paper)) against.push('paper ' + paper);
  if (date && (date[1].slice(0, 3) !== claim.session || date[2].slice(2) !== claim.year)) against.push(date[0]);
  if (said.length && !said.some(same)) against.push(said[0]);
  // Ab initio is set at one level, which its announcement leaves out.
  const clear = course && (level || course === 'ab initio') && paper && skill && date && said.some(same);
  return { result:against.length ? 'contradicts' : clear ? 'match' : 'unclear', against:against.join(', ') };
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
  return { runs:said.length, score, next, same, clear:said.length >= ENOUGH && score >= SCORE && score >= LEAD * next.score };
}

// Against the question papers and mark schemes, for a recording neither its transcript nor
// its announcement settles. What is heard holds the answers and many of a paper's own words;
// words most papers of the syllabus have count for little. printed: their text by paper key.
const PAPER_SCORE = .2, PAPER_LEAD = 2, TELLING = 25, UNHEARD = .1;
// Chinese, Japanese and Korean by pairs of signs: nothing printed parts their words.
const unspaced = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]{2,}/gu;
const wordsOf = text => {
  const plain = text.normalize('NFKC').toLowerCase(), found = new Set(plain.replace(unspaced, ' ').match(/[\p{L}\p{M}]{4,}|\d{2,}/gu) ?? []);
  for (const [run] of plain.matchAll(unspaced)) for (let i = 0; i + 2 <= run.length; i++) found.add(run.slice(i, i + 2));
  return found;
};
export function paperWords(printed) {
  const papers = new Map([...printed].map(([key, text]) => [key, wordsOf(text)]).filter(([, found]) => found.size > 100)), count = new Map();
  for (const found of papers.values()) for (const word of found) count.set(word, (count.get(word) ?? 0) + 1);
  return { papers, count };
}
export function comparePapers(heard, own, { papers, count }) {
  const mine = papers.get(own), said = wordsOf(heard);
  if (!mine) return null;
  const weight = word => Math.log(papers.size / count.get(word));
  const telling = (found, without) => new Set([...found].filter(word => weight(word) >= 1 && !without?.has(word)));
  const share = list => { let all = 0, got = 0; for (const word of list) { const value = weight(word); all += value; if (said.has(word)) got += value; } return all ? got / all : 0; };
  const ownWords = telling(mine), score = share(ownWords);
  let next = { key:null, score:0 }, closer = null;
  const same = [];
  for (const [key, found] of papers) {
    if (key === own) continue;
    const words = telling(found);
    // A specimen can reuse part of an exam: what it has besides counts.
    if (shared(ownWords, words) <= .75 * Math.min(ownWords.size, words.size)) { const value = share(telling(found, mine)); if (value > next.score) next = { key, score:value }; continue; }
    // Core and extended papers share most of a recording, and the extended one goes on: only
    // the words one has and the other lacks tell them apart. With few of those, the filename does.
    const theirs = telling(found, mine), ours = telling(mine, found);
    // A paper of which nothing is heard has unreadable text, or the next test finds the right one.
    if (score >= UNHEARD && ours.size >= TELLING && share(ours) < UNHEARD) closer = key;
    else if (theirs.size >= TELLING && theirs.size > ours.size && share(theirs) >= PAPER_SCORE) closer = key;
    else same.push(key);
  }
  return { score, next, same, closer, clear:!closer && papers.size >= 4 && ownWords.size >= 4 * TELLING && said.size >= 150 && score >= PAPER_SCORE && score >= PAPER_LEAD * next.score };
}

// What the announcement says against the filename. Silence is not a contradiction.
const months = { march:'m', june:'s', november:'w' }, digits = { one:'1', two:'2', three:'3', four:'4', five:'5' };
// Languages the recogniser knows, by the names exams and announcements use.
const languages = { afrikaans:'af', arabic:'ar', bengali:'bn', chinese:'zh', dutch:'nl', english:'en', french:'fr', german:'de', greek:'el', hindi:'hi',
  indonesian:'id', italian:'it', japanese:'ja', korean:'ko', malay:'ms', mandarin:'zh', portuguese:'pt', russian:'ru', spanish:'es', swahili:'sw',
  tamil:'ta', thai:'th', turkish:'tr', urdu:'ur' };
const moreLanguages = ['danish', 'finnish', 'hebrew', 'kazakh', 'norwegian', 'swedish'];
export const languageOf = subject => languages[/^\p{L}+/u.exec(subject ?? '')?.[0].toLowerCase()];
// "examination in Hindi as a second language"; a name misheard says nothing.
const announced = text => { for (const [, name] of text.matchAll(/\bin (\p{L}+)/gu)) if (languageOf(name)) return name; };
// "June 2015", "June Examination Session 2006".
const saidSession = text => /\b(march|june|november)\W{0,3}(?:examinations?\W{1,3})?(?:(?:session|series)\W{1,3})?(20\d\d)\b/.exec(text);
// "Paper two" is often heard as "pay for two"; "Paper 41" names its variant too.
const saidPaper = text => /\b(?:paper|pay for)\W{0,3}(?:(\d)([1-9])?|(?:one|two|three|four|five))\b/.exec(text.replace(/\b(paper|pay for)(\W{0,3})(one|two|three|four|five)\b/g, (all, word, gap, digit) => word + gap + digits[digit]));
// An announcement that says the exam's language and session, or that it is a
// specimen, settles the paper without a printed transcript. What it leaves out,
// mostly the variant, then rests on the filename: no recording matched to a
// transcript has had the wrong one.
export function announcesPaper(announcement, claim) {
  const text = announcement.toLowerCase();
  if (contradiction(announcement, claim) || !claim.subject || !(claim.session === 'y' ? /\bspecimen\b/.test(text) : saidSession(text))) return false;
  const words = text.split(/[^\p{L}\d]+/u).map(word => misheard[word] ?? word), subject = claim.subject.toLowerCase().split(' ')[0];
  return Boolean(words.includes(claim.code) || words.includes(subject) || (claim.language && words.some(word => languages[word] === claim.language)));
}
export function contradiction(announcement, claim) {
  const text = announcement.toLowerCase(), found = [];
  const session = saidSession(text), paper = saidPaper(text);
  if (session && (months[session[1]] !== claim.session || session[2].slice(2) !== claim.year)) found.push(session[0]);
  if (paper && ((digits[paper[1]] ?? paper[1]) !== claim.paper || (paper[2] && claim.variant && paper[2] !== claim.variant))) found.push(paper[0]);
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

// Cut on time without decoding: a decoder finds the next frame by itself.
function cutter(bytes) {
  const probe = probeMp3(bytes);
  if (!probe) throw new Error('Not a readable MP3.');
  const first = probe.evidence.first_frame, rate = probe.duration_ms ? (bytes.length - first) / (probe.duration_ms / 1000) : 16000;
  // The first frame can state the whole recording's length: a cut that kept it
  // would be padded with that much silence.
  const start = first + (probe.evidence.header ? 1500 : 0);
  return (from, to) => bytes.subarray(start + Math.floor(from * rate), start + Math.floor(to * rate));
}

export async function listen(bytes, claim, transcripts) {
  const cut = cutter(bytes);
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
  // Another transcript clearly closer: the announcement does not settle that, unless too little
  // could be compared. A specimen must be closest to its own, or say its year: a syllabus can have several.
  const dated = claim.session !== 'y' || new RegExp(`\\bfrom 20${claim.year}\\b`).test(announcement.toLowerCase());
  const settled = clear || ((score >= next.score || (dated && (amount < ENOUGH || next.score < LEAD * score))) && announcesPaper(announcement, claim));
  return { result:against ? 'contradicts' : settled ? 'match' : 'unclear', by:clear ? 'transcript' : 'announcement', announcement:announcement.slice(0, 300), against, opening:text.slice(0, 300),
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
  const printed = new Map(), exams = new Map();
  async function readFolders(code) {
    const cambridge = join(root, 'repository', 'Cambridge'), found = new Map(), sheets = new Map();
    for (const level of await fs.readdir(cambridge).catch(() => []))
      for (const folder of await fs.readdir(join(cambridge, level)).catch(() => []))
        if (folder.split('+').includes(code)) for await (const path of files(join(cambridge, level, folder))) {
          const name = path.split('/').pop(), claim = /_qr_\d+\.pdf$/.test(name) && claimOf(name);
          if (claim) found.set(claim.key, path);
          const sheet = /_(?:qp|ms)_\d+\.pdf$/.test(name) && claimOf(name);
          if (sheet) sheets.set(sheet.key, { paper:sheet.paper, files:[...sheets.get(sheet.key)?.files ?? [], path] });
        }
    printed.set(code, found);
    exams.set(code, sheets);
  }
  // The question papers and mark schemes of the components a syllabus's recordings are for, read once.
  let examWords = {};
  async function wordsFor(code, components) {
    const wanted = code + components;
    if (examWords.wanted === wanted) return examWords.words;
    const texts = new Map();
    for (const [key, { paper, files }] of exams.get(code)) if (components.includes(paper)) {
      const parts = [];
      for (const path of files) parts.push(await readTranscript(path).catch(() => ''));
      texts.set(key, parts.join('\n'));
    }
    examWords = { wanted, words:paperWords(texts) };
    return examWords.words;
  }
  const components = new Map();
  async function settleByPapers(found, bytes, claim) {
    if (claim.board || found.result === 'contradicts' || found.by === 'transcript' || !exams.get(claim.code)?.has(claim.key)) return;
    const words = await wordsFor(claim.code, [...components.get(claim.code)].sort().join('')), cut = cutter(bytes), probe = probeMp3(bytes);
    const seconds = probe.duration_ms ? probe.duration_ms / 1000 : bytes.length / 16000, language = languageOf(announced(found.announcement.toLowerCase())) ?? claim.language ?? 'auto';
    const parts = [];
    for (const from of [.22, .45, .68, .84]) parts.push(await hear(cut(from * seconds, (from + .09) * seconds), language));
    const match = comparePapers(parts.join(' '), claim.key, words);
    if (!match) return;
    found.papers = { fits:match.clear, score:Number(match.score.toFixed(2)), next:match.next.key, next_score:Number(match.next.score.toFixed(2)), same:match.same, closer:match.closer,
      compared:await Promise.all(exams.get(claim.code).get(claim.key).files.map(async path => ({ name:path.split('/').pop(), sha256:createHash('sha256').update(await fs.readFile(path)).digest('hex') }))) };
    // A name its announcement fits, variant aside, still waits where the words heard are another paper's.
    if (match.clear) found.result = 'match';
    else if (match.closer || (match.next.score >= PAPER_SCORE && match.next.score >= PAPER_LEAD * match.score)) found.result = 'unclear';
  }
  const syllabuses = JSON.parse(await fs.readFile(new URL('../../webui/whiskers/cambridge_syllabi.json', import.meta.url), 'utf8'));
  const waiting = [], announcing = [], seen = [];
  for await (const path of files(join(root, 'import'))) {
    if (!/\.mp3$/i.test(path)) continue;
    const at = relative(root, path), ib = ibClaimOf(path.split('/').pop()), claim = ib ?? claimOf(path.split('/').pop());
    if (claim && !ib) {
      claim.subject = (syllabuses[claim.code] ?? syllabuses.syllabi?.[claim.code])?.subject;
      claim.language = languageOf(claim.subject);
    }
    seen.push(at);
    if (!claim || !recordingTypes.includes(claim.type)) continue;
    const { size, mtimeMs } = await fs.stat(path), modified = Math.floor(mtimeMs), old = known[at];
    if (old && old.size === size && old.modified === modified && (old.rules === RULES || old.result === 'match')) continue;
    if (ib) { announcing.push({ path, at, claim, size, modified }); continue; }
    if (!printed.has(claim.code)) await readFolders(claim.code);
    components.set(claim.code, (components.get(claim.code) ?? new Set()).add(claim.paper));
    if (printed.get(claim.code).has(claim.key)) waiting.push({ path, at, claim, size, modified });
    else if (claim.language || moreLanguages.includes(claim.subject?.toLowerCase().split(' ')[0]) || exams.get(claim.code).has(claim.key)) announcing.push({ path, at, claim, size, modified });
  }
  say({ seen, waiting:waiting.length + announcing.length });
  // One syllabus at a time, so its papers and transcripts are read once; newest first.
  const newest = claim => claim.year + { m:1, s:2, w:3, may:2, nov:3 }[claim.session];
  for (const { path, at, claim, size, modified } of announcing.sort((a, b) => a.claim.code.localeCompare(b.claim.code) || newest(b.claim).localeCompare(newest(a.claim)))) {
    const found = { at, size, modified, rules:RULES, paper:claim.key };
    try {
      const bytes = await fs.readFile(path);
      found.sha256 = createHash('sha256').update(bytes).digest('hex');
      const announcement = await hear(cutter(bytes)(0, 30), 'en');
      const against = claim.board ? null : contradiction(announcement, claim);
      Object.assign(found, claim.board ? announcedIbPaper(announcement, claim)
        : { result:against ? 'contradicts' : announcesPaper(announcement, claim) ? 'match' : 'unclear', against }, { announcement:announcement.slice(0, 300) });
      await settleByPapers(found, bytes, claim);
    } catch (error) { Object.assign(found, { result:'failed', message:error.message.slice(0, 200) }); }
    say(found);
  }
  const codes = new Map();
  for (const item of waiting) codes.set(item.claim.code, [...codes.get(item.claim.code) ?? [], item]);
  for (const [code, items] of codes) {
    const texts = new Map();
    for (const [key, path] of printed.get(code)) texts.set(key, await readTranscript(path).catch(() => ''));
    const transcripts = library(texts);
    for (const { path, at, claim, size, modified } of items.sort((a, b) => newest(b.claim).localeCompare(newest(a.claim)))) {
      const found = { at, size, modified, rules:RULES, paper:claim.key };
      try {
        const bytes = await fs.readFile(path);
        found.sha256 = createHash('sha256').update(bytes).digest('hex');
        const readable = transcripts.papers.has(claim.key);
        if (readable) Object.assign(found, await listen(bytes, claim, transcripts));
        else {
          const announcement = (await hear(cutter(bytes)(0, 30), 'en')).slice(0, 300), against = contradiction(announcement, claim);
          Object.assign(found, { result:against ? 'contradicts' : announcesPaper(announcement, claim) ? 'match' : 'unclear', announcement, against });
        }
        await settleByPapers(found, bytes, claim);
        if (found.result === 'match' && readable) {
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
