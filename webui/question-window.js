// The opt-in list shows stored questions in ID order (translations separate).
// Keep a batch, a window and one query's counts, never all matching IDs/text.
import { enrichQuestionPage, readQuestionIds, readQuestionPage } from "./browse-questions.js";
import { currentFacts, hasQuestionSearch } from "./library-listing.js";
import { factQuestions } from "./question-facts.js";
import { matchingIds, searchBatch } from "./question-search.js";
import { canPageFilters, collectDomains, countOptions, difficultyKeys, taskKeys, filterDomains, matcher, PAGE_FILTERS, validFilters } from "./question-filters.js";
import { suggestionFacts } from "./scheme-questions.js";
import { tagWords } from "./syllabus-tags.js";

// The worker receives the authenticated, versioned file descriptor used by
// range reads. Keep the endpoint bound to that exact database snapshot.
async function hostedHits(remote, term, edge, reverse, count) {
  const suffix = /(?:^|\/)database\/bank\.sqlite$/;
  if (!remote || !suffix.test(remote.path) || term.length > 256) return null;
  const path = remote.path.replace(suffix, "");
  try {
    const response = await fetch("/api/question-search?path=" + encodeURIComponent(path), {
      method: "POST",
      headers: { "X-Peep-Client": remote.client, "X-Peep-Namespace": remote.namespace ?? "",
        "X-Peep-Version": remote.version, "Content-Type": "application/json" },
      body: JSON.stringify({ term, edge, reverse, count, locale: Intl.DateTimeFormat().resolvedOptions().locale }),
      signal: AbortSignal.timeout(2500)
    });
    if (response.status === 409) {
      const error = await response.json();
      if (error.name === "LibraryChanged") throw Object.assign(new Error(error.message), { name: error.name });
      return null;
    }
    if (!response.ok) {
      await response.body?.cancel();
      return null;
    }
    const hits = await response.json();
    if (hits?.available !== true || hits.version !== remote.version || !Array.isArray(hits.ids) ||
        hits.ids.length > 100 || !hits.ids.every(Number.isSafeInteger) ||
        (count && (!Number.isSafeInteger(hits.total) || hits.total < hits.ids.length))) return null;
    return hits;
  } catch (error) {
    if (error.name === "LibraryChanged") throw error;
    return null;
  }
}

// Whether the stored facts can answer a search: none, or one the index covers.
export const factsAnswer = (db, term) => !term || /^.{3}/us.test(term) && !term.includes("\0") && hasQuestionSearch(db);

// queryWindow over the stored facts: every match is known at once, so its
// choices, counts and later pages need no further reading.
async function factsWindow(reader, facts, { query, term, filters, signature, cached, edge, reverse, aroundId, limit }, report, cancelled) {
  const { db, snapshot } = reader, { place } = query;
  let result = cached;
  if (!result) {
    const matches = matcher(filters), counts = new Map(PAGE_FILTERS.map(({ id }) => [id, new Map()])), ids = [];
    const collect = place || !reader.domains, domains = new Map();
    let examined = 0, yielded = performance.now();
    for (const questions of factQuestions(db, facts, { place, term })) {
      if (cancelled()) throw new DOMException("Search superseded.", "AbortError");
      if (collect) collectDomains(questions, PAGE_FILTERS, domains);
      const searched = term ? questions.filter(({ found }) => found) : questions;
      for (const [id, tally] of counts) for (const [key, n] of countOptions(searched, filters, id)) tally.set(key, (tally.get(key) ?? 0) + n);
      for (const question of searched) if (matches(question)) ids.push(question.id);
      examined += questions.length;
      if (performance.now() - yielded < 75) continue;
      report({ label: "Counting matches", value: examined, max: reader.total });
      await new Promise(resolve => setTimeout(resolve, 0));
      yielded = performance.now();
    }
    const collected = collect ? filterDomains([], PAGE_FILTERS, domains) : reader.domains;
    if (collect && !place) reader.domains = collected;
    result = { signature, token: (reader.results?.token ?? 0) + 1, total: ids.length, domains: collected, counts, ids: ids.sort((a, b) => a - b) };
  }
  const { ids, total, token } = result;
  // How many matches come before this ID, or up to and including it.
  const before = (id, including = false) => {
    let low = 0, high = total;
    while (low < high) { const middle = low + high >> 1; if (ids[middle] < id || including && ids[middle] === id) low = middle + 1; else high = middle; }
    return low;
  };
  let start = 0;
  if (reverse) start = Math.max(0, (edge == null ? total : before(edge)) - limit);
  else if (aroundId != null || edge != null) start = aroundId != null ? before(aroundId) : before(edge, true);
  // What was beyond the old boundary may have gone: the last matches, then.
  if (start >= total) start = Math.max(0, total - limit);
  const end = reverse && edge != null && before(edge) > 0 ? before(edge) : Math.min(total, start + limit);
  const at = (id, rank) => ({ snapshot, query: token, id, rank }), shown = ids.slice(start, end);
  const page = enrichQuestionPage(db, { snapshot, rows: readQuestionIds(db, shown) });
  reader.results = result;
  return { ...page, start, total, bankTotal: reader.total, query, domains: result.domains, counts: result.counts,
    prev: start > 0 ? at(shown[0], start) : null, next: end < total ? at(shown.at(-1), end) : null };
}

