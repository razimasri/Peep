"""Conservative table mark-scheme capture, independent of subject and identity.

Rows are marking groups, never a list of independently awardable points. All
page evidence is retained, including content outside recognized tables.
"""
import re
from copy import deepcopy

from .layout_common import normalize, union
from importers.pdf_structure import content_lines, answer_table_rows

LABEL = re.compile(r"\d+(?:\([a-zivx]+\))*", re.I)


def marking_code_legend(evidence):
    """Recognise roles only when their descriptions are printed in this scheme."""
    descriptions = {"A": ("final_answer", r"Final answer marks"),
                    "B": ("independent", r"Independent marks"),
                    "C": ("compensatory", r"Compensatory marks"),
                    "M": ("method", r"Method marks")}
    result = {}
    for page, data in enumerate(evidence):
        lines = data["lines"]
        for code, (role, pattern) in descriptions.items():
            headings = [key for key, line in lines.items() if re.fullmatch(rf"{code}\s+marks", line["text"].strip(), re.I)]
            descriptions_found = [key for key, line in lines.items() if re.search(pattern, line["text"], re.I)]
            if headings and descriptions_found:
                result[code] = {"role": role, "source": {"page_index": page,
                                "line_ids": [headings[0], descriptions_found[0]]}}
    return result


def reading_coordinates(data):
    """Analyze quarter-turn text in displayed coordinates; retain native evidence.

    PyMuPDF text coordinates are unrotated even when page.rect is rotated.
    This is scheme-local analysis and does not alter shared page-text behavior.
    """
    rotation = data["rotation"] % 360
    if not rotation:
        return data
    result = deepcopy(data)
    if rotation in (90, 270):
        result["width"], result["height"] = data["height"], data["width"]

    def point(x, y):
        if rotation == 90:
            return data["height"] - y, x
        if rotation == 180:
            return data["width"] - x, data["height"] - y
        return y, data["width"] - x

    def box(bounds):
        points = [point(x, y) for x in (bounds[0], bounds[2]) for y in (bounds[1], bounds[3])]
        return min(p[0] for p in points), min(p[1] for p in points), max(p[0] for p in points), max(p[1] for p in points)

    for line in result["lines"].values():
        line["bbox"] = box(line["bbox"])
        for span in line["spans"]:
            span["bbox"] = box(span["bbox"])
            span["origin"] = point(*span["origin"])
    result["lines"] = dict(sorted(result["lines"].items(), key=lambda item: (round(item[1]["bbox"][1] / 3), item[1]["bbox"][0])))
    return result


