"""Compare two SQLite extractions of the same Cambridge exam PDFs."""
import argparse
from collections import Counter, defaultdict
from contextlib import closing
import json
from pathlib import Path
import re
import unicodedata

from local_store import read_database

FIGURES = {"figure", "graph", "matching"}
VISUALS = FIGURES | {"table"}
TOLERANCE = 4.0
PRINTED_MARK = re.compile(r"\[\s*(?:Total\s*:\s*)?\d{1,2}\s*\]", re.I)
RESPONSE_DOTS = re.compile(r"(?:[.\u2026]\s*){5,}")
PART_PREFIX = re.compile(r"^\s*(?:\([a-z\d]{1,3}\)\s*)+", re.I)
VISUAL_CAPTION = re.compile(r"^(?:Fig\.?|Figure|Table)\s+\d+(?:\.\d+)+\.?$", re.I)
NUCLIDE_LATEX = re.compile(r"\\\(\{\}\^\{(\d+)\}_\{(\d+)\}\\mathrm\{([A-Za-z]+)\}\\\)")


def tokens(value):
    value = unicodedata.normalize("NFKC", value or "").casefold()
    value = value.translate(str.maketrans({"−": "-", "–": "-", "’": "'", "∕": "/", "⁄": "/"}))
    value = re.sub(r"(?<=\d)(?=(?:cm|mm|kg|m|g|s|v|a)\b)", " ", value)
    return re.findall(r"\w+(?:['.]\w+)*|[^\s|\w]", value)


def formula(value):
    value = re.sub(r"\\(?:mathrm|text|mathit)\{([^{}]+)\}", r"\1", value)
    value = re.sub(r"\\(?:d?frac)\{([^{}]+)\}\{([^{}]+)\}", r"\1/\2", value)
    value = value.replace(r"\times", "×").replace(r"\div", "÷").replace(r"\rightarrow", "→")
    value = re.sub(r"\\[, ;!]", "", value)
    return re.sub(r"[\s{}]", "", value).translate(str.maketrans("−–", "--"))


def bbox(row):
    return tuple(row[k] for k in ("x0", "y0", "x1", "y1"))


def coverage(a, b):
    x = max(0, min(a[2], b[2]) - max(a[0], b[0]))
    y = max(0, min(a[3], b[3]) - max(a[1], b[1]))
    return x * y / max(0.01, min((a[2]-a[0])*(a[3]-a[1]), (b[2]-b[0])*(b[3]-b[1])))


def coordinates(rows):
    return [(r["page_index"] + 1, bbox(r)) for r in rows]


