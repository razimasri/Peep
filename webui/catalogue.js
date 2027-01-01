import { createFilterBar } from './question-filter-bar.js';
import { busy } from './busy.js';
import { addPlaced, amount, groupKey, nothingPlaced, totalRows } from './coverage-rows.js';
import { assessmentType, button, diagnosticDetails, documentTypes, element, extractionRecordDetails, recordedAssessments, searchDelay, sessionLabel, typeSlot } from './ui.js';
import { developerMode } from './development-engine.js';
import { icon, icons } from './icons.js';
import { mathElement } from './math.js';

export const statusLabels = {
  available: 'Available', extracted: 'Extracted', pending: 'Pending', outdated: 'Outdated',
  failed: 'Failed', missing: 'Missing file', gap: 'Gap', duplicated: 'Conflict', unknown: 'Unknown',
  not_applicable: 'Not applicable', review: 'Review required', provenance: 'Version unknown', unaffected: 'Older version, unaffected',
};
const statusDescriptions = {
  available: 'An original is registered in the library. Open or locate it to verify access.',
  extracted: 'The latest extraction run succeeded.',
  pending: 'An extraction run started but has not finished.',
  outdated: 'Whiskers reports outdated components or alignment inputs.',
  failed: 'Extraction or a recorded maintenance attempt failed. Inspect diagnostics.',
  missing: 'A recorded paper entry has no associated question-paper original.',
  gap: 'No paper or document is recorded at this grid position. It may never have existed; this is not a confirmed missing file.',
  duplicated: 'Competing originals or repeated occurrences share this role and scope. Inspect them before deciding whether they conflict.',
  unknown: 'The library does not establish whether this document is expected.',
  not_applicable: 'A shared resource has no paper component at this scope.',
  review: 'The latest extraction requires review.',
  provenance: 'Whiskers cannot establish extraction component provenance.',
  unaffected: 'Read by an older version of Peep. No later change can affect this document, so it is not read again.',
};

export function documentStates(source, assessment) {
  if (source.states) return source.states; // One that stands for many (coverage-rows.js).
  const states = ['available'];
  if (source.state === 'succeeded') states.push('extracted');
  if (source.state === 'started') states.push('pending');
  if (source.state === 'failed' || assessment?.failure) states.push('failed');
  if (source.state === 'needs_review') states.push('review');
  if (source.origins?.length > 1) states.push('duplicated');
  if (assessment?.unknown) states.push('provenance');
  if (assessment?.unaffected) states.push('unaffected');
  else if (assessment && (!assessment.unknown || assessment.distance > 0)) states.push('outdated');
  return states;
}

const placementOrder = new Intl.Collator(undefined, {numeric: true});
const byPlacement = (a, b) => {
  for (let i = 0; i < 7; i++) {
    const order = placementOrder.compare(String(a.placement[i] ?? ''), String(b.placement[i] ?? ''));
    if (order) return i === 2 ? -order : order;
  }
  return 0;
};

// Only observed placements and recorded paper entries define the corpus. Never
// extrapolate components, sessions or expected resource types from neighbours.
export function coverageRows(documents, identities = new Set(), assessments = new Map()) {
  const rows = new Map();
  function rowFor(placement) {
    const p = Array.from({length: 9}, (_, i) => placement[i] === '' || placement[i] == null ? null : placement[i]);
    const key = JSON.stringify(p);
    if (!rows.has(key)) rows.set(key, { key, placement: p, cells: new Map(), expected: new Set() });
    return rows.get(key);
  }
  for (const identity of identities) rowFor(JSON.parse(identity)).expected.add('question_paper');
  for (const source of documents) {
    const placements = source.placements?.length ? source.placements
      : source.papers?.length ? source.papers.map(JSON.parse)
      : source.series?.length ? source.series.map(JSON.parse) : [[]];
    for (const placement of placements) {
      const row = rowFor(placement);
      if (!row.cells.has(source.kind)) row.cells.set(source.kind, []);
      if (!row.cells.get(source.kind).includes(source)) row.cells.get(source.kind).push(source);
    }
  }
  for (const row of rows.values()) {
    row.states = new Map();
    for (const kind of new Set([...Object.keys(documentTypes), ...row.cells.keys()])) {
      const sources = row.cells.get(kind) ?? [];
      const states = new Set(sources.flatMap(s => documentStates(s, assessments.get(s.id))));
      if (!sources.length) states.add(row.expected.has(kind) ? 'missing' : 'unknown');
      // Different originals sharing one role and placement are competing resources.
      if (new Set(sources.map(s => s.sha256)).size > 1) states.add('duplicated');
      row.states.set(kind, [...states]);
    }
  }
  return [...rows.values()].sort(byPlacement);
}

// The chip filters (question-filter-bar.js). Year and status take one option:
// the timetable reference follows one year, and incomplete and conflict review
// are modes rather than states to combine. Syllabus and type take several.
// Status counts scopes: missing and unknown coverage have no document to count.
const documentCounts = 'Counts are documents.';
const FILTERS = [
  { id: 'syllabus', name: 'Syllabus', group: 'Scope', kind: 'set', countNote: documentCounts },
  { id: 'year', name: 'Year', group: 'Scope', kind: 'set', single: true, countNote: documentCounts },
  { id: 'type', name: 'Type', group: 'Documents', kind: 'set', icon: kind => kind, countNote: documentCounts },
  { id: 'status', name: 'Status', group: 'Documents', kind: 'set', single: true, countNote: 'Counts are scopes.' },
];
const statusOptions = new Map([
  ['incomplete', 'Incomplete coverage / processing'], ['failed', 'Extraction failures'], ['outdated', 'Outdated content'],
  ['missing', 'Missing originals for recorded papers'], ['duplicated', 'Conflicting resources'], ['pending', 'Pending extraction'],
  ['review', 'Review required'], ['provenance', 'Unknown version'], ['unknown', 'Unknown coverage'],
]);
// The views each level offers: the first is the default until one is chosen.
const VIEWS = {
  overview: [['strips', 'Calendar strips'], ['progress', 'Progress'], ['table', 'Table'], ['list', 'Document list']],
  syllabus: [['matrix', 'Completion map'], ['boxes', 'Year boxes'], ['list', 'Document list']],
};
const primaryRoles = ['question_paper', 'mark_scheme', 'examiner_report', 'grade_threshold', 'syllabus'];

const $ = id => document.getElementById(id);
const incomplete = states => states.some(s => ['missing', 'pending', 'failed', 'review', 'provenance', 'outdated'].includes(s));
function scopeLabels(p) {
  const [board, syllabus, year, session, component, variant, edition] = p;
  return [syllabus ? `${board ?? ''} ${syllabus}`.trim() : 'Unclassified',
    year ?? (edition || (syllabus ? 'Syllabus-wide' : 'Unknown year')), session ? sessionLabel(board, session) : (syllabus ? 'Shared / unspecified session' : 'Unknown session'),
    component ? `${component}${variant ? ` · variant ${variant}` : ''}` : (syllabus ? 'Shared resources' : 'Unknown component')];
}

// A document kind or assessment type icon leading its text label.
const lead = name => { const node = icon(name); node.classList.add('icon-lead'); return node; };
// A question-paper source's recorded type; a paper without a recorded format has none.
const paperType = source => assessmentType(source.formats?.length ? source.formats : [null]);
const agreed = values => new Set(values).size === 1 ? values[0] : null;

const compactStates = [
  ['failed', '!'], ['missing', '−'], ['review', '!'], ['duplicated', '≡'],
  ['pending', '◷'], ['outdated', '↻'], ['provenance', '?'], ['extracted', '✓'],
  ['available', '●'], ['unknown', '·'], ['not_applicable', '×'], ['unaffected', '✓'],
];

compactStates.push(['gap', '—']);
compactStates.find(([state]) => state === 'unknown')[1] = '?';

// Pivot recorded component placements: papers down, years across, a narrow
// subcolumn per observed session. Blank intersections remain unknown, including
// components which may never have existed in that year. Shared documents stay
// outside this Cartesian presentation at their actual scope.
function renderMatrix(options) {
  $('coverage-body').replaceChildren(...matrixSections(options));
}

// One coverage cell: a button opening the inspector for a role at a scope.
function cellControl(row, kind, { kinds, inspect, selection }) {
  const states = row.states.get(kind) ?? ['unknown'];
  const [state, symbol] = compactStates.find(([s]) => states.includes(s));
  const node = button('', () => inspect(row, kind));
  node.className = `coverage-cell coverage-${state}`;
  node.dataset.scope = row.key; node.dataset.kind = kind;
  const label = `${scopeLabels(row.placement).join(' / ')} · ${kinds.get(kind)}: ${states.map(s => statusLabels[s]).join(', ')}`;
  node.setAttribute('aria-label', label); node.title = label + '. ' + statusDescriptions[state];
  node.setAttribute('aria-pressed', String(selection?.key === row.key && selection?.kind === kind));
  const glyph = element('span', symbol); glyph.setAttribute('aria-hidden', 'true');
  node.append(glyph, element('span', states.map(s => statusLabels[s]).join(', '), 'visually-hidden'));
  return node;
}

