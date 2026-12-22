# Mark-scheme development log

Continued investigation: [question-paper-led session](mark-scheme-session2.md).

Session: 12–13 December 2026. Review used text, coordinates, typography and
programmatic comparisons only. No manual visual approval or rendered fidelity
review was performed. This log supersedes the ordinary chronological/human
approval progression for this explicitly authorized research session only.

## Starting position and scope

Inspected `question_bank.sql`, `CambridgeStore`, MCQ scheme persistence and
`scheme_rows`, Cambridge identity/catalogue/routing, the kernel, browser adapter,
component registry and browser source build. MCQ answer keys were implemented;
the kernel explicitly rejected paired written schemes. Existing mark-entry,
rules JSON, evidence and provenance structures were reused.

Local inventory found 2,416 filename-matching scheme PDFs, including duplicates:
0654 590, 0478 163, 0625 638, 0580 497, 0607 524, plus four numerically named
resources. This is not a deduplicated or identity-verified corpus count. The
available examination subjects span science, computer science and mathematics;
no humanities mark-scheme corpus was found in this inventory. All inspected
schemes are IGCSE, so other qualifications remain untested.

Twelve documents were selected: eleven text-readable investigations and one
image-only skip. Five syllabuses and eleven distinct years including the skipped
2002 document (ten years among readable documents). The order deliberately
jumped between subjects, periods and components. Eight initial selections used
seed 20261212 with subject/year/component strata; unavailable 0478 strata fell
back to that subject's local pool. Four held-out selections used seed 12062026
within their explicit subject/year/component strata. Initial selection did not
deduplicate or save complete eligible pools; the new harness saves these for
future sessions. Exact local selections and SHA-256 manifests are retained under
`generated/mark-scheme-development/`.

## Investigations

Rows below count captured source fragments, not validated scoring points.
Independent AI reference assertions were derived from original PDF text before
heuristic comparison. These are focused row/page semantic references, **not
complete independently transcribed mark schemes**. Broader page content is
retained for resumption; exhaustive AI reference extraction remains outstanding.

| Order | Source | Structure and independent reference target | Final capture |
| --- | --- | --- | --- |
| 1 | 0654_s25_ms_62, 2025 | Alternative-to-practical; p12 Q6: five required sections plus other marks, printed maximum 7, omitted-section cap; not independent candidate points | 35 table rows; all scalar allocations retained, sum 60 as a diagnostic only |
| 2 | 0478_w20_ms_11, 2020 | Computer systems; rotated landscape tables; nested device/binary tables; p11 Q8(b): choose three from alternatives | Initially no rows; quarter-turn normalization recovers 24 rows, scalar allocation diagnostic 75 |
| 3 | 0607_s24_ms_32, 2024 | Mathematics, four-column table; p4 Q2(e): dependent accuracy/method marks, follow-through and conditional cap; p8 special cases | 62 row fragments; explicit scalar/code spans separated; non-scalar/multi-line allocations remain null |
| 4 | 0580_s09_ms_2, 2009 | Joint 0580/0581, combined paper variants, historical columns without the modern header; matrices, alternatives and broken math text | Unresolved source, zero asserted rows; independent row association remains a recorded discrepancy |
| 5 | 0654_s07_ms_3, 2007 | Historical indented outline; p3 Q4(d) has more candidate points than its maximum of 2 | Unresolved source, zero asserted rows; no semicolon-to-mark arithmetic |
| 6 | 0625_w19_ms_22, 2019 | Modern MCQ table, 40 one-mark rows; independently checked keys at 1, 2, 28, 29, 40 | 40 rows; focused keys/count pass; existing production MCQ path unchanged |
| 7 | 0478_s25_ms_23, 2025 | Programming; p7 Q1(a) six explicit MP labels and flowchart; p23 multi-column level descriptors | 20 table fragments; later rubric source retained unassigned; continuation and rubric associations unresolved |
| 8 | 0654_w02_ms_6, 2002 | Four-page image-only scan without usable examination text | Skipped; no OCR or recovery attempted |
| 9, held out | 0625_s10_ms_62, 2010 | Practical, old indented outline; p4 Q5(b): any two of a larger list | Unresolved source; known outline limitation persists |
| 10, held out | 0478_m23_ms_12, 2023 | Modern computer science table; p10 Q6(c): seven selected points with conditional sensor actions | 26 rows; independent question/maximum/content assertions pass |
| 11, held out | 0607_w18_ms_42, 2018 | Mathematics with Partial Marks; p8 Q14(a): maximum 3 with M2/B1 alternative, not-from-wrong-working guidance | 51 rows; independent maximum/answer/guidance assertions pass |
| 12, held out | 0654_s16_ms_62, 2016 | Historical practical outline; p4 Q5(c) dependent apparatus improvement and maximum 2 | Unresolved source; dependency wording retained, not interpreted |

Final coverage: seven table documents (258 row fragments), four unresolved
historical outlines/combined variants, one scan skipped. All eleven readable
documents pass the line-ownership invariant: each source line is assigned once
to a row or explicitly unassigned, never silently dropped. This invariant does
not prove correct semantics. Focused comparisons pass on the seven table
documents. Four historical references retain `unresolved_reference_row`
discrepancies. Held-out results are two focused passes and two known limitations,
not four successful semantic extractions. No held-out-specific rules were added.

