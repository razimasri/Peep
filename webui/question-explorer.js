import { hostedViewTiming } from "./hosted-view-timing.js";
import { createQuestionIndex, hasChildren, hierarchies, openSyllabuses, paperScope, scopeKey } from "./question-hierarchy.js";
import { POINTS, createPointIndex, isPointScope, openPoints, ticksOf } from "./question-points.js";
import { showStatistics } from "./question-statistics-view.js";
import { createFilterBar } from "./question-filter-bar.js";
import { FILTERS, PLAN_FILTERS, canPageFilters, countOptions, filterById, filterDomains, isActive, matcher, validFilters } from "./question-filters.js";
import { FLAGS } from "./browse-questions.js";
import { placementsOf, translationsOf } from "./paper-versions.js";
import { busy } from "./busy.js";
import { boardBadge, button, element, paperLabel, searchDelay, typeSlot } from "./ui.js";
import { virtualList } from "./virtual-list.js";
import { boardMark, hidden, pins, syllabusMark, toggleHidden, togglePin } from "./syllabus-marks.js";

const $ = (id) => document.getElementById(id);
const rootKey = scopeKey([]);
// The listed question itself, or its translation, with this key.
const withKey = (question, key) => question.key === key ? question : translationsOf(question).find((other) => other.key === key);
const countLabel = (count) => count.toLocaleString() + (count === 1 ? " question" : " questions");
const marksLabel = (marks) => marks === 1 ? " mark" : " marks";
const rowHeights = { comfortable: 78, compact: 30 };
// The Questions box line while a deferred fact is read (question-filters.js fact).
const factLabels = { content: "Counting tables and answer spaces…", human: "Finding Human readings…",
  task: "Reading task instructions…", difficulty: "Reading question difficulty…", version: "Checking extraction versions…" };

// List orders. key gives a number per question, smaller first, or null for
// unknown (always last). Equal keys keep paper order: the sort is stable.
const years = (question) => question.entries.map(({ paper }) => paper[2] == null ? NaN : Number(paper[2])).filter(Number.isFinite);
const needsReview = (question) => filterById.get("status").keys(question).includes("needs_review");
const SORTS = {
  paper: { name: "Paper order" },
  newest: { name: "Year, newest first", key: (question) => years(question).length ? -Math.max(...years(question)) : null },
  oldest: { name: "Year, oldest first", key: (question) => years(question).length ? Math.min(...years(question)) : null },
  marksHigh: { name: "Marks, highest first", key: (question) => question.marks == null ? null : -question.marks },
  marksLow: { name: "Marks, lowest first", key: (question) => question.marks ?? null },
  review: { name: "Needs review first", key: (question) => needsReview(question) ? 0 : 1 },
};

function syllabusPin(node) {
  const field = node.path.at(-1);
  if (node.more || field?.dimension !== "syllabus" || field.value == null) return null;
  return syllabusMark(node.path.find(({ dimension }) => dimension === "board")?.value, field.value);
}
function hideKey(node) {
  const field = node.path.at(-1);
  return !node.more && field?.dimension === "board" && field.value != null ? boardMark(field.value) : syllabusPin(node);
}
const moreKey = (parentKey) => "more:" + parentKey;

// The paper groupings of question-hierarchy.js, and the syllabus's own points.
const groupings = { ...Object.fromEntries(Object.entries(hierarchies).map(([key, { name }]) => [key, name])), [POINTS]: "By syllabus" };

function preferences(key) {
  let saved;
  try { if (key) saved = JSON.parse(localStorage.getItem(key)); } catch {}
  return {
    grouping: Object.hasOwn(groupings, saved?.grouping) ? saved.grouping : "syllabus",
    expanded: Object.fromEntries(Object.keys(groupings).map((group) => [
      group, new Set(Array.isArray(saved?.expanded?.[group]) ? saved.expanded[group] : [rootKey]),
    ])),
    scope: Array.isArray(saved?.scope) ? saved.scope.filter((field) => field?.dimension && typeof field.label === "string") : [],
    question: typeof saved?.question === "string" ? saved.question : null,
    search: typeof saved?.search === "string" ? saved.search : "",
    entireBank: Boolean(saved?.entireBank),
    filters: validFilters(saved?.filters),
    collapsedSections: new Set(Array.isArray(saved?.collapsedSections) ? saved.collapsedSections : []),
    density: saved?.density === "compact" ? "compact" : "comfortable",
    sort: Object.hasOwn(SORTS, saved?.sort) ? saved.sort : "paper",
    confident: Boolean(saved?.confident),
  };
}

// facts: name → async (questions) → one value per question, for filters over
// facts read on first use (question-filters.js fact); see need().
function questionId(key) {
  const id = key?.startsWith("saved:") ? Number(key.slice(6)) : undefined;
  return Number.isSafeInteger(id) ? id : undefined;
}

function pageQuery(state, facets = false) {
  const { search, filters } = state;
  return search.trim() || Object.keys(filters).length || facets ? { search, filters, facets } : null;
}

// The branch a scope names, as a page query asks for it (browse-questions.js
// placeWhere), or undefined for all questions and for syllabus points.
function placeOf(scope) {
  const fields = hierarchies.syllabus.order.map((name) => scope.find(({ dimension }) => dimension === name)).filter(Boolean);
  return fields.length && fields.length === scope.length
    ? Object.fromEntries(fields.map(({ dimension, value }) => [dimension, value ?? null])) : undefined;
}
// The page a library with a paged tree opens at: the branch and question kept
// from the last visit. The explorer applies a kept search once it is open.
export function initialBranch(id) {
  const state = preferences(id && "peep:explorer:" + id);
  const place = state.entireBank ? undefined : placeOf(state.scope);
  return { aroundId: questionId(state.question), ...(place ? { query: { search: "", filters: {}, place } } : {}) };
}

// Never interpret a saved scope, unsupported filter or sort over one window.
// queries: whether a saved search or filter may be read page by page.
export function initialPage(id, queries) {
  const state = preferences(id && "peep:explorer:" + id);
  if (state.scope.length || state.sort !== "paper" ||
      !canPageFilters(state.filters) || state.collapsedSections.size || (!queries && pageQuery(state))) return null;
  return { aroundId: questionId(state.question), query: pageQuery(state) };
}

