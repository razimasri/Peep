"""Select a validated extractor profile from the printed assessment identity."""
from dataclasses import dataclass
import re

from .cambridge.cambridge import meta_data_check


@dataclass(frozen=True)
class Profile:
    key: str
    extractor: str
    edition: tuple[int, int]


MCQ = Profile("cambridge-igcse-0654-2025-mcq", "mcq", (2025, 2027))
THEORY = Profile("cambridge-igcse-0654-2025-theory", "written", (2025, 2027))
ALTERNATIVE_PRACTICAL = Profile("cambridge-igcse-0654-2025-alternative-practical", "written", (2025, 2027))

# The edition applies to the assessment records. The registry covers the
# sessions whose layouts have actually been exercised by the extractors.
PROFILES = {
    ("Cambridge", "IGCSE", "0654", "qp", 2025, "m"): {
        "1": (MCQ, r"Multiple Choice\s*(?:\(Core\)|Core)"),
        "2": (MCQ, r"Multiple Choice\s*(?:\(Extended\)|Extended)"),
        "3": (THEORY, r"Theory\s*\(Core\)"),
        "4": (THEORY, r"Theory\s*\(Extended\)"),
        "6": (ALTERNATIVE_PRACTICAL, "Alternative to Practical"),
    },
}


def identify(source, cover):
    if not re.search(r"\bCambridge\s+IGCSE\b", cover, re.IGNORECASE):
        raise ValueError("No extractor is registered for the qualification printed on this cover.")

    matches, metadata = meta_data_check(source, cover)
    if not matches:
        raise ValueError("The filename and printed cover identity disagree.")
    role = metadata["type"]
    if role != "qp":
        raise ValueError("Automatic routing currently covers question papers only.")
    if len(metadata["syllabus"]) != 1 or not metadata["year"]:
        raise ValueError("The cover must identify one syllabus and an exam year.")

    year = 2000 + int(metadata["year"])
    component = metadata["paper"]
    key = ("Cambridge", "IGCSE", metadata["syllabus"][0], role, year, metadata["session"])
    registered = PROFILES.get(key, {}).get(component)
    if registered is None:
        raise ValueError("No validated extractor profile covers this syllabus, session and component.")
    profile, heading = registered
    if not any(re.fullmatch(rf"Paper\s+{component}\s+{heading}", line.strip(), re.IGNORECASE)
               for line in cover.splitlines()):
        raise ValueError("The printed assessment format disagrees with the registered profile.")
    return profile
