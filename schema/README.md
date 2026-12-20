# Peep question bank schema

[SQLite question bank schema](question_bank.sql). The Whiskers engine publishes to this library. See the [library architecture, identity and recovery contract](library.md). The published browser copy is checked against it before deployment.

See [AI-assisted document and syllabus storage](ai-document/README.md) for the
newer cross-subject design, external-AI interchange contract and proposed staging
tables. These proposals do not change the live bank schema yet.

See [native formats](native-formats.md) for the proposed design for storing
question content as meaning (LaTeX, mhchem, SMILES, netlists, charts) with
pictures kept as evidence. It is a proposal only.

See [IB Diploma groundwork](ib-groundwork.md) for the staged plan to support IB
examinations. It is planning only, with no IB extraction yet.

## Source texts and line references

**Schema roadmap, not part of the live schema.** A passage, poem, transcript
or source in a separate insert may serve several questions. A reference to
“Source B, lines 12–16” must retrieve the same words on paper and on a phone.

- **Shared source.** Use one `paper_resource` of kind `source_text` per
  passage version. Keep its printed label, title, attribution and ordered
  text. Link its original page regions through `resource_source` and all
  referring parts through `part_resource`. Keep the label distinct from the
  title. A revised transcription must not change an older revision’s citations.
- **Printed lines.** Propose `resource_line` keyed by resource and source-line
  position, with a source region and a half-open Unicode code-point range into
  that version’s text. Group fragments on the same printed line before prose
  reflow. Keep paragraph and stanza breaks; a PDF text run or browser wrap is
  not a new reference line.
- **Margin counters.** Record the exact printed label and its own region only
  where a counter appears, typically every fifth line. Keep it out of passage
  text and question numbering. Track numbering sequences across pages and
  explicit restarts. Distinguish printed numbers from numbers inferred between
  consistent anchors; flag gaps or ambiguous counting rather than guessing.
- **Citations and display.** Allow multiple line ranges per part–resource link,
  retaining the printed citation and its source region. Resolve endpoints to
  source lines, not screen rows. Display the original counters beside their
  lines and highlight the requested range, including unnumbered lines. For
  example, with anchors 10, 15 and 20, lines 12–16 span five source lines;
  only 15 has a printed counter in that range. Keep the source view available
  when the range cannot be resolved.

