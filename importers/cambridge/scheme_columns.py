"""Headerless answer/allocation/guidance columns with printed paper scopes."""
from collections import Counter
import re

from .layout_common import normalize, union

MARKER = re.compile(r"^(?:(\d{1,2})(?:\s*\(([a-z])\))?|\(([a-z])\))$")


def column_entries(evidence):
    entries, used, current_roots = [], set(), {}
    for page, data in enumerate(evidence):
        lines = data["lines"]
        headers = [(k, l) for k, l in lines.items() if l["bbox"][1] < data["height"] * .08]
        paper_header = next((l for k, l in headers if l["text"].strip() == "Paper"), None)
        syllabus_header = next((l for k, l in headers if l["text"].strip() == "Syllabus"), None)
        if not paper_header or not syllabus_header:
            continue
        paper = next((l["text"].strip() for k, l in headers if l["bbox"][1] > paper_header["bbox"][3]
                      and abs(l["bbox"][0] - paper_header["bbox"][0]) < 25 and re.fullmatch(r"\d{2}", l["text"].strip())), None)
        codes = next((re.findall(r"\d{4}", l["text"]) for k, l in headers if l["bbox"][1] > syllabus_header["bbox"][3]
                      and abs(l["bbox"][0] - syllabus_header["bbox"][0]) < 25 and re.search(r"\b\d{4}\b", l["text"])), [])
        if not paper or not codes:
            continue
        scope = "+".join(codes) + "/" + paper
        top = max(l["bbox"][3] for k, l in headers)
        body = [(k, l) for k, l in lines.items() if top < l["bbox"][1] < data["height"] * .91]
        numeric = Counter(round(l["bbox"][0], 0) for k, l in body if re.fullmatch(r"\d{1,2}", l["text"].strip())
                          and data["width"] * .3 < l["bbox"][0] < data["width"] * .7)
        if not numeric or numeric.most_common(1)[0][1] < 3 or any("[" in l["text"] for k, l in body):
            continue
        mark_x = numeric.most_common(1)[0][0]
        markers = [(k, l, MARKER.fullmatch(l["text"].strip())) for k, l in body if l["bbox"][0] < data["width"] * .14 and MARKER.fullmatch(l["text"].strip())]
        markers.sort(key=lambda item: item[1]["bbox"][1])
        for index, (key, marker, match) in enumerate(markers):
            root = match[1] or current_roots.get(scope)
            if root is None:
                continue
            current_roots[scope] = root
            part = match[2] or match[3]
            label = root + (f"({part})" if part else "")
            size = max(s["size"] for s in marker["spans"])
            y0 = marker["bbox"][1] - size * .4
            y1 = markers[index + 1][1]["bbox"][1] - size * .4 if index + 1 < len(markers) else data["height"] * .91
            owned = [(k, l) for k, l in body if y0 <= l["bbox"][1] < y1]
            answers, allocations, guidance = [], [], []
            for k, line in owned:
                if k == key:
                    continue
                x = line["bbox"][0]
                destination = guidance if x >= mark_x + size * 2 else allocations if x >= mark_x - size else answers
                destination.append(normalize(line))
            marking = "\n".join(allocations)
            scalar = re.fullmatch(r"(\d+)\s+(ft|cao|oe)\b", marking, re.I)
            if scalar:
                marking = scalar[1]
                guidance.insert(0, scalar[2])
            entries.append({"printed_label": label, "paper_scope": scope,
                            "maximum_marks": int(marking) if marking.isdigit() else None,
                            "answer_text": "\n".join(answers), "guidance_text": "\n".join(guidance) or None,
                            "rules": {"schema_version": 1, "kind": "marking_group", "paper_scope": scope,
                                      "allocation_text": marking, "unresolved": ["marking_logic_not_interpreted", "scoped_question_paper_alignment_required"],
                                      "source": {"page_index": page, "line_ids": [k for k, l in owned], "region_coordinates": "displayed_page"}},
                            "bbox": union(l["bbox"] for k, l in owned)})
            used.update((page, k) for k, l in owned)
    return entries, used
