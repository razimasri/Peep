// Private QP subset of importers/maintenance.py: validate_replacement and
// reuse_record. Review candidates alone never authorize activation.
import { rows } from "./records.js";
import { verifiedPipeline, versions } from "./versions.js";

function hold(message) {
  const error = new Error(message);
  error.name = "RevisionHeld";
  throw error;
}

export function revisionTarget(db, hash, filename) {
  const matches = rows(db, `SELECT d.id,d.original_filename,pd.paper_id
    FROM local_file f JOIN document d ON d.file_id=f.id
    JOIN paper_document pd ON pd.document_id=d.id
    WHERE f.sha256=? AND d.kind='question_paper'`, [hash]);
  if (matches.length !== 1 || matches[0].original_filename !== filename)
    hold("Expected one previously extracted question paper with the same original.");
  const { id: documentId, paper_id: paperId } = matches[0];
  if (rows(db, `SELECT 1 FROM paper_document pd JOIN document d ON d.id=pd.document_id
    WHERE pd.paper_id=? AND d.kind='question_paper' AND d.id<>? LIMIT 1`, [paperId, documentId]).length)
    hold("Competing question-paper originals require review.");
  const questions = rows(db, `SELECT q.id,q.source_key,q.printed_label,q.origin,q.active_revision_id,
    r.id AS previous,r.revision_number,r.review_state,er.document_id,er.state
    FROM question q LEFT JOIN question_revision r ON r.id=(
      SELECT id FROM question_revision WHERE question_id=q.id ORDER BY revision_number DESC LIMIT 1)
    LEFT JOIN extraction_run er ON er.id=r.extraction_run_id WHERE q.paper_id=?`, [paperId]);
  if (questions.some(q => q.origin !== "paper" || q.review_state !== "draft"))
    hold("Only existing draft paper questions can be reconciled.");
  if (!questions.length || questions.some(q => q.document_id !== documentId ||
      !["succeeded", "needs_review"].includes(q.state) ||
      (q.active_revision_id != null && q.active_revision_id !== q.previous)))
    hold("Missing, competing or pinned question revisions require review.");

  // Check all history, not just the draft selected for display.
  if (rows(db, `SELECT 1 FROM question q JOIN question_revision r ON r.question_id=q.id
    LEFT JOIN question_part p ON p.revision_id=r.id WHERE q.paper_id=? AND (
      r.review_state NOT IN ('draft','superseded') OR r.derivation_run_id IS NOT NULL OR
      r.extraction_run_id IS NULL OR EXISTS (SELECT 1 FROM mark_scheme WHERE authored_revision_id=r.id) OR
      EXISTS (SELECT 1 FROM part_syllabus_tag WHERE part_id=p.id) OR
      EXISTS (SELECT 1 FROM exemplar_target WHERE part_id=p.id) OR
      EXISTS (SELECT 1 FROM derivation_input WHERE part_id=p.id) OR
      EXISTS (SELECT 1 FROM part_mark_entry WHERE part_id=p.id AND review_state='approved'))
    LIMIT 1`, [paperId]).length)
    hold("Protected revision, annotation or approved scheme mapping requires review.");
  return { documentId, paperId, questions };
}

// Called only with a freshly prepared worker result and the locked, hash-
// matched baseline. This checks policy, never authorizes caller-supplied bytes.
export function checkRevisionActivation(SQL, baseline, candidate, source) {
  return checkRevisionImage(SQL, baseline, candidate, source, false);
}

// Read-only verification of the actual exported bytes, not a save permit.
export function checkActivatedRevision(SQL, baseline, candidate, source) {
  return checkRevisionImage(SQL, baseline, candidate, source, true);
}

// Only the explicit user-reviewed replacement path permits needs_review.
// Its extraction state remains truthful; automatic activation is unchanged.
export function checkReviewedRevision(SQL, baseline, candidate, source, activated = false) {
  return checkRevisionImage(SQL, baseline, candidate, source, activated, true);
}

function revisionHistory(db, target, excludedRun) {
  const revisions = rows(db, `SELECT r.* FROM question_revision r JOIN question q ON q.id=r.question_id
    WHERE q.paper_id=? AND r.extraction_run_id IS NOT ? ORDER BY r.id`, [target.paperId, excludedRun]);
  const runs = rows(db, "SELECT * FROM extraction_run WHERE document_id=? AND id IS NOT ? ORDER BY id",
    [target.documentId, excludedRun]);
  return JSON.stringify([revisions, runs]);
}