export function createQuestionExplorer({ pagedQueries, statistics, preview, previewScope, clearPreview, showResults, fullIndex, fetchPage, pagedTree, pagedPoints, readOnly, treeChanged, strange, facts: loaders = {} }) {
  const grouping = $("question-grouping");
  const tree = $("question-tree");
  const results = $("question-list");
  const search = $("question-search");
  const entireBank = $("entire-bank-search");
  const sort = $("question-sort");
  const density = $("question-density");
  const scopeNav = $("question-navigation");
  for (const [key, name] of Object.entries(groupings)) grouping.add(new Option(name, key));
  const confident = $("confident-tags"), weak = $("weak-tags");
  for (const [key, { name }] of Object.entries(SORTS)) sort.add(new Option(name, key));

  let storageKey;
  let state = preferences();
  // Over one page of a large library the tree is drawn from a list of its
  // papers (pagedTree), each standing for its questions; the server or worker
  // finds the questions of the branch selected, a page at a time.
  // It opens with totals; the papers of a syllabus, and the points of an edition,
  // are read when a branch or the scope needs them (wantedCodes, wantedPoints).
  let treeReading, treeReady = false, treePapers, treeOpened, revealTree = false;
  const wantedCodes = () => byPoints() ? [] : openSyllabuses(state.expanded[state.grouping], state.scope);
  const codesRead = (codes) => treeReady && (!treeOpened || codes.every((code) => treeOpened.has(code)));
  const samePlace = (left, right) => JSON.stringify(left ?? null) === JSON.stringify(right ?? null);
  // A page of syllabus points is asked for by its questions, once their tags are read.
  const branch = () => state.entireBank ? undefined : placeOf(state.scope) ??
    (isPointScope(state.scope) && pointsRead([], state.scope) ? { questions: points.members(state.scope).map((ordinal) => tagged[ordinal].id) } : undefined);
  // With a paper of a scheme open, over one page of the library: the questions a
  // scheme can say anything of (setOwn), each with its plan. To every other question
  // the scheme filters apply alike. Where they rule those out, the list is drawn
  // from the scheme's own as from a full library (local). Otherwise it stays a
  // page of the library, without the scheme's own that the filters rule out.
  let own = null;
  const planned = () => Boolean(windowPage && planning && own?.questions[0]?.plan);
  const planOnly = (filters) => Object.fromEntries(PLAN_FILTERS.filter((id) => filters[id]).map((id) => [id, filters[id]]));
  // What the scheme filters leave of the other questions: null for none, [] for
  // all, or the one type of question.
  function others() {
    const { fits, ...rest } = planOnly(state.filters);
    if (!matcher(rest)({ entries: [], plan: { taught: "unknown", used: [], outside: [] } })) return null;
    if (!fits) return [];
    const taken = strange.types();
    const types = ["choice", "written"].filter((type) => taken && fits.includes(taken.includes(type) ? "yes" : "no"));
    return types.length === 1 ? types : types.length ? [] : null;
  }
  const local = () => planned() && others() === null;
  const typeOf = (question) => filterById.get("type").keys(question)[0];
  // The filters asked of the library's pages: the scheme's are told by IDs and type.
  function pageState() {
    const filters = { ...state.filters };
    for (const id of PLAN_FILTERS) delete filters[id];
    const [type] = planned() ? others() ?? [] : [];
    // The scheme's own of another type can fit too, by their paper: then the type cannot narrow.
    if (type && !own.questions.some((question) => typeOf(question) !== type && matcher(planOnly(state.filters))(question)))
      filters.type = !filters.type || filters.type.includes(type) ? [type] : ["none"];
    return { search: state.search, filters };
  }
  const place = () => {
    const at = branch();
    if (!planned() || !Object.keys(planOnly(state.filters)).length) return at;
    const fits = matcher(planOnly(state.filters)), except = own.questions.filter((question) => !fits(question)).map(({ key }) => questionId(key));
    if (!except.length) return at;
    const out = new Set(except);
    return at?.questions ? { questions: at.questions.filter((id) => !out.has(id)) } : { ...at, except };
  };
  // Those of the scheme's own in the scope shown. list: "list" (translations joined) or "questions".
  function ownScope(list) {
    const index = own.indexes[list] ??= createQuestionIndex(own[list]);
    if (state.entireBank || !state.scope.length) return index.questions;
    if (isPointScope(state.scope)) {
      const ids = new Set(branch()?.questions);
      return index.questions.filter(({ key }) => ids.has(questionId(key)));
    }
    return index.members(state.scope, byPoints() ? "syllabus" : state.grouping).map((ordinal) => index.questions[ordinal]);
  }
  function ownSearched(list) {
    const term = state.search.trim().toLocaleLowerCase();
    return ownScope(list).filter((question) => !term || question.search.includes(term));
  }
  // The options and counts of the scheme's filters. Of the other questions only
  // the page's total tells how many match.
  function planCounts(id) {
    const counts = countOptions(local() ? searched : ownSearched("questions"), state.filters, id), rest = others();
    const left = planOnly(state.filters);
    delete left[id];
    // The others are written or multiple choice: which of them the rest of the
    // scheme's filters leave, and the option they come under.
    const kinds = [0, FLAGS.choices].map((flags) => ({ entries: [], flags })).map((row) => ({ ...row, plan: strange.plan(row) })).filter(matcher(left));
    const keys = new Set(kinds.flatMap((row) => filterById.get(id).keys(row)));
    if (!keys.size) return counts;
    const plain = kinds.length === 2 && !state.search.trim() && !branch() && Object.keys(state.filters).every((name) => PLAN_FILTERS.includes(name));
    const count = keys.size > 1 ? null
      : rest && !querying && samePlace(place(), windowPage.query?.place) ? windowPage.total - ownSearched("questions").filter(matcher(state.filters)).length
      : plain ? (windowPage.bankTotal ?? windowPage.total) - own.questions.length : null;
    const found = new Map(counts);
    // "12+" where the library was not asked how many of them match.
    for (const key of keys) { const held = counts.get(key) ?? 0; found.set(key, count == null ? `${held.toLocaleString()}+` : held + count); }
    return found;
  }
  // Over one page of the library: the tagged questions, by ID, which the points are drawn from.
  let tagged = null, pointsReading, revealPoints = false, listWaits = false;
  const wantedPoints = () => openPoints(byPoints() ? state.expanded[POINTS] : [], state.scope);
  // Whether the points these branches and this scope need are held.
  function pointsRead(expanded, scope) {
    if (!tagged || !tagData?.counts) return Boolean(tagged);
    const { editions, stretch, points: ids } = openPoints(expanded, scope), known = new Set(tagData.counts.map(([id]) => id));
    const held = new Set(tagData.points.map(([id]) => id)), asked = new Set(pointsAsked);
    return editions.every((id) => !known.has(id) || tagData.opened.includes(id)) && stretch.every((id) => !known.has(id) || tagData.stretched.includes(id)) &&
      ids.every((id) => held.has(id) || asked.has(id));
  }
  // A list of syllabus points waits until they are read.
  const pointsWait = () => Boolean(windowPage && pagedPoints) && !state.entireBank && isPointScope(state.scope) && !pointsRead([], state.scope);
  // Ticked points asked for: one no longer in the library is not asked for again.
  let pointsAsked = [];
  function readPagedPoints() {
    const wanted = wantedPoints(), reading = pagedPoints(wanted);
    if (reading === pointsReading) return;
    pointsReading = reading;
    const status = $("paged-tree-status"), opening = !tagged || !pointsRead(byPoints() ? state.expanded[POINTS] : [], state.scope);
    if (opening) status.textContent = "Reading the syllabus points…";
    reading.then((data) => {
      if (pointsReading !== reading || !windowPage) return;
      const first = !tagged;
      status.textContent = "";
      // The same object: the saves since changed none of it, and it is drawn.
      pointsAsked = wanted.points;
      if (!first && data === tagData) return;
      [tagData, tagKey] = [data, ""];
      tagged = [...new Set((data?.tags ?? []).map(([id]) => id))].sort((a, b) => a - b).map((id) => ({ id, key: `saved:${id}` }));
      indexPoints();
      if (!byPoints() && !isPointScope(state.scope)) return;
      renderBreadcrumbs();
      const reveal = first || revealPoints;
      revealPoints = false;
      renderTree(selectedPath(reveal), { reveal });
      if (local() || listWaits || !pageAsked()) relist();
    }, (error) => {
      if (pointsReading !== reading) return;
      pointsReading = undefined;
      status.textContent = `Could not read the syllabus points. ${error.message} `;
      status.append(button("Try again", readPagedPoints));
      if (pointsWait()) $("question-count").textContent = "These questions could not be read.";
    });
  }
  // codes: syllabuses whose papers are wanted besides those the tree shows.
  function readPagedTree(codes = []) {
    const wanted = [...wantedCodes(), ...codes], reading = pagedTree(wanted);
    if (reading === treeReading) return;
    treeReading = reading;
    const status = $("paged-tree-status");
    status.textContent = codesRead(wanted) ? "" : "Reading the papers…";
    reading.then((read) => {
      if (treeReading !== reading || !windowPage) return;
      const first = !treeReady;
      status.textContent = "";
      if (!first && read === treePapers) return;
      [treeReady, treePapers, treeOpened] = [true, read, read.opened];
      model = createQuestionIndex(read.papers);
      renderBreadcrumbs();
      const reveal = first || revealTree;
      revealTree = false;
      renderTree(selectedPath(reveal), { reveal });
      treeChanged?.();
    }, (error) => {
      if (treeReading !== reading) return;
      treeReading = undefined;
      status.textContent = `Could not read the papers. ${error.message} `;
      status.append(button("Try again", () => readPagedTree(codes)));
    });
  }
  // After drawing the tree: what it shows opened but has not been read.
  function readUnread(reveal) {
    if (!windowPage) return;
    if (pagedPoints && tagged && !pointsRead(byPoints() ? state.expanded[POINTS] : [], state.scope)) { revealPoints ||= reveal; readPagedPoints(); }
    if (pagedTree && treeReady && !codesRead(wantedCodes())) { revealTree ||= reveal; readPagedTree(); }
  }
  // A paper of the paged tree counts for its questions.
  function countOf(node) {
    if (!windowPage) return node.members.length;
    if (byPoints()) return node.path.length ? node.unread ? node.count : node.members.length : windowPage.bankTotal ?? windowPage.total;
    return node.questionCount ??= node.members.reduce((sum, ordinal) => sum + model.questions[ordinal].count, 0);
  }
  let model = createQuestionIndex([]);
  // The By syllabus tree, from the tags the library holds (setTags).
  let tagData = null, tagKey = "";
  // By syllabus shows only weak proposals still to review; not kept between visits.
  let reviewing = false;
  let points = createPointIndex([], null);
  const byPoints = () => state.grouping === POINTS;
  // The index the tree is drawn from, and the questions of a scope in any grouping.
  const shown = () => byPoints() ? points : model;
  const membersAt = (path) => isPointScope(path) ? points.members(path) : model.members(path, byPoints() ? "syllabus" : state.grouping);
  function indexPoints() {
    points = createPointIndex(windowPage ? tagged ?? [] : model.questions, tagData, state.confident, reviewing);
    const unread = Boolean(windowPage) && !tagged;
    $("no-tagged").hidden = !byPoints() || unread || !points.empty;
    $("no-tagged").textContent = reviewing ? "No weak tags are waiting for review." : "No questions are tagged with syllabus points yet.";
    confident.closest("label").hidden = !byPoints() || unread || (points.empty && !state.confident && !reviewing);
    weak.closest("label").hidden = confident.closest("label").hidden;
  }
  let windowPage;
  // The scope the page on view was read for, to return to when a read fails.
  let shownScope = [], shownEntire = false, shownFilters = {};
  // Until the first list of a library just opened is shown.
  let fresh = false;
  let queryTimer, querySequence = 0, querying = false;
  let moving = false;
  let selectedNode;
  let treeItems = [];
  // Rows in the results list: questions, and a breaker before each printed section.
  let resultItems = [];
  let matches = [];
  const stats = $("question-statistics");
  stats.onclick = () => {
    const paged = windowPage && !local();
    const scope = state.entireBank || !state.scope.length ? "All questions" : state.scope.map(each => each.label).join(" › ");
    const labels = [scope, state.search.trim() && `Search: “${state.search.trim()}”`,
      ...Array.from($("question-filters").querySelectorAll(".filter-chip-value"), node => node.textContent)];
    const request = paged ? { query: windowPage.query ?? { search: "", filters: {} } }
      : { list: matches.map(row => [questionId(row.key), row.paper, row.flags & FLAGS.choices, row.revision]) };
    void showStatistics(labels.filter(Boolean).join(" · "), paged ? windowPage.total : matches.length,
      statistics(request));
  };
  let ordinals = new Map();
  let treeIndex = 0;
  let resultIndex = -1;
  let scoped = [];
  let currentQuestion;
  let displayedScope;
  let planning = false;
  // Questions in the scope (or library) and search, before filters; and the
  // filter options present in the library.
  let searched = [];
  let domains = new Map();
  // Sort keys per order, indexed like model.questions; built on first use after load.
  let sortKeys = {};
  // Deferred facts: name → { done, error, recheck }; a fact absent here and
  // from some question has not been asked for yet.
  let factStatus = new Map();
  // Placeholder rows while an active filter's fact is read and nothing matches yet.
  let listWait = null;

  const treeWindow = virtualList(tree, 30, drawBranch);
  const rowHeight = () => rowHeights[state.density];
  const resultWindow = virtualList(results, (item) => item.breaker ? 32 : rowHeight(),
    (item, index) => item.breaker ? drawBreaker(item) : drawResult(item, index));
  const filterBar = createFilterBar($("question-filters"), {
    active: () => state.filters,
    change(filters) {
      state.filters = filters;
      relist({ start: true });
      remember();
    },
    base: () => searched,
    domains: () => domains,
    counts: id => planned() && PLAN_FILTERS.includes(id) ? planCounts(id) : windowPage && !local() ? windowPage.counts.get(id) : countOptions(searched, state.filters, id),
    // Opening a filter's panel again retries a read that failed.
    pending: (id, opened) => windowPage && !local() ? (querying ? "Counting…" : "") : need(filterById.get(id)?.fact, opened),
  });

  // A fact read on first use: "" once every loaded question has it, else a note
  // for the user while it is read (started here) or why it could not be. Kept on
  // the question objects, so a scoped reload asks only for its changed papers'
  // new questions and a full reload asks again. A failed read is asked again
  // only on retry, never on every render.
  function need(name, retry = false) {
    if (!name) return "";
    let status = factStatus.get(name);
    // After a reload, look again for questions without it once any read in progress ends.
    if ((status?.recheck || retry && status?.error) && (status.done || status.error)) {
      factStatus.delete(name);
      status = undefined;
    }
    if (status) return status.error ?? (status.done ? "" : "Counting…");
    const missing = (windowPage ? own.list : model.questions).filter((question) => question.facts?.[name] === undefined);
    const entry = { done: !missing.length };
    factStatus.set(name, entry);
    if (entry.done) return "";
    const read = loaders[name] ?? (() => Promise.reject(new Error("This library cannot provide it.")));
    // The worker reports no progress for these reads, so the line is indeterminate.
    const work = busy($("question-results"), { label: factLabels[name] ?? "Counting questions for this filter…" });
    // forget() meanwhile discards this read; its questions are asked again.
    read(missing).then((values) => {
      if (factStatus.get(name) !== entry) return;
      missing.forEach((question, index) => { (question.facts ??= {})[name] = values[index]; });
      entry.done = true;
    }, (error) => { entry.error = `Could not count these questions. ${error.message}`; }).finally(() => {
      work.done();
      if (factStatus.get(name) !== entry) return;
      if (!windowPage) domains = filterDomains(model.questions);
      else if (own) own.domains = null;
      if (!windowPage || local()) renderResults();
    });
    return "Counting…";
  }

  // Filters over a scheme of work belong to Assessments with one of its papers
  // open. They are set aside elsewhere and brought back on return.
  let planFilters = {};
  function setPlanFilters(filters) {
    const next = { ...state.filters };
    for (const id of PLAN_FILTERS) { delete next[id]; if (filters[id]) next[id] = filters[id]; }
    const changed = PLAN_FILTERS.some((id) => JSON.stringify(next[id]) !== JSON.stringify(state.filters[id]));
    state.filters = next;
    return changed;
  }
  const ownPlanFilters = () => Object.fromEntries(PLAN_FILTERS.filter((id) => state.filters[id]).map((id) => [id, state.filters[id]]));

  function remember() {
    if (!storageKey) return;
    const expanded = Object.fromEntries(Object.entries(state.expanded).map(([key, keys]) => [key, [...keys]]));
    try { localStorage.setItem(storageKey, JSON.stringify({ ...state, expanded, collapsedSections: [...state.collapsedSections] })); } catch {}
  }

  const opens = (node) => Boolean(node.more) || (node.opens ?? (!byPoints() && hasChildren(node, state.grouping)));

  function drawBranch({ node, depth, position, siblings, hue, shade }, index) {
    const expanded = state.expanded[state.grouping].has(node.key);
    const row = element("div", "", "tree-row");
    row.id = "question-branch-" + index;
    row.dataset.active = index === treeIndex;
    row.dataset.scope = node.key;
    row.setAttribute("role", "treeitem");
    row.setAttribute("aria-selected", node.key === selectedNode);
    row.setAttribute("aria-level", depth + 1);
    row.setAttribute("aria-posinset", position);
    row.setAttribute("aria-setsize", siblings);
    row.style.setProperty("--depth", depth);
    if (hue != null) {
      row.style.setProperty("--branch-hue", hue);
      row.style.setProperty("--branch-lightness", `${shade == null ? 94 : 92 + shade % 3 * 1.5}%`);
      row.classList.add("tree-row-coloured");
    }

    const arrow = element("span", "", "tree-chevron");
    arrow.setAttribute("aria-hidden", "true");
    if (opens(node)) {
      row.setAttribute("aria-expanded", expanded);
      arrow.dataset.toggle = "";
      arrow.textContent = expanded ? "▾" : "▸";
      arrow.title = expanded ? "Collapse" : "Expand";
    }
    const label = element("span", node.label, "tree-label");
    label.title = node.label;
    row.append(arrow);
    // A point can be ticked: the list then holds the questions of every ticked point.
    let tick;
    if (node.point != null) {
      tick = element("input", "", "tree-tick");
      tick.type = "checkbox";
      tick.tabIndex = -1;
      tick.checked = ticksOf(state.scope).includes(node.point);
      tick.title = "List the questions of every ticked point";
      tick.setAttribute("aria-label", "Tick " + node.label);
      row.append(tick);
    }
    row.append(label);
    const pinKey = syllabusPin(node);
    let pin;
    if (pinKey) {
      const pinned = pins.has(pinKey);
      pin = element("span", pinned ? "★" : "☆", "tree-pin");
      pin.dataset.pinned = pinned;
      pin.title = pinned ? "Unpin this syllabus" : "Pin this syllabus to the top";
      pin.setAttribute("aria-hidden", "true");
      if (pinned) row.setAttribute("aria-description", "Pinned");
      row.append(pin);
    }
    const hiding = hideKey(node);
    let hide;
    if (hiding) {
      const isHidden = hidden.has(hiding);
      hide = element("span", isHidden ? "Show" : "Hide", "tree-pin tree-hide");
      hide.title = isHidden ? "Move back to the list" : "Move to More, at the end of the list";
      hide.setAttribute("aria-hidden", "true");
      row.append(hide);
    }
    row.append(element("span", node.more ? `${node.more.length} hidden` : countOf(node)?.toLocaleString() ?? "", "tree-count"));
    row.onclick = (event) => {
      tree.focus({ preventScroll: true });
      treeIndex = index;
      if (tick && event.target === tick) {
        toggleTick(node);
      } else if (pin && event.target === pin) {
        togglePin(pinKey);
        renderTree(node.key);
      } else if (hide && event.target === hide) {
        toggleHidden(hiding);
        renderTree(node.key);
      } else if (node.more) {
        toggleBranch(node);
      } else if (event.target === arrow && arrow.hasAttribute("data-toggle")) {
        toggleBranch(node);
      } else {
        chooseBranch(node);
      }
    };
    return row;
  }

  function drawResult(question, index) {
    const compact = state.density === "compact";
    const row = element("div", "", compact ? "question-result question-result-compact" : "question-result");
    const reference = question.name || paperLabel(question.entries[0]?.paper, question.entries[0]?.title) || "Unclassified";
    row.id = "question-result-" + index;
    row.dataset.questionKey = question.key;
    row.draggable = planning && question.revision != null;
    row.dataset.active = index === resultIndex;
    row.setAttribute("role", "option");
    row.setAttribute("aria-selected", index === resultIndex);
    row.setAttribute("aria-posinset", ordinals.get(question) + 1);
    row.setAttribute("aria-setsize", querying ? -1 : windowPage?.total ?? matches.length);
    if (index === resultIndex) row.setAttribute("aria-current", "true");

    const source = element("span", reference, "result-reference");
    source.title = reference;
    const snippet = question.snippet || "Preview text unavailable";
    const board = question.entries[0]?.paper?.[0];
    const badge = board ? [boardBadge(board)] : [];
    if (compact) {
      // One line: the excerpt gives way first, then the paper reference.
      row.append(typeSlot(question.assessment), element("strong", "Q" + question.label), ...badge, source);
      if (question.marks != null) {
        const marks = element("span", String(question.marks), "result-marks");
        marks.append(element("span", marksLabel(question.marks), "visually-hidden"));
        row.append(marks);
      }
      row.append(element("span", snippet, "result-snippet"));
    } else {
      const heading = element("div", "", "result-heading");
      heading.append(typeSlot(question.assessment), element("strong", "Question " + question.label), ...badge, source);
      if (planning && question.plan?.used.length) {
        const used = element("span", "Used", "result-used");
        used.title = "Used in " + question.plan.used.join("; ");
        heading.append(used);
      }
      if (planning && question.plan?.outside?.length) {
        const outside = element("span", "Not all in syllabus", "result-used");
        outside.title = "Not in the syllabus now: " + question.plan.outside.map(({ topic }) => topic).join("; ");
        heading.append(outside);
      }
      if (question.marks != null) heading.append(element("span", question.marks + marksLabel(question.marks), "result-marks"));
      row.append(heading, element("p", snippet, "result-snippet"));
    }
    row.onclick = () => {
      results.focus({ preventScroll: true });
      selectResult(index);
    };
    return row;
  }

  function drawBreaker({ section, count, collapsed }) {
    const row = element("div", "", "section-breaker");
    row.setAttribute("role", "presentation");
    const pagedHeading = windowPage && pagedTree && !local();
    const toggle = pagedHeading ? element("span") : button("", () => toggleSection(section.key));
    toggle.className = "section-toggle";
    if (!pagedHeading) toggle.setAttribute("aria-expanded", String(!collapsed));
    toggle.title = [section.title, section.instruction].filter(Boolean).join(" — ");
    if (!pagedHeading) toggle.append(element("span", collapsed ? "▸" : "▾", "tree-chevron"));
    toggle.append(element("span", section.title, "section-title"));
    if (count != null) toggle.append(element("span", count.toLocaleString(), "tree-count"));
    row.append(toggle);
    return row;
  }

  async function toggleSection(key) {
    if (windowPage && !local() && !await fullIndex()) return;
    if (state.collapsedSections.has(key)) state.collapsedSections.delete(key);
    else state.collapsedSections.add(key);
    renderResults({ reveal: false });
    remember();
  }

  // The nearest question row from index, moving in direction (1 or -1).
  function questionRow(index, direction) {
    index = Math.max(0, Math.min(resultItems.length - 1, index));
    for (const step of [direction, -direction])
      for (let at = index; at >= 0 && at < resultItems.length; at += step)
        if (!resultItems[at].breaker) return at;
    return -1;
  }

  function renderTree(focusKey, { start = false, reveal = false } = {}) {
    const oldKey = focusKey ?? treeItems[treeIndex]?.node.key;
    const expanded = state.expanded[state.grouping];
    treeItems = [];
    let syllabusIndex = 0;
    function add(nodes, parentKey = null, depth = 0, hue = null, shade = null) {
      // Hidden boards and syllabuses go under More, last.
      const more = parentKey?.startsWith("more:") ? [] : nodes.filter((node) => hidden.has(hideKey(node)));
      if (more.length) nodes = [...nodes.filter((node) => !more.includes(node)),
        { key: moreKey(parentKey), path: more[0].path.slice(0, -1), label: "More", more }];
      // Pinned syllabuses first, otherwise in their usual order.
      if (nodes.some((node) => pins.has(syllabusPin(node))))
        nodes = [...nodes.filter((node) => pins.has(syllabusPin(node))), ...nodes.filter((node) => !pins.has(syllabusPin(node)))];
      for (const [index, node] of nodes.entries()) {
        if (node.more) {
          treeItems.push({ node, parentKey, depth, position: index + 1, siblings: nodes.length });
          if (expanded.has(node.key)) add(node.more, node.key, depth + 1);
          continue;
        }
        const dimension = node.path.at(-1)?.dimension;
        const branchHue = dimension === "syllabus" ? [34, 155, 210, 275][syllabusIndex++ % 4] : hue;
        const branchShade = dimension === "component" ? index : shade;
        treeItems.push({ node, parentKey, depth, position: index + 1, siblings: nodes.length, hue: branchHue, shade: branchShade });
        if (expanded.has(node.key)) add(shown().children(node, state.grouping), node.key, depth + 1, branchHue, branchShade);
      }
    }
    add([shown().root(state.grouping)]);
    const keepFocus = treeItems.findIndex(({ node }) => node.key === oldKey);
    treeIndex = keepFocus >= 0 ? keepFocus : 0;
    treeWindow.set(treeItems, treeIndex, { start, reveal });
    readUnread(reveal);
  }

  // Ticking a first point starts from the point selected, if one is.
  function toggleTick(node) {
    const selected = state.scope.at(-1)?.dimension === "point" ? [state.scope.at(-1).value] : [];
    const before = state.scope[0]?.dimension === "ticks" ? ticksOf(state.scope) : selected.filter((id) => id !== node.point);
    const ids = before.includes(node.point) ? before.filter((id) => id !== node.point) : [...before, node.point];
    selectScope(ids.length ? [{ dimension: "ticks", value: ids, label: points.tickLabel(ids) }] : []);
  }

  // Choosing a branch lists its questions and opens it; choosing it again
  // closes it. "All questions" stays open, or one click would hide the tree.
  function chooseBranch(node) {
    const expanded = state.expanded[state.grouping];
    if (opens(node) && expanded.has(node.key) && node.key === selectedNode && node.path.length) return toggleBranch(node);
    if (opens(node)) expanded.add(node.key);
    selectScope(node.path);
  }

  function toggleBranch(node) {
    const expanded = state.expanded[state.grouping];
    if (expanded.has(node.key)) expanded.delete(node.key);
    else expanded.add(node.key);
    renderTree(node.key, { reveal: true });
    remember();
  }

  function selectedPath(reveal = false) {
    const path = shown().findPath(state.scope, state.grouping);
    selectedNode = path.at(-1)?.key;
    if (reveal) for (const [index, node] of path.entries()) {
      if (index < path.length - 1) state.expanded[state.grouping].add(node.key);
      if (index && hidden.has(hideKey(node))) state.expanded[state.grouping].add(moreKey(path[index - 1].key));
    }
    $("scope-carried").hidden = !state.scope.length || Boolean(path.length) || (byPoints() && ticksOf(state.scope).length > 0) ||
      Boolean(windowPage) && (isPointScope(state.scope) ? pointsWait() : Boolean(pagedTree) && !codesRead(wantedCodes()));
    $("accept-ticked").hidden = readOnly || !byPoints() || !ticksOf(state.scope).length;
    return selectedNode;
  }

  function showStretchNotice() {
    $("stretch-notice").hidden = state.entireBank || state.scope[0]?.dimension !== "stretch";
  }

  function renderBreadcrumbs() {
    showStretchNotice();
    const crumbs = [{ label: "All questions" }, ...state.scope];
    $("question-breadcrumbs").replaceChildren(...crumbs.map(({ label }, index) => {
      const li = element("li");
      if (index === crumbs.length - 1) {
        const current = element("span", label);
        current.setAttribute("aria-current", "location");
        li.append(current);
      } else {
        const crumb = button(label, () => selectScope(state.scope.slice(0, index), true));
        crumb.title = label;
        li.append(crumb);
      }
      return li;
    }));
    // In a narrow window the crumbs scroll sideways; keep the current one in view.
    scopeNav.scrollLeft = scopeNav.scrollWidth;
  }

  function orderKeys(order) {
    if (windowPage) return Float64Array.from(own.list, (question) => SORTS[order].key(question) ?? Infinity);
    sortKeys[order] ??= Float64Array.from(model.questions, (question) => SORTS[order].key(question) ?? Infinity);
    return sortKeys[order];
  }

  function changePreview(question) {
    if (question && currentQuestion === question) return;
    currentQuestion = question;
    $("question-detail").hidden = !question;
    $("scope-preview").hidden = Boolean(question);
    if (question) {
      displayedScope = null;
      preview(question);
    } else if (displayedScope !== scoped || windowPage) {
      if (displayedScope !== scoped) clearPreview();
      displayedScope = scoped;
      if (windowPage) $("scope-preview").replaceChildren(element("h2", (branch() && state.scope.at(-1)?.label) || "All questions"),
        element("p", countLabel(local() ? matches.length : windowPage.total), "muted"));
      else previewScope(state.scope, scoped, model.questions);
    }
  }

  // Show the list for what is chosen now: from the questions held, or from the
  // library's pages, asked for again only where the page shown is another's.
  function relist(options) {
    if (!windowPage || local()) return renderResults(options);
    // What the library's pages cannot do goes when the list returns to them.
    const kept = Object.entries(state.filters).filter(([id]) => PLAN_FILTERS.includes(id) || canPageFilters({ [id]: true }));
    if (kept.length < Object.keys(state.filters).length) state.filters = Object.fromEntries(kept);
    if (state.sort !== "paper") sort.value = state.sort = "paper";
    if (!pointsWait() && pageAsked()) { listWaits = false; renderPage(); }
    else requestWindow();
  }
  // Whether the page shown is what is asked for now.
  let interrupted = false;
  function pageAsked() {
    const { search, filters } = pageState(), { query } = windowPage;
    return !interrupted && samePlace(pagedTree && place(), query?.place) && search.trim() === (query?.search ?? "").trim() &&
      JSON.stringify(filters) === JSON.stringify(query?.filters ?? {});
  }
  // The controls of a list of pages, or of one held. Another order needs every
  // question; a tree over papers does not.
  function drawMode() {
    const paged = Boolean(windowPage) && !local();
    $("question-pages").hidden = !paged;
    if (pagedTree) sort.disabled = paged;
  }

  function renderResults({ start = false, reveal = true } = {}) {
    if (windowPage && !local()) return renderPage();
    const source = windowPage ? own.indexes.list ??= createQuestionIndex(own.list) : model;
    if (windowPage) {
      // A page still being read is not wanted now.
      clearTimeout(queryTimer);
      querySequence++;
      interrupted ||= querying;
      querying = false;
      if (!own.domains) {
        own.domains = filterDomains(own.list);
        // Its states come with the Catalogue's documents, which are not held.
        own.domains.delete("version");
      }
      domains = own.domains;
      if (state.filters.version) { state.filters = { ...state.filters }; delete state.filters.version; }
      $("question-filters").hidden = false;
      drawMode();
    }
    const questions = source.questions, places = windowPage ? new Map(questions.map((question, ordinal) => [question, ordinal])) : null;
    const term = state.search.trim().toLocaleLowerCase();
    const base = windowPage ? ownScope("list").map((question) => places.get(question)) : state.entireBank ? model.root(state.grouping).members : scoped;
    // An active filter over a fact still being read matches only questions that have it.
    const waiting = Object.keys(state.filters).map((id) => need(filterById.get(id)?.fact)).find(Boolean);
    const filtered = matcher(state.filters);
    searched = [];
    const matched = [];
    for (const ordinal of base) {
      const question = questions[ordinal];
      if (term && !question.search.includes(term)) continue;
      searched.push(question);
      if (filtered(question)) matched.push(ordinal);
    }
    const paperOrder = state.sort === "paper";
    if (!paperOrder) {
      const keys = orderKeys(state.sort);
      matched.sort((a, b) => keys[a] < keys[b] ? -1 : keys[a] > keys[b] ? 1 : 0);
    }
    stats.disabled = Boolean(waiting) || !matched.length;
    matches = matched.map((ordinal) => questions[ordinal]);
    ordinals = new Map(matches.map((question, index) => [question, index]));
    // Printed-section breakers only make sense in paper order.
    resultItems = paperOrder ? [] : matches;
    let section = null, breaker = null;
    for (const question of paperOrder ? matches : []) {
      const key = question.section?.key ?? null;
      if (key !== section) {
        section = key;
        breaker = key && { breaker: true, section: question.section, count: 0, collapsed: state.collapsedSections.has(key) };
        if (breaker) resultItems.push(breaker);
      }
      if (breaker) {
        breaker.count++;
        if (breaker.collapsed) continue;
      }
      resultItems.push(question);
    }
    const chosen = state.question ?? currentQuestion?.key;
    resultIndex = resultItems.findIndex((item) => !item.breaker && withKey(item, chosen));
    // A question in a collapsed section stays in the preview.
    const hidden = resultIndex < 0 ? matches.find((question) => withKey(question, chosen)) : undefined;
    if (resultIndex < 0 && !hidden && !waiting) state.question = null;
    const filtering = Object.keys(state.filters).length > 0;
    $("question-count").textContent = countLabel(matches.length);
    $("questions-in-scope").textContent = matches.length === base.length ? countLabel(base.length)
      : `${matches.length.toLocaleString()} of ${countLabel(base.length)}`;
    $("no-matches").hidden = Boolean(matches.length);
    $("no-matches").textContent = waiting ? (waiting === "Counting…" ? "Counting questions for these filters…" : waiting)
      : "No questions match " + (state.entireBank ? "this search" : "this scope and search") + (filtering ? " with these filters." : ".");
    results.hidden = !matches.length;
    const counting = waiting === "Counting…" && !matches.length;
    if (counting && !listWait) {
      listWait = busy($("question-results"), { label: "Counting questions for these filters…", announce: false,
        skeleton: { into: $("question-results"), kind: state.density === "compact" ? "rows-compact" : "rows" } });
    } else if (!counting && listWait) {
      listWait.done();
      listWait = null;
    }
    resultWindow.set(resultItems, resultIndex, { start, reveal: reveal && resultIndex >= 0 });
    const row = hidden ?? resultItems[resultIndex];
    changePreview(row && withKey(row, chosen));
    filterBar.render();
  }

  function pageMode(page) {
    clearTimeout(queryTimer);
    querySequence++;
    querying = interrupted = false;
    windowPage = page;
    if (!page) own = null;
    drawMode();
    $("paged-explorer").hidden = !page || Boolean(pagedTree);
    $("paged-tree-status").hidden = !page || !pagedTree;
    tree.hidden = Boolean(page) && !pagedTree;
    $("question-filters").hidden = Boolean(page && !page.domains);
  }

  function requestWindow({ openFilters = false, delay = 0 } = {}) {
    clearTimeout(queryTimer);
    if (listWaits = pointsWait()) {
      // A page still being read is for an earlier choice.
      querySequence++;
      interrupted ||= querying;
      querying = false;
      stats.disabled = true;
      $("question-count").textContent = "Reading the syllabus points…";
      return;
    }
    // A search or filter over a page at a time reads every question from the
    // library, each time. The full list answers it, and those after it, at once.
    if (!pagedQueries) {
      if (openFilters || pageQuery(pageState())) queryTimer = setTimeout(async () => {
        $("question-count").textContent = "Loading all questions…";
        if (!await fullIndex()) { if (windowPage) $("question-count").textContent = countLabel(windowPage.total); }
        else if (openFilters) $("question-filters").querySelector(".filter-add")?.click();
      }, delay);
      return;
    }
    const sequence = ++querySequence;
    stats.disabled = true;
    querying = true;
    $("previous-questions").disabled = $("next-questions").disabled = true;
    if (windowPage.domains) filterBar.render();
    queryTimer = setTimeout(async () => {
      const at = place(), moved = !samePlace(at, windowPage.query?.place), asked = pageState();
      const base = pageQuery(asked, openFilters || (!moved && Boolean(windowPage.domains)));
      const query = at ? { ...asked, ...base, place: at } : base;
      const page = await fetchPage("query", query, partial => {
        if (sequence === querySequence && windowPage) renderPage(partial);
      });
      if (sequence !== querySequence || !windowPage) return;
      querying = false;
      if (page === undefined) {
        // A newer request or a library reload won. Its loadPage will apply
        // the latest input; don't replace it with the previous search.
        renderPage();
        return;
      }
      if (page === null) {
        // The old window is still usable. Don't label it with a failed query.
        search.value = state.search = windowPage.query?.search ?? "";
        state.filters = shownFilters;
        if (!samePlace(place(), windowPage.query?.place)) {
          state.scope = shownScope;
          state.entireBank = entireBank.checked = shownEntire;
          renderBreadcrumbs();
          renderTree(selectedPath());
        }
      } else {
        windowPage = page;
        interrupted = false;
        if (state.question && !page.rows.some(row => row.key === state.question)) {
          currentQuestion = undefined;
          state.question = null;
        }
        displayedScope = null;
      }
      [shownScope, shownEntire, shownFilters] = [state.scope, state.entireBank, state.filters];
      renderPage();
      remember();
      if (page && openFilters) $("question-filters").querySelector(".filter-add")?.click();
    }, delay);
  }

  function renderPage(partial) {
    const { rows, total, start, prev, next } = partial ?? windowPage;
    drawMode();
    domains = new Map(windowPage.domains ?? []);
    // Scheme suggestions also match against their own held questions.
    for (const id of ["difficulty", "task"]) {
      if (planned() && state.filters[id]) need(id);
      const filter = filterById.get(id);
      if (windowPage.domains) domains.set(id, new Map(filter.order.map(key => [key, filter.option(key)])));
    }
    if (planned()) {
      const any = [0, FLAGS.choices].map((flags) => ({ entries: [], flags })).map((row) => ({ ...row, plan: strange.plan(row) }));
      for (const [id, options] of filterDomains([...own.questions, ...any], FILTERS.filter(({ id }) => PLAN_FILTERS.includes(id)))) domains.set(id, options);
      for (const row of rows) row.plan = own.plans.get(row.key)?.plan ?? strange.plan(row);
    } else for (const row of rows) delete row.plan;
    $("question-filters").hidden = !windowPage.domains && !planned();
    $("paged-filter").textContent = (windowPage.domains ? !pagedTree : planned()) ? "More filters…" : "+ Filter";
    if (!$("question-filters").hidden) filterBar.render();
    stats.disabled = querying || Boolean(partial) || !total;
    matches = rows;
    ordinals = new Map(rows.map((row, i) => [row, start + i]));
    resultItems = [];
    let section;
    for (const row of rows) {
      if (row.section && section !== row.section.key)
        resultItems.push({ breaker: true, section: row.section,
          count: state.search.trim() || Object.keys(state.filters).length || planned() ? null : row.section.count, collapsed: false });
      section = row.section?.key;
      resultItems.push(row);
    }
    $("question-count").textContent = partial ? "Counting matches…" : countLabel(total);
    $("questions-in-scope").textContent = partial ? "" : total ? `${(start + 1).toLocaleString()}–${(start + rows.length).toLocaleString()} of ${total.toLocaleString()}` : "0 questions";
    $("previous-questions").disabled = querying || !prev;
    $("next-questions").disabled = querying || !next;
    $("no-matches").hidden = total !== 0;
    if (total === 0) $("no-matches").textContent = "No questions match this search and filters.";
    results.hidden = !rows.length;
    resultIndex = resultItems.findIndex(item => !item.breaker && item.key === state.question);
    resultWindow.set(resultItems, resultIndex, { start: true, reveal: true });
    // A page change alone does not deselect an off-page preview.
    if (!partial) changePreview(resultItems[resultIndex] ?? currentQuestion);
  }

  async function move(direction, target) {
    if (moving || querying || !windowPage || local()) return;
    moving = true;
    const previous = windowPage;
    try {
      const page = await fetchPage(direction);
      if (!page || windowPage !== previous) return;
      const timing = hostedViewTiming("render question page");
      windowPage = page;
      renderPage();
      timing?.finish("rendered", { direction, rows: page.rows.length });
      if (target != null) {
        const index = target < 0 ? resultItems.length + target : target;
        selectResult(questionRow(index, target < 0 ? -1 : 1));
      }
    } finally { moving = false; }
  }
  $("previous-questions").onclick = () => move("prev");
  $("next-questions").onclick = () => move("next");
  $("load-explorer").onclick = () => fullIndex();
  $("paged-filter").onclick = async () => {
    if (!windowPage.domains) return requestWindow({ openFilters: true });
    if (pagedTree || await fullIndex()) $("question-filters").querySelector(".filter-add")?.click();
  };

  function selectScope(path, reveal = false) {
    state.scope = path;
    state.question = null;
    currentQuestion = undefined;
    displayedScope = null;
    if (path.length >= 6) showResults();
    scoped = membersAt(state.scope);
    renderBreadcrumbs();
    renderTree(selectedPath(reveal), { reveal });
    relist({ start: true });
    remember();
  }

  // A paper is shown in a grouping of papers.
  function paperGrouping() {
    if (!byPoints()) return;
    grouping.value = state.grouping = "syllabus";
    indexPoints();
  }

  function selectResult(index) {
    if (!resultItems[index] || resultItems[index].breaker) return;
    resultIndex = index;
    state.question = resultItems[index].key;
    resultWindow.setActive(resultIndex, true);
    changePreview(resultItems[index]);
    remember();
  }

  function setTreeFocus(index) {
    treeIndex = Math.min(treeItems.length - 1, Math.max(0, index));
    treeWindow.setActive(treeIndex, true);
  }

  tree.onkeydown = (event) => {
    const item = treeItems[treeIndex];
    if (!item || event.altKey || event.ctrlKey || event.metaKey) return;
    const { node, parentKey } = item;
    const expanded = state.expanded[state.grouping].has(node.key);
    switch (event.key) {
      case "ArrowDown": setTreeFocus(treeIndex + 1); break;
      case "ArrowUp": setTreeFocus(treeIndex - 1); break;
      case "Home": setTreeFocus(0); break;
      case "End": setTreeFocus(treeItems.length - 1); break;
      case "ArrowRight":
        if (!opens(node)) break;
        if (expanded) setTreeFocus(treeIndex + 1);
        else toggleBranch(node);
        break;
      case "ArrowLeft":
        if (opens(node) && expanded) toggleBranch(node);
        else if (parentKey) setTreeFocus(treeItems.findIndex(({ node: parent }) => parent.key === parentKey));
        break;
      case "Enter":
      case " ": node.more ? toggleBranch(node) : event.key === " " && node.point != null ? toggleTick(node) : chooseBranch(node); break;
      default: return;
    }
    event.preventDefault();
  };

  results.onkeydown = (event) => {
    if (!resultItems.length || event.altKey || event.ctrlKey || event.metaKey) return;
    const page = Math.max(1, Math.floor(results.clientHeight / rowHeight()));
    const targets = {
      ArrowDown: [resultIndex + 1, 1], ArrowUp: [resultIndex - 1, -1], Home: [0, 1], End: [resultItems.length - 1, -1],
      PageDown: [resultIndex + page, 1], PageUp: [resultIndex - page, -1],
    };
    if (!Object.hasOwn(targets, event.key)) return;
    if (windowPage && !local()) {
      const [index] = targets[event.key];
      let direction, target;
      if (event.key === "Home" && windowPage.prev) { direction = "first"; target = 0; }
      else if (event.key === "End" && windowPage.next) { direction = "last"; target = -1; }
      else if (index >= resultItems.length && windowPage.next) { direction = "next"; target = index - resultItems.length; }
      else if (index < 0 && resultIndex >= 0 && windowPage.prev) { direction = "prev"; target = index; }
      if (direction) {
        event.preventDefault();
        void move(direction, target);
        return;
      }
    }
    selectResult(questionRow(...targets[event.key]));
    event.preventDefault();
  };

  grouping.onchange = async () => {
    if (windowPage && !(pagedTree && (grouping.value !== POINTS || pagedPoints)) && !await fullIndex()) { grouping.value = state.grouping; return; }
    state.grouping = grouping.value;
    indexPoints();
    if (windowPage && byPoints()) readPagedPoints();
    const projected = shown().findPath(state.scope, state.grouping).at(-1);
    if (projected) state.scope = projected.path;
    const branch = selectedPath(true);
    renderBreadcrumbs();
    renderTree(branch ?? rootKey, { start: !branch, reveal: true });
    remember();
  };
  let searchTimer;
  search.oninput = () => {
    if (state.search === search.value) return;
    clearTimeout(searchTimer);
    state.search = search.value;
    const delay = searchDelay(search.value);
    if (windowPage && !local()) requestWindow({ delay });
    else searchTimer = setTimeout(() => renderResults({ start: true }), delay);
    remember();
  };
  entireBank.onchange = () => {
    state.entireBank = entireBank.checked;
    showStretchNotice();
    relist({ start: true });
    remember();
  };
  sort.onchange = async () => {
    if (windowPage && !local() && !await fullIndex()) { sort.value = state.sort; return; }
    state.sort = sort.value;
    renderResults();
    remember();
  };
  confident.onchange = weak.onchange = (event) => {
    // One or the other: the confident tags, or the weak ones left to review.
    if (event.target === weak && weak.checked) confident.checked = false;
    if (event.target === confident && confident.checked) weak.checked = false;
    [state.confident, reviewing] = [confident.checked, weak.checked];
    indexPoints();
    if (reviewing && state.scope[0]?.dimension === "stretch") return selectScope([]);
    scoped = membersAt(state.scope);
    renderTree(selectedPath());
    if (!windowPage) renderResults();
    else if (isPointScope(state.scope)) relist();
    remember();
  };
  density.onclick = () => {
    state.density = state.density === "compact" ? "comfortable" : "compact";
    density.setAttribute("aria-pressed", String(state.density === "compact"));
    renderResults();
    remember();
  };

  async function treeRead(code) {
    try {
      if (code != null && windowPage && pagedTree && !codesRead([code])) readPagedTree([code]);
      await treeReading;
      return Boolean(treeReading);
    } catch { return false; /* the tree says so */ }
  }

  return {
    anchor: () => questionId(state.question),
    setPlanning(active) {
      planning = active;
      if (!active) planFilters = ownPlanFilters();
      if (setPlanFilters(active ? planFilters : {}) || own) relist({ start: true });
      resultWindow.set(resultItems, resultIndex);
    },
    // question.plan has changed. filters: { taught, reuse, outside, fits } to list by from now on, if given.
    planChanged(filters) {
      if (filters) { if (planning) setPlanFilters(filters); else planFilters = filters; }
      if (!windowPage) domains = filterDomains(model.questions);
      if (own) own.domains = null;
      relist({ start: Boolean(filters), reveal: false });
      remember();
    },
    // The questions a scheme can say anything of, while the page holds one page
    // of the library: all of them, and list as listVersions joins them.
    setOwn({ questions, list }) {
      if (!windowPage) return;
      own = { questions, list, indexes: {}, plans: new Map(questions.map((question) => [question.key, question])) };
      factStatus.clear();
      relist();
    },
    // The questions the list shows now, in its order. Over the library's pages,
    // those of the scheme's own that it lists on any page.
    listed: () => planned() && !local() ? ownSearched("list").filter(matcher(state.filters)) : matches,
    // What narrows it besides the filters of an open paper, in words.
    narrowing: () => [state.search.trim() && `the search “${state.search.trim()}”`, state.scope.length && !(state.search.trim() && state.entireBank) && "the choice in the Explorer",
      ...FILTERS.filter(filter => !PLAN_FILTERS.includes(filter.id) && isActive(filter, state.filters[filter.id])).map(({ name }) => `the filter ${name}`)].filter(Boolean),
    inspect(question) {
      const index = resultItems.findIndex(item => !item.breaker && withKey(item, question.key));
      if (index >= 0 && resultItems[index].key === question.key) return selectResult(index);
      if (index >= 0) {
        // A translation of a listed question: its row stays marked.
        resultIndex = index;
        state.question = question.key;
        resultWindow.setActive(index, true);
        changePreview(question);
        remember();
        return;
      }
      // A planned question can be outside the current search. Keep the filters.
      resultIndex = -1;
      resultWindow.setActive(-1, false);
      $("question-detail").hidden = false;
      changePreview(question);
    },
    openBank(id) {
      treeReading = pointsReading = undefined;
      treeReady = revealTree = revealPoints = listWaits = false;
      tagged = null;
      pageMode(null);
      fresh = true;
      factStatus.clear();
      storageKey = id ? "peep:explorer:" + id : null;
      state = preferences(storageKey);
      planFilters = ownPlanFilters();
      if (!planning) setPlanFilters({});
      displayedScope = null;
      grouping.value = state.grouping;
      confident.checked = state.confident;
      weak.checked = reviewing = false;
      search.value = state.search;
      entireBank.checked = state.entireBank;
      sort.value = state.sort;
      density.setAttribute("aria-pressed", String(state.density === "compact"));
      filterBar.reset();
      treeItems = [];
      currentQuestion = undefined;
      clearPreview();
      tree.scrollTop = 0;
      results.scrollTop = 0;
    },
    loadPage(page) {
      pageMode(page);
      // A search or place kept from before means nothing over one page.
      if (fresh && !pagedQueries && !this.savedSyllabus()) { state.scope = []; search.value = state.search = ""; state.filters = {}; }
      fresh = false;
      if (!pagedPoints && pagedTree && byPoints()) grouping.value = state.grouping = "syllabus";
      if (pagedTree && !placeOf(state.scope) && !(pagedPoints && isPointScope(state.scope))) state.scope = [];
      [shownScope, shownEntire, shownFilters] = [state.scope, state.entireBank, windowPage.query?.filters ?? {}];
      // The tree already drawn stays until its papers have been read again.
      if (!treeReady) {
        model = createQuestionIndex([]);
        treeItems = [];
        treeWindow.set([], -1);
        $("scope-carried").hidden = true;
      }
      indexPoints();
      sortKeys = {};
      scoped = [];
      searched = [];
      domains = new Map();
      if (pagedTree) readPagedTree();
      if (pagedPoints && (byPoints() || isPointScope(state.scope))) readPagedPoints();
      renderBreadcrumbs();
      if (local()) return renderResults({ reveal: false });
      renderPage();
      if (pagedQueries && !pageAsked()) requestWindow();
    },
    load(questions) {
      pageMode(null);
      treeReading = pointsReading = undefined;
      treeReady = false;
      tagged = null;
      fresh = false;
      // Without an open paper of a scheme of work its filters match nothing.
      if (questions.length && !questions[0].plan) { planFilters = {}; setPlanFilters({}); }
      model = createQuestionIndex(questions);
      indexPoints();
      sortKeys = {};
      for (const status of factStatus.values()) status.recheck = true;
      domains = filterDomains(questions);
      scoped = membersAt(state.scope);
      renderBreadcrumbs();
      renderTree(selectedPath(!treeItems.length), { reveal: !treeItems.length });
      renderResults();
    },
    // For the Syllabuses page: every syllabus with questions, the papers of one,
    // and a scope opened from there. Read from the tree's own index.
    syllabuses: () => model.children(model.root("syllabus"), "syllabus").flatMap((board) => model.children(board, "syllabus")
      .filter((node) => syllabusPin(node))
      .map((node) => ({ key: syllabusPin(node), board: board.path[0].value, boardLabel: board.label, code: node.path[1].value,
        label: node.label, questions: countOf(node), path: node.path }))),
    // The branches below one, down to a paper: [{ label, value, path, questions, below }].
    papersOf(path) {
      const below = (node) => node.path.length >= hierarchies.syllabus.order.length ? [] : model.children(node, "syllabus").map((child) => ({
        label: child.label, value: child.path.at(-1).value, path: child.path, questions: countOf(child), below: below(child) }));
      const node = model.findPath(path, "syllabus").at(-1);
      return node ? below(node) : [];
    },
    // The syllabus the kept place is in, { board, code } as the tree names them.
    savedSyllabus() {
      const at = name => state.scope.find(({ dimension }) => dimension === name)?.value;
      return at("board") && at("syllabus") ? { board: at("board"), code: at("syllabus") } : null;
    },
    openScope: (path) => selectScope(path, true),
    // Whether the paged tree could be read, once it has been or has failed to be.
    // code: a syllabus whose papers must be in it.
    treeRead,
    // Those papers for papersOf: null when they are held, else whether they could be read.
    openPapers: (code) => !windowPage || !pagedTree || codesRead([code]) ? null : treeRead(code),
    marksChanged: () => renderTree(),
    // Another version of the shown paper: follow it when the scope names one variant.
    openVersion(question) {
      const last = state.scope.at(-1), entry = placementsOf(question)[0];
      if (!byPoints() && last?.dimension === "variant" && last.value !== entry.paper[5]) selectScope(paperScope(entry, state.grouping), true);
      this.inspect(question);
    },
    // A saved correction or new report ratings changed a deferred fact.
    forget(name) {
      if (!factStatus.has(name) && !state.filters[name]) return;
      for (const question of model.questions) if (question.facts) delete question.facts[name];
      if (own) {
        for (const question of own.list) if (question.facts) delete question.facts[name];
        own.domains = null;
      }
      factStatus.delete(name);
      if (windowPage && !local()) {
        if (state.filters[name]) requestWindow();
        return;
      }
      if (!windowPage) domains = filterDomains(model.questions);
      renderResults({ reveal: false });
    },
    // The tags the library holds (syllabus-tags.js tagTree), after each load of the list.
    // The ticked points of the By syllabus view.
    ticks: () => byPoints() ? [...ticksOf(state.scope)] : [],
    setTags(data) {
      const key = JSON.stringify(data);
      if (key === tagKey) return;
      [tagData, tagKey] = [data, key];
      indexPoints();
      if (windowPage || (!byPoints() && !isPointScope(state.scope))) return;
      scoped = membersAt(state.scope);
      renderTree(selectedPath());
      renderResults();
    },
    hasPaper: (key) => Boolean(model.paper(key)),
    showPaper(key) {
      const placement = model.paper(key);
      if (!placement) return false;
      search.value = state.search = "";
      entireBank.checked = state.entireBank = false;
      sort.value = state.sort = "paper";
      state.filters = {};
      // Show the paper's questions: open any printed section collapsed before.
      paperGrouping();
      const scope = paperScope(placement, state.grouping);
      for (const ordinal of model.members(scope, state.grouping)) state.collapsedSections.delete(model.questions[ordinal].section?.key);
      selectScope(scope, true);
      return true;
    },
  };
}