## Implementation discoveries and decisions

1. Added the shared conservative table capture and paired written scheme path,
   reusing identity validation, persistence and kernel dispatch. Table routing
   uses headers and positions, not filenames, dates or syllabus-specific rules.
2. Added `mark_scheme.structure_json` with additive transactional migration and
   unknown legacy default. It retains all page evidence and unassigned material.
   Existing `rules_json` describes a row group and explicit unresolved state;
   no new field was needed for wording such as accept/ignore/follow-through.
3. Preserved the seven-mark planning row intact with its section constraints.
   Conditional scoring and individual-point relationships remain unresolved;
   inventing an independent list of marks would misrepresent the source.
4. The 2020 rotated PDF demonstrated that text coordinates are native/unrotated
   while page dimensions reflect rotation. Normalize only the scheme analysis,
   retain original evidence, and store regions in displayed-page coordinates.
   Do not change shared question-paper page evidence behavior.
5. Mathematical table cells may be coalesced in one PDF line or span. Separate
   spans by column, preserve within-line text, and recognize a single scalar
   followed by an explicit rubric code. Never sum M/A/B marks or guess a scalar
   for multi-line allocations. Fractions, glyph ordering and superscripts are
   still source evidence, not verified canonical equations.
6. Repeated labels can be continuations; level descriptors can follow later.
   Keep source fragments and unassigned pages without guessing their association.
7. Registered `written_mark_scheme` / `written_scheme`, with page-text and
   metadata dependencies. The initial implementation was committed externally
   as bdde37a during this session; subsequent rotation, text/column and allocation
   changes bump `written_scheme` from 1 to 2. Existing component versions stay
   unchanged. Exact closures and input versions are persisted.
8. The served SQL copy needed the additive column as well; synchronized it and
   retained the baseline equality check. No new UI page or workflow was added.

The working tree contained unrelated question-presentation changes at session
start. An external commit bdde37a subsequently included those and the initial
scheme implementation. The final follow-up branch is based on that commit;
unrelated presentation work is not rewritten.

## Verification and reproducibility

Focused original synthetic fixtures cover group caps, conditional guidance,
non-scalar allocation, scalar/rubric spans, complete source-line coverage,
unknown rubrics, paired identity rejection, exact pipeline selection, rotated
coordinates/region bounds and transactional legacy migration. Real source PDFs,
transcriptions, banks and review outputs remain ignored and uncommitted.

Native suite: `python -B -m unittest discover -s tests`: **74 tests, 71 passed,
3 pre-existing optional skips**. ResourceWarnings and the intentional duplicate
ZIP-member warning remain non-fatal. Eight focused mark-scheme tests pass.

Browser: built canonical source bundle with `tools/build_browser.py`; executed
`tools/test_browser_parity.py --no-screenshots --chrome <local Chrome>`.
The first complete run passed native/browser snapshots, paired written scheme
capture, MCQ/written regressions, UI import/publication, persistence, worker
reuse, cancellation/recovery and remote-request guards. A final rebuilt-bundle
run also passed all of those checks, including the new written-scheme fixture.
No screenshots or visual comparisons were made. Real-corpus native/Wasm parity
has not been tested.

The new `tools/review_mark_schemes.py` separates selection, source inspection and
heuristic comparison so a source-only reference can be written before extraction:

```powershell
.\.venv\Scripts\python.exe -B tools/review_mark_schemes.py select import --seed 20261213 --count 12
.\.venv\Scripts\python.exe -B tools/review_mark_schemes.py inspect generated/mark-scheme-development/selection.json
# Read source.txt/source.json and write independent references.json first.
.\.venv\Scripts\python.exe -B tools/review_mark_schemes.py compare generated/mark-scheme-development/manifest.json generated/mark-scheme-development/references.json
```

The comparison schema is intentionally small: `documents` holds `file`, optional
`page` (one-based), `label`, `maximum`, answer `contains`, `guidance`, key maps,
entry counts, unassigned-page assertions or a `skip` reason. It reports unresolved
references rather than changing expectations to make an extractor pass. This is
development tooling, not a production AI route or an exhaustive equivalence metric.

## Next session

Historical research notes. For current JavaScript work use
[E3](../roadmap/extraction.md#e3-mark-schemes).

Start with a full independent reference for a historical outline, then develop a
geometry-backed question/subpart state machine with explicit variant scope for
combined papers. Recheck 2007/2010/2016 and an unseen older mathematics paper.
Do not use chronological progression within one syllabus.

Next, connect repeated row fragments and later level descriptors using observable
evidence, retaining unresolved associations where ambiguous. Define explicit
semantic rule nodes only after independent references justify their meaning:
group caps, required sections, dependencies and mutually exclusive alternatives.
The present group/source contract is a safe capture foundation, not that rule
graph. Question-part alignment, diagram/table semantics, robust equation
reconstruction, complete independent document references, duplicate-aware
sampling and non-IGCSE/humanities coverage remain outstanding.
