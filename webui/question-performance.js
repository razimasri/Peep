// How candidates did on questions, as examiner reports say it: the rows of
// question_performance. Used by the library worker only.
const rows = (db, sql, params) => db.exec(sql, params)[0]?.values ?? [];
const TABLE = "question_performance";
const saved = (db) => rows(db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?", [TABLE]).length > 0;

// Of the questions these revisions belong to: revision → [{ document, path, measure,
// rating, option, percent, bound, quote, by }], a person's before a report's.
export function performanceOf(db, revisions) {
  const found = new Map();
  if (!saved(db)) return found;
  for (const [revision, document, path, measure, rating, option, percent, bound, quote, by] of rows(db, `SELECT r.id, p.document_id, p.part_path, p.measure, p.rating,
      p.option_label, p.percent, p.bound, p.quote, d.producer_kind FROM question_revision r JOIN ${TABLE} p ON p.question_id=r.question_id
      JOIN derivation_run d ON d.id=p.derivation_run_id WHERE r.id IN (SELECT value FROM json_each(?))
      ORDER BY d.producer_kind='human' DESC, d.producer_kind='rule' DESC, p.id`, [JSON.stringify(revisions)])) {
    if (!found.has(revision)) found.set(revision, []);
    found.get(revision).push({ document, path, measure, rating, option, percent, bound, quote, by });
  }
  return found;
}

// What is saved from one report, by the paper's label in it.
export function reportPerformance(db, document) {
  if (!saved(db)) return [];
  return rows(db, `SELECT DISTINCT p.report_label, q.source_key, p.part_path, p.measure, p.rating, p.option_label, p.percent, p.bound, p.quote, d.producer_kind, d.model_ref, q.id
    FROM ${TABLE} p JOIN question q ON q.id=p.question_id JOIN derivation_run d ON d.id=p.derivation_run_id
    WHERE p.document_id=? ORDER BY p.report_label, q.id, p.part_path, p.id`, [document])
    .map(([label, question, path, measure, rating, option, percent, bound, quote, by, model, id]) => ({ label, question, path, measure, rating, option, percent, bound, quote, by, model, id }));
}

// The saved questions of the paper a report calls "42", for every syllabus the
// report is for. A label without a variant names a paper only where the series
// has one: which of several it speaks of cannot be known.
function questionsOf(db, document) {
  const papers = rows(db, `SELECT DISTINCT pe.paper_id, pe.component_code, coalesce(pe.variant_code,'') FROM document_identity i
    JOIN syllabus s ON s.awarding_body=i.awarding_body AND s.code=i.syllabus_code JOIN syllabus_edition e ON e.syllabus_id=s.id
    JOIN paper_entry pe ON pe.edition_id=e.id AND pe.exam_year=i.exam_year AND pe.series_code=i.series_code
    WHERE i.document_id=? AND pe.language IN ('','en')`, [document]);
  return (label) => {
    const exact = papers.filter(([, component, variant]) => component + variant === label);
    const chosen = new Set((exact.length ? exact : papers.filter(([, component]) => component === label)).map(([paper]) => paper));
    if (chosen.size !== 1) return new Map();
    return new Map(rows(db, "SELECT source_key, id FROM question WHERE paper_id=? AND origin='paper'", [...chosen]));
  };
}

// findings: report-difficulty.js statedDifficulty's, each with the label of its
// paper. A rule's findings replace what it saved before for those papers; an
// AI's fill in what no rule or person has said. A person's always stand.
export function savePerformance(db, { document, labels, findings, run }) {
  const find = questionsOf(db, document), papers = new Map(labels.map(label => [label, find(label)]));
  if (run.kind === "rule")
    for (const label of labels) db.run(`DELETE FROM ${TABLE} WHERE document_id=? AND report_label=?
      AND derivation_run_id IN (SELECT id FROM derivation_run WHERE producer_kind='rule')`, [document, label]);
  let id, kept = 0, unmatched = 0;
  for (const finding of findings) {
    const question = papers.get(finding.label)?.get(finding.question);
    if (question == null) { unmatched++; continue; }
    const place = [question, finding.path, document, finding.measure, finding.option ?? ""];
    const at = `question_id=? AND part_path=? AND document_id=? AND measure=? AND option_label=?`;
    if (run.kind === "rule") db.run(`DELETE FROM ${TABLE} WHERE ${at} AND derivation_run_id IN (SELECT id FROM derivation_run WHERE producer_kind='ai')`, place);
    if (rows(db, `SELECT 1 FROM ${TABLE} WHERE ${at}`, place).length) continue;
    if (id == null) {
      db.run(`INSERT INTO derivation_run (purpose, producer_kind, producer_ref, model_ref, prompt_sha256, configuration_json, created_at) VALUES ('report-difficulty',?,?,?,?,?,?)`,
        [run.kind, run.producer, run.model ?? null, run.prompt ?? null, JSON.stringify(run.configuration ?? {}), run.at]);
      id = rows(db, "SELECT last_insert_rowid()")[0][0];
    }
    db.run(`INSERT INTO ${TABLE} (question_id, part_path, document_id, report_label, page, measure, rating, option_label, percent, bound, quote, derivation_run_id)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, [question, finding.path, document, finding.label, finding.page ?? null, finding.measure, finding.rating ?? null,
      finding.option ?? "", finding.percent ?? null, finding.bound ?? "exact", finding.quote, id]);
    kept++;
  }
  return { kept, unmatched };
}
