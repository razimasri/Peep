// The Syllabuses page: the library's syllabuses, one syllabus (topics, papers,
// exam make-up) and one topic. Content comes from saved syllabus readings
// (schema/ai-document/README.md); papers and question counts come from the
// explorer's index. Every level has an address, so Back works:
//   #syllabus, #syllabus/<board>/<code>, …/papers, …/make-up, …/topic/<node id>
import { HEADINGS } from './syllabus-points.js';
import { objectiveGroups, paperName, paperTitle, shareText } from './syllabus-projection.js';
import { boardLabel, boardValue } from './question-hierarchy.js';
import { boardMark, hidden, pins, syllabusMark, toggleHidden, togglePin } from './syllabus-marks.js';
import { subjectGroups } from './subject-groups.js';
import { busy } from './busy.js';
import { button, element, syllabusLabel } from './ui.js';
import { mathElement } from './math.js';

const $ = id => document.getElementById(id);
const tierLabels = { core: 'Core', supplement: 'Supplement', shared: 'Core and Supplement' };
const editionYears = e => e.last == null ? `from ${e.first}` : e.first === e.last ? String(e.first) : `${e.first}–${e.last}`;
const plural = (count, one, many = one + 's') => `${count.toLocaleString()} ${count === 1 ? one : many}`;
const words = category => category.replaceAll('_', ' ');
// Entries with a page of their own; the rest is read on the page above them.
const hasPage = node => HEADINGS.includes(node.kind);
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