function checkRevisionImage(SQL, baseline, candidate, source, activated, reviewed = false) {
  if (candidate.status !== (activated ? "private_revision_activated" : "revision_candidate") ||
      candidate.publication?.eligible !== false)
    hold("Unexpected revision candidate phase.");
  const proof = candidate.verification;
  const current = new SQL.Database(new Uint8Array(baseline));
  let target, history;
  try {
    current.run("PRAGMA trusted_schema=OFF; PRAGMA query_only=ON");
    target = revisionTarget(current, source.sha256, source.name);
    if (target.documentId !== source.id || candidate.documentId !== source.id ||
        !rows(current, `SELECT 1 FROM document d JOIN local_file f ON d.file_id=f.id
          WHERE d.id=? AND f.relative_path=? AND f.byte_count=?`, [source.id, source.path, source.size]).length ||
        rows(current, "SELECT 1 FROM extraction_run WHERE id=?", [proof.runId]).length)
      hold("Original or extraction history changed.");
    // finish_replacement also realigns schemes. Until that is ported, neither
    // linked scheme documents nor existing links to historical parts are safe.
    if (rows(current, `SELECT 1 FROM paper_document pd JOIN document d ON d.id=pd.document_id
        WHERE pd.paper_id=? AND d.kind='mark_scheme'
      UNION ALL SELECT 1 FROM mark_scheme_alignment WHERE paper_id=?
      UNION ALL SELECT 1 FROM part_mark_entry pm JOIN question_part p ON p.id=pm.part_id
        JOIN question_revision r ON r.id=p.revision_id JOIN question q ON q.id=r.question_id
        WHERE q.paper_id=? LIMIT 1`, [target.paperId, target.paperId, target.paperId]).length)
      hold("Linked scheme work requires alignment support before activation.");
    if (activated) history = revisionHistory(current, target, null);
  } finally { current.close(); }

  const proposed = new SQL.Database(candidate.image);
  try {
    proposed.run("PRAGMA trusted_schema=OFF; PRAGMA query_only=ON");
    const [run] = rows(proposed, "SELECT * FROM extraction_run WHERE id=? AND document_id=?",
      [proof.runId, source.id]);
    if (!run || run.state !== candidate.extractionStatus || !run.profile_key || run.profile_key !== proof.profile ||
        run.profile_version !== "1" || run.importer_version !== "1" ||
        proof.provider !== "mupdf-" + versions().dependencies["MuPDF.js"] ||
        !proof.pipeline || verifiedPipeline(run, proof.provider) !== proof.pipeline)
      hold("Replacement run or provenance does not match the candidate.");

    const next = rows(proposed, `SELECT q.id,q.paper_id,q.origin,q.source_key,q.printed_label,q.active_revision_id,
        r.id AS revision,r.revision_number,r.review_state,r.derivation_run_id
      FROM question_revision r JOIN question q ON q.id=r.question_id
      WHERE r.extraction_run_id=?`, [run.id]);
    const mappings = new Map(proof.revisions.map(m => [m.questionId, m]));
    const byQuestion = new Map(next.map(r => [r.id, r]));
    const count = target.questions.length;
    if (proof.questionCount !== count || proof.revisions.length !== count || next.length !== count ||
        target.questions.some(q => {
          const link = mappings.get(q.id), row = byQuestion.get(q.id);
          return !link || !row || link.previousRevisionId !== q.previous ||
            row.paper_id !== target.paperId || row.origin !== q.origin ||
            row.active_revision_id !== (activated ? row.revision : q.previous) ||
            row.revision !== link.candidateRevisionId ||
            row.revision_number !== q.revision_number + 1 || row.review_state !== "draft" ||
            row.derivation_run_id !== null || row.source_key !== q.source_key ||
            row.printed_label !== q.printed_label;
        })) hold("Active question revisions or proposed mappings changed.");
    if (run.state !== "succeeded" && !(reviewed && run.state === "needs_review"))
      hold("Replacement requires extraction review; previous content kept.");
    if (activated) {
      const active = revisionTarget(proposed, source.sha256, source.name);
      if (active.documentId !== target.documentId || active.paperId !== target.paperId ||
          active.questions.length !== count || revisionHistory(proposed, target, run.id) !== history)
        hold("Activated paper or prior revision history changed.");
    }
    return target;
  } finally { proposed.close(); }
}

