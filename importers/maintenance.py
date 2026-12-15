"""Whiskers planning and safe document-level revision activation.

Platform adapters schedule work; the canonical kernel executes extraction.
"""
from contextlib import closing
from dataclasses import dataclass
import hashlib
import json
import sqlite3
from typing import Protocol
from .extraction_versions import assess, required_components, run_provenance, snapshot

# Publisher behaviour, separate from extraction component provenance. Changing
# this permits one new attempt for replacements rejected by an older activator.
ACTIVATION_REVISION = 4


@dataclass(frozen=True)
class AccessEvent:
    question_id: int
    paper_id: int | None


@dataclass(frozen=True)
class MaintenanceCandidate:
    run_id: int
    pipeline: str
    components: tuple[str, ...]


class MaintenanceWorker(Protocol):
    def observe_access(self, event: AccessEvent) -> None: ...
    def scan_outdated(self, limit: int) -> list[MaintenanceCandidate]: ...
    def run_next(self) -> bool: ...


def inspect_run(conn, run_id, pipeline):
    return MaintenanceCandidate(run_id, pipeline, required_components(run_provenance(conn, run_id), pipeline))


def ensure_job_schema(conn):
    conn.execute("""CREATE TABLE IF NOT EXISTS whiskers_job (
        document_id INTEGER PRIMARY KEY REFERENCES document(id),
        signature TEXT NOT NULL,
        state TEXT NOT NULL CHECK(state IN ('running','failed','succeeded')),
        attempts INTEGER NOT NULL,
        message TEXT NOT NULL DEFAULT ''
    ) STRICT""")


