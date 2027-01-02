// The Syllabuses page: the library's syllabuses, one syllabus (topics, papers,
// exam make-up) and one topic. Content comes from saved syllabus readings
// (schema/ai-document/README.md), one edition at a time; papers and question
// counts come from the explorer's index. Every level has an address, so Back works:
//   #syllabus, #syllabus/<board>/<code>, …/papers, …/make-up, …/topic/<node id>,
//   …/<group> (GROUPS), …/related, …/related/<this edition id>-<other edition id>, …/changes
import { isLater } from './syllabus-identity.js';
import { objectiveGroups, paperName, paperTitle, shareText } from './syllabus-projection.js';
import { boardLabel, boardValue } from './question-hierarchy.js';
import { boardMark, hidden, pins, syllabusMark, toggleHidden, togglePin } from './syllabus-marks.js';
import { subjectGroups } from './subject-groups.js';
import { pdfNameLink } from './activity.js';
import { busy } from './busy.js';
import { button, element, syllabusLabel } from './ui.js';
import { mathElement } from './math.js';

const $ = id => document.getElementById(id);
const tierLabels = { core: 'Core', supplement: 'Supplement' };
const editionYears = e => e.last == null ? `from ${e.first}` : e.first === e.last ? String(e.first) : `${e.first}–${e.last}`;
// Where an edition stands this year among the saved editions of its syllabus:
// not yet examined, examined now (outgoing once a later one is saved), or no
// longer examined. A class may be taught the incoming one while another sits the outgoing.
function editionStanding(edition, editions, year = new Date().getFullYear()) {
  if (edition.first > year) return 'Incoming';
  if (edition.last != null && edition.last < year) return 'Past';
  return editions.some(other => other.first > edition.first) ? 'Outgoing' : 'Current';
}
const plural = (count, one, many = one + 's') => `${count.toLocaleString()} ${count === 1 ? one : many}`;
const words = category => category.replaceAll('_', ' ');
const joined = list => list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list.join('');
const versionName = version => /^\d/.test(version) ? `version ${version}` : `the version of ${version}`;
// Points with a page of their own, as long as nothing else stands above them;
// the rest is read on the page above.
const PAGES = ['discipline', 'topic', 'knowledge_area', 'knowledge_theme', 'knowledge_heading'];
// Points that hang from no such heading, each group a page after the topics.
// Under a heading its kinds stand together below the group's name.
const GROUPS = [
  { key: 'set-texts', label: 'Set texts', kinds: ['set_text'] },
  { key: 'skills', label: 'Skills', kinds: ['skill', 'practical_skill', 'mathematical_requirement'] },
  { key: 'language', label: 'Language', kinds: ['language_item'] },
  { key: 'formulas', label: 'Formulas', kinds: ['formula'] },
  { key: 'key-concepts', label: 'Key concepts', kinds: ['key_concept'] },
  { key: 'conceptual-understandings', label: 'Conceptual understandings', kinds: ['conceptual_understanding'] },
  { key: 'nature-of-science', label: 'Nature of science', kinds: ['nature_of_science_aspect'] },
  { key: 'command-words', label: 'Command words', kinds: ['command_word'] },
  { key: 'knowledge-questions', label: 'Knowledge questions', kinds: ['knowledge_question'] },
  { key: 'other', label: 'Other content', kinds: [] },
];
const groupOf = kind => GROUPS.find(group => group.kinds.includes(kind)) ?? GROUPS.at(-1);
const OBJECTIVES = { key: 'make-up', label: 'Assessment objectives' };
// What a list of points of one kind is headed.
const kindNames = { skill: 'Skills', practical_skill: 'Practical skills', mathematical_requirement: 'Mathematical requirements',
  example_topic: 'Sub-topics (examples only)', assessment_objective: OBJECTIVES.label };
const headingOf = kind => kindNames[kind] ?? (groupOf(kind).kinds.length ? groupOf(kind).label : 'What students must know');
// A point without a title of its own is titled by its label or by the start of its text.
const plain = text => (text ?? '').replace(/\s+/g, ' ').trim();
function ownTitle({ kind, label, title, text }) {
  const own = plain(title), first = plain((text ?? '').split('\n')[0]);
  const derived = own === plain(label) || first === own || first.startsWith(own.replace(/\s*…$/, '')) && (own.endsWith('…') || own.length > 190);
  return derived || kind === 'set_text' && first.includes(own) ? '' : title;
}
// Projected text keeps LaTeX inside \(…\); only those runs are typeset.
function withMath(node, text) {
  text.split(/\\\(([\s\S]*?)\\\)/).forEach((part, i) => {
    if (part) node.append(i % 2 ? mathElement(part) : part);
  });
  return node;
}
function link(label, route, className = '') {
  const a = element('a', label, className);
  a.href = '#' + route;
  return a;
}
const routeTo = (syllabus, ...rest) => ['syllabus', syllabus.board, syllabus.code, ...rest].map(part => encodeURIComponent(part)).join('/');

const row = (tag, cells) => {
  const tr = element('tr');
  tr.append(...cells.map((cell, index) => {
    const made = element(tag === 'th' || !index ? 'th' : 'td');
    made.append(cell);
    if (made.tagName === 'TH') made.scope = tag === 'th' ? 'col' : 'row';
    return made;
  }));
  return tr;
};
// A table without the columns that nothing fills. columns: [heading, cell of a row or null].
// What a paper lacks is a dash; its sections are left blank.
function tableOf(columns, rows) {
  const filled = columns.filter(([, cell], index) => !index || rows.some(item => cell(item) != null));
  const table = element('table'), scroll = element('div', '', 'table-scroll');
  table.append(row('th', filled.map(([heading]) => heading)), ...rows.map(item => row('td', filled.map(([, cell]) => cell(item) ?? (item.depth ? '' : '—')))));
  scroll.append(table);
  return scroll;
}
const changedMark = version => element('span', `changed in ${versionName(version)}`, 'syllabus-changed');
const duration = minutes => minutes == null ? null : minutes < 240 ? `${minutes} min` : `${+(minutes / 60).toFixed(1)} hours`;

