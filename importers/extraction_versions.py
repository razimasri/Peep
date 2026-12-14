"""Behaviour revisions and dependency-aware provenance for deterministic extraction.

Increment only components whose output behaviour changes. Revisions are sequential
positive integers, independent of application, schema and importer release versions.
"""
from dataclasses import dataclass
import json


@dataclass(frozen=True)
class Component:
    version: int = 1
    dependencies: tuple[str, ...] = ()


# Boundaries follow executable stages, not hypothetical future capabilities.
COMPONENTS = {
    "metadata": Component(3),  # optional syllabus enrichment, including unlisted codes
    "classification": Component(6, dependencies=("metadata",)),  # recognise calculator and investigation headings
    "glyphs": Component(),  # pdf_symbols / store_paper12_math.glyphs_for
    "pdf_structure": Component(),  # explicit marked content, roles and pagination
    "page_text": Component(6, dependencies=("glyphs", "pdf_structure")),  # decode embedded math glyphs
    "mcq_layout": Component(19, dependencies=("page_text", "classification")),  # coincident overprinted choice labels
    "written_layout": Component(7, dependencies=("page_text", "classification")),
    "mcq_notation": Component(3, dependencies=("mcq_layout", "glyphs")),
    "written_notation": Component(4, dependencies=("written_layout", "glyphs")),
    "mcq_typography": Component(2, dependencies=("mcq_notation",)),
    "written_typography": Component(2, dependencies=("written_notation",)),
    # Written artwork excludes notation paths; MCQ artwork does not.
    "mcq_artwork": Component(dependencies=("mcq_layout", "figure_capture")),
    "written_artwork": Component(2, dependencies=("written_notation", "figure_capture")),
    "figure_capture": Component(2),  # distinguish nearby raster placements by source geometry
    "mcq_scheme": Component(2, dependencies=("page_text", "metadata")),
    "written_scheme": Component(6, dependencies=("page_text", "metadata", "written_layout")),
    "scheme_alignment": Component(2, dependencies=("written_scheme", "written_layout")),  # PDF structure evidence is not exam identity
}

PIPELINES = {
    "mcq": ("mcq_notation", "mcq_artwork", "figure_capture", "mcq_typography"),
    "written": ("written_artwork", "figure_capture", "written_typography"),
    "mark_scheme": ("mcq_scheme",),
    "written_mark_scheme": ("written_scheme",),
    "scheme_alignment": ("scheme_alignment",),
}


def applicable(pipeline, registry=None):
    """Topologically ordered dependency closure; reject missing nodes and cycles."""
    registry = COMPONENTS if registry is None else registry
    ordered, visiting = [], set()

    def visit(name):
        if name in visiting:
            raise ValueError(f"Cyclic extraction dependency: {name}")
        if name in ordered:
            return
        visiting.add(name)
        for upstream in registry[name].dependencies:
            visit(upstream)
        visiting.remove(name)
        ordered.append(name)

    for name in PIPELINES[pipeline]:
        visit(name)
    return ordered


def snapshot(pipeline, registry=None):
    registry = COMPONENTS if registry is None else registry
    return {name: {"version": registry[name].version,
                   "inputs": {dep: registry[dep].version for dep in registry[name].dependencies}}
            for name in applicable(pipeline, registry)}


def ensure_provenance_schema(conn):
    """Additive migration in the caller's transaction; never stamp legacy runs."""
    if "components_json" not in {row[1] for row in conn.execute("PRAGMA table_info(extraction_run)")}:
        conn.execute("ALTER TABLE extraction_run ADD COLUMN components_json TEXT "
                     "NOT NULL DEFAULT '{}' CHECK (json_valid(components_json))")


def run_provenance(conn, run_id):
    """Read even unmigrated banks without changing them. Missing provenance is unknown."""
    if "components_json" not in {row[1] for row in conn.execute("PRAGMA table_info(extraction_run)")}:
        return {}
    row = conn.execute("SELECT components_json FROM extraction_run WHERE id=?", (run_id,)).fetchone()
    return json.loads(row[0]) if row else {}


def assess(provenance, pipeline, registry=None):
    """Report revision distance and upstream invalidation; does not execute anything.

    Future revisions are incompatible, not a negative revision distance. Unknown
    distances remain None. Changed dependency edges invalidate saved results too.
    """
    registry = COMPONENTS if registry is None else registry
    results = {}
    for name in applicable(pipeline, registry):
        component = registry[name]
        saved = provenance.get(name, {})
        version = saved.get("version")
        known = type(version) is int and version > 0
        inputs = {dep: registry[dep].version for dep in component.dependencies}
        invalidated = [dep for dep in component.dependencies if results[dep]["stale"]]
        input_changed = saved.get("inputs") != inputs
        stale = not known or version != component.version or input_changed or bool(invalidated)
        results[name] = {
            "stored_version": version, "current_version": component.version,
            "revisions_behind": max(0, component.version - version) if known else None,
            "unknown": not known, "incompatible": known and version > component.version,
            "invalidated_by": invalidated, "inputs_changed": input_changed, "stale": stale,
        }
    return results


def required_components(provenance, pipeline, registry=None):
    return tuple(name for name, state in assess(provenance, pipeline, registry).items() if state["stale"])
