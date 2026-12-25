# AI-assisted document interpretation: storage contract

The JSON contract, prompt and validator are usable. **Syllabus readings can now
be reviewed and saved into a library** (first slice, 2026-12-20; see
[Syllabus projection](#syllabus-projection-first-slice)). Question-paper
readings are not projected yet.

Whiskers is Peep's extraction engine. An **alternative AI-assisted
interpretation route** can accept structured results from a user's external AI,
and later an API provider. Both routes should eventually share the same review
and persistence adapters. There is no need to write a bespoke PDF syllabus parser
first. Any document can use the generic route; richer document profiles are
added only as their meaning and storage needs become clear.

## Evidence reviewed and priorities

Local collection: `import/0654/syllabus/`, **16 PDFs**. I inventoried each cover,
sampled assessment/content layouts and end matter across the historical set,
and inspected the newest content and assessment sections in detail. This was
schema research, not a complete outcome-by-outcome transcription or approval.

| 0654 editions present | Files / observations |
| --- | --- |
| 2007–2015, one each | Nine `0654_y..` PDFs; changing page offsets, historical assessment structures, continued topics, practical/coursework material and forms |
| 2016 | `167051-2016-syllabus.pdf`, version 2 |
| 2017–2018 | `203898-2017-2018-syllabus.pdf`, version 1 |
| 2019–2021 | `329758-2019-2021-syllabus.pdf`, version 3; March availability has a year/region condition |
| 2022 | `557020-2022-syllabus.pdf`, version 1 |
| 2023–2024 | `0654_y23-24_sy.pdf`, version 1; PDF page indexes differ from printed page numbers |
| 2025–2027 | `664572-2025-2027-syllabus.pdf`, version 1, 108 PDF pages |
| **2028–2029** | **`745689-2028-2029-syllabus.pdf`, version 1, 106 PDF pages; first interpretation priority** |

The three supplied comparison documents are First Language English **0500**
2027–2029 v1 (42 pages), Computer Science **0478** 2026–2028 **v6** (56 pages),
and Mathematics **0580** 2028–2030 **v2** (70 pages). They are not interchangeable
science layouts. These are the supplied/local versions, not a claim to have
checked for newer publications online. Newest-first is an extraction priority;
a 2026 paper still belongs to its applicable historical syllabus edition.

| Evidence (physical PDF pages, one-based here) | Consequence for storage |
| --- | --- |
| 0654 2028–2029 pp.12–13, 34, 56–57 | Biology/Chemistry/Physics hierarchy; Core and Supplement columns; outcomes and lettered subclauses; formulas; topics continue across pages. Store original labels, ordered children, separate content sets and multiple evidence anchors per node. |
| 0654 pp.9–11, 78–79 | Components, marks, durations, AO weights and alternative practical choices. A route is a rule over components, not one paper or a flat list. |
| 0654 pp.82–100 | Measurement language, apparatus, symbols/units, qualitative-analysis tables, periodic table, mathematical/data requirements and command words need typed resources/rules, not invented learning outcomes. |
| 0654 p.105 vs 2025–2027 change pages | Publisher changes and edition applicability must be retained separately. A new edition or reused label does not establish outcome equivalence. |
| 0500 pp.8–12, 18–23, 29–31 | Reading/writing/speaking skills, coursework option, best-fit rubric bands, and a separately endorsed speaking component whose marks do not contribute to the overall grade. Do not assume every component contributes to a 100% total. |
| 0478 pp.11, 25, 35–48, 54–55 | Nested outcomes alongside notes/guidance; code indentation; flowchart/logic symbols; assessment rules with a scenario-specific programming-language exception; publisher revisions within the same exam years. |
| 0580 pp.12, 32–33, 60–61, 69 | Complete Core and Extended sections with notes/examples; formula provision differs by component; diagrams and mathematical symbols require visual checking. Do not equate Extended with Supplement, or turn examples into mandatory outcomes. |

Visual checks of 0654 p.13 and 0580 p.32 confirmed the different column meanings.
Plain extracted text in 0580 pp.60–61 misorders fractions and misdecodes some
symbols: text-only extraction is not adequate evidence of correct mathematics.
Intermediate PDF text/renders are kept only in ignored `generated/syllabus-design/`.
No source syllabus transcriptions or copyrighted PDF fixtures are added here.
An explicitly **partial** local draft at
`generated/syllabus-design/0654-2028-2029-draft.json` demonstrates identity,
components, alternative assessment routes and one visually checked formula. Its
source hash/page count were validated against the exact PDF; it is not a complete
syllabus import and has not been approved or written into a bank.

## Contract and domain model

`response.schema.json` is JSON Schema draft 2020-12. `example.json` is an original
fictional miniature, not a transcription of any attached PDF. Contract v1 has:

- **Sources:** local IDs, original filenames, SHA-256 and page count. The host
  supplies hashes; the AI must not calculate or invent unavailable metadata.
- **Producer:** external AI, future API AI or human; nullable provider/model,
  prompt identity/fingerprint and timestamp. Unknown remains unknown. External
  AI does not inherit the current versions of Peep's heuristic components.
- **Profile:** `generic_document`, `syllabus` or `question_paper` (below), independently versioned from the
  interchange contract. Syllabus identity includes explicit exam years, publisher
  version and publication-date text with page evidence. Years need not form a
  continuous interval, and version numbers are not ordered across editions.
- **Nodes:** local IDs, parent/position, printed label, kind, title, content-set
  memberships, ordered rich blocks and evidence. Kinds are extensible: topic,
  outcome, clause, guidance, example, assessment_objective, component, route,
  choice_group, rubric, rubric_band, resource, rule, command_word, change, etc.
  Stable Peep IDs are assigned at reviewed persistence, not invented by the AI.
- **Blocks:** text, LaTeX, tables, code, lists, figures and other content. Keep
  prose separate from LaTeX; write chemistry (formulas, ions, equations, nuclides)
  in mhchem, `\ce{H2SO4}`, `\ce{2H2 + O2 -> 2H2O}`, never as plain maths such as
  `\mathrm{H}_2\mathrm{O}`; preserve code whitespace; table `data` can retain
  cells/spans; figures can retain source-region references until asset generation.
  Never run code or fetch external asset URLs contained in an AI response.
- **Relations:** node endpoints, predicate, evidence and an explicit/inferred
  basis. Examples: `guidance_for`, `assesses`, `requires`, `option_of`,
  `weighted_in`, `exception_to`, `provided_in`, `revises`, `see_also`.
- **Coverage:** semantic scope AND pages, state, extracted node IDs and reason.
  `present`, `partial`, `absent`, `not_extracted` and `failed` are distinct.
  Visiting every page does not prove that every scope was extracted completely.
- **Issues:** uncertainties, missing evidence and unreadable elements, tied to
  nodes/regions when possible. No AI confidence number substitutes for review.

Strict envelope fields catch typos; flexible `attributes`/block `data` preserve
unanticipated details. Known attribute namespaces already have typed shapes:

| Namespace | Fields / meaning |
| --- | --- |
| `peep.assessment.v1` | component code, method, minutes, maximum marks, overall-grade vs separate-endorsement contribution, calculator policy and reporting scale |
| `peep.route.v1` | `all_of` or `choose`, with `choose_count`; use relations to component/choice-group nodes |
| `peep.weight.v1` (relation) | percentage, approximate flag; weight belongs to a route or objective context, not globally to a component |
| `peep.rubric.v1` | minimum/maximum marks and strand; retain band descriptors in rich blocks |
| `peep.formula.v1` | provided/recall-required/not-stated status and applicable component-node IDs |

New namespaces should be documented and versioned, not silently interpreted by
the UI. These initial types are not a completed assessment-rule evaluator.
Availability, exclusions and exceptional rules can remain evidenced rule nodes
until a typed representation can express them faithfully.

For 0654, define `core` and `supplement` content sets, with Extended including
both, according to the source. For 0580, preserve separate `core` and `extended`
sets and their original C/E labels. Shared material can later receive reviewed
equivalence relations; do not automatically deduplicate it. English need not
invent either set. A content node may have multiple memberships.

The 0654 Core route is an `all_of` group containing Papers 1 and 3 and a
`choose(1)` group over Papers 5 and 6. Extended analogously uses Papers 2 and 4.
The English speaking component is a separate endorsement, not a missing part of
the main grade. Weight checks must be route/context-specific, exclude separate
endorsements and respect approximate values and incomplete coverage.

## The `question_paper` profile (version 1)

Added without changing `contract_version`: the new profile name and optional
top-level `questions` are additive, and each profile carries its own `version`
(1 for all three today; bump a profile only when its own shape changes).
`example.question_paper.json` is an original illustration, not paper data.

- `profile.name = "question_paper"` requires `questions`, a null `syllabus` and
  empty `nodes`/`relations`; other profiles must not have `questions`.
- A question has `local_id`, `source_id`, `label`, `based_on` (the Peep
  revision it was read against, or null), nested `parts` (`path`, `label`,
  `marks`, `content`, `choices`, `parts`) and `unrepresented` items.
- Content items (`text`, `equation`, `figure`, `table`, `response`,
  `reference`) mirror `webui/question-serialise.js`: each has a `local_id`,
  `printed` (never corrected), `evidence` and optional `native` objects.
- A **native object** (`$defs/native_object`, namespace `peep.native.v1`) is a
  typed reading: `format`, `format_version`, `value`, `completeness`,
  `char_range` (set for notation spans in `latex`, `mhchem` or `quantity`
  with value `{"latex": …}`), `evidence`, `links` (label, prompt, unit; `block`
  names a content item's `local_id`) and `intent` hints, each with a required
  `basis`. Omit an object rather than guess.
- Value shapes for `response`, `table` and `labelled_figure` are in
  `schema/native/<format>.schema.json`. They are not `$ref`-ed from the response
  schema (its `$id` is a URN); a host validates `value` against them after the
  envelope. Other formats are generic objects.
- Coverage entries add `question_ids` (required for this profile).
- The producer is the same `$defs/producer`; model and prompt hash may be null.
  Owner decision D4 (`schema/native-formats.md` §12) says projection stores
  `unknown`, the receipt date and the producer's last identified model.

**Projection of question-paper readings is not implemented.** There is no
validator for this profile and no writer of AI revisions; both wait for the
paste/review screen (the syllabus dialog is the pattern to follow).
Only the contract (schema, example, prompt, docs) exists.

## Syllabus projection (first slice)

Status, 2026-12-20: built on branch `syllabus-mapping`; checked in Node against
scratch in-memory banks only, not yet in a browser or on a real library.

- **Entry point:** Catalogue → **Add a syllabus…** (writable libraries
  only). The dialog takes a `syllabus` reading as a JSON file or pasted text,
  runs the structural checks in `webui/syllabus-projection.js`, finds each
  source PDF by filename in `import/` (or asks for it) and binds it by SHA-256.
  It shows identity, coverage, warnings and the node tree that will be saved.
  **Accept and save** is the review: the batch is stored `approved` with
  `reviewed_by = 'library user'`, and only then projected. Nothing is uploaded.
- **From the folder (2026-12-25):** a reading named `….peep-reading.json` anywhere
  under a library's `import/`, with its PDFs anywhere under it too, is saved by the
  import that runs there (`webui/syllabus-intake.js`): the same checks, the suggested
  edition when it lacks nothing, and
  `reviewed_by = 'imported from the folder, not checked by a person in the dialog'`.
  Update notices come after the others and wait for the edition they are about.
- **Write:** library worker operation `importSyllabus` → `projectSyllabus`, in
  one transaction with foreign keys on. It stores the whole response
  (`document_import_batch`), the source binding (`document_import_source`), a
  `derivation_run` (`purpose = 'syllabus-reading'`; missing model or prompt hash
  stored as `unknown` with `last_identified_model`, per native-formats D4; the
  producer's own `component_versions` only, never Peep's), the syllabus and
  edition, and the nodes, with `syllabus_node_projection` mapping each batch
  node ID to its row.
- **Identity (2026-12-24):** what a guide does not print is confirmed by the person,
  never refused or written into the reading. `webui/syllabus-identity.js` suggests
  values; `projectSyllabus` requires the confirmed edition and keeps it as
  `confirmed_edition` in the derivation run's `configuration_json`.
- **Edition:** matched on `(syllabus, first year, publication version)`,
  otherwise created. The last year may be left empty while the syllabus is
  current: `syllabus_edition_span` holds the years a saved edition applies to
  (`last_exam_year` NULL = open) and a later save that gives a last year closes
  it. A library paper falls under the saved edition of its syllabus with the
  latest first year that still covers its exam year (`editionPapers`), joined to
  its make-up by `component_code`; `paper_entry.edition_id` is not rewritten. A
  missing publication version must be entered on review. A placeholder syllabus title
  (title = code) is replaced; a qualification mismatch is refused.
- **Nodes:** `discipline`, `topic`, `outcome`, `assessment_objective` and
  `skill` are projected into `syllabus_node`, with their printed label, title,
  position and block text (`outcome_text`: prose, with LaTeX kept inside
  `\(…\)`). Tier is
  set only for 0654-style `core`/`supplement` sets (`shared` for both); other
  sets leave it null. Source regions are not created: syllabus PDFs are not
  catalogued as documents, so evidence stays in the stored reading.
- **Levels (2026-12-24):** content sets and tracks are saved under the
  reading's own names (`syllabus_content_set`, `syllabus_track`,
  `syllabus_track_content_set`), and each node's sets in
  `syllabus_node_content_set`, so IB "Additional higher level" content is told
  from standard level without being forced into Core/Supplement. The Catalogue
  can show one track's content. `syllabus_node_detail` keeps each node's
  attributes (`peep.teaching_hours.v1`), page evidence and any blocks holding
  more than text (tables, LaTeX).
- **Idempotence:** `node_key` is the path of printed labels (or titles) from the
  root, prefixed with content sets for outcomes, e.g. `Biology/B2/B2.2/core:1`.
  An identical reading (same digest) changes nothing. A different reading of the
  same edition updates nodes with the same key in place (IDs, and so tags,
  concepts and crosswalks, are kept), adds new ones and leaves unmentioned nodes
  alone, so partial and chunked readings accumulate. Nothing is deleted.
- **Exam make-up (2026-12-24, designed from 0654 2028–2029):** the conventions
  are in `prompt.txt`. A `component` node with a `component_code` becomes a
  `syllabus_component` row (method, duration, marks, question count and format,
  content sets, grade range; the rest of `peep.assessment.v1` in
  `details_json`); `component_code` matches `paper_entry.component_code`. A
  paper described twice is one row, the later description filling gaps. A
  `route` node becomes `syllabus_route`, its papers (`includes` relations, and
  `option` relations through a `choice_group`) `syllabus_route_component`; a
  reading that names a route's papers restates them whole. `syllabus_weighting`
  holds a paper's share of the qualification (`weight_percent`), an objective's
  share of it (`peep.objective.v1`) and an objective's share of a paper (a
  `weighting` relation with `peep.weight.v1`). One figure printed for several
  objectives ("AO1 + AO2 50%") is one row naming them all
  (`peep.weight.v1.joint_with`, `syllabus_weighting_objective`); it is never
  split. Rows are kept by key like nodes.
  The review warns when a route's papers, the objectives overall or the
  objectives within a paper do not add up to 100%.
- **Paper codes:** `component_code` in a reading is the printed number. Levels can
  set different papers under one number, so IB papers are stored under the library's
  codes, level then number (`HP1A`), taken from the route that includes them;
  elsewhere descriptions of one number that disagree between routes are kept apart by
  route. A component without a number that a route includes (internal assessment) is
  stored under its printed label; an unnumbered part of a paper (Section A) under its
  paper's code and its label. Booklets and sections point at their paper
  (`parent_component_id`).
- **Other:** every node with no home above, of any kind, becomes a
  `syllabus_other` row with `category` = its kind, or for kind `other` the
  reader's own `peep.other.v1.category` and `reason`. The row keeps its text,
  its parent (a syllabus node, another such row, a paper or a route) and the whole node (content
  sets, attributes, blocks, evidence) in `data_json`. Rows start
  `unreconciled`; a later schema that gives a category a home reconciles them.
  A restated row keeps its reconciliation state.
- **Links (2026-12-24):** every other relation (guidance for an outcome, a
  linking question's target, what a paper assesses, a change to an entry) is a
  `syllabus_relation` row between whatever each end was saved as: a node, an
  other row, a paper or a route, with the reading's predicate, basis, attributes
  and evidence. Only a relation to a choice of papers, which has no row, is
  left in the stored JSON, and the review says so.
- **Contract additions (still version 1, all optional):** `peep.assessment.v1`
  gains `question_count`, `question_format`, `grade_range`, `weight_percent`
  and `weight_approximate`; new `peep.objective.v1` and `peep.other.v1`;
  `peep.weight.v1.joint_with`; `peep.teaching_hours.v1` (`entries` of `for`, a
  content set or track id, and `hours`).
- **Export and merge** leave the make-up, level, detail and link tables behind
  for now (`LEFT_OUT` in `webui/library-rows.js`); syllabus nodes still travel.

Getting a reading (2026-12-22): the dialog builds the AI's instructions from
`prompt.txt`, a source manifest for the chosen PDF (filename, SHA-256, page count)
and `response.schema.json`, to copy into a chat AI or send to the default AI
endpoint (`webui/syllabus-ai.js`). An endpoint reading sends three pages per
request (text, pictures optional) with the identity, content sets and nodes read
so far, renames each request's node IDs (`b<n>.<id>`), drops repeats of earlier
nodes, renumbers positions and combines the replies into one reading. Its producer
is set by the host: `api_ai`, endpoint host, model, prompt template and prompt hash.

Remaining steps, in order:

1. Browser check of the dialog on a scratch library; then a complete 0654
   2028–2029 reading (the local draft has four content nodes).
2. Show saved syllabus trees. Done on the **Syllabuses** page
   (`webui/syllabus-view.js`, library worker `syllabusTrees`). An explorer dimension waits for question tags.
3. Catalogue syllabus PDFs as documents so evidence can become `source_region`
   rows and `syllabus_edition.document_id` can be set.
4. Question-part tags (`part_syllabus_tag`, `review_state = 'proposed'`). Peep
   has no deterministic signal for this, and policy forbids inventing a
   deterministic syllabus component, so proposals should come from an AI route
   (`origin = 'ai'` with a derivation run) or a person, and be reviewed. The
   contract has no tagging profile yet.
5. Reconcile `syllabus_other` categories into tables of their own as uses
   appear (command words, mathematical requirements, rubrics), and a way to
   retire nodes a corrected reading drops.
6. Carry the exam make-up and other tables through library export and merge
   (`library-rows.js`); today only the stored reading travels.

## Storage proposal against the existing bank

Keep `document`, `document_page`, `source_region`, `syllabus`, `syllabus_edition`,
`syllabus_node`, concepts, question tags and reviewed crosswalks. Do not replace
working structures with an unqueryable JSON-only syllabus store.

1. **Immutable staging (in `question_bank.sql` since the first syllabus slice):**
   `document_import_batch` (whole response + payload digest + contract/profile
   versions + review state + derivation run; payload columns immutable by trigger)
   and `document_import_source` (batch source key → exact original SHA-256 and
   filename, plus the library document when the original is catalogued).
   Multiple attempts/revisions are separate batches. Duplicate detection uses
   the response digest, never globally unique filenames.
2. **Reviewed curriculum projection:** syllabus identity → existing syllabus and
   edition; topic/outcome/skill/objective nodes → existing syllabus_node where
   semantics fit; regions → source_region. Keep a projection map from each batch
   node ID to its database record so provenance is not lost. Add revision/snapshot
   ownership before replacing any existing projected syllabus tree.
3. **Necessary future extensions:** many evidence regions per syllabus node;
   ordered rich node blocks; content-set/track membership; typed assessment
   components/routes/weights; rubric bands; resource/rule nodes and relations;
   revision/projection provenance. The current five node kinds, single region,
   plain outcome text and `core/supplement/shared` tier cannot faithfully store
   all four subjects. Do not force new kinds into `topic` or `outcome`.
4. **Historical identity:** `(board, qualification, code)` identifies a course;
   exam-year applicability + publisher version + exact source hash identify a
   document-backed snapshot. Existing `syllabus` uniqueness omits qualification,
   and `syllabus_edition` has only one document: evaluate additive snapshot/source
   associations before broad multi-board imports. Unknown publisher versions in
   old material must not be filled with a fabricated `1`.

The staging proposal intentionally does not claim semantic validation through SQL.
An eventual importer must recompute the response digest, match envelope/profile
columns to the payload, bind local source hashes, check references/coordinates,
reconcile against the applicable edition and present changes for review. SQL
approval alone does not project data or validate a syllabus. Review/source-link
immutability, transaction boundaries and identifier reconciliation still need a
service implementation before live use.

## External AI workflow and validation

1. Select local PDF(s). Peep should export their manifest, the prompt and schema.
   Uploading to an external AI remains an explicit user action; no upload happens
   here. A future API adapter uses the same contract and source-selection policy.
2. Give `prompt.txt`, `response.schema.json`, the manifest and selected PDFs to
   the external AI. Start with the local 0654 2028–2029 document, then 2025–2027,
   then older editions as needed. Request bounded scopes for long documents.
3. Receive complete, valid JSON even for partial output. Batches retain local
   IDs in their own namespace; a future merger must scope IDs by batch and must
   not assume chunks are complete or automatically compatible.
4. Validate syntax/schema/references and source anchors. Review source wording,
   mathematical meaning, tier membership, completeness, routes and exceptions.
   Keep source PDF fallback access throughout. Never auto-approve imported AI.
5. Store the immutable draft and later project accepted information transactionally,
   preserving existing editions, annotations and independently reviewed mappings.

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-validation.txt
.\.venv\Scripts\python.exe tools/validate_ai_document.py schema/ai-document/example.json
```

Optionally supply `--source "doc1=C:\path\to\original.pdf"` for each source to
check actual PDF hash, page count and box bounds. A null hash is permitted in an
unbound draft, but rejected when checking a real source; the host must establish
the binding before acceptance. Filename/page count alone are not identity.
The validator checks structure, references, duplicate IDs, parent cycles, content
sets, evidence ranges and coverage consistency. It does **not** prove correct
transcription, inferred relationships, legal routes, complete scope or matching
syllabus identity. It writes no database and makes no network requests.

This tooling dependency is separate from the browser extraction distribution.
If validation moves into the browser, evaluate jsonschema and its rpds dependency
against the pinned Pyodide runtime or use a compatible schema validator at the
UI boundary. Never introduce alternative browser extraction heuristics.

Next implementation work: source-manifest export, domain-aware review (the
syllabus dialog is a first, structural one), chunk reconciliation beyond keyed
syllabus nodes, normalized schema migrations and
atomic persistence adapters. A provider/API-key integration is optional and can
follow later. Endpoint configuration (local Ollama or any OpenAI-compatible API) now
exists in Settings (see the Web UI guide), but no AI route calls it yet. A full dedicated syllabus extractor is not a prerequisite.
External-AI work cannot be silently rerun by background maintenance: a replacement
requires another user-submitted batch, or a configured and authorised API route.
Changed source/model/prompt inputs produce new provenance rather than overwriting
the original interpretation.
