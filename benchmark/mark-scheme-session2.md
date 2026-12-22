# Continued mark-scheme development

Started 13 December 2026 from commit 2062148. The previous log remains the record
of focused capture checks; those are not complete semantic references.

This session prioritizes full source-derived references for historical pairs,
question-paper-led alignment, explicit bidirectional discrepancies, and reusable
alignment lifecycle behavior. No source PDFs or transcriptions will be committed.
Private sources, references, hashes and comparisons are in
`generated/mark-scheme-development/session2/`.

Initial targets: 0654_s07_ms_3, 0625_s10_ms_62, 0654_s16_ms_62 and the combined
0580_s09_ms_2. Matching question papers are located before scheme processing.
Complete reference construction must precede inspecting new heuristic scheme
output. The extracted question hierarchy is context, not unquestioned truth.

## Independent references and investigations

Five complete references were authored manually by the AI from the original
text and coordinates before running the new scheme heuristics on each source.
They are `*.reference.json` in the private session directory. They describe all
marking groups, alternatives, guidance and allocations, with evidence-backed
unresolved nodes for non-text graphics or ambiguous mathematics. Their prose is
an independent semantic interpretation, not a copy of heuristic answer text.
Publication notices and general guidance are also represented as document
resources. None of these references is production provenance or bank content.

| Pair / scope | Full reference | Capture and QP associations | Remaining discrepancy |
| --- | --- | --- | --- |
| 0654_s07 QP3 / MS3, 2007 | All 6 scheme pages, 51 marking groups; alternative correct answers and unexpected approaches; group caps; equations; chemical-diagram evidence | QP 9 questions / 78 parts; 51 outline groups, 51 exact identifier proposals; all printed group maxima agree | Chemical diagram and scoring logic are not fully interpreted; equations retained with source coordinates |
| 0625_s10 QP62 / MS62, 2010 | All 4 pages, 19 groups; every point, tolerances, units, ECF restrictions, extra-response penalty and alternatives | QP 5 questions / 33 parts; 19 outline groups, 19 proposals, including subtree scope | Four group maxima stay unknown in capture: 2(a), 3(b), 4(c), 5(a). QP assigns the group bracket to the last child; original QP confirms a shared allocation is plausible. No automatic redistribution |
| 0654_s16 QP62 / MS62, 2016 | All 4 pages, 37 groups; answer-table semantics, count-to-marks bands, caps, apparatus dependency and required combinations | QP 6 questions / 50 parts; 37 groups and 37 identifier proposals; scalar maxima agree | Q1(a) does not explicitly say how to score exactly two correct responses; preserve the gap. Conditional and graphical meaning remains partial |
| 0580_s09 combined QP2 / MS2, 2009, joint 0580/0581 | All 9 scheme pages; 67 groups across distinct printed scopes 21 and 22, each maximum 70; all method/accuracy alternatives, abbreviations and graphical evidence | New scoped headerless-column variant recovers 67 groups with no missing/extra reference identifiers | Combined QP begins with a wrapper and is not a single verified paper identity. Automatic bank alignment is withheld. Some multi-allocation maxima and fraction/matrix/diagram meanings remain unresolved |
| Held out: 0625_s22 QP13 / MS13, 2022 | All 3 scheme pages, all 40 keys and marks, plus notices | Existing native MCQ importer extracts 40 questions and 40 entries; independent reference agrees for every answer. Shared table capture also reconciles all 40 groups | This establishes the answer-key groups, not interpretation of document-level notices |

The first four targets were explicitly requested unresolved cases, not repeated
successful investigations. The held-out pair was chosen with seed 2026121302
from seven distinct hashed 2022 Physics component-1 schemes; eligible hashes,
paths and selection are in `held-out.json`. Hashing removed duplicate copies
before random choice. Source hashes and associated QP paths are in `pairs.json`
and each reference. This session spans five years (2007, 2009, 2010, 2016, 2022),
three filename syllabuses plus the joint 0581 affiliation, all IGCSE. No newly
selected document was skipped; the known 2002 scan was not reopened.

There are **214 completely referenced groups**. All five text-layer captures
pass complete line ownership: every line occurs once in a group or is explicitly
unassigned. All 174 historical/combined group identifiers are recovered. The
three simple historical pairs have 107 proposed associations with no missing
question identifiers; these are inferred associations, not verified mappings.

**Complete semantic reconciliation is not claimed.** The new comparison reports
every group, scope, maximum, answer, guidance, association, rule and unresolved
structure. Independent paraphrases generate explicit source-adjudication
differences rather than false automatic passes. Forty held-out MCQ groups fully
match; the four structured references still contain semantic differences.
Document-level resources are source-preserved but not semantically reconciled,
so the strict full-document reconciliation count is zero. Prior focused checks
have not been promoted to complete reference status.

## Implemented architecture and discoveries

- Question-paper extraction runs first for pairs. A verified local sibling QP
  is prioritized for a scheme-led native import. Previously extracted identical
  QPs are reused. Different bytes claiming an existing QP identity require an
  explicit revision operation, rather than creating another hierarchy.
- Standalone verified schemes can be captured without a paper. They have pending
  alignment records. Later QP ingestion invokes explicit deferred alignment.
  Canonical API envelopes can be restored with `prior_result`; existing runs,
  source evidence and component provenance are retained. Native `--append`
  uses a serialized SQLite writer transaction; failures roll back without
  replacing a live database or discarding concurrent WAL commits.
- Browser review can pair written schemes, capture scheme-only sources and add a
  later scheme to an already imported browser paper. The latter restores that
  paper's canonical result and publishes with a compare-before-update guard.
  Source-only results also enter content-addressed repository manifests. Saved
  SQLite banks remain read-only in the browser; no SQLite write capability is
  implied by this change.
