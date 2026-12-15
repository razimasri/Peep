"""Re-extract reported originals locally. Missing or changed evidence fails the run."""
from contextlib import closing
from hashlib import sha256
import json
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
import unittest

from import_paper import import_native


ROOT = Path(__file__).resolve().parents[1]


class ReportedPaper(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        matches = list((ROOT / "import").rglob(cls.filename))
        source = next((p for p in matches if sha256(p.read_bytes()).hexdigest() == cls.digest), None)
        if source is None:
            raise FileNotFoundError(f"Unverified original under import/: {cls.filename} ({cls.digest})")
        scratch = TemporaryDirectory()
        cls.addClassCleanup(scratch.cleanup)
        folder = Path(scratch.name)
        database = folder / "bank.sqlite"
        import_native(source, database, folder / "library")
        with closing(sqlite3.connect(database)) as db:
            db.row_factory = sqlite3.Row
            cls.rows = db.execute("""
                SELECT q.source_key, p.part_path, b.kind, b.plain_text, b.id,
                       f.paint_manifest_json, m.latex, c.figure_block_id AS owner
                FROM question q
                JOIN question_revision r ON r.question_id = q.id
                JOIN question_part p ON p.revision_id = r.id
                JOIN content_block b ON b.part_id = p.id
                LEFT JOIN figure_replay f ON f.figure_block_id = b.id
                LEFT JOIN content_math m ON m.block_id = b.id
                LEFT JOIN figure_component c ON c.label_block_id = b.id
                ORDER BY p.id, b.position, m.char_start
            """).fetchall()

    def question(self, number, part=""):
        rows = [r for r in self.rows if r["source_key"] == str(number) and r["part_path"] == part]
        self.assertTrue(rows, f"Missing Q{number} {part}")
        return rows


class Cambridge0607(ReportedPaper):
    filename = "0607_m24_qp_12.pdf"
    digest = "518bac581fb31795538da19a6777ccc715d07538fb793a641d801281d7c14734"

    def test_q4_figure_labels(self):
        rows = self.question(4)
        figure, = [r for r in rows if r["kind"] == "figure"]
        self.assertCountEqual([r["plain_text"] for r in rows if r["owner"] == figure["id"]],
                              ["12 cm", "6 cm", "10 cm", "4 cm", "NOT TO", "SCALE"])

    def test_q6_glyphs(self):
        self.assertIn("7×4-2=14", ["".join((r["plain_text"] or "").split()) for r in self.question(6)])


class Cambridge0580(ReportedPaper):
    filename = "0580_m25_qp_12.pdf"
    digest = "fc09cbeaa064f15ffc0287c00d16f0dee48f1d7b604b64003e9727f1761c3044"

    def test_q5b_grids(self):
        rows = self.question(5, "b")
        self.assertNotIn("table", [r["kind"] for r in rows])
        grid, = [r for r in rows if r["kind"] == "figure"]
        vectors = [v["bounds"] for v in json.loads(grid["paint_manifest_json"]) if v["kind"] == "vector"]
        tiles = [(x, y) for x, y, right, bottom in vectors if 27 < right-x < 31 and 27 < bottom-y < 31]
        self.assertEqual(len(tiles), 13)
        self.assertEqual(len(vectors) - len(tiles), 12)

    def test_q7_glyphs_arithmetic(self):
        rows = self.question(7)
        self.assertEqual([r["plain_text"] for r in rows], ["Work out", "−6×−3+7×2", ".", None])
        self.assertEqual(rows[1]["latex"], r"-6 \times -3+7 \times 2")

    def test_q8_glyphs_fractions_response(self):
        rows = self.question(8)
        self.assertEqual([r["plain_text"] for r in rows[1:6]], ["34%", "π", "1/3", "3", "3/10"])
        self.assertEqual([r["latex"] for r in rows if r["latex"]], [r"\frac{1}{3}", r"\frac{3}{10}"])
        self.assertEqual([r["plain_text"] if r["kind"] == "text" else r["kind"] for r in rows[6:]],
                         ["response_space", "<"] * 4 + ["response_space", "smallest"])

    def test_q10_grids_powers(self):
        rows = self.question(10)
        self.assertEqual([r["kind"] for r in rows], ["text", "figure"])
        self.assertIn("1 cm² grid.", rows[0]["plain_text"])
        self.assertTrue(json.loads(rows[1]["paint_manifest_json"]))
        self.assertIn("cm²", [r["plain_text"] for r in self.question(10, "a")])

    def test_q18_table_label_ownership(self):
        figures = [r for r in self.question(18, "a") if r["kind"] == "figure"]
        self.assertTrue(all(not r["plain_text"] for r in figures))
        self.assertTrue(any("-1" in r["plain_text"] for r in self.question(18, "a") if r["kind"] == "table"))

    def test_q23_inline_fraction(self):
        self.assertTrue(all(not r["plain_text"] for r in self.question(23) if r["kind"] == "figure"))
        self.assertTrue(any(r["latex"] == r"\frac{1}{10}" and r["plain_text"].endswith("is 1/10.")
                            for r in self.question(23)))

    def test_q12_powers(self):
        text = "".join(r["plain_text"] or "" for r in self.question(12, "a"))
        for expression in ("a²-b²", "17²-13²"):
            self.assertIn(expression, text.replace(" ", ""))


if __name__ == "__main__":
    unittest.main(verbosity=2)
