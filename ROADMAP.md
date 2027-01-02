# Peep roadmap

Peep is a recursive acronym: **PEEP** = Pedantic Exam Examining PEEP.

**One roadmap · six areas · 49 independent thread briefs.** Pick a row and
paste its quoted prompt into a new Claude or GPT thread in this repository.
Use the ID as the thread title. The prompts are small assignments, not a request
to implement an entire area.

**Current priority (owner, 25 December 2026): [T0 · Exam builder MVP](roadmap/teaching.md#t0-exam-builder-mvp).**
Take the exam builder to a minimum viable product: a teacher picks topics from a syllabus,
gets reviewed questions from it and its linked syllabuses, balances them, and prints the
paper with its answer key. **Next step: close the review and integration gaps in T0 steps 1 to 3**, whose
syllabus, mapping and topic-index implementations now exist (26 December handover). The first case is IGCSE science multiple choice: 0654,
with 0625, 0970 and 0971 (for 0610 and 0620) and 0653. Until the MVP works, start other
work only if it blocks it. Other languages, other syllabuses and the new ideas
(T6, T7, T8, T9, M7, remixing, L6) wait, whatever their Start column says.

**Versions:** Peep is at **alpha 0.9** since 31 December 2026 (owner). Alpha 0.8
(28 December) had the native figures, the maths and pagination merged. Alpha 0.7 began with the Syllabuses pages
(25 December). Peep becomes 1.0 once the exam builder is complete and tested.
The [architecture review](roadmap/architecture-review.md) is written, and the
[consolidation progress table](roadmap/consolidation.md#progress) tracks the completed work. Question-bank schema v1, separate authoring storage
for local and Hosted libraries, and a Hosted importer stall watchdog are on main.
The two open owner decisions are still listed in the handover.

**Question-bank schema v1** includes the owner-approved move of `whiskers_job`
into the canonical schema. Exam
component, route and objective-weight storage remains a separate decision.
See [consolidation step 6](roadmap/consolidation.md#6-schema-version) and
[T0](roadmap/teaching.md#t0-exam-builder-mvp).

**[E8 importer reliability](roadmap/extraction.md#e8-every-paper-imports-heavy-pages-and-the-order-of-reading)**
has completed its initial fixed-order stage. Full streaming waits
for a real paper to expose a remaining memory bottleneck; the ten-times-heavier
acceptance case is still unverified.
E8 also owns [when Whiskers identifies glyphs](roadmap/extraction.md#e8-glyph-identity-and-the-order-of-reading):
prevent silent substitutions before they reach question content. [E7](roadmap/extraction.md#e7-regression-checking-and-maintainability)
holds the plan from a first static scan.

**After the MVP, where to start:** [L1](roadmap/library.md#l1-library-size-and-opening)
for the large bank, [M1](roadmap/materials.md#m1-supporting-document-identity)
for supporting materials, and [N1](roadmap/native.md#n1-proof-bank) for
the owner's proof-bank priority. These first assignments can run independently.
For the first listening workflow, follow **M1 → M2 → M7**. For responsive browsing,
follow **L1 → C2**. Prove figures **before** starting export work.

## Larger exams first

Owner, 27 December 2026, for this stage of development: where work could go to
several exams, the exam that more candidates sit comes first. This orders work
within a priority; it does not replace the current priority above.

- **Applies to** which failures and subjects extraction takes first, which
  syllabuses are added and mapped, which figure and maths formats are finished,
  and the order in which papers are imported and read again.
- **Not built.** Peep holds no candidate numbers.
  [M8](roadmap/materials.md#m8-candidate-numbers) plans how they enter the
  library, later. Until then, use a rough order agreed with the owner.
- **Sources (searched 27 December 2026).**
  - *IB:* the [statistical bulletins](https://ibo.org/about-the-ib/facts-and-figures/statistical-bulletins/diploma-programme-and-career-related-programme-statistical-bulletin/)
    of each May and November session give candidates per subject. Not yet opened
    to confirm the split by level in the recent layout.
  - *Cambridge:* no candidate numbers per syllabus are published. The
    [results statistics](https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-secondary-2/cambridge-igcse/results-statistics)
    of each series give percentages per grade only (June 2025 checked). The
    results news of each series gives total entries and the five most popular
    subjects in order.
  - *Cambridge, in place of numbers:* what the library already shows. A larger
    syllabus has more variants of a paper, a March series, and a 9–1 twin. An
    order from these needs no outside figures; check it against the published
    top five.
- **Import and re-reading order today** is manual priority, recently viewed
  papers, priority folders, for re-reads the papers likely to change, then newer
  years and access
  ([L2](roadmap/library.md#l2-maintenance-planning)). Candidate numbers would rank below a person's own
  action and above year. Changing that order is a change to the importer and
  needs its own brief.
- **Rule, not exception.** The number decides order only. A small exam is still
  read by the same rules, and no rule is written for one syllabus.

## Parked until the exam builder MVP

Checked 25 December 2026: none of the work below helps T0. No science
multiple-choice paper is on the import's "Needs attention" list, and a faulty
question is swapped, not fixed. Branches are kept as they are; do not merge them
before the MVP. Most raise an extraction version, which has stored papers
(for `glyphs`, all of them) read again while questions are being chosen.

| Parked work | Where it stands | First step on resuming |
| --- | --- | --- |
| Maths symbols of custom fonts ([E5](roadmap/extraction.md#e5-formula-fidelity)) | On main since 25 December, at the owner's request: 273 shapes | Owner confirms the shapes |
| Unread symbols drawn as printed ([E5](roadmap/extraction.md#e5-formula-fidelity)) | On main since 25 December, at the owner's request; also reaches exams and their Word files | None |
| Maths second opinion ([T7](roadmap/teaching.md#t7-ai-second-opinion)) | On main, version 5: a question shows the second reading, marked as unchecked, where Peep left a formula in pieces | Its model files are beside the app on Hosted since 27 December 2026; question papers only, mark schemes not yet |
| Arabic, Urdu and Tamil letter shapes ([E4](roadmap/extraction.md#e4-scans-and-independent-readings)) | `readers-glyphs` (191675f) | Owner confirms the glyph sheets |
| Literature Either/Or, questions numbered in words, one-task papers ([E1](roadmap/extraction.md#e1-cambridge-papers)) | On main and Hosted since 26 December, at the owner's request | Papers that still fail are listed in E1 |
| Papers stopped by heavy artwork, a digit on the cover or two graphs in one figure ([E1](roadmap/extraction.md#e1-cambridge-papers)) | `attention-mcq` (b3fed2d). Its known papers are IB Biology, PE and Economics. Merge early only if a paper the MVP needs stops this way | Take a new `mcq_layout` number; main has 40 |
| IB listening and reading as separate papers ([E2](roadmap/extraction.md#e2-ib-papers)) | `attention-dec25` (d8eed7a) | Review and merge |
| Fraction bars that are not figures ([E5](roadmap/extraction.md#e5-formula-fidelity)) | `whiskers-maths-out-of-figures` (d1bf81a), older than main's radical reader | Do not merge alone; see E5 |
| English listening, Paper 2 from 2024 ([E1](roadmap/extraction.md#e1-cambridge-papers), [M2](roadmap/materials.md#m2-listening-and-video)) | On main; 36 papers read and match their mark schemes | Look at the pictures of Q1–8 in one paper; read the tick, now "(3)", with the next `glyphs` change; try the PDF.js reader |
| Arabic writing, 0508 Paper 2 ([E1](roadmap/extraction.md#e1-cambridge-papers)) | On main; 12 papers read | Check their mark schemes; headings printed as pictures; unread letters in w24, s25 and w25 |
| Covers and papers that are pictures of text ([E4](roadmap/extraction.md#e4-scans-and-independent-readings)) | About 49 papers of November 2025 cannot be identified; others fail with that reason | Text recognition on the cover alone |
| Schemes on the wrong paper; Urdu pages without readable text | Described in [E3](roadmap/extraction.md#e3-mark-schemes) and [E4](roadmap/extraction.md#e4-scans-and-independent-readings) | As written there |

The [error register](benchmark/extraction-errors.md) on each branch holds its cases and limits.

## Running a thread

- The model column is a suggested starting point, not a capability requirement.
  Claude and GPT can swap roles. Use **low** for bounded documentation or
  inventory, **medium** for a local change with a known contract, **high** for
  ambiguous evidence, data integrity, concurrency or several interacting modules.
  If the chosen app has no effort setting, use the prompt as written.
- **Now** means ready to start, **Next** means check the stated inputs first,
  and **Later** records a dependency or an owner deferral. A design or audit
  prompt produces a decision, not an implicit migration or deployment.
- Follow [AGENTS.md](AGENTS.md). Use the brief's linked references, not the
  whole roadmap. Check existing work first; dated logs are evidence, not current
  instructions. Keep the live importer and private library out of development.
- Own one outcome. Coordinate edits to shared files, especially the schema,
  component registry, intake, publisher and application shell. If two threads
  need the same change, designate one to land it and pass the other its interface.
- End with **result · evidence/what wasn't checked · remaining blocker · next
  small step**. Continue that ID in the same thread or paste the handoff with
  its prompt. When scope changes, update the relevant brief; keep detailed
  decisions and examples in their existing contracts and review logs.

## 1. Library and operations

| Thread | Start | Suggested model |
| --- | --- | --- |
| [L1 · Library size and opening](roadmap/library.md#l1-library-size-and-opening) | Now · bound the single-row listing cache | GPT high |
| [Growth · What grows with the library](roadmap/growth.md) | Now · the plan that makes cost follow the work and not the size of the library, with the register behind it; approved 2 January, steps 1 (budgets), 2 (the work table) 3 (a worker of their own for second readings) and 4 (coverage and the Explorer's trees from counts) built, step 5 (backups of changes) is next | Claude high |
| [L2 · Maintenance planning](roadmap/library.md#l2-maintenance-planning) | Now · after an update, check the sample outside the declared scopes | Claude high |
| [L3 · Unattended Hosted imports](roadmap/library.md#l3-unattended-hosted-imports) | Now · distinguish a silent worker from stalled work. Check on Hosted · a file that stops the importer twice is set aside (built 27 December, four open limits). After pagination · the “database is locked” messages | GPT high |
| [L4 · Web publication](roadmap/library.md#l4-web-publication) | Next · evaluate fewer folder rewrites | Claude high |
| [L5 · Merge libraries](roadmap/library.md#l5-merge-libraries) | Later · settle what a merge held back | Claude high |
| [L6 · Backup](roadmap/library.md#l6-backup) | Now · manual and periodic, checked and restorable | Claude high |
| [L7 · Syllabus PDFs filed with their syllabus](roadmap/library.md#l7-syllabus-pdfs-filed-with-their-syllabus) | Built · decide what happens to saved reading, tag and link files | Claude high |

## 2. Supporting materials and intake

| Thread | Start | Suggested model |
| --- | --- | --- |
| [M1 · Supporting document identity](roadmap/materials.md#m1-supporting-document-identity) | Now · inserts, booklets, practicals and notices | Claude high |
| [M2 · Listening and video](roadmap/materials.md#m2-listening-and-video) | Next · match one listening set, then playback | GPT high |
| [M3 · Data files and archives](roadmap/materials.md#m3-data-files-and-archives) | Now · classify before opening anything | GPT medium |
| [M4 · Source texts and lines](roadmap/materials.md#m4-source-texts-and-lines) | Next · exact, revision-safe citations | Claude high |
| [M5 · Examiner reports](roadmap/materials.md#m5-examiner-reports) | Next · comments with verifiable scope | Claude high |
| [M6 · Grade thresholds](roadmap/materials.md#m6-grade-thresholds) | Next · distinguish components from options | GPT medium |
| [M7 · Listening exams](roadmap/materials.md#m7-listening-exams) | Later, after the MVP · recordings confirm themselves by their spoken opening (built); clips and one exam recording next | Claude high |
| [M8 · Candidate numbers](roadmap/materials.md#m8-candidate-numbers) | Later, after the MVP · map one IB bulletin to the library's subjects | Claude high |
| [M9 · Exam reference inserts](roadmap/materials.md#m9-exam-reference-inserts) | T0 supporting slice · attach original appendix pages first; automatic identification follows | GPT medium |
| [M10 · Post-errata view only](roadmap/materials.md#m10-post-errata-view-only) | Later, after the MVP · show questions with their errata applied; flag any that could not be | Claude high |

## 3. Whiskers extraction

| Thread | Start | Suggested model |
| --- | --- | --- |
| [E1 · Cambridge papers](roadmap/extraction.md#e1-cambridge-papers) | Now · one recurring structure or marks error | Claude high |
| [E2 · IB papers](roadmap/extraction.md#e2-ib-papers) | Now · one board-specific coverage gap | GPT high |
| [E3 · Mark schemes](roadmap/extraction.md#e3-mark-schemes) | Now · capture, linking and scoring are distinct. Later · picture equations to the maths picture reader ([E4](roadmap/extraction.md#e4-scans-and-independent-readings)), after the question-paper maths | Claude high |
| [E4 · Scans and independent readings](roadmap/extraction.md#e4-scans-and-independent-readings) | Next · separate missing evidence from bad layout. Check · the maths picture reader has not been seen working on Hosted | GPT high |
| [E5 · Formula fidelity](roadmap/extraction.md#e5-formula-fidelity) | Now · finish the maths; shared glyph recognition belongs to E8 | Claude high |
| [E6 · Distributor watermarks](roadmap/extraction.md#e6-distributor-watermarks) | Now · cleaner, then intake, then maintenance | Claude high |
| [E7 · Regression checking and maintainability](roadmap/extraction.md#e7-regression-checking-and-maintainability) | Next · after the maths, native figures and pagination (done) are merged; the runner first | Claude high |
| [E8 · Every paper imports: heavy pages and the order of reading](roadmap/extraction.md#e8-every-paper-imports-heavy-pages-and-the-order-of-reading) | Initial fixed-order stage complete; full streaming deferred until a real memory bottleneck is found. Ten-times-heavier case unverified. [Shared glyph reading](roadmap/extraction.md#e8-glyph-identity-and-the-order-of-reading) merged; broader comparison pending | Codex high / Claude high |

## 4. Native content and review

| Thread | Start | Suggested model |
| --- | --- | --- |
| [N1 · Proof bank](roadmap/native.md#n1-proof-bank) | Now · catalogue human-checked evidence | Claude low |
| [N2 · Figures and diagrams](roadmap/native.md#n2-figures-and-diagrams) | Now · rank false figures before new formats | GPT high |
| [N3 · Tables](roadmap/native.md#n3-tables) | Now · explain partial readings | Claude medium |
| [N4 · Review and corrections](roadmap/native.md#n4-review-and-corrections) | Next · preserve human evidence across revisions | GPT high |
| [N5 · Native exports](roadmap/native.md#n5-native-exports) | Later · only after N1 proves the format | GPT medium |

## 5. Discovery and curriculum

| Thread | Start | Suggested model |
| --- | --- | --- |
| [C1 · Catalogue and discovery](roadmap/discovery.md#c1-catalogue-and-discovery) | Now · slow Catalogue opening, then expected versus observed coverage | Claude medium |
| [C2 · Question bank search](roadmap/discovery.md#c2-question-bank-search) | Next · paged results with stable selection | GPT high |
| [C3 · AI document review](roadmap/discovery.md#c3-ai-document-review) | Now · validated drafts, evidence and coverage | GPT high |
| [C4 · Syllabus explorer](roadmap/discovery.md#c4-syllabus-explorer) | Next · edition-specific links and crosswalks | Claude high |
| [C5 · Statistics and analysis](roadmap/discovery.md#c5-statistics-and-analysis) | Later · show denominators and unknowns | Claude medium |
| [C6 · Figure descriptions and image search](roadmap/discovery.md#c6-figure-descriptions-and-image-search) | Planned · stored descriptions first, then image-based retrieval | GPT medium |

## 6. Teaching and assessment

| Thread | Start | Suggested model |
| --- | --- | --- |
| [T0 · Exam builder MVP](roadmap/teaching.md#t0-exam-builder-mvp) | **First** · review proposed tags and links; verify topic selection through the builder | GPT medium |
| [T1 · Exam maker](roadmap/teaching.md#t1-exam-maker) | Now · complete one assembly workflow | GPT medium |
| [T2 · Explainer and remixer](roadmap/teaching.md#t2-explainer-and-remixer) | Next · ground Suko in verified objects; remix levels listed | Claude high |
| [T3 · Answering questions](roadmap/teaching.md#t3-answering-questions) | Later · accessible responses, separate attempts | GPT high |
| [T4 · Marking and feedback](roadmap/teaching.md#t4-marking-and-feedback) | Later · teacher review before scoring | Claude high |
| [T5 · Page-aware exam layout](roadmap/teaching.md#t5-page-aware-exam-layout) | First version built · answer space, more styles, wording later | Claude high |
| [T6 · Exam series](roadmap/teaching.md#t6-exam-series) | Next · design and balance a set of mocks together | Claude high |
| [T7 · AI second opinion](roadmap/teaching.md#t7-ai-second-opinion) | Now · give the AI Peep's result and reasoning to improve on | Claude high |
| [T8 · Question simulations](roadmap/teaching.md#t8-question-simulations) | Next · show the events of one particular question | Claude high |
| [T9 · Scheme of work](roadmap/teaching.md#t9-scheme-of-work) | Later, near the end · the teacher's year plan sets each exam's make-up | Claude high |
| [T10 · Questions for thin syllabus points](roadmap/teaching.md#t10-questions-for-thin-syllabus-points) | Later · new questions where the bank has few for a point | Claude high |
| [T11 · AI across Peep](roadmap/teaching.md#t11-ai-across-peep) | Next · an AI tab that explains each place and warns when the chosen AI is not up to it; then AI exam building and a Remix button | Claude high |
| [T12 · Peep in the terminal](roadmap/teaching.md#t12-peep-in-the-terminal) | Later, after the exam builder MVP · set schemes of work and make whole exams by command | Claude high |

## Previous roadmap links

The original index described eight product modules, four linked core plans
and three in-page topics. The modules are outcomes, not eight extra roadmaps.
The [extraction workflow](benchmark/DEVELOPMENT.md#roadmap),
[native stages and decisions](schema/native-formats.md#11-staged-plan),
[catalogue specification](schema/library.md#roadmap-catalogue-map) and
[Web UI guide](webui/README.md#roadmap) retain their technical detail.
This index owns work selection; the briefs own the next assignments.

### Proof bank, then native exports

[N1 proof bank](roadmap/native.md#n1-proof-bank) precedes
[N5 exports](roadmap/native.md#n5-native-exports).

### Answering questions

[T3 student responses](roadmap/teaching.md#t3-answering-questions) and
[T4 teacher feedback](roadmap/teaching.md#t4-marking-and-feedback).

### Statistics and analysis

[C5 statistics](roadmap/discovery.md#c5-statistics-and-analysis).