- `mark_scheme_alignment` is an additive audit table. Each run retains exact QP
  revisions/part IDs, actual source-run provenance, alignment component versions,
  proposals and diagnostics. A structural fingerprint makes repeated ingestion
  idempotent. Revalidation marks earlier runs stale, withdraws only this tool's
  unreviewed proposals, preserves approved relationships, and explicitly flags
  approvals that need revalidation. No question or marking text is rewritten.
  `align_available` is an explicit ingestion/activation hook, not a background
  worker. Future revision activation adapters must call it.
- Alignment supports a source group applying to an entire QP subtree. It does
  not invent allocations for individual children or assume one group per part.
  Missing labels, uncovered scored parts, unequal explicit maxima, uncertain
  group-allocation scope and suspicious allocation sums are diagnostics. Sums
  are never asserted to be a maximum simply to force agreement.
- Historical QP covers omitted a paper-wide maximum. The previous importer
  rejected them. Broadened recognized written headings and nullable paper maximum
  allow their existing question-layout stage to run. Do not copy the scheme's
  paper total into the independently extracted QP.
- The outline grammar is constrained by QP labels where available and uses the
  printed historical header, margins and indentation. It does not create bank
  questions. A parenthetical word such as `(same)` is answer text, not a subpart.
  Superscript charges are grouped near identifier baselines before ordering;
  previously a charge could be assigned to the preceding group. Root label lines
  are explicitly owned by the first group, preserving coverage.
- Headerless columns are selected from repeated scalar-allocation positions and
  printed syllabus/paper headers. Separate variant scopes are preserved. The
  combined filename does not select or collapse a variant.
- `scheme_semantics` extracts explicit caps, selection counts, stated
  count-to-marks bands, dependency references, ECF/no-ECF phrases, simple required
  numeric combinations, tolerances and standalone OR method branches. All rules
  preserve source evidence/wording. Candidate points are not declared independent.
  No missing score band, dependency condition or independent branch sum is invented.

Behavior revisions: `classification` 3→4, `written_scheme` 2→3 (now dependent on
`written_layout` because QP structure can constrain capture), new
`scheme_alignment` revision 1 depending on both. Alignment records retain actual
input revisions, including unknown versions for missing QP inputs. Old extraction
runs are not restamped. No shared question-layout or MCQ rule was changed.

## Regression and verification

The last full native suite ran 82 tests: 79 passed, 3 optional skips. One further
native append regression was then added; all nine focused lifecycle tests passed.
No additional full-suite rerun was made after the user's compute-limit feedback.
New regressions
cover scheme-first and QP-first order, exact hierarchy reuse, repeated-import
idempotency, local QP priority, revision activation and discrepancy preservation,
superscript ownership, source coverage, parenthetical answer text, complete
comparison rejection of focused references, gapped scoring bands and alternative
method caps. Existing MCQ and QP tests remain passing.

The previous session's eleven readable sources were rerun. Seven established
table formats retain their focused outcomes. The formerly unresolved historical
layouts now capture groups. Old focused expectations still report two differences:
the combined mathematics OR is correctly in guidance rather than answer text,
and the 2010 group maximum remains unknown without QP context. These are retained
as scope/representation differences, not erased assertions.

The first browser run passed canonical incremental and historical snapshot checks
but found an import-review regression: a scheme route was counted as a competing
QP with the same identity. Conflict detection now applies to QPs only. The final
browser suite also exercises late-scheme atomic publication and reload. It passed,
and the final rebuilt-bundle run also passed after provenance and legacy migration
changes. Coverage includes scheme-first/deferred alignment, hierarchy reuse,
historical outlines and superscripts, native/browser snapshots, visible import
publication/reload and existing MCQ/QP/worker-recovery regressions. Real-corpus
Wasm parity remains untested. Runs use `--no-screenshots`; no manual visual or
rendered fidelity checks were performed.

The user requested lower compute use at this point. Sampling and broad reruns
were stopped; remaining work was limited to documentation, commit and PR packaging.

Packaging found that remote `main` had advanced to b7e940d with the separate
library-persistence consolidation after this checkout's 2062148 base. This work
was validated against 2062148. It is submitted as a draft PR requiring integration
with that newer persistence architecture; no claim is made that the browser
publication adaptations already work on the newer main. No rebase or additional
test cycle was undertaken after the user's compute feedback.

## Resume commands and remaining work

Historical Python session only. Use [E3](../roadmap/extraction.md#e3-mark-schemes)
for current work; the commands below are not the Whiskers workflow.

`tools/review_mark_schemes.py select` is now duplicate-aware. Its `complete`
command accepts a complete v2 reference plus optional independent QP structure:

```powershell
.\.venv\Scripts\python.exe -B tools/review_mark_schemes.py complete $scheme $reference --structure $qpStructure --output generated/mark-scheme-development/session2
```

The command verifies the source SHA-256 and records missing, extra and duplicate
groups; per-field differences; semantic rules and proposed associations. It does
not silently equate paraphrases or source capture with semantic extraction.

Start next with the 2010 shared QP bracket scope, using the four precise cases
above. Add an explicit grouped-allocation representation to the QP schema before
redistributing marks. Then develop semantic rule nodes and candidate membership
against these full references, especially 2016 Q1(a), Q1(c), Q5(c) and a complete
modern seven-mark planning scheme. Planning requirements are recognized but
section membership and award conditions remain unresolved. Split combined QPs by
verified printed scope before aligning the 2009 variants. Mathematical notation,
non-text diagrams, other qualifications and humanities remain open. A saved
SQLite browser bank needs a future explicit write/reconciliation adapter for
incremental scheme publication; the native append path and browser-owned banks
are the implemented writable paths.
