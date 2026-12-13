"""Text/geometry-only research harness; outputs private, ignored review artifacts.

Select with seeded subject/year/component strata, inspect source evidence first,
write an independent reference, then use compare. No AI service or OCR is called.
"""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
import random
import re
import sys
import unicodedata

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "benchmark"))


def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def select(args):
    strata = defaultdict(list)
    for path in sorted(args.corpus.rglob("*.pdf")):
        match = re.fullmatch(r"(\d{4})_[msw](\d{2})_ms_(\d+).pdf", path.name, re.I)
        if match:
            strata[(match[1], 2000 + int(match[2]), match[3][0])].append(str(path.resolve()))
    rng = random.Random(args.seed)
    # Hash before randomization so duplicate copies cannot bias selection.
    seen = set()
    for key, paths in strata.items():
        unique = []
        for name in paths:
            digest = hashlib.sha256(Path(name).read_bytes()).hexdigest()
            if digest not in seen:
                seen.add(digest)
                unique.append(name)
        strata[key] = unique
    strata = {key: paths for key, paths in strata.items() if paths}
    keys = sorted(strata)
    rng.shuffle(keys)
    # Avoid adjacent same-subject draws while other subjects remain available.
    ordered = []
    while keys and len(ordered) < args.count:
        index = next((i for i, k in enumerate(keys) if not ordered or k[0] != ordered[-1][0]), 0)
        ordered.append(keys.pop(index))
    write(args.output / "selection.json", {"seed": args.seed,
          "eligible": [{"stratum": key, "paths": paths} for key, paths in sorted(strata.items())],
          "selected": [rng.choice(strata[key]) for key in ordered]})


def inspect(args):
    import pymupdf
    from importers.cambridge.evidence import page_evidence
    paths = json.loads(args.selection.read_text(encoding="utf-8"))
    paths = paths["selected"] if isinstance(paths, dict) else paths
    manifest = []
    for name in paths:
        path = Path(name)
        with pymupdf.open(path) as pdf:
            evidence = [page_evidence(p) for p in pdf]
        sha = hashlib.sha256(path.read_bytes()).hexdigest()
        target = args.output / sha
        write(target / "source.json", evidence)
        (target / "source.txt").write_text("\n\n".join(
            f"PAGE {i + 1}\n" + "\n".join(l["text"] for l in page["lines"].values())
            for i, page in enumerate(evidence)), encoding="utf-8")
        manifest.append({"path": str(path.resolve()), "filename": path.name, "sha256": sha,
                         "pages": len(evidence), "source": str((target / "source.json").resolve())})
    write(args.output / "manifest.json", manifest)


def compare(args):
    from importers.cambridge.mark_scheme import extract_scheme
    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    references = json.loads(args.reference.read_text(encoding="utf-8"))["documents"]
    by_name = {r["file"]: r for r in references}
    outcomes = []
    for source in manifest:
        reference = by_name.get(source["filename"])
        if reference is None:
            continue
        if reference.get("skip"):
            outcomes.append({**source, "skipped": reference["skip"]})
            continue
        evidence = json.loads(Path(source["source"]).read_text(encoding="utf-8"))
        result = extract_scheme(evidence)
        errors = []
        if "entries" in reference and len(result["entries"]) != reference["entries"]:
            errors.append("entry_count")
        for label, key in reference.get("keys", {}).items():
            matches = [e for e in result["entries"] if e["printed_label"] == label]
            if len(matches) != 1 or matches[0]["answer_text"] != key:
                errors.append(f"answer_key:{label}")
        if "label" in reference:
            matches = [e for e in result["entries"] if e["printed_label"] == reference["label"]
                       and e["rules"]["source"]["page_index"] == reference["page"] - 1]
            if not matches:
                errors.append("unresolved_reference_row")
            else:
                entry = matches[0]
                if entry["maximum_marks"] != reference.get("maximum"):
                    errors.append("maximum_marks")
                for field, needles in (("answer_text", reference.get("contains", [])),
                                       ("guidance_text", reference.get("guidance", []))):
                    for needle in needles:
                        if " ".join(needle.split()) not in " ".join((entry[field] or "").split()):
                            errors.append(f"{field}:{needle}")
        if "unassigned_page" in reference:
            page = reference["unassigned_page"] - 1
            ids = next(u["line_ids"] for u in result["unassigned"] if u["page_index"] == page)
            text = " ".join(evidence[page]["lines"][k]["text"] for k in ids)
            for needle in reference.get("unassigned_contains", []):
                if " ".join(needle.split()) not in " ".join(text.split()):
                    errors.append(f"unassigned:{needle}")
        # Independent coverage invariant: no source line can silently disappear.
        owned = [(e["rules"]["source"]["page_index"], k) for e in result["entries"]
                 for k in e["rules"]["source"]["line_ids"]]
        unassigned = {(u["page_index"], k) for u in result["unassigned"] for k in u["line_ids"]}
        expected = {(p, k) for p, page in enumerate(evidence) for k in page["lines"]}
        if set(owned) | unassigned != expected or len(owned) != len(set(owned)) or set(owned) & unassigned:
            errors.append("source_coverage")
        write(args.output / (source["sha256"] + ".json"), result)
        outcomes.append({**source, "variant": result["variant"], "entries": len(result["entries"]),
                         "reference_discrepancies": errors})
    write(args.output / "comparison.json", outcomes)
    print(json.dumps({"documents": len(outcomes), "variants": dict(Counter(o.get("variant", "skipped") for o in outcomes)),
                      "discrepancies": {o["filename"]: o["reference_discrepancies"] for o in outcomes if o.get("reference_discrepancies")}}, indent=2))