def extract_scheme(evidence, question_structure=()):
    entries, used, issues = [], set(), []
    for page, original in enumerate(evidence):
        data = reading_coordinates(original)
        lines = content_lines(data["lines"])
        # Both the completeness check and the parser traverse these rows.
        tagged_rows = list(answer_table_rows(data))
        # Some PDFs tag only the first physical row of a multi-row answer.
        # Fall back to the visual table when text between tagged questions is
        # omitted by the tags; retaining incomplete tagged rows loses evidence.
        tagged_ids = {key for row in tagged_rows for key in row["line_ids"]}
        headers_present = any(line["text"].strip() == "Question" for line in lines.values())
        if tagged_rows and headers_present:
            tops = [lines[key]["bbox"][1] for row in tagged_rows for key in row["line_ids"] if key in lines]
            if tops and any(key not in tagged_ids and min(tops) <= line["bbox"][1] < data["height"] * .92
                            and line["bbox"][0] > data["width"] * .12
                            and line["text"].strip() not in {"Question", "Answer", "Mark", "Marks"}
                            for key, line in lines.items()):
                tagged_rows = []
        for row in tagged_rows:
            values = row["values"]
            label, answer, marking = (values[k] for k in ("question", "answer", "marks"))
            if not LABEL.fullmatch(label) or not answer:
                continue
            maximum = int(marking) if re.fullmatch(r"\d+", marking) else None
            guidance_text = values.get("guidance", "")
            simple = bool(re.fullmatch("[ABCD]", answer) and maximum == 1 and not guidance_text)
            unresolved = [] if simple else ["marking_logic_not_interpreted"]
            if maximum is None:
                unresolved.append("non_scalar_or_missing_mark_allocation")
            rules = {"schema_version": 1, "kind": "choice" if simple else "marking_group",
                     "allocation_text": marking, "unresolved": unresolved,
                     "source": {"page_index": page, "line_ids": row["line_ids"],
                                "region_coordinates": "displayed_page", "method": "pdf_structure",
                                "table_id": row["table"], "row_id": row["row"]}}
            if simple:
                rules["correct_choice"] = answer
            entries.append({"printed_label": label, "maximum_marks": maximum,
                            "answer_text": answer, "guidance_text": guidance_text or None,
                            "rules": rules, "bbox": union(lines[k]["bbox"] for k in row["line_ids"])})
            used.update((page, k) for k in row["line_ids"])
        headers = []
        for key, line in lines.items():
            if line["text"].strip() != "Question":
                continue
            peers = [(k, l) for k, l in lines.items()
                     if abs(l["bbox"][1] - line["bbox"][1]) < 3]
            answer = next((l for k, l in peers if l["text"].strip() == "Answer"), None)
            marks = next((l for k, l in peers if l["text"].strip() in {"Mark", "Marks"}), None)
            if answer and marks and line["bbox"][0] < answer["bbox"][0] < marks["bbox"][0]:
                guidance = next((l for k, l in peers if l["text"].strip() in
                                 {"Guidance", "Partial Marks", "Additional Guidance"}), None)
                headers.append((line, marks, guidance))
        for h, (header, marks, guidance) in enumerate(headers):
            top = header["bbox"][3]
            bottom = headers[h + 1][0]["bbox"][1] if h + 1 < len(headers) else data["height"] * .92
            # Question labels are confined to the physical question column.
            label_right = header["bbox"][2] + 2
            candidates = [(k, l) for k, l in lines.items() if top < l["bbox"][1] < bottom
                          and l["bbox"][0] < label_right and LABEL.fullmatch(l["text"].strip())]
            candidates.sort(key=lambda item: item[1]["bbox"][1])
            for index, (key, label) in enumerate(candidates):
                if (page, key) in used:
                    continue
                y0 = label["bbox"][1] - 2
                y1 = candidates[index + 1][1]["bbox"][1] - 2 if index + 1 < len(candidates) else bottom
                owned = [(k, l) for k, l in lines.items() if y0 <= l["bbox"][1] < y1
                         and l["bbox"][0] >= header["bbox"][0] - 3 and (page, k) not in used]
                answer_lines, mark_lines, guide_lines = [], [], []
                for k, l in owned:
                    if k == key:
                        continue
                    # PDF lines can span both the allocation and guidance cells.
                    cells = [[], [], []]
                    for span in l["spans"]:
                        if not span["text"].strip():
                            continue
                        x = span["bbox"][0]
                        if guidance and x >= marks["bbox"][2] + (marks["bbox"][3] - marks["bbox"][1]) * .5:
                            cells[2].append(span)
                        elif x >= marks["bbox"][0] - 3:
                            cells[1].append(span)
                        elif x > label_right:
                            cells[0].append(span)
                    for spans, destination in zip(cells, (answer_lines, mark_lines, guide_lines)):
                        if spans:
                            destination.append({"spans": spans})
                text = "\n".join(normalize(l) for l in answer_lines)
                marking = "\n".join(normalize(l) for l in mark_lines)
                guidance_text = "\n".join(normalize(l) for l in guide_lines)
                # Some PDFs put the scalar allocation and the first rubric code
                # in a single span crossing a cell boundary (e.g. "2 B1").
                # Only split an otherwise single allocation line with an
                # explicit marking-code suffix; never sum method/accuracy marks.
                combined = re.fullmatch(r"(\d+)\s+((?:[MAB]\d+|FT|SC\d+)\b[^\n]*)", marking) if guidance else None
                if combined:
                    marking = combined[1]
                    guidance_text = combined[2] + (" " + guidance_text if guidance_text else "")
                maximum = int(marking) if re.fullmatch(r"\d+", marking) else None
                simple_key = bool(re.fullmatch(r"[ABCD]", text) and maximum == 1 and not guide_lines)
                unresolved = [] if simple_key else ["marking_logic_not_interpreted"]
                if maximum is None:
                    unresolved.append("non_scalar_or_missing_mark_allocation")
                entry = {"printed_label": label["text"].strip(), "maximum_marks": maximum,
                         "answer_text": text, "guidance_text": guidance_text or None,
                         "rules": {"schema_version": 1, "kind": "choice" if simple_key else "marking_group",
                                   "allocation_text": marking, "unresolved": unresolved,
                                   "source": {"page_index": page, "line_ids": [k for k, l in owned],
                                              "region_coordinates": "displayed_page"}}}
                if simple_key:
                    entry["rules"]["correct_choice"] = text
                entry["bbox"] = union(l["bbox"] for k, l in owned)
                entries.append(entry)
                used.update((page, k) for k, l in owned)
    variant = "answer_table" if entries else "unresolved_source"
    if not entries:
        from .scheme_columns import column_entries
        entries, column_used = column_entries([{**d, "lines": content_lines(d["lines"])} for d in evidence])
        used.update(column_used)
        if entries:
            variant = "scoped_answer_columns"
    if not entries:
        from .scheme_outline import outline_entries
        entries, outline_used = outline_entries([{**d, "lines": content_lines(d["lines"])} for d in evidence], question_structure)
        used.update(outline_used)
        if entries:
            variant = "indented_outline"
    if not entries:
        issues.append({"reason": "No supported mark-scheme layout; source structure unresolved"})
    if any(e["rules"]["unresolved"] for e in entries):
        issues.append({"reason": "Marking groups preserved; some scoring logic remains unresolved"})
    from .scheme_semantics import semantic_rules
    legend = marking_code_legend(evidence)
    for entry in entries:
        entry["rules"]["semantics"] = semantic_rules(entry, legend)
        label = entry["printed_label"]
        targets = [p for p in question_structure if p["label"] == label
                   and (not entry.get("paper_scope") or p.get("paper_scope") == entry["paper_scope"])]
        entry["rules"]["associations"] = [{"label": p["label"], "state": "proposed", "scope": "subtree"
                                              if any(o["label"].startswith(label + "(") for o in question_structure) else "part"} for p in targets]
    # This includes cover notices, general rules, continuation pages, rubrics,
    # headers and footers. Do not guess that unassigned content is disposable.
    unassigned = [{"page_index": p, "line_ids": [k for k in d["lines"] if (p, k) not in used]}
                  for p, d in enumerate(evidence)]
    return {"schema_version": 1, "variant": variant, "entries": entries,
            "pages": evidence, "unassigned": unassigned, "issues": issues}