Start with a shared passage spanning a page break and a numbered insert.
Check that two questions can cite overlapping ranges without copying text,
and that reflow and re-extraction preserve the original references. Plan
additive migration, copying and revision retention before changing
[the bank schema](question_bank.sql). See the [extraction roadmap](../benchmark/DEVELOPMENT.md#roadmap).

## Corpus reviewed

| Local 2025 folder | Question papers | Mark schemes | Other PDFs |
| --- | ---: | ---: | --- |
| March 0654 | 6 | 6 | 1 threshold sheet, 1 examiner report |
| June 0654 | 18 | 18 | 1 threshold sheet, 3 confidential instructions |
| November 0654 | 18 | 18 | 1 threshold sheet, 3 confidential instructions |
| Specimen set filed under 0654 | 6 | 6 | 1 confidential instructions |
| **Total** | **48** | **48** | **11** |

The automated audit opened 107 distinct PDFs and matched all 48 question papers to their corresponding mark schemes by the local series and component identifiers. I checked page structure across the full set and spot-checked cover codes, question markers, and marking layouts. Individual question transcriptions and marks have yet to be reviewed.

- **Specimen identity.** All 13 local specimen PDFs print 0973, including the six question papers and their schemes. The official 0654 specimens have separate covers. Treat the locally filed set as 0973 and use the 0654 specimens to validate the 0654 intake separately. Cambridge confirms that the corresponding 2025–2027 courses share subject content and use different grading. [Official 0654 Paper 4 specimen](https://www.cambridgeinternational.org/Images/671242-2025-specimen-paper-4.pdf#page=1) · [Official 0654 Paper 6 specimen](https://www.cambridgeinternational.org/Images/671402-2025-specimen-paper-6.pdf#page=1) · [Cambridge on the 0973 syllabus](https://help.cambridgeinternational.org/hc/en-gb/articles/23172899772946-Have-there-been-many-changes-to-the-new-Co-ordinated-Sciences-9-1-0973-syllabus-for-2025-to-2027)
- **MCQ.** Each of the 16 papers on components 1 and 2 has 40 numbered items and a matching 40-entry answer key. Options can be arranged vertically or in columns, and the papers contain vector graphics, occasional raster images and legacy symbol-font characters. Choices need separate ordered content and a link to the scheme.
- **Theory and practicals.** Each component 3 or 4 paper shows 12 question totals adding to 120. The 0973 specimen Paper 4 question 7 starts on PDF page 16 and has its total on page 17. All 16 practical papers include qualitative-analysis reference material. The explicit question-total labels alone add to 53 on each practical paper, while the specimen covers state 60. The importer must reconcile printed part marks, the paper maximum and the scheme independently. [Cambridge assessment details](https://www.cambridgeinternational.org/Images/664572-2025-2027-syllabus.pdf#page=79)
- **Marking.** The source schemes have nested identifiers, scheme-wide instructions and individual marking rules, including alternatives, units, significant figures and error carried forward. A structured answer entry may need its own evidence region and review. [Official 0654 Paper 4 specimen mark scheme](https://www.cambridgeinternational.org/Images/671244-2025-specimen-paper-4-mark-scheme.pdf#page=3)
- **Historical formats.** I sampled local 0654 papers and available schemes from 2003, 2010, 2017, 2019 and 2024. The 2010 Paper 21 is Core and has a structured scheme. The 2017 Paper 21 is Extended MCQ. The 2003 Paper 6 cover prints both 0653/06 and 0654/06. A paper number, filename or containing folder is insufficient to determine an assessment format or all of its syllabus affiliations.

## Legacy importer and storage records

The current [question objects](../peep_objects.py) store one page and bounding box, then keep text, tables, diagrams, choices and response space in separate lists. The [Cambridge parser](../importers/cambridge/cambridge.py) looks for a bold left-margin number, creates a new question for each detected box, and generates sequential numbers across those boxes. It classifies spans and visuals but leaves the question tree, choice parsing, mark-scheme alignment and syllabus tags unpopulated. Its current geometry rule returned 40 candidates on the 14 live MCQ papers and zero on both specimen MCQ papers and the 32 theory/practical papers. The text pass also encountered non-integer PDF direction components on three pages.

| Records | What they establish |
| --- | --- |
| `local_file`, `document`, `document_cover_code` | One file per exact SHA-256, with document role, original filename, observed codes and cover evidence. Same-looking files with different hashes stay distinct until reviewed. |
| `paper`, `paper_entry`, `assessment_format` | A paper is the assessment content for a particular series and year. Each entry binds it to a syllabus edition, component, optional variant, tier and versioned assessment format. An empty variant means the paper officially has no variant. Leave unresolved metadata in intake until confirmed. |
| `paper_document`, `series_document` | Connect confirmed question papers, schemes, errata and practical instructions to papers. Threshold sheets and examiner reports can be held at series scope. A genuinely joint paper gets multiple entries and one question tree. |
| `extraction_run`, `document_page`, `source_region` | Keep independent component/input version snapshots in `components_json`, importer and layout profile diagnostics, rule configuration and optional raw snapshot. Missing component provenance is unknown. Anchor evidence to the exact PDF and zero-based page index with a separate printed label, rotation and bounding box in PDF points. |
| `question`, `question_revision`, `question_part` | A stable source question key uses a section plus printed label where needed. A revision contains a tree, with the common stem at the root and answerable parts at any depth. An authored question has its own identity. |
| `part_source`, `content_block`, `block_source`, `question_choice`, `paper_resource` | Render ordered content across pages. Blocks represent text, equations, figures, graphs, tables and response spaces. Choices own their blocks. Paper resources preserve shared instructions, constants and references. |
| `mark_scheme`, `mark_entry`, `part_mark_entry` | Keep scheme-wide rules and independently located source entries. Align a scheme entry with one or more exact part revisions and review the link. Authored questions can have their own scoring rubric. |

Store page regions as zero-based indexes with top-left coordinates in unrotated page space. The importer should record transformations when converting extractor coordinates. A part or block can have several regions. Store raw text spans and font/direction details in the optional local extraction snapshot. Use versioned block payloads for normalized runs, table cells with spans or blanks, graph data and asset references. A PDF region also gives the local reader a faithful fallback for content that is still pending extraction.

Use detected cover codes, filename hints and layout features to select a profile. Record which profile was used on every run. Keep released syllabus editions and historical question content addressable. A parser change creates a draft revision and preserves the previously approved one. Compare by stable question key and part path during reconciliation, and review splits, merges and changed part labels before carrying annotations forward.

For a first import, validate cover identity and paper pairing, build the question tree, then add blocks and scheme links. Check MCQ choice counts and keys, parent/child reading order, printed marks and official totals before promoting a revision. A linked marking row can cover more than one part, and a parent total may already include its children. Count scored leaf allocations once and keep unresolved marks nullable.

## Mapping within and across syllabi

Keep three kinds of evidence distinct.

1. **Native tagging.** A part gets a tag on the exact edition and syllabus outcome that applied to its paper. The same tree can hold topic, objective and skill nodes, with Core and Supplement stored on their original outcomes. A tag distinguishes primary assessment from supporting knowledge and carries review state and rationale.
2. **Shared concepts.** A syllabus-independent concept describes a stable idea or skill, such as determining volume by displacement. Several outcomes, editions and syllabi may link to it. A concept hit is useful for discovery and can lead to a narrower applicability review.
3. **Reviewed crosswalks.** An edge relates two exact edition nodes as equivalent, broader, narrower, or overlapping. It records supporting evidence, scope limits and review status. The approved view traverses in both directions and reverses broader/narrower automatically. Multiple edges express splits and merges. Match results retain their relation and rationale. Use direct reviewed links for alignment, with an additional applicability review when chaining through several editions.

A concrete case is density in 0654. The 2023–2024 edition separates measurement of liquids and regular solids in `P1.4` Core item 2 from displacement of irregular solids in Supplement item 3. The 2025–2027 edition groups the measurement methods in Core item 2 and adds a separate item 3 about predicting floating or sinking. A question on the older measurement method can be found under the newer outcome through a crosswalk, while its original tier, narrower task and date remain visible. The reused item number alone would make the wrong match. [2023–2024 syllabus](https://www.cambridgeinternational.org/Images/597069-2023-2024-syllabus.pdf#page=49) · [2025–2027 syllabus](https://www.cambridgeinternational.org/Images/664572-2025-2027-syllabus.pdf#page=58)

Apply the same model to 0654 and 0973 editions, then to related 0653 or single-science outcomes on their own evidence. Keep assessment format, expected reasoning and tier visible alongside topical overlap so a search for an equivalent item can distinguish a factual recall question from a practical investigation.

## AI derivatives and essentialised exemplars

Keep generated variants, explanations, question rewrites, and proposed tags tied to the exact part revisions used. A derivation run records whether it was authored or generated, the model and prompt version or fingerprint where applicable, its parameters and the role of each source part. Review generated questions as authored drafts with their own expected answer and controlled marking rubric. Local selection of an existing question for illustration and independently authored production of an exemplar are both represented.

An essentialised exemplar is the shortest self-contained task that still elicits the target reasoning. Its reviewed record identifies the concept, a target syllabus outcome when relevant, the reasoning it is meant to reveal, and why the retained information is necessary. Preserve a table, graph, unit conversion, experimental constraint or plausible distractor when it is part of the intended demand. For example, a short calculation of density from a measured mass and supplied volume isolates use of the formula. Testing the displacement method requires evidence about the change in liquid volume.

Review each exemplar for answer correctness, relevance, comparable demand and completeness of scoring before it joins the exemplar set. Content approval and suitability for an external website are separate decisions.

## Local storage and draft boundaries

Keep runtime SQLite files in `database/` and document assets in the local file library. For installed use, resolve both from a user-local app data root outside the source checkout and use paths relative to the library root, with content hashes for integrity. Keep PDF bytes, extracts, crops, question data, syllabus text and generated drafts on the PC. A later website integration can explicitly select cleared or independently authored content.

The SQL draft enforces keys, core ownership, revision scoping and allowed crosswalk states. The importer service should enforce tree acyclicity, page bounds, exact PDF ownership for source regions, series years within the attached syllabus edition, and scheme-to-part and resource-to-part ownership. Validate the first working import on a live MCQ pair, a multi-page theory pair, a practical pair and a specimen pair with confirmed covers before running the full folder.
## Deferred debugger work

- Store verified LaTeX for mathematical expressions and render it at the source region in the PDF overlay. Include stacked fractions, subscripts, and superscripts in the visual checks.
- In March 2025 Paper 12, question 38, recover the missing diagram labels reported as "cloth" and "ro" and check their positions in the overlay.
- Exclude repeated headers, footers, barcodes, page numbers, and page-turn notices from extracted question content. Preserve paper instructions and reference material that affect how questions are answered.
- In Paper 12, question 6A, the gray curve comes from a compound PDF path spanning answer options. Revisit path ownership in the future extraction pass.
