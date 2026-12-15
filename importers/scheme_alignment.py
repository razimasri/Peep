"""QP-led associations and immutable validation history; no document is corrected.

Call explicitly during ingestion/revision activation. This is not a maintenance
worker. Proposed links are distinct from reviewed/approved relationships.
"""
import hashlib
import json

from .extraction_versions import snapshot


def question_structure(conn, paper):
    rows = conn.execute("""SELECT p.id, q.printed_label, p.part_path, p.maximum_marks,
        p.parent_id, r.id, r.extraction_run_id, er.components_json, er.state, er.diagnostics_json
        FROM question q JOIN question_revision r ON r.id=coalesce(q.active_revision_id,
          (SELECT id FROM question_revision WHERE question_id=q.id AND review_state IN ('approved', 'draft')
           ORDER BY review_state='approved' DESC, revision_number DESC LIMIT 1))
        JOIN question_part p ON p.revision_id=r.id
        LEFT JOIN extraction_run er ON er.id=r.extraction_run_id
        WHERE q.paper_id=? ORDER BY q.id,p.position,p.id""", (paper,))
    return [{"id": row[0], "label": row[1] + "".join(f"({t})" for t in row[2].split("/") if t),
             "maximum_marks": row[3], "parent_id": row[4], "revision_id": row[5],
             "extraction_run_id": row[6], "components": json.loads(row[7] or "{}"),
             "run_state": row[8], "diagnostics": json.loads(row[9] or "[]")} for row in rows]


def ensure_alignment_schema(conn):
    conn.execute("""CREATE TABLE IF NOT EXISTS mark_scheme_alignment (
        id INTEGER PRIMARY KEY,
        scheme_id INTEGER NOT NULL REFERENCES mark_scheme(id),
        paper_id INTEGER REFERENCES paper(id),
        input_signature TEXT NOT NULL,
        inputs_json TEXT NOT NULL CHECK(json_valid(inputs_json)),
        components_json TEXT NOT NULL CHECK(json_valid(components_json)),
        state TEXT NOT NULL CHECK(state IN ('pending','proposed','needs_review','stale')),
        result_json TEXT NOT NULL CHECK(json_valid(result_json))
    ) STRICT""")


