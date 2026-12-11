"""Collect exact LaTeX strings from local Peep snapshots into ignored working data."""
import json
import sqlite3
from contextlib import closing
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "generated/ziamath-study"


def quote(name):
    return '"' + name.replace('"', '""') + '"'


def inventory():
    expressions = set()
    counts = {}
    for folder in ("database", "generated", "data", "repository", "import"):
        for path in sorted((ROOT / folder).rglob("*")):
            if path.suffix.lower() not in {".db", ".sqlite", ".sqlite3"}:
                continue
            local = set()
            with closing(sqlite3.connect(path.as_uri() + "?mode=ro", uri=True)) as db:
                for (table,) in db.execute("SELECT name FROM sqlite_schema WHERE type='table'"):
                    sql_table = quote(table)
                    for column in db.execute(f"PRAGMA table_info({sql_table})"):
                        name = column[1]
                        if name == "latex":
                            sql = f"SELECT DISTINCT {quote(name)} FROM {sql_table}"
                        elif name.endswith("_json"):
                            sql = (f"SELECT DISTINCT j.atom FROM {sql_table} AS t, "
                                   f"json_tree(t.{quote(name)}) AS j WHERE j.key='latex' AND j.type='text'")
                        else:
                            continue
                        local.update(s for (s,) in db.execute(sql) if isinstance(s, str))
            counts[str(path.relative_to(ROOT))] = len(local)
            expressions.update(local)
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "inventory.json").write_text(json.dumps(dict(databases=counts, expressions=sorted(expressions))), encoding="utf-8")
    print(f"{len(counts)} databases, {len(expressions)} distinct expressions")


if __name__ == "__main__":
    inventory()
