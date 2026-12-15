from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from zipfile import ZipFile

import pymupdf

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "benchmark"))
from cambridge_notation import script_text
from store_paper12_math import glyphs_for
from importers.cambridge.evidence import page_evidence
from importers.cambridge.layout_common import normalize
from importers.extraction_versions import snapshot, required_components
from tools import build_browser
import unicode_registry as registry


class RegistryTests(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.csv = self.root / "annotations.csv"
        self.csv.write_text(
            "font,code,replacement,confirmed,notes\n"
            "Helvetica,U+0023,×,yes,private\n"
            "Helvetica,U+0031,<,no,proposal\n"
            "AllAndNone,U+0072,π,yes,ambiguous\n"
            "Example,U+E000,π,true,private\n", encoding="utf-8")
        self.rules = registry.UnicodeRegistry(annotations_path=self.csv)

    def test_legacy_observations_are_not_rules(self):
        legacy = self.root / "legacy.csv"
        legacy.write_text("font,code,character,suspected_symbol,pdf,page,bbox,count\n"
                          "Other,U+E000,\ue000,?,example.pdf,2,[],4\n", encoding="utf-8")
        with patch.object(registry, "LEGACY_CATALOGUE_PATH", legacy), \
                patch.object(registry, "CATALOGUE_PATH", self.root / "absent"):
            self.assertEqual(self.rules.catalogue["Other", 0xE000]["occurrences"], 4)
        self.assertEqual(self.rules.normalise("\ue000", "Other"), "\ue000")
        self.assertEqual(self.rules.normalise("\ue000", "Example"), "π")
        self.assertEqual(self.rules.normalise("r", "AllAndNone"), "r")
        self.assertEqual(self.rules.span_text(dict(font="Helvetica", text="#", decoded_text="÷")), "÷")

    def test_pdf_text_scripts_and_geometry_share_mapping(self):
        with pymupdf.open() as doc, patch.object(registry.unicode_registry, "replacements", self.rules.replacements):
            page = doc.new_page()
            page.insert_text((50, 80), "1#2")
            lines = page_evidence(page)["lines"]
            line, = lines.values()
            self.assertEqual(line["text"], "1#2")
            self.assertEqual(normalize(line), "1×2")
            self.assertEqual(script_text(line), "1×2")
            anchors = glyphs_for(page, lines)[line["bbox"]]
            self.assertEqual("".join(g[0] for g in anchors), "1×2")
            self.assertLess(anchors[0][2][0], anchors[1][2][0])

    def test_browser_export_is_minimal_and_reproducible(self):
        with patch.object(registry, "ANNOTATIONS_PATH", self.csv), patch.object(build_browser, "DEST", self.root):
            build_browser.source_bundle()
        with ZipFile(self.root / "peep-source.zip") as bundle:
            self.assertIn("unicode_registry.py", bundle.namelist())
            data = bundle.read("data/unicode/unicode_annotations.csv")
        self.assertEqual(data.decode(), "font,code,replacement,confirmed\nExample,U+E000,π,yes\nHelvetica,U+0023,×,yes\n")
        portable = self.root / "portable.csv"
        portable.write_bytes(data)
        self.assertEqual(registry.UnicodeRegistry(annotations_path=portable).fingerprint(), self.rules.fingerprint())

    def test_changed_or_removed_mappings_invalidate_dependent_runs(self):
        for pipeline in ("mcq", "written", "mark_scheme", "written_mark_scheme"):
            with patch.object(registry.unicode_registry, "replacements", self.rules.replacements):
                saved = snapshot(pipeline)
                self.assertFalse(required_components(saved, pipeline))
            for current in ({}, {("Example", 0xE000): "÷"}):
                with patch.object(registry.unicode_registry, "replacements", current):
                    stale = required_components(saved, pipeline)
                    self.assertIn("glyphs", stale)
                    self.assertIn("page_text", stale)
                    self.assertNotIn("metadata", stale)

