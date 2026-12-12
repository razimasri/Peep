"""Run the Cambridge MCQ extractor against a Peep folder on this computer."""
import argparse
from collections import defaultdict
from contextlib import closing
import hashlib
from html import escape
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import sqlite3

import pymupdf

from import_cambridge_mcq import SCHEMA, extract_pair, meta_data_check, set_exam_data
from importers.catalogue import inspect_document
from local_store import finish_sources


def scan(folder, edition):
    groups = defaultdict(lambda: defaultdict(list))
    notes = []
    intake = folder / "import"
    for path in sorted(intake.rglob("*")):
        if not path.is_file() or path.suffix.lower() != ".pdf":
            continue
        label = path.relative_to(intake).as_posix()
        try:
            classification = inspect_document(path.read_bytes(), path.name)
            if classification.get('validation', {}).get('state') != 'verified':
                raise ValueError(classification.get('issue', 'unverified document identity'))
            metadata = classification['metadata']
            name = metadata
            if name['type'] not in ('qp', 'ms') or not name['paper'] or name['session'] == 'y':
                raise ValueError('identified resource is outside the MCQ import scope')
            with pymupdf.open(path) as pdf:
                cover = pdf[0].get_text()
            if name["type"] == "qp" and "MULTIPLE CHOICE" not in cover.upper():
                raise ValueError("this paper is outside the multiple-choice extractor's scope")
            if not edition[0] <= 2000 + int(name["year"]) <= edition[1]:
                raise ValueError("the exam year is outside the selected syllabus edition")
        except (ValueError, RuntimeError, IndexError, OSError) as error:
            notes.append(f"{label}: {error}.")
            continue
        key = (metadata["syllabus"][0], metadata["session"], metadata["year"],
               metadata["paper"], metadata["timezone"] or "")
        # Copies of the same PDF in separate folders count as one candidate.
        with path.open("rb") as source:
            digest = hashlib.file_digest(source, "sha256").hexdigest()
        candidates = groups[key][name["type"]]
        if all(item[1] != digest for item in candidates):
            candidates.append((path, digest))

    pairs = []
    for key, files in groups.items():
        label = f"{key[0]} {key[1]}{key[2]} {key[3]}{key[4]}"
        if len(files["qp"]) == len(files["ms"]) == 1:
            pairs.append((label, files["qp"][0], files["ms"][0]))
        else:
            notes.append(f"{label}: needs one matching question paper and mark scheme.")
    return pairs, notes


def find_database(folder):
    candidates = [
        path for path in folder.rglob("*")
        if path.is_file() and path.suffix.lower() in {".sqlite", ".sqlite3", ".db"}
    ]
    preferred = [path for path in candidates if path.name.lower() == "bank.sqlite"]
    if len(preferred) == 1:
        return preferred[0]
    if len(candidates) == 1:
        return candidates[0]
    if candidates:
        raise ValueError("Multiple databases found. Keep one database or one named bank.sqlite.")
    return folder / "database" / "bank.sqlite"