// Papers, routes, weightings and other saved content of an edition.
function syllabusMakeup({ content, changed }) {
  const makeup = content.makeup;
  if (!makeup || !(makeup.components.length || makeup.routes.length || makeup.other.length)) return [];
  const block = element('section', '', 'syllabus-makeup');
  const byId = new Map(content.nodes.map(node => [node.id, node]));
  const groups = objectiveGroups(makeup.weightings, id => byId.get(id)?.label ?? byId.get(id)?.title ?? '?');
  const routeName = id => makeup.routes.find(route => route.id === id)?.title;
  const percent = (component, key, weightings = makeup.weightings) => shareText(weightings.filter(w => w.component === component), key, routeName);
  // Content by the level that takes all of it, or else by its parts.
  const takes = sets => makeup.tracks.find(track => track.sets.length === sets.length && track.sets.every(set => sets.includes(set)))?.label
    ?? sets.map(set => makeup.sets.find(({ key }) => key === set)?.label ?? set).join(' + ');
  // Each paper is followed by its sections.
  const inOrder = (above, depth) => makeup.components.filter(paper => paper.parent === (above?.id ?? null))
    .flatMap(paper => [{ ...paper, depth, content: paper.sets.join() === above?.sets.join() ? null : takes(paper.sets) || null }, ...inOrder(paper, depth + 1)]);
  const papers = inOrder(null, 0), routed = makeup.routes.length > 1;
  if (papers.length) block.append(element('h2', 'Papers'), tableOf([
    ['Paper', paper => {
      const cell = element('span', '– '.repeat(paper.depth) + paperTitle(paper));
      if (changed.papers.has(paper.id)) cell.append(' ', changedMark(changed.papers.get(paper.id)));
      return cell;
    }],
    ['Time', paper => duration(paper.duration)],
    ['Marks', paper => paper.marks],
    ['Questions', paper => [paper.questionCount, paper.questionFormat].filter(value => value != null && value !== '').join(' ') || null],
    ['Content', paper => paper.content],
    ['Grades', paper => paper.gradeRange],
    ...(routed ? [] : [['Share', paper => percent(paper.id, '')]]),
    ...groups.map(group => [group.label, paper => percent(paper.id, group.key)]),
    ['In the library', paper => paper.papers ? plural(paper.papers, 'paper') : null],
  ], papers));
  // Which papers each route takes and what they count for. A share printed for
  // the route comes before the paper's own, which holds whatever the route.
  const nameOf = code => { const paper = papers.find(item => item.code === code); return paper?.label ?? paper?.title ?? paperName(code); };
  const choices = route => {
    const members = new Map();
    for (const { code, group } of route.members) if (group) members.set(group, [...(members.get(group) ?? []), nameOf(code)]);
    return [...members.values()].map(list => `one of ${list.join(' or ')}`);
  };
  const about = route => [route.gradeRange && `grades ${route.gradeRange}`, ...(routed ? choices(route) : [])].filter(Boolean).join('; ');
  if (routed) {
    const share = (route, component, key) => {
      const own = makeup.weightings.filter(w => w.component === component && w.objectives.join('\n') === key), exact = own.filter(w => w.route === route.id);
      return shareText((exact.length ? exact : own.filter(w => w.route == null)).map(w => ({ ...w, route: null })), key);
    };
    const depends = groups.filter(group => makeup.weightings.some(w => w.component == null && w.route != null && w.objectives.join('\n') === group.key));
    block.append(element('h2', 'Routes'), tableOf([
      ['Route', route => { const cell = element('span', route.title), note = about(route); if (note) cell.append(element('small', note, 'muted')); return cell; }],
      ...papers.filter(paper => makeup.routes.some(route => route.members.some(({ code }) => code === paper.code))).map(paper =>
        [paperTitle(paper), route => route.members.some(({ code }) => code === paper.code) ? share(route, paper.id, '') ?? 'yes' : null]),
      ...depends.map(group => [group.label, route => share(route, null, group.key)]),
    ], makeup.routes));
  } else for (const route of makeup.routes) block.append(element('p', `Route: ${route.title}${about(route) ? ` (${about(route)})` : ''}. Papers: ` +
    `${[...route.members.filter(({ group }) => !group).map(({ code }) => nameOf(code)), ...choices(route)].join(', ') || 'none named'}.`));
  const general = makeup.weightings.filter(w => !routed || w.route == null);
  const overall = groups.filter(group => percent(null, group.key, general) != null).map(group => `${group.label} ${percent(null, group.key, general)}`);
  if (overall.length) block.append(element('p', `Assessment objectives in the whole qualification: ${overall.join(', ')}.`));
  if (makeup.other.length) block.append(element('p', 'Also saved from the guide: ' +
    makeup.other.map(o => `${words(o.category)} (${o.count})`).join(', ') + '.', 'muted'));
  if (makeup.links.length) block.append(element('p', 'Links saved: ' +
    makeup.links.map(link => `${words(link.predicate)} (${link.count})`).join(', ') + '.', 'muted'));
  return [block];
}

// A chosen level per syllabus, kept in this browser.
const LEVELS_KEY = 'peep:syllabus-levels';
let levels = {};
try { levels = JSON.parse(localStorage.getItem(LEVELS_KEY)) ?? {}; } catch {}

// How the list of syllabuses is arranged, kept in this browser.
const ARRANGE_KEY = 'peep:syllabus-arrange';
let arrange = 'board';
try { if (localStorage.getItem(ARRANGE_KEY) === 'group') arrange = 'group'; } catch {}

