"""Synthetic contract tests; no source syllabus text or PDFs are fixtures."""
from contextlib import closing
import copy
import importlib.util
import json
from pathlib import Path
import sqlite3
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from tools.validate_ai_document import validate


@unittest.skipUnless(importlib.util.find_spec("jsonschema"), "Install requirements-validation.txt for contract tests")
class ContractTests(unittest.TestCase):
    def setUp(self):
        self.draft = json.loads((ROOT / "schema/ai-document/example.json").read_text())

    def test_example_and_generic_extension(self):
        self.assertEqual(validate(self.draft), [])
        self.draft["profile"]["name"] = "generic_document"
        self.draft["syllabus"] = None
        for node in self.draft["nodes"]:
            node["content_sets"] = []
        self.draft["nodes"][0]["kind"] = "examiner_observation"
        self.draft["nodes"][0]["attributes"] = {"example.new-profile.v1": {"detail": "Preserved"}}
        self.assertEqual(validate(self.draft), [])

    def test_bad_contract_refs_cycles_and_coverage(self):
        for mutate in (
            lambda p: p.update(contract_version=99),
            lambda p: p["nodes"].append(copy.deepcopy(p["nodes"][0])),
            lambda p: p["nodes"][0].update(parent_id="outcome1"),
            lambda p: p["nodes"][1].update(parent_id="missing"),
            lambda p: p["coverage"][0].update(page_indexes=[1]),
            lambda p: p["coverage"][0].update(state="absent"),
            lambda p: p["nodes"][0]["evidence"][0].update(bbox=[10, 10, 5, 5]),
            lambda p: p["syllabus"]["tracks"][0].update(includes_content_sets=["imagined"]),
            lambda p: p["nodes"][0].update(attributes={"peep.assessment.v1": {"maximum_marks": -1}}),
        ):
            with self.subTest(mutation=mutate):
                broken = copy.deepcopy(self.draft)
                mutate(broken)
                self.assertTrue(validate(broken))

    def test_missing_provenance_stays_unknown(self):
        self.assertIsNone(self.draft["producer"]["model"])
        self.assertEqual(self.draft["producer"]["component_versions"], {})
        self.assertEqual(validate(self.draft), [])
        self.assertIsNone(self.draft["sources"][0]["sha256"])


class StagingTests(unittest.TestCase):
    def test_staging_preserves_raw_response_and_requires_review(self):
        with closing(sqlite3.connect(":memory:")) as db:
            db.executescript((ROOT / "schema/question_bank.sql").read_text())
            db.executescript((ROOT / "schema/ai-document/staging.sql").read_text())
            db.execute("""INSERT INTO document_import_batch
                (contract_version,profile_name,profile_version,payload_json,payload_sha256)
                VALUES (1,'syllabus',1,'{}',?)""", ("a" * 64,))
            self.assertEqual(db.execute("SELECT review_state FROM document_import_batch").fetchone()[0], "draft")
            with self.assertRaises(sqlite3.IntegrityError):
                db.execute("UPDATE document_import_batch SET payload_json='{}'")
            with self.assertRaises(sqlite3.IntegrityError):
                db.execute("UPDATE document_import_batch SET review_state='approved'")
            self.assertEqual(db.execute("SELECT count(*) FROM syllabus_node").fetchone()[0], 0)