def import_folder(folder, database, edition, pairs):
    library = folder / "repository"
    database.parent.mkdir(parents=True, exist_ok=True)
    reports = []
    with closing(sqlite3.connect(database)) as conn:
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute("PRAGMA trusted_schema = OFF")
        if not conn.execute("SELECT 1 FROM sqlite_schema LIMIT 1").fetchone():
            try:
                conn.executescript("BEGIN IMMEDIATE;\n" + SCHEMA.read_text(encoding="utf-8") + "\nCOMMIT;")
            except sqlite3.OperationalError:
                conn.rollback()
                if not conn.execute("SELECT 1 FROM sqlite_schema WHERE name = 'paper_entry'").fetchone():
                    raise
        conn.execute("SELECT id FROM question LIMIT 0")
        for label, (question, question_hash), (scheme, scheme_hash) in pairs:
            try:
                with conn:
                    conn.execute("BEGIN IMMEDIATE")
                    prior = conn.execute(
                        """SELECT pd.paper_id, d.kind, f.sha256 FROM paper_document AS pd
                           JOIN document AS d ON d.id = pd.document_id
                           JOIN local_file AS f ON f.id = d.file_id
                           WHERE f.sha256 IN (?, ?)""",
                        (question_hash, scheme_hash),
                    ).fetchall()
                    if prior:
                        files = {(kind, digest) for _, kind, digest in prior}
                        if (len({paper for paper, _, _ in prior}) == 1 and files ==
                                {("question_paper", question_hash), ("mark_scheme", scheme_hash)}):
                            conn.commit()
                            finish_sources(database, library, [question, scheme])
                            reports.append(f"{label}: already imported.")
                        else:
                            reports.append(f"{label}: a source is already linked. Existing records were kept.")
                        continue
                    # The extractor validates the cover again inside the transaction.
                    exam = set_exam_data(inspect_document(question.read_bytes(), question.name)['metadata'])
                    exists = conn.execute(
                        """SELECT 1 FROM paper_entry AS p
                           JOIN syllabus_edition AS e ON e.id = p.edition_id
                           JOIN syllabus AS s ON s.id = e.syllabus_id
                           WHERE s.awarding_body = ? AND s.code = ? AND p.exam_year = ?
                             AND p.series_code = ? AND p.component_code = ? AND p.variant_code = ?""",
                        (exam.exam_board, exam.syllabus[0], 2000 + int(exam.year),
                         exam.session, exam.paper, exam.timezone or ""),
                    ).fetchone()
                    if exists:
                        reports.append(f"{label}: this paper already exists with different sources.")
                        continue
                    questions, choices = extract_pair(conn, question, scheme, library, edition)
                    if conn.execute("PRAGMA foreign_key_check").fetchone():
                        raise ValueError("database foreign-key check failed")
                reports.append(f"{label}: imported {questions} questions and {choices} choices.")
                finish_sources(database, library, [question, scheme])
            except (sqlite3.Error, ValueError, RuntimeError, IndexError, KeyError, OSError) as error:
                reports.append(f"{label}: could not import ({error}).")
    return reports


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, help="Peep folder containing import/")
    parser.add_argument("--edition", type=int, nargs=2, required=True, metavar=("FIRST", "LAST"))
    args = parser.parse_args()
    folder = args.folder.resolve()
    edition = args.edition
    if not (folder / "import").is_dir():
        parser.error("The selected folder must contain import/.")
    if edition[0] > edition[1]:
        parser.error("The first edition year must be at or before the last.")

    host = "127.0.0.1:8765"
    origin = f"http://{host}"
    css = Path(__file__).resolve().parents[1] / "webui" / "peep-home.css"

    class Handler(BaseHTTPRequestHandler):
        def send(self, body, content_type):
            self.send_response(200)
            self.send_header("Content-Type", content_type)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Security-Policy", "default-src 'none'; style-src 'self'; form-action 'self'; frame-ancestors 'none'")
            self.end_headers()
            self.wfile.write(body)

        def show(self, run=False):
            reports = []
            notes = []
            pairs = []
            db_status = ""
            try:
                database = find_database(folder)
                state = "Existing database" if database.is_file() else "Database will be created on import"
                db_status = f"{state} · {database.relative_to(folder).as_posix()}"
                pairs, notes = scan(folder, edition)
                if run and pairs:
                    reports = import_folder(folder, database, edition, pairs)
            except (OSError, ValueError, sqlite3.Error) as error:
                reports = [f"Could not finish: {error}"]
            items = "".join(f"<li>{escape(item)}</li>" for item in reports + notes)
            action = '<form method="post"><button>Run extractor</button></form>' if pairs else ""
            review = "".join(
                f"<li>{escape(label)} · {escape(question.name)} + {escape(scheme.name)}</li>"
                for label, (question, _), (scheme, _) in pairs
            )
            body = f"""<!doctype html><html lang="en"><meta charset="utf-8">
                <meta name="viewport" content="width=device-width, initial-scale=1">
                <title>Peep · Extract exam papers</title><link rel="stylesheet" href="/style.css">
                <main><section class="practice"><h1>Extract exam papers</h1>
                <p>{escape(folder.name)} · Cambridge multiple choice · {edition[0]}–{edition[1]}</p>
                <p>{escape(db_status)}</p>
                <h2>Matching pairs: {len(pairs)}</h2><ul>{review}</ul>{action}<ul>{items}</ul>
                </section></main></html>"""
            self.send(body.encode(), "text/html; charset=utf-8")

        def do_GET(self):
            if self.headers.get("Host") != host:
                self.send_error(403)
            elif self.path == "/":
                self.show()
            elif self.path == "/style.css":
                self.send(css.read_bytes(), "text/css; charset=utf-8")
            else:
                self.send_error(404)

        def do_POST(self):
            if (self.path != "/" or self.headers.get("Host") != host
                    or self.headers.get("Origin") != origin
                    or self.headers.get("Sec-Fetch-Site") == "cross-site"):
                self.send_error(403)
                return
            self.show(run=True)

    with HTTPServer(("127.0.0.1", 8765), Handler) as server:
        print(f"Peep is ready at {origin}/", flush=True)
        server.serve_forever()


if __name__ == "__main__":
    main()