function matrixSections({ rows, visible, roles, kinds, selectedRole, status, selectedYear, inspect, selection, references, timetables }) {
  const sections = [];
  const syllabuses = [...new Set(visible.map(({row}) => scopeLabels(row.placement)[0]))];
  const control = (row, kind) => cellControl(row, kind, { kinds, inspect, selection });
  for (const syllabus of syllabuses) {
    const corpus = rows.filter(r => scopeLabels(r.placement)[0] === syllabus);
    const matching = visible.filter(({row}) => scopeLabels(row.placement)[0] === syllabus);
    const section = element('section', '', 'coverage-syllabus');
    const subject = references.get(corpus[0].key)?.subject;
    section.append(element('h2', [syllabus, subject].filter(Boolean).join(' · ')));
    const [board, code] = corpus[0].placement;
    const focusYear = selectedYear;
    const groups = new Map();
    for (const obs of board === 'Cambridge' ? timetables[code] ?? [] : []) {
      if (focusYear && obs.exam_year !== focusYear) continue;
      const key = `${obs.exam_year} ${obs.series} · zone ${obs.zone}${obs.region ? ' ' + obs.region : ''}`;
      if (!groups.has(key)) groups.set(key, new Set());
      groups.get(key).add(obs.component_code);
    }
    if (groups.size) {
      const details = element('details', '', 'coverage-reference');
      details.append(element('summary', 'Observed components'));
      for (const [label, codes] of groups) details.append(element('p', `${label} · ${[...codes].sort().join(' ')}`));
      details.append(element('p', 'Partial reference from Cambridge timetables. These codes do not count as missing originals.', 'muted'));
      section.append(details);
    }
    for (const kind of roles) {
      const matches = matching.filter(({cells}) => cells.includes(kind)).map(({row}) => row);
      if (!matches.length || (!selectedRole && !status && !corpus.some(r => r.cells.has(kind) || r.expected.has(kind)))) continue;
      const paperRows = matches.filter(r => r.placement[4]);
      const datedPaperRows = paperRows.filter(r => r.placement[2] != null && r.placement[3]);
      const sharedRows = matches.filter(r => !r.placement[4] && r.cells.has(kind));
      if (!paperRows.length && !sharedRows.length) continue;
      const group = element('section', '', 'coverage-role');
      const roleHeading = element('h3', kinds.get(kind)); roleHeading.prepend(lead(kind)); group.append(roleHeading);
      if (datedPaperRows.length) {
        const years = [...new Set(corpus.filter(r => r.placement[2] != null && r.placement[3]).map(r => r.placement[2]))].sort((a, b) => a - b);
        const sessions = new Map(years.map(year => [year, [...new Set(corpus.filter(r => r.placement[2] === year && r.placement[3]).map(r => r.placement[3]))]
          .sort((a, b) => sessionLabel(corpus[0].placement[0], a).localeCompare(sessionLabel(corpus[0].placement[0], b)))]));
        const table = element('table', '', 'coverage-grid');
        table.setAttribute('aria-label', `${syllabus} · ${kinds.get(kind)} coverage`);
        const thead = element('thead'), yearHead = element('tr'), sessionHead = element('tr');
        const paperHead = element('th', 'Paper'); paperHead.rowSpan = 2; paperHead.scope = 'col'; yearHead.append(paperHead);
        for (const year of years) {
          const th = element('th', String(year)); th.colSpan = sessions.get(year).length; th.scope = 'colgroup'; yearHead.append(th);
          sessions.get(year).forEach((session, i) => {
            const label = sessionLabel(corpus[0].placement[0], session);
            const th = element('th', label.split('/').at(-1).trim().slice(0, 2));
            th.scope = 'col'; th.title = label; if (!i) th.className = 'year-start'; sessionHead.append(th);
          });
        }
        thead.append(yearHead, sessionHead); table.append(thead);
        const tbody = element('tbody');
        const papers = [...new Map(datedPaperRows.map(r => [JSON.stringify(r.placement.slice(4, 6)), r.placement.slice(4, 6)])).values()]
          .sort((a, b) => a.join('/').localeCompare(b.join('/'), undefined, {numeric: true}));
        const byPlacement = new Map(corpus.filter(r => r.placement[4]).map(r => [JSON.stringify(r.placement.slice(2, 6)), r]));
        const matched = new Set(matches.map(r => r.key));
        // A component's type shows only when every question paper in its row records the same one.
        const types = new Map(papers.map(([component, variant]) => {
          const sources = corpus.filter(r => r.placement[4] === component && r.placement[5] === variant).flatMap(r => r.cells.get('question_paper') ?? []);
          return [`${component}/${variant}`, agreed(sources.map(paperType))];
        }));
        const typed = [...types.values()].some(Boolean);
        for (const [component, variant] of papers) {
          const tr = element('tr'), th = element('th', `${component}${variant ?? ''}`);
          th.scope = 'row'; th.title = `Component ${component}${variant ? ` · variant ${variant}` : ''}`; tr.append(th);
          if (typed) th.prepend(typeSlot(types.get(`${component}/${variant}`)));
          for (const year of years) sessions.get(year).forEach((session, i) => {
            const td = element('td', '', !i ? 'year-start' : '');
            const known = byPlacement.get(JSON.stringify([year, session, component, variant]));
            // A displayed intersection does not assert historical applicability.
            const placement = [corpus[0].placement[0], corpus[0].placement[1], year, session, component, variant, null, null, null];
            const row = known ?? {placement, key: JSON.stringify(placement), cells: new Map(), expected: new Set(), states: new Map([[kind, ['gap']]])};
            if ((known && matched.has(known.key)) || (!known && ['', 'unknown'].includes(status) && !$('source-search').value)) td.append(control(row, kind));
            else { const filtered = element('span', '·', 'coverage-filtered'); filtered.title = 'Excluded by filters'; td.append(filtered); }
            tr.append(td);
          });
          // Undated or session-unspecified component resources are not projected
          // across every known year/session: show them once below the grid.
          tbody.append(tr);
        }
        table.append(tbody);
        const scroll = element('div', '', 'coverage-grid-scroll'); scroll.append(table); group.append(scroll);
      }
      const extras = [...sharedRows, ...paperRows.filter(r => r.placement[2] == null || !r.placement[3])];
      if (extras.length) {
        const list = element('div', '', 'coverage-shared');
        for (const row of extras) {
          const item = element('div');
          item.append(control(row, kind), element('span', scopeLabels(row.placement)[1]));
          list.append(item);
        }
        group.append(list);
      }
      section.append(group);
    }
    if (section.children.length > 1) sections.push(section);
  }
  return sections;
}

// Catalogue levels: the archive, its exam series once there are many syllabuses,
// then one syllabus. Summaries describe recorded coverage only: percentages are
// of recorded papers, and unknown coverage or gaps never count as incomplete.
export const SERIES_THRESHOLD = 10;
// Series name and stage come from the reference (board_syllabi.json gives every
// qualification code a label and stage, so series list youngest first). A code
// it lacks reads as words and sorts last; nothing is inferred from codes.
const qualificationWords = code => String(code).split(/[_\s]+/).map(word =>
  /^(GCSE|IGCSE|IB|DP|AS|IPQ)$/i.test(word) ? word.toUpperCase() : word[0].toUpperCase() + word.slice(1).toLowerCase()).join(' ');
const syllabusOf = ({ placement: [board, code] }) => code ? `${board ?? ''} ${code}`.trim() : 'Unclassified';
function seriesOf(row, references) {
  const [board, code] = row.placement;
  if (!code) return { name: 'Unclassified', board: '', stage: 9, known: false };
  const reference = references.get(row.key) ?? {};
  const label = reference.qualification_label ?? (reference.qualification && qualificationWords(reference.qualification));
  const stage = reference.stage ?? 8;
  const canonical = reference.board ?? board;
  return label ? { name: `${canonical} ${label}`, board: canonical, stage, known: true }
    : { name: `${board ?? 'Unknown board'} · unclassified`, board: board ?? '', stage: 9, known: false };
}
// Boards, then stages, then names; under board headings when several boards show.
const byName = (a, b) => a.name.localeCompare(b.name, undefined, {numeric: true});
const boardOrder = (a, b) => a.board.localeCompare(b.board) || a.stage - b.stage;
const countOf = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
const share = (part, whole) => whole ? `${Math.floor(part / whole * 100)}%` : '–';
const BAD = ['failed', 'missing'], WARN = ['review', 'duplicated', 'pending', 'outdated', 'provenance'];
// A question paper is complete once extracted without outstanding states; other
// resources once present. Unknown coverage and gaps have no completion.
function completion(kind, states = []) {
  if (states.some(s => BAD.includes(s))) return 'bad';
  if (states.some(s => WARN.includes(s))) return 'warn';
  if (!states.includes('available')) return null;
  return kind !== 'question_paper' || states.includes('extracted') ? 'done' : 'avail';
}
const completionLabels = { done: 'complete', part: 'mostly complete', avail: 'present, not extracted',
  warn: 'outdated, pending or needs review', bad: 'failed or missing original', gap: 'nothing recorded' };
const attentionStates = ['missing', 'failed', 'review', 'duplicated', 'pending', 'outdated', 'provenance'];