def scan(conn, accessed=None, requested=(), *, only=None):
    """Read-only scan. Rank newest exam years before access and distance.

    Unknown stays unknown. Never sum shared dependency distances or downgrade
    future revisions. Explicit requests include selected PDFs even without a run.
    """
    scope = ""
    params = ()
    if only is not None:
        ids = set(only)
        if not ids:
            return []
        # A scheme cannot run before a stale paper. Include its papers in
        # assessment without forcing a fresh extraction of current papers.
        marks = ",".join("?" for _ in ids)
        papers = conn.execute(f"""SELECT qp.document_id FROM paper_document ms
            JOIN document scheme ON scheme.id=ms.document_id AND scheme.kind='mark_scheme'
            JOIN paper_document qp ON qp.paper_id=ms.paper_id
            JOIN document paper ON paper.id=qp.document_id AND paper.kind='question_paper'
            WHERE ms.document_id IN ({marks})""", tuple(ids))
        ids.update(row[0] for row in papers)
        params = tuple(ids)
        scope = " IN (" + ",".join("?" for _ in params) + ")"
    job_sql = 'SELECT document_id,signature,state,attempts,message FROM whiskers_job'
    if scope:
        job_sql += ' WHERE document_id' + scope
    jobs = {r[0]: r[1:] for r in conn.execute(job_sql, params)} if conn.execute(
        "SELECT 1 FROM sqlite_schema WHERE name='whiskers_job'").fetchone() else {}
    candidates = []
    documents = """SELECT d.id,d.kind,d.original_filename,f.sha256,f.relative_path
        FROM document d JOIN local_file f ON f.id=d.file_id WHERE d.kind IN ('question_paper','mark_scheme') AND f.media_type='application/pdf'"""
    if scope:
        documents += ' AND d.id' + scope
    for doc, kind, name, sha, path in conn.execute(documents + ' ORDER BY d.id', params):
        latest = conn.execute('SELECT id,importer_name,configuration_json FROM extraction_run WHERE document_id=? ORDER BY id DESC LIMIT 1', (doc,)).fetchone()
        manual = doc in requested
        if not latest and not manual:
            continue
        run, importer, configuration = latest or (None, '', '{}')
        provenance = run_provenance(conn, run) if latest else {}
        pipeline = extraction_pipeline(kind, importer, provenance) if latest else None
        states = assess(provenance, pipeline) if pipeline else {}
        stale = [k for k, v in states.items() if v['stale']]
        action = 'extract'
        if not manual and not stale and pipeline == 'written_mark_scheme':
            # Alignment is executable independently: a new QP revision or an
            # aligner revision must not force another scheme PDF capture.
            from .extraction_versions import COMPONENTS
            has_alignment = conn.execute("SELECT 1 FROM sqlite_schema WHERE name='mark_scheme_alignment'").fetchone()
            alignment = conn.execute("""SELECT a.components_json,a.inputs_json FROM mark_scheme_alignment a
                JOIN mark_scheme s ON s.id=a.scheme_id WHERE s.extraction_run_id=? AND a.state<>'stale'
                ORDER BY a.id DESC LIMIT 1""", (run,)).fetchone() if has_alignment else None
            active_revisions = {r[0] for r in conn.execute("""SELECT coalesce(q.active_revision_id,
                (SELECT id FROM question_revision WHERE question_id=q.id ORDER BY revision_number DESC LIMIT 1))
                FROM question q WHERE q.paper_id IN (SELECT paper_id FROM paper_document WHERE document_id=?)""", (doc,))}
            saved_versions = json.loads(alignment[0]) if alignment else {}
            saved_revisions = {p['revision_id'] for p in json.loads(alignment[1]).get('question_parts', [])} if alignment else set()
            if active_revisions and (saved_versions.get('scheme_alignment', {}).get('version') != COMPONENTS['scheme_alignment'].version
                                     or saved_revisions != active_revisions):
                pipeline, action, stale = 'scheme_alignment', 'align', ['scheme_alignment']
                states = assess(saved_versions, pipeline)
        if not stale and not manual:
            continue
        papers = [r[0] for r in conn.execute('SELECT paper_id FROM paper_document WHERE document_id=?', (doc,))]
        exam_year = conn.execute('SELECT max(exam_year) FROM paper WHERE id IN '
            '(SELECT paper_id FROM paper_document WHERE document_id=?)', (doc,)).fetchone()[0] or 0
        if not exam_year and conn.execute("SELECT 1 FROM sqlite_schema WHERE name='document_identity'").fetchone():
            exam_year = conn.execute('SELECT max(exam_year) FROM document_identity WHERE document_id=?', (doc,)).fetchone()[0] or 0
        dependencies = [r[0] for r in conn.execute("""SELECT DISTINCT d.id FROM document d JOIN paper_document pd ON pd.document_id=d.id
            WHERE d.kind='question_paper' AND pd.paper_id IN (SELECT paper_id FROM paper_document WHERE document_id=?)""", (doc,))] if kind == 'mark_scheme' else []
        config = json.loads(configuration)
        options = {k: config[k] for k in ('router_path', 'edition') if k in config}
        if 'edition' not in options:
            editions = conn.execute('''SELECT DISTINCT e.first_exam_year,e.last_exam_year FROM syllabus_edition e
                JOIN paper_entry pe ON pe.edition_id=e.id WHERE pe.paper_id IN
                (SELECT paper_id FROM paper_document WHERE document_id=?)''', (doc,)).fetchall()
            if len(editions) == 1:
                options['edition'] = list(editions[0])
        pipelines = ('mark_scheme', 'written_mark_scheme') if kind == 'mark_scheme' else ('mcq', 'written')
        target = snapshot(pipeline) if pipeline else {key: snapshot(key) for key in pipelines}
        dependency_runs = [(d, conn.execute('SELECT max(id) FROM extraction_run WHERE document_id=?', (d,)).fetchone()[0])
                           for d in dependencies]
        signature = hashlib.sha256(json.dumps([ACTIVATION_REVISION, sha, run, configuration, options, target,
                                               dependency_runs], sort_keys=True).encode()).hexdigest()
        job = jobs.get(doc)
        failure = job[3] if job and job[0] == signature and job[1] == 'failed' else ''
        if job and job[0] == signature and job[1] == 'running' and job[2] >= 2:
            failure = 'Interrupted twice; automatic retries stopped.'
        if manual:
            failure = ''
        if any(v['incompatible'] for v in states.values()):
            failure = 'Stored extraction is newer than this Whiskers build.'
        candidates.append(dict(document_id=doc, run_id=run, kind=kind, name=name, sha256=sha, path=path, action=action,
            pipeline=pipeline, components=stale, signature=signature, dependencies=dependencies, papers=papers,
            distance=max((v['revisions_behind'] or 0 for v in states.values()), default=0),
            unknown=any(v['unknown'] for v in states.values()), failure=failure,
            options=options, exam_year=exam_year, manual=manual))
    accessed = accessed or {}
    def priority(c):
        recency = max([accessed.get(str(c['document_id']), 0), *(accessed.get(str(d), 0) for d in c['dependencies'])])
        return (-c['exam_year'], -recency, -c['distance'], not c['unknown'], c['document_id'])
    candidates.sort(key=priority)
    stale_ids = {c['document_id'] for c in candidates}
    for c in candidates:
        c['blocked'] = any(d in stale_ids for d in c['dependencies'])
    return candidates