def ensure_scheme_schema(conn):
    """Additive, transactional migration; legacy structure remains unknown."""
    if "structure_json" not in {r[1] for r in conn.execute("PRAGMA table_info(mark_scheme)")}:
        conn.execute("ALTER TABLE mark_scheme ADD COLUMN structure_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(structure_json))")


def store_scheme(store, document, run, evidence, *, paper=None):
    """Use existing relational entries and additive JSON; no inferred QP links."""
    import json
    from importers.scheme_alignment import question_structure, align_scheme
    structure = question_structure(store.conn, paper) if paper is not None else []
    result = extract_scheme(evidence, structure)
    config = store.conn.execute("SELECT configuration_json FROM extraction_run WHERE id=?", (run,)).fetchone()
    store.conn.execute("UPDATE extraction_run SET configuration_json=? WHERE id=?",
                       (json.dumps({**json.loads(config[0]), "question_inputs": structure}), run))
    ensure_scheme_schema(store.conn)
    semantic = [content_lines(data["lines"]) for data in evidence]
    guidance = "\n".join(normalize(semantic[item["page_index"]][k])
                         for item in result["unassigned"] for k in item["line_ids"]
                         if k in semantic[item["page_index"]])
    scheme = store.insert("mark_scheme", extraction_run_id=run, general_guidance=guidance or None,
                          structure_json=json.dumps({k: v for k, v in result.items() if k != "entries"}, ensure_ascii=False))
    for position, entry in enumerate(result["entries"]):
        row = store.insert("mark_entry", scheme_id=scheme, position=position,
                           **{k: entry[k] for k in ("printed_label", "maximum_marks", "answer_text", "guidance_text")},
                           rules_json=json.dumps(entry["rules"], ensure_ascii=False))
        source = entry["rules"]["source"]
        page = source["page_index"]
        # Analysis can use rotated display coordinates; source regions always
        # refer to the original unrotated page and retained line geometry.
        box = (union(semantic[page][k]["bbox"] for k in source["line_ids"])
               if source.get("region_coordinates") == "displayed_page" else entry["bbox"])
        region = store.region(document, page, box)
        store.insert("mark_entry_source", entry_id=row, position=0, region_id=region)
    store.issues.extend(result["issues"])
    align_scheme(store.conn, scheme, paper)
    return result
