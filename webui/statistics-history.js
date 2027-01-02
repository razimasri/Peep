// One pass over the matching questions. Retain counts per paper, never the
// questions or their wording. A paper can enter more than one syllabus.
const rows = (db, sql, ids) => db.exec(sql, [JSON.stringify(ids)])[0]?.values ?? [];
const increment = (map, key, n = 1) => map.set(key, (map.get(key) ?? 0) + n);
// Do not impose an order on variants, or on sessions that overlap.
const season = new Map([["m", 1], ["s", 2], ["may", 2], ["w", 3], ["nov", 3]]);

function coverage(db, editions) {
  if (!editions.size || !db.exec("SELECT 1 FROM sqlite_schema WHERE name='syllabus_node'")[0]) return [];
  const result = new Map();
  // The same grain and spelling as examTopics: top-level topics or the
  // topics directly under a discipline, not every outcome in the syllabus.
  for (const [id, board, code, first, last, version, key, title] of rows(db, `
    SELECT e.id, s.awarding_body, s.code, e.first_exam_year, e.last_exam_year, e.publication_version, n.node_key, n.title
    FROM json_each(?) w CROSS JOIN syllabus_edition e ON e.id=w.value
    CROSS JOIN syllabus s ON s.id=e.syllabus_id CROSS JOIN syllabus_node n ON n.edition_id=e.id AND n.kind='topic'
    LEFT JOIN syllabus_node p ON p.id=n.parent_id
    WHERE n.parent_id IS NULL OR (p.kind='discipline' AND p.parent_id IS NULL)
    ORDER BY s.awarding_body, s.code, e.first_exam_year DESC, e.id, n.position`, [...editions.keys()])) {
    const years = first === last ? first : `${first}–${last}`;
    if (!result.has(id)) result.set(id, { label: [board, code, years, version].filter(Boolean).join(" · "), topics: [] });
    const name = title.startsWith(key) ? title : `${key} ${title}`;
    const counts = editions.get(id).get(code + " · " + name);
    result.get(id).topics.push({ name, count: counts?.count ?? 0, approved: counts?.approved ?? 0 });
  }
  for (const { topics } of result.values()) topics.sort((a, b) => a.count - b.count);
  return [...result.values()];
}

export function createHistory(db) {
  const papers = new Map(), editions = new Map(), pairs = new Map(), topics = new Map();
  let tagged = 0, together = 0;
  function edition(id) {
    if (!editions.has(id)) editions.set(id, new Map());
    return editions.get(id);
  }
  function add({ paper, names, tags }) {
    const key = paper ?? null;
    if (!papers.has(key)) papers.set(key, { count: 0, tagged: 0, counts: new Map() });
    const row = papers.get(key);
    row.count++;
    for (const tag of tags) if (tag.edition != null) edition(tag.edition);
    if (!names.length) return;
    tagged++;
    row.tagged++;
    for (const name of names) {
      increment(row.counts, name);
      if (!topics.has(name)) topics.set(name, { name, count: 0, papers: 0, sum: 0, squares: 0, min: 1, max: 0 });
      topics.get(name).count++;
    }
    if (names.length > 1) {
      together++;
      const sorted = [...names].sort();
      sorted.forEach((a, i) => {
        if (!i) return;
        if (!pairs.has(a)) pairs.set(a, new Map());
        for (let j = 0; j < i; j++) increment(pairs.get(a), sorted[j]);
      });
    }
    // Multiple parts can support a single topic. Count the question just
    // once, as approved if at least one of its main tags there is approved.
    const seen = new Map();
    for (const tag of tags) {
      if (tag.edition == null || !names.includes(tag.topic)) continue;
      const group = editions.get(tag.edition);
      if (!group.has(tag.topic)) group.set(tag.topic, { count: 0, approved: 0 });
      const entry = group.get(tag.topic);
      seen.set(entry, seen.get(entry) || tag.state === "approved");
    }
    for (const [entry, approved] of seen) { entry.count++; if (approved) entry.approved++; }
  }

  function finish() {
    const ids = [...papers.keys()].filter(id => id != null);
    for (let start = 0; start < ids.length; start += 1000) {
      for (const [id, year, series, ed] of rows(db, `
        SELECT p.id, p.exam_year, p.series_code, e.edition_id
        FROM json_each(?) w CROSS JOIN paper p ON p.id=w.value
        LEFT JOIN paper_entry e ON e.paper_id=p.id`, ids.slice(start, start + 1000))) {
        const row = papers.get(id);
        if (ed != null) edition(ed);
        if (year > 0) {
          row.year = year;
          if (season.has(series)) row.date = year * 10 + season.get(series);
        }
      }
    }
    const years = new Map(), sessions = new Map();
    let sampled = 0, undated = 0, noYear = 0;
    for (const [id, row] of papers) {
      if (id != null && row.tagged) sampled++;
      if (row.date) increment(sessions, row.date);
      else if (id != null) undated++;
      if (!row.year) noYear += row.count;
      else {
        if (!years.has(row.year)) years.set(row.year, { year: row.year, papers: 0, count: 0, tagged: 0, counts: new Map() });
        const annual = years.get(row.year);
        annual.papers++;
        annual.count += row.count;
        annual.tagged += row.tagged;
      }
      for (const [name, n] of row.counts) {
        const topic = topics.get(name);
        if (row.year) increment(years.get(row.year).counts, name, n);
        if (row.date) topic.last = Math.max(topic.last ?? 0, row.date);
        else topic.unknown = true;
        if (id == null) continue;
        const share = n / row.tagged;
        topic.papers++;
        topic.sum += share;
        topic.squares += share ** 2;
        topic.min = Math.min(topic.min, share);
        topic.max = Math.max(topic.max, share);
      }
    }
    const later = new Map();
    let after = 0;
    for (const date of [...sessions.keys()].sort((a, b) => b - a)) {
      later.set(date, after);
      after += sessions.get(date);
    }
    const ranked = [...topics.values()].map(({ sum, squares, ...topic }) => ({
      ...topic, since: topic.unknown ? null : later.get(topic.last),
      min: topic.papers < sampled ? 0 : topic.min,
      mean: sampled ? sum / sampled : null,
      deviation: sampled > 1 ? Math.sqrt(Math.max(0, squares - sum ** 2 / sampled) / (sampled - 1)) : null,
    })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    const combinations = [];
    for (const [a, counts] of pairs) for (const [b, count] of counts) combinations.push({ a, b, count });
    combinations.sort((a, b) => b.count - a.count || a.a.localeCompare(b.a) || a.b.localeCompare(b.b));
    return {
      tagged, together, sampled, undated, noYear, noPaper: papers.get(null)?.count ?? 0, papers: ids.length,
      pairCount: combinations.length, pairs: combinations.slice(0, 100), topics: ranked, editions: coverage(db, editions),
      years: [...years.values()].sort((a, b) => b.year - a.year).map(row => ({ ...row, counts: Object.fromEntries(row.counts) })),
    };
  }
  // Reuse the paper groups already needed for topic history. No second
  // paper list or question-level results are retained for the research suite.
  function recordTasks(id, types) {
    if (id == null) return;
    const row = papers.get(id);
    row.tasks ??= new Set();
    for (const type of types) row.tasks.add(type);
  }
  function taskPapers() {
    const counts = {};
    let total = 0, both = 0;
    for (const { tasks } of papers.values()) if (tasks) {
      total++;
      for (const type of tasks) counts[type] = (counts[type] ?? 0) + 1;
      if (tasks.has("plot") && tasks.has("draw")) both++;
    }
    return { total, both, counts };
  }
  return { add, finish, recordTasks, taskPapers };
}
