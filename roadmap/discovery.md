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

Reported by the owner and fixed on 24 December 2026, timed on a copy of the
main library (14,784 documents):

- **Drawing the page** was the main cost: every refresh built the hidden document
  list and searched all scopes twice for each document, freezing the page for
  about 26 seconds. The list is now built only when it shows: about 0.3 seconds,
  or 1 second in **Document list**.
- **The version check** takes each document's latest run from the stored list
  (`library_listing`): 562 scattered reads instead of 5,382, same result.

Opening the Catalogue took 5.7 seconds in all, from a solid-state disk. Not timed
on the live library's hard disk. Still open: show the table before the version
check finishes, if it is still slow there.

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
The contract and reviewed syllabus path exist. Preserve evidence,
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
[syllabus storage](../schema/ai-document/README.md#syllabus-projection).
Distinguish native tags, shared concepts and reviewed broader, narrower,
equivalent or overlapping links. Support splits and merges. Extend later to
IB subject guides and to linked scheme answers and examiner comments as their
coverage allows. Do not invent a deterministic syllabus parser.

## C5: Statistics and analysis

**Examination intelligence — teacher research suite.** The first eleven
presets cover evidence quality, recurring topics, mark weighting, written vs
multiple-choice emphasis, change between years, topic association, coverage
gaps, practical tasks, paired plotting vs drawing, examiner-rated difficulty
and distractors. Run without AI; a teacher may separately send the aggregate
report for interpretation. These describe a selection, not a forecast.

**Further studies, not yet presets:** discover paper blueprints, positional
patterns, mark-allocation rules and question families; compare variants and
tiers; measure changes in syllabus coverage, topic rotation, recycling,
language load and cognitive demand. With adequate performance evidence, study
misconceptions, examiner comments, difficulty drivers and unexpected results.
Compare syllabus overlap, knowledge transfer, boards and implicit skills.
Explore diagram similarity, mark-scheme structure, anonymous style clusters
and exam representativeness. Validate predictive models on held-out sessions
before offering them to teachers. Co-occurrence alone is not a prerequisite.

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

## C6: Figure descriptions and image search

**Owner request, 27 December 2026.** Planned; no implementation or source-figure
verification in this roadmap update. Follow the existing MVP and architecture-review
priorities; this entry does not interrupt the maths and figures work.

1. **Stored, searchable descriptions.** Describe figures, diagrams, graphs and
   image-based answer options so a text query can find their questions. Include
   visible objects, relationships, labels and graph axes where supported by the
   source; distinguish literal description from interpretation. Reuse existing
   descriptions where available. Optional AI description uses the built-in endpoint;
   retain its provenance and review state, and permit teacher corrections.
2. **Persistent reuse.** Store descriptions in SQLite, linked to the exact source
   figure and question revision. Preserve originals and human edits. Detect changed
   source figures and mark descriptions stale; do not regenerate unchanged content
   for every search. Inspect existing schema and figure identity before deciding
   whether an additive schema change is needed. Search metadata must not rewrite
   semantic extraction or turn an AI interpretation into source evidence.
3. **Text discovery.** Include descriptions in ordinary question search. Show a
   figure thumbnail, matched description and source question, using existing filters,
   paged results and selection. Missing descriptions mean unknown coverage, not no match.
4. **Image search.** Search the bank's figures using an uploaded image or an existing
   figure as the query, returning visually similar figures and their questions.
   Keep this distinct from text-description matching and exact-duplicate detection;
   similarity is not proof that two questions are identical. Select a browser-deliverable
   indexing approach only after considering licensing, size and update cost. Keep
   derived indexes rebuildable and source links authoritative in SQLite.

**Small first slice:** persist and search descriptions for existing figures, without
changing figure reconstruction. Image-based retrieval is a separate follow-up.
“Image search” here means retrieval within the question bank; external web-image
search is not included in this brief.