function summarise(name, items) {
  const s = { name, syllabuses: new Set(), docs: new Set(), papers: 0, originals: 0, extracted: 0, schemes: 0,
    counts: Object.fromEntries(attentionStates.map(state => [state, 0])), sessions: new Map(), board: items[0]?.row.placement[0] };
  for (const { row, cells } of items) {
    s.syllabuses.add(syllabusOf(row));
    const weight = row.weight ?? 1;
    const [, , year, session, component] = row.placement;
    for (const kind of cells) {
      const states = row.states.get(kind) ?? ['unknown'];
      for (const doc of row.cells.get(kind) ?? []) s.docs.add(doc);
      for (const state of attentionStates) if (states.includes(state)) s.counts[state] += weight;
      const done = completion(kind, states);
      if (!done || year == null || !session) continue;
      const key = `${year}|${session}`;
      if (!s.sessions.has(key)) s.sessions.set(key, { done: 0, avail: 0, warn: 0, bad: 0 });
      s.sessions.get(key)[done] += weight;
    }
    // A recorded paper: a question-paper original or a canonical entry expecting one.
    if (component && cells.includes('question_paper') && (row.cells.get('question_paper')?.length || row.expected.has('question_paper'))) {
      s.papers += weight;
      if (row.cells.get('question_paper')?.length) {
        s.originals += weight;
        if (completion('question_paper', row.states.get('question_paper')) === 'done') s.extracted += weight;
        if (row.cells.get('mark_scheme')?.length) s.schemes += weight;
      }
    }
  }
  s.documents = amount(s.docs);
  s.attention = s.counts.missing + s.counts.failed + s.counts.review + s.counts.duplicated;
  return s;
}
// A syllabus session shows its worst cell; a series session, which spans many
// syllabuses, shows the share complete.
function sessionState(tally, worst) {
  if (!tally) return 'gap';
  if (worst) return tally.bad ? 'bad' : tally.warn ? 'warn' : tally.avail ? 'avail' : 'done';
  const n = tally.done + tally.avail + tally.warn + tally.bad;
  if (tally.bad / n > .1) return 'bad';
  if (tally.done / n >= .95) return 'done';
  if (tally.done / n >= .6) return 'part';
  return tally.warn > tally.avail ? 'warn' : 'avail';
}
function tier(s) {
  if (!s.papers || s.originals < s.papers) return null;
  if (s.extracted < s.papers) return 'Collected';
  return s.schemes === s.papers ? 'Complete set' : 'Extracted';
}
function nextStep(s) {
  const c = s.counts;
  if (c.missing) return `Find ${countOf(c.missing, 'missing original')}`;
  if (c.failed) return `Fix ${countOf(c.failed, 'failed extraction')}`;
  if (c.duplicated) return `Resolve ${countOf(c.duplicated, 'conflict')}`;
  if (c.review) return `Review ${countOf(c.review, 'extraction')}`;
  if (s.originals > s.extracted) return `${countOf(s.originals - s.extracted, 'paper')} to extract or update`;
  if (s.originals > s.schemes) return `${countOf(s.originals - s.schemes, 'mark scheme')} to add`;
  return 'Nothing outstanding';
}

// Years and sessions across a level: one column per year and observed session.
function stripAxis(summaries) {
  const years = [], sessions = new Set();
  for (const s of summaries) for (const key of s.sessions.keys()) {
    const [year, session] = key.split('|'); years.push(Number(year)); sessions.add(session);
  }
  if (!years.length) return { columns: [] };
  const board = summaries.find(s => s.board)?.board;
  const order = [...sessions].sort((a, b) => sessionLabel(board, a).localeCompare(sessionLabel(board, b)));
  const first = Math.min(...years), last = Math.max(...years), columns = [];
  for (let year = first; year <= last; year++) order.forEach((session, i) => columns.push([year, session, !i]));
  return { columns, first, last, board };
}
function strip(summary, axis, worst) {
  const node = element('span', '', 'completion-strip');
  node.style.gridTemplateColumns = `repeat(${axis.columns.length}, minmax(3px, 1fr))`;
  node.setAttribute('aria-hidden', 'true');
  for (const [year, session, first] of axis.columns) {
    const state = sessionState(summary.sessions.get(`${year}|${session}`), worst);
    const block = element('i', '', `completion-${state}${first ? ' year-start' : ''}`);
    block.title = `${year} ${sessionLabel(axis.board, session)}: ${completionLabels[state]}`;
    node.append(block);
  }
  return node;
}
function completionKey() {
  const key = element('p', '', 'completion-key muted');
  for (const state of ['done', 'part', 'avail', 'warn', 'bad', 'gap']) {
    const item = element('span', completionLabels[state]);
    item.prepend(element('i', '', `completion-${state}`));
    key.append(item);
  }
  return key;
}
// A board heading before the first entry of each board, when several show.
function groupRow(tbody, entries, entry, span) {
  const index = entries.indexOf(entry);
  if (new Set(entries.map(e => e.board)).size < 2 || (index && entries[index - 1].board === entry.board)) return;
  const tr = element('tr', '', 'catalogue-group'), th = element('th', entry.board || 'Other');
  th.colSpan = span; th.scope = 'rowgroup';
  tr.append(th); tbody.append(tr);
}
function nameCell(entry, open) {
  const th = element('th'); th.scope = 'row';
  th.append(button(entry.name, () => open(entry.name)));
  if (entry.detail) th.append(element('span', entry.detail, 'muted'));
  return th;
}
// Calendar strip orders; ties fall back to name order.
const stripSorts = {
  name: ['Name', () => 0],
  attention: ['Needs attention', (a, b) => b.attention - a.attention],
  extracted: ['Least extracted', (a, b) => (a.papers ? a.extracted / a.papers : 2) - (b.papers ? b.extracted / b.papers : 2)],
  documents: ['Most documents', (a, b) => b.documents - a.documents],
};
function stripsView(entries, open, worst, sortControl) {
  const axis = stripAxis(entries);
  const table = element('table', '', 'catalogue-overview');
  const head = element('tr');
  const span = element('th', axis.columns.length ? '' : 'Sessions'); span.scope = 'col';
  if (axis.columns.length) {
    const range = element('span', '', 'completion-span');
    range.append(element('span', String(axis.first)), element('span', String(axis.last)));
    span.append(range);
  }
  for (const label of ['Name', null, 'Papers', 'Originals', 'Extracted', 'Attention']) {
    if (label === null) { head.append(span); continue; }
    const th = element('th', label); th.scope = 'col'; head.append(th);
  }
  const thead = element('thead'); thead.append(head);
  const tbody = element('tbody');
  for (const entry of entries) {
    groupRow(tbody, entries, entry, 6);
    const tr = element('tr'), cell = element('td');
    cell.append(strip(entry, axis, worst));
    tr.append(nameCell(entry, open), cell, element('td', String(entry.papers), 'num'),
      element('td', share(entry.originals, entry.papers), 'num'), element('td', share(entry.extracted, entry.papers), 'num'),
      element('td', entry.attention ? String(entry.attention) : '', 'num completion-attention'));
    tbody.append(tr);
  }
  table.append(thead, tbody);
  const scroll = element('div', '', 'table-scroll'); scroll.append(table);
  const bar = element('div', '', 'completion-toolbar');
  bar.append(completionKey(), sortControl);
  return [bar, scroll];
}
function meter(label, part, whole) {
  const node = element('span', '', 'completion-meter');
  const bar = element('span', '', 'completion-bar'), fill = element('span');
  fill.style.width = whole ? `${part / whole * 100}%` : '0';
  bar.append(fill);
  node.append(element('span', `${label} ${share(part, whole)}`), bar);
  return node;
}
function progressView(entries, open) {
  const ratio = s => s.papers ? s.extracted / s.papers : -1;
  const groups = [
    ['Complete', s => tier(s) === 'Complete set'],
    ['Almost complete', s => tier(s) !== 'Complete set' && ratio(s) >= .9],
    ['In progress', s => ratio(s) >= .6 && ratio(s) < .9],
    ['Barely started', s => ratio(s) >= 0 && ratio(s) < .6],
    ['No recorded papers', s => !s.papers],
  ];
  const nodes = [];
  for (const [label, test] of groups) {
    const members = entries.filter(test).sort((a, b) => ratio(b) - ratio(a) || a.name.localeCompare(b.name, undefined, {numeric: true}));
    if (!members.length) continue;
    const list = element('div', '', 'completion-cards');
    for (const entry of members) {
      const card = button('', () => open(entry.name));
      card.className = 'completion-card';
      const title = element('span', '', 'completion-card-title');
      const badge = tier(entry);
      title.append(element('strong', entry.name), element('span', badge ?? '', badge ? 'completion-tier' : ''));
      card.append(title);
      if (entry.detail) card.append(element('span', entry.detail, 'muted'));
      card.append(meter('Originals', entry.originals, entry.papers), meter('Extracted', entry.extracted, entry.papers),
        element('span', `${nextStep(entry)} · ${countOf(entry.documents, 'document')}`, 'muted'));
      list.append(card);
    }
    nodes.push(element('h3', `${label} · ${members.length}`, 'completion-group'), list);
  }
  nodes.push(element('p', 'Collected: every recorded question paper has its original. Extracted: all are extracted at the current version. Complete set: each also has a mark scheme.', 'muted completion-note'));
  return nodes;
}
const crossColumns = [['missing', 'Missing'], ['failed', 'Failed'], ['review', 'Review'], ['duplicated', 'Conflicts'],
  ['pending', 'Pending'], ['outdated', 'Outdated'], ['provenance', 'Version unknown']];
