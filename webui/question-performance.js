// Examiner evidence and teacher judgements in question_performance.
const rows = (db, sql, params) => db.exec(sql, params)[0]?.values ?? [];
const TABLE = "question_performance";
const saved = (db) => rows(db, "SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?", [TABLE]).length > 0;

// Of the questions these revisions belong to: revision → [{ document, path, measure,
// rating, option, percent, bound, quote, by }], a person's before a report's.
export function performanceOf(db, revisions) {
  const found = new Map();
  if (!saved(db)) return found;
  for (const [revision, document, path, measure, rating, option, percent, bound, quote, by, teacher] of rows(db, `SELECT r.id, p.document_id, p.part_path, p.measure, p.rating,
      p.option_label, p.percent, p.bound, p.quote, d.producer_kind, d.purpose='teacher-difficulty' FROM question_revision r JOIN ${TABLE} p ON p.question_id=r.question_id
      JOIN derivation_run d ON d.id=p.derivation_run_id WHERE r.id IN (SELECT value FROM json_each(?))
      ORDER BY d.producer_kind='human' DESC, d.producer_kind='rule' DESC, p.id`, [JSON.stringify(revisions)])) {
    if (!found.has(revision)) found.set(revision, []);
    found.get(revision).push({ document, path, measure, rating, option, percent, bound, quote, by, ...(teacher && { teacher: true }) });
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

// The papers an IB report calls "HP1", "BP2 TZ1" or "HP3 AM", or "P1" in a report on
// one level or time zone. Papers set for both levels at once are BP1. A label with
// anything else in it ("P1 self-taught") names a part of a paper, and none here.
function ibPaper(papers, label, part, zone) {
  const [, printed, number, option = "", ownZone] = /^([BHS]?)(P\d[AB]?)(?: ([A-Z]{2}|S\d))?(?: (TZ\d))?$/.exec(label) ?? [];
  if (!number) return new Set();
  const level = printed || (/^[HS]$/.test(part) ? part : ""), wanted = ownZone ?? zone ?? "";
  const variantOf = (variant) => ({ zone: /TZ\d/.exec(variant)?.[0] ?? "", option: variant.replace(/ ?TZ\d/, "").replace("OC", "AO") });
  for (const levels of level === "B" || !level ? ["B", "HS"] : [level, "B"]) {
    const own = papers.map(([paper, component, variant]) => ({ paper, component, ...variantOf(variant) }))
      .filter((each) => levels.includes(each.component[0]) && each.component.slice(1) === number && each.option === option);
    const zoned = own.filter((each) => each.zone === wanted);
    const found = zoned.length ? zoned : own.filter((each) => !each.zone || !wanted);
    if (found.length) return new Set(found.map(({ paper }) => paper));
  }
  return new Set();
}

// The saved questions of the paper a report calls "42", for every syllabus the
// report is for. A label without a variant names a paper only where the series
// has one: which of several it speaks of cannot be known.
function questionsOf(db, document) {
  const papers = rows(db, `SELECT DISTINCT pe.paper_id, pe.component_code, coalesce(pe.variant_code,'') FROM document_identity i
    JOIN syllabus s ON s.awarding_body=i.awarding_body AND s.code=i.syllabus_code JOIN syllabus_edition e ON e.syllabus_id=s.id
    JOIN paper_entry pe ON pe.edition_id=e.id AND pe.exam_year=i.exam_year AND pe.series_code=i.series_code
    WHERE i.document_id=? AND pe.language IN ('','en')`, [document]);
  const [board, part, zone] = rows(db, "SELECT awarding_body, component, variant FROM document_identity WHERE document_id=? LIMIT 1", [document])[0] ?? [];
  const named = board === "IB" ? (label) => ibPaper(papers, label, part, zone) : (label) => {
    const exact = papers.filter(([, component, variant]) => component + variant === label);
    const chosen = new Set((exact.length ? exact : papers.filter(([, component]) => component === label)).map(([paper]) => paper));
    return chosen;
  };
  return (label) => {
    const chosen = named(label);
    if (chosen.size !== 1) return new Map();
    return new Map(rows(db, "SELECT source_key, id FROM question WHERE paper_id=? AND origin='paper'", [...chosen]));
  };
}

// A teacher rates a stable question, not a report. Its source paper anchors
// the judgement so the report's figures and ratings keep their own keys.
function saveTeacherRating(db, { question, revision, original, rating, note, expected }, at) {
  if (![null, "easy", "medium", "hard"].includes(rating) || typeof note !== "string" || note.length > 600)
    throw new Error("Choose a difficulty and keep the reason under 600 characters.");
  const [source] = rows(db, `SELECT d.id FROM question q JOIN question_revision r ON r.question_id=q.id
    JOIN paper_document pd ON pd.paper_id=q.paper_id JOIN document d ON d.id=pd.document_id
    JOIN local_file f ON f.id=d.file_id WHERE q.id=? AND r.id=? AND d.kind='question_paper' AND f.sha256=?`,
    [question, revision, original]);
  if (!source) throw new Error("The source question changed. Reopen it before rating.");
  const [current] = rows(db, `SELECT p.id, p.rating, p.quote FROM ${TABLE} p JOIN derivation_run d ON d.id=p.derivation_run_id
    WHERE p.question_id=? AND d.purpose='teacher-difficulty' AND d.producer_kind='human'`, [question]);
  if ((current?.[1] ?? null) !== (expected?.rating ?? null) || current?.[2] !== expected?.quote)
    throw new Error("The teacher rating changed. Reopen the question before saving.");
  if (current) db.run(`DELETE FROM ${TABLE} WHERE id=?`, [current[0]]);
  if (rating) {
    db.run(`INSERT INTO derivation_run (purpose, producer_kind, producer_ref, created_at)
      VALUES ('teacher-difficulty','human','Teacher',?)`, [at]);
    db.run(`INSERT INTO ${TABLE} (question_id, document_id, report_label, measure, rating, quote, derivation_run_id)
      VALUES (?,?,'','rating',?,?,last_insert_rowid())`, [question, source[0], rating, note.trim() || "Teacher judgement"]);
  }
  return { performance: performanceOf(db, [revision]).get(revision) ?? [] };
}

// findings: report-difficulty.js statedDifficulty's, each with the label of its
// paper. A rule's findings replace what it saved before for those papers; an
// AI's fill in what no rule or person has said. A person's always stand.
export function savePerformance(db, { document, labels, findings, run, teacher }) {
  if (teacher) return saveTeacherRating(db, teacher, run.at);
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