export function reconcile(db, target, records) {
  const { documentId, paperId, questions } = target;
  const [paper] = records.paper, [entry] = records.paper_entry;
  const [edition] = records.syllabus_edition, [syllabus] = records.syllabus;
  const [format] = records.assessment_format;
  const placements = rows(db, `SELECT p.maximum_marks,pe.*,se.syllabus_id,se.first_exam_year,
      se.last_exam_year,se.publication_version,s.awarding_body,s.code,a.format_key,a.format_revision
    FROM paper p JOIN paper_entry pe ON pe.paper_id=p.id
    JOIN syllabus_edition se ON se.id=pe.edition_id JOIN syllabus s ON s.id=se.syllabus_id
    JOIN assessment_format a ON a.id=pe.assessment_format_id WHERE p.id=?`, [paperId]);
  const old = placements[0];
  const same = (a, b, keys) => keys.every(key => a[key] === b[key]);
  if (placements.length !== 1 || records.paper.length !== 1 || records.paper_document.length !== 1 ||
      !same(old, entry, ["exam_year", "series_code", "component_code", "variant_code", "tier"]) ||
      !same(old, syllabus, ["awarding_body", "code"]) ||
      !same(old, format, ["format_key", "format_revision"]) ||
      !same(old, edition, ["first_exam_year", "last_exam_year"]) ||
      (old.publication_version !== edition.publication_version &&
        ![old.publication_version, edition.publication_version].every(v => ["1", "unverified"].includes(v))) ||
      (old.maximum_marks != null && paper.maximum_marks != null && old.maximum_marks !== paper.maximum_marks))
    hold("Paper placement, edition, format or marks changed.");
  const pages = rows(db, "SELECT * FROM document_page WHERE document_id=? ORDER BY page_index", [documentId]);
  if (pages.length !== records.document_page.length || pages.some((page, i) =>
    !same(page, records.document_page[i], ["page_index", "printed_label", "width_pt", "height_pt", "rotation"])))
    hold("Document page geometry changed.");
  const covers = rows(db, "SELECT * FROM document_cover_code WHERE document_id=?", [documentId]);
  if (covers.length !== records.document_cover_code.length ||
      covers.some(c => !records.document_cover_code.some(n => n.printed_code === c.printed_code)))
    hold("Document cover codes changed.");
  // Resources belong to the paper, not a revision. Reuse exact matches only.
  const resources = rows(db, "SELECT * FROM paper_resource WHERE paper_id=?", [paperId]);
  const resourceIds = new Map();
  if (resources.length !== records.paper_resource.length) hold("Shared paper resources changed.");
  const regions = new Map(records.source_region.map(r => [r.id, r]));
  for (const resource of records.paper_resource) {
    const links = records.resource_source.filter(link => link.resource_id === resource.id);
    const matches = resources.filter(oldResource => {
      if (!same(oldResource, resource, ["kind", "title", "plain_text"])) return false;
      const stored = rows(db, `SELECT rs.position,s.* FROM resource_source rs
        JOIN source_region s ON s.id=rs.region_id WHERE rs.resource_id=?`, [oldResource.id]);
      return links.length && stored.length === links.length && stored.every(s =>
        s.document_id === documentId && links.some(link => link.position === s.position &&
          same(s, regions.get(link.region_id), ["page_index", "x0", "y0", "x1", "y1"])));
    });
    if (matches.length !== 1 || [...resourceIds.values()].includes(matches[0].id))
      hold("Shared resource identity or source geometry changed.");
    resourceIds.set(resource.id, matches[0].id);
  }

  const byKey = new Map(questions.map(q => [q.source_key, q]));
  const mapped = new Map();
  if (questions.length !== records.question.length || records.question_revision.length !== questions.length ||
      !records.content_block.length) hold("Question split, merge or empty capture requires review.");
  for (const q of records.question) {
    const prior = byKey.get(q.source_key);
    if (!prior || !same(prior, q, ["printed_label", "origin"])) hold("Question identity changed.");
    const revision = records.question_revision.find(r => r.question_id === q.id);
    if (!revision) hold("Missing question revision.");
    const parts = rows(db, `SELECT p.part_path,p.printed_label,parent.part_path AS parent
      FROM question_part p LEFT JOIN question_part parent ON parent.id=p.parent_id WHERE p.revision_id=?`,
      [prior.previous]);
    const incoming = records.question_part.filter(p => p.revision_id === revision.id);
    const paths = new Map(incoming.map(p => [p.id, p.part_path]));
    if (!parts.length || parts.length !== incoming.length || parts.some(p => !incoming.some(n =>
      same(p, n, ["part_path", "printed_label"]) && p.parent === (n.parent_id == null ? null : paths.get(n.parent_id)))))
      hold("Question part split, merge or hierarchy change requires review.");
    const choices = rows(db, `SELECT p.part_path,c.label,c.position FROM question_choice c
      JOIN question_part p ON p.id=c.part_id WHERE p.revision_id=?`, [prior.previous]);
    const proposed = records.question_choice.filter(c => paths.has(c.part_id));
    if (choices.length !== proposed.length || choices.some(c => !proposed.some(n =>
      c.part_path === paths.get(n.part_id) && same(c, n, ["label", "position"]))))
      hold("Choice identities changed; explicit review required.");
    mapped.set(q.id, prior.id);
  }
  // The browser otherwise falls back to the newest draft when active is NULL.
  for (const q of questions) {
    if (q.active_revision_id == null)
      db.run("UPDATE question SET active_revision_id=? WHERE id=?", [q.previous, q.id]);
  }
  return new Map([
    ["document", new Map([[records.document[0].id, documentId]])],
    ["paper", new Map([[paper.id, paperId]])], ["question", mapped],
    ["paper_resource", resourceIds], ["resource_source", new Map()],
    ...["document_page", "document_cover_code", "syllabus", "syllabus_edition",
      "assessment_format", "paper_entry", "paper_document"].map(table => [table, new Map()]),
  ]);
}