def load(conn, paper_name=None, *, question_paper_only=False):
    tables = {row[0] for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    pair = conn.execute(
        """SELECT pd.paper_id,d.original_filename,lf.sha256 FROM paper_document pd
           JOIN document d ON d.id=pd.document_id JOIN local_file lf ON lf.id=d.file_id
           WHERE d.kind='question_paper' AND (? IS NULL OR d.original_filename=?)""",
        (paper_name, paper_name),
    ).fetchall()
    if len(pair) != 1:
        raise ValueError("Select exactly one question paper by its original PDF filename.")
    paper, name, digest = pair[0]
    parts = {}
    for row in conn.execute(
        """SELECT qp.*,q.source_key FROM question q JOIN question_part qp ON qp.revision_id=coalesce(
               q.active_revision_id,(SELECT qr.id FROM question_revision qr WHERE qr.question_id=q.id
                                     ORDER BY qr.revision_number DESC LIMIT 1)) WHERE q.paper_id=?""", (paper,),
    ):
        part = row["id"]
        choices = tuple(r[0] for r in conn.execute(
            "SELECT label FROM question_choice WHERE part_id=? ORDER BY position", (part,),
        ))
        areas = coordinates(conn.execute(
            """SELECT sr.* FROM source_region sr JOIN part_source ps ON sr.id=ps.region_id
               WHERE ps.part_id=? ORDER BY ps.position""", (part,),
        ))
        blocks = defaultdict(list)
        for block in conn.execute(
            """SELECT cb.*,ch.label FROM content_block cb LEFT JOIN question_choice ch ON ch.id=cb.choice_id
               WHERE cb.part_id=? ORDER BY cb.position,cb.id""", (part,),
        ):
            record = dict(block)
            block_id = record["id"]
            record["payload"] = json.loads(record["payload_json"])
            record["graphic_label"] = "figure_component" in tables and bool(conn.execute(
                "SELECT 1 FROM figure_component WHERE label_block_id=? LIMIT 1", (block["id"],),
            ).fetchone())
            record["areas"] = coordinates(conn.execute(
                """SELECT sr.* FROM block_source bs JOIN source_region sr ON sr.id=bs.region_id
                   WHERE bs.block_id=? ORDER BY bs.position""", (block_id,),
            ))
            record["math"] = [formula(r[0]) for r in conn.execute(
                "SELECT latex FROM content_math WHERE block_id=? ORDER BY char_start", (block_id,),
            )] if "content_math" in tables else []
            record["labels"] = {tuple(tokens(r[0])) for r in conn.execute(
                """SELECT cb.plain_text FROM figure_component fc JOIN content_block cb ON cb.id=fc.label_block_id
                   WHERE fc.figure_block_id=?""", (block_id,),
            ) if r[0]} if "figure_component" in tables else None
            record["components"] = [r[0] for r in conn.execute(
                """SELECT kind FROM figure_component WHERE figure_block_id=? AND kind<>'label' ORDER BY position""",
                (block_id,),
            )] if "figure_component" in tables else None
            record["paint"] = [paint["kind"] for r in conn.execute(
                "SELECT paint_manifest_json FROM figure_replay WHERE figure_block_id=?", (block_id,),
            ) for paint in json.loads(r[0])] if "figure_replay" in tables else []
            blocks[block["label"] or ""].append(record)
        text_anchors = {(page, str(line)) for group in blocks.values() for block in group
                        if block["kind"] in {"text", "equation"} and block["plain_text"]
                        for page, _ in block["areas"] for line in block["payload"].get("line_ids", [])}
        for group in blocks.values():
            for block in group:
                if block["kind"] not in FIGURES or not block["plain_text"]:
                    continue
                ids = {(page, str(line)) for page, _ in block["areas"]
                       for line in block["payload"].get("line_ids", [])}
                block["duplicate_figure_text"] = bool(ids and ids <= text_anchors)
        parts[row["source_key"], row["part_path"]] = (row, areas, choices, blocks)

    data = {"name": name, "hash": digest, "schemes": {}, "parts": parts, "marks": {}}
    if question_paper_only:
        return data
    data["schemes"] = {r["original_filename"]: r["sha256"] for r in conn.execute(
        """SELECT d.original_filename,lf.sha256 FROM paper_document pd
           JOIN document d ON d.id=pd.document_id JOIN local_file lf ON lf.id=d.file_id
           WHERE pd.paper_id=? AND d.kind='mark_scheme'""", (paper,),
    )}
    marks = defaultdict(list)
    for row in conn.execute(
        """SELECT me.*,d.original_filename FROM mark_entry me JOIN mark_scheme ms ON ms.id=me.scheme_id
           JOIN extraction_run er ON er.id=ms.extraction_run_id JOIN document d ON d.id=er.document_id
           JOIN paper_document pd ON pd.document_id=d.id WHERE pd.paper_id=?
           AND er.id=(SELECT max(id) FROM extraction_run WHERE document_id=d.id)
           ORDER BY me.position""", (paper,),
    ):
        rules = json.loads(row["rules_json"])
        links = sorted((r[0],r[1]) for r in conn.execute(
            """SELECT q.source_key,qp.part_path FROM part_mark_entry pme JOIN question_part qp ON qp.id=pme.part_id
               JOIN question_revision qr ON qr.id=qp.revision_id JOIN question q ON q.id=qr.question_id
               WHERE pme.entry_id=? AND pme.review_state<>'rejected'""", (row["id"],),
        ))
        areas = coordinates(conn.execute(
            """SELECT sr.* FROM mark_entry_source mes JOIN source_region sr ON sr.id=mes.region_id
               WHERE mes.entry_id=? ORDER BY mes.position""", (row["id"],),
        ))
        key = rules.get("correct_choice")
        answer = key if key and tokens(row["answer_text"]) in ([], tokens(key)) else row["answer_text"]
        marks[row["original_filename"], row["printed_label"]].append(
            (row["maximum_marks"], tokens(answer), tokens(row["guidance_text"]), links, areas))
    data["marks"] = marks
    return data


def written_words(block, key):
    text = block["plain_text"] or ""
    if block["graphic_label"] or block["kind"] in VISUALS or VISUAL_CAPTION.fullmatch(text.strip()):
        return []
    if not key[1]:
        text = re.sub(rf"^\s*{re.escape(key[0])}(?:\s+|$)", "", text)
    text = PART_PREFIX.sub("", text)
    text = NUCLIDE_LATEX.sub(lambda m: "".join(m.groups()), text)
    text = PRINTED_MARK.sub("", RESPONSE_DOTS.sub("", text)).replace("•", "")
    if not text.strip(". "):
        return []
    return tokens(text)


def stream(blocks, choice, written_key=None, child_groups=()):
    """Compare the delivered wording after removing display markers and duplicated figure text."""
    result = []
    seen = set()
    for block in blocks:
        if block.get("duplicate_figure_text"):
            continue
        value = written_words(block, written_key) if written_key else tokens(block["plain_text"])
        if not value:
            continue
        if written_key and block["kind"] in {"response_space", *VISUALS}:
            # A transcribed blank can repeat its prompt; figures can repeat a separately stored caption.
            joined = " ".join(value)
            if any(joined in " ".join(written_words(other, written_key))
                   for other in blocks if other["kind"] in {"text", "equation"}):
                continue
        if written_key and PART_PREFIX.match(block["plain_text"] or "") and any(
            " ".join(child_words).startswith(" ".join(value)) for child_words in child_groups
        ):
            continue
        if choice and value[0] == choice.casefold() and block["kind"] == "text":
            payload = block["payload"]
            if len(value) == 1 or payload.get("choice_marker"):
                value = value[1:]
        key = tuple(value), tuple(block["areas"])
        if key in seen:
            continue
        seen.add(key)
        result.extend(value)
    return result


def cell_rows(block, blocks):
    payload = block["payload"]
    cells = payload.get("cells")
    if cells is None and (detail := payload.get("model_detail")) and isinstance(detail, str):
        if detail.lstrip().startswith("{"):
            try:
                detail = json.loads(detail)
            except ValueError:
                detail = {}
            if isinstance(detail, dict) and isinstance(detail.get("rows"), list):
                header = detail.get("headers", detail.get("columns"))
                cells = ([header] if isinstance(header, list) else []) + detail["rows"]
        elif detail.startswith("Columns:") and "|" in detail:
            cells = [row.split("|") for row in detail.removeprefix("Columns:").splitlines()]
    if cells:
        header, *body = cells
        if body and header and not tokens(header[0]) and all(
            row and re.fullmatch("[A-D]", row[0] or "") for row in body
        ):
            return {"header": [tokens(cell) for cell in header[1:]],
                    "choices": {row[0]: [tokens(cell) for cell in row[1:]] for row in body}}
        return {"rows": [[tokens(RESPONSE_DOTS.sub("", str(cell) if cell is not None else "")) for cell in row] for row in cells]}
    text = block["plain_text"] or ""
    if " | " in text:
        header = [tokens(cell) for cell in text.split(" | ")]
        choices = {}
        for key, options in blocks.items():
            for option in options:
                fields = (option["plain_text"] or "").split(" | ")
                if key and len(fields) == len(header):
                    choices[key] = [tokens(cell) for cell in fields]
                    break
        return {"header": header, "choices": choices}
    return None


def describe(block):
    return {"id": block["id"], "kind": block["kind"], "regions": block["areas"]}


def label_words(labels):
    return Counter(token for phrase in labels for token in phrase)


def compare(reference, candidate):
    if reference["hash"] != candidate["hash"] or reference["schemes"] != candidate["schemes"]:
        raise ValueError("The databases must refer to the same original question and mark scheme PDFs.")
    differences = []
    metrics = Counter()
    written = any(path for _, path in reference["parts"].keys() | candidate["parts"].keys())

    def finding(category, reference_value=None, candidate_value=None, *, severity="semantic", **context):
        differences.append({"category": category, "severity": severity, **context,
                            "reference": reference_value, "heuristic": candidate_value})
        metrics["discrepancy:" + category] += 1

    def regions(expected, actual, context, category):
        if len(expected) != len(actual) or any(a[0] != b[0] for a, b in zip(expected, actual)):
            finding(category, expected, actual, **context)
        elif any(max(abs(x-y) for x,y in zip(a[1],b[1])) > TOLERANCE for a,b in zip(expected, actual)):
            significance = "layout" if all(coverage(a[1], b[1]) >= .75 for a,b in zip(expected, actual)) else "semantic"
            finding(category, expected, actual, severity=significance, **context)

    for side, data in (("reference", reference), ("heuristic", candidate)):
        metrics[side + ":questions"] = sum(not path for _, path in data["parts"])
        metrics[side + ":parts"] = len(data["parts"])
        metrics[side + ":marks"] = sum(map(len, data["marks"].values()))
        for _, _, choices, blocks in data["parts"].values():
            metrics[side + ":choices"] += len(choices)
            for group in blocks.values():
                for block in group:
                    metrics[side + ":blocks:" + block["kind"]] += 1
                    metrics[side + ":math"] += len(block["math"])
                    metrics[side + ":labels"] += len(block["labels"] or ())
                    metrics[side + ":paint:vector"] += block["paint"].count("vector")
                    metrics[side + ":paint:raster"] += block["paint"].count("raster")

    for key in sorted(reference["parts"].keys() | candidate["parts"].keys(), key=lambda k: (k[0].zfill(5), k[1])):
        context = {"document": reference["name"], "question": key[0], "part": key[1]}
        left, right = reference["parts"].get(key), candidate["parts"].get(key)
        if left is None or right is None:
            finding("missing_part" if right is None else "extra_part", bool(left), bool(right), **context)
            continue
        metrics["matched:parts"] += 1
        rpart, rareas, rchoices, rblocks = left
        hpart, hareas, hchoices, hblocks = right
        for field in ("response_kind", "maximum_marks", "position"):
            if rpart[field] != hpart[field]:
                if field == "maximum_marks" and None in (rpart[field], hpart[field]):
                    finding("part_" + field, rpart[field], hpart[field], severity="representation", **context)
                else:
                    finding("part_" + field, rpart[field], hpart[field], **context)
        regions(rareas, hareas, context, "part_region")
        if rchoices != hchoices:
            finding("choice_structure", rchoices, hchoices, **context)
        else:
            metrics["matched:choice_structure"] += 1

        for choice in sorted(rblocks.keys() | hblocks.keys()):
            ctx = {**context, "choice": choice or None}
            expected, actual = rblocks[choice], hblocks[choice]
            def child_groups(data):
                return [
                    [value for block in group for value in written_words(block, (label, path))]
                    for (label, path), (_, _, _, children) in data["parts"].items()
                    if label == key[0] and path != key[1] and (not key[1] or path.startswith(key[1] + "/"))
                    for group in children.values()
                ] if written else []
            a = stream(expected, choice, key if written else None, child_groups(reference))
            b = stream(actual, choice, key if written else None, child_groups(candidate))
            refs, candidates = [describe(x) for x in expected], [describe(x) for x in actual]
            if a != b:
                removed, added = Counter(a) - Counter(b), Counter(b) - Counter(a)
                if removed or added:
                    finding("text", dict(removed), dict(added), reference_blocks=refs,
                            heuristic_blocks=candidates, **ctx)
                else:
                    finding("reading_order", " ".join(a), " ".join(b), severity="layout", **ctx)
            else:
                metrics["matched:text_groups"] += 1
            am = [math for block in expected for math in block["math"]]
            bm = [math for block in actual for math in block["math"]]
            if am != bm:
                severity = "representation" if written and not am else "semantic"
                finding("mathematics", am, bm, severity=severity, reference_blocks=refs, heuristic_blocks=candidates, **ctx)
            metrics["matched:math"] += sum((Counter(am) & Counter(bm)).values())

            aval = [block for block in expected if block["kind"] in VISUALS]
            bval = [block for block in actual if block["kind"] in VISUALS]
            for block in aval:
                possible = [(coverage(a_box, b_box), other) for other in bval
                            for ap, a_box in block["areas"] for bp, b_box in other["areas"] if ap == bp]
                score, other = max(possible, key=lambda pair: pair[0], default=(0, None))
                if score < .45:
                    finding("missing_visual", describe(block), **ctx)
                    continue
                bval.remove(other)
                metrics["matched:visuals"] += 1
                pair = {**ctx, "reference_block": block["id"], "heuristic_block": other["id"]}
                if block["kind"] != other["kind"]:
                    finding("classification", block["kind"], other["kind"], **pair)
                regions(block["areas"], other["areas"], pair, "visual_region")
                if block["labels"] is not None and other["labels"] is not None and label_words(block["labels"]) != label_words(other["labels"]):
                    finding("figure_labels", sorted(block["labels"] - other["labels"]),
                            sorted(other["labels"] - block["labels"]), **pair)
                if block["paint"] and Counter(block["paint"]) != Counter(other["paint"]):
                    finding("graphic_components", dict(Counter(block["paint"])), dict(Counter(other["paint"])), **pair)
                elif block["paint"] and block["paint"] != other["paint"]:
                    finding("graphic_order", block["paint"], other["paint"], severity="layout", **pair)
                elif block["components"] is not None and other["components"] is not None and set(block["components"]) != set(other["components"]):
                    finding("component_storage", sorted(set(block["components"])),
                            sorted(set(other["components"])), severity="representation", **pair)
                if block["kind"] == other["kind"] == "table":
                    av, bv = cell_rows(block, rblocks), cell_rows(other, hblocks)
                    if av == bv and av is not None:
                        metrics["matched:tables"] += 1
                    elif av != bv:
                        significance = "representation" if av is None or bv is None or av.keys() != bv.keys() else "semantic"
                        finding("table_cells", av, bv, severity=significance, **pair)
            for other in bval:
                finding("extra_visual", candidate_value=describe(other), **ctx)

            # An exact semantic anchor can be compared despite different neighbouring block segmentation.
            matched = set()
            for block in expected:
                value = tokens(block["plain_text"])
                if block["kind"] in VISUALS or not value:
                    continue
                options = [other for other in actual if other["id"] not in matched and
                           other["kind"] not in VISUALS and tokens(other["plain_text"]) == value]
                if options and block["areas"]:
                    other = max(options, key=lambda x: max(
                        (coverage(a, b) for ap, a in block["areas"] for bp, b in x["areas"] if ap == bp), default=0))
                    matched.add(other["id"])
                    regions(block["areas"], other["areas"],
                            {**ctx, "reference_block": block["id"], "heuristic_block": other["id"]}, "text_region")

    for key in sorted(reference["marks"].keys() | candidate["marks"].keys()):
        a, b = reference["marks"].get(key, []), candidate["marks"].get(key, [])
        ctx = {"document": key[0], "question": key[1]}
        if [row[:4] for row in a] != [row[:4] for row in b]:
            finding("mark_alignment", [row[:4] for row in a], [row[:4] for row in b], **ctx)
        else:
            metrics["matched:mark_entries"] += len(a)
        for old, new in zip(a, b):
            regions(old[4], new[4], ctx, "mark_region")

    return {"document": reference["name"], "source_sha256": reference["hash"], "coordinate_tolerance_pt": TOLERANCE,
            "metrics": dict(sorted(metrics.items())), "findings": differences}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reference", type=Path)
    parser.add_argument("heuristic", type=Path)
    parser.add_argument("--paper", help="Original question-paper filename when the reference contains several papers")
    parser.add_argument("--question-paper-only", action="store_true")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    with closing(read_database(args.reference)) as ref, closing(read_database(args.heuristic)) as local:
        reference = load(ref, args.paper, question_paper_only=args.question_paper_only)
        report = compare(reference, load(local, reference["name"], question_paper_only=args.question_paper_only))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report["metrics"], sort_keys=True))


if __name__ == "__main__":
    main()