def extraction_pipeline(kind, importer, provenance):
    if kind == 'mark_scheme':
        return 'mark_scheme' if 'mcq_scheme' in provenance or 'mcq' in importer else 'written_mark_scheme'
    return 'mcq' if 'mcq_layout' in provenance or 'mcq' in importer else 'written'


def current_candidate(conn, candidate):
    document = candidate['document_id']
    return next((c for c in scan(conn, requested=[document] if candidate.get('manual') else [], only=[document])
                 if c['document_id'] == document), None)


def is_initial_capture(conn, candidate):
    return not candidate['papers'] and (candidate['run_id'] is None or conn.execute(
        'SELECT state FROM extraction_run WHERE id=?', (candidate['run_id'],)).fetchone() == ('failed',))


def plan_image(image, accessed=None, requested=()):
    with closing(sqlite3.connect(':memory:')) as conn:
        conn.deserialize(image)
        return scan(conn, accessed, requested, only=requested or None)


def record_failure(conn, candidate, message='', state='failed'):
    ensure_job_schema(conn)
    current = current_candidate(conn, candidate)
    if not current or current['signature'] != candidate['signature']:
        raise ValueError('Maintenance inputs changed; scan again.')
    old = conn.execute('SELECT signature,attempts FROM whiskers_job WHERE document_id=?', (candidate['document_id'],)).fetchone()
    attempts = old[1] if old and old[0] == candidate['signature'] else 0
    if state == 'interrupted':
        # A deliberate priority preemption is not a crash or a failed attempt.
        conn.execute('DELETE FROM whiskers_job WHERE document_id=? AND signature=? AND state=\'running\'',
                     (candidate['document_id'], candidate['signature']))
        return
    if state == 'running':
        if current['failure'] or current['blocked']:
            raise ValueError('Maintenance job is failed or waiting for its question paper.')
        attempts += 1
    conn.execute('INSERT OR REPLACE INTO whiskers_job VALUES (?,?,?,?,?)',
                 (candidate['document_id'], candidate['signature'], state, attempts, message))


def realign(conn, candidate):
    current = current_candidate(conn, candidate)
    if not current or current['signature'] != candidate['signature'] or current['blocked'] or current['action'] != 'align':
        raise ValueError('Alignment inputs changed; scan again.')
    finish_replacement(conn, candidate, {})


def validate_replacement(conn, candidate, records, prior=None):
    current = current_candidate(conn, candidate)
    if not current or current['signature'] != candidate['signature'] or current['blocked']:
        raise ValueError('Maintenance inputs changed; previous content kept.')
    prior_runs = {r['id'] for r in (prior or {}).get('extraction_run', [])}
    runs = [r for r in records.get('extraction_run', []) if r['id'] not in prior_runs]
    if not runs or any(r['state'] != 'succeeded' for r in runs):
        raise ValueError('Replacement requires extraction review; previous content kept.')
    files = {r['id']: r for r in records['local_file']}
    documents = {r['id']: r for r in records['document']}
    if any(files[documents[r['document_id']]['file_id']]['sha256'] != candidate['sha256'] for r in runs):
        raise ValueError('Replacement source does not match queued original.')
    for run in runs:
        provenance = json.loads(run.get('components_json', '{}'))
        pipeline = current['pipeline'] or extraction_pipeline(current['kind'], run['importer_name'], provenance)
        if required_components(provenance, pipeline):
            raise ValueError('Replacement lacks current component provenance.')
    if candidate['kind'] == 'question_paper':
        if not records.get('question') or not records.get('content_block'):
            raise ValueError('Replacement has no question content.')
        existing = conn.execute("""SELECT q.source_key,q.id,r.review_state,r.derivation_run_id,r.extraction_run_id FROM question q
            LEFT JOIN question_revision r ON r.id=coalesce(q.active_revision_id,(SELECT id FROM question_revision WHERE question_id=q.id ORDER BY revision_number DESC LIMIT 1))
            WHERE q.paper_id IN (SELECT paper_id FROM paper_document WHERE document_id=?)""", (candidate['document_id'],)).fetchall()
        initial = not existing and is_initial_capture(conn, current)
        if not initial and {r[0] for r in existing} != {r['source_key'] for r in records['question']}:
            raise ValueError('Question identities changed; split/merge review required.')
        if any(r[2] != 'draft' or r[3] is not None or r[4] is None for r in existing):
            raise ValueError('Approved or manually authored content requires review.')
        question_ids = {r[1] for r in existing}
        for table in ('part_syllabus_tag', 'exemplar_target', 'derivation_input'):
            if any(q in question_ids for (q,) in conn.execute(f'SELECT r.question_id FROM "{table}" t JOIN question_part p ON p.id=t.part_id JOIN question_revision r ON r.id=p.revision_id')):
                raise ValueError('Question has user annotations; explicit review required.')
        if conn.execute("""SELECT 1 FROM part_mark_entry l JOIN question_part p ON p.id=l.part_id JOIN question_revision r ON r.id=p.revision_id
            JOIN question q ON q.id=r.question_id WHERE l.review_state='approved' AND q.paper_id IN
            (SELECT paper_id FROM paper_document WHERE document_id=?)""", (candidate['document_id'],)).fetchone():
            raise ValueError('Approved scheme mappings require review.')
    if candidate['kind'] == 'mark_scheme' and not records.get('mark_entry'):
        raise ValueError('Replacement has no marking entries.')
    if conn.execute("""SELECT 1 FROM part_mark_entry l JOIN mark_entry e ON e.id=l.entry_id JOIN mark_scheme s ON s.id=e.scheme_id
        JOIN extraction_run er ON er.id=s.extraction_run_id WHERE er.document_id=? AND l.review_state='approved'""", (candidate['document_id'],)).fetchone():
        raise ValueError('Approved scheme mappings require review.')


