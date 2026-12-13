"""Indented marking outlines constrained by an independently extracted QP.

This recognizes printed identifiers, not answer content. Unrecognized material
remains in source evidence. No question hierarchy is created from a scheme.
"""
import re

from .layout_common import normalize, union

PARTS = re.compile(r"^\s*((?:\((?:[a-z]|[ivx]{2,4})\)\s*)+)")
ALLOCATION = re.compile(r"\[\s*(max\s*)?(\d+)\s*\]", re.I)
TOTAL = re.compile(r"\[\s*Total\s*:\s*(\d+)\s*\]", re.I)


def outline_entries(evidence, structure=()):
    known = {p["label"]: p for p in structure}
    roots = {re.match(r"\d+", label)[0] for label in known}
    entries, used, current, root, parent = [], set(), None, None, ""
    root_left = None
    for page, data in enumerate(evidence):
        pending_root = None
        # Require the historical header, so prose and modern tables are not
        # accidentally routed through the outline grammar.
        header_lines = [l for l in data["lines"].values() if l["bbox"][1] < data["height"] * .08]
        if not any("Mark Scheme" in l["text"] for l in header_lines) or not any(l["text"].strip() == "Syllabus" for l in header_lines):
            continue
        top = max(l["bbox"][3] for l in header_lines)
        body = [(k, l) for k, l in data["lines"].items() if top < l["bbox"][1] < data["height"] * .91]
        candidates = [(k, l) for k, l in body if re.fullmatch(r"[1-9]\d?", l["text"].strip())
                      and l["bbox"][0] < data["width"] * .15
                      and (not roots or l["text"].strip() in roots)]
        if candidates:
            root_left = min(l["bbox"][0] for k, l in candidates)
        if root_left is None:
            continue
        anchors = [l for k, l in body if PARTS.match(normalize(l))
                   and l["bbox"][0] < root_left + max(s["size"] for s in l["spans"]) * 5.5]

        def order(item):
            line = item[1]
            y = line["bbox"][1]
            # Superscript charges can have a slightly earlier top than the
            # identifier on their own row. Associate by the printed baseline
            # neighborhood before sorting left-to-right, not by raw top alone.
            anchor = next((a for a in anchors if abs(a["bbox"][1] - y) < max(s["size"] for s in a["spans"]) * .45), None)
            return (anchor["bbox"][1] if anchor else y), line["bbox"][0]

        for key, line in sorted(body, key=order):
            text, x = normalize(line), line["bbox"][0]
            size = max((s["size"] for s in line["spans"]), default=10)
            if re.fullmatch(r"[1-9]\d?", text) and abs(x - root_left) < size * .5:
                root, parent, current = text, "", None
                pending_root = (key, line)
                continue
            if TOTAL.search(text):
                if current:
                    current["rules"]["question_total_text"] = text
                current = None
                continue
            marker = PARTS.match(text) if root and x < root_left + size * 5.5 else None
            if marker:
                tokens = re.findall(r"\(([a-z]+)\)", marker[1])
                direct = root + "".join(f"({t})" for t in tokens)
                nested = root + (f"({parent})" if parent else "") + "".join(f"({t})" for t in tokens)
                label = nested if len(tokens) == 1 and parent and (not known or nested in known) and x > root_left + size * 3 else direct
                if known and label not in known:
                    # A printed but unmatched identifier is evidence of a QP or
                    # scheme discrepancy, not permission to discard the row.
                    label = nested if len(tokens) == 1 and parent and x > root_left + size * 3 else direct
                if len(tokens) > 1 or label == direct:
                    parent = tokens[0]
                current = {"printed_label": label, "maximum_marks": None, "answer_text": "", "guidance_text": None,
                           "rules": {"schema_version": 1, "kind": "marking_group", "allocation_text": "",
                                     "unresolved": ["marking_logic_not_interpreted"],
                                     "source": {"page_index": page, "line_ids": [], "region_coordinates": "displayed_page"},
                                     "printed_allocations": []}, "_lines": [], "_texts": []}
                entries.append(current)
                if pending_root is not None:
                    root_key, root_line = pending_root
                    current["rules"]["source"]["line_ids"].append(root_key)
                    current["_lines"].append(root_line)
                    used.add((page, root_key))
                    pending_root = None
                text = text[marker.end():].strip()
            if current is None or current["rules"]["source"]["page_index"] != page:
                continue
            allocations = list(ALLOCATION.finditer(text))
            current["rules"]["printed_allocations"].extend(
                {"marks": int(m[2]), "is_cap": bool(m[1]), "line_id": key} for m in allocations)
            current["rules"]["source"]["line_ids"].append(key)
            current["_lines"].append(line)
            current["_texts"].append(ALLOCATION.sub("", text).strip())
            used.add((page, key))
    for entry in entries:
        entry["answer_text"] = "\n".join(t for t in entry.pop("_texts") if t)
        entry["bbox"] = union(l["bbox"] for l in entry.pop("_lines"))
        allocations = entry["rules"]["printed_allocations"]
        caps = [a["marks"] for a in allocations if a["is_cap"]]
        if len(caps) == 1:
            entry["maximum_marks"] = caps[0]
        elif len(allocations) == 1:
            entry["maximum_marks"] = allocations[0]["marks"]
        elif entry["printed_label"] in known and known[entry["printed_label"]].get("maximum_marks") is not None:
            entry["maximum_marks"] = known[entry["printed_label"]]["maximum_marks"]
            entry["rules"]["maximum_origin"] = "question_paper"
        entry["rules"]["allocation_text"] = " ".join(f"[{'max ' if a['is_cap'] else ''}{a['marks']}]" for a in allocations)
        if entry["maximum_marks"] is None:
            entry["rules"]["unresolved"].append("non_scalar_or_missing_mark_allocation")
    return entries, used