def align_scheme(conn, scheme, paper=None):
    ensure_alignment_schema(conn)
    structure = question_structure(conn, paper) if paper is not None else []
    by_label = {p["label"]: p for p in structure}
    entries = conn.execute("SELECT id,printed_label,maximum_marks,rules_json FROM mark_entry WHERE scheme_id=? ORDER BY position", (scheme,)).fetchall()
    capture = conn.execute("SELECT er.id,er.components_json FROM mark_scheme ms JOIN extraction_run er ON er.id=ms.extraction_run_id WHERE ms.id=?", (scheme,)).fetchone()
    inputs = {"question_parts": structure, "scheme_run_id": capture[0], "scheme_components": json.loads(capture[1]),
              "entries": entries, "paper_id": paper}
    signature = hashlib.sha256(json.dumps(inputs, sort_keys=True).encode()).hexdigest()
    provenance = snapshot("scheme_alignment")
    capture_components = json.loads(capture[1])
    # Record the versions that actually produced the inputs, even when the
    # alignment algorithm is newer. Never upgrade a reused extraction's claim.
    for name, component in capture_components.items():
        if name in provenance and name != "scheme_alignment":
            provenance[name] = component
    qp_versions = {p["components"].get("written_layout", {}).get("version") for p in structure}
    qp_layout = next(iter(qp_versions)) if len(qp_versions) == 1 else None
    provenance["scheme_alignment"]["inputs"] = {
        "written_scheme": capture_components.get("written_scheme", {}).get("version"),
        "written_layout": qp_layout}
    components = json.dumps(provenance, sort_keys=True)
    previous = conn.execute("SELECT id,input_signature,components_json FROM mark_scheme_alignment WHERE scheme_id=? AND state<>'stale' ORDER BY id DESC LIMIT 1", (scheme,)).fetchone()
    if previous and previous[1] == signature and previous[2] == components:
        return previous[0]
    # Preserve approval history. Only unreviewed links proposed by this aligner
    # may be withdrawn; approved links are retained and explicitly diagnosed.
    old = conn.execute("SELECT result_json FROM mark_scheme_alignment WHERE scheme_id=? AND state<>'stale'", (scheme,)).fetchall()
    issues, links = [], []
    for run in sorted({p["extraction_run_id"] for p in structure if p["run_state"] != "succeeded"}, key=lambda r: r or -1):
        issues.append({"kind": "question_paper_extraction_requires_review", "extraction_run_id": run,
                       "diagnostics": next(p["diagnostics"] for p in structure if p["extraction_run_id"] == run)})
    for (result,) in old:
        for link in json.loads(result).get("links", []):
            approved = conn.execute("SELECT review_state FROM part_mark_entry WHERE part_id=? AND entry_id=?", (link["part_id"], link["entry_id"])).fetchone()
            if approved and approved[0] == "approved":
                issues.append({"kind": "approved_mapping_requires_revalidation", **link})
            conn.execute("DELETE FROM part_mark_entry WHERE part_id=? AND entry_id=? AND review_state='proposed'", (link["part_id"], link["entry_id"]))
    conn.execute("UPDATE mark_scheme_alignment SET state='stale' WHERE scheme_id=? AND state<>'stale'", (scheme,))
    covered = set()
    for entry_id, label, maximum, raw_rules in entries:
        if not structure:
            continue
        part = by_label.get(label)
        if part is None:
            issues.append({"kind": "scheme_label_missing_in_question_paper", "entry_id": entry_id, "label": label})
            continue
        descendants = [p for p in structure if p["label"].startswith(label + "(")]
        scope = "subtree" if descendants else "part"
        link = {"entry_id": entry_id, "part_id": part["id"], "label": label, "scope": scope, "evidence": "exact_printed_identifier"}
        links.append(link)
        covered.update([label, *(p["label"] for p in descendants)])
        conn.execute("INSERT OR IGNORE INTO part_mark_entry(part_id,entry_id,review_state) VALUES(?,?,'proposed')", (part["id"], entry_id))
        if maximum is not None and part["maximum_marks"] is not None and maximum != part["maximum_marks"]:
            issues.append({"kind": "mark_allocation_disagreement", "label": label, "scheme": maximum, "question_paper": part["maximum_marks"]})
        allocations = json.loads(raw_rules).get("printed_allocations", [])
        if len(allocations) > 1 and not any(a["is_cap"] for a in allocations) and part["maximum_marks"] is not None:
            total = sum(a["marks"] for a in allocations)
            if total != part["maximum_marks"]:
                issues.append({"kind": "allocation_total_requires_review", "label": label,
                               "printed_allocation_sum": total, "question_paper": part["maximum_marks"],
                               "reason": "Sum is diagnostic, not an assumed group maximum"})
        if descendants and part["maximum_marks"] is None:
            issues.append({"kind": "group_allocation_scope_unresolved", "label": label,
                           "child_allocations": {p["label"]: p["maximum_marks"] for p in descendants}})
    for part in structure:
        if part["maximum_marks"] is not None and part["label"] not in covered:
            issues.append({"kind": "question_part_missing_scheme_group", "label": part["label"]})
    state = "pending" if not structure else "needs_review" if issues else "proposed"
    result = {"links": links, "issues": issues, "authority": "question_paper", "verification": "inferred_not_verified"}
    return conn.execute("INSERT INTO mark_scheme_alignment(scheme_id,paper_id,input_signature,inputs_json,components_json,state,result_json) VALUES(?,?,?,?,?,?,?)",
                        (scheme, paper, signature, json.dumps(inputs), components, state, json.dumps(result))).lastrowid


def paper_for_metadata(conn, metadata):
    # Tagged page evidence describes the original, not its exam identity. A QP
    # and scheme retain different structure evidence for the same paper.
    def identity(value):
        if isinstance(value.get("metadata"), dict):
            value = value["metadata"]
        return tuple(value.get(k) for k in ("syllabus", "session", "year", "paper", "timezone"))
    expected = identity(metadata)
    matches = {paper for paper, raw in conn.execute("SELECT pd.paper_id,d.metadata_json FROM paper_document pd JOIN document d ON d.id=pd.document_id WHERE d.kind='question_paper'")
               if identity(json.loads(raw)) == expected}
    if len(matches) > 1:
        raise ValueError("Ambiguous question-paper identity; scheme alignment withheld.")
    return next(iter(matches), None)


def align_available(conn):
    """Explicit ingestion hook: pending schemes and new active QP revisions."""
    ensure_alignment_schema(conn)
    for scheme, document, raw in conn.execute("SELECT ms.id,er.document_id,d.metadata_json FROM mark_scheme ms JOIN extraction_run er ON er.id=ms.extraction_run_id JOIN document d ON d.id=er.document_id WHERE json_type(er.components_json,'$.written_scheme') IS NOT NULL").fetchall():
        paper = paper_for_metadata(conn, json.loads(raw))
        if paper is not None:
            conn.execute("INSERT OR IGNORE INTO paper_document(paper_id,document_id) VALUES(?,?)", (paper, document))
        align_scheme(conn, scheme, paper)