// explorer: the question explorer's syllabuses(), papersOf(path), openScope(path)
// and marksChanged(). openQuestions: shows the Questions workspace.
export function createSyllabusView({ getBank, explorer, openQuestions }) {
  const view = $('syllabus-body');
  let bank, editions = [], error = '', loading = null, listedFrom, route = 'syllabus', term = '';
  // The content of the editions opened so far, by id, kept until another reading
  // is saved; points that are in none of a syllabus's editions; requests under
  // way; why the last one failed, until the next page is opened.
  const contents = new Map(), nowhere = new Set(), asked = new Set();
  let reading, failure = '';
  const chosen = new Map();
  // The map of related syllabuses (syllabus-links.js linkSummary) and the links
  // of the pairs opened so far, by "<this edition>-<other edition>".
  let map = [];
  const linkPages = new Map();
  const forget = () => { contents.clear(); nowhere.clear(); asked.clear(); linkPages.clear(); };

  // Syllabuses with questions, with saved content, or both.
  function syllabuses() {
    const found = new Map(explorer.syllabuses().map(entry => [entry.key, { ...entry, editions: [] }]));
    for (const edition of editions) {
      const board = boardValue(edition.board, edition.qualification), key = syllabusMark(board, edition.code);
      if (!found.has(key)) found.set(key, { key, board, boardLabel: boardLabel(edition.board, edition.qualification), code: edition.code, questions: 0, path: null, editions: [],
        label: syllabusLabel(edition.board, edition.code, edition.title) });
      found.get(key).editions.push(edition);
    }
    return [...found.values()];
  }

  // The list of editions, without their content. It is read once for each saved
  // state of the library, when a page of this workspace is opened.
  async function load() {
    const current = getBank();
    if (bank !== current) { bank = current; editions = []; error = ''; listedFrom = loading = null; chosen.clear(); term = ''; reading = undefined; forget(); }
    const from = current?.loadedFile;
    if (loading || !current?.syllabusEditions || from === listedFrom) return loading;
    const work = busy(view, { label: 'Reading saved syllabuses…' });
    const mine = loading = (async () => {
      let read = null, problem = '';
      let links = [];
      try {
        if (current.partial) {
          await explorer.directory(current);
          if (loading !== mine) { work.done(); return; }
          if (!view.contains(document.activeElement)) render();
        }
        read = await current.syllabusEditions(error ? undefined : reading);
        links = await current.syllabusLinkSummary?.() ?? [];
      }
      catch (cause) { problem = `The saved syllabuses could not be read: ${cause.message}`; }
      const linked = JSON.stringify(links) !== JSON.stringify(map);
      work.done();
      if (loading !== mine) return;
      map = links;
      loading = null; listedFrom = from;
      if (read && read.reading === reading && !error && !linked) return;
      if (read?.editions) { ({ reading, editions } = read); forget(); }
      else if (linked) linkPages.clear();
      error = problem;
      const typing = document.activeElement?.id === 'syllabus-search';
      render();
      if (typing) $('syllabus-search')?.focus();
    })();
    return mine;
  }
  // The content of the edition a page is about: at once if it was opened before;
  // otherwise null, and the page is drawn again when it has arrived. The edition
  // that has the point comes before the chosen one.
  function contentOf(syllabus, edition, point, page) {
    const ids = [edition, ...syllabus.editions].map(({ id }) => id), key = JSON.stringify([ids, point]);
    const holds = id => contents.get(id)?.nodes.some(node => node.id === point);
    const id = point == null || nowhere.has(point) ? edition.id : ids.find(holds);
    if (contents.has(id)) return contents.get(id);
    if (asked.has(key) || failure) return null;
    asked.add(key);
    const current = bank, before = reading, work = busy(view, { label: 'Reading the saved syllabus…', skeleton: page && { into: page, kind: 'text' } });
    current.syllabusEdition({ editions: ids, point }).then(content => {
      if (bank !== current || reading !== before) return;
      contents.set(content.id, content);
      if (point != null && !content.nodes.some(node => node.id === point)) nowhere.add(point);
    }, cause => { if (bank === current) failure = `The saved content of this syllabus could not be read: ${cause.message}`; })
      .finally(() => { work.done(); if (bank === current && reading === before) { asked.delete(key); if (route !== 'syllabus') render(); } });
    return null;
  }

  function render() {
    const [, board, code, tab, id] = route.split('/').map(part => { try { return decodeURIComponent(part); } catch { return part; } });
    const syllabus = code && syllabuses().find(entry => entry.board === board && entry.code === code);
    $('syllabus-crumbs').replaceChildren(...(code ? [link('My syllabuses', 'syllabus')] : []));
    $('syllabus-page-title').textContent = syllabus ? syllabus.label : 'My syllabuses';
    $('syllabus-actions').replaceChildren();
    if (syllabus) renderSyllabus(syllabus, tab, id);
    else if (code) view.replaceChildren(element('p', loading ? '' : 'This library has no such syllabus.', 'empty-state'));
    else renderHome();
    for (const problem of [error, failure]) if (problem) view.prepend(element('p', problem, 'notice'));
  }

  // ---- The library's syllabuses ----
  const content = editions => !editions.length ? 'no topics yet'
    : (editions[0].topics ? plural(editions[0].topics, 'topic') : 'content saved') + (editions.some(edition => edition.outstanding) ? ' · a newer version exists' : '');
  const facts = syllabus => `${syllabus.questions == null ? `${plural(syllabus.papers, 'paper')}, not open` : syllabus.questions ? plural(syllabus.questions, 'question') : 'No questions'} · ${content(syllabus.editions)}`;
  function marks(syllabus) {
    const pinned = pins.has(syllabus.key), isHidden = hidden.has(syllabus.key);
    const change = action => () => { action(syllabus.key); explorer.marksChanged(); render(); };
    const pin = button(pinned ? '★' : '☆', change(togglePin));
    pin.className = 'syllabus-mark'; pin.dataset.pinned = pinned;
    pin.title = pinned ? 'Unpin' : 'Pin to the top';
    pin.setAttribute('aria-label', `${pinned ? 'Unpin' : 'Pin'} ${syllabus.label}`);
    const hide = button(isHidden ? 'Show' : 'Hide', change(toggleHidden));
    hide.className = 'syllabus-mark'; hide.title = isHidden ? 'Move back to the list' : 'Move to More';
    hide.setAttribute('aria-label', `${isHidden ? 'Show' : 'Hide'} ${syllabus.label}`);
    return pinned ? [pin] : [pin, hide];
  }
  function rowOf(syllabus) {
    const item = element('li', '', 'syllabus-row');
    item.append(link(syllabus.label, routeTo(syllabus)), element('span', facts(syllabus), 'muted'), ...marks(syllabus));
    return item;
  }
  function byBoard(list) {
    const boards = new Map();
    for (const syllabus of list) boards.set(syllabus.boardLabel, [...(boards.get(syllabus.boardLabel) ?? []), syllabus]);
    return [...boards].flatMap(([label, members]) => {
      return [element('h3', label), ...(arrange === 'group' ? byGroup(members) : [rowsOf(members)])];
    });
  }
  function rowsOf(members) {
    const rows = element('ul', '', 'syllabus-rows');
    rows.append(...members.map(rowOf));
    return rows;
  }
  // A board's syllabuses under its own subject groups; one that counts in two is under both.
  function byGroup(members) {
    const groups = new Map(), loose = [];
    for (const syllabus of members) {
      const found = subjectGroups(syllabus.board, syllabus.code, syllabus.label);
      if (!found.length) loose.push(syllabus);
      for (const { order, name } of found) {
        if (!groups.has(order)) groups.set(order, { name, members: [] });
        groups.get(order).members.push(syllabus);
      }
    }
    const list = [...groups].sort(([a], [b]) => a - b).map(([, group]) => group);
    if (loose.length) list.push({ name: list.length ? 'Not in a group' : '', members: loose });
    return list.flatMap(group => [...(group.name ? [element('h4', group.name)] : []), rowsOf(group.members)]);
  }
  function renderHome() {
    const all = syllabuses();
    const pinned = all.filter(syllabus => pins.has(syllabus.key));
    const rest = all.filter(syllabus => !pins.has(syllabus.key));
    const isHidden = syllabus => hidden.has(syllabus.key) || hidden.has(boardMark(syllabus.board));
    const cards = element('div', '', 'syllabus-cards');
    for (const syllabus of pinned) {
      const card = element('article', '', 'syllabus-card'), head = element('div', '', 'syllabus-card-head');
      head.append(link(syllabus.label, routeTo(syllabus), 'syllabus-card-title'), ...marks(syllabus));
      card.append(head, element('p', syllabus.boardLabel, 'muted'), element('p', facts(syllabus)));
      cards.append(card);
    }
    const list = element('div');
    const showList = () => {
      const wanted = term.trim().toLocaleLowerCase();
      const matching = rest.filter(syllabus => !wanted || `${syllabus.label} ${syllabus.code} ${syllabus.boardLabel}`.toLocaleLowerCase().includes(wanted));
      const shown = matching.filter(syllabus => !isHidden(syllabus)), more = matching.filter(isHidden);
      list.replaceChildren(...byBoard(shown));
      if (more.length) {
        const details = element('details');
        details.open = Boolean(wanted);
        details.append(element('summary', `More (${more.length})`), ...byBoard(more));
        list.append(details);
      }
      if (!matching.length && all.length) list.append(element('p', wanted ? 'No syllabus matches.' : '', 'empty-state'));
    };
    const search = element('input');
    search.type = 'search'; search.id = 'syllabus-search'; search.value = term; search.placeholder = 'Subject, code or board';
    search.oninput = () => { term = search.value; showList(); };
    const field = element('label', 'Find a syllabus', 'search-field'); field.append(search);
    const order = element('select');
    order.append(new Option('Board', 'board', false, arrange === 'board'), new Option('Board and subject group', 'group', false, arrange === 'group'));
    order.onchange = () => { arrange = order.value; try { localStorage.setItem(ARRANGE_KEY, arrange); } catch {} showList(); };
    const arranging = element('label', 'Arrange by ', 'syllabus-arrange'); arranging.append(order);
    const tools = element('div', '', 'syllabus-tools'); tools.append(field, arranging);
    showList();
    view.replaceChildren(
      pinned.length ? cards : element('p', all.length ? 'Select ☆ beside the syllabuses you teach to keep them here.' : 'Imported papers and saved syllabuses appear here.', 'empty-state'),
      ...(rest.length ? [element('h2', pinned.length ? 'Other syllabuses' : 'All syllabuses'), tools, list] : []));
  }

  // ---- One syllabus ----
  function renderSyllabus(syllabus, tab, id) {
    if (syllabus.path) $('syllabus-actions').append(button('Browse its questions', () => { explorer.openScope(syllabus.path); openQuestions(); }));
    const pairs = related(syllabus);
    let edition = syllabus.editions.find(e => e.id === chosen.get(syllabus.key)) ?? syllabus.editions[0];
    const before = edition ? parentsOf(syllabus, edition) : [];
    const here = tab === 'papers' || tab === 'make-up' || (tab === 'related' && pairs.length) || (tab === 'changes' && before.length) ? tab : 'topics', point = tab === 'topic' ? Number(id) : null, page = element('div');
    // The papers' own page needs no more than the edition's years.
    const content = edition && here !== 'related' && here !== 'changes' && (here !== 'papers' || edition.outstanding) ? contentOf(syllabus, edition, point, here === 'papers' ? null : page) : null;
    if (content) edition = syllabus.editions.find(e => e.id === content.id);
    if (edition) chosen.set(syllabus.key, edition.id);
    const tabs = element('nav', '', 'syllabus-tabs');
    tabs.setAttribute('aria-label', 'Syllabus sections');
    for (const [name, label, target] of [['topics', 'Topics', []], ['papers', 'Papers', ['papers']], ['make-up', 'Exam make-up', ['make-up']],
      ...(before.length ? [['changes', 'Changes', ['changes']]] : []), ...(pairs.length ? [['related', 'Related syllabuses', ['related']]] : [])]) {
      const a = link(label, routeTo(syllabus, ...target));
      if (name === here) a.setAttribute('aria-current', 'page');
      tabs.append(a);
    }
    const about = element('div', '', 'syllabus-about');
    about.append(element('span', syllabus.boardLabel));
    if (syllabus.editions.length > 1) {
      const choice = element('select');
      choice.append(...syllabus.editions.map(e => new Option(`${editionStanding(e, syllabus.editions)} · ${editionYears(e)} · version ${e.version}`, e.id, false, e === edition)));
      choice.onchange = () => { chosen.set(syllabus.key, Number(choice.value)); location.hash = routeTo(syllabus, ...(here === 'topics' ? [] : [here])); render(); };
      const label = element('label', 'Edition '); label.append(choice);
      about.append(label);
    } else if (edition) about.append(element('span', `${editionStanding(edition, syllabus.editions)} · examinations ${editionYears(edition)} · version ${edition.version}`));
    for (const { name, path } of content?.pdfs ?? []) about.append(pdfNameLink(name, () => bank.files.repositoryFile(path)));
    const ctx = content && context(syllabus, content), scrolled = view.querySelector('.syllabus-contents')?.scrollTop;
    view.replaceChildren(about, ...(ctx ? outstanding(ctx, edition, tab == null) : []), tabs, page);
    if (here === 'related') renderRelated(page, syllabus, pairs, id);
    else if (here === 'changes') renderChanges(page, syllabus, edition, before);
    else if (here === 'papers') renderPapers(page, syllabus, edition);
    else if (!edition) page.append(element('p', loading ? 'Reading saved syllabuses…'
      : 'No syllabus content is saved for this subject yet. Use Add a syllabus to save its topics and exam make-up.', 'empty-state'));
    else if (ctx && here === 'make-up') {
      const parts = [...syllabusMakeup(ctx), ...objectives(ctx)];
      page.append(...(parts.length ? parts : [element('p', 'The saved reading does not describe the exam.', 'empty-state')]));
    } else if (ctx) renderTopics(page, about, ctx, tab, point, scrolled);
  }

  // ---- Changes: an edition against the edition or editions it follows ----
  // Those the library records (a renamed, split or merged subject), or else the
  // edition of the same syllabus examined before it.
  function parentsOf(syllabus, edition) {
    const stated = edition.follows?.map(id => editions.find(e => e.id === id)).filter(Boolean) ?? [];
    if (stated.length) return stated;
    const earlier = syllabus.editions.filter(e => e.first < edition.first).sort((a, b) => b.first - a.first)[0];
    return earlier ? [earlier] : [];
  }
  const changeWords = { 'new': 'New', reworded: 'Reworded', level: 'Moved to another level', dropped: 'Dropped' };
  function renderChanges(page, syllabus, edition, before) {
    page.append(element('p', 'What this edition changes, read from the links between its points and those of the edition it follows. '
      + 'A point with no link counts as new, so the list is only as good as the links.', 'muted'));
    for (const parent of before) {
      const key = `changes ${edition.id}-${parent.id}`, held = linkPages.get(key);
      page.append(element('h2', `Since ${editionName(parent)}`));
      if (!held) {
        page.append(element('p', failure ? '' : 'Comparing the editions…', 'muted'));
        if (asked.has(key) || failure) continue;
        asked.add(key);
        const current = bank;
        current.syllabusChanges(edition.id, parent.id).then(found => { if (bank === current) linkPages.set(key, found); },
          cause => { if (bank === current) failure = `The editions could not be compared: ${cause.message}`; })
          .finally(() => { asked.delete(key); if (bank === current && route !== 'syllabus') render(); });
        continue;
      }
      const count = name => held.filter(({ change }) => change === name).length;
      const kept = held.length - count('new') - count('dropped');
      if (!kept) { page.append(element('p', 'No points of these two editions are linked yet, so their changes cannot be shown.', 'empty-state')); continue; }
      page.append(element('p', [`${count('same').toLocaleString()} the same`, ...Object.entries(changeWords).map(([name, words]) => `${count(name).toLocaleString()} ${words.toLowerCase()}`)].join(' · ')));
      const changed = held.filter(({ change }) => change !== 'same');
      if (changed.length) page.append(tableOf([['Change', item => changeWords[item.change]],
        ['Point', item => `${item.address} ${item.title}`],
        ['Was', item => item.from.length ? item.from.map(({ address }) => address).join(', ') : null]],
      changed.sort((a, b) => Object.keys(changeWords).indexOf(a.change) - Object.keys(changeWords).indexOf(b.change))));
    }
  }

  // ---- Related syllabuses: the map, and the links of one pair ----
  // The pairs of the map that one of this syllabus's editions is in, as this
  // syllabus sees them: { mine, other, links, relations, linked, of, otherLinked, otherOf }.
  const turned = { broader: 'narrower', narrower: 'broader' };
  function related(syllabus) {
    const ids = new Set(syllabus.editions.map(({ id }) => id));
    return map.flatMap(pair => {
      const forward = ids.has(pair.a.id);
      if (!forward && !ids.has(pair.b.id)) return [];
      const relations = forward ? pair.relations : Object.fromEntries(Object.entries(pair.relations).map(([name, count]) => [turned[name] ?? name, count]));
      return [forward ? { mine: pair.a, other: pair.b, links: pair.links, relations, linked: pair.aLinked, of: pair.aOf, otherLinked: pair.bLinked, otherOf: pair.bOf }
        : { mine: pair.b, other: pair.a, links: pair.links, relations, linked: pair.bLinked, of: pair.bOf, otherLinked: pair.aLinked, otherOf: pair.aOf }];
    });
  }
  const editionName = e => `${syllabusLabel(e.board, e.code, e.title)} · ${editionYears(e)}`;
  const share = (linked, of) => of ? `${linked.toLocaleString()} of ${of.toLocaleString()} (${Math.round(linked / of * 100)}%)` : '—';
  const relationWords = { equivalent: 'the same as', narrower: 'narrower than', broader: 'broader than', overlaps: 'overlaps with' };
  const kinds = relations => ['equivalent', 'narrower', 'broader', 'overlaps'].filter(name => relations[name])
    .map(name => `${relations[name].toLocaleString()} ${name === 'overlaps' ? 'overlapping' : name}`).join(' · ');
  function renderRelated(page, syllabus, pairs, id) {
    const pair = id && pairs.find(({ mine, other }) => `${mine.id}-${other.id}` === id);
    if (!pair) {
      page.append(element('p', 'Syllabuses whose points are linked to points of this one. A question tagged with a point counts for the points it is linked to as the same or broader. '
        + 'Shares are of the content points in the sections that have any link.', 'muted'),
      tableOf([['Related syllabus', item => link(editionName(item.other), routeTo(syllabus, 'related', `${item.mine.id}-${item.other.id}`))],
        ['This syllabus', item => syllabus.editions.length > 1 ? editionYears(item.mine) : null],
        ['Links', item => item.links.toLocaleString()],
        ['Of this syllabus', item => share(item.linked, item.of)],
        ['Of the other', item => share(item.otherLinked, item.otherOf)],
        ['This point is', item => kinds(item.relations)]], pairs));
      return;
    }
    const key = `${pair.mine.id}-${pair.other.id}`, held = linkPages.get(key);
    page.append(link('All related syllabuses', routeTo(syllabus, 'related')), element('h2', `${editionName(pair.mine)} and ${editionName(pair.other)}`));
    if (!held) {
      page.append(element('p', failure ? '' : 'Reading the links…', 'muted'));
      if (asked.has(key) || failure) return;
      asked.add(key);
      const current = bank;
      current.syllabusLinks(pair.mine.id, pair.other.id).then(found => { if (bank === current) linkPages.set(key, found); },
        cause => { if (bank === current) failure = `The links could not be read: ${cause.message}`; })
        .finally(() => { asked.delete(key); if (bank === current && route !== 'syllabus') render(); });
      return;
    }
    const { links, unlinked } = held, status = element('p', '', 'muted');
    status.setAttribute('role', 'status');
    // A verdict is saved, then the pair and the map are read again.
    const review = verdicts => async () => {
      const current = bank;
      for (const control of page.querySelectorAll('button')) control.disabled = true;
      status.textContent = 'Saving…';
      try {
        const { publishLinkReview } = await import('./library-storage.js');
        await publishLinkReview(current, verdicts);
        if (bank !== current) return;
        linkPages.delete(key);
        map = await current.syllabusLinkSummary();
        render();
      } catch (cause) {
        status.textContent = `Could not save. ${cause.message}`;
        for (const control of page.querySelectorAll('button')) control.disabled = false;
      }
    };
    const proposed = links.filter(({ state }) => state === 'proposed'), writable = Boolean(bank?.dbHandle);
    const count = state => links.filter(link => link.state === state).length;
    page.append(element('p', [`${plural(links.length, 'link')}`, count('approved') && `${count('approved')} accepted`, count('rejected') && `${count('rejected')} rejected`,
      proposed.length && `${proposed.length} to review`, `of this syllabus ${share(pair.linked, pair.of)}`, `of the other ${share(pair.otherLinked, pair.otherOf)}`].filter(Boolean).join(' · '), 'muted'));
    if (writable && proposed.length > 1) page.append(button(`Accept all ${proposed.length.toLocaleString()} to review`, review(proposed.map(({ id }) => ({ id, state: 'approved' })))));
    page.append(status);
    const where = point => point.above.join(' › ');
    const list = element('div', '', 'link-list');
    let section;
    for (const item of links) {
      const top = item.here.above.slice(0, 2).join(' › ') || item.here.label;
      if (top !== section) { section = top; list.append(element('h3', top)); }
      const line = element('div', '', 'link-row');
      line.dataset.state = item.state;
      const here = element('span', item.here.label, 'link-point'), there = element('span', item.there.label, 'link-point');
      here.title = [where(item.here), item.here.label].filter(Boolean).join(' › ');
      there.title = [where(item.there), item.there.label].filter(Boolean).join(' › ');
      const relation = element('span', relationWords[item.relation], 'link-relation');
      relation.title = [item.rationale, item.limitations].filter(Boolean).join(' ');
      const place = element('span', where(item.there), 'muted link-where');
      const tools = element('span', '', 'tag-tools');
      if (item.state !== 'proposed') tools.append(element('span', item.state === 'approved' ? 'Accepted' : 'Rejected', 'tag-state'));
      if (writable) tools.append(...(item.state === 'proposed'
        ? [button('Accept', review([{ id: item.id, state: 'approved' }])), button('Reject', review([{ id: item.id, state: 'rejected' }]))]
        : [button('Undo', review([{ id: item.id, state: 'proposed' }]))]));
      line.append(here, relation, there, place, tools);
      list.append(line);
    }
    const linkedBox = element('details', '', 'link-section'), unlinkedBox = element('details', '', 'link-section');
    linkedBox.open = true;
    linkedBox.append(element('summary', `Linked points (${links.length.toLocaleString()})`), list);
    unlinkedBox.append(element('summary', `Points of this syllabus with no link to the other (${unlinked.length.toLocaleString()})`),
      ...unlinked.map(point => { const line = element('div', '', 'link-row'); line.append(element('span', point.label, 'link-point'), element('span', where(point), 'muted link-where')); return line; }));
    page.append(linkedBox, unlinkedBox);
  }

  // A later version of the syllabus is known from its update notice, while what
  // is saved still follows the version held.
  function outstanding(ctx, edition, open) {
    const changes = ctx.content.changes.filter(change => change.outstanding);
    if (!changes.length) return [];
    const newest = changes.reduce((one, other) => isLater(other.version, one.version) ? other : one);
    const box = element('section', '', 'notice syllabus-newer'), first = element('p'), details = element('details'), list = element('ul');
    first.append(element('strong', `A newer version of this syllabus exists: ${versionName(newest.version)}${newest.published ? `, published ${newest.published}` : ''}.`),
      ` What is saved here is ${versionName(edition.version)}. Fetch the newer PDF and have it read (Add a syllabus…) to bring it up to date.`);
    for (const change of changes) {
      const line = withMath(element('li', '', 'syllabus-text'), (change.version === newest.version ? '' : `In ${versionName(change.version)}: `) + (change.text ?? change.title));
      const places = [...[...new Set(change.points.map(ctx.placeOf))].filter(Boolean).map(place => placeLink(ctx, place)),
        ...ctx.components.filter(paper => change.papers.includes(paper.id)).map(paper => link(paperOf(ctx, paper.code), routeTo(ctx.syllabus, 'make-up')))];
      places.forEach((place, index) => line.append(index ? ', ' : ' → ', place));
      if (!places.length && change.names.length) line.append(` (${change.names.join(', ')})`);
      list.append(line);
    }
    details.open = open;
    details.append(element('summary', `What changed (${changes.length})`), list);
    box.append(first, details);
    return [box];
  }

  // What the pages of an edition need to show its points: the tree without the
  // points the syllabus no longer has, the chosen level, where each point is read.
  function context(syllabus, content) {
    const nodes = content.nodes.filter(node => !node.withdrawn), { sets = [], tracks = [], components = [] } = content.makeup ?? {};
    const byId = new Map(nodes.map(node => [node.id, node])), children = new Map(), pages = new Map();
    const track = tracks.find(item => item.key === levels[syllabus.key]);
    const up = node => byId.get(node.parent), below = node => children.get(node?.id) ?? [];
    for (const node of nodes) { const above = up(node)?.id; children.get(above)?.push(node) ?? children.set(above, [node]); }
    const isPage = node => {
      if (!pages.has(node.id)) pages.set(node.id, PAGES.includes(node.kind) && (!up(node) || isPage(up(node))));
      return pages.get(node.id);
    };
    // A heading without a printed label or headings of its own ("Focus points",
    // "Scope") is read on the page of what it belongs to.
    const isSection = node => isPage(node) && !node.label && Boolean(up(node)) && (Boolean(up(node).label) || node.facet !== 'content') && !below(node).some(isPage);
    const shown = node => !track || !node.sets.length || node.sets.some(set => track.sets.includes(set));
    const loose = below().filter(node => !isPage(node) && node.kind !== 'assessment_objective' && shown(node));
    const groups = GROUPS.map(group => ({ ...group, points: loose.filter(node => groupOf(node.kind) === group) })).filter(group => group.points.length);
    const placeOf = id => {
      let node = byId.get(id), top = node;
      while (node && !isPage(node)) { top = node; node = up(node); }
      return node ?? groups.find(group => group.points.includes(top)) ?? (top?.kind === 'assessment_objective' ? OBJECTIVES : undefined);
    };
    // Points and papers that a later version changed, by id: that version.
    const changed = Object.fromEntries(['points', 'papers'].map(what =>
      [what, new Map(content.changes.filter(change => change.outstanding).flatMap(change => change[what].map(id => [id, change.version])))]));
    return { syllabus, content, nodes, components, tracks, track, up, below, isPage, isSection, shown, groups, placeOf, changed,
      names: new Map([...sets, ...tracks].map(item => [item.key, item.label])) };
  }
  const name = node => [node.label, node.title].filter(Boolean).join(' ');
  // An address is Peep's own and never looks printed: it is said on pointing at a line.
  const addressed = (line, node) => { if (node.address) line.title = `Address in Peep: ${node.address}`; return line; };
  const placeLink = (ctx, place) => place.key ? link(place.label, routeTo(ctx.syllabus, place.key))
    : addressed(withMath(link('', routeTo(ctx.syllabus, 'topic', place.id)), name(place)), place);
  // "Paper 2", "Paper 1 Section A".
  const paperOf = (ctx, code) => {
    const paper = ctx.components.find(item => item.code === code), whole = ctx.components.find(item => paper && item.id === paper.parent);
    return paper ? [whole, paper].filter(Boolean).map(({ label, title }) => label ?? title).join(' ') : paperName(code);
  };
  // The level a point is for: only where not every level takes it, and neither
  // its own words nor what stands above it say so.
  function levelOf(ctx, node) {
    const above = ctx.up(node);
    if (above && above.tier === node.tier && above.sets.join() === node.sets.join()) return '';
    const every = !node.sets.length || ctx.tracks.every(track => node.sets.some(set => track.sets.includes(set)));
    const level = node.tier ? tierLabels[node.tier] ?? '' : every ? '' : node.sets.map(set => ctx.names.get(set) ?? set).join(' + ');
    return plain(`${node.title} ${node.text}`).includes(level) ? '' : level;
  }
  // Level, teaching hours and when it is examined.
  function notes(ctx, node, level = levelOf(ctx, node)) {
    const list = [level], dates = new Map();
    for (const entry of node.hours) if (!ctx.track || !entry.for || ctx.track.sets.includes(entry.for)) list.push(`${plural(entry.hours, 'hour')}${entry.for ? ` (${ctx.names.get(entry.for) ?? entry.for})` : ''}`);
    if (node.kind !== 'set_text') for (const { exam_years, series, components } of node.availability ?? []) {
      const papers = components ? joined(components.map(code => paperOf(ctx, code))) : '';
      dates.set(papers, [...(dates.get(papers) ?? []), [series && joined(series), exam_years && joined(exam_years)].filter(Boolean).join(' ')].filter(Boolean));
    }
    for (const [papers, when] of dates) list.push([papers, when.join(', ')].filter(Boolean).join(': '));
    return list.filter(Boolean).join(' · ');
  }
  // What is said beside a point, and a mark where a later version changed it.
  function marksOf(ctx, node, said = notes(ctx, node)) {
    return [...(said ? [' ', element('span', said, 'syllabus-tier muted')] : []),
      ...(ctx.changed.points.has(node.id) ? [' ', changedMark(ctx.changed.points.get(node.id))] : [])];
  }

  // What the syllabus attaches to a point, with links to the other topics each item concerns.
  function attached(ctx, items, node, open = false) {
    const groups = new Map(), here = ctx.placeOf(node.id);
    for (const item of items) groups.set(item.category, [...(groups.get(item.category) ?? []), item]);
    return [...groups].map(([category, members]) => {
      const details = element('details', '', 'syllabus-links');
      details.open = open;
      details.append(element('summary', `${words(category)} (${members.length})`));
      const list = element('ul');
      for (const item of members) {
        const line = withMath(element('li', '', 'syllabus-text'), item.text || item.title);
        const others = [...new Set(item.about.map(ctx.placeOf))].filter(other => other && other !== here);
        others.forEach((other, index) => line.append(index ? ', ' : ' → ', placeLink(ctx, other)));
        list.append(line);
      }
      details.append(list);
      return details;
    });
  }
  // Points as lines, their parts nested below them. What the syllabus attaches to
  // every one of them is said once, above.
  function entries(ctx, nodes, options) {
    const shared = nodes.length > 1 ? nodes[0].links.filter(item => nodes.every(node => node.links.some(({ id }) => id === item.id))) : [];
    const list = element('ul', '', 'syllabus-tree');
    list.append(...nodes.map(node => entry(ctx, node, node.links.filter(item => !shared.includes(item) && !shared.some(({ id }) => id === item.id)), options)));
    return [...attached(ctx, shared, nodes[0]), list];
  }
  // level: said above the list. folded: what is below the line opens on request.
  // note: said beside the line.
  function entry(ctx, node, links, { level, folded = false, note = () => '' } = {}) {
    const item = element('li'), above = ctx.up(node), title = ownTitle(node), below = ctx.below(node), parts = [];
    // Text that is printed after a list stays there.
    const pieces = [...(node.pieces ?? [{ text: node.text }])], text = pieces[0].items ? null : pieces.shift().text;
    let next = 0;
    const list = nodes => { const shown = nodes.filter(ctx.shown); if (shown.length) parts.push(...entries(ctx, shown)); };
    for (const piece of pieces) if (piece.items) list(below.slice(next, next += piece.items)); else parts.push(withMath(element('div', '', 'syllabus-text'), piece.text));
    list(below.slice(next));
    parts.push(...attached(ctx, links, node));
    const open = folded && parts.length > 0, line = addressed(element(open ? 'span' : 'div', '', 'syllabus-line'), node);
    if (node.label) line.append(element('strong', node.label), ' ');
    if (title) line.append(withMath(element('strong'), title), !text ? '' : open ? ' ' : '\n');
    if (text) line.append(withMath(element('span', '', 'syllabus-text'), text));
    // A part of another kind says which, unless it is printed ("Diagram: …").
    const kind = words(node.kind), foreign = above && !ctx.isPage(above) && ![above.kind, 'item', 'outcome'].includes(node.kind)
      && !plain(text).toLowerCase().startsWith(kind.split(' ').at(-1));
    line.append(...marksOf(ctx, node, [foreign && kind, notes(ctx, node, level == null ? undefined : ''), note(node)].filter(Boolean).join(' · ')));
    if (open) {
      const details = element('details'), summary = element('summary');
      summary.append(line); details.append(summary, ...parts); item.append(details);
    } else {
      if (!node.label && !title) item.className = 'syllabus-bullet';
      item.append(line, ...parts);
    }
    return item;
  }
  // Points under a heading. Content for one level stands together under its name,
  // as printed, unless the levels are mixed; then each line says its own.
  function listing(ctx, nodes) {
    const runs = [];
    for (const node of nodes) {
      const level = levelOf(ctx, node);
      if (runs.at(-1)?.level !== level) runs.push({ level, nodes: [] });
      runs.at(-1).nodes.push(node);
    }
    const apart = new Set(runs.map(run => run.level)).size === runs.length && !runs.slice(1).some(run => !run.level);
    return (apart ? runs : [{ nodes }]).flatMap(({ level, nodes: list }) => [...(level ? [element('h4', level)] : []), ...entries(ctx, list, { level })]);
  }
  function objectives(ctx) {
    const list = ctx.nodes.filter(node => node.kind === 'assessment_objective' && ctx.up(node)?.kind !== 'assessment_objective');
    return list.length ? [element('h2', OBJECTIVES.label), ...entries(ctx, list)] : [];
  }

  // ---- Topics ----
  function renderTopics(page, about, ctx, tab, point, scrolled) {
    if (ctx.tracks.length > 1) {
      const choice = element('select');
      choice.append(new Option('All content', ''), ...ctx.tracks.map(item => new Option(item.label, item.key, false, item === ctx.track)));
      choice.onchange = () => {
        levels[ctx.syllabus.key] = choice.value || undefined;
        try { localStorage.setItem(LEVELS_KEY, JSON.stringify(levels)); } catch {}
        render();
      };
      const label = element('label', 'Level '); label.append(choice);
      about.append(label);
    }
    const listed = nodes => nodes.filter(node => ctx.isPage(node) && !ctx.isSection(node) && ctx.shown(node)), topics = listed(ctx.below());
    // An address that names no topic opens the first one there is something to read about.
    const place = point != null ? ctx.placeOf(point) : tab != null ? ctx.groups.find(group => group.key === tab)
      : topics.find(node => node.text || node.links.length || ctx.below(node).some(ctx.shown)) ?? ctx.groups[0] ?? topics[0];
    let here = place;
    while (here && !here.key && ctx.isSection(here)) here = ctx.up(here);
    const contents = element('nav', '', 'syllabus-contents');
    contents.setAttribute('aria-label', 'Topics');
    const branch = places => {
      const list = element('ul');
      for (const item of places) {
        const line = element('li'), a = placeLink(ctx, item), below = item.key ? [] : listed(ctx.below(item));
        if (item === here) a.setAttribute('aria-current', 'page');
        line.append(a, ...(below.length ? [branch(below)] : []));
        list.append(line);
      }
      return list;
    };
    contents.append(...[topics, ctx.groups].filter(list => list.length).map(list => branch(list)));
    const body = element('article', '', 'syllabus-topic');
    if (place?.points) renderGroup(body, ctx, place);
    else if (place === OBJECTIVES) body.append(...objectives(ctx));
    else if (place) renderTopic(body, ctx, place);
    else {
      const gone = ctx.content.nodes.find(node => node.id === point);
      body.append(withMath(element('p', '', 'empty-state'), gone ? `“${name(gone)}” was in an earlier version of this syllabus. The one saved now no longer has it.`
        : point != null || tab != null ? 'This is not in the saved syllabus.' : 'The saved reading has no topics.'));
    }
    const columns = element('div', '', 'syllabus-columns');
    columns.append(contents, body);
    page.append(columns);
    // The list stays where it was, unless the topic being read is out of sight.
    contents.scrollTop = scrolled ?? 0;
    const current = contents.querySelector('[aria-current]')?.getBoundingClientRect(), box = contents.getBoundingClientRect();
    if (current && (current.top < box.top || current.bottom > box.bottom)) contents.scrollTop += current.top - box.top - box.height / 3;
  }
  // The printed rule for choosing among several, without the list of what there is to choose.
  const ruleOf = choice => (choice.text ?? choice.title).split('\n')[0];
  function renderTopic(body, ctx, node) {
    const above = ctx.up(node);
    if (above) { const line = element('p', '', 'muted'); line.append(placeLink(ctx, above)); body.append(line); }
    const heading = addressed(withMath(element('h2'), name(node)), node);
    heading.append(...marksOf(ctx, node, ''));
    body.append(heading);
    for (const said of [notes(ctx, node), ...ctx.content.choices.filter(choice => choice.options.includes(node.id)).map(ruleOf)]) if (said) body.append(element('p', said, 'muted'));
    if (!ctx.shown(node)) body.append(element('p', `This topic is not part of ${ctx.track.label}.`, 'notice'));
    if (node.text) body.append(withMath(element('p', '', 'syllabus-text'), node.text));
    // What stands below it in printed order: its sections, and the rest with each
    // kind under its own name.
    const parts = new Map();
    for (const child of ctx.below(node).filter(ctx.shown)) {
      const part = ctx.isSection(child) ? child : ctx.isPage(child) ? 'Topics' : headingOf(child.kind);
      parts.set(part, [...(parts.get(part) ?? []), ...(part === child ? ctx.below(child).filter(ctx.shown) : [child])]);
    }
    for (const [part, points] of parts) {
      const title = element('h3');
      title.append(...(part.id ? [placeLink(ctx, part), ...marksOf(ctx, part)] : [part]));
      body.append(title);
      if (part.text) body.append(withMath(element('p', '', 'syllabus-text'), part.text));
      if (part === 'Topics') {
        const list = element('ul', '', 'syllabus-tree');
        for (const point of points) { const item = element('li'); item.append(placeLink(ctx, point), ...marksOf(ctx, point)); list.append(item); }
        body.append(list);
      } else body.append(...listing(ctx, points));
      body.append(...attached(ctx, part.links ?? [], part));
    }
    const extra = attached(ctx, node.links, node, true);
    if (extra.length) body.append(element('h3', 'From the syllabus'), ...extra);
    body.append(element('h3', 'Questions'), element('p', 'No questions are matched to syllabus topics yet. Browse its questions shows all of this subject.', 'muted'));
  }
  function renderGroup(body, ctx, group) {
    body.append(element('h2', group.label));
    if (group.key === 'set-texts') { body.append(...setTexts(ctx, group.points)); return; }
    const titles = [...new Set(group.points.map(node => headingOf(node.kind)))];
    for (const title of titles) {
      if (titles.length > 1) body.append(element('h3', title));
      body.append(...listing(ctx, group.points.filter(node => headingOf(node.kind) === title)));
    }
  }
  // Set texts by examination year, then by paper and section, each list under the
  // printed rule for choosing from it. Years with the same lists stand together.
  function setTexts(ctx, nodes) {
    const years = [...new Set(nodes.flatMap(node => (node.availability ?? []).flatMap(entry => entry.exam_years ?? [])))].sort();
    const fits = (entry, year, code) => (year == null || !entry.exam_years || entry.exam_years.includes(year)) && (code == null || !entry.components || entry.components.includes(code));
    const order = code => ctx.components.findIndex(paper => paper.code === code);
    const same = new Map();
    for (const year of years.length ? years : [null]) {
      const papers = new Map();
      for (const node of nodes) for (const entry of node.availability ?? [{}]) if (fits(entry, year)) for (const code of entry.components ?? [null]) {
        if (!papers.has(code)) papers.set(code, new Map());
        papers.get(code).set(node, entry.series ? joined(entry.series) : '');
      }
      const lists = [...papers].sort(([a], [b]) => order(a) - order(b)).map(([code, texts]) => ({ code, texts, rules: ctx.content.choices
        .filter(choice => choice.options.some(id => [...texts.keys()].some(node => node.id === id)) && (choice.availability ?? [{}]).some(entry => fits(entry, year, code))).map(ruleOf) }));
      const key = JSON.stringify(lists.map(({ code, texts, rules }) => [code, [...texts].map(([node, series]) => [node.id, series]), rules]));
      same.get(key)?.years.push(year) ?? same.set(key, { years: [year], lists });
    }
    return [...same.values()].flatMap(({ years, lists }) => [...(years[0] == null ? [] : [element('h3', `Examinations in ${joined(years)}`)]), ...lists.flatMap(({ code, texts, rules }) => {
      const paper = ctx.components.find(item => item.code === code), whole = ctx.components.find(item => item.id === paper?.parent);
      return [...(code == null ? [] : [element('h4', [whole, paper ?? { code }].filter(Boolean).map(paperTitle).join(' · '))]),
        ...rules.map(rule => element('p', rule, 'muted')), ...entries(ctx, [...texts.keys()], { folded: true, note: node => texts.get(node) })];
    })]);
  }

  // ---- Papers ----
  function renderPapers(page, syllabus, edition) {
    if (syllabus.questions == null) {
      page.append(element('p', 'This syllabus is in the library but not open.', 'empty-state'), button('Open its papers', () => explorer.include(syllabus)));
      return;
    }
    const reading = explorer.openPapers(syllabus.code);
    if (reading) {
      const status = element('p', 'Reading the papers…', 'empty-state');
      page.append(status);
      reading.then(read => {
        if (!status.isConnected) return;
        if (read) render();
        else status.replaceChildren('The papers could not be read. ', button('Try again', render));
      });
      return;
    }
    const years = syllabus.path ? explorer.papersOf(syllabus.path) : [];
    if (!years.length) { page.append(element('p', 'No question papers of this syllabus are in the library yet.', 'empty-state')); return; }
    if (edition) {
      const covered = years.some(({ value }) => Number(value) >= edition.first && (edition.last == null || Number(value) <= edition.last));
      if (!covered) page.append(element('p', `These papers are from before or after the saved edition (examinations ${editionYears(edition)}), so its topics may not match them exactly.`, 'muted'));
    }
    const sessions = years.flatMap(year => year.below.map(session => ({ year, session })));
    const codes = [...new Map(sessions.flatMap(({ session }) => session.below).map(paper => [paper.value, paper.label])).entries()]
      .sort(([a], [b]) => String(a).localeCompare(String(b), undefined, { numeric: true }));
    const table = element('table', '', 'syllabus-papers'), head = element('tr');
    for (const label of ['Session', ...codes.map(([code, label]) => code == null ? label : /^\d/.test(code) ? `Paper ${code}` : code)]) {
      const th = element('th', label); th.scope = 'col'; head.append(th);
    }
    table.append(head);
    for (const { year, session } of sessions) {
      const row = element('tr'), th = element('th', `${session.label} ${year.label}`); th.scope = 'row';
      row.append(th);
      for (const [code] of codes) {
        const cell = element('td');
        for (const paper of session.below.find(item => item.value === code)?.below ?? []) {
          const open = button(paper.value === '' ? 'Open' : paper.label.replace(/^Variant /, ''), () => { explorer.openScope(paper.path); openQuestions(); });
          open.title = `${th.textContent}, ${code ?? 'unknown component'}, ${paper.label}: ${plural(paper.questions, 'question')}`;
          open.setAttribute('aria-label', open.title);
          cell.append(open);
        }
        row.append(cell);
      }
      table.append(row);
    }
    const scroll = element('div', '', 'table-scroll');
    scroll.append(table);
    page.append(element('p', 'Select a variant to open that paper’s questions.', 'muted'), scroll);
  }

  return {
    // route: the address without its #.
    open(next) {
      const moved = next !== route;
      route = next; failure = '';
      void load();
      render();
      if (moved) $('syllabus-view').scrollIntoView({ block: 'start' });
    },
    // A syllabus was saved: read the list again, and with it the content, now if it is on show.
    async reload() { listedFrom = loading = null; if (!$('syllabus-view').hidden) await load(); },
    // The library's questions changed: only lists of them can differ.
    questionsChanged() {
      if (bank !== getBank()) { void load(); render(); return; }
      if (/^syllabus(\/[^/]*\/[^/]*\/papers)?$/.test(route) && !view.contains(document.activeElement)) render();
    },
  };
}