export async function queryWindow(reader, { query, after, before, last, aroundId, move, limit = 50 }, report, cancelled, preview = false, visit = null) {
  const { db, snapshot } = reader;
  const filters = validFilters(query.filters);
  if (!canPageFilters(query.filters) || !Number.isSafeInteger(limit) || limit < 1 || limit > 100 ||
      [after, before, last || null, aroundId].filter(value => value != null).length > 1 ||
      (aroundId != null && !Number.isSafeInteger(aroundId)))
    throw new Error("Unsupported paged query.");
  const term = query.search.trim().toLocaleLowerCase();
  const facets = query.facets || Object.keys(filters).length > 0;
  const place = query.place;
  const signature = JSON.stringify([term, filters, facets, place]);
  const cached = !visit && reader.results?.signature === signature ? reader.results : null;
  const cursor = after ?? before;
  if (cursor && (cursor.snapshot !== snapshot || !Number.isSafeInteger(cursor.id) || !cached || cursor.query !== cached.token ||
      !Number.isSafeInteger(cursor.rank) || cursor.rank < 1 || cursor.rank >= cached.total))
    throw new Error("The result set changed. Restart the search.");

  const reverse = Boolean(before || last || move?.direction === "prev" || move?.direction === "last");
  const edge = move?.edge ?? cursor?.id;
  const step = reverse ? "before" : "after";
  const stored = !visit && facets && (!cached || cached.ids) && factsAnswer(db, term) ? currentFacts(db) : null;
  if (stored) return factsWindow(reader, stored, { query, term, filters, signature, cached, edge, reverse, aroundId, limit }, report, cancelled);
  const matches = matcher(filters);
  const domains = (!place && reader.domains) || new Map(), counts = new Map();
  // The first facet request also needs options present only on nonmatches.
  // Reuse those small domains for subsequent queries on this snapshot.
  const collect = !visit && facets && (place || !reader.domains);
  const canSearch = /^.{3}/us.test(term) && !term.includes("\0");
  // First/last windows and accepted cursors already have a known rank.
  // A reopen around an old ID must establish its rank on the new snapshot.
  const hosted = !visit && !place && canSearch && !facets && aroundId == null && !move && reader.hostedSearch
    ? await hostedHits(reader.hostedSearch, term, cursor?.id, reverse, !cached)
    : null;
  const projected = !hosted && term && !term.includes("\0") && !reader.searchDisabled && hasQuestionSearch(db);
  const indexed = hosted || (!place && !collect && projected);
  const summaries = rows => indexed && !facets ? readQuestionIds(db, rows.map(row => row.id)) : rows;
  const selected = [], fallback = [];
  let boundary = cached && cursor ? { snapshot, id: cursor.id } : null;
  let examined = 0, total = 0, skipped = 0, shown = false;
  let yielded = performance.now();
  do {
    if (cancelled()) throw new DOMException("Search superseded.", "AbortError");
    let rows, searched;
    if (indexed) {
      let hits;
      try { hits = hosted ?? searchBatch(db, term, boundary?.id, reverse); }
      catch (error) {
        if (visit || error.name === "LibraryChanged") throw error;
        reader.searchDisabled = true;
        return queryWindow(reader, { query, after, before, last, aroundId, move, limit }, report, cancelled, preview);
      }
      boundary = hits.next == null ? null : { snapshot, id: hits.next };
      if (facets || visit) {
        rows = readQuestionIds(db, hits.ids);
        enrichQuestionPage(db, { rows }, { scan: true });
      } else {
        // Counting a plain search needs only IDs. Read paper facts once,
        // for the visible window, not for every matching question.
        if (reverse) hits.ids.reverse();
        rows = hits.ids.map(id => ({ id }));
      }
      searched = rows;
    } else {
      const batch = readQuestionPage(db, snapshot, { limit: 100, [step]: boundary, last: reverse && !boundary, place });
      boundary = reverse ? batch.prev : batch.next;
      rows = batch.rows;
      let ids;
      if (projected) {
        try { ids = matchingIds(db, term, rows.map(row => row.id)); }
        catch (error) {
          if (visit || error.name === "LibraryChanged") throw error;
          reader.searchDisabled = true;
          return queryWindow(reader, { query, after, before, last, aroundId, move, limit }, report, cancelled, preview);
        }
      }
      enrichQuestionPage(db, batch, { scan: true, wording: Boolean(term && !ids) });
      if (ids) searched = rows.filter(row => ids.has(row.id));
      else if (term) {
        const words = new Map(tagWords(db, rows.map(row => row.id)));
        searched = rows.filter(row => (row.search + (words.get(row.id) ?? "")).includes(term));
      } else searched = rows;
    }
    examined += rows.length;
    // Do not fetch question bodies just to offer the filter. Once selected,
    // only the current batch of search hits needs parts and report evidence.
    if ((filters.difficulty || filters.task) && searched.length) {
      const revisions = searched.map(row => row.revision).filter(Number.isSafeInteger);
      const evidence = suggestionFacts(db, { revisions });
      const levels = filters.difficulty && difficultyKeys(searched, evidence), tasks = filters.task && taskKeys(searched, evidence);
      searched.forEach((row, i) => { row.facts = { difficulty: levels?.[i], task: tasks?.[i] }; });
    }
    if (visit) visit(searched.filter(matches));
    if (facets && !cached && !visit) {
      if (collect) collectDomains(rows, PAGE_FILTERS, domains);
      for (const { id } of PAGE_FILTERS) {
        if ((id === "difficulty" || id === "task") && !filters[id]) continue;
        const tally = counts.get(id) ?? new Map();
        for (const [key, n] of countOptions(searched, filters, id)) tally.set(key, (tally.get(key) ?? 0) + n);
        counts.set(id, tally);
      }
    }
    if (reverse) searched.reverse();
    if (!visit) for (const row of searched) {
      if (!matches(row)) continue;
      // Retain only keys and shown revision facts. Enrich the final window
      // once, without transferring the search text to the viewer.
      const { id, paper, document, revision, label, labelTruncated } = row;
      const stub = { id, paper, document, revision, label };
      if (labelTruncated) stub.labelTruncated = true;
      if ((aroundId != null && id < aroundId) ||
          (edge != null && !cached && (reverse ? id >= edge : id <= edge))) {
        skipped++;
        fallback.push(stub);
        if (fallback.length > limit) fallback.shift();
      } else {
        if (selected.length < limit) selected.push(stub);
      }
      total++;
    }
    // A Hosted batch covers any supported window size. Its exact count on
    // a fresh query is independent of how many hits fit in that window.
    if (hosted) break;
    if (cached && selected.length === limit && (aroundId == null || rows.at(-1).id >= aroundId)) break;
    // A fresh search can paint the first matches while the exact count is
    // still running. Never publish a preview from an unaccepted snapshot.
    if (preview && !shown && boundary && !reverse && !cursor && selected.length &&
        (aroundId == null || rows.at(-1).id >= aroundId)) {
      report({ label: "Counting matches", value: examined, max: reader.total,
        preview: enrichQuestionPage(db, { snapshot, start: skipped, rows: summaries(selected.map(row => ({ ...row }))) }) });
      shown = true;
    }
    if (boundary && performance.now() - yielded >= 75) {
      report({ label: shown ? "Counting matches" : "Searching questions", value: examined, max: reader.total });
      await new Promise(resolve => setTimeout(resolve, 0));
      yielded = performance.now();
    }
  } while (boundary);

  if (visit) return;
  if (!selected.length && fallback.length) {
    selected.push(...fallback);
    skipped -= fallback.length;
  }
  if (reverse) selected.reverse();
  const collected = collect ? filterDomains([], PAGE_FILTERS, domains) : reader.domains;
  if (collect && !place) reader.domains = collected;
  const result = cached ?? { signature, token: (reader.results?.token ?? 0) + 1, total: hosted?.total ?? total,
    domains: facets ? collected : null, counts };
  const offset = cursor?.rank ?? (reverse ? result.total - skipped : skipped);
  const start = reverse ? offset - selected.length : offset;
  const at = (row, rank) => ({ snapshot, query: result.token, id: row.id, rank });
  const page = enrichQuestionPage(db, { snapshot, rows: summaries(selected) });
  reader.results = result;
  return { ...page, start, total: result.total, bankTotal: reader.total, query,
    domains: result.domains, counts: result.counts,
    prev: start > 0 ? at(selected[0], start) : null,
    next: start + selected.length < result.total ? at(selected.at(-1), start + selected.length) : null };
}
