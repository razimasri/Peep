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
    for sub in (pick, inspect_parser, comparison):
        sub.add_argument("--output", type=Path, default=ROOT / "generated/mark-scheme-development")
    args = parser.parse_args()
    {"select": select, "inspect": inspect, "compare": compare}[args.action](args)


if __name__ == "__main__":
    main()