def reuse_record(conn, table, row, candidate):
    from .library import insert
    if table == 'document':
        doc = conn.execute('SELECT id,kind FROM document WHERE file_id=?', (row['file_id'],)).fetchone()
        if not doc or doc[0] != candidate['document_id'] or doc[1] != row['kind']:
            raise ValueError('Document identity changed.')
        old_metadata = json.loads(conn.execute('SELECT metadata_json FROM document WHERE id=?', (doc[0],)).fetchone()[0])
        conn.execute('UPDATE document SET metadata_json=? WHERE id=?',
                     (json.dumps({**old_metadata, **json.loads(row['metadata_json'])}), doc[0]))
        return doc[0]
    if table == 'paper':
        if len(candidate['papers']) != 1:
            raise ValueError('Ambiguous paper identity; explicit review required.')
        paper = candidate['papers'][0]
        year, series, maximum = conn.execute('SELECT exam_year,series_code,maximum_marks FROM paper WHERE id=?', (paper,)).fetchone()
        if (year, series) != (row['exam_year'], row['series_code']):
            raise ValueError('Paper identity changed.')
        replacement_maximum = row.get('maximum_marks')
        if maximum is not None and replacement_maximum is not None and maximum != replacement_maximum:
            raise ValueError('Paper mark total changed; explicit review required.')
        if maximum is None and replacement_maximum is not None:
            conn.execute('UPDATE paper SET maximum_marks=? WHERE id=?', (replacement_maximum, paper))
        return paper
    if table == 'syllabus_edition':
        editions = conn.execute('''SELECT DISTINCT e.id,e.publication_version FROM syllabus_edition e
            JOIN paper_entry pe ON pe.edition_id=e.id WHERE pe.paper_id IN
            (SELECT paper_id FROM paper_document WHERE document_id=?) AND e.syllabus_id=?
            AND e.first_exam_year=? AND e.last_exam_year=?''',
            (candidate['document_id'], row['syllabus_id'], row['first_exam_year'], row['last_exam_year'])).fetchall()
        if len(editions) != 1:
            raise ValueError('Syllabus edition changed; explicit review required.')
        edition, publication = editions[0]
        # These two values are local importer placeholders, not two published
        # syllabus editions. Keep the stored edition and its unknown provenance.
        if publication != row['publication_version'] and {publication, row['publication_version']} != {'1', 'unverified'}:
            raise ValueError('Syllabus publication changed; explicit review required.')
        return edition
    if table == 'question':
        found = conn.execute('SELECT id,printed_label,origin FROM question WHERE paper_id=? AND source_key=?', (row['paper_id'], row['source_key'])).fetchone()
        if not found or found[1:] != (row['printed_label'], row['origin']):
            raise ValueError('Question identity changed.')
        return found[0]
    if table == 'question_revision':
        row['revision_number'] = conn.execute('SELECT coalesce(max(revision_number),0)+1 FROM question_revision WHERE question_id=?', (row['question_id'],)).fetchone()[0]
        return insert(conn, table, row)
    keys = {'document_page': ('document_id','page_index'), 'document_cover_code': ('document_id','printed_code'),
            'paper_entry': ('edition_id','exam_year','series_code','component_code','variant_code'),
            'paper_document': ('paper_id','document_id'), 'series_document': ('edition_id','exam_year','series_code','document_id')}[table]
    where = ' AND '.join(f'"{k}"=?' for k in keys)
    found = conn.execute(f'SELECT * FROM "{table}" WHERE {where}', tuple(row[k] for k in keys))
    columns = [c[0] for c in found.description]
    old = found.fetchone()
    if old:
        protected = {k: v for k, v in row.items() if k != 'source_region_id'}
        if any(dict(zip(columns, old)).get(k) != v for k,v in protected.items()):
            raise ValueError(f'{table} identity or geometry changed; review required.')
        return None
    if table == 'paper_entry' and conn.execute('SELECT 1 FROM paper_entry WHERE paper_id=? AND component_code=? AND variant_code=?',
                                               (row['paper_id'], row['component_code'], row['variant_code'])).fetchone():
        raise ValueError('Paper placement changed; explicit review required.')
    return insert(conn, table, row)