function crosstabView(entries, open, filterStatus, whole) {
  const table = element('table', '', 'catalogue-overview catalogue-crosstab');
  const head = element('tr');
  for (const label of ['Name', 'Documents', 'Papers', 'Originals', 'Extracted', ...crossColumns.map(([, l]) => l)]) {
    const th = element('th', label); th.scope = 'col'; head.append(th);
  }
  const count = (n, action, bad) => {
    const td = element('td', '', 'num');
    if (!n) td.append(element('span', '–', 'muted'));
    else { const control = button(String(n), action); if (bad) control.className = 'completion-attention'; td.append(control); }
    return td;
  };
  const tbody = element('tbody');
  for (const entry of entries) {
    groupRow(tbody, entries, entry, 5 + crossColumns.length);
    const tr = element('tr');
    tr.append(nameCell(entry, open), element('td', String(entry.documents), 'num'), element('td', String(entry.papers), 'num'),
      element('td', String(entry.originals), 'num'), element('td', String(entry.extracted), 'num'),
      ...crossColumns.map(([state]) => count(entry.counts[state], () => open(entry.name, state), BAD.includes(state))));
    tbody.append(tr);
  }
  const sum = key => entries.reduce((total, e) => total + e[key], 0);
  const total = element('tr'), label = element('th', 'Total'); label.scope = 'row';
  total.append(label, element('td', String(amount(new Set(entries.flatMap(e => [...e.docs])), whole)), 'num'),
    element('td', String(sum('papers')), 'num'), element('td', String(sum('originals')), 'num'), element('td', String(sum('extracted')), 'num'),
    ...crossColumns.map(([state]) => count(entries.reduce((n, e) => n + e.counts[state], 0), () => filterStatus(state), BAD.includes(state))));
  const thead = element('thead'), tfoot = element('tfoot');
  thead.append(head); tfoot.append(total);
  table.append(thead, tbody, tfoot);
  const scroll = element('div', '', 'table-scroll'); scroll.append(table);
  return [scroll, element('p', 'Counts are scopes. Choose a count to open its scope with that status filter.', 'muted completion-note')];
}

// One syllabus as a box per year, newest first: papers down, sessions across.
// Question papers by default; a marked cell has no recorded mark scheme.
function yearBoxes({ rows, visible, roles, kinds, status, term, inspect, selection }) {
  const kind = roles.includes('question_paper') ? 'question_paper' : roles[0];
  const board = rows[0]?.placement[0];
  const matched = new Set(visible.filter(({cells}) => cells.includes(kind)).map(({row}) => row.key));
  const dated = rows.filter(r => r.placement[4] && r.placement[2] != null && r.placement[3]);
  const years = [...new Set(dated.map(r => r.placement[2]))].sort((a, b) => b - a);
  const boxes = element('div', '', 'coverage-boxes');
  for (const year of years) {
    const inYear = dated.filter(r => r.placement[2] === year);
    const sessions = [...new Set(inYear.map(r => r.placement[3]))].sort((a, b) => sessionLabel(board, a).localeCompare(sessionLabel(board, b)));
    const papers = [...new Map(inYear.map(r => [JSON.stringify(r.placement.slice(4, 6)), r.placement.slice(4, 6)])).values()]
      .sort((a, b) => a.join('/').localeCompare(b.join('/'), undefined, {numeric: true}));
    const byPlacement = new Map(inYear.map(r => [JSON.stringify(r.placement.slice(3, 6)), r]));
    const done = inYear.filter(r => completion(kind, r.states.get(kind)) === 'done').length;
    const box = element('section', '', 'coverage-box');
    const heading = element('h3', String(year)); heading.append(element('span', `${done}/${inYear.length} complete`, 'muted'));
    const table = element('table', '', 'coverage-grid');
    table.setAttribute('aria-label', `${year} · ${kinds.get(kind)}`);
    const head = element('tr'), paperHead = element('th', 'Paper'); paperHead.scope = 'col'; head.append(paperHead);
    for (const session of sessions) {
      const label = sessionLabel(board, session);
      const th = element('th', label.split('/').at(-1).trim().slice(0, 3)); th.scope = 'col'; th.title = label; head.append(th);
    }
    const thead = element('thead'), tbody = element('tbody');
    thead.append(head);
    for (const [component, variant] of papers) {
      const tr = element('tr'), th = element('th', `${component}${variant ?? ''}`); th.scope = 'row'; tr.append(th);
      for (const session of sessions) {
        const td = element('td');
        const known = byPlacement.get(JSON.stringify([session, component, variant]));
        const placement = [board, rows[0].placement[1], year, session, component, variant, null, null, null];
        const row = known ?? {placement, key: JSON.stringify(placement), cells: new Map(), expected: new Set(), states: new Map([[kind, ['gap']]])};
        if ((known && matched.has(known.key)) || (!known && ['', 'unknown'].includes(status) && !term)) {
          const control = cellControl(row, kind, { kinds, inspect, selection });
          if (kind === 'question_paper' && known?.cells.get('question_paper')?.length && !known.cells.get('mark_scheme')?.length) {
            control.classList.add('coverage-no-scheme');
            control.setAttribute('aria-label', `${control.getAttribute('aria-label')}. No mark scheme recorded`);
          }
          td.append(control);
        } else { const filtered = element('span', '·', 'coverage-filtered'); filtered.title = 'Excluded by filters'; td.append(filtered); }
        tr.append(td);
      }
      tbody.append(tr);
    }
    table.append(thead, tbody);
    box.append(heading, table);
    boxes.append(box);
  }
  const nodes = [element('p', `${kinds.get(kind)} by year, newest first.${kind === 'question_paper' ? ' A corner mark means no mark scheme is recorded.' : ''} Choose Completion map for every resource type.`, 'muted completion-note'), boxes];
  const extras = visible.filter(({row}) => !row.placement[4] || row.placement[2] == null || !row.placement[3]);
  if (extras.length) {
    const list = element('div', '', 'coverage-shared');
    for (const { row, cells } of extras) for (const other of cells) {
      const item = element('div');
      item.append(cellControl(row, other, { kinds, inspect, selection }), element('span', `${kinds.get(other)} · ${scopeLabels(row.placement)[1]}`));
      list.append(item);
    }
    nodes.push(element('h3', 'Shared and undated resources', 'completion-group'), list);
  }
  return nodes;
}

