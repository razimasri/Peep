# Discovery and curriculum

[Thread index and model choices](../ROADMAP.md#5-discovery-and-curriculum) ·
[Catalogue](../webui/README.md#catalogue-coverage) · [Question explorer](../webui/README.md#question-explorer)

**Keep three claims separate:** what the board offered, what this library
holds, and what Peep has successfully interpreted. A missing source, a
failed reading and an unreviewed mapping require different actions.

## C1: Catalogue and discovery

> Read AGENTS.md and C1 in roadmap/discovery.md. Trace one missing Catalogue
> cell from expected component and series through observed sources to the
> existing discovery action. Identify one place where unknown coverage looks
> like a missing document. Correct that distinction or identify the missing
> fact and its review source. Do not download a collection.

Use the [catalogue map specification](../schema/library.md#roadmap-catalogue-map)
and [existing discovery limits](../webui/README.md#public-source-discovery).
Begin with reviewed Cambridge facts; handle IB evidence separately. Keep
source notes, revision and review date. A change to the map must not rewrite
extraction provenance. Discovery stages verified matches through normal intake;
never infer a missing variant solely from adjacent years.

### Catalogue is slow to open

Reported by the owner on 24 December 2026, with a library of about 3 GB. From
reading the code only; **nothing has been timed yet**.

> Read AGENTS.md and "Catalogue is slow to open" in roadmap/discovery.md. Time
> each step of one first open and one return visit on a copy of a large
> library. Fix the largest cost with the smallest change. Do not change which
> papers count as out of date, and do not test on the live library.

- **First open after loading Peep.** [The Catalogue](../webui/catalogue.js)
  (`refreshCatalogue`) waits for three steps in turn before it shows the full
  result: the version check, syllabus references, then saved syllabuses.
- **Likely main cost: the version check.** `assessVersions` runs the whole
  [maintenance scan](../webui/whiskers/maintenance.js) (`scan`). It looks up the
  latest run separately for every question paper, then checks mark schemes,
  sorts the update queue and returns it all. The Catalogue only needs each
  document's state. L2 covers the same per-document lookups.
- **Return visits** should skip this: `open()` refreshes only for a different
  library. If they are slow too, look at drawing the page, or at a full refresh
  after an import reload (`renderSources(true)` in [app.js](../webui/app.js)).
- **Directions to weigh after timing:** show the table at once and fill in the
  version states when ready; replace the per-document lookups with one query
  (with L2); keep the last result and recheck only documents that changed.

Done when the table is usable without waiting for the version check, return
visits do not repeat it, and states not yet checked say so.

## C2: Question bank search

> Read AGENTS.md and C2 in roadmap/discovery.md. Use L1's query contract
> to implement one paged Question bank result path. If that contract is
> missing, specify it first. Preserve stable sort ties, totals, filters,
> selection, keyboard navigation and the pinned question across a background
> update. Report the first-page work and what still loads in full.

[Explorer](../webui/question-explorer.js) · [filters](../webui/question-filters.js) ·
[virtual list](../webui/virtual-list.js). Rendering fewer rows does not by
itself reduce the amount of data loaded. Include a document inserted between
pages in the design; re-seek by stable key on generation change. Keep search
semantics, including shared paper placements. Coordinate the worker interface
with L1; leave storage migration there.

## C3: AI document review

> Read AGENTS.md and C3 in roadmap/discovery.md. Follow a single external
> AI response through validation, source coverage, reviewer decisions and
> projection. Compare the implemented syllabus path with the question-paper
> profile. Specify one missing safeguard or implement one bounded validation
> fix. No automatic approval, external upload or new extraction engine.

[AI contract](../schema/ai-document/README.md) · [syllabus projection](../webui/syllabus-projection.js).
The contract, validator and reviewed syllabus path exist. Preserve evidence,
omissions, model and input provenance. Do not give AI drafts current Whiskers
versions or persist response files beside the bank. Later compare reviewed
accuracy, time, cost and corrections on the same documents, not raw throughput
alone. Keep optional AI interpretation separate from deterministic extraction.

## C4: Syllabus explorer

> Read AGENTS.md and C4 in roadmap/discovery.md. Trace one reviewed outcome
> across two editions, starting with the density example in the schema guide.
> Specify the query and smallest explorer view showing exact-edition questions
> separately from crosswalk suggestions. Keep original tier, evidence and
> review state visible. Do not infer equivalence from reused numbering.

[Mapping model](../schema/README.md#mapping-within-and-across-syllabi) ·
[syllabus storage](../schema/ai-document/README.md#syllabus-projection-first-slice).
Distinguish native tags, shared concepts and reviewed broader, narrower,
equivalent or overlapping links. Support splits and merges. Extend later to
IB subject guides and to linked scheme answers and examiner comments as their
coverage allows. Do not invent a deterministic syllabus parser.

## C5: Statistics and analysis

> Read AGENTS.md and C5 in roadmap/discovery.md. Define one defensible
> statistic: share of available marks by reviewed syllabus point for a chosen
> session. Specify the SQL grain, denominator, handling of unknowns, alternatives
> and shared questions, and links back to the contributing parts. If coverage
> is insufficient, report the gap instead of estimating it.

Depend on C1/C4 for coverage and edition mapping, E3 for interpreted marks
and M5/M6 for contextual data. Match question-bank filters and selections.
Count a parent total or its scored children, never both. Show coverage for
each marker; a missing tag does not establish a topic's absence.

Later: topic frequency and recency across years, sessions, components and
variants; paper composition by question type, task form, command word,
assessment objective, maths/practical skill and mark allocation; figures,
thresholds and examiner commentary. Allow personal markers such as difficulty,
teaching sequence and common mistakes. Use indexed, paged SQLite queries;
derived counts are not a second source of truth.