def finish_replacement(conn, candidate, ids):
    from .scheme_alignment import align_scheme, paper_for_metadata
    if candidate['kind'] == 'question_paper':
        for revision in ids.get('question_revision', {}).values():
            conn.execute('UPDATE question SET active_revision_id=? WHERE id=(SELECT question_id FROM question_revision WHERE id=?)', (revision, revision))
    else:
        conn.execute("""DELETE FROM part_mark_entry WHERE review_state='proposed' AND entry_id IN (
            SELECT e.id FROM mark_entry e JOIN mark_scheme s ON s.id=e.scheme_id JOIN extraction_run er ON er.id=s.extraction_run_id
            WHERE er.document_id=? AND er.id NOT IN (SELECT max(id) FROM extraction_run WHERE document_id=?))""", (candidate['document_id'], candidate['document_id']))
    schemes = conn.execute("""SELECT s.id,d.metadata_json,er.components_json FROM mark_scheme s JOIN extraction_run er ON er.id=s.extraction_run_id
        JOIN document d ON d.id=er.document_id WHERE er.id=(SELECT max(id) FROM extraction_run WHERE document_id=d.id)
        AND d.id IN (SELECT document_id FROM paper_document WHERE paper_id IN (SELECT paper_id FROM paper_document WHERE document_id=?))""", (candidate['document_id'],)).fetchall()
    for scheme in ids.get('mark_scheme', {}).values():
        if all(s[0] != scheme for s in schemes):
            schemes.append(conn.execute('SELECT s.id,d.metadata_json,er.components_json FROM mark_scheme s JOIN extraction_run er ON er.id=s.extraction_run_id JOIN document d ON d.id=er.document_id WHERE s.id=?', (scheme,)).fetchone())
    for scheme, raw, components in schemes:
        if 'mcq_scheme' in json.loads(components):
            # QP-led exact label/choice checks, using existing captured entries.
            for entry, label, answer in conn.execute('SELECT id,printed_label,answer_text FROM mark_entry WHERE scheme_id=?', (scheme,)):
                for part, in conn.execute("""SELECT p.id FROM question q JOIN question_revision r ON r.id=q.active_revision_id JOIN question_part p ON p.revision_id=r.id
                    JOIN question_choice c ON c.part_id=p.id WHERE q.paper_id IN (SELECT paper_id FROM paper_document WHERE document_id=?)
                    AND q.printed_label=? AND p.parent_id IS NULL AND c.label=?""", (candidate['document_id'], label, answer)):
                    conn.execute("INSERT OR IGNORE INTO part_mark_entry VALUES (?,?,'proposed')", (part, entry))
        else:
            metadata = json.loads(raw)
            metadata.pop('pdf_structure', None)
            paper = candidate['papers'][0] if len(candidate['papers']) == 1 else paper_for_metadata(conn, metadata)
            if paper is not None and candidate['kind'] == 'mark_scheme':
                conn.execute('INSERT OR IGNORE INTO paper_document VALUES (?,?)', (paper, candidate['document_id']))
            alignment = align_scheme(conn, scheme, paper)
            if candidate.get('action') != 'align' and scheme in ids.get('mark_scheme', {}).values():
                state = conn.execute('SELECT state FROM mark_scheme_alignment WHERE id=?', (alignment,)).fetchone()[0]
                if state == 'needs_review':
                    raise ValueError('Replacement scheme alignment requires review; previous content kept.')
    ensure_job_schema(conn)
    conn.execute("UPDATE whiskers_job SET state='succeeded',message='' WHERE document_id=? AND signature=?", (candidate['document_id'], candidate['signature']))
