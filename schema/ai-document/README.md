# AI-assisted document interpretation: storage contract

The JSON contract and prompt are in use: **syllabus readings are reviewed and saved
into a library** (see [Syllabus projection](#syllabus-projection)). Question-paper
readings are not projected yet.

Whiskers is Peep's extraction engine. This is an **alternative AI-assisted
interpretation route**: structured results from a user's external AI or from an AI
endpoint set up in Peep. Any document can use the generic route; richer document
profiles are added only as their meaning and storage needs become clear. There is
no bespoke PDF syllabus parser, and none is needed.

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
- **Producer:** external AI, AI endpoint or human; nullable provider/model,
  prompt identity/fingerprint and timestamp. Unknown remains unknown. External
  AI does not inherit the current versions of Peep's heuristic components.
- **Profile:** `generic_document`, `syllabus` or `question_paper` (below), independently versioned from the
  interchange contract. Syllabus identity includes explicit exam years, publisher
  version and publication-date text with page evidence. Years need not form a
  continuous interval, and version numbers are not ordered across editions.
- **Nodes:** local IDs, parent/position, printed label, kind, title, content-set
  memberships, ordered rich blocks and evidence. The kinds are below. Peep gives
  each one its row and address when a reviewed reading is saved; the AI invents
  neither, nor a label that is not printed.
- **Blocks:** text, LaTeX, tables, code, lists, figures and other content. Keep
  prose separate from LaTeX; write chemistry (formulas, ions, equations, nuclides)
  in mhchem, `\ce{H2SO4}`, `\ce{2H2 + O2 -> 2H2O}`, never as plain maths such as
  `\mathrm{H}_2\mathrm{O}`; preserve code whitespace; table `data` can retain
  cells/spans; figures can retain source-region references until asset generation.
  A list has no text of its own: `data.items` holds its entries without bullets,
  `data.levels` how deep each is (0 first), `data.labels` the printed "(a)" or
  null. The last two may be left out when every value would be 0 or null.
  Never run code or fetch external asset URLs contained in an AI response.
- **Relations:** node endpoints, predicate, evidence and an explicit/inferred
  basis. A syllabus uses `includes`, `option` and `weighting` for its exam make-up;
  `assesses` (paper, section or question group → objective or content), `depth`
  (statement → the objective printed beside it), `classified_under` (command word →
  objective), `guidance_for`, `applies_to`, `see_also`, `revises` and `requires` (a paper, unit or
  statement → the content it assumes; `peep.requires.v1` names a `part` when only part is
  assumed). A route sat over two years gives each `includes` a `peep.stage.v1` (`year`, `label`).
- **Coverage:** semantic scope AND pages, state, extracted node IDs and reason.
  `present`, `partial`, `absent`, `not_extracted` (left out on purpose) and
  `failed` (should have been read and was not, or did not fit) are distinct. A
  syllabus reading whose coverage accounts for every page replaces the last one.
  Visiting every page does not prove that every scope was extracted completely.
- **Issues:** uncertainties, missing evidence and unreadable elements, tied to
  nodes/regions when possible. No AI confidence number substitutes for review.

A syllabus uses these kinds; `prompt.txt` says when to use which. Those with a facet
are its **points**, what a question can be tagged with; the facet is what such a tag is
about (`webui/syllabus-points.js`):

| Facet, or use | Kinds |
| --- | --- |
| `content` | `discipline`, `topic`, `example_topic`, `outcome`, `formula`, `required_diagram`, `required_calculation` |
| `objective` | `assessment_objective` |
| `command_term` | `command_word` |
| `skill` | `skill`, `practical_skill`, `mathematical_requirement` |
| `nature_of_science` | `nature_of_science_aspect` |
| `knowledge` | `knowledge_area`, `knowledge_theme`, `knowledge_heading`, `knowledge_question` |
| `concept` | `key_concept`, `conceptual_understanding` |
| `text` | `set_text` |
| `language` | `language_item` |
| Exam make-up | `component`, `route`, `choice_group` (of papers) |
| Other content | `aim`, `rule`, `guidance`, `example`, `resource`, `rubric`, `rubric_band`, `guiding_question`, `linking_question`, `change`, `choice_group` (of content) |

Any other kind is kept as other content under its own name; `other` with
`peep.other.v1` names a thing that has no kind.

Strict envelope fields catch typos; flexible `attributes`/block `data` preserve
unanticipated details. Known attribute namespaces already have typed shapes:

| Namespace | Fields / meaning |
| --- | --- |
| `peep.assessment.v1` | component code, method, minutes, maximum marks, question count and format, grade range, share of the qualification, overall-grade vs separate-endorsement contribution, calculator policy and reporting scale |
| `peep.route.v1` | `all_of` or `choose`, with `choose_count`; use relations to component/choice-group nodes |
| `peep.objective.v1` | an assessment objective's share of the qualification |
| `peep.weight.v1` (relation) | percentage, approximate flag, `joint_with` (objectives that share the figure). On `weighting`: an objective's share of a paper, or of the qualification on one route. On `includes` or `option`: a paper's share on that route |
| `peep.teaching_hours.v1` | `entries` of `hours` and `for`, a content set or track, or null for all |
| `peep.availability.v1` | `entries` of `exam_years`, `series` and `component_ids`: when and in which papers a set text, topic or paper is set; null means every one |
| `peep.change.v1` | the `version` that made a change, its `published` date, the `area` (heading) it is printed under and the printed codes or names of the `points` it changes |
| `peep.rubric.v1` | minimum/maximum marks and strand; retain band descriptors in rich blocks |
| `peep.formula.v1` | provided/recall-required/not-stated status and applicable component-node IDs |
| `peep.other.v1` | `category`, the reader's own label, and why it matters |

Finished readings also use these. They have no typed shape and nothing reads them yet;
they are kept with their row:

| Namespace | Fields / meaning |
| --- | --- |
| `peep.reference.v1` | `printed`: on a relation, the words of the printed reference, with its `level` where it names one; on a question, the words it stands beside |
| `peep.set_text.v1` | the `author` of a set text, null for an anthology |
| `peep.subjects.v1` | `entries` of `names`, `link` and `wording`: subjects a guide names under an area or theme of knowledge, and how it brings them in |
| `peep.command.v1` | `objective`: the number of the objective printed beside a command word |
| `peep.shared_hours.v1` (relation) | `hours` the target shares with the nodes in `joint_with` |

New namespaces should be documented and versioned, not silently interpreted by
the UI. These types are not a completed assessment-rule evaluator: exclusions and
exceptional rules remain evidenced rule nodes until a typed representation can
express them faithfully.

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

## Syllabus projection

- **Entry point:** Catalogue → **Add a syllabus…** (writable libraries
  only). The dialog takes a `syllabus` reading as a JSON file, runs the structural
  checks in `webui/syllabus-projection.js`, finds each source PDF by filename in
  `import/` (or asks for it) and binds it by SHA-256. It shows identity, coverage,
  warnings and what will be saved. **Accept and save** is the review: the batch is
  stored `approved` with `reviewed_by = 'library user'`, and only then projected.
  Nothing is uploaded.
- **From the folder:** a reading named `….peep-reading.json` anywhere
  under a library's `import/`, with its PDFs anywhere under it too, is saved by the
  import that runs there (`webui/syllabus-intake.js`): the same checks, the suggested
  edition when it lacks nothing, and
  `reviewed_by = 'imported from the folder, not checked by a person in the dialog'`.
  Update notices come after the others and wait for the edition they are about.
- **Write:** library worker operation `importSyllabus` → `projectSyllabus`, in
  one transaction with foreign keys on. It stores the whole response
  (`document_import_batch`, whose payload never changes), the source binding
  (`document_import_source`), a `derivation_run` (`purpose = 'syllabus-reading'`;
  missing model or prompt hash stored as `unknown` with `last_identified_model`, per
  native-formats D4; the producer's own `component_versions` only, never Peep's) and
  the content, with `syllabus_node_projection` mapping each batch node ID to its
  row. An identical reading (same digest) changes nothing.
- **Identity:** what a guide does not print is confirmed by the person, never
  refused or written into the reading. `webui/syllabus-identity.js` suggests
  values; `projectSyllabus` requires the confirmed edition and keeps it as
  `confirmed_edition` in the derivation run's `configuration_json`. A placeholder
  syllabus title (title = code) is replaced; a qualification mismatch is refused.
- **Edition:** a syllabus and its first exam year, whatever the version. The years
  and version of a `syllabus_edition` row are what papers are filed by and are
  never changed; `syllabus_edition_span` says what the edition holds: its years
  (`last_exam_year` NULL = open; a later save that gives one closes it), the
  version, and the reading its content follows. A library paper falls under the
  saved edition of its syllabus with the latest first year that still covers its
  exam year (`editionPapers`), joined to its make-up by `component_code`;
  `paper_entry.edition_id` is not rewritten.
- **Points:** every kind with a facet above is a `syllabus_node`, with its printed
  label, title, position and own words (`outcome_text`: prose, with LaTeX kept
  inside `\(…\)`). Each entry of its lists is a point of kind `item` below it, so
  that the last level of every list can be tagged; an `outcome` printed under
  anything but a heading is stored as an `item` too. An item, and a topic under a
  point that is not content ("Scope" under an area of knowledge), has the facet of
  the point above it. A point printed under a paper or other content hangs from
  the nearest point above and has a `part_of` link to what it is printed under.
  `syllabus_node_detail` keeps attributes, page evidence and any blocks holding
  more than text; source regions are not created, because syllabus PDFs are not
  catalogued as documents.
- **Addresses:** `node_key` is a point's address, unique in its edition and never
  shown as if printed. A printed label that is a whole code and occurs once is the
  address (`A1.1.1`, `AO1`); any other label follows the address above it
  (`C11.7.6.a`). Command words, concepts, skills, texts, formulas and the like are
  named (`CT.describe`, `KC.scarcity`, `SK.T1`), so that a term has one address in
  every syllabus. A heading without a label takes its initials (`OA.1.FP`), anything
  else the next letter, then roman numerals one level down (`A.1.1.1.d.ii.a`). Once
  given, an address stays: a later reading meets the saved points by label with
  alike wording, by the same wording, then by close wording, never by place, and
  what it meets keeps its row, its address and so its tags, concepts and
  crosswalks. An address is never given to another point. Only while nothing is tagged
  with a point or linked to it does a label corrected into a code of its own give that code
  (a misprinted "A.2.3.4" read again as `A2.3.4`), with what stands below it.
  A node may carry `"peep.address.v1": { "prefix": "SL" }` in its attributes: the
  addresses of that node and of what stands below it then begin with the prefix
  (`SL.1.1`, `SL.AO.1`), printed codes included. It is for two documents read as one
  edition whose printed numbers repeat (the IB Mathematics SL and HL guides of 2014);
  things known by name, such as command terms, take no prefix.
- **Levels:** content sets and tracks are saved under the reading's own names
  (`syllabus_content_set`, `syllabus_track`, `syllabus_track_content_set`), and each
  point's sets in `syllabus_node_content_set`, so IB "Additional higher level"
  content is told from standard level without being forced into Core/Supplement.
  An item has its statement's sets unless it states its own. `tier` is set only for
  0654-style `core`/`supplement` sets (`shared` for both).
- **Whole and partial readings:** a reading is whole when its coverage accounts for
  every page of its first source, pages left out on purpose included, but not
  `failed` ones. A whole reading takes the edition over: it sets the version held,
  removes papers, routes, shares, tracks, links and other content it does not state, and
  leaves points it does not state **withdrawn**, with their address, tags and
  crosswalks (`syllabus_node_detail.batch_id` older than
  `syllabus_edition_span.batch_id`). It keeps other content a person has
  reconciled or dismissed, and changes unless they came from an earlier reading of
  the same PDF. A whole reading of an earlier version than the one held is refused.
  Any other reading adds and updates, so partial and chunked readings accumulate in
  the edition's order.
- **Update notices:** a notice is a reading of its own, saved onto the edition it is
  about, which must exist: `document_kind` `syllabus_update`, or simply a reading
  that holds only `change` nodes. It never touches points, papers or the version
  held. A change is one `syllabus_other` row however often it is printed, met by its
  wording, version and numbers, with a `revises` link to each point or paper it
  names by printed code or name. Restated without points, as notices do with older
  changes, it keeps those it has. It is **outstanding** while its version is later than
  the version held; that is compared when shown (`editionChanges`), never stored, so
  saving that version settles it.
- **Exam make-up (designed from 0654 2028–2029):** the conventions
  are in `prompt.txt`. A `component` node with a `component_code` becomes a
  `syllabus_component` row (method, duration, marks, question count and format,
  content sets, grade range; the rest of `peep.assessment.v1` and any availability in
  `details_json`); `component_code` matches `paper_entry.component_code`. A
  paper described twice is one row, the later description filling gaps. A
  `route` node becomes `syllabus_route`, its papers (`includes` relations, and
  `option` relations through a `choice_group`) `syllabus_route_component`; a
  reading that names a route's papers restates them whole. `syllabus_weighting`
  holds a paper's share of the qualification, an objective's share of it and an
  objective's share of a paper, for every route or, with `route_id`, for one ("60% of
  the AS Level, 30% of the A Level"). One figure printed for several objectives
  ("AO1 + AO2 50%") is one row naming them all (`syllabus_weighting_objective`); it is
  never split. Rows are kept by key. The review warns when a route's papers, the
  objectives overall or the objectives within a paper do not add up to 100%.
- **Paper codes:** `component_code` in a reading is the printed number. Levels can
  set different papers under one number, so IB papers are stored under the library's
  codes, level then number (`HP1A`), taken from the route that includes them;
  elsewhere descriptions of one number that disagree between routes are kept apart by
  route, unless they differ only in their share. A component without a number that a
  route includes (internal assessment) is stored under its printed label; an
  unnumbered part of a paper (Section A) under its paper's code and its label.
  Booklets and sections point at their paper (`parent_component_id`). Where a reading
  names papers by node ID (availability, formulas), these codes are saved, as
  `components`.
- **Other:** every node with no home above, of any kind, becomes a
  `syllabus_other` row with `category` = its kind, or for kind `other` the
  reader's own `peep.other.v1.category` and `reason`. The row keeps its text,
  its parent (a syllabus node, another such row, a paper or a route) and the whole node
  (content sets, attributes, blocks, evidence) in `data_json`. The entries of its
  lists, and of a paper's or route's, are rows of category `item` below it. `item_key`
  is an address too (`A1.1.2:guidance.1`, `rule.4.b`, `paper-1.a`). Rows start
  `unreconciled`; a later schema that gives a category a home reconciles them.
  A restated row keeps its reconciliation state.
- **Links:** every other relation (guidance for an outcome, a
  linking question's target, what a paper assesses, a change to an entry) is a
  `syllabus_relation` row between whatever each end was saved as: a node, an
  other row, a paper or a route, with the reading's predicate, basis, attributes
  and evidence. Only a relation to a choice of papers, which has no row, is
  left in the stored JSON, and the review says so.
- **Tags:** `part_syllabus_tag` names a question, a part path (`''` = the whole
  question) and a point, of any edition, so it outlives a re-extraction and does not
  hold one back. `read_sha256` fingerprints the words it was judged on. A tag by
  `rule` (a command term found in the words) or `ai` needs a derivation run. Peep has no
  deterministic signal for content, and policy forbids inventing a deterministic
  syllabus component, so content tags come from an AI route or a person, and are
  reviewed. `relation`: `primary` (what the part is mainly about), `supporting`
  (also needed), `alternative` (one of several points the mark scheme accepts),
  `combination` (one of several points that are all essential together, none of
  them the main one alone). A part may carry any number of tags.
- **Tag files:** tags arrive in a file named `….peep-tags.json` anywhere under a
  library's `import/`, saved by the import that runs there (`webui/syllabus-intake.js`
  → `publishSyllabusTags` → library worker `importSyllabusTags` →
  `webui/syllabus-tags.js`). It names papers, questions and points as any library
  knows them, so one file serves every library that holds them:

  ```json
  {"contract": "peep.syllabus-tags", "version": 1,
   "producer": {"kind": "ai", "ref": "who or what", "model": "…", "prompt_sha256": "…"},
   "tags": [{"paper": {"board": "Cambridge", "code": "0654", "year": 2025, "series": "s", "paper": "4", "variant": "1"},
             "question": "3", "part_path": "a",
             "syllabus": {"board": "Cambridge", "code": "0654", "first_exam_year": 2025},
             "address": "B6.2.2", "relation": "primary", "confidence": 0.8, "rationale": "…"}]}
  ```

  `producer.kind` is `ai` (needs `model` and `prompt_sha256`), `rule` or `human`
  and gives the tags' origin (`ai`, `rule`, `manual`). `paper` is the paper's entry
  (`paper_entry`: series, component and variant codes; `language` when not the
  original). `question` is the question's `source_key`, or its printed label when
  only one question of the paper has it; `question_id` in place of both serves one
  library only. `part_path` `""` is the whole question. A tag is placed when its
  paper and question are in the library, the part is in the revision shown, the
  edition is saved and the address is a point the syllabus has not withdrawn. The
  placed tags are saved `proposed` in one save, under one `derivation_run` per file
  (`purpose` `syllabus-tagging`, the file's digest in its configuration), each with
  `read_sha256` of the words of the part and the parts below it. A tag already
  live for its question part and point is left alone, whatever its state, so a file
  saved twice changes nothing. Tags that cannot be placed are reported with their
  reasons and do not hold back the others; a file waits while an edition it names
  is not saved. A person reviews proposals under the question in the Preview.
- **Content a syllabus does not have:** a tag file may also list, in `outside`, parts of
  older papers on content that an edition does not have:

  ```json
  "outside": [{"paper": {…}, "question": "3", "part_path": "b",
               "syllabus": {"board": "Cambridge", "code": "0654", "first_exam_year": 2025},
               "topic": "eutrophication", "partly": false}]
  ```

  `paper`, `question`, `part_path` and `syllabus` are as in a tag (no `question_id`); `topic` names the
  content in a few words; `partly` says that the part also tests something the edition has. No
  point can carry this, so the list is kept as given in the file's
  `derivation_run.configuration_json` and placed when it is read (`outsideMarks`). It counts for
  that edition and later ones. Of several files on one part, the last saved counts. A person's own or accepted
  content tag on a part takes away its mark, unless the mark is `partly`. An entry whose question is not
  in the library is passed over, not reported. A part without an entry is unknown, not inside.
- **Rule tags:** `node tools/syllabus-rule-tags.mjs LIBRARY/database/bank.sqlite BOARD
  CODE FIRST_EXAM_YEAR > out.peep-tags.json` reads a library and writes a tag file,
  with no model: for the papers the edition covers, the command word that begins a
  sentence of a part's own words or follows a lead-in ("Using a diagram, explain",
  "Use the graph to determine"; confidence 0.8), multiple-choice parts aside, and the
  objectives an edition classifies that command word under (IB guides). A paper in
  another language takes the tags of its English version, part for part (0.7).
- **Links:** `syllabus_crosswalk` joins two points, of two editions of one syllabus
  or of two related syllabuses, as `equivalent`, `broader`, `narrower` or `overlaps`
  (the first point as it stands to the second), with a reason. A links file
  `<anything>.peep-links.json` in the import folder takes the route of a tag file
  (`webui/syllabus-links.js`) and waits for the editions it names:

  ```json
  { "contract": "peep.syllabus-links", "version": 1,
    "producer": { "kind": "rule", "ref": "tools/syllabus-rule-links.mjs@1" },
    "links": [ { "from": { "syllabus": { "board": "Cambridge", "code": "0654", "first_exam_year": 2025 }, "address": "B6.1.9" },
                 "to": { "syllabus": { "board": "Cambridge", "code": "0654", "first_exam_year": 2028 }, "address": "B6.1.9" },
                 "relation": "equivalent", "rationale": "The wording is identical.", "limitations": null } ] }
  ```

  A producer of kind `ai` gives `model` and `prompt_sha256`, as for tags. Each link is
  saved as a proposal of the file's one derivation run (purpose `syllabus-linking`).
  Two points already linked, in either direction, are left alone, so a file saved
  twice changes nothing; links that cannot be placed are reported and do not hold
  back the others. The Explorer's By syllabus view counts a question under the
  points its tags are linked to, and a syllabus's Related syllabuses page lists the
  links of each pair, with the share of points linked, for a person to accept or reject.
  A links file may also say which edition an edition follows, where that is not
  the same syllabus's previous edition (a renamed, split or merged subject):
  `"follows": [ { "edition": { "board": "IB", "code": "MATHX", "first_exam_year": 2021 },
  "parent": { "board": "IB", "code": "MATHEMATICS", "first_exam_year": 2014 }, "note": "…" } ]`,
  one entry per edition it came from, saved once as a proposal (`syllabus_lineage`);
  `links` may then be empty. What changed between an edition and the one it follows is
  not stored: `webui/syllabus-changes.js` reads it from the links (same, another
  level, reworded, new, dropped).
- **Rule links:** `node tools/syllabus-rule-links.mjs LIBRARY/database/bank.sqlite BOARD
  CODE FIRST_EXAM_YEAR BOARD CODE FIRST_EXAM_YEAR > out.peep-links.json` writes the
  links that identical wording gives, with no model: the same address and words,
  then words of 25 characters or more that occur once on each side,
  then the same words below two linked points. Two points whose points below all
  match are equivalent; where only one side's all do, that side is narrower.
- **Existing libraries** get these definitions when they are next written to
  (`webui/whiskers/private-append.js`), without a scan of a large table.
- **Export and merge** copy the points and their tags. The make-up, level, detail, link
  and other tables stay behind for now (`LEFT_OUT` in `webui/library-rows.js`), so a
  copy cannot tell a withdrawn point from a current one. A merge carries a tag to a
  point with the same address only if the label agrees too, or without one the wording.

Getting a reading: the dialog builds the AI's instructions from
`prompt.txt`, a source manifest for the chosen PDF (filename, SHA-256, page count)
and `response.schema.json`, to copy into a chat AI or send to the default AI
endpoint (`webui/syllabus-ai.js`). An endpoint reading sends three pages per
request (text, pictures optional) with the identity, content sets and nodes read
so far, renames each request's node IDs (`b<n>.<id>`), drops repeats of earlier
nodes, renumbers positions and combines the replies into one reading. Its producer
is set by the host: `api_ai`, endpoint host, model, prompt template and prompt hash.

Still open:

1. Catalogue syllabus PDFs as documents, so that evidence can become `source_region`
   rows and `syllabus_edition.document_id` can be set.
2. Tag questions, with a profile for it in this contract; then an explorer dimension.
3. Reconcile `syllabus_other` categories into tables of their own as uses appear
   (rubrics, rules).
4. Carry the exam make-up and other tables through library export and merge.
5. `syllabus` is unique by board and code and leaves out the qualification, and
   `syllabus_edition` has one document: look at both before broad multi-board imports.

## External AI workflow and validation

1. Select local PDF(s) and copy the prompt, schema and manifest from the dialog.
   Uploading to an external AI remains an explicit user action.
2. Receive complete, valid JSON even for partial output, with the pages that remain in
   its coverage as failed. Local IDs mean nothing outside their own reading.
3. Review source wording, mathematical meaning, tier membership, completeness, routes
   and exceptions against the PDF. Never auto-approve imported AI.

The dialog's checks are structural: references, duplicate IDs, parent cycles, content
sets of tracks, evidence pages and the source's hash. They do **not** prove correct
transcription, inferred relationships, legal routes, complete scope or matching
syllabus identity. `response.schema.json` is the full shape; any JSON Schema validator
can check a reading against it. A null source hash is permitted in an unbound draft and
refused on saving. Filename/page count alone are not identity.

External-AI work cannot be silently rerun by background maintenance: a replacement
requires another user-submitted batch, or a configured and authorised API route.
Changed source/model/prompt inputs produce new provenance rather than overwriting
the original interpretation.