// Papers, routes, weightings and other saved content of an edition.
function syllabusMakeup(edition) {
  const makeup = edition.makeup;
  if (!makeup || !(makeup.components.length || makeup.routes.length || makeup.other.length)) return [];
  const block = element('section', '', 'syllabus-makeup');
  const byId = new Map(edition.nodes.map(node => [node.id, node]));
  const groups = objectiveGroups(makeup.weightings, id => byId.get(id)?.label ?? byId.get(id)?.title ?? '?');
  const percent = (component, key) => shareText(makeup.weightings.filter(w => w.component === component), key, id => makeup.routes.find(route => route.id === id)?.title);
  const show = (value, unit = '') => value == null || value === '' ? '—' : value + unit;
  if (makeup.components.length) {
    const table = element('table'), head = element('tr');
    for (const name of ['Paper', 'Time', 'Marks', 'Questions', 'Content', 'Grades', 'Share', ...groups.map(group => group.label), 'In the library']) {
      const th = element('th', name); th.scope = 'col'; head.append(th);
    }
    table.append(head);
    for (const paper of makeup.components) {
      const row = element('tr'), name = element('th', (paper.parent ? '– ' : '') + paperTitle(paper)); name.scope = 'row';
      row.append(name, ...[show(paper.duration, ' min'), show(paper.marks), show([paper.questionCount, paper.questionFormat].filter(v => v != null).join(' ')),
        show(paper.sets.join(' + ')), show(paper.gradeRange), show(percent(paper.id, '')),
        ...groups.map(group => show(percent(paper.id, group.key))), paper.papers ? `${paper.papers} paper(s)` : '—'].map(text => element('td', text)));
      table.append(row);
    }
    const scroll = element('div', '', 'table-scroll'); scroll.append(table);
    block.append(element('h2', 'Papers'), scroll);
  }
  const overall = groups.filter(group => percent(null, group.key) != null).map(group => `${group.label} ${percent(null, group.key)}`);
  if (overall.length) block.append(element('p', `Assessment objectives in the whole qualification: ${overall.join(', ')}.`));
  for (const route of makeup.routes) {
    const choices = new Map();
    for (const member of route.members) choices.set(member.group, [...(choices.get(member.group) ?? []), paperName(member.code)]);
    const papers = [...choices].map(([group, list]) => group ? `one of ${list.join(' or ')}` : list.join(', ')).join(', ');
    block.append(element('p', `Route: ${route.title}${route.gradeRange ? ` (grades ${route.gradeRange})` : ''}. Papers: ${papers || 'none named'}.`));
  }
  if (makeup.other.length) block.append(element('p', 'Also saved from the guide: ' +
    makeup.other.map(o => `${o.category.replaceAll('_', ' ')} (${o.count})`).join(', ') + '.', 'muted'));
  if (makeup.links.length) block.append(element('p', 'Links saved: ' +
    makeup.links.map(link => `${link.predicate.replaceAll('_', ' ')} (${link.count})`).join(', ') + '.', 'muted'));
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
  let bank, editions = [], error = '', loading = null, stale = true, route = 'syllabus', term = '';
  const chosen = new Map();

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

  // The saved content is read once per library and again after a syllabus is saved.
  async function load() {
    const current = getBank();
    if (bank !== current) { bank = current; editions = []; error = ''; stale = true; loading = null; chosen.clear(); term = ''; }
    if (!stale || loading) return loading;
    const work = busy(view, { label: 'Reading saved syllabuses…' });
    const mine = loading = (async () => {
      let read = [], problem = '';
      try { read = await current?.syllabusTrees?.() ?? []; }
      catch (cause) { problem = `The saved syllabus content could not be read: ${cause.message}`; }
      work.done();
      if (loading !== mine) return;
      loading = null; stale = false; editions = read; error = problem;
      const typing = document.activeElement?.id === 'syllabus-search';
      render();
      if (typing) $('syllabus-search')?.focus();
    })();
    return mine;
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
    if (error) view.prepend(element('p', error, 'notice'));
  }

  // ---- The library's syllabuses ----
  const content = syllabus => {
    const topics = newest(syllabus)?.nodes.filter(node => node.kind === 'topic' && !node.withdrawn).length;
    return topics ? plural(topics, 'topic') : syllabus.editions.length ? 'content saved' : 'no topics yet';
  };
  const facts = syllabus => `${syllabus.questions ? plural(syllabus.questions, 'question') : 'No questions'} · ${content(syllabus)}`;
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
  function row(syllabus) {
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
    rows.append(...members.map(row));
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
  const newest = syllabus => syllabus.editions[0];
  function renderSyllabus(syllabus, tab, id) {
    if (syllabus.path) $('syllabus-actions').append(button('Browse its questions', () => { explorer.openScope(syllabus.path); openQuestions(); }));
    const topic = tab === 'topic' ? Number(id) : null;
    const edition = syllabus.editions.find(e => topic != null && e.nodes.some(node => node.id === topic))
      ?? syllabus.editions.find(e => e.id === chosen.get(syllabus.key)) ?? newest(syllabus);
    if (edition) chosen.set(syllabus.key, edition.id);
    const tabs = element('nav', '', 'syllabus-tabs');
    tabs.setAttribute('aria-label', 'Syllabus sections');
    const here = tab === 'papers' || tab === 'make-up' ? tab : 'topics';
    for (const [name, label, target] of [['topics', 'Topics', []], ['papers', 'Papers', ['papers']], ['make-up', 'Exam make-up', ['make-up']]]) {
      const a = link(label, routeTo(syllabus, ...target));
      if (name === here) a.setAttribute('aria-current', 'page');
      tabs.append(a);
    }
    const about = element('div', '', 'syllabus-about');
    about.append(element('span', syllabus.boardLabel));
    if (syllabus.editions.length > 1) {
      const choice = element('select');
      choice.append(...syllabus.editions.map(e => new Option(`${editionYears(e)} · version ${e.version}`, e.id, false, e === edition)));
      choice.onchange = () => { chosen.set(syllabus.key, Number(choice.value)); location.hash = routeTo(syllabus, ...(here === 'topics' ? [] : [here])); render(); };
      const label = element('label', 'Edition '); label.append(choice);
      about.append(label);
    } else if (edition) about.append(element('span', `Examinations ${editionYears(edition)} · version ${edition.version}`));
    const page = element('div');
    view.replaceChildren(about, tabs, page);
    if (here === 'papers') renderPapers(page, syllabus, edition);
    else if (!edition) page.append(element('p', loading ? 'Reading saved syllabuses…'
      : 'No syllabus content is saved for this subject yet. Use Add a syllabus to save its topics and exam make-up.', 'empty-state'));
    else if (here === 'make-up') {
      const parts = [...syllabusMakeup(edition), ...objectives(edition)];
      page.append(...(parts.length ? parts : [element('p', 'The saved reading does not describe the exam.', 'empty-state')]));
    } else renderTopics(page, about, syllabus, edition, topic);
  }

  function objectives(edition) {
    const list = edition.nodes.filter(node => node.kind === 'assessment_objective' && !node.withdrawn && !edition.nodes.some(other => other.id === node.parent && other.kind === 'assessment_objective'));
    return list.length ? [element('h2', 'Assessment objectives'), entries(context(edition), list)] : [];
  }

  // What the entries of an edition need to be shown: its tree, the chosen level
  // and the names of its content sets. Withdrawn points are left out.
  function context(edition, track, syllabus) {
    const nodes = edition.nodes.filter(node => !node.withdrawn);
    const byId = new Map(nodes.map(node => [node.id, node])), children = new Map();
    for (const node of nodes) children.set(node.parent, [...(children.get(node.parent) ?? []), node]);
    const names = new Map([...(edition.makeup?.sets ?? []), ...(edition.makeup?.tracks ?? [])].map(item => [item.key, item.label]));
    return { edition, byId, names, syllabus, track, children: id => children.get(id) ?? [],
      shown: node => !track || !node.sets.length || node.sets.some(set => track.sets.includes(set)) };
  }
  const pageOf = (ctx, id) => { let node = ctx.byId.get(id); while (node && !hasPage(node)) node = ctx.byId.get(node.parent); return node; };
  const name = node => [node.label, node.title].filter(Boolean).join(' ');
  // Level, tier and hours. A level is said only for content that not every level takes.
  function notes(ctx, node) {
    const list = [];
    if (node.tier) list.push(tierLabels[node.tier]);
    else if (node.sets.length && !(ctx.edition.makeup?.tracks ?? []).every(track => node.sets.some(set => track.sets.includes(set)))) list.push(node.sets.map(set => ctx.names.get(set) ?? set).join(' + '));
    for (const entry of node.hours) if (!ctx.track || !entry.for || ctx.track.sets.includes(entry.for)) list.push(`${entry.hours} hours${entry.for ? ` (${ctx.names.get(entry.for) ?? entry.for})` : ''}`);
    return list.join(' · ');
  }
  const pageLink = (ctx, node) => withMath(link('', routeTo(ctx.syllabus, 'topic', node.id)), name(node));

  // What the syllabus attaches to an entry, with links to the other topics each item concerns.
  function attached(ctx, node, open) {
    const groups = new Map(), here = pageOf(ctx, node.id);
    for (const item of node.links) groups.set(item.category, [...(groups.get(item.category) ?? []), item]);
    return [...groups].map(([category, items]) => {
      const details = element('details', '', 'syllabus-links');
      details.open = open;
      details.append(element('summary', `${words(category)} (${items.length})`));
      const list = element('ul');
      for (const item of items) {
        const line = withMath(element('li', '', 'syllabus-text'), item.text || item.title);
        const others = ctx.syllabus ? [...new Set(item.about.map(id => pageOf(ctx, id)))].filter(other => other && other !== here) : [];
        others.forEach((other, index) => line.append(index ? ', ' : ' → ', pageLink(ctx, other)));
        list.append(line);
      }
      details.append(list);
      return details;
    });
  }
  function entries(ctx, nodes) {
    const list = element('ul', '', 'syllabus-tree');
    for (const node of nodes) {
      const item = element('li');
      if (hasPage(node) && ctx.syllabus) { item.append(pageLink(ctx, node)); list.append(item); continue; }
      const line = element('div', '', 'syllabus-line');
      if (node.label) line.append(element('strong', node.label), ' ');
      // An outcome without its own title is titled by its text's start, cut with "…".
      const plain = text => (text ?? '').replace(/\s+/g, ' ').trim();
      const ownTitle = node.title && !plain(node.text).startsWith(plain(node.title).replace(/\s*…$/, ''));
      if (ownTitle || !node.text) withMath(line, node.title || '');
      if (node.text) line.append(ownTitle ? '\n' : '', withMath(element('span', '', 'syllabus-text'), node.text));
      const said = notes(ctx, node);
      if (said) line.append(' ', element('span', said, 'syllabus-tier muted'));
      const below = ctx.children(node.id).filter(ctx.shown);
      item.append(line, ...attached(ctx, node, false), ...(below.length ? [entries(ctx, below)] : []));
      list.append(item);
    }
    return list;
  }

  // ---- Topics ----
  function renderTopics(page, about, syllabus, edition, topic) {
    const tracks = edition.makeup?.tracks ?? [];
    const track = tracks.find(item => item.key === levels[syllabus.key]);
    if (tracks.length > 1) {
      const choice = element('select');
      choice.append(new Option('All content', ''), ...tracks.map(item => new Option(item.label, item.key, false, item === track)));
      choice.onchange = () => {
        levels[syllabus.key] = choice.value || undefined;
        try { localStorage.setItem(LEVELS_KEY, JSON.stringify(levels)); } catch {}
        render();
      };
      const label = element('label', 'Level '); label.append(choice);
      about.append(label);
    }
    const ctx = context(edition, track, syllabus);
    const selected = ctx.byId.get(topic);
    const contents = element('nav', '', 'syllabus-contents');
    contents.setAttribute('aria-label', 'Topics');
    const branch = nodes => {
      const list = element('ul');
      for (const node of nodes) {
        const item = element('li'), a = pageLink(ctx, node), below = ctx.children(node.id).filter(child => hasPage(child) && ctx.shown(child));
        if (node === selected) a.setAttribute('aria-current', 'page');
        item.append(a);
        if (below.length) item.append(branch(below));
        list.append(item);
      }
      return list;
    };
    contents.append(branch(ctx.children(null).filter(node => hasPage(node) && ctx.shown(node))));
    const body = element('article', '', 'syllabus-topic');
    if (selected) renderTopic(body, ctx, selected, track);
    else {
      const loose = ctx.children(null).filter(node => node.kind === 'outcome' && ctx.shown(node));
      body.append(element('p', topic == null ? 'Choose a topic to see what students must know and what it links to.' : 'This topic is not in the saved syllabus.', 'empty-state'));
      if (loose.length) body.append(entries(ctx, loose));
    }
    const columns = element('div', '', 'syllabus-columns');
    columns.append(contents, body);
    page.append(columns);
    contents.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  }
  function renderTopic(body, ctx, node, track) {
    const above = ctx.byId.get(node.parent);
    if (above && hasPage(above)) { const up = element('p', '', 'muted'); up.append(pageLink(ctx, above)); body.append(up); }
    body.append(withMath(element('h2'), name(node)));
    const said = notes(ctx, node);
    if (said) body.append(element('p', said, 'muted'));
    if (!ctx.shown(node)) body.append(element('p', `This topic is not part of ${track.label}.`, 'notice'));
    if (node.text) body.append(withMath(element('p', '', 'syllabus-text'), node.text));
    const below = ctx.children(node.id).filter(ctx.shown), topics = below.filter(hasPage), rest = below.filter(child => !hasPage(child));
    if (topics.length) body.append(element('h3', 'Topics'), entries(ctx, topics));
    if (rest.length) body.append(element('h3', 'What students must know'), entries(ctx, rest));
    const extra = attached(ctx, node, true);
    if (extra.length) body.append(element('h3', 'From the syllabus'), ...extra);
    body.append(element('h3', 'Questions'), element('p', 'No questions are matched to syllabus topics yet. Browse its questions shows all of this subject.', 'muted'));
  }

  // ---- Papers ----
  function renderPapers(page, syllabus, edition) {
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
      route = next;
      void load();
      render();
      if (moved) $('syllabus-view').scrollIntoView({ block: 'start' });
    },
    // A syllabus was saved: read the content again, now if it is on show.
    async reload() { stale = true; loading = null; if (!$('syllabus-view').hidden) await load(); },
    // The library's questions changed: only lists of them can differ.
    questionsChanged() {
      if (bank !== getBank()) { void load(); render(); return; }
      if (!route.includes('/topic/') && !view.contains(document.activeElement)) render();
    },
  };
}
