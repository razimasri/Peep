"""Generate the browser distribution from canonical sources; never edit the ZIP.

Run with --dependencies to download pinned runtime/wheels into ignored assets.
The default offline build refreshes only Peep's Python source archive.
"""
import argparse
import hashlib
import io
import json
import sys
from pathlib import Path
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "webui" / "runtime"
PYODIDE_VERSION = "0.29.3"
INDEX = f"https://cdn.jsdelivr.net/pyodide/v{PYODIDE_VERSION}/full/"
PACKAGES = ("pymupdf", "matplotlib", "pillow", "fonttools", "sqlite3", "micropip", "cryptography", "charset-normalizer")
PURE = {"pdfplumber": "0.11.7", "pdfminer.six": "20250506", "svgelements": "1.9.6"}
SOURCES = (
    "unicode_registry.py",
    "importers/text_styles.py",
    "importers/font_styles.py", "importers/font_outline_weights.json",
    "importers/pdf_structure.py",
    "peep_objects.py", "debug.py", "presentation.py", "question_content.py",
    "importers/__init__.py", "importers/routing.py", "importers/browser_api.py",
    "importers/library.py", "importers/kernel.py", "importers/extraction_versions.py", "importers/cambridge/__init__.py",
    "importers/maintenance.py",
    "importers/catalogue.py", "importers/catalogue_schema.py", "importers/cambridge/identification.py",
    "importers/cambridge/cambridge.py", "webui/whiskers/cambridge_syllabi.json",
    "importers/cambridge/unicode_map.py", "importers/cambridge/layout_common.py",
    "importers/cambridge/mcq_layout.py", "benchmark/import_cambridge_mcq.py",
    "benchmark/cambridge_store.py", "benchmark/local_store.py", "benchmark/retained_svg.py",
    "benchmark/pdf_vectors.py", "benchmark/pdf_symbols.py", "benchmark/cambridge_notation.py",
    "benchmark/render_0654_m25_overlay.py",
    "benchmark/cambridge_mcq_math.py", "benchmark/store_paper12_math.py",
    "importers/cambridge/evidence.py", "schema/question_bank.sql",
    "benchmark/import_cambridge_written.py", "benchmark/written_notation.py",
    "importers/cambridge/written_layout.py",
    "importers/cambridge/mark_scheme.py",
    "importers/cambridge/scheme_outline.py", "importers/cambridge/scheme_semantics.py",
    "importers/cambridge/scheme_columns.py",
    "importers/scheme_alignment.py", "importers/scheme_ingestion.py",
)


def fetch(url):
    with urllib.request.urlopen(url, timeout=90) as response:
        return response.read()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def source_bundle():
    if str(ROOT) not in sys.path:
        sys.path.insert(0, str(ROOT))
    from unicode_registry import UnicodeRegistry
    registry = UnicodeRegistry(load_catalogue=False)
    DEST.mkdir(parents=True, exist_ok=True)
    # Generated JS distribution data; the authoritative schema is not duplicated.
    (DEST / "whiskers").mkdir(exist_ok=True)
    (DEST / "whiskers" / "schema.sql").write_bytes((ROOT / "schema/question_bank.sql").read_bytes())
    buffer = io.BytesIO()
    hashes = {}
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        annotations = "data/unicode/unicode_annotations.csv"
        for name in (*SOURCES, annotations):
            data = (registry.confirmed_csv() if name == annotations
                    else (ROOT / name).read_bytes().replace(b"\r\n", b"\n"))
            entry = zipfile.ZipInfo(name, (2020, 1, 1, 0, 0, 0))
            entry.compress_type = zipfile.ZIP_DEFLATED
            archive.writestr(entry, data)
            hashes[name] = digest(data)
    (DEST / "peep-source.zip").write_bytes(buffer.getvalue())
    (DEST / "source-manifest.json").write_text(json.dumps({"sha256": digest(buffer.getvalue()), "files": hashes}, indent=2) + "\n")


def dependencies():
    """Freeze hashes once; subsequent builds verify the committed dependency lock."""
    lock_path = ROOT / "tools/browser-dependencies.json"
    if lock_path.exists():
        lock = json.loads(lock_path.read_text())
    else:
        upstream = json.loads(fetch(INDEX + "pyodide-lock.json"))
        names = set()

        def include(name):
            if name in names:
                return
            names.add(name)
            for dependency in upstream["packages"][name]["depends"]:
                include(dependency)

        for name in PACKAGES:
            include(name)
        files = []
        for name in ("pyodide.js", "pyodide.asm.js", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"):
            files.append({"name": name, "url": INDEX + name, "sha256": digest(fetch(INDEX + name))})
        license_url = f"https://raw.githubusercontent.com/pyodide/pyodide/{PYODIDE_VERSION}/LICENSE"
        files.append({"name": "LICENSE.pyodide.txt", "url": license_url, "sha256": digest(fetch(license_url))})
        for name in sorted(names):
            package = upstream["packages"][name]
            files.append({"name": package["file_name"], "url": INDEX + package["file_name"], "sha256": package["sha256"]})
        pure_wheels = []
        for name, version in PURE.items():
            info = json.loads(fetch(f"https://pypi.org/pypi/{name}/{version}/json"))
            wheel = next(item for item in info["urls"] if item["filename"].endswith("py3-none-any.whl"))
            files.append({"name": wheel["filename"], "url": wheel["url"], "sha256": wheel["digests"]["sha256"]})
            pure_wheels.append(wheel["filename"])
        lock = {"pyodide": PYODIDE_VERSION, "packages": list(PACKAGES), "pure_wheels": pure_wheels,
                "files": files, "package_versions": {name: upstream["packages"][name]["version"] for name in sorted(names)}}
        lock_path.write_text(json.dumps(lock, indent=2) + "\n")
    for item in lock["files"]:
        path = DEST / item["name"]
        data = path.read_bytes() if path.exists() else fetch(item["url"])
        if digest(data) != item["sha256"]:
            raise ValueError(f"Hash mismatch for {item['name']}")
        path.write_bytes(data)
    (DEST / "dependencies.json").write_text(json.dumps(lock, indent=2) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dependencies", action="store_true")
    args = parser.parse_args()
    source_bundle()
    if args.dependencies:
        dependencies()
