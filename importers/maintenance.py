"""Future maintenance boundary. No scheduler or extraction is started here.

The worker must combine foreground access, neighbouring questions in the same
paper, revision distance, and an independent whole-bank sweep. Access alone must
never be the sole trigger. See schema/extraction-versioning.md for safety rules.
"""
from dataclasses import dataclass
from typing import Protocol

from .extraction_versions import required_components, run_provenance


@dataclass(frozen=True)
class AccessEvent:
    question_id: int
    paper_id: int | None


@dataclass(frozen=True)
class MaintenanceCandidate:
    run_id: int
    pipeline: str
    components: tuple[str, ...]


class MaintenanceWorker(Protocol):
    """Contract only; implementations must not block browsing.

    observe_access supplies priority hints. scan_outdated must also sweep content
    never accessed. run_next yields to foreground work and reconciles validated
    replacements atomically. None of these lifecycle operations is implemented.
    """

    def observe_access(self, event: AccessEvent) -> None: ...
    def scan_outdated(self, limit: int) -> list[MaintenanceCandidate]: ...
    def run_next(self) -> bool: ...


def inspect_run(conn, run_id, pipeline):
    """Explicit read-only planning helper, safe for legacy databases."""
    return MaintenanceCandidate(run_id, pipeline,
                                required_components(run_provenance(conn, run_id), pipeline))
