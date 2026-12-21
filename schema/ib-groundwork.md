IB Diploma examinations: groundwork
==================================

Status, 2026-12-20: **stages 3 and 4 built**: IB multiple-choice papers import through
`ib/mcq` (with their answer keys through `ib/scheme`) and other IB question papers through
`ib/written`; other IB documents are identified only. See the development log, sessions 3 and 4.
The corpus is `\\192.168.1.202\examarchive\IBO\` (2010–2025); the current scope is
2021–2025. Observed evidence is recorded in the [IB development log](../benchmark/ib-development.md),
which supersedes the expectations below wherever they differ. Nothing has been identified
or extracted. `repository/IBO/` is still empty.

Cambridge work keeps priority. Cambridge syllabi still receive substantial
corrections, so IB proceeds one gated stage at a time, each started explicitly.

## Principles

- One engine. IB uses Whiskers' existing modules, with no fork. Board-specific
  rules belong in identification, routing and templates (cover, scheme
  layout). Semantic reconstruction (glyphs, page text, notation, artwork,
  typography) stays shared.
- IB work must not cause Cambridge re-extraction. In `webui/whiskers/versions.js`, every
  pipeline depends on `classification`, which depends on `metadata`. If an IB
  identification change bumped `metadata`, every Cambridge run would be invalidated
  and maintenance would redo it. Register IB-only behaviour as separate components
  (for example `ib_metadata`, `ib_scheme_layout`) unless the change genuinely alters
  Cambridge output.
- Until IB identification is verified on real covers, IB documents stay
  source-only catalogue entries, with no route, no extraction and no maintenance.
  This already holds today: `identifyDocument` requires Cambridge publisher evidence,
  so an IB PDF is at most `unverified`. A one-word `MARKSCHEME` heading already
  matches the scheme heading pattern, but it remains unverified.
- No fabricated provenance, fixtures or synthetic covers. Rules start from local
  documents.

## Cambridge coupling inventory

The schema is already board-neutral: `syllabus.awarding_body`,
`document_identity.awarding_body`, and component and variant codes as text. The
coupling sits in code:

| Location | Cambridge assumption | IB need |
| --- | --- | --- |
| `whiskers/identification.js` `parseFileName` | `0654_s25_qp_12` grammar; four-digit codes | IB filename grammar (dispatch by board, not a merged regex) |
| `identification.js` `parseFirstPage` | `0654/12` codes, series months, Cambridge resource headings | IB cover reference, levels and time zones |
| `identification.js` `identifyDocument` | Requires `CAMBRIDGE\|UCLES\|CIE` | Board detection first, then the board's rules |
| `identification.js` `resolveRoute` | Paths `cambridge/{mcq,written,scheme}`, `cambridge-alpha-*` profiles | `ib/*` paths and profiles |
| `whiskers/catalogue.js` `sourcePath`, `inspectDocument` | `Cambridge/IGCSE/<code>/<year>`, `series = ["Cambridge", …]` | IB repository path and placement |
| `whiskers/catalogue.js` `syllabusReference` | `cambridge_syllabi.json` editions, timetables | IB subject guide editions (later stage) |
| `whiskers/records.js` (~l.320) | `awarding_body: "Cambridge"`, qualification default `IGCSE` | From identity |
| `whiskers/private-append.js` (~l.379) | `document_identity` board `"Cambridge"` | From identity |
| `whiskers/versions.js` `verifiedPipeline` | `resolved_path === "cambridge/" + pipeline` | Accept registered IB paths |
| `webui/js-extraction-worker.js` l.19, l.49 | Requires Cambridge syllabus references | Board-aware or optional |
| `webui/ui.js` `sessionLabel` | Board-gated series names | IB series names |
| `webui/catalogue.js` l.135 | Timetable panel for Cambridge only | Nothing at first |
| `whiskers/scheme-layout.js` | Modern Cambridge scheme grid | Separate IB markscheme template |

## Identity mapping (proposal, to confirm on real covers)

Observed (see the log): markschemes up to May 2023 print a reference such as
`M21/4/PHYSI/HPM/ENG/TZ1/XX/M`. Later markschemes and all question papers print
only the subject name, level, paper, date and a document number (`2225 – 6720`, markscheme
`…M`). Question papers never print the time zone. The proposed mapping onto existing columns:

| Peep field | IB value | Note |
| --- | --- | --- |
| `awarding_body` | `IB` | |
| `syllabus_code` | Subject, e.g. `PHYSI` | SL and HL share one subject guide |
| `qualification` | `IB Diploma` | |
| `exam_year` | 2025 | |
| `series_code` | May / November | **Decision:** reuse `s`/`w`, or IB codes |
| `component` | Level and paper, e.g. `HP1`, `SP2` | Keeps SL and HL papers distinct |
| `variant` | Time zone `TZ1`, `TZ2`; `''` for a single zone | Plays the same role as the Cambridge variant digit |
| language | `ENG`, `SPA`, `FRE` | No identity column; English first, others held |

## Expected document kinds (verify)

- Question papers, including Paper 1 MCQ. From the 2025 sciences guides, Paper 1
  is expected to combine 1A multiple choice and 1B data-based questions in one booklet.
- Markschemes. These are expected to use a different template from Cambridge: point-by-point ticks,
  `/` alternatives, OWTTE, ECF and `[Max n]` notes, in a Question/Answers/Notes/Total grid
  in recent years.
- Shared resources, such as science data booklets and the maths formula booklet. These map onto `paper_resource`.
- Subject reports, which correspond to examiner reports and grade boundaries. Catalogue only.
- Specimen papers for new guides.

## Porting expectations by component (verify per stage)

| Component | Expectation |
| --- | --- |
| `glyphs`, `page_text`, `figure_capture` | Expected to port unchanged: PDF evidence, not board conventions |
| `mcq_layout` | Likely close: A–D options; numbering and page furniture differ |
| `written_layout` | Moderate: `1.` / `(a)` / `(i)` labels and `[n]` marks; Section A/B |
| notation, typography, artwork | Expected to port; IB maths papers will test inline maths heavily |
| `scheme_layout` | New template; the Cambridge grid reader is reference only |
| `classification`, `metadata` | IB-specific components (see principles) |

## Stages

Each stage starts only on request, after Cambridge work allows.

0. **This plan.** No code.
1. **Corpus census, 2021–2025.** Filename grammar, cover conventions and a
   stratified sample, recorded in the log. Next: a wider cover sample (every
   in-scope subject, each style of reference) and settling the open decisions.
2. **Identification only (built 2026-12-18).** `webui/whiskers/ib-identification.js`
   holds board detection, IB rules, source paths and verified catalogue identities. There are no routes:
   `resolveRoute` refuses IB, and intake lists IB documents as not importable yet.
   Cambridge rules are unchanged. The IB revision is `identification_components.ib_metadata`
   = 1, kept outside `versions.js` so that maintenance signatures stay unchanged; register it there with
   the first IB pipeline.
   Remaining stage 2 work: cover rules for CS case studies and booklets other than ESS;
   markscheme pairing by printed document number (`2225 – 6720` ↔ `…M`, from Nov 2023);
   IB names in `webui/ui.js` `sessionLabel`; a check of the browser intake view; and,
   with permission, a full 2021–2025 identification run to measure the verified rate.
3. **MCQ (built 2026-12-20).** The `ib/mcq` route: a verified IB question paper whose
   cover prints "choose the answer you consider to be the best". IB extractors live in
   `webui/whiskers/boards/ib/` (`mcq.js`: markers, options, furniture, end of content;
   `records.js`: syllabus, format, maximum mark) and are registered as the
   `ib_mcq_layout` component and the `ib_mcq` pipeline in `versions.js`; the kernel calls
   the board module's hooks, and shared choice and block layout are declared
   dependencies. Maintenance stays off for IB runs. Answer keys of these papers import
   through `ib/scheme` (`boards/ib/scheme.js`, component `ib_scheme_layout`).
4. **Written papers (built 2026-12-20).** The `ib/written` route: any other verified IB
   question paper. `boards/ib/written.js` (component `ib_written_layout`, pipeline
   `ib_written`) drops the licence and cover pages and IB furniture, reads "1." question
   numbers, unmapped answer lines and the deeper part margin, then hands each page to the
   shared written layout. Known limits are in the development log, session 4.
5. **Markschemes (written science schemes built 2026-12-20).** Biology, Chemistry,
   Physics, Design technology and Sports, exercise and health science markschemes other than Paper 1 / 1A route to `ib/scheme` (`scheme: "written"`);
   `boards/ib/markscheme.js` (component `ib_markscheme_layout`) reads the Question | Answers |
   Notes | Total table, one entry per row, linked by label like Cambridge entries.
   Mathematics markschemes (`MATHX`, `MATHY`; built 2026-12-21) route with
   `scheme: "maths"` to `boards/ib/maths-markscheme.js` (component
   `ib_maths_markscheme_layout`), which reads the labelled running text. Marking-point
   semantics remain. Computer science and ESS markschemes use the same reader with
   `scheme: "text"` (component `ib_text_markscheme_layout`). See the development log,
   sessions 5–7.
6. **Subject-guide references** and syllabus tags.
7. **Maintenance** for IB runs: done 21 December 2026. Question papers as for Cambridge;
   a scheme by the reader whose components its run records (`maintenance.js`).

## Defaults taken in stage 2 (confirmed by the owner, 21 December 2026)

- Identity: `IB` / subject code (`PHYSI`, `MATHX`…) / year / `may`|`nov` /
  component `HP1`, `SP1A`, `BP2` / variant `TZ1`–`TZ3` (`TZ0` or none → `''`).
  The MCQ `HPM` in old references is read as `HP1`, matching the printed "Paper 1".
- Scope: the nine science, computer science and maths subjects. Other subjects are unverified with an
  "IB subject not in the supported scope yet" issue. Only English is supported.
- Question-paper time zone: the filename claim is accepted and marked
  `metadata.variant_evidence: "filename"`. Where a markscheme prints a reference, its
  time zone must agree with the filename.
- Repository path: `IBO/<CODE>/<year>/<CODE>_<session><yy>_<type>_<component>[_<TZ>].pdf`.

## Open decisions

1. Subject scope. Census proposal: sciences, computer science and maths
   (nine subjects, about 600 English question papers). Humanities and languages are catalogue only.
1a. Time-zone variant of question papers: it is printed nowhere, so it is a filename-only claim.
   Accept it as identity (an exception to the printed-evidence rule), pair it through the
   markscheme's printed `…M` number where one exists, or leave the variant unverified.
2. Series codes: reuse Cambridge `s`/`w`, or separate IB codes.
3. Repository layout under `repository/IBO/`. The proposal is `IBO/<SUBJECT>/<year>/`, keeping the
   published filename, matching how `Cambridge/IGCSE/<code>/<year>/` is used now.
4. Whether non-English papers are catalogued as separate documents of the same paper
   or held out entirely.
