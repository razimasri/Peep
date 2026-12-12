"""The presentation reader consumes the canonical schema without PDF or asset files."""
from pathlib import Path
import json
import sqlite3
import unittest

from presentation import read_question_revision


SCHEMA = Path(__file__).resolve().parents[1] / "schema/question_bank.sql"


class PresentationTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.executescript(SCHEMA.read_text(encoding="utf-8"))
        self.db.executescript(r"""
            INSERT INTO local_file VALUES (1, printf('%064x', 1), 'assets/figure.svg', 'image/svg+xml', 10);
            INSERT INTO document (id, file_id, kind, original_filename) VALUES (1, 1, 'other', 'fixture');
            INSERT INTO document_page (document_id, page_index, width_pt, height_pt) VALUES (1, 0, 200, 200);
            INSERT INTO source_region VALUES (1, 1, 0, 10, 20, 30, 40);
            INSERT INTO question (id, origin) VALUES (1, 'authored');
            INSERT INTO question_revision (id, question_id, revision_number) VALUES (1, 1, 1), (2, 1, 2);
            INSERT INTO question_part (id, revision_id, parent_id, part_path, position)
            VALUES (10, 1, NULL, '', 0), (11, 1, 10, 'a', 0), (20, 2, NULL, '', 0);
            INSERT INTO question_choice VALUES (1, 10, 'B', 1), (2, 10, 'A', 0);
            INSERT INTO content_block (id, part_id, choice_id, position, kind, plain_text, asset_file_id)
            VALUES (1, 10, NULL, 0, 'text', 'Find' || char(10) || 'α².' || char(10,10) || 'Explain.', NULL),
                   (2, 10, NULL, 1, 'figure', NULL, 1),
                   (3, 10, 2, 0, 'text', 'at rest', NULL),
                   (4, 11, NULL, 0, 'text', 'axis label', NULL);
            INSERT INTO content_math (block_id, char_start, char_end, latex, source_region_id, font_family, font_size)
            VALUES (1, 5, 7, '\alpha^2', 1, 'source face', 12);
            INSERT INTO figure_component (figure_block_id, position, kind, source_region_id, label_block_id)
            VALUES (2, 0, 'label', 1, 4);
        """)

    def test_ordered_runs_choices_and_assets(self):
        self.db.execute("INSERT INTO block_source VALUES (2,0,1)")
        self.db.commit()
        question = read_question_revision(self.db, 1)
        (root,) = question["parts"]
        prose, figure = root["blocks"]
        self.assertEqual(prose["runs"], [{"text": "Find "}, {"latex": r"\alpha^2"}, {"text": ".\n\nExplain."}])
        self.assertEqual(figure["asset"], {"path": "assets/figure.svg", "media_type": "image/svg+xml"})
        self.assertEqual(figure["components"], [{"kind": "label", "block_id": 4, "region": {"document": 1, "page": 0, "box": [10, 20, 30, 40]}}])
        self.assertEqual(figure["regions"], [figure["components"][0]["region"]])
        self.assertEqual(root["parts"][0]["blocks"][0]["spatial_runs"], [{"text": "axis label"}])
        self.assertEqual(root["parts"][0]["path"], "a")
        self.assertEqual([choice["label"] for choice in root["choices"]], ["A", "B"])
        self.assertEqual(read_question_revision(self.db, 2)["parts"][0]["blocks"], [])
        self.assertFalse(self.db.in_transaction)
        self.assertIsNone(self.db.row_factory)

    def test_tables_preserve_structured_rows_and_fall_back_to_text(self):
        headers = [[{"column": 0, "colspan": 2, "rowspan": 1, "text": "Time"}]]
        payloads = [
            {"cells": [["Time", ""], [0, None]], "header_rows": headers},
            {"model_detail": json.dumps({"columns": ["Time"], "rows": [[0]], "blank_cells": [[1, 0]]})},
            {"model_detail": "Columns:Time|Mass\n0|3"},
            {"model_detail": "[[1, null]]"},
            {"model_detail": "An unstructured note."},
        ]
        for position, payload in enumerate(payloads, 2):
            self.db.execute(
                "INSERT INTO content_block (part_id, position, kind, plain_text, payload_json) VALUES (10, ?, 'table', 'label', ?)",
                (position, json.dumps(payload)),
            )
        blocks = read_question_revision(self.db, 1)["parts"][0]["blocks"][2:]
        current, legacy, pipe, matrix, unstructured = blocks
        self.assertEqual(current["table"], payloads[0])
        self.assertEqual(legacy["table"]["cells"], [["Time"], [0]])
        self.assertEqual(legacy["table"]["blank_cells"], [[1, 0]])
        self.assertEqual(pipe["table"]["cells"], [["Time", "Mass"], ["0", "3"]])
        self.assertEqual(pipe["table"]["header_rows"][0][1]["text"], "Mass")
        self.assertEqual(matrix["table"]["cells"], [[1, None]])
        self.assertEqual(unstructured["runs"], [{"text": "label"}])
        self.assertNotIn("table", unstructured)
        self.assertTrue(self.db.in_transaction)

    def test_invalid_math_span_is_reported(self):
        self.db.execute("UPDATE content_math SET char_end=200")
        with self.assertRaisesRegex(ValueError, "math span .* block 1"):
            read_question_revision(self.db, 1)


if __name__ == "__main__":
    unittest.main()
