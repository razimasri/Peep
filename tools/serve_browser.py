"""Serve the static UI with portable JavaScript/Wasm MIME types on loopback."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class BrowserHandler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript",
                      ".mjs": "text/javascript", ".wasm": "application/wasm"}


if __name__ == "__main__":
    handler = partial(BrowserHandler, directory=str(Path(__file__).resolve().parents[1] / "webui"))
    with ThreadingHTTPServer(("127.0.0.1", 8000), handler) as server:
        print("Open http://127.0.0.1:8000/python-extraction.html", flush=True)
        server.serve_forever()
