"""The optional endpoint accepts local PDF bytes and uses the canonical API."""
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
import json
from threading import Lock, Thread
import unittest

from importers.browser_api import extract_document
from synthetic_paper import question_pdf, scheme_pdf
from tools.serve_browser import BrowserHandler


class QuietHandler(BrowserHandler):
    def log_message(self, *args):
        pass


class NativeExtractionTests(unittest.TestCase):
    def setUp(self):
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), QuietHandler)
        self.addCleanup(self.server.server_close)
        self.server.extractor_source = "build"
        self.server.extraction_lock = Lock()
        Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.shutdown)
        self.origin = "http://127.0.0.1:" + str(self.server.server_port)

    def send(self, metadata, data, origin=None):
        header = json.dumps(metadata).encode()
        conn = HTTPConnection("127.0.0.1", self.server.server_port, timeout=20)
        try:
            conn.request("POST", "/_peep/extract", len(header).to_bytes(4, "big") + header + data,
                         {"Content-Type": "application/octet-stream", "X-Peep-API": "1",
                          "Origin": origin or self.origin})
            response = conn.getresponse()
            return response.status, response.read()
        finally:
            conn.close()

    def test_opt_in_local_origin_version_and_names(self):
        header = dict(filename="paper.pdf", size=1, source="build")
        self.assertEqual(self.send(header, b"x")[0], 404)
        self.server.native = True
        self.assertEqual(self.send(header, b"x", "https://example.org")[0], 403)
        self.assertEqual(self.send(dict(header, source="old"), b"x")[0], 409)
        self.assertEqual(self.send(dict(header, filename="../paper.pdf"), b"x")[0], 400)

    def test_pair_matches_canonical_records(self):
        self.server.native = True
        paper, scheme = question_pdf(), scheme_pdf()
        header = dict(filename="0654_m25_qp_12.pdf", size=len(paper),
                      schemeFilename="0654_m25_ms_12.pdf", source="build")
        status, body = self.send(header, paper + scheme)
        self.assertEqual(status, 200)
        result = json.loads(body)
        self.assertEqual(result["status"], "succeeded", result["errors"])
        direct = extract_document(paper, header["filename"], scheme_data=scheme,
                                  scheme_filename=header["schemeFilename"])
        self.assertEqual(result["records"], direct["records"])
