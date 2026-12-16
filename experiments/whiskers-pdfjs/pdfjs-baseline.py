import json
import sys
from pathlib import Path
from time import perf_counter

started = perf_counter()
sys.path[:0] = [sys.argv[1], str(Path(sys.argv[1]) / "benchmark")]
from importers.cambridge.evidence import extraction_document, page_evidence
from importers.pdf_structure import visible_drawings

cold_ms = (perf_counter() - started) * 1000
results = []
for path in sys.argv[2:]:
    documents = []
    for _ in range(3):
        pages = []
        started = perf_counter()
        with extraction_document(path) as (pdf, plumber, _):
            opened = (perf_counter() - started) * 1000
            for index, page in enumerate(pdf):
                tick = perf_counter()
                error_text = None
                try:
                    text = page_evidence(page, plumber.pages[index])
                except Exception as error:
                    text = {"lines": []}
                    error_text = repr(error)
                paths = visible_drawings(page)
                images = page.get_image_info(xrefs=True)
                ms = (perf_counter() - tick) * 1000
                table_start = perf_counter()
                tables = [(t.bbox, len(t.cells), t.extract()) for t in plumber.pages[index].find_tables()]
                table_ms = (perf_counter() - table_start) * 1000
                pages.append(dict(ms=ms, tableMs=table_ms, tables=tables, error=error_text,
                                  lines=len(text["lines"]), paths=len(paths), images=len(images),
                                  tagged=bool(text.get("pdf_structure"))))
            # Diagnostic comparison is outside the evidence timer, once per file.
            if not documents:
                selected = {"0478_m25_qp_12": [2], "0478_s25_qp_21": [3],
                            "0654_s11_qp_11": [4, 6, 9, 11]}.get(Path(path).stem, [3])
                points = {n: [c[2] for span in pdf[n - 1].get_texttrace()
                              for c in span["chars"] if c[0] != 32] for n in selected if n <= len(pdf)}
        documents.append(dict(open=opened, pages=pages, total=opened + sum(p["ms"] for p in pages)))
    results.append(dict(name=Path(path).name, runs=documents, points=points))
print(json.dumps(dict(cold=cold_ms, files=results)))
