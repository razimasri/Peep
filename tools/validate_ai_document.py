"""Validate an AI document response as a draft, without importing it into a bank."""
import argparse
import hashlib
import json
from pathlib import Path

SCHEMA = Path(__file__).resolve().parents[1] / "schema/ai-document/response.schema.json"


def validate(payload, local_sources=None):
    """Check JSON structure, reference integrity and optional local PDF evidence.

    Validation is not content approval. Unknown producer/hash fields remain unknown.
    local_sources is an optional source-id -> Path map; no network is used.
    """
    from jsonschema import Draft202012Validator
    schema = json.loads(SCHEMA.read_text(encoding="utf-8"))
    Draft202012Validator.check_schema(schema)
    errors = [f"{list(error.absolute_path)}: {error.message}" for error in Draft202012Validator(schema).iter_errors(payload)]
    if errors:
        return errors
    sources = {item["id"]: item for item in payload["sources"]}
    nodes = {item["id"]: item for item in payload["nodes"]}
    if len(sources) != len(payload["sources"]):
        errors.append("Duplicate source IDs")
    if len(nodes) != len(payload["nodes"]):
        errors.append("Duplicate node IDs")
    dimensions = {}
    for source_id, path in (local_sources or {}).items():
        if source_id not in sources:
            errors.append(f"Unrecognised local source {source_id}")
            continue
        import pymupdf
        data = Path(path).read_bytes()
        recorded = sources[source_id]["sha256"]
        if recorded is None:
            errors.append(f"{source_id}: source hash is unknown; bind the draft to the selected PDF before acceptance")
        elif hashlib.sha256(data).hexdigest() != recorded:
            errors.append(f"{source_id}: PDF hash mismatch")
        with pymupdf.open(stream=data, filetype="pdf") as pdf:
            if len(pdf) != sources[source_id]["page_count"]:
                errors.append(f"{source_id}: PDF page count mismatch")
            dimensions[source_id] = [(page.mediabox.width, page.mediabox.height) for page in pdf]

    def evidence(item):
        if isinstance(item, dict):
            if "source_id" in item and "page_index" in item:
                source = sources.get(item["source_id"])
                index, box = item["page_index"], item["bbox"]
                if source is None or index >= source["page_count"]:
                    errors.append("Evidence refers to an unknown source or out-of-range page")
                if box is not None:
                    if not box[0] < box[2] or not box[1] < box[3]:
                        errors.append("Evidence box must have positive width and height")
                    sizes = dimensions.get(item["source_id"], [])
                    if index < len(sizes) and (box[2] > sizes[index][0] or box[3] > sizes[index][1]):
                        errors.append("Evidence box exceeds the local PDF page bounds")
            for key, value in item.items():
                if key not in {"attributes", "data"}:
                    evidence(value)
        elif isinstance(item, list):
            for value in item:
                evidence(value)

    # Only contract-owned structures contain anchors; extension attributes are data.
    for item in payload["nodes"] + payload["relations"] + payload["issues"]:
        evidence({key: value for key, value in item.items() if key != "attributes"})
    if payload["syllabus"]:
        evidence(payload["syllabus"])
    for node in nodes.values():
        attributes = node["attributes"]
        rubric = attributes.get("peep.rubric.v1", {})
        if rubric.get("minimum_mark", 0) > rubric.get("maximum_mark", float("inf")):
            errors.append("Rubric mark range is reversed")
        if any(key not in nodes for key in attributes.get("peep.formula.v1", {}).get("component_ids", [])):
            errors.append("Formula refers to an unknown component node")
        current, seen = node, set()
        while current is not None:
            if current["id"] in seen:
                errors.append(f"Parent cycle at {node['id']}")
                break
            seen.add(current["id"])
            parent = current["parent_id"]
            if parent is not None and parent not in nodes:
                errors.append(f"Unknown parent {parent}")
                break
            current = nodes.get(parent)
    for relation in payload["relations"]:
        if relation["from"] not in nodes or relation["to"] not in nodes:
            errors.append("Relation has an unknown endpoint")
    for item in payload["coverage"]:
        source = sources.get(item["source_id"])
        if source is None or any(index >= source["page_count"] for index in item["page_indexes"]):
            errors.append("Coverage source/page is invalid")
        if any(node not in nodes for node in item["node_ids"]):
            errors.append("Coverage has an unknown node")
        if item["state"] in {"absent", "not_extracted", "failed"} and item["node_ids"]:
            errors.append("Coverage without extracted content must not claim extracted nodes")
        if item["state"] != "present" and not item["reason"]:
            errors.append("Incomplete/absent/failed coverage requires a reason")
    for issue in payload["issues"]:
        if any(node not in nodes for node in issue["node_ids"]):
            errors.append("Issue has an unknown node")
    if syllabus := payload["syllabus"]:
        sets = {item["id"] for item in syllabus["content_sets"]}
        tracks = {item["id"] for item in syllabus["tracks"]}
        if len(sets) != len(syllabus["content_sets"]) or len(tracks) != len(syllabus["tracks"]):
            errors.append("Duplicate content-set or track IDs")
        for track in syllabus["tracks"]:
            if any(name not in sets for name in track["includes_content_sets"]):
                errors.append("Track has an unknown content set")
        for node in nodes.values():
            if any(name not in sets for name in node["content_sets"]):
                errors.append("Node has an unknown content set")
    elif any(node["content_sets"] for node in nodes.values()):
        errors.append("Content sets require the syllabus profile")
    return errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("response", type=Path)
    parser.add_argument("--source", action="append", default=[], metavar="ID=PDF_PATH")
    args = parser.parse_args()
    try:
        paths = {key: Path(value) for key, value in (item.split("=", 1) for item in args.source)}
        errors = validate(json.loads(args.response.read_text(encoding="utf-8")), paths)
    except ImportError:
        parser.exit(2, "Install contract tooling: python -m pip install -r requirements-validation.txt\n")
    except (ValueError, OSError) as error:
        parser.exit(2, f"Invalid input: {error}\n")
    if errors:
        parser.exit(1, "\n".join(errors) + "\n")
    print("Valid draft. Source accuracy, completeness and approval still require review.")


if __name__ == "__main__":
    main()