def compare_complete(reference, actual):
    """Compare every reference group and semantic structure, never just needles.

    Paraphrased independent references may require AI adjudication against the
    original. A text difference or unresolved rule cannot be called reconciled.
    Geometry and arbitrary ordering are excluded; variant scope is not.
    """
    if reference.get("reference_version") != 2 or reference.get("complete") is not True:
        raise ValueError("A complete v2 independent reference is required.")

    def key(group, expected=False):
        return (group.get("paper_scope", reference.get("paper_scope") if expected else None),
                group["label"] if expected else group["printed_label"],
                group["page"] if expected else group["rules"]["source"]["page_index"] + 1)

    def text(value):
        if isinstance(value, list):
            value = " ".join(value)
        return " ".join(unicodedata.normalize("NFKC", value or "").split())

    def rules(value):
        result = []
        for rule in value:
            if rule.get("kind") == "count_to_marks" and "bands" in rule:
                result.extend({"kind": "count_to_marks", **band} for band in rule["bands"])
            else:
                result.append({k: v for k, v in rule.items() if k not in {"source_text", "evidence"}})
        return sorted((json.dumps(r, sort_keys=True) for r in result))

    # A single document scope may be implicit on captured entries. Never infer
    # one common scope when the reference explicitly contains multiple scopes.
    implicit = reference.get("paper_scope")
    expected, found, duplicates = {}, {}, []
    for group in reference["groups"]:
        k = key(group, True)
        if k in expected:
            raise ValueError("Duplicate reference group identity.")
        expected[k] = group
    for entry in actual["entries"]:
        k = key(entry)
        if k[0] is None and implicit:
            k = (implicit, *k[1:])
        if k in found:
            duplicates.append(k)
        found[k] = entry
    differences = []
    for k in sorted(expected.keys() & found.keys()):
        r, a = expected[k], found[k]
        fields = {}
        if r.get("maximum_marks") != a["maximum_marks"]:
            fields["maximum_marks"] = {"reference": r.get("maximum_marks"), "actual": a["maximum_marks"]}
        answer = r.get("answer", " ".join(p["text"] for p in r.get("points", [])))
        if text(answer) != text(a["answer_text"]):
            fields["answer"] = {"reference": answer, "actual": a["answer_text"], "state": "requires_source_adjudication"}
        if text(r.get("guidance")) != text(a["guidance_text"]):
            fields["guidance"] = {"reference": r.get("guidance"), "actual": a["guidance_text"]}
        associations = sorted(p["label"] for p in a["rules"].get("associations", []))
        if sorted(r.get("associations", [])) != associations:
            fields["associations"] = {"reference": r.get("associations", []), "actual": associations}
        if rules(r.get("logic", [])) != rules(a["rules"].get("semantics", {}).get("rules", [])):
            fields["logic"] = {"reference": r.get("logic", []), "actual": a["rules"].get("semantics", {}).get("rules", [])}
        if r.get("unresolved") or a["rules"].get("unresolved"):
            fields["unresolved"] = {"reference": r.get("unresolved", []), "actual": a["rules"].get("unresolved", [])}
        if fields:
            differences.append({"group": k, "fields": fields})
    return {"reference_groups": len(expected), "captured_groups": len(actual["entries"]),
            "missing": sorted(expected.keys() - found.keys()), "extra": sorted(found.keys() - expected.keys()),
            "duplicates": duplicates, "differences": differences,
            "groups_reconciled": not (expected.keys() ^ found.keys() or duplicates or differences),
            "fully_reconciled": not (expected.keys() ^ found.keys() or duplicates or differences or reference.get("resources")),
            "document_resources": {"reference": reference.get("resources", []), "state": "source_preserved_not_semantically_reconciled"}}


def complete(args):
    import pymupdf
    from importers.cambridge.evidence import page_evidence
    from importers.cambridge.mark_scheme import extract_scheme
    reference = json.loads(args.reference.read_text(encoding="utf-8"))
    if hashlib.sha256(args.source.read_bytes()).hexdigest() != reference["source_sha256"]:
        raise ValueError("Reference does not describe these source bytes.")
    structure = json.loads(args.structure.read_text(encoding="utf-8")) if args.structure else []
    with pymupdf.open(args.source) as pdf:
        result = extract_scheme([page_evidence(p) for p in pdf], structure)
    report = compare_complete(reference, result)
    write(args.output / (args.source.stem + ".complete-comparison.json"), report)
    write(args.output / (args.source.stem + ".heuristic.json"), result)
    print(json.dumps({k: v for k, v in report.items() if k not in {"differences", "document_resources"}}, indent=2))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    subs = parser.add_subparsers(dest="action", required=True)
    pick = subs.add_parser("select")
    pick.add_argument("corpus", type=Path)
    pick.add_argument("--seed", type=int, default=20261212)
    pick.add_argument("--count", type=int, default=12)
    inspect_parser = subs.add_parser("inspect")
    inspect_parser.add_argument("selection", type=Path)
    comparison = subs.add_parser("compare")
    comparison.add_argument("manifest", type=Path)
    comparison.add_argument("reference", type=Path)
    full = subs.add_parser("complete")
    full.add_argument("source", type=Path)
    full.add_argument("reference", type=Path)
    full.add_argument("--structure", type=Path, help="Independent QP structure exported from the bank")
    for sub in (pick, inspect_parser, comparison, full):
        sub.add_argument("--output", type=Path, default=ROOT / "generated/mark-scheme-development")
    args = parser.parse_args()
    {"select": select, "inspect": inspect, "compare": compare, "complete": complete}[args.action](args)


if __name__ == "__main__":
    main()
