"""Small explicit marking-rule grammar; unknown language remains unresolved.

Candidates carry no inferred independent mark value. Every rule retains its
source wording. This is not a general natural-language scoring interpreter.
"""
import re

NUMBERS = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8}


def semantic_rules(entry, code_legend=None):
    if entry["rules"].get("kind") == "choice":
        return {"version": 1, "rules": [{"kind": "correct_choice", "choice": entry["rules"]["correct_choice"]}], "interpretation": "complete"}
    text = entry["answer_text"] + "\n" + (entry["guidance_text"] or "")
    rules = []
    allocation_text = entry["rules"].get("allocation_text", "")
    # A, B, C and M describe different scoring roles. Preserve each printed
    # code and its parentheses; do not sum them or infer their dependencies.
    codes = list(re.finditer(r"(?<![A-Za-z0-9])(\()?([ABCM])(\d+)(\))?(?![A-Za-z0-9])", allocation_text))
    if codes and all(bool(m[1]) == bool(m[4]) for m in codes):
        code_legend = code_legend or {}
        rules.append({"kind": "marking_codes", "codes": [
            {"code": m[2], "marks": int(m[3]), "role": code_legend.get(m[2], {}).get("role", "unknown"),
             "legend_source": code_legend.get(m[2], {}).get("source"),
             "parenthesized": bool(m[1]), "source_text": m[0]} for m in codes],
            "source_text": allocation_text, "combination": "unresolved"})
    allocations = entry["rules"].get("printed_allocations", [])
    for allocation in allocations:
        if allocation["is_cap"]:
            rules.append({"kind": "group_cap", "maximum": allocation["marks"],
                          "evidence": {"line_id": allocation["line_id"]}})
    for selection in re.finditer(r"\b(?:any\s+)?(one|two|three|four|five|six|seven|eight|\d+)(?:\s+(?:advantage|disadvantage))?\s+(?:from|of the following)\s*:?", text, re.I):
        number = NUMBERS.get(selection[1].lower(), int(selection[1]) if selection[1].isdigit() else None)
        rules.append({"kind": "select_up_to", "count": number, "source_text": selection[0]})
    for match in re.finditer(r"(?:all\s+)?(\d+)(?:\s*[/–-]\s*(\d+))?\s+correct\s*=\s*(\d+)\s+marks?", text, re.I):
        rules.append({"kind": "count_to_marks", "correct": [int(match[1]), int(match[2] or match[1])],
                      "marks": int(match[3]), "source_text": match[0]})
    for match in re.finditer(r"\bdependent on (?:answer to\s*)?((?:\([a-zivx]+\)\s*)+)", text, re.I):
        root = re.match(r"\d+", entry["printed_label"])[0]
        rules.append({"kind": "dependency_reference", "label": root + re.sub(r"\s+", "", match[1]),
                      "condition": "unresolved", "source_text": match[0]})
    for match in re.finditer(r"\b(?:NO\s+ecf|ecf|error carried forward)\b", text, re.I):
        rules.append({"kind": "no_error_carried_forward" if match[0].lower().startswith("no") else "error_carried_forward",
                      "scope": "source_phrase", "source_text": match[0]})
    combination = re.fullmatch(r"\s*(\d+)\s+AND\s+(\d+)\s*;?\s*", text)
    if combination:
        rules.append({"kind": "required_combination", "responses": [combination[1], combination[2]], "source_text": combination[0].strip()})
    for match in re.finditer(r"±\s*(\d+(?:\.\d+)?)\s*(°|mm|cm|m|s)(?![A-Za-z])", text):
        rules.append({"kind": "numeric_tolerance", "absolute": float(match[1]),
                      "unit": "degree" if match[2] == "°" else match[2], "source_text": match[0]})
    guidance = entry["guidance_text"] or ""
    if re.search(r"(?m)^\s*OR\s*$", guidance):
        rules.append({"kind": "alternative_methods", "branches": [t.strip() for t in re.split(r"(?m)^\s*OR\s*$", guidance)],
                      "maximum": entry["maximum_marks"], "independent_awards": False})
    # The planning grammar identifies requirements, not a licence to sum every
    # item. Section membership is retained through source order and IDs.
    planning = re.search(r"one mark from each section and any (\w+) others", text, re.I)
    if planning and planning[1].lower() in NUMBERS:
        rules.append({"kind": "required_sections", "minimum_per_section": 1,
                      "additional_marks": NUMBERS[planning[1].lower()], "source_text": planning[0],
                      "section_membership": "unresolved"})
    return {"version": 1, "rules": rules, "interpretation": "partial" if rules else "unresolved"}
