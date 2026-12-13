from contextlib import closing
import json
from pathlib import Path
import sqlite3
import sys
from tempfile import TemporaryDirectory
import unittest

import pymupdf

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from importers.browser_api import extract_document, _restore_result
from importers.cambridge.evidence import page_evidence
from importers.cambridge.mark_scheme import extract_scheme
from importers.cambridge.scheme_semantics import semantic_rules
from importers.kernel import extract_into, resolve_route
from importers.scheme_alignment import align_available
from synthetic_paper import written_scheme_pdf
from tools.review_mark_schemes import compare_complete

SCHEMA = Path(__file__).resolve().parents[1] / "schema/question_bank.sql"


def structured_question_pdf():
    with pymupdf.open() as pdf:
        page = pdf.new_page()
        page.insert_text((50, 70), "Cambridge IGCSE\n0654/32\nPaper 3 Theory (Core)\nMay/June 2025\nQuestion Paper")
        page = pdf.new_page()
        page.insert_text((50, 70), "1 Explain your answers.")
        page.insert_text((70, 100), "(a) State two reasons.")
        page.insert_text((520, 100), "[2]")
        page.insert_text((70, 150), "(b) Give a method.")
        page.insert_text((520, 150), "[1]")
        return pdf.tobytes()


def historical_scheme_pdf():
    with pymupdf.open() as pdf:
        cover = pdf.new_page()
        cover.insert_text((50, 70), "Cambridge IGCSE\n0654/32\nPaper 3 Theory (Core)\nMay/June 2025\nMark Scheme\nMaximum Mark: 4")
        page = pdf.new_page()
        for x, text in ((200, "Mark Scheme"), (400, "Syllabus"), (500, "Paper")):
            page.insert_text((x, 40), text)
        page.insert_text((400, 55), "0654")
        page.insert_text((500, 55), "32")
        page.insert_text((50, 85), "1")
        page.insert_text((70, 85), "(a) first reason; second reason; third reason;")
        page.insert_text((510, 85), "[max 2]")
        page.insert_text((70, 130), "(b) carbonate CO3")
        page.insert_text((230, 127), "2-", fontsize=8)
        page.insert_text((530, 130), "[1]")
        page.insert_text((70, 175), "(c) (same) value;")
        page.insert_text((530, 175), "[1]")
        return pdf.tobytes()


