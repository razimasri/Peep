"""Serve Peep on loopback, optionally extracting PDFs with native Python."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from threading import Lock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


class BrowserHandler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript",
                      ".mjs": "text/javascript", ".wasm": "application/wasm"}

    def do_POST(self):
        if self.path == "/_peep/debug-overlay" and getattr(self.server, "native", False):
            self.handle_debug_overlay()
            return
        if self.path != "/_peep/extract" or not getattr(self.server, "native", False):
            self.send_error(404)
            return
        host = f"127.0.0.1:{self.server.server_port}"
        if (self.headers.get("Host") != host or self.headers.get("Origin") != "http://" + host
                or self.headers.get("X-Peep-API") != "1"
                or self.headers.get_content_type() != "application/octet-stream"):
            self.send_error(403)
            return
        from importers.browser_api import extract_document
        from importers.catalogue import check_basename
        try:
            length = int(self.headers["Content-Length"])
            if not 4 < length <= 512 * 1024 * 1024:
                self.send_error(413)
                return
            self.connection.settimeout(60)
            size = int.from_bytes(self.rfile.read(4), "big")
            if not 0 < size < length - 4:
                raise ValueError
            header = json.loads(self.rfile.read(size))
            if header.get("source") != self.server.extractor_source:
                self.send_error(409, "Restart the native server and refresh the page")
                return
            filename, count = header["filename"], header["size"]
            scheme = header.get("schemeFilename")
            options = header.get("options", {})
            if not isinstance(options, dict) or set(options) - {"router_path", "edition", "prior_result", "scheme_pipeline"}:
                raise ValueError
            for name in [filename] + ([scheme] if scheme is not None else []):
                check_basename(name)
                if not name.lower().endswith(".pdf") or getattr(os.path, "isreserved", lambda _: False)(name):
                    raise ValueError
            remaining = length - size - 4
            if type(count) is not int or not 0 < count <= remaining or (count < remaining) != bool(scheme):
                raise ValueError
            paper = self.rfile.read(count)
            marks = self.rfile.read(remaining - count) if scheme else None
            if len(paper) + len(marks or b"") != remaining:
                raise ValueError
        except (ValueError, TypeError, KeyError, AttributeError, TimeoutError):
            self.send_error(400, "Invalid extraction request")
            return
        # Never accept a bank path. The browser retains exclusive publication.
        with self.server.extraction_lock:
            result = extract_document(paper, filename, scheme_data=marks, scheme_filename=scheme, **options)
        response = json.dumps(result).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(response)))
        self.end_headers()
        try:
            self.wfile.write(response)
        except (BrokenPipeError, ConnectionResetError):
            pass  # Cancelled requests have no publication side effects.

    def handle_debug_overlay(self):
        """Temporary native-only debugger overlay generation."""
        host = f"127.0.0.1:{self.server.server_port}"
        if (self.headers.get("Host") != host or self.headers.get("Origin") != "http://" + host
                or self.headers.get("X-Peep-API") != "1"
                or self.headers.get_content_type() != "application/pdf"):
            self.send_error(403)
            return
        try:
            length = int(self.headers["Content-Length"])
            if not 4 < length <= 512 * 1024 * 1024:
                self.send_error(413)
                return
            filename = self.headers.get("X-Peep-Filename", "paper.pdf")
            from importers.catalogue import check_basename
            check_basename(filename)
            if not filename.lower().endswith(".pdf"):
                raise ValueError
            pdf = self.rfile.read(length)
            if len(pdf) != length:
                raise ValueError
        except (ValueError, TypeError, KeyError, AttributeError):
            self.send_error(400, "Invalid debugger request")
            return

        benchmark = ROOT / "benchmark"
        if str(benchmark) not in sys.path:
            sys.path.insert(0, str(benchmark))
        try:
            with TemporaryDirectory(prefix="peep-debug-overlay-", dir=ROOT / "generated") as temp:
                temp = Path(temp)
                source = temp / filename
                source.write_bytes(pdf)
                database = temp / "bank.sqlite"
                library = temp / "library"
                review = temp / "review"
                library.mkdir()
                review.mkdir()

                from import_paper import import_native
                from render_sqlite_review import render
                import_native(source, database, library, router_path="cambridge/written")
                render(database, library, review)

                overlay = review / f"{source.stem}-review.pdf"
                if not overlay.is_file():
                    raise FileNotFoundError("Debugger overlay was not produced")
                response = overlay.read_bytes()
        except Exception as error:
            message = str(error).encode("utf-8", "replace")
            self.send_response(500)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(message)))
            self.end_headers()
            try:
                self.wfile.write(message)
            except (BrokenPipeError, ConnectionResetError):
                pass
            return

        self.send_response(200)
        self.send_header("Content-Type", "application/pdf")
        self.send_header("Content-Disposition", f"inline; filename=\"{source.stem}-debugger.pdf\"")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(response)))
        self.end_headers()
        try:
            self.wfile.write(response)
        except (BrokenPipeError, ConnectionResetError):
            pass


def enable_native(server):
    if server.server_address[0] != "127.0.0.1":
        raise ValueError("Native extraction requires loopback.")
    server.extraction_lock = Lock()
    manifest = ROOT / "webui" / "runtime" / "source-manifest.json"
    server.extractor_source = json.loads(manifest.read_text(encoding="utf8"))["sha256"]
    server.native = True


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--native", action="store_true", help="Enable same-origin native PDF extraction")
    args = parser.parse_args()
    handler = partial(BrowserHandler, directory=str(ROOT / "webui"))
    with ThreadingHTTPServer(("127.0.0.1", 8000), handler) as server:
        if args.native:
            from tools.build_browser import source_bundle
            source_bundle()
            enable_native(server)
        print("Open http://127.0.0.1:8000/" + ("?engine=native" if args.native else ""), flush=True)
        server.serve_forever()