// loadSources: the whole catalogue, as { documents, … } or as { coverage } (coverage-rows.js).
// Then loadPlaces reads the documents of a syllabus, of syllabus years or under a name.
export function createCatalogue({ getBank, getDocuments, loadSources, loadPlaces, sourceControl, discoveryControl, showPaper, hasPaper, getReferences, extractionControl, getComponentVersions, removeDuplicates }) {
  let references = new Map();
  let timetables = {};
  let selection, returnFocus, assessments = new Map(), scanError = '';
  const rowsByYear = new Map(), rowsBySubject = new Map();
  let snapshotBank, snapshotOnly, snapshotFile, snapshotRead = 0, snapshotDocuments = [], identities, generation = 0;
  let inspectedKey, inspectedAt, indexed = 0;
  // While the library gives totals: its rows, the syllabus years read since and
  // their documents, what a searched name was found in, and where a list is turned to.
  let totals, read = new Set(), placed = nothingPlaced(), named, reading = '', listFrom = 0, listedView = '', seenKinds = new Set();
  const wholeLibrary = active => !scope.syllabus && !scope.series && !active.syllabus;
  // Active filters ({ id: [keys] }), the rows and kinds of the last render and
  // the options present per filter.
  let filters = {}, allRows = [], kinds = new Map(), domains = new Map();
  // The level shown ({ series, syllabus }), each syllabus's exam series and the
  // chosen view per level kind, kept in browser storage.
  let stripSort = 'name';
  try { if (Object.hasOwn(stripSorts, localStorage.getItem('peep-catalogue-sort'))) stripSort = localStorage.getItem('peep-catalogue-sort'); } catch {}
  let seriesInfo = new Map();
  let scope = {}, syllabusSeries = new Map(), levelKind = 'overview', shownView = '';
  const viewChoice = Object.fromEntries(Object.entries(VIEWS).map(([kind, views]) => {
    let chosen; try { chosen = localStorage.getItem(`peep-catalogue-view:${kind}`); } catch {}
    return [kind, views.some(([value]) => value === chosen) ? chosen : views[0][0]];
  }));
  // Per filter, the options that would show some scope, from the last counts.
  const showing = new Map();
  const filterBar = createFilterBar($('catalogue-filter-bar'), {
    filters: FILTERS, panel: 'catalogue-filter-panel',
    active: () => filters,
    change(next) { filters = next; render(); },
    domains: () => domains,
    // What would show with each option, given the other filters, in the unit
    // its countNote names, as the catalogue count reports it.
    counts(id) {
      const found = new Map(), shown = new Set();
      if (id === 'status') {
        // Count each scope once per status, even when several roles share it.
        for (const key of statusOptions.keys()) found.set(key, 0);
        for (const { row, cells } of selectRows({...filters, status: undefined}).visible) {
          const states = new Set();
          for (const kind of cells) {
            const values = row.states.get(kind) ?? ['unknown'];
            if (incomplete(values)) states.add('incomplete');
            for (const value of values) if (found.has(value)) states.add(value);
          }
          for (const key of states) {
            shown.add(key);
            found.set(key, found.get(key) + (row.weight ?? 1));
          }
        }
      } else if (id === 'syllabus' || id === 'type') {
        // Group one selection, keeping scopes without originals selectable.
        const groups = new Map();
        const active = id === 'type' ? {...filters, type: [...kinds.keys()]} : {...filters, syllabus: undefined};
        for (const { row, cells } of selectRows(active).visible) {
          for (const kind of cells) {
            const key = id === 'type' ? kind : syllabusOf(row);
            if (!groups.has(key)) groups.set(key, new Set());
            shown.add(key);
            for (const doc of row.cells.get(kind) ?? []) groups.get(key).add(doc);
          }
        }
        for (const key of domains.get(id).keys()) found.set(key, amount(groups.get(key) ?? [], id === 'type' && wholeLibrary(active)));
      } else for (const key of domains.get(id).keys()) {
        // A year can change which roles are expected across that syllabus.
        const { visible, matchingDocs } = selectRows({...filters, [id]: [key]});
        found.set(key, amount(matchingDocs, wholeLibrary(filters)));
        if (visible.length) shown.add(key);
      }
      showing.set(id, shown);
      return found;
    },
    empty: (id, key) => !showing.get(id)?.has(key),
  });
  function badge(state) {
    const node = element('span', statusLabels[state], `catalogue-state state-${state}`);
    node.title = statusDescriptions[state];
    return node;
  }
  const legend = $('catalogue-legend');
  legend.replaceChildren();
  for (const state of Object.keys(statusLabels)) {
    const entry = element('div');
    const swatch = element('span', compactStates.find(([s]) => s === state)[1], `coverage-cell coverage-${state}`);
    swatch.setAttribute('aria-hidden', 'true');
    entry.append(swatch, badge(state), element('span', statusDescriptions[state])); legend.append(entry);
  }
  // The icon vocabulary, generated from the registry so new entries appear here.
  const unlisted = Object.keys(documentTypes).filter(kind => !Object.hasOwn(icons, kind)).map(kind => documentTypes[kind]);
  for (const [group, title] of [['document', 'Documents'], ['assessment', 'Assessment types'], ['interface', 'Interface'], ['status', 'Processing']]) {
    const list = element('ul');
    for (const [name, entry] of Object.entries(icons)) {
      if (entry.group !== group) continue;
      const item = element('li', entry.label); item.prepend(lead(name));
      if (group === 'assessment' && !recordedAssessments.has(name)) item.append(element('span', ' · not yet recorded', 'muted'));
      if (name === 'unknown' && unlisted.length) item.append(element('span', ` · also ${unlisted.join(', ')}`, 'muted'));
      list.append(item);
    }
    const key = element('section', '', 'icon-key'); key.append(element('h3', title), list); legend.append(key);
  }
  function markSelection() {
    for (const cell of document.querySelectorAll('.coverage-cell')) cell.setAttribute('aria-pressed',
      String(selection?.key === cell.dataset.scope && selection?.kind === cell.dataset.kind));
  }
  function resetOverview() {
    $('source-search').value = '';
    filters = {};
    scope = {};
    if (viewChoice.overview === 'list') viewChoice.overview = VIEWS.overview[0][0];
    selection = undefined;
    $('catalogue-inspector').hidden = true;
    render();
    $('sources-title').focus();
  }
  // A document's saved run records. The library's list leaves diagnostics out,
  // so the document is read by itself when its details are shown.
  async function appendRecords(box, source) {
    const [full, currentComponents] = await Promise.all([
      getBank().source(source.id).catch(error => ({ runs: source.runs, problem: error.message })),
      getComponentVersions?.().catch(() => {}),
    ]);
    if (!box.isConnected) return;
    const runs = full?.runs ?? [], latest = runs.at(-1);
    if (full?.problem) box.append(element('p', `Diagnostics could not be read. ${full.problem}`, 'muted'));
    if (latest) box.append(extractionRecordDetails('Extraction record', {
      profile: latest.profile, profile_version: latest.profileVersion,
      importer: latest.importer, importer_version: latest.version,
      state: latest.state, components: latest.components,
      configuration: latest.configuration, diagnostics: latest.diagnostics,
    }, currentComponents));
    box.append(diagnosticDetails('Versions, diagnostics and history', {
      source: source.name, kind: source.kind, placements: source.placements, papers: source.papers, runs,
    }));
  }

  function inspect(row, kind, focus = true) {
    const key = JSON.stringify([row.key, kind]);
    if (!focus && inspectedKey === key && inspectedAt === indexed) {
      markSelection(); return;
    }
    inspectedKey = key; inspectedAt = indexed;
    if (focus && !$('catalogue-inspector').contains(document.activeElement)) returnFocus = document.activeElement;
    const sources = row.cells.get(kind) ?? [];
    selection = { key: row.key, kind, documents: new Set(sources.map(source => source.id)) };
    // What belongs with it lies in its year and at the whole syllabus.
    const [board, code] = row.placement, own = [groupKey(row.placement), groupKey([board, code])].filter(group => unread(group));
    if (own.length) { void readMore({ groups: own.map(group => JSON.parse(group)) }); return; }
    const panel = $('catalogue-inspector');
    panel.hidden = false;
    const heading = element('h2', `${scopeLabels(row.placement).join(' / ')} · ${documentTypes[kind] ?? kind}`);
    heading.prepend(lead(kind));
    heading.tabIndex = -1;
    const header = element('header', '', 'panel-header');
    header.append(heading, button('Close inspector', () => {
      const origin = [...document.querySelectorAll('button.coverage-cell')].find(cell => cell.dataset.scope === selection.key && cell.dataset.kind === selection.kind);
      panel.hidden = true; selection = undefined; markSelection();
      (returnFocus?.isConnected ? returnFocus : origin)?.focus();
    }));
    panel.replaceChildren(header);
    if (!sources.length) {
      const discover = discoveryControl?.(row.placement, kind);
      if (discover) panel.append(discover);
    }
    const ref = references.get(row.key);
    if (ref?.subject) {
      panel.append(element('p', [ref.qualification, ref.subject, ref.edition].filter(Boolean).join(' · ')));
      const c = ref.component;
      if (c) panel.append(element('p', [c.label, c.name, c.tier, c.max_marks && `${c.max_marks} marks`,
        c.duration_minutes && `${c.duration_minutes} min`].filter(Boolean).join(' · ')));
      if (ref.advisory) panel.append(element('p', ref.advisory));
      if (ref.typography) panel.append(element('p', `Syllabus question font: ${ref.typography.base_family}${ref.typography.source_font ? ` (${ref.typography.source_font})` : ''}.`));
      const observations = new Map();
      for (const entry of ref.timetable ?? []) {
        const label = [entry.component_code, entry.printed_label ?? entry.component_descriptor].filter(Boolean).join(' · ');
        if (!observations.has(label)) observations.set(label, new Set());
        observations.get(label).add([entry.zone, entry.region].filter(Boolean).join(' '));
      }
      for (const [label, zones] of observations) panel.append(element('p',
        `Observed component ${label} · ${zones.size === 1 ? 'zone' : 'zones'} ${[...zones].join(', ')}`));
      if (ref.source || ref.timetable) panel.append(diagnosticDetails('Syllabus and timetable evidence', ref));
    }
    if (!sources.length) {
      const state = row.expected.has(kind) ? 'missing' : row.states.get(kind)?.includes('gap') ? 'gap' : 'unknown';
      panel.append(badge(state), element('p', statusDescriptions[state]));
    }
    if (!row.placement[4]) panel.append(element('p', row.placement[1]
      ? 'Component: Not applicable — shared resources are recorded at this scope.'
      : 'Component unknown: no syllabus or paper placement is recorded.', 'muted'));
    const firstSource = panel.childElementCount;
    for (const source of sources) {
      const article = element('section', '', 'catalogue-document');
      article.append(element('h3', source.name));
      if (source.kind === 'question_paper') {
        const type = paperType(source);
        const line = element('p', type ? `Assessment type: ${icons[type].label}` : 'Assessment type not recorded.', type ? 'catalogue-type' : 'muted');
        if (type) line.prepend(lead(type));
        article.append(line);
      }
      for (const state of documentStates(source, assessments.get(source.id))) article.append(badge(state));
      if (row.states.get(kind)?.includes('duplicated') && !documentStates(source, assessments.get(source.id)).includes('duplicated')) article.append(badge('duplicated'));
      article.append(sourceControl(source));
      const extraction = extractionControl(source);
      if (extraction) article.append(extraction);
      const paper = source.kind === 'question_paper' && source.papers?.find(hasPaper);
      if (paper) {
        const link = element('a', 'Browse questions'); link.href = '#questions';
        link.onclick = event => { event.preventDefault(); showPaper(paper); }; article.append(link);
      }
      const latest = source.runs?.at(-1), extractor = source.extractor ?? (latest && `${latest.importer} ${latest.version}`);
      article.append(element('p', extractor ? `Extractor: ${extractor}` : 'Extractor version: unknown; no extraction run recorded.'));
      const assessment = assessments.get(source.id);
      if (assessment) {
        const line = element('p'), say = ({ components, failure }) => { line.textContent = [assessment.unknown ? 'Unknown provenance' : assessment.unaffected ? 'Older components, unaffected by later changes' : 'Outdated components',
          components.join(', ')].filter(Boolean).join(': ') + (failure ? ` · ${failure}` : ''); };
        say(assessment);
        // Which components, and why an attempt failed, only the document itself says.
        if (assessment.brief) void getBank().assessVersions([source.id]).then(found => { const own = found.find(each => each.document_id === source.id); if (own) say({ failure: assessment.failure, ...own }); }).catch(() => {});
        article.append(line);
      }
      if (developerMode) {
        const records = element('div');
        article.append(records);
        void appendRecords(records, source);
      }
      const provenance = element('details');
      const identity = element('pre');
      const show = ({ sha256, identification, placements, origins }) => { identity.textContent = JSON.stringify({ sha256, identification, placements, origins }, null, 2); };
      provenance.append(element('summary', 'Identity and source occurrences'), identity);
      // The overview of a whole library holds a document's place and state only.
      if (!source.brief) show(source);
      else provenance.ontoggle = async () => {
        if (!provenance.open || identity.textContent) return;
        identity.textContent = 'Reading…';
        try { show(await getBank().source(source.id)); }
        catch (error) { identity.textContent = `Could not be read. ${error.message}`; }
      };
      article.append(provenance); panel.append(article);
    }
    if (sources.length > 1 && removeDuplicates && getBank()?.dbHandle) {
      const duplicateGroup = element('section', '', 'catalogue-duplicate-choice');
      duplicateGroup.append(element('h3', 'Conflict resolution'));
      const list = element('div', '', 'actions');
      const keepInputs = [];
      const removeInputs = [];
      for (const source of sources) {
        const sourceRow = element('div', '', 'catalogue-duplicate-source');
        const keep = element('input'); keep.type = 'radio'; keep.name = 'catalogue-keep-document';
        keep.value = String(source.id); keepInputs.push(keep);
        const remove = element('input'); remove.type = 'checkbox';
        remove.value = String(source.id); removeInputs.push(remove);
        const keepLabel = element('label');
        keepLabel.append(keep, ' Keep');
        keep.setAttribute('aria-label', `Keep ${source.name}`);
        const removeLabel = element('label');
        removeLabel.append(remove, ' Remove');
        remove.setAttribute('aria-label', `Remove ${source.name}`);
        sourceRow.append(keepLabel, removeLabel, element('span', source.name), sourceControl(source));
        list.append(sourceRow);
      }
      keepInputs[0].checked = true;
      keepInputs.forEach((keep, index) => keep.addEventListener('change', () => {
        removeInputs[index].checked = false;
      }));
      removeInputs.forEach((remove, index) => remove.addEventListener('change', () => {
        if (remove.checked) keepInputs[index].checked = false;
      }));
      const status = element('span', '', 'muted'); status.setAttribute('role', 'status');
      const removeButton = button('Delete selected conflicting sources', async () => {
        const keep = keepInputs.find(input => input.checked);
        const removeIds = removeInputs.filter(input => input.checked).map(input => Number(input.value));
        if (!keep || !removeIds.length) {
          status.textContent = 'Choose one source to keep and at least one source to remove.';
          return;
        }
        const keptSource = sources.find(source => source.id === Number(keep.value));
        const removedNames = sources.filter(source => removeIds.includes(source.id)).map(source => source.name);
        if (!window.confirm(`Keep ${keptSource.name} and delete ${removedNames.join(', ')}? This also removes their records from the library.`)) return;
        removeButton.disabled = true;
        status.textContent = 'Removing selected sources…';
        try {
          const hashes = Object.fromEntries(sources.filter(source => source === keptSource || removeIds.includes(source.id))
            .map(source => [source.id, source.sha256]));
          await removeDuplicates({ keepId: keptSource.id, removeIds, hashes });
          status.textContent = 'Selected sources removed.';
        } catch (error) {
          status.textContent = `Could not remove selected sources: ${error.message}`;
        } finally {
          removeButton.disabled = false;
        }
      });
      duplicateGroup.append(list, removeButton, status);
      panel.insertBefore(duplicateGroup, panel.children[firstSource] ?? null);
    }
    // Associated resources stay at their recorded scope, never cloned into a paper.
    const related = (rowsBySubject.get(syllabusOf(row)) ?? []).filter(other => !other.total &&
      other.key !== row.key && other.placement[0] === row.placement[0] && other.placement[1] === row.placement[1] &&
      (other.placement[2] == null || other.placement[2] === row.placement[2]) &&
      (!other.placement[6] || row.placement[2] == null ||
        row.placement[2] >= other.placement[7] && row.placement[2] <= other.placement[8]) &&
      (other.placement[3] == null || other.placement[3] === row.placement[3]) &&
      (other.placement[4] == null || other.placement[4] === row.placement[4] && other.placement[5] === row.placement[5]));
    const links = element('div', '', 'actions');
    for (const other of [row, ...related]) for (const [role, docs] of other.cells) {
      if (other === row && role === kind) continue;
      const link = button(`${scopeLabels(other.placement).slice(1).join(' / ')} · ${documentTypes[role] ?? role} (${docs.length})`, () => inspect(other, role));
      link.prepend(lead(role)); links.append(link);
    }
    if (links.children.length) panel.append(element('h3', 'Associated resources'), links);
    markSelection();
    if (focus) heading.focus();
  }
  // The version assessment and syllabus references report no progress: an
  // indeterminate line over the workbench, dimming what is already shown.
  async function refresh() {
    const work = busy(document.querySelector('.catalogue-workbench'), { label: 'Refreshing catalogue…', announce: false,
      dim: Boolean(snapshotBank) && snapshotBank === getBank() });
    try { await refreshCatalogue(); }
    finally { work.done(); }
  }
  async function refreshCatalogue() {
    const bank = getBank();
    const revision = ++generation;
    const file = bank?.loadedFile;
    let sources;
    if (loadSources) $('refresh-catalogue').disabled = true;
    try { sources = bank && await loadSources?.(bank); }
    catch (error) {
      if (revision === generation && bank === getBank()) {
        $('catalogue-version-status').textContent = `Could not read the catalogue. ${error.message}`;
        $('refresh-catalogue').disabled = false;
      }
      return;
    }
    if (revision !== generation || bank !== getBank()) return;
    totals = sources?.coverage ? totalRows(sources.coverage) : undefined;
    read = new Set(); placed = nothingPlaced(); named = undefined; listFrom = 0;
    const documents = totals ? [] : sources?.documents ?? getDocuments();
    const currentIdentities = sources?.identities ?? bank?.identities;
    [snapshotFile, snapshotRead] = [file, Date.now()];
    if (snapshotBank !== bank || snapshotOnly !== bank?.only) {
      snapshotOnly = bank?.only;
      snapshotBank = bank;
      scope = {};
      snapshotDocuments = documents;
      identities = currentIdentities;
      assessments = new Map();
      references = new Map();
      timetables = {};
      selection = undefined;
      scanError = '';
      filterBar.reset();
      $('catalogue-inspector').hidden = true;
      indexSnapshot();
      render();
    }
    const control = $('refresh-catalogue');
    const status = $('catalogue-version-status');
    control.disabled = true;
    status.textContent = 'Refreshing catalogue…';
    let candidates = [], errorMessage = '';
    try {
      if (sources?.assessments) candidates = sources.assessments;
      else if (bank?.assessVersions && documents.length) candidates = await bank.assessVersions();
    } catch (error) {
      errorMessage = error.message;
    }
    if (revision !== generation || bank !== getBank()) return;
    // A total's reference is its syllabus year's: one is asked for each.
    const scopes = totals ? [...new Map(totals.map(({ placement: p }) => { const own = [p[0], p[1], p[2], null, null, null, ...p.slice(6)], key = JSON.stringify(own); return [key, { key, placement: own }]; })).values()]
      : documents === snapshotDocuments && currentIdentities === identities ? allRows : coverageRows(documents, currentIdentities);
    let evidence = {}, referenceError = '';
    if (scopes.length) {
      try { evidence = await getReferences(scopes.map(r => r.placement)); }
      catch (error) { referenceError = `Syllabus reference unavailable: ${error.message}`; }
    }
    if (revision !== generation || bank !== getBank()) return;
    references = new Map(scopes.map((r, i) => [r.key, evidence.references?.[i]]));
    for (const { key, placement: p } of totals ?? []) references.set(key, references.get(JSON.stringify([p[0], p[1], p[2], null, null, null, ...p.slice(6)])));
    timetables = evidence.timetables ?? {};
    snapshotDocuments = documents;
    identities = currentIdentities;
    assessments = new Map(candidates.map(c => [c.document_id, c]));
    scanError = errorMessage;
    indexSnapshot();
    render();
    control.disabled = !bank;
    status.textContent = [scanError && `Version check unavailable: ${scanError}`, referenceError].filter(Boolean).join(" ");
  }
  // The rows, roles and documents shown for some filters and the search.
  function selectRows(active, countIncomplete = false) {
    const year = active.year ? Number(active.year[0]) : 0;
    const inScope = row => (!scope.syllabus || syllabusOf(row) === scope.syllabus) &&
      (!scope.series || syllabusSeries.get(syllabusOf(row)) === scope.series);
    const pool = year ? rowsByYear.get(year) : scope.syllabus ? rowsBySubject.get(scope.syllabus) : allRows;
    const rows = (pool ?? []).filter(inScope);
    const syllabuses = active.syllabus && new Set(active.syllabus);
    const inSyllabus = row => !syllabuses || syllabuses.has(syllabusOf(row));
    const status = active.status?.[0] ?? '';
    const term = $('source-search').value.toLocaleLowerCase().trim();
    const roles = active.type ? [...kinds.keys()].filter(kind => active.type.includes(kind))
      : [...new Set([...primaryRoles, ...seenKinds])];
    const matchesState = states => !status || (status === 'incomplete' ? incomplete(states) : states.includes(status));
    const labels = row => [...scopeLabels(row.placement), references.get(row.key)?.subject];
    const componentRoles = new Map();
    for (const row of rows) {
      const key = syllabusOf(row);
      if (!componentRoles.has(key)) componentRoles.set(key, new Set(['question_paper', 'mark_scheme']));
      if (row.placement[4]) for (const kind of row.cells.keys()) componentRoles.get(key).add(kind);
    }
    let incompleteCount = 0;
    const counted = rows => rows.reduce((sum, { row }) => sum + (row.weight ?? 1), 0);
    const visible = rows.filter(inSyllabus).map(row => {
      let hasIncomplete = false;
      const expected = componentRoles.get(syllabusOf(row));
      const cells = roles.filter(kind => {
        const docs = row.cells.get(kind) ?? [];
        if (!docs.length && (!row.placement[4] || !expected.has(kind))) return false;
        const states = row.states.get(kind) ?? ['unknown'];
        const match = matchesState(states);
        const pending = countIncomplete && !hasIncomplete && incomplete(states);
        if (!match && !pending) return false;
        if (term && ![...labels(row), ...docs.map(d => d.name)].join(' ').toLocaleLowerCase().includes(term)) return false;
        if (pending) hasIncomplete = true;
        return match;
      });
      if (hasIncomplete) incompleteCount += row.weight ?? 1;
      return {row, cells};
    }).filter(item => item.cells.length);
    const matchingDocs = new Set(visible.flatMap(({row, cells}) => cells.flatMap(k => row.cells.get(k) ?? [])));
    return { year, rows, inSyllabus, status, term, roles, labels, visible, scopes: counted(visible), matchingDocs, incompleteCount };
  }
  function indexSnapshot() {
    const documents = snapshotDocuments;
    indexed++;
    if (totals) {
      assessments = new Map([...named?.assessments ?? [], ...placed.assessments]);
      // A document found by its name takes part where its total would not be found itself.
      const term = named?.term, labelled = ({ placement, key }) => [...scopeLabels(placement).slice(0, 3), references.get(key)?.subject].join(' ').toLocaleLowerCase().includes(term);
      const byLabel = new Set(named && totals.filter(labelled).map(({ group, placement }) => group + placement[3]));
      const found = named ? coverageRows([...named.documents.values()], named.identities, assessments).filter(({ placement }) => !read.has(groupKey(placement)) && !byLabel.has(groupKey(placement) + placement[3])) : [];
      allRows = [...totals.filter(({ group }) => !read.has(group)), ...coverageRows([...placed.documents.values()], placed.identities, assessments), ...found].sort(byPlacement);
    } else allRows = coverageRows(documents, identities, assessments);
    seenKinds = new Set(allRows.flatMap(row => [...row.cells.keys()]));
    const years = [...new Set(allRows.map(r => r.placement[2]).filter(Boolean))].sort((a, b) => b - a);
    // Keep the original placement order, including edition-wide resources
    // in each recorded year to which the edition applies.
    rowsByYear.clear();
    rowsBySubject.clear();
    for (const year of years) rowsByYear.set(Number(year), []);
    for (const row of allRows) {
      const p = row.placement, key = syllabusOf(row);
      if (!rowsBySubject.has(key)) rowsBySubject.set(key, []);
      rowsBySubject.get(key).push(row);
      if (p[2] != null) rowsByYear.get(Number(p[2]))?.push(row);
      else if (p[7] != null) for (const [year, group] of rowsByYear)
        if (p[7] <= year && year <= p[8]) group.push(row);
    }
    kinds = new Map(Object.entries(documentTypes));
    for (const kind of seenKinds) if (!kinds.has(kind)) kinds.set(kind, kind);
    const syllabuses = [...rowsBySubject.keys()];
    domains = new Map([['syllabus', new Map(syllabuses.map(s => [s, s]))], ['year', new Map(years.map(y => [String(y), String(y)]))],
      ['type', kinds], ['status', statusOptions]]);
    // A chosen option this library lacks is dropped, as the old selects did.
    filters = Object.fromEntries(Object.entries(filters).map(([id, keys]) => [id, keys.filter(key => domains.get(id).has(key))])
      .filter(([, keys]) => keys.length));
    // Each syllabus's exam series, preferring a row whose reference records it.
    syllabusSeries = new Map(); seriesInfo = new Map();
    for (const row of allRows) {
      const name = syllabusOf(row), series = seriesOf(row, references);
      if (syllabusSeries.has(name) && (!series.known || seriesInfo.get(syllabusSeries.get(name)).known)) continue;
      syllabusSeries.set(name, series.name); seriesInfo.set(series.name, series);
    }
  }
  // Syllabus years of which only totals are here.
  const unread = group => Boolean(totals) && !read.has(group) && totals.some(row => row.group === group);
  // Reads the documents behind some totals, then draws again with them. wanted:
  // { syllabus }, { groups } or { term } (readPlaces, findPlaces).
  async function readMore(wanted) {
    const key = JSON.stringify(wanted);
    if (reading === key) return;
    reading = key;
    const bank = getBank(), revision = generation, status = $('catalogue-version-status');
    const current = () => reading === key && revision === generation && bank === getBank();
    const work = busy(document.querySelector('.catalogue-workbench'), { label: 'Reading documents…', announce: false, dim: true });
    try {
      const found = await loadPlaces(bank, wanted);
      if (!current()) return;
      const into = addPlaced(found, wanted.term ? nothingPlaced() : placed);
      const fresh = coverageRows([...into.documents.values()], into.identities).filter(({ key }) => !references.has(key));
      const evidence = fresh.length ? await getReferences(fresh.map(row => row.placement)).catch(() => ({})) : {};
      if (!current()) return;
      fresh.forEach((row, at) => references.set(row.key, evidence.references?.[at]));
      timetables = { ...timetables, ...evidence.timetables };
      if (wanted.term) named = { ...into, term: wanted.term };
      else for (const group of wanted.syllabus ? totals.filter(({ placement: [board, code] }) => board === wanted.syllabus[0] && code === wanted.syllabus[1]).map(row => row.group) : wanted.groups.map(groupKey)) read.add(group);
      status.textContent = found.more ? 'Only the newest 1,000 documents with this in their name are found. Type more of the name.' : scanError;
    } catch (error) {
      if (!current()) return;
      status.textContent = `Could not read these documents. ${error.message}`;
      if (wanted.term) named = { ...nothingPlaced(), term: wanted.term };
      else { scope = {}; selection = undefined; listFrom = 0; if (shownView === 'list') $('catalogue-view').value = viewChoice.overview = VIEWS.overview[0][0]; }
    } finally { work.done(); if (reading === key) reading = ''; }
    indexSnapshot();
    render();
  }
  // What has to be read before the chosen level can be drawn.
  function wantedFirst() {
    if (!totals) return;
    if (scope.syllabus) {
      const row = rowsBySubject.get(scope.syllabus)?.find(({ total }) => total);
      return row && (row.placement[1] ? { syllabus: row.placement.slice(0, 2) } : { groups: [JSON.parse(row.group)] });
    }
    const term = $('source-search').value.toLocaleLowerCase().trim();
    if (term && named?.term !== term) return { term };
    if (!term && named) { named = undefined; indexSnapshot(); }
  }
  function render() {
    const first = wantedFirst();
    if (first) { void readMore(first); return; }
    reading = '';
    const seriesMode = syllabusSeries.size >= SERIES_THRESHOLD;
    if (scope.syllabus && !syllabusSeries.has(scope.syllabus)) scope = {};
    if (!seriesMode || (scope.series && ![...syllabusSeries.values()].includes(scope.series))) delete scope.series;
    const level = scope.syllabus ? 'syllabus' : seriesMode && !scope.series ? 'series' : 'syllabi';
    levelKind = level === 'syllabus' ? 'syllabus' : 'overview';
    // A view set by script (a document search, conflict review) is adopted.
    const select = $('catalogue-view'), asked = select.value;
    if (asked && asked !== shownView && VIEWS[levelKind].some(([value]) => value === asked)) viewChoice[levelKind] = asked;
    select.replaceChildren(...VIEWS[levelKind].map(([value, label]) => { const option = element('option', label); option.value = value; return option; }));
    select.value = shownView = viewChoice[levelKind];
    renderCrumbs(seriesMode);
    const { year, rows, inSyllabus, status, term, roles, labels, visible, scopes, matchingDocs, incompleteCount } = selectRows(filters, true);
    const whole = wholeLibrary(filters);
    const summary = $('catalogue-summary');
    summary.replaceChildren();
    const summaryRows = rows.filter(row => inSyllabus(row) &&
      (!term || [...labels(row), ...roles.flatMap(k => (row.cells.get(k) ?? []).map(d => d.name))].join(' ').toLocaleLowerCase().includes(term)));
    const summaryDocs = [...new Set(summaryRows.flatMap(row => roles.flatMap(k => row.cells.get(k) ?? [])))];
    // The scopes choosing the Incomplete status shows, as its option counts them.
    const totals = {incomplete: incompleteCount,
      failed: amount(summaryDocs.filter(d => documentStates(d, assessments.get(d.id)).includes('failed')), whole),
      outdated: amount(summaryDocs.filter(d => documentStates(d, assessments.get(d.id)).includes('outdated')), whole)};
    for (const [value, label] of [['incomplete', 'incomplete scopes'], ['failed', 'failed documents'], ['outdated', 'outdated documents']]) {
      const control = button(`${totals[value]} ${label}`, () => { filters = {...filters, status: [value]}; render(); });
      if (value === 'outdated' && scanError) {
        control.textContent = 'Outdated content unavailable'; control.disabled = true;
      }
      summary.append(control);
    }
    if (allRows.some(row => [...row.states.values()].some(states => states.includes('duplicated')))) {
      summary.append(button('Review conflicts', () => {
        $('source-search').value = '';
        filters = {status: ['duplicated']};
        scope = {};
        $('catalogue-view').value = 'list';
        render();
        $('source-list').querySelector('button')?.focus();
      }));
    }
    const reset = $('reset-catalogue');
    reset.hidden = !$('source-search').value.trim() && !Object.keys(filters).length &&
      !scope.series && !scope.syllabus && shownView !== 'list' && !selection;
    reset.textContent = status === 'duplicated'
      ? 'Close conflict review'
      : 'Return to overview';
    $('catalogue-count').textContent = `${amount(matchingDocs, whole)} documents · ${scopes} scopes`;
    const listView = shownView === 'list';
    $('catalogue-empty').hidden = listView ? matchingDocs.size > 0 : visible.length > 0;
    $('catalogue-empty').textContent = allRows.length ? 'No catalogue entries match these filters.' : 'Imported and linked source documents appear here.';
    $('catalogue-table').hidden = !listView || !matchingDocs.size;
    $('catalogue-matrix').hidden = listView || !visible.length;
    const options = {rows, visible, roles, kinds, selectedRole: filters.type, status, term, selectedYear: year, inspect, selection, references, timetables};
    if (!listView && level !== 'syllabus') $('coverage-body').replaceChildren(...overview(level, visible));
    else if (!listView && shownView === 'boxes') $('coverage-body').replaceChildren(...yearBoxes(options));
    else if (!listView) renderMatrix(options);
    // Built only while it shows: thousands of rows, each needing its scope.
    const rowOf = new Map(), duplicated = new Set();
    if (listView) {
      for (const { row, cells } of visible) for (const kind of cells) for (const source of row.cells.get(kind) ?? [])
        if (source.kind === kind && !rowOf.has(source)) rowOf.set(source, row);
      for (const row of rows) for (const [kind, sources] of row.cells) if (row.states.get(kind)?.includes('duplicated'))
        for (const source of sources) if (source.kind === kind) duplicated.add(source);
    }
    const list = listView ? [...matchingDocs] : [], length = amount(list);
    const pages = $('source-pages');
    pages.hidden = length <= 50;
    function showPage(offset) {
      // A page that falls on totals reads their documents first.
      const groups = new Set(), page = [];
      let at = 0;
      for (const source of list) {
        if (at >= offset + 50) break;
        if (at + (source.count ?? 1) > offset) { if (source.total) groups.add(source.group); else page.push(source); }
        at += source.count ?? 1;
      }
      listFrom = offset;
      if (groups.size) { void readMore({ groups: [...groups].map(group => JSON.parse(group)) }); return; }
      $('source-prev').disabled = offset === 0;
      $('source-next').disabled = offset + 50 >= length;
      $('source-range').textContent = length ? `${offset + 1}–${Math.min(offset + 50, length)} of ${length}` : '';
      $('source-prev').onclick = () => showPage(offset - 50);
      $('source-next').onclick = () => showPage(offset + 50);
      $('catalogue-table').scrollTop = 0;
      $('source-list').replaceChildren(...page.map(documentRow));
    }
    function documentRow(source) {
      const tr = element('tr'), name = element('th'); name.scope = 'row';
      const row = rowOf.get(source);
      name.append(button(source.name, () => inspect(row, source.kind)));
      const status = element('td');
      const states = documentStates(source, assessments.get(source.id));
      for (const state of states) status.append(badge(state));
      if (!states.includes('duplicated') && duplicated.has(source)) status.append(badge('duplicated'));
      const original = element('td'); original.append(sourceControl(source));
      const type = element('td', kinds.get(source.kind)); type.prepend(lead(source.kind));
      tr.append(name, type, status, original); return tr;
    }
    // The page being read keeps its place; anything else begins at the first.
    const view = JSON.stringify([scope, filters, term, shownView]);
    if (listedView !== view) { listedView = view; listFrom = 0; }
    showPage(listFrom < length ? listFrom : 0);
    if (selection) {
      const { key, kind, documents } = selection;
      const matches = visible.filter(item => item.cells.includes(kind)).map(item => item.row);
      const sameScope = matches.find(row => row.key === key);
      const sameDocument = matches.find(row => row.cells.get(kind)?.some(source => documents.has(source.id)));
      const row = sameScope?.cells.get(kind)?.some(source => documents.has(source.id))
        ? sameScope : sameDocument ?? sameScope;
      if (row) inspect(row, kind, false);
      else {
        selection = undefined;
        $('catalogue-inspector').hidden = true;
      }
    }
    filterBar.render();
  }
  // Exam series or syllabuses at the current level, in the chosen view.
  function overview(level, visible) {
    const groups = new Map();
    for (const item of visible) {
      const name = level === 'series' ? syllabusSeries.get(syllabusOf(item.row)) : syllabusOf(item.row);
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(item);
    }
    const entries = [...groups].map(([name, items]) => {
      const entry = summarise(name, items);
      entry.detail = level === 'series' ? countOf(entry.syllabuses.size, 'syllabus', 'syllabuses')
        : items.map(({row}) => references.get(row.key)?.subject).find(Boolean) ?? '';
      const series = level === 'series' ? seriesInfo.get(name) : null;
      entry.board = series?.board ?? items[0].row.placement[0] ?? '';
      entry.stage = series?.stage ?? 0;
      return entry;
    }).sort((a, b) => boardOrder(a, b) || byName(a, b));
    const open = (name, state) => {
      scope = level === 'series' ? { series: name } : { ...scope, syllabus: name };
      if (state) filters = { ...filters, status: [state] };
      render();
      $('sources-title').focus();
    };
    if (shownView === 'progress') return progressView(entries, open);
    if (shownView === 'table') return crosstabView(entries, open, state => { filters = { ...filters, status: [state] }; render(); }, wholeLibrary(filters));
    const label = element('label', 'Sort'), sort = element('select');
    sort.id = 'catalogue-sort';
    for (const [value, [name]] of Object.entries(stripSorts)) { const option = element('option', name); option.value = value; sort.append(option); }
    sort.value = stripSort;
    sort.onchange = () => {
      stripSort = sort.value;
      try { localStorage.setItem('peep-catalogue-sort', stripSort); } catch {}
      render();
      $('catalogue-sort')?.focus();
    };
    label.append(sort);
    entries.sort((a, b) => a.board.localeCompare(b.board) || stripSorts[stripSort][1](a, b) || a.stage - b.stage || byName(a, b));
    return stripsView(entries, open, level !== 'series', label);
  }
  function renderCrumbs(seriesMode) {
    const series = seriesMode ? scope.series ?? (scope.syllabus && syllabusSeries.get(scope.syllabus)) : undefined;
    const subject = scope.syllabus && (rowsBySubject.get(scope.syllabus) ?? []).map(row => references.get(row.key)?.subject).find(Boolean);
    const trail = [['Archive', {}]];
    if (series) trail.push([series, { series }]);
    if (scope.syllabus) trail.push([[scope.syllabus, subject].filter(Boolean).join(' · '), scope]);
    const crumbs = $('catalogue-crumbs');
    crumbs.replaceChildren();
    trail.forEach(([label, target], i) => {
      if (i) crumbs.append(element('span', '›', 'muted'));
      if (i === trail.length - 1) { const here = element('strong', label); here.setAttribute('aria-current', 'location'); crumbs.append(here); }
      else crumbs.append(button(label, () => { scope = target; render(); }));
    });
  }
  $('catalogue-view').onchange = () => {
    viewChoice[levelKind] = $('catalogue-view').value;
    if (viewChoice[levelKind] !== 'list') try { localStorage.setItem(`peep-catalogue-view:${levelKind}`, viewChoice[levelKind]); } catch {}
    render();
  };
  let searchTimer;
  $('source-search').oninput = () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(render, searchDelay($('source-search').value));
  };
  $('refresh-catalogue').onclick = refresh;
  $('reset-catalogue').onclick = resetOverview;
  return {
    open() { if (snapshotBank !== getBank() || snapshotOnly !== getBank()?.only ||
      // The whole library read by a server that is importing: often enough, not at every save.
      (loadSources && snapshotFile !== getBank()?.loadedFile && Date.now() - snapshotRead > 300000)) void refresh(); },
    refresh,
    // Clear the named filters, or all of them, without rendering the catalogue.
    clearFilters(...ids) {
      filters = ids.length ? Object.fromEntries(Object.entries(filters).filter(([id]) => !ids.includes(id))) : {};
      if (!ids.length) scope = {};
      filterBar.render();
    },
  };
}