class SchemeLifecycleTests(unittest.TestCase):
    def setUp(self):
        self.question_bytes = structured_question_pdf()
        self.scheme_bytes = written_scheme_pdf()

    def qp(self, prior=None, scheme=False):
        return extract_document(self.question_bytes, "0654_s25_qp_32.pdf", prior_result=prior,
                                **({"scheme_data": self.scheme_bytes, "scheme_filename": "0654_s25_ms_32.pdf"} if scheme else {}))

    def ms(self, prior=None):
        return extract_document(self.scheme_bytes, "0654_s25_ms_32.pdf", prior_result=prior)

    def test_scheme_first_deferred_alignment_and_idempotent_reuse(self):
        source = self.ms()
        self.assertNotEqual(source["status"], "failed", source["errors"])
        self.assertFalse(source["questions"])
        self.assertEqual(source["records"]["mark_scheme_alignment"][-1]["state"], "pending")
        paired = self.qp(source, scheme=True)
        self.assertNotEqual(paired["status"], "failed", paired["errors"])
        self.assertEqual(len(paired["records"]["question"]), 1)
        self.assertEqual(len(paired["records"]["mark_scheme"]), 1)
        self.assertEqual(len(paired["records"]["document"]), 2)
        self.assertEqual(len(paired["records"]["part_mark_entry"]), 2)
        self.assertEqual(paired["records"]["mark_scheme_alignment"][0]["state"], "stale")
        repeated = self.qp(paired, scheme=True)
        self.assertEqual(repeated["records"], paired["records"])

    def test_question_first_scheme_later_reuses_exact_hierarchy(self):
        first = self.qp()
        final = self.ms(first)
        self.assertNotEqual(final["status"], "failed", final["errors"])
        self.assertEqual(final["records"]["question_revision"], first["records"]["question_revision"])
        self.assertEqual(final["records"]["question_part"], first["records"]["question_part"])
        self.assertEqual(len(final["records"]["part_mark_entry"]), 2)
        self.assertTrue(json.loads(final["records"]["extraction_run"][-1]["configuration_json"])["question_inputs"])

    def test_activation_revalidates_without_rewriting_documents(self):
        previous = self.qp(scheme=True)
        with TemporaryDirectory() as directory, closing(sqlite3.connect(":memory:")) as conn:
            conn.executescript(SCHEMA.read_text(encoding="utf-8"))
            _restore_result(conn, Path(directory), previous)
            old_parts = conn.execute("SELECT id,part_path,maximum_marks,parent_id,printed_label,position FROM question_part ORDER BY id").fetchall()
            revision = conn.execute("INSERT INTO question_revision(question_id,revision_number,extraction_run_id) VALUES(1,2,1)").lastrowid
            ids = {}
            for old_id, path, maximum, parent, label, position in old_parts:
                ids[old_id] = conn.execute("INSERT INTO question_part(revision_id,part_path,maximum_marks,parent_id,printed_label,position) VALUES(?,?,?,?,?,?)",
                                          (revision, path, 3 if path == "a" else maximum, ids.get(parent), label, position)).lastrowid
            conn.execute("UPDATE question SET active_revision_id=? WHERE id=1", (revision,))
            align_available(conn)
            self.assertEqual(conn.execute("SELECT maximum_marks FROM question_part WHERE id=?", (old_parts[1][0],)).fetchone()[0], 2)
            result = json.loads(conn.execute("SELECT result_json FROM mark_scheme_alignment ORDER BY id DESC LIMIT 1").fetchone()[0])
            self.assertIn("mark_allocation_disagreement", {i["kind"] for i in result["issues"]})
            self.assertFalse(set(p[0] for p in old_parts) & {p[0] for p in conn.execute("SELECT part_id FROM part_mark_entry")})
            self.assertEqual(conn.execute("SELECT state FROM mark_scheme_alignment ORDER BY id LIMIT 1").fetchone()[0], "stale")

    def test_native_local_scheme_prioritizes_available_question_paper(self):
        with TemporaryDirectory() as directory, closing(sqlite3.connect(":memory:")) as conn:
            root = Path(directory)
            qp, ms = root / "0654_s25_qp_32.pdf", root / "0654_s25_ms_32.pdf"
            qp.write_bytes(structured_question_pdf())
            ms.write_bytes(written_scheme_pdf())
            conn.executescript(SCHEMA.read_text(encoding="utf-8"))
            with pymupdf.open(ms) as pdf:
                route = resolve_route(ms, pdf[0].get_text())
            extract_into(conn, ms, root / "library", route)
            self.assertEqual(conn.execute("SELECT d.kind FROM extraction_run er JOIN document d ON d.id=er.document_id ORDER BY er.id").fetchall(),
                             [("question_paper",), ("mark_scheme",)])
            self.assertTrue(qp.exists())
            self.assertTrue(ms.exists())

    def test_alignment_records_actual_reused_versions(self):
        previous = self.qp(scheme=True)
        with TemporaryDirectory() as directory, closing(sqlite3.connect(":memory:")) as conn:
            conn.executescript(SCHEMA.read_text(encoding="utf-8"))
            _restore_result(conn, Path(directory), previous)
            run, raw = conn.execute("SELECT er.id,er.components_json FROM extraction_run er JOIN mark_scheme ms ON ms.extraction_run_id=er.id").fetchone()
            older = json.loads(raw)
            older["written_scheme"]["version"] = 1
            conn.execute("UPDATE extraction_run SET components_json=? WHERE id=?", (json.dumps(older), run))
            align_available(conn)
            actual = json.loads(conn.execute("SELECT components_json FROM mark_scheme_alignment ORDER BY id DESC LIMIT 1").fetchone()[0])
            self.assertEqual(actual["scheme_alignment"]["inputs"]["written_scheme"], 1)
            self.assertEqual(json.loads(conn.execute("SELECT components_json FROM extraction_run WHERE id=?", (run,)).fetchone()[0])["written_scheme"]["version"], 1)

    def test_native_append_reuses_existing_sqlite_question_hierarchy(self):
        from import_paper import import_native
        with TemporaryDirectory() as directory:
            root = Path(directory)
            qp, ms = root / "0654_s25_qp_32.pdf", root / "0654_s25_ms_32.pdf"
            qp.write_bytes(self.question_bytes)
            bank, library = root / "bank.sqlite", root / "library"
            import_native(qp, bank, library)
            ms.write_bytes(self.scheme_bytes)
            import_native(ms, bank, library, append=True)
            with closing(sqlite3.connect(bank)) as conn:
                self.assertEqual(conn.execute("SELECT count(*) FROM question").fetchone()[0], 1)
                self.assertEqual(conn.execute("SELECT count(*) FROM question_revision").fetchone()[0], 1)
                self.assertEqual(conn.execute("SELECT count(*) FROM part_mark_entry").fetchone()[0], 2)
                self.assertEqual(conn.execute("PRAGMA foreign_key_check").fetchall(), [])

    def test_outline_keeps_cap_and_superscript_on_correct_part(self):
        with pymupdf.open(stream=historical_scheme_pdf(), filetype="pdf") as pdf:
            result = extract_scheme([page_evidence(p) for p in pdf], [{"label": "1" + p, "maximum_marks": 2 if p == "(a)" else 1} for p in ["(a)", "(b)", "(c)"]])
        self.assertEqual(result["variant"], "indented_outline")
        a, b, c = result["entries"]
        self.assertEqual(a["maximum_marks"], 2)
        self.assertIn("third reason", a["answer_text"])
        self.assertNotIn("2-", a["answer_text"])
        self.assertIn("2-", b["answer_text"])
        self.assertEqual(c["printed_label"], "1(c)")
        self.assertIn("(same)", c["answer_text"])
        self.assertEqual(a["rules"]["semantics"]["rules"][0]["kind"], "group_cap")
        owned = [(e["rules"]["source"]["page_index"], k) for e in result["entries"] for k in e["rules"]["source"]["line_ids"]]
        unassigned = {(p["page_index"], k) for p in result["unassigned"] for k in p["line_ids"]}
        expected = {(i, k) for i, page in enumerate(result["pages"]) for k in page["lines"]}
        self.assertEqual(set(owned) | unassigned, expected)
        self.assertFalse(set(owned) & unassigned)
        self.assertEqual(len(owned), len(set(owned)))

    def test_complete_comparison_rejects_focused_assertions_and_missing_groups(self):
        with self.assertRaises(ValueError):
            compare_complete({"complete": False}, {"entries": []})
        reference = {"complete": True, "reference_version": 2, "groups": [
            {"label": "1(a)", "page": 2, "maximum_marks": 2, "answer": "both criteria", "associations": ["1(a)"]}]}
        report = compare_complete(reference, {"entries": []})
        self.assertEqual(len(report["missing"]), 1)
        self.assertFalse(report["fully_reconciled"])

    def test_semantic_rules_preserve_gaps_dependencies_and_alternative_caps(self):
        entry = {"printed_label": "5(c)", "maximum_marks": 4, "answer_text":
                 "3 correct = 2 marks, 1 correct = 1 mark; dependent on answer to (a)(i); accuracy ±1°",
                 "guidance_text": "M1 first method\nOR\nM1 second method", "rules": {}}
        rules = semantic_rules(entry)["rules"]
        bands = [r for r in rules if r["kind"] == "count_to_marks"]
        self.assertEqual([r["correct"] for r in bands], [[3, 3], [1, 1]])
        self.assertNotIn([2, 2], [r["correct"] for r in bands])
        dependency = next(r for r in rules if r["kind"] == "dependency_reference")
        self.assertEqual(dependency["label"], "5(a)(i)")
        self.assertEqual(dependency["condition"], "unresolved")
        alternatives = next(r for r in rules if r["kind"] == "alternative_methods")
        self.assertEqual(alternatives["maximum"], 4)
        self.assertFalse(alternatives["independent_awards"])
        self.assertTrue(any(r["kind"] == "numeric_tolerance" and r["absolute"] == 1 for r in rules))


if __name__ == "__main__":
    unittest.main()
