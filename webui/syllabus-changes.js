// What changed between an edition of a syllabus and the edition it follows,
// read from the links between their points (syllabus_crosswalk): nothing about
// a change is stored. An edition follows those the library records for it
// (syllabus_lineage: a renamed, split or merged subject), or else the edition of
// its own syllabus examined before it. Pure: no DOM; the database is passed in.
const rows = (db, sql, params) => db.exec(sql, params)[0]?.values ?? [];

// The editions one edition follows, as [{ edition, stated }]: stated is true
// where the library records it, false for the syllabus's own previous edition.
export function editionParents(db, edition) {
  const stated = rows(db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='syllabus_lineage'").length
    ? rows(db, "SELECT parent_edition_id FROM syllabus_lineage WHERE edition_id=? AND review_state<>'rejected'", [edition]) : [];
  if (stated.length) return stated.map(([id]) => ({ edition: id, stated: true }));
  return rows(db, `SELECT p.edition_id FROM syllabus_edition e JOIN syllabus_edition_span s ON s.edition_id=e.id
    JOIN syllabus_edition o ON o.syllabus_id=e.syllabus_id JOIN syllabus_edition_span p ON p.edition_id=o.id
    WHERE e.id=? AND p.first_exam_year < s.first_exam_year ORDER BY p.first_exam_year DESC LIMIT 1`, [edition])
    .map(([id]) => ({ edition: id, stated: false }));
}

// The points of an edition that a reading still has, with their words and levels.
function points(db, edition) {
  return new Map(rows(db, `SELECT n.id, n.node_key, n.kind, n.title, coalesce(n.outcome_text, ''),
      (SELECT group_concat(c.set_key, ' ') FROM (SELECT set_key FROM syllabus_node_content_set x JOIN syllabus_content_set c ON c.id=x.content_set_id
        WHERE x.node_id=n.id ORDER BY set_key) c)
    FROM syllabus_node n JOIN syllabus_edition_span sp ON sp.edition_id=n.edition_id LEFT JOIN syllabus_node_detail d ON d.node_id=n.id
    WHERE n.edition_id=? AND coalesce(d.batch_id >= sp.batch_id, 1) ORDER BY n.position, n.id`, [edition])
    .map(([id, address, kind, title, words, level]) => [id, { id, address, kind, title, level: level ?? "",
      words: `${title}\n${words.startsWith(title) ? words : `${title} ${words}`}`.replace(/\s+/g, " ").trim() }]));
}

// Each point of an edition against the edition it follows (parent), as
// { address, title, change, from: [{ address, relation }] }, where change is
// "same", "level" (the same words at another level), "reworded" (linked, other
// words) or "new" (no live link); then the parent's points nothing is linked
// to, as change "dropped". Links a person rejected do not count.
export function editionChanges(db, edition, parent) {
  const now = points(db, edition), before = points(db, parent), linked = new Map(), kept = new Set();
  for (const [source, target, relation] of rows(db, `SELECT c.source_node_id, c.target_node_id, c.relation FROM syllabus_crosswalk c
      JOIN syllabus_node a ON a.id=c.source_node_id JOIN syllabus_node b ON b.id=c.target_node_id
      WHERE c.review_state IN ('proposed', 'approved') AND ((a.edition_id=?1 AND b.edition_id=?2) OR (a.edition_id=?2 AND b.edition_id=?1))`, [edition, parent])) {
    const [mine, theirs] = now.has(source) ? [source, target] : [target, source];
    if (!now.has(mine) || !before.has(theirs)) continue;
    linked.set(mine, [...(linked.get(mine) ?? []), { point: before.get(theirs), relation }]);
    kept.add(theirs);
  }
  const changes = [...now.values()].map((point) => {
    const from = linked.get(point.id) ?? [], twin = from.find((link) => link.point.words === point.words);
    const change = !from.length ? "new" : !twin ? "reworded" : twin.point.level === point.level ? "same" : "level";
    return { address: point.address, title: point.title, change, from: from.map((link) => ({ address: link.point.address, relation: link.relation })) };
  });
  for (const point of before.values()) if (!kept.has(point.id)) changes.push({ address: point.address, title: point.title, change: "dropped", from: [] });
  return changes;
}
