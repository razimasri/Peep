"""Conservative table mark-scheme capture, independent of subject and identity.

Rows are marking groups, never a list of independently awardable points. All
page evidence is retained, including content outside recognized tables.
"""
import re

from .layout_common import normalize, union

LABEL = re.compile(r"\d+(?:\([a-zivx]+\))*", re.I)


def extract_scheme(evidence):
    entries, used, issues = [], set(), []
    for page, data in enumerate(evidence):
        lines = data["lines"]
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
                y0 = label["bbox"][1] - 2
                y1 = candidates[index + 1][1]["bbox"][1] - 2 if index + 1 < len(candidates) else bottom
                owned = [(k, l) for k, l in lines.items() if y0 <= l["bbox"][1] < y1
                         and l["bbox"][0] >= header["bbox"][0] - 3]
                answer_lines, mark_lines, guide_lines = [], [], []
                for k, l in owned:
                    if k == key:
                        continue
                    # PDF lines can span both the allocation and guidance cells.
                    for span in l["spans"]:
                        if not span["text"].strip():
                            continue
                        fragment = {"spans": [span]}
                        x = span["bbox"][0]
                        if guidance and x >= marks["bbox"][2] + 10:
                            guide_lines.append(fragment)
                        elif x >= marks["bbox"][0] - 3:
                            mark_lines.append(fragment)
                        elif x > label_right:
                            answer_lines.append(fragment)
                text = "\n".join(normalize(l) for l in answer_lines)
                marking = "\n".join(normalize(l) for l in mark_lines)
                maximum = int(marking) if re.fullmatch(r"\d+", marking) else None
                simple_key = bool(re.fullmatch(r"[ABCD]", text) and maximum == 1 and not guide_lines)
                unresolved = [] if simple_key else ["marking_logic_not_interpreted"]
                if maximum is None:
                    unresolved.append("non_scalar_or_missing_mark_allocation")
                entry = {"printed_label": label["text"].strip(), "maximum_marks": maximum,
                         "answer_text": text, "guidance_text": "\n".join(normalize(l) for l in guide_lines) or None,
                         "rules": {"schema_version": 1, "kind": "choice" if simple_key else "marking_group",
                                   "allocation_text": marking, "unresolved": unresolved,
                                   "source": {"page_index": page, "line_ids": [k for k, l in owned]}}}
                if simple_key:
                    entry["rules"]["correct_choice"] = text
                entry["bbox"] = union(l["bbox"] for k, l in owned)
                entries.append(entry)
                used.update((page, k) for k, l in owned)
    variant = "answer_table" if entries else "unresolved_source"
    if not entries:
        issues.append({"reason": "No supported answer table; source structure unresolved"})
    if any(e["rules"]["unresolved"] for e in entries):
        issues.append({"reason": "Marking groups preserved; conditional scoring is not interpreted"})
    # This includes cover notices, general rules, continuation pages, rubrics,
    # headers and footers. Do not guess that unassigned content is disposable.
    unassigned = [{"page_index": p, "line_ids": [k for k in d["lines"] if (p, k) not in used]}
                  for p, d in enumerate(evidence)]
    return {"schema_version": 1, "variant": variant, "entries": entries,
            "pages": evidence, "unassigned": unassigned, "issues": issues}


def store_scheme(store, document, run, evidence):
    """Use existing relational entries and additive JSON; no inferred QP links."""
    import json
    result = extract_scheme(evidence)
    if "structure_json" not in {r[1] for r in store.conn.execute("PRAGMA table_info(mark_scheme)")}:
        store.conn.execute("ALTER TABLE mark_scheme ADD COLUMN structure_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(structure_json))")
    guidance = "\n".join(normalize(evidence[item["page_index"]]["lines"][k])
                         for item in result["unassigned"] for k in item["line_ids"])
    scheme = store.insert("mark_scheme", extraction_run_id=run, general_guidance=guidance or None,
                          structure_json=json.dumps({k: v for k, v in result.items() if k != "entries"}, ensure_ascii=False))
    for position, entry in enumerate(result["entries"]):
        row = store.insert("mark_entry", scheme_id=scheme, position=position,
                           **{k: entry[k] for k in ("printed_label", "maximum_marks", "answer_text", "guidance_text")},
                           rules_json=json.dumps(entry["rules"], ensure_ascii=False))
        region = store.region(document, entry["rules"]["source"]["page_index"], entry["bbox"])
        store.insert("mark_entry_source", entry_id=row, position=0, region_id=region)
    store.issues.extend(result["issues"])
    return result
