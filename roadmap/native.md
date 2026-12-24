# Native content and review

[Thread index and model choices](../ROADMAP.md#4-native-content-and-review) ·
[Format priorities](../schema/native-formats.md#51-priorities) ·
[Owner decisions](../schema/native-formats.md#12-owner-decisions-2026-12-19) ·
[Recurring structures](../schema/format-catalogue.md)

The owner's order is **prove the reading first, translate it second**.
Separate errors in the underlying object from errors in the renderer.
A convincing picture is not proof that Peep knows the scale, units or values.

## N1: Proof bank

> Read AGENTS.md and N1 in roadmap/native.md. From existing reviewer records
> only, list which chart kinds, tables and diagrams have a human-confirmed
> Paper/Native match. Identify the most useful missing case for the owner
> to inspect. Return a short coverage table; do not award approval, move
> questions or perform AI visual verification.

Build a curated **private** proof bank across boards, subjects and figure
types. Record stable question and checked-revision identity, format, evidence
and unresolved flags. Choose cases from Cambridge IGCSE and IB DP first,
in their current style (current syllabus edition, recent series), then
other boards and older styles (owner, 2026-12-22, D12). The owner compares Paper and Native side by side;
only complete readings enter the proof set. Failures go to the flag list.
Recheck a changed revision before treating it as proven. The same cases
evaluate extraction, rendering and, later, exports.

**Baseline (2026-12-22, Peep Full, shown revisions, 15,878 questions, all
draft).** `question_check`: 0 rows, so nothing is proven. `question_flag`: 2
(native; error bars, key and data points). Peep Proof has no bank yet, only
`import/`. Native objects (complete/partial): chart 26/104, flow_graph 22/34,
table 135/291, labelled_figure 0/2127, response 0/48,801. Figure and graph
blocks with no native object: 3680 in 2217 questions (8291, 9231, 868x
languages, 8780, 0262, 0410 lead). Table blocks with no object: 230. No
format exists yet for circuits, logic gates, molecules, maps, music or
geometry; chemistry is `\ce` (982 spans), quantities `\pu` (2018 spans).
`tools/whiskers.mjs coverage` failed on this bank ("reading 'blocks'"): a
read overlapping a library save, fixed by retrying (`d143b6b`).
Coverage re-run (2026-12-22, after merging `mcq_layout` 30 and Live charts,
before maintenance reached them; 6939 figures in 3800 questions; fully read /
partial / not drawn): table 661 = 135/526/0; chart 97 = 21/43/33; flow_graph
56 = 22/0/34; sketch 25 = 4/6/15; bar 8 = 1/7/0; not read 6092. Checked 0,
flagged 2. Growth since the morning is imports, almost all "not read".
By year, 2025 has 79 fully read figures, 2024 27, 2019–2023 almost none
(0–3). Cause: revision age, not paper style. Written questions with figures
whose shown revision is at `written_artwork` 4 or 6 (1842) have no fully read
object; at 10–16 (1431), 110 do. Maintenance works newest first: share at 14+
is 100% for 2025, 56% for 2024, 4–23% for 2019–2023. Take proof-bank cases
only from papers whose shown revision is current.
**First inspection set (2026-12-22, D12 priorities).** Complete readings on
current revisions (`written_artwork` 16, `mcq_layout` 30): 49 questions, 36
in IGCSE 0654 2025 and 13 in IB DP 2025; none yet in 0410, 0262 or 0654 2018
(stale), and no current complete flow graph in either. Inspect first
(paper Q: question id/revision id):
- charts: 0654_m25_qp_12 Q6 sketch 11078/22790; 0654_m25_qp_32 Q9
  11161/22873; 0654_m25_qp_42 Q9 11173/22885; Biology 1B TZ1 SL Q2 bar
  11390/22902; Biology 1B TZ2 HL Q1 11393/22905; Chemistry 1B TZ2 HL Q1
  11656/22206; Chemistry 2 TZ1 HL Q5 11665/22287;
- tables: 0654_m25_qp_12 Q9 (MCQ) 11081/22793; 0654_m25_qp_32 Q7
  11159/22871; 0654_m25_qp_42 Q1 11165/22877; 0654_m25_qp_52 Q1
  11177/22889; Biology 1B TZ1 SL Q4 11392/22904; Chemistry 1B TZ1 HL Q2
  11651/22141; Computer science 2 TZ3 SL Q1 11397/22909;
- flagged, to confirm still current: 11396, 11528.
A revision id that no longer matches the shown one means re-list, not check.
**Chart round 1 (owner, 2026-12-22): 5 proven, 3 flagged.** Checked on the
active revision: 0654_m25_qp_12 Q6 sketch (11078/23377), 0654_m25_qp_32 Q9
(11161/23460), 0654_m25_qp_42 Q9 (11173/23472), IB Biology 1B TZ1 SL Q3
(11391/28376), IB Chemistry 2 TZ1 HL Q5 (11665/29671). Flagged: IB Biology
1B TZ1 SL Q2 (11390; slanted x tick labels drawn flat, curve slightly
jagged), IB Biology 1B TZ2 HL Q1 (11393; smooth curve jagged in Native and
Live), IB Chemistry 1B TZ2 HL Q1 (11656; y-axis title cut off, "Abso").
All three 0654 charts passed; three of five IB charts failed. Recurring
faults for N2: smooth curves kept as too few points (2), axis text
(slanted ticks, clipped title; 2). N5 can start from a proven 0654 chart.
Tables are a separate round.
Catch-up risk (2026-12-22): every extraction pipeline depends on
`metadata`, and it was bumped three times today (7 at 10:52, 8 at 11:17, 9
uncommitted at noon) for inserts and transcripts. Each bump makes every
question paper stale by maintenance's test, so re-extraction restarts from
2025 and older years may never catch up while identity work continues.
`coverage` now has a "current" column using that test
(`verifiedPipeline`, without glyph assignments); at noon it was 0 for every
row. Whether identity-only bumps should invalidate semantic extraction is
for the owner or the extraction thread.
Rate (12:03 → 13:03, latest run per question paper at the newest
`written_artwork` / `mcq_layout` seen): written 183/2193 → 222/2227, MCQ
2/27 → 13/32. About 40 written papers an hour, so about 50 hours for the
rest, longer with imports or further bumps. Re-run `coverage` when the
written share passes about 90%.
Peep Proof holds 21 staged papers (0478 1, 0580 6, 0625 7, 0654 4, IB 3)
and no bank; opening it would add IGCSE Maths, Physics and CS cases.
Later: add an edition breakdown to `coverage` once syllabus editions are
recorded (2026-12-22: 451 of 452 are one-year `unverified` placeholders; only
0654 2025–2027 is real). Until then, recent years within a syllabus stand in
for the current style (D12).
Proof-bank rules: an entry is (question id, checked revision id, format,
paper code); it holds only while the shown revision is the checked one or a
re-extraction carried the check forward; a revision change without a
carried check sends the entry back to "needs recheck", never to "proven".

## N2: Figures and diagrams

> Read AGENTS.md and N2 in roadmap/native.md. Use the latest available
> coverage and flags to choose one recurring false figure or incomplete
> native object. Check whether the affected revisions are current. Trace
> ownership, labels and geometry before proposing one general fix. Report
> what remains partial. Do not run an archive-wide pass.

[Stage 9 evidence](../schema/native-formats.md#11-staged-plan) includes tick
boxes, worked examples, inline maths and tables captured as figures. Route
them to their actual owners. For genuine figures, distinguish axes, scales,
series, label anchors and captions. Preserve uncertain objects and original
art; do not create a format for each one-off schematic. Use
[chart rendering](../webui/native/chart.js) only for presentation defects.
Collect recurring circuits, maps, graph structures, music and subject-specific
diagrams in the format catalogue before designing shared producers.
Empty grids (plotting, shading, character, staves) and drawing spaces are
answer spaces, not figures: route them to `response` with `form:"grid"` or
`"drawing"` ([concepts](../schema/native-formats.md#52-formats-in-detail)).

Open: the Live view (Paper | Native | Live, 1b8a63a, Observable Plot) has
never been opened in a browser. Check one bar chart, one line graph and one
sketch: axis range and tick labels as printed, read-outs in printed units,
legend toggles, Show data table, the partial-chart banner, and that Native
stays when the vendored Plot/d3 cannot load. A scratch library in browser
storage avoids opening a real library (which starts maintenance).

**Circuits (2026-12-24, `circuit_reading` 3).** Electrical circuits are read as
`netlist.electric` ([as implemented](../schema/native-formats.md#52-formats-in-detail)),
learned from the 0625 papers of 2024 and 2025, and complete ones are drawn in Native
(`webui/native/circuit.js`). In those 56 papers: 108 circuits, 101 complete, 7
partial. Twelve older 0625 papers (2013 to 2015): 36, 19 complete. Eight IB
Physics papers: 6, 4 complete. 25 papers of other subjects: one, a real circuit.
The 101 drawings were measured against the printed ink (within 1.5 pt): 98.9% of
drawn points lie on it and 99.6% of printed points are drawn, the rest mostly
four circuits whose measuring data lacked their wires. That measure found
heaters drawn as one ruled box, first read as resistors. Not opened in a browser,
and no person has compared a circuit with its paper: Review now lists them under
**Diagrams to judge**.
Live makes their components selectable (`webui/native/live-circuit.js`), also not
opened in a browser.
Version 3 reads transformers with two coils on a rectangular core (two circuits
in those papers) and gaps left for the student (one).
Next: that review. Open: other coils and transformers drawn with curved windings
(0625_m25_qp_32) or cut off by the figure's box (0625_w24_qp_32), "G" rings, two circuits in one figure, the stepped sign in a motor
(0625_s25_qp_32), partial circuits in Native.

**Logic gates (2026-12-24, `logic_reading` 1).** Read as `netlist.logic`
([as implemented](../schema/native-formats.md#52-formats-in-detail)), drawn in Native
(`webui/native/logic.js`) and worked in Live (`webui/native/live-logic.js`). 68 recent
papers (0478 from 2022 to 2025, 9618 Papers 1 and 3 of 2025): 22 figures with
gates, 21 complete. 98 older ones (0478 from 2015, 9618 from 2021): 44, 43
complete. Gates in older 0625 papers are read too; no complete reading turned up in
the 105 papers used for circuits, which have none. Truth tables worked out from the
readings were compared with the mark schemes: 23 figures match the printed table, two
more match on inspection, none differ, and the rest have no table there. Not opened
in a browser. Open: one figure printed as five clipped copies (0478_s23_qp_22 p2),
linking a printed truth table or expression to its circuit, rectangular gates.

**Venn diagrams (2026-12-24, `venn_reading` 1).** Read as `venn`
([as implemented](../schema/native-formats.md#52-formats-in-detail)), drawn in Native and
selectable in Live. 80 recent papers (0580 of 2024 and 2025, 0606 and 0607 of 2025):
28 diagrams, all complete. 80 older ones (0580 from 2015, 0607 from 2020): 21, all
complete. Every printed outline point lies on the drawing within 1 pt. Not opened in
a browser, and no person has compared the shading or contents with the paper.

**Probability trees (2026-12-24, `tree_reading` 1, `written_artwork` 19).** Read as `tree`
([as implemented](../schema/native-formats.md#52-formats-in-detail)), drawn in Native and
selectable in Live. Trees used to be cut into one figure for each fork, with the
fractions left loose under them; each is now one figure. 17 of the same 160 maths
papers print "tree diagram", and all 17 trees are complete. Not opened in a browser or
compared with paper by a person. Open: other boards' trees, trees with a single stage.

**Displayed formulae (2026-12-24, `molecule_reading` 1, `written_artwork` 20).** Read as
`molecule` ([as implemented](../schema/native-formats.md#52-formats-in-detail)) with a SMILES
string for each molecule, drawn in Native and selectable in Live. 40 recent papers (0971 of
2024 and 2025, 0654 of 2025): 71 figures, 67 complete. 69 older ones (from 2018): 145,
118 complete. The printed and drawn strokes are the same in all 185, and every SMILES
string gives back its reading. Letters at the edge of a written structure used to sit
loose beside it; they are now the figure's. Not opened in a browser or compared with
paper by a person. Open: reactions (+ and →), longer groups ("CH₂OH"), structures the
student completes, skeletal formulae (IB and A Level).

**Electron diagrams (2026-12-24, `electron_reading` 1, `mcq_layout` 38).** Dot-and-cross
and shell diagrams are read as `electron_diagram`
([as implemented](../schema/native-formats.md#52-formats-in-detail)), drawn in Native and
countable in Live. 57 papers of 2024 and 2025 (0971, 0654, 0653): 48 figures, all
complete. 70 older ones (from 2017): 61, all complete. The printed and drawn marks agree.
One multiple-choice question had each option cut into two overlapping figures; they are
now one each. Not opened in a browser or compared with paper by a person. Open: triangles
as marks, the octet check, other boards' drawings.

**Pedigrees (2026-12-24, `pedigree_reading` 1).** Family diagrams are read as `pedigree`
([as implemented](../schema/native-formats.md#52-formats-in-detail)), drawn in Native and
selectable in Live. Every page of 475 biology and combined science papers (0970, 0654,
0653, 0973, 9700 and IB Biology) that prints the words of a pedigree was tried: 31
figures, 27 complete. No line or symbol was drawn that the paper does not print. Not
opened in a browser or compared with paper by a person. Open: half-shaded symbols,
twins, a box round one person, hatching cut out by a clip.

**Ray diagrams (2026-12-24, `optics_reading` 1).** Mirrors, blocks, prisms and lenses with
their rays, normals and angles are read as `optics`
([as implemented](../schema/native-formats.md#52-formats-in-detail)) and drawn in Native.
Live has no view of its own for them (owner, 24 December 2026). 131 papers (0625, 0654,
0653; 2022 to 2025) that print the words of optics: 196 figures, 154 complete. Every
printed stroke of the complete ones is drawn. Rays are drawn as printed, right or wrong.
Not opened in a browser or compared with paper by a person. Open: spectra drawn as
several bands, mirrors shaded with image tiles, eyes and cameras, distances beside a lens, force diagrams (`forces`), IB.

## N3: Tables

> Read AGENTS.md and N3 in roadmap/native.md. Trace one partial table from
> cell detection through native evidence into the debugger. Identify where
> the reason for a partial reading disappears. Make that reason inspectable
> using the existing evidence path, or document the precise missing contract.
> Preserve blanks, merged cells, headings, units and source regions.

Start with [table reconstruction](../webui/whiskers/tables.js) and
[native formats](../schema/native-formats.md#11-staged-plan). Distinguish
a real table from an answer grid. Do not label a partial table complete
because it renders, or convert it to spreadsheet data in this thread.

## N4: Review and corrections

> Read AGENTS.md and N4 in roadmap/native.md. Follow one human correction
> after its original revision is superseded. Design the smallest reviewable
> way to compare and reapply a stale hint. Specify what can be proposed,
> what needs confirmation, and when the source no longer matches. Never
> retarget an approval automatically.

[Debugger workflow](../webui/README.md#debugger-and-re-extraction) ·
[human hints](../webui/human-hints.js) · [reconciliation](../webui/whiskers/reconciliation.js).
Keep human, machine and AI readings distinguishable. Retain checked revisions
and evidence, one version back, stable question IDs and visible pins.
Keep split/merge and protected-content holds intact.

## N5: Native exports

> Read AGENTS.md and N5 in roadmap/native.md. Select one N1-proven scaled
> chart or table. If none is proven, report the missing evidence and stop.
> Implement a single CSV export from stored native values with labels, printed
> units and provenance. Mark partial data explicitly and never invent values
> from a sketch. Do not change the extractor.

Later outputs: spreadsheets, Vega-Lite/Chart.js/Plotly, pgfplots/TikZ
(including sketches), Desmos/GeoGebra and matplotlib. Preserve printed text,
word units and warnings in every output. Keep any later
[style-training export](../schema/native-formats.md#101-style-training-export-later)
separate from teacher exports, with its own source-rights review.

Acceptance for any native export (N1, 2026-12-22):
- the source is proven: a standing `question_check` on the revision being
  exported; a stale entry (revision changed, check not carried) is refused;
- values come only from the stored native object, never from rendering,
  the picture or a sketch's shape;
- printed labels, units, axis captions, keys and warnings are carried word for
  word; partial objects export only when asked, marked partial per element;
- provenance travels with the file: question and revision ids, paper code,
  board and syllabus, engine and component versions, format and
  `format_version`;
- the export of each proven case agrees with its Native view; a disagreement
  is a defect in one of them, raised as a flag, not fixed in the export.
