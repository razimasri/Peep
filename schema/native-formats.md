# Native formats: storing what content is, not what it looks like

**Partly implemented.** Use [native thread briefs](../roadmap/native.md) for
current assignments. §11 records the staged design and dated findings; §12
records owner decisions. This document says how Peep should store question content in formats a
machine understands, so that a future explainer or remixer LLM can tell what
each piece *is*. It builds on the existing bank (`question_bank.sql`), the
Whiskers versioning contract (`extraction-versioning.md`) and the AI-document
contract (`ai-document/README.md`). The owner's decisions are collected at the
end.

## 1. Summary

- **The meaning is the record; the picture is evidence.** Each meaningful piece
  of content gets a *native object* in one documented format (LaTeX, mhchem,
  SMILES, a netlist, a chart description and so on). Every native object links to
  the source regions, glyphs and painted marks it came from. Captured SVG and
  raster figures stay. They are the evidence, and they are what the Paper view
  shows.
- **Four separate layers per object.** (a) *As printed*, in the native format,
  never corrected. (b) *Validity*, computed by software and never stored as a fact
  about the paper. (c) *Intent*, a hint: a deliberate error, a distractor, a
  suspected misprint, a suspected misreading, or unknown. (d) *Layout hint*: how
  the paper drew it, kept apart from the meaning so a native renderer can match the
  paper.
- **Interpretations sit side by side.** Peep and an LLM each write whole question
  revisions with their own provenance. A person's input is not quite a
  correction. It is stored as a diff of hints, together with the Peep or LLM
  revision it was made against, which is then kept. Re-extraction is always
  allowed. The default view prefers LLM, then Peep, then Human, and the switch
  shows by colour that alternatives exist and how much newer or older they are
  (§7.4, §8.1).
- **Additive schema.** Four new tables, created empty in older banks by
  `addMissingTables`. No new columns and no new `content_block` kinds, because the
  bank's exact-definition check makes those risky (§6.1).
- **Two views: Paper and Native.** A viewer switch shows either the captured
  figures (as now) or objects drawn from their native form. Native renderers copy
  the paper's printed conventions from the layout hint, to avoid construct-irrelevant
  variance (§8.3).
- **Style-training export, later.** The same serialiser can export pairs of
  paper picture, native value and layout hint, so an LLM can learn to draw in
  the paper's house style (§10.1).
- **Smallest useful first stage:** a read-only serialiser that gives an LLM
  today's content in the target envelope, with picture-only figures marked as
  such, plus the format registry. It needs no schema change and shows which gaps
  matter most (§11).

## 2. Principles

1. **Store what is printed, faithfully. Never correct it.** Exams contain wrong
   formulas, impossible structures, faulty working and distractors on purpose. An
   unbalanced equation is stored unbalanced. A circuit with an ammeter in parallel
   is stored with the ammeter in parallel. The only correction allowed in (a) is
   fixing an *extraction* misreading, and that is a new revision, not an edit.
2. **The meaning is the record; the picture is evidence.** A native object that
   cannot be traced to source evidence is not accepted from any producer.
3. **One native format and one canonical convention for each kind of content.**
   Conventions are written once (§5) and used by the extractor, the debugger, the
   AI-document prompt and the serialiser.
4. **Interpretations live side by side with provenance.** None overwrites another.
5. **No visual hacks in storage.** Positioning things so they look right is fine
   at render time, worked out from evidence. It is not fine as the stored meaning.
   Where layout carries meaning ("label X points at part Y"), store the meaning as
   a relation.
6. **Precision over recall** (as in `chemistry.js`). A missing native object
   leaves the picture and the printed text, which is safe. A wrong one teaches
   every later reader something false. Producers emit an object only when the
   construct is recognised, and mark it `partial` when parts are unknown.

## 3. Conceptual data model

```
question ─ revision (producer: Peep run | AI run | human run)
             └ part ─ block (printed text, picture asset, source regions)
                        ├ inline spans  : content_math  (LaTeX / \ce / \pu)
                        │                 native_object (char range, e.g. a symbol)
                        └ block objects : native_object (format, value, completeness)
                                            ├ evidence : native_object_source + evidence_json
                                            ├ links    : native_link (label → element, prompt, unit…)
                                            ├ validity : computed on demand by validators
                                            └ intent   : content_intent (hint, basis, note)
```

| Concept | Meaning | Where it lives |
| --- | --- | --- |
| **Printed text** | The characters on the page, in reading order | `content_block.plain_text` (unchanged) |
| **Native object** | A typed reading of a block, or of characters in its text, in one canonical format | `content_math` for LaTeX-family spans; `native_object` for everything else |
| **Layout hint** | How the paper drew it: positions, orientation, symbol style, grid density | the `layout` member of a JSON value; never needed to understand the meaning |
| **Source evidence** | Regions, glyphs and paths the object stands for | `native_object_source` (regions), `evidence_json` (line ids, char ranges, path seqnos as in `math_sources`) |
| **Links** | Relations between text blocks and elements inside an object | `native_link` |
| **Validity** | What software can check: parses, balances, valence, circuit rules | computed by versioned validators; cache optional later (§7.3) |
| **Intent** | Why the printed content is as it is, as a hint | `content_intent`; no row means unknown |
| **Interpretation** | Peep or LLM: one producer's complete reading of a question. Human: a diff of hints over a kept Peep or LLM revision | `question_revision` + `extraction_run` or `derivation_run`; human: `human_correction` (`corrections_json`, base `question_revision_id`) |
| **Provenance** | Which engine, components, model, prompt or person produced it | existing run tables; native objects inherit their revision's provenance, and human hints their correction's run |

Three design choices sit behind this model.

- **Native objects belong to a revision; human hints belong to a base.** Peep
  and LLM native objects are rows in their revision and have no producer of their
  own. A person's input is stored as a diff, not a copy:
  - the diff is `human_correction.corrections_json`, the debugger's
    `peep-extraction-intent` JSON v5: per-object `expected` entries (format,
    points-at, intent, printed, inclusion, native…), `operations` and
    `rejectedCandidates`; the report-v7 text is only its readable rendering;
  - `human_correction.question_revision_id` names the contemporary Peep or LLM
    revision it was made against, and that revision is then kept.

  The Human view is that base with the hints applied, worked out when shown.
  Storing a diff is cheaper than a copy, and it keeps the hint readable as a
  hint, because a person's markup is not quite a correction (see the debugger
  reading rules). Provenance stays simple: each revision has one author, and
  each diff has one author and one base.
- **Validity is computed, not stored.** It depends only on the format, the value
  and the validator version. Storing it would either freeze stale results or tie
  validator changes to whole-library re-extraction.
- **Intent is a hint with a basis.** Its basis is the question's wording, the mark
  scheme, an erratum, or the producer's judgement. The remixer must never "repair"
  a deliberate error, and the explainer must say when content looks wrong but no
  cue explains it.

## 4. Intent vocabulary

| Intent | Meaning | Typical basis |
| --- | --- | --- |
| `deliberate_error` | Printed wrong so that the candidate finds or corrects it ("State what is wrong…", "Balance the equation") | `question_wording` |
| `distractor` | A wrong MCQ option, or a wrong diagram among options | `mark_scheme` (key); usually *computed* from scheme alignment, not stored |
| `faulty_working` | A step of a shown student's working that is wrong on purpose | `question_wording` |
| `misprint_suspected` | The paper itself is probably wrong | `erratum` document, or `producer_judgement` |
| `misreading_suspected` | Peep may have misread the source; check the picture | `producer_judgement` (for example invalid content with no cue) |
| `as_intended` | Confirmed correct as printed, typically after an invalid result | `mark_scheme`, `producer_judgement` |

When validity fails and there is no intent row, the serialiser reports the
contradiction as "unexplained: check the source". Peep never guesses which of
`deliberate_error`, `misprint_suspected` or `misreading_suspected` applies
without a basis.

## 5. Format registry

Each format has an id, an integer `format_version` (the data shape, like
`payload_version`), a canonical convention, a renderer and a fallback. The code
registry is `webui/native/formats.js`, shared by the viewer, debugger, serialiser
and validators. Whiskers imports only format data, never the validators or
renderers. JSON shapes are in `schema/native/<format>.schema.json`. Readers accept
the versions they know. An unknown format or version falls back to the printed
text and the picture.

For drawings, the descriptor maps the stored id to its block slot and records
the separate storage, debugger and proof priorities. The first matching reader
in `webui/whiskers/drawing-readers.js` wins on both paper paths; chart, flow and
fallback geometry stages stay in the kernel. `webui/native/drawings.js` binds
slots to the viewer and CLI drawable checks. Preview tries pictures in display
order; proof reports the highest-priority stored format even if not drawable.

Every JSON value has the same top level: `{"v":1, …meaning…, "layout":{…}}`.
Element keys inside a value (`"R1"`, `"axis:x"`, `"node:3"`) are what
`native_link.element_key` and `content_intent.element_key` refer to.

### 5.1 Priorities

Value is to an explainer or remixer. Difficulty is for the Whiskers heuristics. An
AI or a person can often produce a hard format earlier.

| Rank | Content | Value | Heuristic difficulty | First producer |
| --- | --- | --- | --- | --- |
| 1 | Answer spaces and response formats | high | low (shapes, prompts and units are already detected) | Peep |
| 2 | Quantities (number + unit) | high (the values a remixer changes) | low (exists as LaTeX) | Peep |
| 3 | Labelled diagrams: label → element | high | low to medium (ownership exists; needs leader-line anchors) | Peep |
| 4 | Tables: roles, quantity headers, rich cells | high | low to medium | Peep |
| 5 | Column arithmetic | medium | low (already recognised) | Peep |
| 6 | Charts, number lines, axes and scales | very high | medium (axes, scales and captions are partly recognised) | Peep for axes and vector series; AI or human otherwise |
| 7 | Flowcharts and other directed graphs (food webs, cycles) | high (CS flowcharts are equivalent to code) | medium | Peep or AI |
| 8 | Logic-gate circuits | high | medium (fixed shapes) | AI, then Peep |
| 9 | Electrical circuits (netlist) and inline symbols | high | medium to hard | AI or human, then Peep |
| 10 | Probability trees, Venn diagrams | high (maths remixing) | medium | AI |
| 11 | Molecular structures (SMILES) and reactions | high (chemistry) | hard from vectors | AI or human |
| 12 | Force diagrams, ray diagrams | medium | hard | AI or human |
| 13 | Geometry constructions, pedigrees | medium | hard | AI or human; keep picture |
| 14 | Sheet music: staves, notes, rhythms, keys, chord symbols | high for music papers (transposition, rhythm and harmony remixing, playback) | hard from vectors; music-font glyphs (SMuFL code points) help where the fonts are embedded | AI or human; keep picture |
| 15 | Recognised standard diagrams (heart, digestive system, cells, eye, flower, apparatus) with house versions | very high (remixing and sharing without the publisher's drawings; a browsable catalogue) | medium: label vocabulary, question wording and figure shape identify most | Peep from labels, AI or human otherwise |
| 16 | Native structure for common question task forms (matching, labelling a diagram, gap filling, ordering, sorting, choosing in place, completing a structure) | medium (the task stays the same when the content is remixed) | low to medium: the layouts are regular, the response model is what needs designing | Peep; low priority (owner, 2026-12-21) |
| 17 | Dot-and-cross (Lewis) and electron-shell diagrams (`electron_diagram`, §5.2) | high for chemistry multiple choice (the wrong options are wrong electron counts, so a remixer can change the species or the error) | medium for the Lewis style (symbols are text, electrons are small repeated marks); hard for shells | Peep for the Lewis style once its marks are kept as one drawing; AI or human for shells. Both styles read from Cambridge IGCSE papers since 2026-12-24 |

### 5.2 Formats in detail

**Maths: LaTeX.** *Wanted; exists.* Stored in `content_math.latex`, rendered by
MathJax (Apache-2.0, vendored). Canonical convention: italic quantity symbols, upright
descriptors and units (`M_{\mathrm{r}}`, `\Delta H^{\ominus}_{\mathrm{c}}`);
`\frac`, `\sqrt` and arrays only for real mathematical structure. Produced by
`*-math.js` and `inline-math.js`. If unknown, it stays printed text. Display
equations stay `equation` blocks.

**Chemistry: mhchem `\ce{}`.** *Wanted; exists* (`chemistry.js`). Stored in
`content_math`; `\ce{…}` marks the span as chemistry. Rendered by MathJax's mhchem
extension (Apache-2.0; vendored). Convention as in
`chemistry.js` and the AI prompt: `\ce{H2SO4}`, `\ce{SO4^2-}`,
`\ce{2H2 + O2 -> 2H2O}`, `\ce{^{16}_{8}O}`. If unknown, it stays text.
**Validator:** parse and atom and charge balance, a small pure-JS check over the
mhchem grammar. An unbalanced equation stays unbalanced.

**Quantities: `\pu{}` spans.** *Wanted; recommended change.* Today a quantity is
`1331\,\mathrm{cm}^{3}`, which reads correctly but makes a remixer parse layout
conventions. Proposed canonical form: `\pu{1331 cm^3}`, `\pu{3.0E8 m/s}`. The
number keeps its printed string, because trailing zeros are significant figures.
`\pu` belongs to the vendored mhchem, so no new dependency is needed. Before
adopting it, check that the vendored version renders `E` as × and `e` as ·,
matching the printed form. Money and percentages keep `\$1.12` and `45\%`. A
bare unit is `\pu{cm}`. Symbols such as `v_0` stay maths, not quantities.
**Validator:** the number parses and every unit is a known SI or school unit.

**Molecular structures: SMILES plus depiction.** *Wanted; later.* A
`native_object` with format `molecule`:
`{"v":1,"smiles":"[H]C([H])([H])C(=O)O","depiction":"displayed","layout":{…}}`.
`depiction` is one of `displayed`, `skeletal`, `structural` (condensed),
`ball_and_stick` or `space_filling`. The canonical convention keeps what was
printed and does not canonicalise it away:

- hydrogens drawn as atoms are explicit `[H]`;
- Kekulé rings drawn with alternating bonds are written as Kekulé, and an aromatic
  circle as aromatic;
- drawn wedges become stereo marks;
- a structure that breaks valence is written as printed, which SMILES can express.

The layout hint holds 2D atom positions read from the page, so a native drawing
can match the paper. Canonical SMILES for search and comparison is computed by
the validator and not stored. If unknown, the figure stays a picture; a formula
printed beside it can still be `\ce{}`. **Rendering and validity:** RDKit.js
MinimalLib (BSD-3-Clause) can parse without sanitising, report valence errors and
draw SVG, but it is a WASM download of several megabytes, so it should load only
when a molecule object is shown. OpenChemLib JS (BSD-3-Clause) is a smaller
alternative. SmilesDrawer (MIT) draws but does not validate. *Recommendation:*
RDKit.js, lazy-loaded. Measure its size before adopting it. **chemfig** (a LaTeX
package; MathJax cannot render it) is only a generated output for print export.

*As implemented (v1, `webui/whiskers/molecule.js`, component `molecule_reading`,
written and MCQ figures, 2026-12-24):* displayed formulae only, as Cambridge IGCSE
and A Level chemistry print them: element symbols and short groups (CH₃, OH, NH₂,
COOH and the like, one atom each here) joined by straight strokes, or by a typed
"=" between letters. `molecules` (`molecule:n`, with `smiles`, `atoms` and `repeat`
for a bracketed repeat unit), `atoms` (`atom:n`, `symbol` as printed, `*` for an open
end of a chain) and `bonds` (`bond:n`, `between`, `order`). Links: `atom` (a letter
or group), `label` to a molecule (its name, number or letter) and `count` (the n of a
repeat unit). `layout`: page, box, `atoms` (boxes), `bonds` (each stroke's two ends)
and `brackets`. An atom printed with too many bonds is kept and bracketed in the
SMILES. `partial` with reasons `few_bonds` (a stroke may be missing), `open_bond`,
`loose_atom`, `unread_mark`, `unread_group`, `unlinked_label` (also + and → that make
no `reaction`) or `picture`. Skeletal, ball-and-stick, dot-and-cross and longer condensed
groups are not read. No RDKit: Native draws the bonds itself
(`webui/native/molecule.js`), and Live (`webui/native/live-molecule.js`) names a
chosen atom's bonds and counts each molecule's formula.

**Reaction schemes: reaction SMILES.** Format `reaction`:
`{"v":1,"smiles":"CC=C.O>[H+]>CC(O)C","conditions":[{"text":"…","math_ref":…}]}`.
Rule: if any species is drawn as a structure, use reaction SMILES. If every
species is a formula, use `\ce{}`. Conditions printed over the arrow (temperature,
catalyst) are linked text blocks, because they are prose or quantities.
**Validator:** atom balance.

*As implemented (v1, `webui/whiskers/molecule.js`, component `molecule_reading` 3,
written and MCQ figures, 2026-12-25):* equations of displayed formulae on one row, with
one arrow, typed (→, ⇌) or drawn as a level line with a solid head. The value has
everything a `molecule` value has, and `arrow` (`forward` or `equilibrium`), `species`
(`species:n`, `side` `reactant` or `product`, `count`, and `molecules` or the `formula`
typed for it) and `smiles`, the reaction SMILES with each species as many times as its
count; none when a species is only a formula. The same structure drawn several times
between two signs is one species: `count` is the drawings times the printed coefficient.
Links: `atom`, `sign` (`plus:n`, `arrow`), `count` and `formula` (`species:n`),
`condition` (text over or under the arrow), `energy` (a ΔH beside the equation, key
`reaction`) and `label`. `layout` adds `signs` and `species` (boxes) and `arrow` (a drawn
one's `line` and `head`). When anything between the signs does not fit, the figure
stays a partial `molecule`. The atom balance is not checked or stored: an equation is
kept as printed. Drawn by `webui/native/molecule.js`; Live lists the species by side.
Not read: harpoons drawn as lines, state symbols apart from their formula, several rows
or steps.

**Dot-and-cross and electron-shell diagrams: own description.** *Wanted; priority
not set (owner asked, 2026-12-21).* No existing format fits. SMILES, Molfile and
CML describe the molecule, not the drawing: they cannot say which electrons are
dots and which are crosses, and the wrong options of a multiple-choice question
(0654_y17_qp_2 Q14: four drawings of "O C O", one of them right) are not
molecules at all. chemfig's `\charge` and the `lewis` package place electron
marks around a symbol, but they are LaTeX that MathJax cannot render, and mhchem
has no electron marks. So the stored form is Peep's own, written as printed.
Format `electron_diagram`:
```json
{"v":1,"style":"lewis|shells",
 "atoms":[{"key":"atom:1","symbol":"O","lone":[{"mark":"cross","count":2,"side":"left"},{"mark":"cross","count":2,"side":"top"}]},
          {"key":"atom:2","symbol":"C","lone":[]}],
 "bonds":[{"key":"bond:1","between":["atom:1","atom:2"],"shared":[{"mark":"cross","count":2},{"mark":"dot","count":2}]}],
 "layout":{…}}
```
`mark` is the printed mark (`dot`, `cross`, `circle`, `triangle`), so the diagram
keeps which atom each electron is drawn as coming from. Style `shells` adds
`shells` to an atom (the electron count of each drawn shell; inner shells only
when drawn), and an ion adds `charge` and `brackets`. A blank or part-drawn
diagram that the student completes is the same object with a `response` link.
Counts are stored as drawn and never corrected. The layout hint holds the symbol
and mark positions read from the page. **Validator:** derives each atom's
outer-shell total and the bond orders; when they describe a real species it also
derives the `\ce{}` formula and SMILES for search (a link to `molecule`). A broken
octet is a fact about that option, not an extraction fault. **Rendering:** own
SVG, since no library draws dot-and-cross; chemfig is only a print export.
**Producer:** Whiskers can read the Lewis style, where symbols are text and
electrons are small repeated marks beside or between them, once those marks are
kept as one drawing; shells are AI or human first. Until then the picture stays,
whole, with its symbols.

*As implemented (v1, `webui/whiskers/electrons.js`, component `electron_reading`,
written and MCQ figures, 2026-12-24):* both styles, as Cambridge IGCSE science papers
print them. `atoms` in reading order (`atom:n`, `symbol` as printed, also "Q" or "Cl₂"):
in style `shells`, `shells` holds the marks on each drawn circle, innermost first, `[]`
for an empty one, and `nucleus` says that a ring round the symbol was drawn as the
nucleus; in style `lewis`, `lone` holds the marks beside the symbol by side. `brackets`
and `charge` ("+", "2-") stand on the first atom of an ion. `bonds` (`bond:n`) are
overlapping outer shells, or neighbouring symbols with marks between them; `shared` is
empty where the student fills it in. Marks: `dot`, `cross` and `circle`; no triangles
yet. Links: `atom`, `charge`, `response` (a blank charge) and `label` (the name under an
atom). `layout`: page, box, `atoms` (symbol box, centre, shell radii), `marks` (place,
size, and the atom, shell or bond each is `on`), `brackets` and `spaces`. `partial` with
reasons `unread_mark`, `unlinked_label` or `picture`. The validator (outer-shell totals,
formula, SMILES) is not built. Native draws it with `webui/native/electrons.js`; Live
(`webui/native/live-electrons.js`) counts a chosen atom's electrons as drawn, without
saying whether they are right.

*Version 2 of `electron_reading` (2026-12-26):* an atom can have no `symbol`, only a name
below it. `holds` is what its nucleus prints ("9p 9n"; link `nucleus`), and `particles`
counts the circles drawn as its nucleus by the `sign` in them ("+", "n", or "none" for an
empty circle; links `sign`, places in `layout.particles`). What an empty circle stands for
is left to the paper's key.

**Graphs and charts: chart description.** *Wanted; native graphs are the goal*
(§8.3). Format `chart`, version 1:
```json
{"v":1,"kind":"line|scatter|bar|histogram|box|number_line|sketch",
 "axes":[{"key":"axis:x","orientation":"x","quantity":"time","symbol":"t","unit":"\\pu{s}","scale":"linear",
          "min":0,"max":800,"major":200,"minor":20,
          "ticks":[{"key":"tick:x:0","label":"0","value":0},
                   {"key":"tick:x:200","label":"200","value":200}]}],
 "series":[{"key":"s1","kind":"points|line|curve|bars","points":[[0,0],[10,4.2]],
            "marker":"cross|plus|circle|dot|square|triangle","label":"A",
            "read_from":"plotted|printed_table|described"}],
 "unrepresented":[{"key":"series","reasons":["raster|marker_glyphs|too_many_lines|unread_marks|outside_ink"]}],
 "grid":{"key":"grid","printed":true},"measurable":true,
 "layout":{"page":16,"plot":[x0,y0,x1,y1],
           "axes":{"axis:x":{"line":[[x,y],[x,y]],"ticks":[positions]}},
           "grid":{"minor_pt":[dx,dy],"major_pt":[dx,dy],"major_at":[x,y],
                   "widths":{"minor":0.25,"major":0.7,"axis":1}},
           "series":{"s1":{"box":[x0,y0,x1,y1],"width":1,"marker_pt":4,"dashed":true}},
           "aspect":1.6}}
```
A figure printing two graphs apart, each with its own axes, has one `chart`
object for each (native_object positions 0 and 1 on the figure block, each
with its own `layout.plot` and links); Native draws them in order, or keeps
the picture when either cannot be drawn, and the §10 envelope lists them as
`charts` (`mcq_chart` 21).
`kind` and `measurable` are optional and absent from Peep's reading of graphs;
only an AI or a person adds them. Peep sets `kind:"number_line"` on the number
lines it reads (below). `series` is absent when no plotted marks are read.
Tick keys are by value (`tick:x:200`, `tick:y:0.1`), never by index, so a
re-extraction or an edit keeps them. `major` is the step between printed labels and `minor` the step
of the finest gridline (or, on a chart with no printed gridline, of its unlabelled tick marks: see below); `label` keeps the printed string. Completeness is the
object's `completeness` column: plotted marks that are not read make a chart
`partial`. Sketch graphs (unscaled axes) use `kind:"sketch"`, with only the
shape described (`"shape":"increasing, decreasing gradient"`). Their axes
carry titles and no `scale`, `min` or `max`; a printed origin "0" is the only
tick (`tick:x:0`). One axis may instead print a scale (`written_chart` 12):
three or more numbers beside it, fitted to a progression and confirmed by its
tick marks as on any chart, when the other axis prints at most its origin "0"
and no run of numbers set as one label. That axis keeps `scale`, `min`, `max`,
`major` and its ticks; the chart stays a sketch, so series points are still
axis fractions, and Native draws that axis's tick marks with its labels and its
title below them. Its unlabelled tick marks (`written_chart` 13) are kept as
on a number line: `minor` is their step and `layout.axes[key].minor_ticks`
their page positions, when each is a short stroke across the axis with the
labelled marks' ends (within 0.5 pt) and weight, all on one lattice of 2 to 10
steps per labelled step; Native draws them as long as the labelled marks.
Any scaled axis of a chart with no printed gridline keeps them the same way
(`written_chart` 14), also when they are all shorter than the labelled marks,
one length, sharing an end with them (unlabelled marks of the labelled
length are then left out); a shorter set also records `tick_pt` and
`minor_tick_pt`, the printed reach across the axis (above and below the x
axis, left and right of the y axis), and Native draws the minor marks in
that proportion of its tick length. An axis may instead be named only by a letter past its
arrowed end (`symbol`, `symbol_at:"end"`), when both axes end in arrowheads,
these are the figure's only arrowheads and a plotted line or curve is read. Series points are fractions of the axes
(`"coordinates":"axis_fraction"`: 0 at the origin, 1 at each drawn axis
line's far end, negative below or left of it), never data values. `shape`
joins pieces with "; then", each a direction and a steepness ("increasing,
constant gradient", "decreasing, decreasing gradient"; gradient words mean
steepness) or "constant", with "from the origin", "from zero", "to zero",
"at zero" or "crossing zero" where the piece meets the x axis; a vertical jump
(two points at one x) is "rising vertically" or "falling vertically". A wave
is said whole: "oscillating about zero, from the origin, rising first,
constant amplitude, 2.5 cycles" (amplitude words only when the crests are
measured alike or steadily changing). On a curve with
no corner, a curved piece that bends both ways (an inflection) is said as two
pieces split where it is
steepest ("increasing, increasing gradient; then increasing, decreasing
gradient"), only when each side bends one way (over 0.3 pt off its own chord
on one side, no more on the other), and either the piece and each side bend
by at least a fiftieth of the y axis (`chart_series` 10), or, for a gentler
bend, the curve's own Bézier control polygon confirms it: over the piece, its
turns of 1° or more (at vertices with both arms 2 pt or more) change sign once, from the bend before the split to the
bend after it, each side turning by at least 5° in all (`chart_series` 11).
Sampled points alone never split a bend under a fiftieth; a piece with no
Béziers has only the fiftieth rule. Points stay axis fractions even when one axis prints a
scale; a curve's one clear turning point is given separately as
`"extrema":[{"kind":"maximum|minimum","at":[0.559,0.945],"x":34}]`: `at` in
axis fractions, and `x` or `y` in data units along an axis that prints a scale
(at that scale's resolution). It is recorded only on a curve whose shape is
confirmed, when its highest point stands above both ends (or its lowest below
them) by at least a twentieth of the y axis, and not both (`mcq_chart` 16).
A curve printed with Béziers keeps them in `layout.series[key].pieces`
(`chart_series` 57), in page points from its first point to its last: `[x,y]`
where it starts and for a straight piece, `[c1x,c1y,c2x,c2y,x,y]` for a Bézier.
Native draws these while the printed points still agree with the values, and
otherwise a smooth curve through the points; values are always read from
`points`. Absent when the pieces and the points are not the same curve.
A curve stroked with a dash pattern is a series told apart by its line style
(`chart_series` 11): one subpath with Béziers that bends (a point over 1 pt
off its chord), its pattern regular with a period of at most 20 line widths
(`chart_series` 12; 12 before);
the solid caps drawn apart at its ends (each at most one period long,
starting within one period beyond the end and running on) complete it.
`layout.series[key].dashed: true` records the style and `layout.series[key].dash`
the printed pattern in points (`chart_series` 29), and Native draws it so. The
lines printed from names to the lines they name are `layout.leaders`. A straight line stroked with such a pattern (one subpath, collinear
within 0.3 pt, at least 20 pt long, sloping between 5° and 85°) is a series
only on two cues together (`chart_series` 12): one end meets another line's
end (within one period and 2 pt), and the line carried on past its other end
by that gap reaches a label that stands in a column (left edges within 1 pt)
with a label at another line's end. Reading-off and construction lines (upright
or level, ending on an axis), asymptotes and dashed gridlines give neither
pair, and stay unread. A pattern whose every dash is no longer than the line
width is drawn as dots (a dash pattern of zero-length round dashes, not
separate marks): `dashed: "dotted"`, which Native draws dotted. Caps are
paired with lines nearest first, by line width. Where two or more lines are
drawn, a label in words
just over a line's highest point names it, like a label at a line's end
(a lone letter there names the point); labels stacked beside as many line
ends, each reaching more than one end, name them in vertical order. Sketch
lines that share a start or an end and fan out are separate series; only one
line's end meeting another's start joins pieces (`mcq_chart` 19). Number lines are
a one-axis chart with marked points (open or closed) and arrows (shape below). `measurable`
is true when a question asks to read off or measure. Points read off a drawn
curve keep `read_from:"plotted"`, so a reader knows they are estimates.
Written graphs get their axes from `webui/whiskers/chart-axes.js`: heavy
perpendicular strokes, numeric labels fitted to an arithmetic (or log)
progression by position (a run of tick labels set as one label, "10.0 12.0
14.0", joins when each value lies under its share of the run), captions, and a
uniform grid that agrees with the ticks. Any failed rule gives no chart.
Captions sit left of the y tick labels or below the x tick labels; labels
stacked line under line read as one: words over a fraction bar or over a bare
unit are quantity over unit, otherwise a "quantity / unit" wrapped with its
slash on the last line. A unit is `\pu{…}` when SI, `\%`, or, only after
"quantity /" or under a fraction bar, up to three words as `\text{…}`
("arbitrary units", "billion years", "counts/min") or a percentage of a named
whole as `\%\text{ of total}` (`written_chart` 9). Gridlines may be as heavy
as the axes: the axes are then the pair meeting at the plot's lower left
corner, every other candidate a gridline across the plot. With no such pair,
an x axis may cross the plot at mid-height (negative values below it,
`written_chart` 15): the y axis is the one upright line every level line
starts from, the x axis the one level line through a "0" printed beside the
y axis, between its ends; every other candidate must be a gridline of one
span (level ones as long as the x axis, upright ones across it). Otherwise
there is no chart. On MCQ graphs a gridline of a full grid (one of three or
more of one span) meeting or crossing an axis confirms a tick label with no
mark (`mcq_chart` 21). A unit printed as a word
is stored as printed (`\text{minutes}`), never converted to a symbol
(`\pu{min}`): papers for younger children may spell units out on purpose
(owner decision, 2026-12-20).
**Shapes and shaded regions** (`chart_series` 21, on charts with scales):

```json
{"shapes":[{"key":"shape:1","points":[[1,3],[1,1],[4,1]],"filled":true,"outlined":true,"label":"T"}],
 "layout":{"shapes":{"shape:1":{"points":[[x,y]],"fill":"#cccccc","width":1.25,"label":[x0,y0,x1,y1]}}}}
```

`points` are the corners in data units, the first not repeated; `layout` has
them in page points with the printed tint and outline width. A fill with no
outline is a shaded region; one with a curved side has `"curved": true` and its
edge sampled. Straight-sided outlines are read only on axes named by letters
alone (x and y); a tinted bar standing on the x axis is never a shape. A letter
inside a shape, or the only one beside it, is its `label` (link role
`shape_label`); letters round one shape are `annotations` at its corners. A
letter beside a plotted point names the point. Full-width lines bounding a
region, solid or dashed, are line series.

**Letters and arrows naming lines** (`chart_series` 20). On a chart with scales a
letter or digit within its own height of one line, and at least twice as far
from any other, is that line's `label` ("L", "L₁", "2"). The one letter by a
graph's one straight line names the line, also at its end. A letter by a
plotted point, corner, crest or crossing is not given to a line. Words with an
arrow each, as many as there are unnamed lines, name the lines the arrows end by.

**Named axes and blank grids** (`written_chart` 18, `chart_series` 19). An axis
is named by a quantity, unit, title or symbol; a letter, a power or a logarithm
at its end ("x", "x²", "ln y") is enough. `untitled_axis` is given only when
something that could be its title is printed beside it and was not read, so
years or a plain x–y grid with no title are no fault. Words in the figure that
name nothing read are `unplaced_label`; a printed grid that was not measured is
`unread_grid`. A grid with its axes read and nothing plotted, for the candidate
to draw on, is complete and has `"empty": true`.

**Axes with few numbers** (`written_chart` 20, `chart_series` 23). An axis may
print only some numbers, such as the times at which a speed–time graph bends.
Each must stand at a tick mark, a dashed guide or the end of a plotted line, and
three or more, the 0 included, must be in proportion. It has `min`, `max` and its
`ticks` but no `major`. An axis of clock times ("14 00") has `"clock": true`
and values in minutes after midnight. Degree signs stay in the tick's `label`.
Two axes with only their letters, printed for the candidate to sketch on, are a
complete `sketch` with `"empty": true`; a printed "O" at their crossing is an
annotation at `[0,0]`. Numbers set outside the figure, in a column at its left or
a row under it, are used only when every one of them reads as a tick.

**Axis titles** (`written_chart` 5) read as `quantity [symbol] / unit`,
`quantity [symbol] (unit)` or `quantity [symbol] in unit`, on one line or
stacked as above. `symbol` is optional inline maths, the printed letter in
the notation convention (`m`, `\theta`: italic, as symbols are printed);
`quantity` keeps the paper's words and `unit` the printed unit. A last letter
before the unit is resolved with the quantity table
(`webui/whiskers/quantity-names.js`, named per-language data of quantity
words, their usual symbols and their units, SI prefixes generic; word units
listed only to count as compatible, never to rewrite): (1) a usual symbol of
the named quantity followed by a unit that measures it is symbol and unit
("mass m / kg", "time t / s"); (2) else a letter that, with the rest, forms a
unit measuring the quantity starts the unit ("speed m / s" is speed in
\pu{m/s}, no symbol); (3) else the only reading that forms (a letter and a
unit, or the longer unit) is taken; (4) else an italic letter is a symbol;
(5) else the printed string is kept whole as `title`, with no quantity, symbol
or unit, so it is never lost. A lone letter before a unit ("t / s") is a
symbol. "in" is plain English too, so that form needs a unit the table says
measures the quantity ("number of people in group A" is no title). Words
alone are a unitless title ("Cumulative frequency", "Percentage") when no
stack reads with a unit: on bar charts and histograms anywhere in the caption
area, on other charts centred on their axis (within a quarter of its
length). A single letter or a lone symbol is a point label, never a caption
("C" is not \pu{C}). A letter alone just past a numeric axis's end, level
with it (right of the x axis; above or beside the top of the y axis), or run
into the last x tick label ("300 v"), is that axis's `symbol` when the title
gives none; `layout.axes[key].symbol_at:"end"` records that it is printed
there, not in the title. `layout.axes[key].title_form` is `bracket` or `in`
when the title is so printed (absent for "/"). Runs before `written_chart` 5
stored a histogram's end letter as `variable`; readers take it as the
x symbol. Number lines keep `variable` (below).
`major_pt` is the spacing of the heaviest gridlines, which need not be the
label step; `major_at` (page points, one heavy line per axis) is present only
when those lines are off the first tick's lattice. Where the
paper is ruled in three weights, `medium_pt` and `medium_at` (`written_chart`
30) say the same of the lines between the finest and the heaviest, as wide as
`widths.medium`; the heaviest lines stand on that lattice too and are drawn
over it. A way without such lines has 0, and both are absent when the paper
has none. `extent` (`written_chart` 31) is the box the gridlines fill, present
where an axis runs on more than a point past them, as to its arrowhead.
`minor_at` (`written_chart` 33) is a page point the gridlines pass through,
present when they stand between the x axis's numbers, as beside bars.
A letter, number or part of π under or beside a sketch's axis (`mcq_chart` 51)
is an annotation at that place on it; `layout.annotations[key].tick` is the
short stroke printed there, as its two ends.
Where only the lines one way are heavy, the other way's `major_pt` is 0
(`written_chart` 21), and `layout.grid.dash` (`{"minor":[2,1],"major":[6,3]}`)
is a dashed class's printed pattern in points.
A grid that stands on no even lattice (lines at the sides of bars) is kept line
by line in `layout.grid.lines` (`written_chart` 42), for the uneven way.
`layout.series[key].straight` (`chart_series` 48) lists the points of a part
curve from which it runs straight to the next, and `smooth` marks a curve whose
tight bends were followed closely, so it is drawn through its points as they
are. Words on or around the plot that name no line or place are annotations
with `role:"note"`, or `role:"title"` when centred over it; `lines` keeps those
printed over several. An arrow under the plot may have both ends in `heads`.
**Dashes, arrowheads, digit groups** (`written_chart` 8, optional additions,
so `chart` stays at version 1): `layout.grid.dashed` is `{"minor":true}`,
`{"major":true}` or both when every gridline of that class is printed dashed
or dotted (a dash pattern, or pieces standing apart; pieces that touch are a
solid line drawn in parts); the heaviest lines are major and the rest minor,
and with one weight every line is both. Lines of a middle weight, where
recorded, are `medium` too. A class with solid and dashed lines
records nothing. A sketch, or a graph with numbers on one axis only, records its
grid too (`written_chart` 37): along an axis with no numbers the lines are placed
from the other axis. `layout.axes[key].arrows` lists the ends of a 2D axis that
carry a printed arrowhead, as on number lines: `min` is the left (x) or bottom
(y) end, `max` the right or top. An arrowhead is a small filled triangle or
dart (its back straight or curved) straddling the axis line, its tip a sharp
corner on the line at the end or up to 12 pt past it. The tip is not
recorded: the axis stroke runs about a third into the head, so the tip lies
about two thirds of the head's length past the recorded `line` end (5.7 pt
for Cambridge's 9.1 pt head; 4.3 to 6.9 pt measured), and renderers draw it
there. Open "V" arrowheads are not recorded. Tick labels may group digits in
threes ("10 000", "25 000 000") when each space is set narrow (a span of its
own narrower than half a digit); `label` keeps the printed string and `value`
the number. A run of tick labels set as one label ("0 1 2 3", "100 200 300")
has wide gaps and is never read as one number.
Labels link by `element_key` (`tick_label`, `axis_caption`, else `label`).
Source position 0 is the figure, position 1 the plot rectangle, and position
2 onwards each series' marks, in series order.
Written series come from `webui/whiskers/chart-series.js` (`chart_series`):
ink inside the plot that the axes did not use, read through the printed
ticks. Pairs of short crossing strokes are `cross` or `plus` markers and small
closed round paths `circle` (stroked) or `dot` (filled); three or more of one
style make a `points` series. Open strokes inside the plot make `line` series,
or `curve` when drawn with Béziers or as a dense polyline (sampled, at most
about 120 points). Values are rounded to a tenth of the finest gridline step
when that is 1, 2 or 5 times a power of ten, otherwise to that power of ten
(three significant figures on log axes). Not data: axes, ticks, recognised and
unrecognised gridlines (three or more full-span strokes), arrowheads at axis
ends (never a round mark drawn with curves alone, which is a plotted dot or
circle), white label masks, dashed lines (a dash pattern, a run of three or
more short collinear dashes, or the short caps drawn apart at a dashed
stroke's ends: `chart_series` 5; they stay unread, so the chart is partial,
but never count as lines), and leader lines (one straight stroke
from beside a loose label, or ending at a written_artwork leader anchor; the
label may name a point, below). A label names a series only
when two or more lines are drawn and it sits at the end of exactly one. An
empty grid gives no series. A raster image over the plot, marker glyphs (text
"×", "+"), more than six open lines (pieces of one line, listed in either
order, join end to end first), or any other ink left over gives an
`unrepresented` entry instead of a guess, and keeps the chart `partial`. On
multiple-choice graphs, ink drawn from outside the figure that reaches into
the plot (a stroke across several option graphs) is not read and gives
`outside_ink` (`mcq_chart` 8), as on MCQ flow graphs. A
chart is `complete` only when every mark is read, both axes are captioned
(a kept `title` counts; an end symbol alone does not), every label is linked and any printed grid is recorded. AI and human series
are later.

**Error bars** (`chart_series` 6). Optional additions, so `chart` stays at
version 1:
```json
{"series":[{"key":"s1","kind":"points","marker":"dot","points":[[0.5,12],[1,32]],
            "errors":[[10,14],null],"read_from":"plotted"}],
 "layout":{"series":{"s1":{"width":0.5,"marker_pt":3.4,"error_cap_pt":5.1,"error_width":0.5}}}}
```
`errors` runs parallel to `points`: `[low, high]` in y data values (rounded
as points are), `null` for a point with no bar. A half bar printed on one
side only has `null` on the unprinted side (`[null, 32]`). `layout.series`
keeps the cap length in page points (`error_cap_pt`) and the bars' stroke
width when it differs from the series' (`error_width`). Read on point series
only: an upright stroke at a marker's x (within 0.5 pt) through the marker's
centre, with one horizontal cap centred on each end (within 0.5 pt), both of
one length (within 0.5 pt, at most 12 pt); or a half bar, one end inside the
marker (within its radius of the centre) and uncapped, the other capped. A
bar is kept only when exactly one plotted marker lies on it and every stroke
of its paths belongs to a kept bar; strokes printed twice over count once.
Uncapped bars and level whiskers on points stay unread
(`unread_marks`). A cap may be printed as a filled rectangle at most 1.5 pt
thick and at least 3 pt long, read as a stroke along its middle
(`chart_series` 13). A dot drawn as a fill and an outline of one paint, two
paths over each other, is one `dot` marker (it was a `circle` and a `dot`
series before `chart_series` 6). A round fill and an outline of different
paints over each other (same box within 0.3 pt, paired one to one) are one
`dot` keeping the fill's paint as `layout.series[key].fill`, as squares do
(`chart_series` 13, `mcq_chart` 21); dots of different fills are different
series, and a fill or outline with more than one partner stays as printed.

**Keys of points and lines** (`chart_series` 16, `mcq_chart` 26). Two or more
one-line names, each with its sample just left of it (a point marker, a short
level line, or both), samples and names each standing under each other, are a
key. A row names the point series of its marker's style, and the line through
those points, else the only line drawn as its sample is (whole or dashed);
both series take the name as `label`. The `series_label` link goes to the
point series when there is one. `layout.legend.entries[key]` is that series'
own sample box: the marker's, or the level line's. If any row matches no
series, or one whose marker style several series share, the samples stay unread and are never drawn as data. `marker` may
also be `diamond`. Words set level just beside one marker, inside the plot,
are an annotation of that point ("egg cell bursts").

**Marker shapes** (`chart_series` 17, `mcq_chart` 27). A `dot` or `circle` is
round: every point of its outline lies on its box's ellipse (within 15%). A
`cross` or `plus` may be printed as a filled outline, such as the letter "x"
turned into a shape; `layout.series[key].width` is then its arms' thickness.

**Lines, names and grids** (`written_chart` 17, `chart_series` 18,
`mcq_chart` 28). A grid of level rules only has 0 for its upright spacing in
`layout.grid.minor_pt` and `major_pt`. Lines of several series drawn in one
stroke are cut at the markers where they turn back along x. Names in words
printed beside lines, as many as the unnamed lines and each clearly nearest one
of them, are series labels, also of the points on that line; so are a single
line's own equation ("y = f(x)", an equation block the figure then owns) and
words at the end of a level line across the plot ("baseline"). Capital letters
at the corners and ends of straight lines are annotations when each has one
corner to itself. One or two dots with letters beside them, on a line, are a
points series. An end label with no tick mark is placed by the marked ones.

**Places on a sketch's axes** (`written_chart` 25, `mcq_chart` 42,
`chart-axes.js` `placeNames`). A number or name beside a sketch's axis where a
dashed guide or plotted line meets it (P1, 950, Qe) names that place and gives
no scale; three or more numbers on one even scale remain a scale. Option letters
printed on the graph itself become its labels only when every letter is read.

**Marks and names on a sketch graph** (`mcq_chart` 29, `mcq-chart.js`
`sketchMarks` and `sketchLabels`). Strokes that are no plotted line are kept
apart from `series`:
```json
{"marks":[{"key":"mark:1","kind":"arrow","points":[[0.32,0.24],[0.32,0.91]],"heads":["end"],"label":"activation energy"},
          {"key":"mark:2","kind":"guide","points":[[0,0.46],[0.33,0.46],[0.33,0]],"label":"P₁"}],
 "layout":{"marks":{"mark:1":{"width":1,"label":[x0,y0,x1,y1]},"mark:2":{"width":0.5,"dashed":true}}}}
```
`points` are axis fractions as for `series`. An `arrow` is a straight stroke
ending in a filled head at one end or both (`heads`: `start`, `end`), never an
axis's own. A `guide` marks a level or a place: a level or upright line, dashed
(`dashed`: true or `"dotted"`) or thinner than two thirds of the axes and
starting on one of them, its solid end caps and corners joined to it.
`label` is the printed name, its block linked with the role `mark_label` and
the mark's key. An arrow that stands at the right end of the x axis is a second y
axis (`axis: true`), its `label` the text printed beside it (`mcq_chart` 41).
A label is given to what it names only when each is the other's
clear nearest: the origin "O", a dot, the crossing of two lines, a level
("reactants"), a place on the x axis ("X"), points along one line (A to D) and
a title over the plot become `annotations` (a title has `role:"title"` and no
`at`); a name at a line's end or beside it is the series' `label`. A label left
over makes the chart `partial` (`unread_labels`). A line that runs left to
right keeps its points when its shape cannot be said in words, without `shape`.

Since `mcq_chart` 36 one label may name several marks or lines ("Q₁ Q₂" under two
guides): each gets its own name, and the label's block is linked once for each;
a line's place in it is `layout.series[key].label`.
An annotation may have `role:"note"` ("NOT TO SCALE", no `at`) or `role:"area"`
(a letter between the lines, `at` its own place). Words with a leader are an
annotation at the leader's tip, with `layout.annotations[key].leader`.
Since `mcq_chart` 37 a name printed over several lines keeps them in
`layout.annotations[key].lines` or `layout.marks[key].lines`
(`[{"text":…,"box":[…]}]`), and Native draws each where it is printed.
A sketch's straight line may run below the x axis (a marginal revenue line),
its end a negative fraction, and a long sloping dashed line from an axis is a
line (`chart_series` 26).
Since `chart_series` 28 the arc of a printed angle ("45°") is a mark of kind
`arc`, with several `points` and no label, on sketches and on graphs with
scales; the angle itself is an annotation. Since `mcq_chart` 39 an annotation
may also stand at a line's foot on the x axis ("Y₁" under LRAS₁), at the far end
of a line that has another name, or at a guide's end or crossing.

Since `chart_series` 29 a number printed on a bar or over a point is an
annotation with `role:"value"`, and the bar's or point's value is that number.
Years or numbers under groups of bars, or under stacked bars, are the
`categories` of a bar chart, not a scale. A key printed over the chart belongs
to it (`legend`), and so does its text.
Since `chart_series` 35 a key of points and lines that the layout set apart as a
small figure, in the chart or within 40 pt of it, is the chart's too when its
rows name every sample's series; that figure is no block of its own then. An
arrow under the x axis from words to the value it points at is a mark of kind
`arrow` with its `label`, on charts with scales; `layout.marks[key].head` is its
printed head as `[length, half width]`.
Since `chart_series` 36 a photo the layout put in one figure with a graph is a
figure of its own, and a key's row names every piece of a line drawn in pieces:
several series then have one `label`. Since `mcq_chart` 48 a bracket over a
stretch of a sketch is a mark of kind `bracket`, its `points` the whole outline
with both end strokes, its `label` the name printed at it.
Since `mcq_chart` 66 a large circle drawn on a sketch's axes is a mark of kind
`circle`, its `points` the closed outline in axis fractions.
Since `chart_series` 37 periods named in a row over the graph are marks of kind
`band`, and a low bar drawn over a stretch of the x axis is one of kind `stretch`;
`points` are two opposite corners and `label` the name. A stretch keeps its
printed `pattern` in `layout.marks[key]`. An arrow from it has no label; one with
an open head has `open`.
Since `chart_series` 38 one or two plotted crosses are a series too, and a dot
with a name on a grid with lettered axes is a point with an annotation; so are
points numbered 1, 2, 3. A name inside a histogram's bar is an annotation with
`role:"area"`. A brace or bracket by a name is a mark of kind `bracket` on charts
with scales too. An arrow of kind `arrow` may point down from words above the graph.
A key tells dashed lines apart by their printed dashes.

A graph with scales has guides too (`chart_series` 24): level or upright dashed
lines from an axis to a line, a plotted point, another guide or the plot's far
edge, such as those that show where a speed–time graph bends. Their `points`
are data values, `layout.marks[key].points` the page points Native draws, and
they have no label. Three or more right across the plot at printed numbers are
a grid, not guides, and stay unread.
Since `chart_series` 27 the solid sides of a plot's frame are guides too (without
`dashed`), and letters between the lines of such a graph ("X", "area Z" on a
Lorenz diagram) are annotations with `role:"area"`, as on a sketch.
Native draws marks at their printed width and dashes with each name where it is
printed; Live draws the same marks and names over its lines.

**Population pyramids** (`pyramid_reading` 1, `webui/whiskers/pyramid.js`).
`kind:"pyramid"`, one chart for each pyramid, found from its bars and ages,
since many papers print no axes. `axis:y` is categorical, the ages from the
youngest up; `axis:x` is linear and never negative, counting out from 0 on both
sides. Two `bars` series have `side:"left"|"right"` and the printed name; an age
with no bar has no entry. Values printed at the bars are kept as they are. A
printed heading is `title`, and ages named beside a brace or between ruled lines
are `bands`:

```json
{"v":1,"kind":"pyramid","title":"country 1",
 "axes":[{"key":"axis:x","orientation":"x","scale":"linear","quantity":"percentage","ticks":[…]},
         {"key":"axis:y","orientation":"y","scale":"categorical","quantity":"age (years)","categories":[…]}],
 "series":[{"key":"series:left","kind":"bars","side":"left","label":"male","bars":[{"category":"0–4","value":2.2}]}],
 "bands":[{"key":"band:0","label":"young dependent","from":"0–4","to":"15–19"}],
 "layout":{"axes":{"axis:x":{"left":[…],"right":[…],"per_pt":19.6},
                   "axis:y":{"bases":[155.4,189.7],"categories":[…],"labels_at":"centre|left|right"}}}}
```

`left` and `right` are where each tick stands on that side. The figure takes
ages, names and amounts printed past its edge, and a pyramid the layout cut into
a male and a female figure is joined. No pyramid is read when a row has no age
or the two scales disagree. Live plots the left side below 0 and shows every
amount without a sign.

**Turned writing** (`written_typography` 2, `mcq_typography` 2). A label's
`source_spans` keep `text_matrix` (y up) where the writing is not level. The
composed SVG and Native turn titles and names by it (`textTurn`,
webui/spatial.js). Labels saved without it are turned upwards when their box
is clearly a line on its side, and slanted names by `label_angle`.

**Printed positions** (`chart_series` 15, `mcq_chart` 25). Values are rounded
to what the axes can be read to, so a curve drawn through them is jagged.
`layout.series[key].points` keeps where each point is printed, in page points
parallel to `points` (`[x, y]`, two decimals), for point series, lines and
curves. Native and Live draw the line and Native its markers there, while each
position agrees with its value; read-outs always give the values. A chart
without them (saved earlier, or edited) is drawn from its values, a curve's
moved within their rounding to where it bends most evenly.

**Squares, triangles and bar error bars** (`chart_series` 7, `mcq_chart`
10). Optional additions, so `chart` stays at version 1. `marker` may be
`square` (a closed four-corner outline as wide as high) or `triangle` (three
corners, apex up over the middle of a level base); a fill and an outline over
each other, of any paints, are one marker, and the fill's paint is kept as
`layout.series[key].fill` (`#rrggbb`); the same shape printed twice over
itself is one marker. Where a read line has exactly one vertex inside a
marker's box, the point is that vertex; otherwise a square stands at its
centre, and a triangle at its box centre only when its centroid reads the
same value (printers use either), else it stays unread. Squares or triangles of different fills are different series. Error
bars are read on them as on dots. On a bar chart (`kind:"bar"`, upright,
unstacked bars) a capped upright stroke centred on a bar's top (within
0.5 pt) through that top, or a half bar from it, is that bar's error bar:
`errors` then runs parallel to `bars` in the value axis's units, with the
same `error_cap_pt` / `error_width` layout fields; the same ownership rules
apply. On horizontal unstacked bars (categories on y) the same whisker
turned a quarter, a level stroke through the middle of the bar's end with an
upright cap on each end, gives `errors` on the x axis (`chart_series` 13,
`mcq_chart` 21); native charts draw it level over the bars. Histograms and
stacked bars keep their whiskers unread (no printed example found). A fill
or stroke in a one-ink Black separation (`DeviceN`/`Separation` … `Black`)
has its tint as an amount of ink: tint 1 is black (read as white, and grey
tints inverted, before `chart_series` 13). Error-bar ends mark statistics
(SD, SE), not values set on the grid, so they are read at a tenth of the
axis resolution, a hundredth of the step (`chart_series` 13; points and bars
keep a tenth of the step). As a safety net, an error bar whose end would move
by more than a quarter of the point resolution, or has no value, stays
unread (`unread_marks`) and is not read as a line. A key's sample printed inside the plot (a marker with a one-line
label of three or more letters starting within three line heights right of
it on its line, and no marker of its kind that near) is not a point and
stays unread.

**Point labels** (`chart_series` 4) are chart annotations. Optional
additions, so `chart` stays at version 1:
```json
{"annotations":[{"key":"annotation:X","label_ref":"X","at":[5,12],"anchor":"se"}],
 "layout":{"annotations":{"annotation:X":{"label":[x0,y0,x1,y1],"leader":[[x,y],[x,y]]}}}}
```
A free label that is a letter followed by at most two letters, digits or
primes ("X", "P1") names a point when exactly one leader runs from beside it
to a point inside the plot (`at`, that end in data coordinates, rounded as
series values are), or, with no leader near it, when it is set beside
exactly one plotted marker (within a line height) and no other free label is
as near that marker. `label_ref` is the printed label, `anchor` where the
label sits as seen from the point (`n`, `ne`, `e`, …), and the label links
with role `annotation` by `key` (`annotation:X`). `layout` keeps the label's
printed box and the leader's ends in page points. Peep never adds a label:
any other loose label stays a plain `label` and keeps the chart partial. A
point label is never an axis title (the single-letter rule above). Not read
on bar charts or number lines.

**Number lines** (`written_chart` 3, `chart_series` 2) are charts with
`kind:"number_line"` and one `axes` entry. Optional additions, so `chart` stays
at version 1:
```json
{"v":1,"kind":"number_line",
 "axes":[{"key":"axis:x","orientation":"x","variable":"x","scale":"linear",
          "min":-6,"max":6.5,"major":1,"minor":0.5,"ticks":[…]}],
 "series":[{"key":"s1","kind":"interval","from":-3,"to":4,"closed":[false,true],"read_from":"plotted"},
           {"key":"s2","kind":"interval","from":-1,"to":null,"closed":[false,null],"extends":"max","read_from":"plotted"},
           {"key":"s3","kind":"points","marker":"circle","points":[[2]],"read_from":"plotted"}],
 "layout":{"page":5,"plot":[x0,y0,x1,y1],
           "axes":{"axis:x":{"line":[[x,y],[x,y]],"ticks":[positions],"tick_pt":[above,below],
                             "minor_ticks":[positions],"minor_tick_pt":[above,below],
                             "arrows":["min","max"],"dashed":true,"width":1}},
           "series":{"s1":{"box":[x0,y0,x1,y1],"width":1,"marker_pt":11.3}},"aspect":19.8}}
```
`variable` is the letter printed past the arrow (`x`, `n`); it links as the
`axis_caption`. An `interval` runs from `from` to `to`; `closed` says per end
whether the circle is filled (closed, ≤) or open (<); a ray has `null` for its
unbounded end and `extends` toward it (`min` or `max`). Circles not on a
stroke are `points` with one value each (`circle` open, `dot` closed). The plot
is the band above the line, where the marks are; `plot[3]` is the line. Peep
reads a number line only when 2D axes are not found and there is exactly one
horizontal line with: an arrowhead at one end or both, three or more numeric
labels under it in an increasing arithmetic progression (a minus may be an en
dash, with a space), a tick at every label, any other ticks on one finer
lattice (`minor`), no long vertical stroke meeting it and no parallel line of
the same extent (a ruler's other edge). Two labelled ticks are not a scale and
give nothing, except on a schematic line (below). Marks are read only on a printed tick or minor tick (within
1.5 pt); a circle elsewhere, a stroke ending at neither a circle nor an
arrowhead, or any other ink is `unread_marks`. A number line with no marks is
also a `response` (`form:"number_line"`, `expects:"drawing"`) on the same
figure block, where the student draws; the serialiser gives the figure a
`response`.
**Box plots** (`written_chart` 49, `chart_series` 58) are number lines under a ruled grid.
The line then needs no arrowhead; `grid` and `layout.grid` (`extent`, `widths`, `lines`: each
line `[at, from, to, width]`) are as on any chart, `minor` is the step of the grid's uprights, and words
under the line are its `title` (`layout.axes["axis:x"].title_box`, `title_lines`). A box is
`{"kind":"box","min":6,"q1":8.2,"median":9.3,"q3":11.6,"max":13,"label":"Penguins"}`: `label` is
the name printed beside it (link `series_label`), `layout.series[key].box` runs from whisker end to
whisker end, and `cap_pt` is the height of the end strokes (0 for none). A grid with no box is
blank, for the student to draw on.
On a chart with names on its x axis, upright boxes are read the same way, one series each, with the
`category` it stands over in place of `label`; a mark past a whisker is a `points` series.

**Schematic number lines** (`written_chart` 6, `chart_series` 4,
`written_artwork` 10): a line with arrowheads whose only numeric labels are
an inequality's two end values, each under the only two ticks on the line
with a circle set above each tick (0580_s21_qp_43 Q7(a), 0580_w22_qp_41
Q3(a)), is read with `"schematic":true` on its axis in place of `scale`,
`min`, `max`, `major` and `minor`: no scale is implied, and the two ticks
take their values from their labels. Marks read only on those ticks (within
1.5 pt). Renderers draw it as printed. `written_artwork` owns two numbers
under a wide flat figure only when its variable letter is past the right
end. All other number-line rules are unchanged.

**Bar charts and histograms** (`written_artwork` 8, `written_chart` 4,
`chart_series` 3). Optional additions, so `chart` stays at version 1:
```json
{"v":1,"kind":"bar",
 "axes":[{"key":"axis:x","orientation":"x","quantity":"Month","scale":"categorical",
          "categories":[{"key":"category:x:Jan","label":"Jan"},{"key":"category:x:Feb","label":"Feb"}]},
         {"key":"axis:y","orientation":"y","quantity":"Percentage of sales","scale":"linear","min":0,"max":100,…}],
 "series":[{"key":"s1","kind":"bars","bars":[{"category":"Jan","value":44}],"label":"Sales on website","read_from":"plotted"},
           {"key":"s2","kind":"bars","bars":[{"category":"Jan","value":100,"from":44}],"label":"Sales in shops","read_from":"plotted"}],
 "legend":{"key":"legend","title":"Key:"},
 "layout":{"axes":{"axis:x":{"line":[…],"categories":[positions]}},
           "series":{"s1":{"box":[…],"width":1,"fill":"#b2b2b2","bars":[[x0,x1]]}},
           "legend":{"entries":{"s1":[x0,y0,x1,y1]},"title":[x0,y0,x1,y1]}}}
```
A histogram has two numeric axes and `kind:"histogram"`; its series' `bars`
are `{"from":120,"to":160,"height":0.2}` in axis values (on a sketch, whose
`kind` stays `sketch`, in axis fractions). Peep sets `kind` to
`bar` or `histogram` only when it reads bars. A categorical axis (`scale:
"categorical"`, either orientation; on y the bars are horizontal) has no
min, max or ticks: its `categories` are keyed by printed label
(`category:x:Jan`), link as `tick_label`, and lie in `layout` at their
centres. Category labels are two or more non-numeric labels under the x
axis (lines under one another join only when touching) or left of the y
axis, evenly spaced (within a third of the smallest step), unique, with a
numeric scale on the other axis that shares only the corner label. A bar
is a straight-sided four-corner outline or fill whose base lies on the
axis (within 1.5 pt); shapes with one cross extent are one column, cut by
rules across it and by shape ends into stacked parts, each painted with
the last fill covering it (`fill`, `#rrggbb`, absent when unfilled). Parts
sort into one series per paint; a stacked part keeps its base as `from`. On a
bar chart each column must centre within half a step of one category and
one paint appears once per category; a histogram needs two or more
unstacked columns. Anything else leaves the bars unread (`unread_marks`).
Since `chart_series` 22 one column alone is read on axes that name quantities
(a histogram the candidate completes). Bars of one width on a numeric x axis,
each centred on a tick with neither side on one, stand for single numbers:
the chart is `kind:"bar"` and each bar adds that number as `at` beside `from`
and `to` (`{"at":0,"from":-0.2,"to":0.2,"height":5}`); renderers name the bar
by `at` when given. Bars lying along a numeric y axis (`chart_series` 52) name
it in `category_axis:"axis:y"`: `from`, `to` and `at` are then on y and `height`
on x. On a scale that runs below 0 whose bars stand on its 0, every bar has
`from`, and one below 0 a negative `value`. Small boxes inside a categorical plot that stand on
nothing are the samples of its key when the key names them, and otherwise
stay unread. Low empty boxes hanging under a categorical x axis only mark
where names go and are no part of the chart.
Bars filled with hatching or dots (`chart_series` 33, written charts) have
`layout.series[key].pattern` in place of `fill`: `lines`, each
`{turn, step, at}` (degrees clockwise from level on the page, pt between lines, a point
of one of them), with `width`; or `dots` (their places in a `cell` of
`[width, height]` that repeats from `at`) with `size`. The key's samples are
matched by pattern. Hatching printed as upright pictures of stripes is read from
their pixels. `assumed: true` says the pictures were small and turned: the slope is
read, the spacing and width are not.
A bar printed with its sides and no end is for the candidate to finish: it is a
`marks` entry of `kind:"unfinished_bar"` (one for each side when they are lines
of their own), drawn as printed, and no value of a series. An error bar printed with no point on it is a mark of `kind:"error_bar"`
(`chart_series` 34), a key's sample with one has its two ends in
`layout.legend.bars[key]`, and a set of triangles has `rise_pt`, how far apex and
base stand from the point. A level arrow under the names of the x axis is a
mark of `kind:"arrow"` (`chart_series` 40); its place is `layout.marks[key].points`.
A line's `dash` (and `stagger`, every second line half a dash on) and marks drawn as a
`cross` are kept. `grid_through` says the gridlines show across a bar without a tint, and
`layout.legend.under` that a key's names stand under their swatches.

**A second y axis** (`written_chart` 34) is an axis `axis:y2` with `side:"right"` and
its own `title`, `min`, `max` and `major`; `layout.axes["axis:y2"]` has its `line`,
`ticks` and any `minor_ticks`. It may reach only part way up. A series read on it has
`axis:"axis:y2"` and its values are on that scale; a series with no `axis` is on the
left one. The words that a series and one title share tell which. Where they do not
and both scales agree, no series has `axis`; where the scales differ, the chart is
partial with `unread_axis`. These charts have no Live view.
A shaded area that stands on the x axis and has a square of its tint in the key is
also a series of `kind:"area"` (`chart_series` 41): its `points` are the upper edge
from left to right, `shapes` the keys of the fills drawn for it, and
`layout.series[key].fill` its tint. Dots printed along a line are its
`layout.series[key].beads` (`size`, and `at`, each dot's place on the page);
`layout.legend.beads[key]` are those on its sample. They mark the line and are no
plotted points. Charts with an area have no Live view.
Bands stacked across the plot (`chart_series` 46) are one area each, from the bottom up:
`points` is a band's upper edge and `base` its lower one, so its own amount is their
difference. A patterned band has `pattern` (as a bar's) in place of `fill`, in
`layout.series` and `layout.shapes`.
A y axis broken near its foot by a zigzag (`chart_series` 42) has `break`: the `label`
and `value` printed under it, usually 0. The axis's `ticks`, `min` and scale are
those above the break; no value lies in it. `layout.axes[key].break` has the
zigzag's `points`, `at`, the height of the number under it, and `torn`, the
gridlines printed shifted there (drawn straight). These charts have no Live view.
Names of the x axis printed in sets with places left out between them have
`sets` on the axis, each `{key, label, from, to}` (indices into `categories`), with
their boxes in `layout.axes["axis:x"].sets`; a name printed in two sets has `:2` at
the end of its second key. `label_start` is how far below the axis upright names of
unlike lengths all begin, and `category_ticks` the tick marks at the names.
Lines hung under the x axis between its names are `layout.axes["axis:x"].dividers`,
each `[x, top, foot]`.
An x scale printed a second time along the top has `layout.axes["axis:x"].repeated`
(`ticks` the length of its marks, `labels` the height of its numbers, `title` the box of
its title); its blocks link to the same ticks. Number axes may have `label_angle` too.
`layout.axes["axis:y"].undrawn: true` (`written_chart` 49) marks a y axis the paper does not draw:
only its numbers stand at the left ends of the level lines.
`layout.axes["axis:x"].braces` are the boxes of the braces printed between the names of each set and its title.
`layout.axes["axis:x"].names_top` (`written_chart` 49) is where the names of the bars start when they stand
under the plot instead of at the axis, because some bars reach below it.
A category with an empty `label` (`written_chart` 50) is a bar the paper leaves unnamed between named ones.
A break with only `at` is a lowest number printed off the even scale, with no zigzag.
A word beside the y axis with an arrow to a place on it is a mark of kind `arrow`.

One label left alone over the middle of the plot is the chart's title,
an annotation with `role:"title"`.
Category labels may be class intervals or bounds in place of words
(`written_chart` 11: "20.0–20.9", "≥ 30", "40+"; a single number never is)
and may be set at a slant, measured then by font size, not by box. Names
printed at one slant record `layout.axes[key].label_angle` (degrees,
clockwise in page space, so rising text is negative, e.g. `-45`) and
`label_offset` (pt from the axis to their centres); renderers turn each name
about its centre there (`categories` positions are those centres) and set the
x title below them. Interval categories are still categories: a class
interval chart with no numeric x scale is `kind:"bar"` (IB Biology M25 P1B
TZ1 SL Q2).
**Lines over a categorical axis** (`chart_series` 9). Optional additions, so
`chart` stays at version 1:
```json
{"key":"s2","kind":"curve","category_axis":"axis:x","points":[[-0.75,0.8],[2.35,5.2],[7.24,0]],"read_from":"plotted"}
```
A `line` or `curve` series on a chart with a categorical axis names that axis
in `category_axis`; its points keep axis order (`[x, y]`), and their
coordinate on that axis is a **category position**: 0 is the first
category's printed centre (`layout.axes[key].categories[0]`), 1 the next, and
so on, straight between neighbouring centres and extrapolated by the end step
before the first and after the last (−0.75 is three quarters of the first
step before the first centre), to two decimals. The other coordinate is read
on the numeric axis as usual. Renderers map positions back to the printed
centres the same way. A line or curve over the bars (a fitted curve over a
histogram of class intervals, a temperature line over monthly rainfall) is
read by the ordinary line rules (an open stroke inside the plot, undashed or a dashed curve,
not a leader, a bar outline or a gridline) and counts only when it reaches
across two or more category centres and is not level (it moves more than
1 pt along the value axis). Bar outlines, stacked-bar rules, error bars,
key samples, hatching and gridlines painted over bars (`grid.over_bars`)
stay unread, as do markers on such a chart, so the chart stays partial. The
value axis is the chart's other axis; a second value axis is not read yet.
The key (`legend`) is read when it lies in the chart's own figure
block: each swatch (a small bar shape outside the plot, white counting as
unfilled) matches exactly one series by paint and has exactly one free
label just right of it, level with it ("= " dropped), which becomes the
series `label` (`series_label` link); a lone "Key:" label is the `title`
(`legend` link). Failing that (`chart_series` 4), a key printed as
separate small figures is read by the same rules (0580_s25_qp_33 Q12): one
small figure (at most 40 pt, owning no labels, within 80 pt of the chart)
per bar series, each holding one swatch whose paint matches its series
exactly, and the part's free text level with them giving the names and
title. `layout.legend.separate:true` records it; the page's own blocks show
that key, so renderers do not draw it again. Anything short of an exact
match leaves the series unlabelled.
**Paint order** (`chart_series` 4): `layout.grid.over_bars:true` when every
recorded gridline is painted after every filled bar (0580_w23_qp_31 Q3(a),
0580_s25_qp_33 Q12, 0580_m25_qp_22 Q11), so the gridlines show across filled
bars; absent, filled bars hide them. Unfilled bars always hide the grid (it
is printed broken there). A blank bar chart or histogram grid keeps its axes and no
series. On these charts a caption may be a quantity without a unit
("Frequency density", "Number of students"), and a bracketed word is a unit
("Time (seconds)" → `\text{seconds}`). A histogram's lone letter past the
x axis end ("v", or "300 v" with the last tick label) is its x `symbol`
(`variable` before `written_chart` 5).
Gridlines that bars hide are on the minor lattice with gaps (dashes of grid
weight count). **Axes past the margin** (`written_artwork` 10): a long
horizontal stroke ending in a small filled arrowhead may run up to 562 pt,
past the 554 pt artwork margin (the histogram 0580_s23_qp_41 Q5(b), called
Q6(b) in earlier notes); other artwork keeps the margin. `written_artwork` 8 owns, for any figure, a row of three or
more short evenly spaced labels under it and its one caption, a caption left
of an owned numeric scale, and the short labels of a key inside it.

**Circuits: netlist.** Format `netlist.electric`:
```json
{"v":1,
 "components":[{"key":"B1","type":"cell","value":"\\pu{1.5 V}","terminals":{"+":"n1","-":"n0"}},
               {"key":"S1","type":"switch","state":"closed","terminals":{"a":"n1","b":"n2"}},
               {"key":"L1","type":"lamp","label":"L","terminals":{"a":"n2","b":"n3"}},
               {"key":"A1","type":"ammeter","terminals":{"+":"n2","-":"n3"}},
               {"key":"R1","type":"resistor","value":"\\pu{10 Ω}","terminals":{"a":"n3","b":"n0"}}],
 "layout":{"positions":{"B1":[40,10,0]},"style":"iec"}}
```
`type` comes from a fixed list based on the IEC 60617 school symbol set: cell,
battery, power_supply (ac or dc), switch, push_switch, two_way_switch, lamp,
resistor, variable_resistor, potentiometer, fuse, ammeter, voltmeter,
galvanometer, ohmmeter, diode, led, ldr, thermistor, capacitor, inductor, motor,
generator, bell, buzzer, loudspeaker, microphone, relay, transformer, heater,
earth, junction. Polarity is carried by named terminals. Switch state is a field.
Labels and values printed beside components are `native_link`s with role
`label` or `value` to the component's key. The layout hint (position and
orientation) lets a native drawing keep the paper's arrangement.
**Validator:** finds ammeters in parallel, voltmeters in series, a short across a
source, an open loop, reversed diodes, and each component's series or parallel
grouping. These are validity findings. A diagram that breaks them on purpose gets
`deliberate_error` or `distractor` intent, never a corrected netlist.
**Inline symbols** in prose and tables ("the lamp ⊗ …") become a span
`native_object` with format `symbol` and value `{"v":1,"type":"lamp"}`, placed
over a U+FFFC character in `plain_text`. That gives the bank the inline-figure
construct it lacks today (0654_s16_qp_11 Q15). **Rendering:** draw our own SVG
symbols following the conventions, not copied from the IEC database's artwork.
There is no permissive browser library that lays out schematics; Falstad
CircuitJS is GPL-2.0 and should not be bundled. Until the renderer exists, the
Native view shows the Paper picture.

*As implemented (`netlist.electric` v1, `webui/whiskers/circuit.js`, written
and MCQ figures, 2026-12-24).* Learned from the 0625 papers of 2024 and 2025
(D12); other boards' symbols are variants to add. Keys are `component:n`,
`net:n`, `arrow:n` and `span:n`. Label text is never copied: a `native_link` has
role `symbol` (the letter in a meter), `label`, `value` or `polarity`; a label
that nothing claims has an empty element key. Beyond the list above:
- **Types** `terminal` (a printed connection point) and `resistance_wire` (the
  thick test wire of practical papers); `unknown` for a ring or box whose
  symbol is not recognised (a "G" ring stays unknown: generator or galvanometer).
- **Fields** `supply: "ac"|"dc"` on a power supply or motor, `cells` on a battery
  whose cells are all drawn, `potentiometer` with a third terminal `slider`.
  Diodes and LEDs use `anode` and `cathode`. A meter's two terminals are `a` and
  `b`; Cambridge prints no meter polarity.
- **`transformer`** (`circuit_reading` 3): two coils drawn as rows of close
  strokes on opposite limbs of a rectangular core. Terminals `1a`, `1b`, `2a`
  and `2b`: coil 1 is the left or top one, `a` its upper or left end. `coils`
  names the two (`coil:1`, `coil:2`), so a label can belong to one coil; which is
  the primary is said only by a printed label.
- **`open`**: nets whose wire ends with nothing beyond it (part of a circuit).
  **`gaps`** (`gap:n`, version 3): two nets whose wire ends face each other across
  a blank, left for the student; a gap is not an error, so the circuit can be
  `complete`. Blanks between separate symbols are no gaps.
  **`arrows`**: currents, by net; `layout.arrows` says where, since the branches
  of one net can carry different currents. **`spans`**: potential-difference
  arrows between two nets.
- **`layout`** holds the page, each component's box and pins, wires, junctions,
  arrows and spans; since `circuit_reading` 2 also a switch's `arm`, the slanted
  `mark` of a variable resistor or thermistor, the `light` arrows of an LDR or LED,
  and the `leaders` that join labels to symbols; since 3 a transformer's `window`
  and `coils`, and the two ends of each gap; since 4 `tips`, the printed
  arrowheads (`points`, the tip in the middle; `open` for one of two strokes),
  a sliding contact's `flex` and the line `under` a motor's letter.
- **Wrong symbols** (version 4): papers offer symbols that do not exist as wrong
  answers. Each known one has a type of its own with `nonstandard: true`
  (`light_emitting_resistor`), so it is never taken for a real component.
  `arrangement: "separate"` is a set of symbols to choose from, not a circuit.
- **Titles and notes**: a link of role `title` ("Circuit A") or `note` ("NOT TO
  SCALE") has no element: it belongs to the whole figure.
- **`partial`** with reasons `unknown_symbol`, `unconnected_component`,
  `shorted_component`, `loose_wire`, `unread_mark`, `outside_ink`, `picture` or `unlinked_label`.
- **Not read:** other coils, and transformers drawn with curved windings or in
  perspective (the figure stays a picture), relays, two-way switches, capacitors, bells, inline symbols. There is no
  validator yet.
- **Native** draws a complete circuit with our own symbols (`webui/native/circuit.js`,
  §8.3); a partial one keeps the Paper picture. **Live**
  (`webui/native/live-circuit.js`) makes its components selectable: the wires on
  each side, what they join, and what is in series or parallel, all from the
  netlist. No current is worked out and switches stay as printed.

**Logic circuits.** Format `netlist.logic`: gates (AND, OR, NOT, NAND, NOR, XOR,
XNOR) with input and output nets, named inputs and outputs, and
`layout.style: "ansi"|"iec"` for distinctive versus rectangular shapes.
**Validator:** computes the truth table and Boolean expression, then compares
them with a printed truth table or expression in the same question. A mismatch
is a validity finding; intent decides whether it is the point of the question.
High value for CS papers.

*As implemented (`netlist.logic` v1, `webui/whiskers/logic.js`, component
`logic_reading`, written and MCQ figures, 2026-12-24).* Learned from 0478 (2022 to
2025) and 9618 (2025), whose gates are the distinctive shapes with the output on
the right.
- **`gates`**: `key` (`gate:n`), `type` (`and`, `or`, `not`, `nand`, `nor`, `xor`,
  `xnor`), `inputs` (nets, top first) and `output`. A gate whose inputs the paper
  leaves to join has an empty list. **`inputs`** and **`outputs`**: the nets that
  enter and leave. One figure can hold several separate gates (a table of symbols).
- **Names** are never copied: a `native_link` with role `label` joins the printed
  text to a net or a gate. A letter beside a wire between gates names that net.
- **Nets**: wires join where ends meet, at a dot, or where one ends on another;
  wires that only cross, or hop, do not.
- **`layout`**: page, box, `style: "ansi"`, each gate's body box, `out`, `in`,
  `ring` (radius) and `behind` (the second line of an XOR), wires (a hop keeps its
  points), junctions, and `frames` (a rectangle round the circuit or its cell).
- **`partial`** with reasons `unconnected_gate`, `joined_outputs`, `loose_wire`,
  `unread_mark`, `outside_ink`, `picture` or `unlinked_label`. A figure where hardly
  any gate shape has wires in and out is not a logic circuit.
- **Not read:** rectangular (IEC) gates, gates turned another way, buffers.
- **Native** draws a complete circuit (`webui/native/logic.js`, §8.3). **Live**
  (`webui/native/live-logic.js`) makes each input a switch between 0 and 1, prints
  every wire's value, says what a chosen gate does, and lists the truth table and
  expression, all worked out from the netlist. A latch or a gate without inputs
  stays as in Native. There is no stored validator yet.

**Ray and force diagrams.** Format `optics`: optical elements (converging and
diverging lenses with principal focuses, plane and curved mirrors, prisms,
blocks), rays as polylines with interaction events (reflect or refract at an
element), normals and labelled angles. Format `forces`: a body, then forces with
application point, direction, `type` (weight, normal_contact, friction,
tension, drag, thrust, upthrust, magnetic, electric) and a magnitude quantity.
**Validators:** the law of reflection, refraction direction against the stated
media, rays through the focus, and the resultant force. Exams draw wrong rays on
purpose, so the same printed / validity / intent split applies. Later stage.

*As implemented (`forces` v1, `webui/whiskers/forces.js`, component `forces_reading`,
written and MCQ figures, 2026-12-26), as Cambridge IGCSE, AS & A Level Mechanics and IB
print them:* `forces` (`force:n`; `direction` in degrees anticlockwise from the right, as
drawn; `on` a body or point, `towards` when the arrow points at it, `at` its place along
a bar as a share of the length from the left end), `bodies` (`body:n`, `kind` `box`,
`bar`, `surface`, `shape` or `dot`), `pivots` (`on`, `at`), `points` (where arrows meet),
`distances` (arrows with two heads; `along` the bar from one share to another), `ticks`
(marks along a bar, `on`, `at`), `angles` (`between` two arrows or lines, `right`),
`axes` (dashed arrows, or named x or y), `lines` (`slope`, `dashed`) and
`not_to_scale`. The kind of a force is not named, and nothing is measured, balanced or
judged. Links: `force`, `angle`, `distance`, `tick`, `label`, `note`. `layout`: page, box
and the drawn lines of each, with `breaks` where a size is printed over one. `partial`
with reasons `unread_shape`, `unread_angle`, `unlinked_label`. Figures with curves
(cars, people), pictures, magnets, or arrows on squared paper are refused. Native only:
`webui/native/forces.js`; no Live view or validators yet.

*As implemented (`field` v1, `webui/whiskers/fields.js`, component `field_reading`,
written and MCQ figures, 2026-12-26), magnetic and electric fields as Cambridge IGCSE and
IB print them:* `sources` (`kind` `magnet` with `poles` by end, `plate` or `charge` with
its `sign`, `wire` seen end-on with its `current` `in` or `out`, `card` in perspective,
`block`, `circle` or `point`; `in_key` for a sign in the printed key), `lines` (`line:n`,
`shape` `straight`, `curved` or `loop`; `from` and `to` a source and its pole, `around`
and `turn` for a loop, `direction` or `slope` in degrees anticlockwise from the right,
`arrows` `none` or `both ways`, `dashed`), `compasses` (`direction` of the needle),
`places` (named positions; `on` and `end` for a letter at one end of a block, `name` only
when it is printed in one text with a pole) and
`leads` (the wire or thread a source hangs on). A line may also be a wire or a path: its
label says so. Wrong patterns are read as printed, and nothing is judged. Links: `pole`,
`sign`, `label`. `layout`: page, box and the drawn shape of each, and `guides` (leaders to
names). `partial` with reasons `unread_shape`, `unread_line`, `unlinked_label`. Coils,
motors, meters and apparatus are refused. Native only: `webui/native/fields.js`; no Live
view or validators yet.

*As implemented (`wave` v1, `webui/whiskers/waves.js`, component `wave_reading`, written
and MCQ figures, 2026-12-26), as Cambridge IGCSE and IB print them:* `fronts` (rows of
wavefronts: `count`, `shape` `straight`, `arc`, `circle` or `loop`, `slope`, the way arcs
`bulges`, `spacing` in hundredths of the picture's width, `uneven`, `dashed`), `waves`
(a wave drawn as a curve: `crests`, `troughs`, `uneven` heights), `arrows` (`direction`,
or `both_ways` for a distance; `across` a row and its `spaces`, or `of` a wave `from` one
feature `to` another: `crest n`, `trough n`, `crossing n`, or the levels `crest`, `trough`,
`rest`), `axes` (`rest level`, `upright`), `bodies` (`bar`, `area`, `shape`, `ring`),
`gaps` between bars, `lines` (boundaries; `hatched`), `angles`, `points` (`on` a wave `at`
a feature or a `height`), `places` (words and letters where they stand, `in` a body) and
`grid`. Which distance is a wavelength or an amplitude is not said, and nothing is judged.
Links: `label`. `layout`: page, box and the drawn lines of each, `guides` and `hatching`.
`partial` with reasons `unread_shape`, `unread_line`. Ropes, hands, boats, graphs with a
scale, tables, energy levels and spectra are refused. Native only: `webui/native/waves.js`;
no Live view or validators yet.

*Since 2026-12-27:* `wave_reading` 2 and `optics_reading` 5 read hatching printed as a
painted pattern (a hatched line, or a `mirror`; its side in `layout` `back`/`backs`), and a
body painted after the wavefronts has `over` in `layout` and is drawn over them.
`geometry_reading` 9 stores `layout.covers`: the white faces of an opaque solid (`points`)
and the lines each one `hides`, drawn first. `electron_reading` 3 owns the answer space for a
charge beside its brackets (`layout.spaces`). Labels over the lines of geometry, wave and ray
drawings keep an edge of paper round their letters.
Later that day: hatching printed as a pattern keeps its `depth`, `step`, `lean` (how far along
the line for each point away from it) and `width` (`layout.hatchings`, or `hatching` on a wave's
line), and the figure's box takes it in. Greys are kept in `layout.tones` (rays, guides, image
points) and `layout.grid.tones` (`minor`, `major`) of a chart. A line printed in round dots has
`dots`, the space between them. `layout.legend.marks` holds the places of a key's two markers.
`layout.legend.lines[key]` (`chart_series` 44) holds the lines of a key's name printed over
more than one; the series' `label` is the whole name.
A series named by the key printed beside another option's graph (`mcq_chart` 59) has
`label_from`, that option's letter; nothing is drawn for it, as nothing is printed there.
An x axis counted both ways from a 0 between its ends ("80 60 … 0 … 60 80") has
`mirrored: true` (`written_chart` 38): values left of the 0 are negative, tick labels stay as
printed. Words outside the plot whose one leader ends in it are an annotation there
(`chart_series` 45).

*Since `field_reading` 2:* bodies painted over field lines (`cover`), lines broken by white
strokes (`under`, `breaks`), names clear of lines (`clear`), and a name printed beside the
figure joins it.

*As implemented (`optics` v1, `webui/whiskers/optics.js`, component `optics_reading`,
written and MCQ figures, 2026-12-24), ray diagrams as Cambridge IGCSE prints them:*
`elements` (`element:n`, `kind` `surface`, `mirror` (hatched), `block` or `lens`, a
block's `shape`), `rays` (`ray:n`, one straight piece each: `from` and `to` a point,
`through` the elements it crosses without a bend, `undirected` with no arrow,
`unmarked` where the direction follows from the next ray), `points` (`point:n`, where
rays meet an element, `on`), `lines` (`normal`, `axis`, `plane`, `extension`,
`construction`, `distance`), `angles` (`between` two of these, `at` a point, `right`),
`arrows` (objects and images), `marks` (places on the axis) and `media` (`of` an element,
`where`). A ray that bends is two rays sharing a point; reflection or refraction is not
named, and nothing is measured, corrected or judged: wrong rays are drawn as printed.
Links: `label`, `angle`, `medium`, `note`, `response`. `layout`: page, box and the drawn
lines of each. `partial` with reasons `unread_line`, `unread_shape`, `unread_angle`,
`unlinked_label` or `picture`. Figures that name other apparatus (magnets, circuits,
waves, forces) are refused. Native only: `webui/native/optics.js`. No Live view (owner,
2026-12-24); no validators yet. Since `optics_reading` 2: `objects` (`object:n`, a
circle; `dashed` for an image), `ranges` (`range:n`, a name for what lies `between` two
rays, such as a spectrum), `grid` (graph paper, apart from the drawing), mirrors by
name or hatching (one element; `layout.backs` says which side is hatched), and dashed
rays behind a mirror as `extension` lines. Since 3: `layout.rules`, the table whose cells
hold the drawings, with links `option` (a row's letter) and `heading` (a column's words). Since 4: `layout.grid.bold`
and `mid` (`{x,y}`), the heavier lines of graph paper. Native hatches every straight mirror.
Since 8: `layout.fills` (`element:n` → `#rrggbb`), the printed paint of a block or lens,
and `layout.edges` (`element:n` → lines), the sides that are drawn where such a block has no outline.
Since 9: `layout.fine` (keys of rays printed thinner than the others) and `layout.fine_heads`
(the heads of thin lines; `layout.heads` has the rest).

**Labelled diagrams.** Format `labelled_figure`: the figure's named elements,
each with a key, an optional controlled-vocabulary `type` (apparatus: beaker,
burette, thermometer…; biology: stamen…) and an evidence region. Each label is a
`native_link` from a text block to an element key, with `anchor_x`/`anchor_y`
where the leader line touches. Where a label names no recognisable element, the
link targets the whole object and keeps only the anchor. That still records
"label B points here". This is the semantic layer missing from today's composite
figures. `figure_component` stays as the ownership record; `native_link` adds
the meaning. If unknown, the picture keeps its labels.

**Tables.** *Exists in part.* `payload_json.cells` and `header_rows` stay as the
printed grid, for older readers. `payload_json.cell_bold`, when present, is a
matrix of booleans aligned with `cells`: true where every text span of the cell
is printed bold (mcq_layout 24, written_layout 17). It is omitted when no cell
is bold; Native draws exactly those cells bold and no others.
`payload_json.cell_runs` (mcq_layout 27, written_layout 24), when present, is
the first form of rich cells: a matrix aligned with `cells`, null where the
plain cell text is enough, otherwise the cell as runs `[{"text":…},{"latex":…}]`
(the `textRuns` shape a block's text and `content_math` spans make; a run with
an [unread symbol](extraction-versioning.md#unread-symbols) also has `symbols`). A cell set
in more than one size is read from its glyphs: a smaller glyph raised against
its row's baseline is a superscript, lowered a subscript. Its `cells` string
keeps digit and sign scripts as Unicode ("4.87 × 10²⁴", "C₂H₄", "⁷⁹Br",
"cm³"), as prose does, so older readers see them; the runs hold the notation
prose would give it: `\ce{C2H4}`, `\ce{SO3(g)}`, `\ce{^{81}Br^{-}}`,
`\pu{cm3/mol}`, `4.87 \times 10^{24}`, `R_{\text{f}}`. In MCQ choice tables
only the header row (matrix row 0) has runs; Native typesets a header cell
from them when its text is that row's. It is omitted when no cell needs a
formula; older banks render their plain cells as before. A `table` native object adds:

- cell roles: `header`, `given`, `response` and `blank`;
- column and row quantities parsed from the "quantity / unit" header convention
  (`time / s` gives quantity `time`, unit `\pu{s}`);
- rich cells: runs that may hold content_math-style spans;
- legends ("key ✓ = yes ✗ = no") as symbol-to-meaning maps;
- links from a choice to its table row, replacing the string matching in
  `choiceInTable`.

Special tables are `role`s on the same format: `punnett` (gametes on the
headers), `truth_table`, `results`, `frequency`. Rendering is the existing
`nativeTable`.

*Completeness (written_layout 17, mcq_layout 24, 2026-12-21).* A `table`
object is `complete` only when the layout confirmed its cells are the whole
printed table; otherwise it is `partial` with
`"unrepresented":[{"key":"table","reasons":[…]}]`: `merged_cell` (cells that
fit no one grid; merged cells that do are kept as `cell_spans`, and places
printed without a box as `open_cells`, beside `cells` in the payload), `picture` (ink that is not ruling, or a raster),
`unclaimed_text` (a printed line in no cell), `unread_text` (a cell's
detector text differs from its decoded lines, e.g. a glyph read only through
glyph identity), `scripts` (a cell or header set in more than one size whose
scripts were not all placed with certainty: a smaller glyph on no row or on
two, at its row's baseline, without a base beside it, sub- and superscripts in
one run, or a letter script or mass number no formula covers) and
`maths` (formulas in the table or its cell blocks, which plain cells read
flat). A table no layout checked stays partial without reasons. Reading cell
scripts (mcq_layout 27, written_layout 24) cleared `scripts` from all nine
tables that had it in a 14-paper sample; six became complete.

**Answer spaces and response formats.** Format `response`, one per answer space:
`{"v":1,"form":"line|lines|box|checkbox|table_cell|grid|drawing|number_line|circle_one|tick_one",
"lines":2,"expects":"number|word|expression|sentences|drawing|plot|choice",
"prompt_ref":…,"unit_ref":…}`. `prompt` (`w =`) and `unit` (`cm`) are
`native_link`s to their text or maths. That covers the debugger's existing
`nest … inside` operation, and a renamed variable stays consistent. Response
spaces already have `response_shape` (`dotted`, `box`). Rendering is native HTML
in both views, as table answer leaders are today, but from data rather than from
dots matched by a regular expression.

*Empty grids and drawing spaces (concepts, 2026-12-22; not yet produced).*
Both are answer spaces, never figures; Stage 9 found empty grids, staves and a
composition grid captured as figures.
- **Empty grid** (`form:"grid"`): ruled squares or cells the candidate fills
  without printed content in them. Kinds: plotting grid (graph paper, with or
  without printed axes), shading or drawing grid (squared paper, dot grid,
  isometric), character grid (composition squares in language papers), and
  empty staves. Value: `kind`, `rows`, `columns`, cell pitch, and `expects`
  (`plot`, `shading`, `drawing`, `characters`, `notation`). Printed axes, scales
  and captions are a `chart` with no series, linked to the grid; printed
  shapes on a grid stay a figure the grid links to. A blank table to complete
  is a `table` with `response` cells, not a grid.
- **Drawing space** (`form:"drawing"`): an empty area or box where the
  candidate draws: a sketch graph, diagram, circuit, structure, ray or force
  diagram. Value: size, `expects:"drawing"`, an optional `subject` from the
  question wording (`sketch_graph`, `circuit`, `structure`, `diagram` …) and
  an optional link to a printed starting figure ("complete the diagram").
  The space keeps its size; nothing in it is read as content.

Neither invents what the candidate should draw; that belongs to the mark
scheme. Renderers draw both natively (ruled grid, framed box) at the printed
size.

**Column arithmetic and worked layouts.** Format `column_arithmetic`:
`{"v":1,"operation":"add|subtract|multiply|long_division","base":2,
"operands":["10011011","00010011"],"result":null,"carries":null,
"align":"right|decimal_point"}`. The printed result can be null (a blank to
fill), printed, or printed wrong (with intent). The existing LaTeX array becomes
the *rendering* generated from this object, not the record. **Validator:**
computes the result. **Worked working** (shown steps, often deliberately faulty)
is an `equation` block with format `working`: a list of LaTeX steps, each with an
element key, so `faulty_working` can point at one step.

**Directed graphs.** Format `flow_graph`: nodes (text links, a `shape` such as
terminator, process, decision, io, box or organism) and edges (direction, label,
`meaning` such as `flow`, `energy_to` or `becomes`). Covers flowcharts, food
chains and webs, cycles and process diagrams. Arrow direction conventions matter;
in a food web, energy flows to the eater. Mermaid (MIT) could render it later but
is large; our own SVG with the layout hint matches the paper better.

*As implemented (`flow_graph` v1, `webui/whiskers/flow-graph.js`, written
figures only, 2026-12-20).* Value:
`{"kind":"flowchart"?, "nodes":[{"key":"node:1","shape":"terminator|process|decision|io|box|text"}],
"edges":[{"key":"edge:1","from":"node:1","to":"node:2","meaning":"flow"?}],
"unrepresented":[{"key":"graph","reasons":[…]}]?, "layout":{page, box,
nodes:{key:{box, outline?, width?}}, wires:[{points,width,dashed?}],
heads:[[…]], edges:{key:{wires,heads}}}}`. A node's text is never copied: each
owned label is a `native_link` with role `node_text` (element key = node) or
`edge_label` (element key = edge, for Yes/No and letters on an arrow) or,
since v3, `edge_arrow` (element key = edge: an arrow printed as a text "→"
between two nodes, which is the edge itself); an answer space inside a
node's box gets role `node_response` (element key = node) and makes the
object partial (`answer_space`, also for answer spaces elsewhere on the
figure); other labels get role `label` with an anchor and make the object
partial.
- **Nodes** are owned labels inside the innermost closed outline that holds
  them (rect, diamond, parallelogram, rounded) or bare words (`text`; stacked
  words form one node). `kind:"flowchart"` and the process, decision, io and
  terminator shapes are given only when a diamond or parallelogram node is
  present; otherwise shapes are `box`. `meaning: "flow"` is set only in
  flowcharts; food-web direction (`energy_to`) and `organism` need context and
  are not set.
- **Edges** come from filled arrowheads and the stroked wires behind them:
  elbow connectors, junctions (a head landing on another wire) and stubs that
  stop short of a box are followed; a network with several sources that reach
  several targets is not split, its arrows stay unresolved. Since v3 an end
  with nothing near is followed across a long gap: it points straight at one
  node (text, box or picture) within four lines, with no other ink, label or
  node on the way. A node's picture is the art just above, below or behind
  it that carries no other label; a long straight stroke (a ground line) and a
  raster under a whole label (a backdrop) do not join pictures together; an
  empty outline inside a name's picture is that picture, not a blank box.
- **Gate:** at least one edge between two distinct nodes, no more unresolved
  arrows than resolved ones, and linked labels in the majority; since v6, when
  a bare name has a picture, such names are not outnumbered by the names
  without one plus the pictures that are no node's (apparatus with "heat" and
  an arrow under it is no graph); otherwise no object (the figure keeps
  `labelled_figure`).
- **`complete`** only when every arrow resolves and every label is a node or an
  edge label. Partial reasons: `unresolved_arrow`, `unresolved_line`,
  `unlinked_label`, `unowned_text` (unowned text inside a box that is not
  one node's alone; since v2, unowned text inside exactly one node's box is
  that node's `node_text`), `picture` (drawings such as organisms beside the nodes).

**Recognised diagrams and house versions.** *Planned (D8).* Many figures are
one of a small set of standard diagrams: the heart, the digestive system, plant
and animal cells, the eye, a flower, a leaf section, common lab apparatus.
Format `diagram_ref`: `{"v":1,"diagram":"heart","view":"section","variant":
"house:heart-section@1","parts":[{"key":"part:aorta","label_ref":…}],
"fit":"exact|close|none"}`.
- **Recognition.** From the owned label vocabulary ("aorta", "left ventricle"),
  the question wording and the figure's shape, using named per-subject data,
  never inline rules. AI or a person can identify the rest. Letters that point at
  parts (A–E) map to part keys through the leader anchors.
- **Catalogue.** A browsable catalogue of the diagrams found across the bank,
  grouped by diagram and view, with every question that uses each. It opens as
  a contextual panel of the Question bank, per the web UI conventions.
- **House versions.** Peep's own drawings of the major diagrams: SVG in the
  repository, under the repository's licence, drawn independently (never
  traced from a paper), with named part anchors so the paper's labels and
  leader lines attach to the right parts. Several views per diagram where
  exams use them (external, section).
- **Fidelity and the construct.** A house version is a substitute, not the
  paper. It is used where the paper's picture cannot be distributed or
  remixed, and only when `fit` is `exact`: every labelled or lettered part
  the question uses exists in the house version, so the question asks the same
  thing. Otherwise the picture stays. Paper remains the default (D3).

**Other common content.**
- **Probability trees:** format `tree`; branches carry probabilities as quantities
  or blanks with `response` links. *As implemented (v1, `webui/whiskers/tree.js`,
  component `tree_reading`, written and MCQ figures, 2026-12-24):* trees drawn from
  left to right, two or more stages, as Cambridge IGCSE mathematics draws them. The
  forks are printed apart with the outcomes between them; `written_artwork` 19 keeps
  them as one figure. `nodes` (`node:1` the start, then every outcome stage by stage
  from the top, with `stage`) and `branches` (`branch:n`, `from`, `to`). Links:
  `outcome` to a node, `probability` to a branch (the printed text, not yet a
  quantity), `response` to the branch or node with a blank, and `label` to a stage
  (`stage:n`, its heading). `layout`: page, box, `branches` (each line's two ends),
  `outcomes` (each name's box) and `spaces`. `partial` with reasons
  `unnamed_outcome`, `bare_branch` (no probability or blank read on it although
  others have one), `unread_mark`, `unlinked_label` or `picture`. A lone fork, and
  trees drawn downwards or as brackets, are not read. Drawn by
  `webui/native/tree.js`; Live (`webui/native/live-tree.js`) marks the path to a
  chosen outcome and multiplies its probabilities when all are printed.
- **Venn diagrams:** format `venn`; sets and region contents (counts or members),
  with shading as a response form. *As implemented (v3, `webui/whiskers/venn.js`,
  component `venn_reading`, written and MCQ figures, 2026-12-26):* one to four circles
  or upright ellipses in one rectangle. `sets` (`set:n`, left to right) and `regions` (`region:n`, each
  with `in`: the sets it lies in, and `shaded`), every region that exists, by
  sampling the printed fills. Links: role `label` to a set or to `universal`,
  `content` to a region (each printed number, member or expression), `response` to a
  region with a blank to fill. Whether numbers are members or counts is not said.
  A caption outside the frame links to no key. `layout`: page, box, `frame`, each
  set's `centre`, `radius` (with `radius_y` for an ellipse) and `name` box, `universal` (a drawn ℰ) and `spaces`.
  `partial` with reasons `unnamed_set`, `unclear_shading`, `unread_mark`,
  `unlinked_label` or `picture`. Tilted ellipses and sets drawn otherwise are not read.
  Drawn by `webui/native/venn.js`; Live (`webui/native/live-venn.js`) reads a chosen
  region or set in notation, in words and with what is printed there.
- **Pie charts:** format `pie`. *As implemented (v1, `webui/whiskers/pie.js`,
  component `pie_reading`, written and MCQ figures, 2026-12-26):* one circle divided
  from its centre, in a question that speaks of a pie chart. `sectors` (`sector:n`,
  clockwise), each with `from` (degrees clockwise from the top) and `size` as drawn,
  and `shading` (a colour, or `hatched`). A circle to complete has no sectors and
  `empty: true`, with `start` when one line is drawn. `ticks` (`tick:n`) are a scale
  round the rim. Links: role `label` (a name) and `size` (a printed angle or
  percentage) to a sector, `tick`, `title`. `layout`: page, box, `centre`, `radius`,
  `lines`, `arcs`, `leaders`, `ticks`, `hatching`. `partial` with reasons
  `unread_mark`, `unclear_shading` or `unlinked_label`. Several pies in one figure
  are not read. Drawn by `webui/native/pie.js`; no Live view yet.
- **Stem-and-leaf diagrams:** format `stem_leaf`. *As implemented (v1,
  `webui/whiskers/stem-leaf.js`, component `stem_leaf_reading`, 2026-12-26):* three
  or more level rules crossed by one upright line. `rows` (`row:n`, top to bottom),
  each with its printed `stem` and `leaves`; `empty: true` when no row has a leaf.
  The key printed beside it is the diagram's own (D13): `key`, its words. Links:
  roles `stem` and `leaves` to a row, `key`. `layout`: page, box, `rules`, `across`,
  `upright`, `width`. `partial` with reasons `unread_stem` or `unlinked_label`.
  Two diagrams back to back are not read. Drawn by `webui/native/stem-leaf.js`.
- **Boxes of text:** format `panel`. *As implemented (v1, `webui/whiskers/panels.js`,
  component `panel_reading`, 2026-12-26):* a ruled box with words in it, or several side
  by side: a list of numbers, a rule, a worked calculation, a notice, number cards.
  `panels` (`panel:n`, `lines`: how many pieces of text stand on each line, `corners`
  "round", `shaded`); links `text` and `response` in reading order; `layout` with each
  box, its radius, width and colour, and the answer `spaces`. The words, also when the
  question kept them as its own text, belong to the figure. A shape with sizes or with
  names beside it is no panel. Native draws it with `webui/native/panels.js`; no Live view.
- **Chromatograms:** format `chromatogram`. *As implemented (v1,
  `webui/whiskers/chromatogram.js`, component `chromatogram_reading`, 2026-12-26):* a paper
  chromatogram, in a question that speaks of one. `lanes` (`lane:n`, left to right, `start`
  "cross" or "dot"), `spots` (`spot:n`, its `lane`, `rf` as drawn from the baseline to the
  solvent front, `at` on a printed scale), `front` when that line is drawn, `scale` (`from`,
  `to`, `step`, `side`), `distances` (`from` and `to`: "baseline", "front" or a spot). Links:
  `label` to a lane, a spot, a distance, "baseline" or "front"; `tick_label` and
  `axis_caption` to "scale". `layout`: page, box, `paper`, `lines` (baseline, front, stops and
  pointers), `lanes`, `spots`, `scale`, `distances`. `partial` with reasons `unread_scale`,
  `unlinked_label` or `unread_ink`. Drawn by `webui/native/chromatogram.js`; no Live view.
- **Particles and counters:** format `particles`. *As implemented (v1,
  `webui/whiskers/particles.js`, component `particles_reading`, 2026-12-26):* three or
  more circles, alone or in boxes or bags, in a question that speaks of particles,
  atoms, balls and the like. `containers` (`container:n`: `box` or `outline`), `kinds`
  (`kind:n`: `fill` white, grey or black, `size` as a percentage of the largest,
  `count`) and `groups` (`group:n`: the kinds joined by touching or by a bond, `count`,
  `in` a container). Packed circles have `touching: true` and no groups. Links: role
  `label` to a container. `layout`: page, box, `containers`, `circles` in painting
  order, `bonds`. `partial` with reason `unlinked_label`. What the circles stand for
  is not said. Drawn by `webui/native/particles.js`; no Live view yet.
  *Version 2:* `mark` of a kind is the sign or symbol in its circles (links `mark`), and
  circles all bonded into one structure have `lattice` in place of `groups`: how many
  bonds join which two kinds.
- **Geometry:** format `geometry`; the points, lines, angles and marks of a figure
  in a mathematics paper, as printed. When "NOT TO SCALE" is printed, measured
  geometry is not meaning. When it is not printed and the question says "measure",
  the Paper picture is authoritative. *As implemented (v1,
  `webui/whiskers/geometry-figure.js`, component `geometry_reading`, 2026-12-26),
  straight-sided figures and circles as Cambridge 0580 and 0607 print them:* `points`
  (`point:n`, `name` where printed), `lines` (`line:n`, every named or used point on
  it in order; `dashed`, `arrow`, `north`), `angles` (`angle:n`, `at` a point,
  `between` a point on each arm, `right`, `reflex`, `arcs` when two or more),
  `lengths` (`length:n`, `between` two points: a size printed beside a side),
  `distances` (`distance:n`, a size on its own arrowed line), `marks` (`mark:n`,
  `kind` `equal` (ticks), `parallel` (arrowheads on sides that are) or `direction`
  (an arrowhead alone, a vector, from the first point to the second), `between`,
  `count`), `shaded` (`corners`) and `not_to_scale`. A crossing is a point only when
  something names or uses it. `circles` (`circle:n`, since version 2): `centre` a
  point when it is marked, named or used, `through` the points on it in order round
  it, `touching` the lines that touch it. `arcs` (`arc:n`), arcs that are sides
  (sectors, semicircles): `between` their two ends, `centre`, `through`, `touching`
  and `major` when more than half a circle; `size` links give an arc's length.
  `rims` (`rim:n`, since version 3, `geometry-solids.js`): the circles of a solid
  seen from the side, drawn as flat ellipses, with `centre` like a circle's and
  `upright` when the solid lies on its side. `solids` (`solid:n`): what the edges
  make, `kind` `cylinder`, `frustum`, `cone`, `hemisphere`, `sphere` (with their
  `rims`, a cone its `apex`), `cuboid` (cubes too), `prism` or `pyramid` (with their
  `corners`); a solid made of two is two entries that share a rim. Only what the edges
  settle is named; nets and flat shapes are not, a pyramid needs a dashed edge.
  `grid` (since version 5, `geometry-grid.js`): a plain square grid under the figure or
  alone (an answer space), `columns`, `rows`, `dots` when dots mark its corners, `oblong` when its cells are not square,
  and `shaded`, the painted squares as `[column, row]` counted from 1 at the bottom
  left. On a grid every point has `on_grid`, squares across and up from the bottom
  left corner, and a painted shape its corners the same way. Grids with numbers
  beside them are charts, with numbers or words in them tables.
  `shapes` (since version 6): a figure that is one closed outline with nothing printed on
  it (a symmetry question) has its number of `sides`, `corners` in order, and `regular`
  when sides and corners are all alike.
  Nothing else is measured or worked out: no flat shape is named
  and no missing angle is given. Links: `name`, `size`, `north`, and for the whole
  figure `note` and `caption`; loose text beside the figure that names or sizes a
  part becomes the figure's own. `layout`: page, box and the drawn strokes of each;
  `breaks` on a line or distance are the stretches left blank under a size (since version 4).
  `partial` with reasons `unread_line`, `unread_shape`, `unread_angle` or
  `unlinked_label`. Left alone: curves that are part of no circle or level or upright
  rim (a hole through a sloping face), circles with words in them (pie charts), circles that cross in a frame
  (Venn diagrams), axes and tables, pictures. Native only
  (`webui/native/geometry.js`); no Live view or validators yet.
- **Pedigrees:** format `pedigree`; individuals (sex, affected), matings and
  generations. *As implemented (v1, `webui/whiskers/pedigree.js`, component
  `pedigree_reading`, written and MCQ figures, 2026-12-24):* squares and circles joined
  by straight lines, as Cambridge IGCSE and IB Biology print them. `individuals`
  (`person:n` by row, then left to right; `shape` `square` or `circle`, `shaded`,
  `generation` = the printed row, and `meaning` in the key's own words), `unions`
  (`union:n`, `parents`, `children`; no parents where brothers and sisters are drawn
  without them) and `key` (`shape`, `shaded`, `meaning`). A square is not called male,
  nor a shaded symbol affected, unless the key says so; the key may stand outside the
  figure, on the same page. Links: `label` (a number, name or letter at a person),
  `generation`, `key` and `response`. `layout`: page, box, `individuals`, `unions`
  (lines), `key`, `strokes` and `key_strokes` (hatching) and `frames` (a box round the
  key). `partial` with reasons `unread_line`, `unread_symbol` (half shaded, for one),
  `loose_symbol`, `unread_key`, `unlinked_label` or `picture`. Twins are not read.
  Since `pedigree_reading` 3: `half` for a half filled symbol, and `boxes` (`box:n`,
  `around` individuals): what a question points out, drawn over the pedigree.
  Native: `webui/native/pedigree.js`; Live (`webui/native/live-pedigree.js`) marks a
  chosen person's parents, partner and children.
- **Micrographs, photographs and maps:** stay raster. A scale bar is a link with
  role `scale` and a quantity, so magnification questions work.
- **Dot-and-cross and shell diagrams:** format `electron_diagram`, described
  after reaction schemes above.
- **Code and pseudocode:** a later `code` format (language, whitespace kept).
  Monospace typography runs cover it for now.

## 6. Schema changes

### 6.1 Why only new tables

`requireSchema` (`webui/whiskers/private-append.js`) compares every table's
stored SQL with the canonical schema text, and refuses the bank on any
difference. `ALTER TABLE … ADD COLUMN` rewrites the stored text in SQLite's own
form, so the canonical file would have to reproduce that text exactly. Widening a
CHECK (such as `content_block.kind`) needs the `writable_schema` rewrite already
used for figure captions (`CAPTIONLESS`). Both work, but they are fragile. New
tables need only one more name in `ADDED_TABLES`; older banks get them empty, and
older readers ignore them. A format list is therefore **not** a SQL CHECK. The
JS registry validates it, so adding a format never changes the schema.

### 6.2 Proposed tables (added to `question_bank.sql`)

```sql
-- A typed reading of a block, or of characters in its text when char_start is
-- set. value is the canonical form of format (schema/native-formats.md).
-- LaTeX, mhchem and \pu spans stay in content_math. Belongs to its block's
-- revision and producer; never corrected to pass validation.
CREATE TABLE native_object (
    id INTEGER PRIMARY KEY,
    block_id INTEGER NOT NULL REFERENCES content_block(id),
    position INTEGER NOT NULL CHECK (position >= 0),
    char_start INTEGER CHECK (char_start >= 0),
    char_end INTEGER,
    format TEXT NOT NULL CHECK (length(format) > 0 AND format NOT GLOB '*[^a-z0-9_.]*'),
    format_version INTEGER NOT NULL CHECK (format_version > 0),
    value TEXT NOT NULL CHECK (length(value) > 0),
    completeness TEXT NOT NULL CHECK (completeness IN ('complete', 'partial')),
    evidence_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(evidence_json)),
    CHECK ((char_start IS NULL AND char_end IS NULL) OR
           (char_start IS NOT NULL AND char_end > char_start)),
    UNIQUE (block_id, position)
) STRICT;

CREATE TABLE native_object_source (
    object_id INTEGER NOT NULL REFERENCES native_object(id),
    position INTEGER NOT NULL CHECK (position >= 0),
    region_id INTEGER NOT NULL REFERENCES source_region(id),
    PRIMARY KEY (object_id, position)
) STRICT;

-- A text block plays a role for an element of a native object: a label names a
-- part, a prompt or unit belongs to an answer space, a caption titles an axis.
-- anchor_x/y: where a leader line touches, in PDF points on the object's page.
CREATE TABLE native_link (
    object_id INTEGER NOT NULL REFERENCES native_object(id),
    position INTEGER NOT NULL CHECK (position >= 0),
    role TEXT NOT NULL CHECK (length(role) > 0),
    element_key TEXT NOT NULL DEFAULT '',
    block_id INTEGER NOT NULL REFERENCES content_block(id),
    anchor_x REAL,
    anchor_y REAL,
    CHECK ((anchor_x IS NULL) = (anchor_y IS NULL)),
    PRIMARY KEY (object_id, position)
) STRICT;

-- Why printed content is as it is, as a hint. No row means unknown. Validity is
-- computed, never stored here.
CREATE TABLE content_intent (
    id INTEGER PRIMARY KEY,
    part_id INTEGER NOT NULL REFERENCES question_part(id),
    choice_id INTEGER REFERENCES question_choice(id),
    block_id INTEGER REFERENCES content_block(id),
    math_id INTEGER REFERENCES content_math(id),
    object_id INTEGER REFERENCES native_object(id),
    element_key TEXT NOT NULL DEFAULT '',
    intent TEXT NOT NULL CHECK (intent IN ('deliberate_error', 'distractor',
        'faulty_working', 'misprint_suspected', 'misreading_suspected', 'as_intended')),
    basis TEXT NOT NULL CHECK (basis IN ('question_wording', 'mark_scheme',
        'erratum', 'producer_judgement')),
    note TEXT,
    evidence_region_id INTEGER REFERENCES source_region(id)
) STRICT;

CREATE INDEX native_object_block ON native_object(block_id, position);
CREATE INDEX native_object_format ON native_object(format);
CREATE INDEX native_object_source_region ON native_object_source(region_id);
CREATE INDEX native_link_block ON native_link(block_id);
CREATE INDEX content_intent_part ON content_intent(part_id);
CREATE INDEX content_intent_region ON content_intent(evidence_region_id);
```

Notes:

- `ADDED_TABLES` gains the four names. The canonical-index sync in
  `upgradeSchema` already builds their indexes. Every reference column is
  indexed, following the lesson recorded in `full-library-scans`.
- Native objects keep no producer column. Provenance is the revision's
  `extraction_run_id` or `derivation_run_id`.
- A human diff's base is `human_correction.question_revision_id` (existing
  column). An LLM revision made from a Peep revision rather than from the PDF
  records `based_on_run` in `derivation_run.configuration_json`. Run records are
  never pruned, so this needs no new column.
- **Pruning (done for D1 and stage 2).** `pruneRevisions`
  (`webui/whiskers/reconciliation.js`) deletes Peep drafts other than the new
  and previous revision. It also keeps:
  - every revision with a `derivation_run_id` (LLM interpretations);
  - every revision named by `human_correction.question_revision_id` (bases of
    human diffs).

  It must delete the native rows of the revisions it does prune (object, source,
  link and intent rows, through block and part). Its existing shared-reference
  check already keeps regions and assets used elsewhere. These checks guard bank
  integrity and are an essential verification exception under AGENTS.md.
- `content_math` is unchanged. `\ce` and `\pu` prefixes are how a reader tells
  chemistry and quantities from maths. That is a convention, not a column.

## 7. Versioning and maintenance

### 7.1 Producers are components

Every heuristic that writes native objects is a versioned Whiskers component or
part of one, registered in `versions.js`. Suggested mapping:

| Output | Component |
| --- | --- |
| `\pu` quantities, `\ce` | `written_notation`, `mcq_notation` (bump) |
| `response`, prompt and unit links | `written_layout` / `mcq_layout` (bump) |
| `labelled_figure` links and anchors | `written_artwork`, `mcq_artwork` (bump) |
| `chart` axes, written | `written_chart` (depends on `written_artwork`); `mcq_chart` for MCQ axes and series (depends on `mcq_layout`; shares `chart-axes.js` and `chart-series.js`, so changes there bump it too) |
| `chart` series, written | `chart_series` (depends on `written_chart`; reads only that component's output and the page paths) |
| `table` roles and quantity headers | layout components (bump) |
| `column_arithmetic` | `written_notation` (bump) |
| wording-cue intent | a new `intent_cues` component depending on layout and notation; it is separate because its rules are board- and language-specific, which the generalisation standard says to keep in named data |
| `flow_graph`, written | `flow_graph` (depends on `written_artwork`; reads its owned labels and the page paths) |
| `netlist.electric`, written and MCQ | `circuit_reading` (depends on `figure_capture`, so one component serves both pipelines; it runs where no chart and no flow graph was read) |
| `netlist.logic`, written and MCQ | `logic_reading` (depends on `figure_capture`; tried before `circuit_reading` where no chart and no flow graph was read) |
| `venn`, written and MCQ | `venn_reading` (depends on `figure_capture`; tried before `logic_reading`) |
| `tree`, written and MCQ | `tree_reading` (depends on `figure_capture`; tried before `venn_reading`) |
| `molecule` and `reaction`, written and MCQ | `molecule_reading` (depends on `figure_capture`; tried after `electron_reading`) |
| `electron_diagram`, written and MCQ | `electron_reading` (depends on `figure_capture`; tried after `venn_reading`) |
| `pedigree`, written and MCQ | `pedigree_reading` (depends on `figure_capture`; tried after `tree_reading`) |
| `optics`, written and MCQ | `optics_reading` (depends on `figure_capture`; tried after `molecule_reading`) |

Adding a component to a pipeline changes `componentSnapshot`, so every run
becomes non-current and maintenance re-extracts the library in the background,
newest papers first. That is the usual cost of a bump. Batch new producers with
other bumps where possible.

### 7.2 Format versions are not component versions

`format_version` describes the data shape, so readers know how to parse a value.
A component bump can keep the format version, and a format change requires one.
Readers must keep reading older format versions, because derived revisions are
never re-extracted.

### 7.3 Validators sit outside the semantic graph

Validators live in `webui/native/` (host code: they may lazy-load RDKit.js).
Like rendering and debugger code, they never invalidate extraction. They are
versioned in a separate `validators` export in `versions.js`, outside the
component graph. Validity is computed when shown or serialised. If search ever
needs it ("find unbalanced equations"), add a content-addressed cache table keyed
by `(format, sha256(value), validator, validator_version)`. Losing that cache is
harmless, and it holds no fact about any paper.

### 7.4 Interpretations and maintenance

Today activation is withheld when any revision is derived (§ "Revision safety"
in `extraction-versioning.md`). With side-by-side interpretations, that would
freeze Peep's extraction for every question an AI or person has read.
**Decided (D1): re-extraction is always allowed.**

- LLM and human interpretations never hold re-extraction. Peep's revisions form
  their own chain; `question.active_revision_id` follows Peep's head.
- What changes is storage, not permission. A human diff keeps its contemporary
  base (the Peep or LLM revision it was made against). LLM revisions are kept
  whole. Neither is pruned, re-extracted or stamped with current versions.
- Holds that guard against doubtful *Peep output* stay as they are: changed
  question identities (split or merge), competing originals, a run that did not
  succeed. Holds that only protected *other people's work* (derived, manual or
  pinned revisions) are removed, because that work now keeps its base.
  Annotations, exemplars and scheme mappings refer to parts of a revision, so
  they need the same treatment (keep their revision, or re-anchor by source key)
  before their holds go. That is part of the stage-4 work. Syllabus tags name the
  question and part path instead, and hold nothing back.
- When Peep's head is newer than a human diff's base, the Human view still
  applies the hints to their own base. A later tool may offer to re-apply them
  to the new head, as hints for review, never automatically.
- External-AI work is never rerun by maintenance (as `ai-document/README.md`
  already states).

## 8. Viewer and rendering

### 8.1 Interpretation switch

The question view already has a Peep / LLM / Human toggle. It becomes a choice
of interpretation heads. **Decided (D2):**

- **Default priority LLM → Peep → Human.** The LLM interpretation opens when one
  exists, otherwise Peep's. Human is never the default, because human input is
  hints over a base, not a finished correction. The person can switch, and the
  choice is held for the tab like the other viewer preferences.
- **Alternatives are signalled by colour.** Each option the person is not
  viewing is tinted when it exists. The tint is stronger the newer that
  alternative is than the one being viewed, and fades as it gets older. An
  absent option is greyed out. Suggested scale: tint strength from the age
  difference on a log scale (same day, a week, a month or more), using `desk.css`
  accent colours. The tooltip gives the exact date and producer. Colour is never
  the only signal: the option's accessible label says "newer" or "older".

### 8.2 Licences

| Need | Choice | Licence | Notes |
| --- | --- | --- | --- |
| Maths, chemistry, quantities | MathJax + mhchem extension (vendored) | Apache-2.0 | `\pu` included |
| Tables, responses, arithmetic | native HTML (`nativeTable`) and MathJax arrays | n/a | arrays generated from `column_arithmetic` |
| Molecules, reactions | RDKit.js MinimalLib, lazy-loaded | BSD-3-Clause | alternatives: OpenChemLib JS (BSD-3), SmilesDrawer (MIT, display only) |
| Molecule drawing in the debugger (later) | Ketcher | Apache-2.0 | large; only if humans draw structures |
| Dot-and-cross and shell diagrams | own SVG from `electron_diagram` + layout | n/a | no library draws them; chemfig `\charge` for print export only |
| Charts, number lines | own SVG from `chart` + layout (level 2); Observable Plot 0.6.19 with d3 7.9.2 for the live chart (level 3, D11), vendored as UMD files in `webui/vendor/` and loaded only when Live is opened | Plot ISC (bundles interval-tree-1d and binary-search-bounds, MIT, and isoformat, ISC: `THIRD-PARTY`); d3 ISC | Chosen (2026-12-22) over Chart.js (MIT, 222 kB min: canvas, so no SVG to read or style, error bars need a plugin) and Vega-Lite (BSD-3, ~850 kB min with vega and vega-embed). Plot draws SVG, styles with the sheet's ink and font, and has linear, log and explicit-tick scales, rects (bars, stacked and histogram), dots in the printed marker shapes, lines with smooth curves, rules (error bars) and pointer tips; 492 kB min (162 kB gzip) together. Vega-Lite still cannot match exam conventions easily, so level 2 stays own SVG |
| Circuits, logic, optics, forces, graphs | own SVG symbol set + layout hint | n/a | avoid GPL (Falstad CircuitJS); CircuiTikZ is LaTeX-only |
| Flowcharts (optional) | Mermaid | MIT | heavy; own SVG preferred |
| Geometry (optional) | JSXGraph | LGPL-3.0 / MIT dual | confirm terms at adoption |
| Sheet music (later) | MusicXML stored (MEI as an alternative); render with Verovio or OpenSheetMusicDisplay, abcjs for short excerpts | Verovio LGPL-3.0; OSMD BSD-3-Clause; abcjs MIT | confirm terms and bundle size at adoption; playback is a possible extra |
| Print export (optional) | chemfig, CircuiTikZ | LPPL | generated output only, never stored |

Every addition must be checked for licence and static delivery before adoption,
per AGENTS.md. Sizes quoted by projects change, so measure before committing.

### 8.3 Paper and Native views, and construct-irrelevant variance

**Yes, native graphs are the goal.** A remixed question has no picture, so
remixing needs native rendering. The Paper view is also the evidence for checking
native output, so the two must coexist.

- **A viewer switch, Paper | Native**, placed and kept like the Aa font switch:
  it persists across workspace navigation and is held per tab.
  - **Paper** draws each figure from the captured picture and composites its
    labels, as now. The text, maths, tables and answer spaces are native in both
    views, as today.
  - **Native** draws each object whose native form is `complete` and whose
    renderer exists, and falls back figure by figure to the picture with a small
    "picture: no native form yet" note. Partial objects fall back, except
    partial charts, drawn with only their read parts and a warning (D10).
  - Default: **Paper** (decided, D3), so a student never sees an unchecked
    native drawing. A
    question with `measurable` content stays Paper in both views until a
    scale-faithful renderer exists.
- **v1 behaviour (2026-12-20).** The switch sits in the question toolbar beside
  the interpretation switch, in the same control style, and is remembered in
  `localStorage`. It is hidden unless the shown question has a `complete`
  chart (`webui/native/chart.js`, `chartObject`) or a complete flow graph
  (`flowGraphObject`). In Native, a `complete` chart is drawn from its
  object alone in the paper's page points: gridlines at the recorded spacing
  and widths, axes, ticks, printed tick labels and "quantity / unit" captions
  (unit typeset by MathJax), and the read series: markers in their printed
  style and size, lines and curves at their printed width. **A `partial`
  chart is drawn with only its read parts (D10, reversing D7's paper
  picture)**: axes, ticks, gridlines, labels and the read series; unread
  marks are not drawn, nothing is guessed (a series without points draws
  nothing; a sketch draws only axis-fraction points), and there is never a
  picture under a native drawing, so students never see duplicated marks.
  A banner over the top of the drawing warns "Some marks on this graph were
  not read — compare with Paper view." with a ✕ that hides it for that
  chart until the next render. Peep has no Print action, so Ctrl+P / ⌘P
  with a partial chart shown opens a dialog (Switch to Paper, Print
  anyway, Cancel); printing from the browser's menu cannot be held, so the
  banner always prints (`@media print`), dismissed or not. Number lines
  follow the same rule. A partial chart without the geometry to draw at
  all keeps the picture and "Not read yet" note. Sketch graphs count as
  fully read, with no warning (`drawableChart` in
  `webui/native/chart.js`, used by `app.js` `appendNativeChart`): a
  `kind:"sketch"` chart that has nothing `unrepresented`, no unplaced `label` link and
  only lines and curves with points in axis fractions (stored `complete`
  since `mcq_chart` 8; `mcq_chart` 7 stored them `partial`), mapped from 0 at the
  origin to 1 at each axis line's far end. A sketch draws its axis lines and
  arrowheads, the printed origin "0" without tick marks, its titles as
  printed (the x title ends under the arrow, just below the axis), no grid
  and no scale. On every chart the y title is drawn where the paper printed
  it (`chartTitles`: the boxes, span lines and text size of the labels linked
  `axis_caption`, less an end letter), horizontal with its printed line
  breaks and alignment, turned a quarter only when its spans' text matrices
  are; with no linked label it runs up the left side as before. The
  read-over-picture overlay stays for checking:
  `renderChart(object, { picture, region, overlay: true })` lays the
  figure's picture under the plot (clipped to it, placed at the block's
  source region) with the read series over it, so a misplaced mark shows.
  The debugger has no Native panel beside the source page yet, so nothing
  calls the overlay today; it is for that panel. Blocks without a chart
  object stay Paper. Point labels (`annotations`) are drawn at their printed
  place with their leaders. Gridlines are drawn again across filled bars when
  `layout.grid.over_bars` says the paper paints them after the bars. Error
  bars (`errors`) are drawn under their markers from low to high at the
  point's x with caps of `error_cap_pt`; a half bar runs from the point to
  its one cap. A bar's error bar is drawn over the bars, centred on its top.
  Squares, triangles and outlined dots take their printed `fill`,
  and open markers painted with paper `#ffffff`, which hides the line under them
  (`painted`, 1 for the first, then gives the order the page paints the sets of points in,
  taken where two of them lie on each other when they do)
  (`chart_series` 30). A key
  printed as separate figures (`layout.legend.separate`) is left to the
  page's own blocks. A number line is drawn from its one axis: the line (dashed when
  printed so), its arrowheads, ticks and minor ticks at their printed lengths,
  tick labels, the variable past the arrow, and intervals, rays and circles at
  their printed height and size. Bars are drawn at their printed spans (bar
  charts) or from `from` to `to` (histograms), outlined at their printed width
  and filled opaque with their printed paint (white when unpainted), so
  gridlines stop at a bar; category labels sit under or beside their axis, a
  histogram's variable past the x axis, and a key as swatches with its labels
  and title. A `complete` flow graph (`webui/native/flow-graph.js`) is drawn
  from its layout (outlines, wires, dashed wires and arrowheads as SVG) with
  its owned labels composited over it as in Paper; partial flow graphs stay
  Paper. A `complete` circuit (`webui/native/circuit.js`) is drawn the same way,
  its symbols redrawn from type, box and pins (classes `native-circuit`, `wire`,
  `symbol`, `junction`, `resistance-wire`, `leader`), and so is a `complete` logic
  circuit (`webui/native/logic.js`; classes `native-logic`, `wire`, `gate`,
  `junction`, `frame`), and a `complete` Venn diagram (`webui/native/venn.js`;
  classes `native-venn`, `outline`, `shaded`, `space`) and probability tree
  (`webui/native/tree.js`; classes `native-tree`, `branch`, `space`), displayed
  formula (`webui/native/molecule.js`; classes `native-molecule`, `bond`, `bracket`),
  electron diagram (`webui/native/electrons.js`; classes `native-electrons`, `shell`,
  `dot`, `cross`, `ring`, `bracket`, `space`), pedigree (`webui/native/pedigree.js`;
  classes `native-pedigree`, `symbol`, `shaded`, `line`) and ray diagram
  (`webui/native/optics.js`; classes `native-optics`, `surface`, `ray`, `fine`,
  `dashed`, `tip`). The renderers take their look from the paper sheet (D6, below).
- **Live (D11 level 3, 2026-12-22).** A third position, Paper | Native |
  Live, offered only on a question with a chart Live can build (any chart
  Native draws, except number lines and `measurable` charts) and remembered
  like Native. Live is Native with each such chart built as a working chart
  (`webui/native/live-chart.js`, Observable Plot loaded on first use): the
  printed axis range (the plot box read through the ticks), printed tick
  labels and category names, titles as Native sets them (MathJax units), the
  read series only (markers in their printed shapes, lines, curves through
  their points, bars at their printed spans, stacked and histogram bars,
  error bars), hover and arrow-key read-outs of each point or bar in the
  printed units, a legend that shows or hides series when there are several,
  and "Show data", a table of the plotted values. A sketch shows its shape
  in axis fractions with only its printed ticks, no read-out, and its
  described shape. Partial charts keep the D10 banner and print prompt. The
  Native drawing shows until Plot has loaded and stays if it cannot. Flow
  graphs, number lines and tables are as in Native. Flags and checks made in
  Live record the `native` view. Live lays the chart out afresh, so it does
  not keep annotations, the printed key's place, gridline spacing or slanted
  labels.
- **Faithfulness through the layout hint, not through the meaning.** Students
  and teachers are used to how the paper draws things, so a different look adds
  difficulty that has nothing to do with what is assessed. Native renderers use a
  **paper house style**: printed fonts (the existing font routing), symbol style
  (`ansi`/`iec`, Kekulé or circle), axis placement, tick and grid density, aspect
  ratio and positions from `layout`. The goal is that Native and Paper look nearly
  the same for extracted questions. A remix can keep the layout or let the
  renderer lay out afresh in the same house style.
- **House style as style sheets (D6).** Renderers emit structure (semantic SVG
  and HTML classes such as axis, tick, gridline-minor, marker, bar, node, wire)
  and take every stylistic value (fonts, stroke widths, grid weight and tone,
  marker size, fills, spacing) from a style sheet, not from code. The default
  sheet is the paper house style, which evokes the exam paper. What the paper
  measures stays data from `layout` (positions, scale, grid spacing,
  orientation, symbol identity). Accommodations are further sheets, chosen like
  the Aa font switch: large print, high contrast, colour-vision-safe, wider
  spacing. They may change how things look but never what is assessed: scale
  relationships stay uniform, nothing is added or removed, and `measurable`
  content keeps its proportions.
  Done (2026-12-21) for charts, number lines and flow graphs:
  `webui/native/paper.css`, linked in `index.html`, is the paper sheet. The
  renderers emit classes (`native-chart`, `number-line`, `axis`, `tick`,
  `minor-tick`, `tick-label`, `category-label`, `axis-title`, `axis-symbol`,
  `gridline-minor`, `gridline-medium`, `gridline-major`, `bar`, `series series-<kind>`,
  `marker marker-<style>`, `error-bar`, `arrowhead`, `legend-swatch`, `legend-label`,
  `legend-title`, `series-label`, `annotation`, `annotation-label`, `leader`, `dashed`;
  `native-flow-graph`, `node`, `edge`) and put measured values on the element
  (`--printed-width`, `--printed-fill`). Tunables are `:root` custom
  properties: `--paper-ink`, `--paper-background`, `--paper-font`,
  `--paper-font-size` and `--paper-tick-length` (also read by `chart.js` for
  layout), `--paper-px-per-pt`, `--paper-stroke-scale`, `--paper-line-width`,
  `--paper-grid-{minor,major}-{width,opacity}`, `--paper-dash`,
  `--paper-grid-dash`. A flow graph
  is a picture, so it carries a copy of the page's `native-flow-graph` rules.
  The default sheet draws exactly as before. Dashed gridlines
  (`layout.grid.dashed`) take class `dashed` on their group and the sheet's
  `--paper-grid-dash` (fine dots, as on graph paper; other dashed lines use
  `--paper-dash`); 2D axis arrowheads (`layout.axes[key].arrows`) are drawn
  as `arrowhead`s past the axis ends (2026-12-21). Sheet switch done
  (2026-12-21): `webui/native/sheets.css` holds the accommodation sheets,
  **Large print** and **High contrast**, as `:root[data-native-sheet="…"]`
  blocks that override only `--paper-*` properties. In Native, the viewer's
  View group offers a sheet select after Paper | Native; the choice is a
  browser preference (`peep.nativeSheet`), set on the root element, and
  visible charts and flow graphs are redrawn in place. Paper style draws
  exactly as before; the others keep every data position. Since 2026-12-21 a
  flow graph's composited figure follows `--paper-px-per-pt` and
  `--paper-ink` too (§11). Left: colour-vision-safe and wider-spacing
  sheets, a marker-size property; flow-graph node text and edge labels are
  still composited from the page.
- **Checking.** The debugger shows Native beside the source page. A difference
  that changes what is assessed (scale, grid, orientation, symbol identity) is a
  renderer or extraction bug. A purely stylistic difference is tolerated but kept
  small. When enough of a format matches, its Native rendering can become
  eligible as the default, format by format. That is a later owner decision.
- **No visual hacks underneath.** Compositing labels by source position stays a
  Paper-view rendering technique. The stored meaning is the `native_link`.

## 9. Debugger, report and AI contract

### 9.1 Debugger

- The ⚛ flag becomes a **format picker** on a notation or figure object: LaTeX,
  ⚛ mhchem, quantity (`\pu`), and later SMILES, netlist and chart. Entry is
  validated live. An invalid entry is **never blocked**: the debugger asks "Is
  this how it is printed?" "Yes" records the value plus an intent hint, or a
  `note: as printed`. "No" lets the person correct a typo. This keeps "the paper
  is wrong" apart from "I typed it wrong" and "Peep misread it".
- **Points at:** dragging from a label to a spot on the figure records a
  `native_link` hint with an anchor. The existing grouping still records
  ownership.
- **Intent:** a small menu on any object: deliberate error, distractor, faulty
  working, suspected misprint, suspected misreading, with a note.
- The lite SVG editor stays a hint tool. Its splits can name elements ("this
  path is R1").
- **Native reading** (2026-12-21): in the islands view a figure, table or graph
  shows the native type Peep assigned it (`nativeTypeTags`,
  `webui/native/type-tag.js`) after its group's icons. Its right-click menu
  records a verdict on that reading as the correction's `expected.native`:
  `{verdict, assigned, type?, faults?}`.
  - `verdict` is `right`, `not_native` (not that kind of object: keep the
    picture), `wrong_type` (with `type`: `sketch_graph`, `scaled_graph`,
    `bar_chart`, `histogram`, `number_line`, `flow_diagram`, `table`,
    `labelled_figure` or `picture`) or `wrong_reading` (the type is right; with
    optional `faults` from `axis`, `scale_values`, `line_or_points`,
    `missing_line`, `labels`, `arrows`, `cells`, offered as they fit the type).
  - `assigned` is the type judged, `format[/kind]`: `chart/sketch`, `chart`
    (scaled), `flow_graph/flowchart`, `table`, `labelled_figure`, or `picture`
    when nothing native was assigned.
  - Clearing a verdict stores `native: null`. The object's note carries any
    free text. A figure read as a `flow_graph` starts in the `flow_diagram` role,
    as a chart starts in `graph_sketch` or `graph_full`.
  - The block carries the verdict as `native_verdict` in the Human reading
    (`applyHumanHints`) and, alone of a person's hints, in Peep's reading of
    the same revision the corrections were made against
    (`applyNativeVerdicts`). Corrections made on an older extraction are not
    applied to a newer one, and an LLM's reading is never marked. `not_native`, `wrong_type` and `wrong_reading` make Native
    show the block's picture instead of the chart or flow graph, and a table's
    printed region instead of the rebuilt table (which stays when that region
    cannot be drawn). `right` changes no rendering. Developer mode's type tag
    names the verdict.
- **Question-level controls and one queue** (2026-12-21): the debugger is the
  one place to report an extraction problem. Its toolbar row holds **Everything
  right ✓** (the `question_check` the question page's quick **Looks right in
  Native ✓** also toggles) and a whole-question note, **Something else is wrong
  with this question…**, saved as a `question_flag`. In developer mode the
  question page's **Flag a problem…** and **Clear flag** are hidden; they stay
  without it. Neither table changed, so older flags and checks read as before.
  - Every save of changed corrections, and every note, is filed automatically in
    the library's `database/agent-reports.json`: one entry per source file,
    question revision and debugger session, replaced in place. A native verdict
    alone or a note alone files too.
  - The entry is `{key, source, revision, question, report?, corrections?,
    notes?, reported, status}`. `report` is the v7 text of §9.2 and
    `corrections` its JSON without page evidence (`originalEvidence`,
    `pageCaptures`, the run's `diagnostics_json`); `notes` is
    `[{note, view, noted}]`. `human_correction` keeps the full payload. The
    entry is a wrapper of the queue, not part of the report format, so it has
    no version of its own and changes none in §9.2.
  - A developer agent answers with `status` `addressed` (and `resolution`) or
    `deferred`; the debugger shows that answer on the question.

### 9.2 Report format v7 (`peep-extraction-intent`)

Additive `=` operations, keeping v5 and v6 readable. A new line type or
`expected` key takes the next report version and the next JSON version together
(v6 with JSON v4; v7 with JSON v5); readers ignore keys they do not know, so
older saved corrections load unchanged.

```
= format #812 smiles "[H]C([H])=C([H])[H]" depiction=displayed
= points-at #815 → #812@(212.4,388.0) element=stamen
= intent #812 deliberate_error basis=question_wording  note: "which diagram is wrong"
= intent #820 misreading_suspected  note: superscript looks like 2 in the PDF
= quantity #803[4:11] \pu{25.0 cm^3}
= native #830 right assigned=chart/sketch
= native #831 not_native assigned=chart/sketch
= native #832 wrong_type assigned=flow_graph/flowchart should-be=labelled_figure
= native #833 wrong_reading assigned=chart faults=axis,scale_values
```

`= native` (v7) is the person's verdict on the native type assigned to a
figure, table or graph (§9.1). `right` is an anchor: a later extraction should
not lose that reading. The others are extraction faults: the figure was
misidentified, or identified and misread.

Human hints keep their reading rules (`benchmark/extraction-errors.md`). A terse
or plain hint is probably incomplete, not an unusual convention. Under ⚛, plain
LaTeX means `\ce{}`. A plain number followed by a unit means `\pu{}`. A
`+` line states what is *printed*, never what is *correct*. Corrections to
meaning go in `intent`.

### 9.3 AI-document contract

- The namespace `peep.native.v1` is defined (`$defs/native_object` in
  `schema/ai-document/response.schema.json`): `{namespace, local_id, format,
  format_version, value, completeness, char_range, evidence, links, intent}`
  using the same registry and conventions; value shapes for `response`, `table`
  and `labelled_figure` are in `schema/native/`. Update `prompt.txt` with §5 conventions, the printed-not-correct
  rule, and "omit a native object rather than guess; mark partial".
- The `question_paper` profile (version 1, `questions`, `$defs/question`) lets
  an AI return a whole question interpretation that will project into an AI
  revision. Projection is not built yet (§11). The same validation applies:
  every object needs evidence, keys must resolve, and no current heuristic
  versions are copied onto AI work.
- AI-proposed intent always has a basis. `producer_judgement` from an AI is shown
  as the AI's opinion.

## 10. How an explainer or remixer consumes it

The serialiser (`webui/question-serialise.js`, read-only) produces one envelope
per question and revision. It is JSON for tools; a compact text projection for
prompts can be generated from it. The example below is an **original fictional
question**, not a transcription of any paper.

```json
{
  "peep_question": 1,
  "interpretation": {"producer": "peep", "run": 1412, "engine": "whiskers-js",
                     "components": {"written_artwork": 5, "written_notation": 10}},
  "source": {"document_sha256": "…", "pages": [5]},
  "question": "4",
  "parts": [
    {"path": "a", "marks": 1,
     "content": [
       {"type": "text", "printed": "A student sets up the circuit in Fig. 4.1 to measure the current in lamp L.",
        "evidence": [{"page": 5, "box": [56, 102, 520, 116]}]},
       {"type": "figure", "picture": "assets/figures/9f3c….svg", "caption": "Fig. 4.1",
        "format": "picture", "native": {"format": "netlist.electric", "version": 1, "completeness": "complete",
          "value": {"components": [
            {"key": "B1", "type": "cell", "value": "\\pu{1.5 V}", "terminals": {"+": "n1", "-": "n0"}},
            {"key": "S1", "type": "switch", "state": "closed", "terminals": {"a": "n1", "b": "n2"}},
            {"key": "L1", "type": "lamp", "label": "L", "terminals": {"a": "n2", "b": "n3"}},
            {"key": "A1", "type": "ammeter", "terminals": {"+": "n2", "-": "n3"}},
            {"key": "R1", "type": "resistor", "value": "\\pu{10 Ω}", "terminals": {"a": "n3", "b": "n0"}}]},
          "validity": {"validator": "netlist.electric@1", "status": "invalid",
            "findings": ["A1 is in parallel with L1, so it does not measure the current in L1"]},
          "intent": [{"intent": "deliberate_error", "element": "A1", "basis": "question_wording",
            "note": "part (a) asks what is wrong with the ammeter"}]},
        "evidence": [{"page": 5, "box": [140, 124, 430, 260]}]},
       {"type": "text", "printed": "State what is wrong with the position of the ammeter."},
       {"type": "response", "form": "lines", "lines": 2, "expects": "sentences"}]},
    {"path": "b", "marks": 2,
     "content": [
       {"type": "text", "printed": "The student corrects the circuit and records the readings in Table 4.1."},
       {"type": "table", "format": "table",
        "cells": [["potential difference / V", "current / A"], ["1.5", "0.30"], ["3.0", "…………"]],
        "cell_roles": [["header", "header"], ["given", "given"], ["given", "response"]],
        "column_quantities": [{"column": 0, "quantity": "potential difference", "unit": "\\pu{V}"},
                              {"column": 1, "quantity": "current", "unit": "\\pu{A}"}]},
       {"type": "text", "printed": "Calculate the resistance of the lamp when the current is 0.30 A.",
        "notation": [{"chars": [51, 57], "format": "quantity", "value": "\\pu{0.30 A}",
                      "printed": "0.30 A"}]},
       {"type": "response", "format": "response", "form": "line",
        "prompt": "resistance =", "unit": "\\pu{Ω}"}]},
    {"path": "c", "marks": 1,
     "content": [
       {"type": "text", "printed": "Balance the equation for the reaction of iron with oxygen.",
        "notation": []},
       {"type": "equation", "printed": "Fe + O2 → Fe2O3", "latex": "\\ce{Fe + O2 -> Fe2O3}",
        "validity": {"validator": "mhchem@1", "status": "invalid", "findings": ["Fe 1→2, O 2→3: unbalanced"]},
        "intent": [{"intent": "deliberate_error", "basis": "question_wording",
          "note": "the task is to balance it"}]}]}
  ],
  "unrepresented": [
    {"kind": "picture_only", "note": "no structured reading of figure 2 on page 6"}
  ],
  "alternatives": [{"producer": "human", "kind": "hints", "base_revision": 3,
                    "base_producer": "peep", "base_run": 1398, "created": "2026-12-20"}]
}
```

**Guide for the model** (`webui/native/guides.js`). The envelope's
`conventions.guide` tells a model that has never seen Peep how to read it:
`general` rules, `remix` rules, and `formats`, an entry for each format this
question uses, inline ones too. An entry has `fields` (the names the reading has in
the envelope), `read` (what they mean and what cannot be guessed), a made-up
`example` and `remix` (what must stay consistent in a changed question). Suko gets
only the `read` texts (`briefGuide`), after the question. A new or changed format, or
a change to what the serialiser emits for it, needs its guide updated with it;
`fields` is also how its use is found. In `unrepresented`, kind `picture` marks a
figure that has a structured reading, `picture_only` one that has none.

What a consumer can rely on:

- `printed` is always the paper's own text. `native.value`, `latex` and
  `notation` spans are readings of it. A span with `by: "second_reading"` is the
  maths second opinion's, over pieces the paper's text was left in. Today's serialiser emits flat items
  (tables: `cells`, `cell_roles`, `column_quantities`; responses: `form`,
  `prompt`, `unit`; figures: `labels` with `anchor`); the example below shows
  the intended richer shape, and the code is authoritative where they differ.
- `validity` says what software found. `intent` says why it may be so, and on
  what basis. The remixer keeps deliberate errors deliberate (it may produce a
  *different* wrong circuit for a new variant). The explainer says when content
  is invalid and unexplained.
- Quantities are addressable (`\pu{…}`), so a remixer changes `0.30 A` to
  `0.25 A` and recomputes, without touching symbols.
- `unrepresented` lists what exists only as a picture, so the consumer knows to
  look at the PDF or picture instead of assuming nothing is there.
- `mark_scheme` lists the linked answers by part. `text` and `guidance` are the
  cells' plain print; `points`, where the reading kept them, are the printed
  marks in order, each with `answer_runs` and `guidance_runs`: `{"text"}` and
  `{"latex"}` pieces that reproduce the cell with its formulas typeset
  (`schema/mark-schemes.md`, "Cell runs"). `answer_shared` marks a point whose
  answer is the one printed beside the mark before it.
- `alternatives` lists other interpretations, so a tool can ask for them. Human
  hints are offered as hints with their base, not as an answer key.

Part-level `intent` comes from the question's own wording (`content_intent`,
basis `question_wording`, component `intent_cues`). Version 1 detects only
`deliberate_error`, from sentence-initial cues such as "State what is wrong
with…" or "Balance the equation"; it prefers a missed cue to a wrong hint.
Element-level intent waits for stage 5.

### 10.1 Style-training export (later)

To draw remixed figures in the paper's house style, an LLM (or a fine-tuned
model) needs examples. The same serialiser can export, for each `complete`
native object:

- the evidence picture crop (SVG, or PNG at a stated scale);
- the native value;
- the layout hint;
- Peep's own native rendering;
- the format version, validator results and provenance.

This also serves as an evaluation set for the native renderers (§8.3).

Peep is a static browser app with no server, so the "endpoint" is:

- an in-app **Export** that downloads JSONL plus an assets folder, filtered by
  format, board, syllabus and years;
- the same function behind a Node CLI (`tools/`, beside `whiskers.mjs`) for
  scripted use.

A network API would need a server and is out of scope for static delivery.

Rules:

- Partial objects are excluded unless asked for.
- Human hints are exported only as labelled hints.
- Exports stay local and out of Git. Exam papers are copyrighted, so sending an
  export to any training service is the owner's explicit act, as with
  AI-document uploads.

## 11. Staged plan

Every stage is independently useful and reversible. Verification stays
proportionate (AGENTS.md); bank-integrity checks on pruning and schema upgrade
are the stated exception.

**Status (2026-12-20).** The numbered stages below are the original plan;
this list says what is done and what comes next.

- **Stage 1, done:** `webui/native/formats.js` (registry; `inlineFormat`
  classifies `content_math` spans as `latex`, `mhchem` or `quantity`) and
  `webui/question-serialise.js` (the §10 envelope). **Copy for LLM** copies the
  envelope of the interpretation shown; `webui/suko-tutor.js` reads it too.
- **`\pu{}` quantities, done** (`webui/whiskers/quantities.js`). Maths renders
  with MathJax and its mhchem extension (commit `3b5a888`).
- **Stage 2, done except as listed below.** The four §6.2 tables are in the
  schema, `ADDED_TABLES` and the snapshot copy order, and pruning deletes the
  native rows of pruned revisions. `webui/whiskers/records.js` produces:
  - a `response` object for each answer space (form, and unit as `\pu{…}`),
    with `prompt` and `unit` links to the printed text beside a typed answer
    line (`w =` … `cm`);
  - a `table` object with cell roles (`header`, `given`, `response`, `blank`)
    and column quantities from "quantity / unit" headers;
  - a `labelled_figure` object for each figure with labels: one `label` link
    per label, anchored where its leader line meets the figure when the
    written layout found one. A table's own cells and row letters are in its
    grid and make no `labelled_figure` (mcq_artwork 3).

  `readQuestion` returns them as `block.native`; the serialiser emits them.
  Labels are anchored from MCQ leader lines and arrowheads (`leaderOwner`,
  `arrowheadOwner` return the point) and from open-polyline leaders in every
  written figure group, windows and "complete the diagram" included. Raster
  answer lines take a prompt and unit from the text on their row.
  Components: `written_layout` 13, `written_artwork` 6, `mcq_layout` 19. The
  MCQ anchor and raster prompt/unit paths are not yet seen on a benchmark paper.
- **D1, done** (commit `898ba3d`): LLM, AI-document, human, approved and manual
  revisions, the bases LLM work read and the bases of human corrections are kept
  by pruning and never hold re-extraction. Annotations and approved scheme
  mappings still hold until they can follow a new revision (§12, still open).
  Pruning keeps every revision of the run a human correction refers to, not only
  the question it was opened from.
- **Stage 3 validators, done:** `webui/native/validators.js` checks `mhchem`
  (parse, atom and charge balance) and `quantity` (number and known units),
  versioned by the `validators` export in `versions.js`. The serialiser adds
  `validity` to each notation span on demand. Anything the parser does not
  understand is `unchecked`, never `invalid`.
- **Stage 4 contract, done (2026-12-20):** the AI `question_paper` profile
  (`peep.native.v1`, `$defs/native_object`, `schema/native/*.schema.json`,
  `example.question_paper.json`, prompt and README). Validation and projection
  wait for the paste/review screen (D4).
- **Stage 3 debugger, done:** format picker (LaTeX, mhchem, quantity) with live
  validation, "Is this how it is printed?" prompt (`printed: true`, report
  `note: as printed`), intent menu, points-at (right-click a piece, Points at…, click the figure),
  report v6 (corrections JSON v4). Saved `chemistry: true` still reads as `format: mhchem`.
  Native reading verdicts in the islands view (2026-12-21): report v7 (corrections JSON v5), §9.1.
- **Stage 4 human hints, done:** the Human view applies exclusions, intent and
  validated notation from merged debugger corrections over their base; other
  hints are shown beside their blocks; stale when the base is not the current
  head; no re-base yet.
- **Stage 3 `intent_cues`, done:** deliberate_error from question wording
  (cambridge/en data in `webui/whiskers/intent-cues.js`), landing with the
  chart axes so the written library is re-extracted once.
- **Stage 5 chart axes (written):** `written_chart` v1, partial whenever a series
  is plotted; labels link to axis and tick element keys; lands with
  `intent_cues` in one written re-extraction.
- **MCQ chart axes, done:** `mcq_chart` v1 (merged 2026-12-21, riding the `page_text` 8 re-extraction); shares `chart-axes.js`, so changes there bump `mcq_chart` as well as `written_chart`.
- **MCQ chart series, done:** `mcq_chart` v2 reads plotted series through
  `chart-series.js` (not forked; `chart_series` stays written-only). A series
  drawn in one path with the axes is read from the segments the axes left; a
  path drawn across the four option graphs is read by its pieces; axes beside a
  plotted line of their weight are the pair meeting at the corner; a corner "0"
  is not the origin of an axis that prints its own zero; a tick mark within the
  label's own box confirms the label (MCQ label boxes sit about 1.3 pt off).
  Precision over recall: no chart when a labelled tick has no mark, tick labels
  are rotated (0654_s23_qp_11 Q13), or a two-line label's lines take different
  parts (read whole instead: "tented arch", 0654_s23_qp_12 Q11); never complete
  while ink reaches into the plot from outside the figure. Read in 39 MCQ
  papers: velocity–time lines (0625_s23_qp_22 Q3, 0625_w22_qp_22 Q2 A/B/D and
  0625_w22_qp_23 Q2 complete; 0625_s25_qp_22 Q3), decay curves (0625_w22_qp_21
  Q39, 0625_s23_qp_23 Q36, 0654_s23_qp_12 Q39, 0654_w24_qp_11 Q40), points with
  a curve (0654_w23_qp_12 Q8) and bars (0654_s23_qp_12 Q11). Left: a
  line on the plot's edge is not ink (0625_w22_qp_22 Q2 C); the wave
  0625_s22_qp_21 Q21 has unconfirmed ticks. Qualitative sketch graphs are
  done (2026-12-21, `mcq_chart` 6, below). Dash caps and thousands separators are done
  (2026-12-21, below).
- **D2, done:** the interpretation switch defaults to LLM, then Peep, then
  Human, and tints the alternatives by age.

- **Stage 5 renderer:** native charts (axes, grid, ticks, captions) with the
  paper picture underneath for plotted data; Paper | Native switch on questions
  with a native chart.
- **Stage 5 plotted series (written), done (2026-12-20):** `chart_series` v1
  (depends on `written_chart`) reads point markers, lines and curves into data
  coordinates (§5); empty grids stay empty, and unreadable marks become an
  `unrepresented` note. The serialiser gives each series its evidence box and
  lists unread series under `unrepresented`; the renderer draws the series and
  drops the picture for `complete` charts. Adding the component re-extracts the
  written library once. Checked with `tools/whiskers.mjs extract` on six
  written papers; not yet seen in a browser.

**Original follow-ups (2026-12-20):**
1. **Stage 2 remainder:** label → element keys is done for written charts
   (tick and axis keys); other figure formats follow with stage 5.
2. ~~**Paper | Native switch**~~ — done with the chart renderer (stage 5 above).
3. **Stage 3 remainder:** none in the debugger (picker, intent, points-at and
   report v6 done). `intent_cues` (deliberate_error from wording) lands with
   `written_chart` in one written re-extraction; spot-check its first real row.
4. **Stage 4 remainder:** a re-base tool for stale human hints, and applying
   more hint kinds (roles, ownership, grouping, points-at, artwork) once they
   can be applied safely. The AI `question_paper` contract (`peep.native.v1`) is
   done; its validation and projection wait for the paste/review screen.
5. **Stage 5** figures by priority, then **stage 6** style-training export.
   Done (2026-12-20): `written_chart` v2 reads stacked and fraction captions,
   `%` and word units, runs of tick labels set as one label, and heavy
   gridlines off the ticks (`major_at`); checked with `tools/whiskers.mjs
   extract` on nine written papers, not in a browser.
   Done (2026-12-20): **number lines** (§5): `written_chart` 3 reads a
   one-axis `kind:"number_line"` chart, `chart_series` 2 its intervals, rays
   and points, and `written_artwork` 7 owns the labels under it (en-dash
   minus, a label box starting just above the figure's edge, labels the figure
   already owned through tick "leaders") and the variable letter past the
   arrow. A blank number line also gets a `response` (`number_line`,
   `drawing`). The native renderer draws the line, arrowheads, ticks, labels,
   variable, intervals, rays and circles. Checked with `tools/whiskers.mjs
   extract` on 0580 papers (five drawn inequalities, two blank lines) and
   by rasterising the renderer's SVG outside the browser; not in a browser.
   Number lines left: marks between ticks; open-V arrowheads; vertical scales; MCQ
   number lines (with the mcq pipeline).
   Done (2026-12-20): **bar charts, histograms and keys** (§5):
   `written_chart` 4 reads categorical axes, `chart_series` 3 bars (single,
   grouped, stacked, horizontal) and histograms, and a key inside the chart's
   figure, and `written_artwork` 8 owns category rows, captions and key
   labels. Checked with `tools/whiskers.mjs extract` on 20 0580 papers
   (bar charts 0580_w23_qp_31 Q3(a), 0580_w23_qp_32 Q1(a), 0580_w25_qp_11 Q10,
   grouped 0580_s25_qp_33 Q12 and 0580_w23_qp_33 Q4(d) (horizontal, with key),
   stacked 0580_m25_qp_22 Q11 (with key); histograms 0580_w24_qp_42 Q5(c),
   0580_s25_qp_43 Q24, 0580_w23_qp_41 Q7(b), 0580_w25_qp_42 Q16; blank grids
   0580_m24_qp_42 Q3(c), 0580_m23_qp_32 Q1(d)(ii)) and by rasterising the
   renderer's SVG outside the browser; not in a browser.
   Bars left: letters on bars (0580_w25_qp_42 Q16), category
   labels merged upstream ("Wednesday Thursday", 0580_m24_qp_32 Q4), blank bar charts
   with no numeric scale, unitless captions on charts without bars, pie
   charts and box plots.
   Charts left: MCQ series gaps (§11 MCQ chart series), keys of
   line and point series, marker glyphs, series on charts whose axes
   are not read, AI and human series (with the paste/review screen), and a
   browser check of the Native series drawing. Captions left: unitless
   quantities ("refractive index"), scaled units ("/ × 10⁻⁷ m"), and a
   middle gridline weight.
   Done (2026-12-20): **directed graphs** (§5): `flow_graph` v1 (depends on
   `written_artwork`) reads flowcharts, boxed food webs and cycles, process
   diagrams and food chains or webs of bare names; `written_artwork` 9 owns
   flowchart decision lines ending in "?" that are names joined by operators
   ("Limit – 1?", "IS C = 5?"). The serialiser emits `flow_graph` with node
   text and edge labels; the Native view draws complete graphs. Checked with
   `tools/whiskers.mjs extract` on 18 0478 and 0654 papers (complete:
   0478_s24_qp_21 Q6, 0478_m25_qp_22 Q7, 0478_s25_qp_21 Q10, 0478_s23_qp_22
   Q9, 0478_w25_qp_21 Q7, 0654_s24_qp_43 Q10(a), 0654_s24_qp_41 Q10(a),
   0654_s19_qp_43 Q2; partial: food webs with pictures or unresolved arrows),
   by Paper view before and after on 0478_s24_qp_21, and by rasterising the
   renderer's SVG outside the browser; not in a browser.
   Graphs left: empty answer boxes as nodes (0625_w18_qp_33 Q4(a)), drawing
   answer spaces inside nodes in Native, curved state-change
   arrows (none found in local written papers), food-web `meaning` and
   `organism` shapes, MCQ flowcharts (done 2026-12-21, `mcq_chart` 5), AI and human graphs, and
   a browser check.
   Done (2026-12-20): `flow_graph` 2 links text that the figure left unowned
   to the node whose box outline alone holds it (D7; role `node_text`, an
   empty node-like box becomes a node); ownership and Paper are unchanged.
   `unowned_text` is gone from 0478_s21_qp_21 Q5, 0478_s24_qp_23 Q5,
   0478_w25_qp_22 Q5 and 0478_w25_qp_23 Q6 (still partial for other reasons);
   0478_s23_qp_21 Q7 is complete. Native composites such text in its box and
   leaves it out of the question text (`webui/app.js`); Paper is unchanged.
   Not checked in a browser.
   Done (2026-12-21): `flow_graph` 3 follows long gaps (an end pointing
   straight at one node within four lines, nothing on the way), attaches
   pictures above, below or behind a node that carry no other label (wider
   for short names; ground lines and backdrop rasters no longer join
   pictures), treats an empty outline inside a name's picture as that picture,
   and reads a text "→" between two nodes as an edge (role `edge_arrow`).
   The kernel passes the question's answer spaces: one inside a node's box
   is linked to it (role `node_response`), and any answer space on the
   figure leaves the graph partial (`answer_space`), since Native does not
   draw it in place. Ownership and Paper are unchanged. Checked by eye against page renders:
   0654_s23_qp_42 Q7(a) 12/12 edges (was 10), 0654_s20_qp_42 Q7(a) 5/5 (was
   3), 0654_s22_qp_42 Q4(a) 7/7 with labels A–E (was none), 0654_s19_qp_43
   Q4(a) 7/7 (was 6), all partial for `picture` only; state changes
   0654_s20_qp_42 Q2(a)(i) 4/4 with boiling and freezing (was 2) and
   0654_s23_qp_41 Q2(a)(i) 4/4 with melting and condensing (was none), partial
   for `picture` and `answer_space`; 0654_s21_qp_41 Q10(a) 8/8 (was 7), its
   four blanks linked to their boxes, partial for `answer_space` only.
   0654_w24_qp_31 Q8(a)(i) and the eight complete graphs listed above are
   byte-identical; no new graphs on the other figures of 22 0478, 0625 and
   0654 papers. Not checked in a browser.
   Done (2026-12-21): **assignment arrows in flowcharts and pseudocode**
   (browser check of 0478_s24_qp_21 Q6). The "←" of "Count ← 1" is drawn
   as a filled outline in the blank run of a Courier line, so it was in no
   text: Paper showed it in the picture and Native, which draws the graph
   without that picture, left a gap; the pseudocode's arrows were split off
   as an empty figure. `glyphs` 13: the two arrow shapes are reviewed
   "path:" entries in `webui/whiskers/glyph-outlines.js` (read as U+2190,
   confirmed against the page), `readDrawnGlyphs` splits a span at the
   blank run a read drawing sits in ("Count", "←", "1"). The drawn glyph
   is not monospace, so its line is no longer a `code_line` (marking it one
   kept pseudocode pieces on separate lines in Paper). Node text now
   reads "Count ← 1", "Numbers[Count] ← Numbers[Count + 1]"; the empty
   arrow figures are gone, and a false blank read from indentation in
   0478_s23_qp_22 line 15 is gone. Flow-graph objects and links are
   unchanged. Pseudocode lines that layout already split at the arrow stay
   split, the arrow joining the nearer piece ("Total" | "← 0"). Unknown
   shapes stay drawings; other arrow drawings need their own reviewed
   entry (none in 0478_m25_qp_22, 0478_s25_qp_21, 0478_w25_qp_21 or
   0478_s24_qp_11). The style-sheet switch now reaches flow graphs: their
   composited figure (picture and labels) is sized by
   `--paper-px-per-pt` and its labels take `--paper-ink`; stroke widths
   already followed `--paper-stroke-scale` inside the picture, too thin
   to see. Checked with `tools/whiskers.mjs extract` on 11 papers:
   0478_s24_qp_21 and 0478_s23_qp_22 changed as described; 0478_m25_qp_22,
   0478_s25_qp_21, 0478_w25_qp_21, 0478_s24_qp_11, 0654_s24_qp_43,
   0654_s19_qp_43, 0580_s21_qp_43, 0625_s24_qp_22 and 0654_m24_qp_12 are
   byte-identical apart from version stamps; and in a headless browser
   (Paper, Native, Large print) on 0478_s24_qp_21 Q4 and Q6. The
   reviewed chemistry drawings (8780_w11_qp_1) were not rerun: no local copy.
   Done (2026-12-20): **axis titles** (§5): `written_chart` 5 reads
   `quantity [symbol] / unit`, `(unit)` and `in unit` titles with the
   per-language quantity table `webui/whiskers/quantity-names.js` (quantity
   words → usual symbols → units), so "speed m / s" is speed in \pu{m/s}
   and "time t / s" is time, symbol t, in \pu{s}; an undecided split keeps
   the printed `title`. Unitless titles ("Cumulative frequency") are read on
   every chart when centred on their axis, and a letter past an axis end is
   that axis's `symbol` (the histogram `variable` before). The renderer shows
   titles as printed ("time *t* / s", "Height (cm)") and end symbols past the
   arrow. Checked with `tools/whiskers.mjs extract` on 14 papers and by
   rasterising the renderer's SVG outside the browser; not in a browser.
   Titles left: no local chart prints a quantity, symbol and unit other than
   "time t / s" (0625_s25_qp_42 Q1), so "mass m / kg"-style resolution is
   checked only through that one; italic evidence is often missing (subset
   fonts), so step (4) rarely applies; the quantity table is English only;
   stacked titles render on one line. Arrowheads of complete charts are
   drawn since 2026-12-21 (below).
   Done (2026-12-20): **D7 chart decisions** (§5, §8.3, §12): in Native a
   `partial` chart shows the paper picture only; the read-over-picture
   overlay is `renderChart`'s `overlay` option, kept for the debugger's
   future Native panel (none exists yet). `chart_series` 4 records paint
   order (`layout.grid.over_bars`, drawn by the renderer), point labels as
   `annotations` (0654_m24_qp_42 Q3(a) "X" at (5.0, 12.0), now complete), a
   key printed as separate figures (0580_s25_qp_33 Q12, series now "Week 1"
   and "Week 2") and the marks of schematic number lines; `written_chart` 6
   reads those lines (0580_s21_qp_43 Q7(a), 0580_w22_qp_41 Q3(a), both
   complete intervals); `written_artwork` 10 lets an arrowed axis run to
   562 pt (the histogram 0580_s23_qp_41 Q5(b) now has axes, partial for its
   one drawn block) and owns a schematic line's two end values. Checked with
   `tools/whiskers.mjs extract` on 11 papers (guards 0654_s23_qp_41,
   0625_s22_qp_43, 0580_m25_qp_22, 0580_w25_qp_22, 0625_s25_qp_42 unchanged
   apart from `over_bars` on 0580_m25_qp_22 Q11), Paper view before and after
   on the changed figures, and by rasterising the renderer's SVG outside the
   browser; not in a browser.
   D7 left: annotations beside line or curve ends and on bar charts; a
   debugger Native panel to host the overlay. The paper sheet itself is done
   (§8.3, D6); dashed gridlines are done (below).
   Done (2026-12-21): **chart fields** (§5): `written_chart` 8 records dashed
   gridlines (`layout.grid.dashed`), printed arrowheads on 2D axes
   (`layout.axes[key].arrows`, tip drawn two thirds of a head past the line
   end) and reads tick labels grouped by narrow spaces ("10 000");
   `chart_series` 5 leaves dashed construction lines and their caps out of
   the line count, joins a line's pieces listed in either order and never
   takes a round dot at an axis end for an arrowhead; `mcq_chart` 3 follows.
   `chart.js` draws both fields with the paper sheet (`--paper-grid-dash`).
   Checked with `tools/whiskers.mjs extract` on 17 papers against main:
   dashed grids and `max` arrowheads on both axes of 0580_s21_qp_43 Q3(b),
   Q3(d) and 0580_s23_qp_41 Q5(a), Q5(b), Q6(a), Q8(b) (all dotted on the
   paper; no `min` arrows, none printed, also where the axes cross in Q6(a)), the y arrow and dashed grid of 0580_w23_qp_31
   Q3(a), the dotted grid of 0580_m25_qp_22 Q11 (drawn as separate dots);
   no arrows on 0654_s23_qp_41, 0625_s22_qp_43, 0654_m24_qp_42,
   0625_s25_qp_42 or any MCQ chart. MCQ: 0625_s24_qp_22 Q37 (y 0–10 000) and
   0625_m25_qp_22 Q40 (y 0–25 000 000) now have charts with their dots and
   curve or line (partial: a y caption and a "10²⁵ m" unit unread);
   0625_s24_qp_23 Q4 reads its line (0,0)–(15,20)–(30,20)–(35,15)–(45,15)–(50,0),
   partial for its dashed reading-off lines; 0625_s22_qp_23 Q40 reads its
   decay curve (pieces listed right to left, not dash caps), partial for its
   uncaptioned y axis. Every other chart object in the 17 papers is identical
   apart from the new fields. Native SVG rasterised in headless Chrome
   outside the app; not checked in the app. Not exercised: a run of separate
   short dashes as a construction line (no local case), grids mixing solid
   and dashed lines of one class, open "V" arrowheads (not recorded).
   Done (2026-12-21): **one-line scales in MCQ** (`mcq_chart` 4). A printed
   scale with no arrowheads (a ruler's or meter's edge) is read as a
   `number_line` with `scale: true` by the same `readNumberLine` in
   `chart-axes.js` (MCQ only, through `chartOfBlock`'s `scales` option):
   three or more labels in an arithmetic progression under the edge, each
   beside the longest tick hanging from the edge within its height, all at
   one shared offset (within 1 pt; a ruler prints its numbers just right of
   the ticks), every tick snapped, minor ticks on a lattice of the major
   step. The ruler's other edge and the end strokes of its frame are allowed;
   an object's edge standing on the ruler is not a tick. Withheld whenever a
   numeric label in the row is not one of the scale's (the thermometer
   0625_s22_qp_22 Q16 sets "90 100" as one label, so no scale is stored).
   What stands on a scale (balls, a rod) is not read as marks and the unit
   ("cm") stays a plain label, so these are partial; `records.js` gives a
   scale no drawing response. Read: 0625_w25_qp_12 Q2 (0–7 cm, mm minor
   ticks, edge from −0.23 to 7.47) and 0625_w25_qp_13 Q2 (damaged ruler,
   1–8 cm, minor 0.2). Checked with `tools/whiskers.mjs extract` on 18 MCQ
   papers (0625 2022–2025) against main: the other 16 identical apart from
   the `mcq_chart` version in `extraction_run`. Page crops with the stored
   ticks overlaid were inspected; Native not checked in the app (the
   renderer centres the labels under their ticks). Left: thermometers and
   other scales whose labels are joined or whose edge is a rounded tube,
   vertical scales (measuring cylinders), arcs (meters).
   Done (2026-12-21): **partial food web and ruler rechecked; no
   regression.** Both were partial when written up and still are, for the
   same unread ink, so nothing was changed. 0654_s23_qp_42 Q7(a) (flow_graph
   3, b050918, and main 5e930e3): 9 nodes, 12/12 edges, partial for
   `picture` only. The organism drawings (eagle, snake, rat, frog and the
   rest) are attached to their nodes but not stored. Native does not draw
   them, so the figure is withheld and Paper shows. "12/12 edges" in the
   flow_graph 3 entry counts edges and does not mean complete. It would
   become complete only if Native showed each node's picture (for example
   as a Paper crop); that is a design choice, not a reading fix.
   0625_w25_qp_12 Q2 (mcq_chart 4, b0ae419, and main): the 0–7 cm scale
   is read in full. It is partial because the five ball-bearings and the two
   dashed lines that bound them stand on the ruler unread, and "cm" is left
   as a plain `label` link. It has no series, so Native keeps the picture.
   The scale branch stored no `unrepresented` entry (`unread_marks` since
   `mcq_chart` 10).
   Done (2026-12-21): **MCQ flowcharts** (`mcq_chart` 5). A multiple-choice
   figure that is not a chart is read by the written papers' `flowGraph`
   (`flow-graph.js`) through `mcqFlow` in `mcq-chart.js`, from the figure's
   owned labels, the question's other text blocks (D7 box text) and the
   strokes inside its box; an MCQ passes no answer spaces. Changes to
   `flow-graph.js` now bump `mcq_chart` as well as `flow_graph`. Two MCQ
   rules on top: ink reaching into the figure from outside it (a stroke drawn
   across several figures) leaves the graph partial (`outside_ink`), and no
   graph is stored when a linked label holds an arrow among words (a drawn
   arrow read as a glyph and set in one block with a name, "→ green
   anaconda", 0654_s24_qp_23 Q12: withheld, its labelled figure unchanged).
   Read, checked by eye against page renders with the stored nodes, wires
   and arrowheads overlaid: food webs 0654_m24_qp_12 Q12 (9/9 edges) and
   0654_s23_qp_23 Q12 (12/12), carbon cycles 0654_s24_qp_23 Q13 (10/10, edge
   labels A–D) and 0654_w24_qp_11 Q13 (8/8, "X"), the chemistry flowchart
   0654_m22_qp_22 Q27 (6/6) and the four option flowcharts of 0654_s22_qp_21
   Q13 (5 edges each), all complete; 0654_s23_qp_23 Q5, a diagram the MCQ
   layout splits into two figures, gives two partial fragments of one edge
   each (both edges true; the arrow between the fragments and the one-letter
   node "Y" are unresolved). Food chains printed as text ("plant → insect →
   …") stay text. Checked with `tools/whiskers.mjs extract` on 16 MCQ papers
   against main: changes only in native objects (the new `flow_graph`
   objects take over the figures' labels from `labelled_figure`); the other
   10 (0654 s20/11, s24/11, w24/23, s25/11, s25/21, s25/23; 0625 w25/12,
   s24/22, s22/23, s24/23) identical apart from the `mcq_chart` version.
   Not checked in the app. Left: the decision shape follows the written rule,
   so the diamonds round "fermentation" and "process Y" (0654_m22_qp_22 Q27,
   processes, not questions) are stored as `decision`; MCQ layout splitting
   one diagram into several figures; labels joined with a glyph arrow.
   **MCQ number lines** need no new code: a number line with arrowheads in an
   MCQ figure goes through the same `readNumberLine` (via `chartOfBlock`) and
   `chartSeries` as on written papers, but a narrow text search of 0625 and
   0654 MCQ papers found none with arrowheads, so the route is unexercised.
   Done (2026-12-21): **MCQ sketch graphs** (`mcq_chart` 7). When no scaled
   chart, number line or scale reads, `chartAxes` (`chart-axes.js`, MCQ only
   through `chartOfBlock`'s `sketch` option) takes the same single pair of
   meeting axes as unscaled: each axis prints at most a "0" at the origin
   (claimed as the tick `tick:x:0`, with the short marks across the origin),
   both axes need a title (a quantity in words, or "quantity / unit"; words
   need not be centred and may sit level with the origin "0", past the x
   arrow or over the y arrow) and arrowheads at both far ends or a printed
   origin. `mcq-chart.js` reads the series with `chartSeries` through unit
   axes (0 at the origin, 1 at each axis line's far end), so points are
   axis fractions (`coordinates: "axis_fraction"`); one or two full-span
   level lines are lines there (three or more are still a grid).
   `sketchShape` (`chart-series.js`) says the shape (§5) only when the
   geometry is plain: pieces split at corners (any turn over 3° on straight
   segments; on curves a turn over 25° that outweighs its neighbours twice,
   or the ends of a drawn straight segment) and at a curve's one turning
   point, each straight or bending one way and monotonic; else no `shape`.
   No shape for lines meeting end to end (waves read in pieces); upright
   lines (an "Eₐ" arrow) are dropped as unread marks. Precision over recall
   (manager review): a line keeps its points only when its shape is confirmed;
   inflected curves and energy profiles are unread marks. Step lines (a
   straight upright piece is a vertical jump) and waves (three or more
   alternate humps, each one crest, from and back to the axis, touching it
   between humps for at most 1 pt) are read (`mcq_chart` 21, 0654_w18_qp_12
   Q28 A, C and Q36); a Bézier is sampled at its turning points so crests
   read at their printed height, and tick marks drawn in a wave's own path
   are not the wave (`chart_series` 13). No chart when a title
   line has text it does not own set just above or below (a longer title
   split by the layout). Sketches are stored `partial` because the renderer
   could not then draw unscaled series; it now draws a sketch whose lines
   were all read (§8.3, `drawableChart`, no version bump). The next
   `mcq_chart` bump made for another reason should store such sketches
   `complete`. Checked with `tools/whiskers.mjs extract` on 19
   papers against the branch base: 72 sketch charts in 14 papers, 54 with
   a shape on every line; overlays of the stored axes, points and shapes on
   page renders inspected for 0625_w22_qp_12 Q12, 0625_w23_qp_21 Q3,
   0625_s24_qp_21 Q11 and Q27 (lines crossing zero, along the axis),
   0654_s25_qp_21 Q14 (three-segment heating curves, no origin "0"),
   0654_w23_qp_11 Q4 (∩ and U enzyme curves; the two with inflections get
   no shape), 0654_s22_qp_21 Q5 (A, C; B and D withheld: "rate of" is not
   owned by their figures), 0625_w22_qp_22 Q40 (decay to background),
   0625_w22_qp_21 Q30, 0625_w22_qp_22 Q31 and 0654_m23_qp_12 Q35 (waves:
   points, no shape), 0654_w22_qp_23 Q19 (energy profiles: S-shaped, no
   shape) and 0625_w24_qp_23 Q10 (gridded, `too_many_lines`). Guards
   0625_s23_qp_22, 0625_w25_qp_12, 0654_m24_qp_12, 0654_s23_qp_12 and the
   written 0625_s22_qp_43 identical apart from the `mcq_chart` version. Not
   checked in the app. Left: inflected curves
   (S shapes, skewed humps; read since `chart_series` 10 when each side of one
   inflection per piece bends clearly; several inflections in a piece, waves); a printed grid on an unscaled sketch (recorded
   nowhere; its lines stay `too_many_lines`); keys of line styles on
   sketches; axis titles the MCQ layout leaves unowned (0625_w23_qp_21 Q2
   "speed / m/s"); written-paper sketches.
   Done (2026-12-21): **MCQ sketch titles and completeness** (`mcq_chart` 8).
   Split titles: the MCQ layout leaves a two-line axis title in pieces when
   its option slots or caption grouping cut it. In 0654_s22_qp_21 Q5 "rate
   of" of B and D sits 2 pt left of the midway cut between the option
   letters, so it went to option A/C and to A's/C's figure (whose box
   reaches over it), where their charts left it an unplaced `label`; in
   0625_w23_qp_21 Q2 "speed" over "m / s" (a fraction-bar caption, centred)
   was not grouped by `unscaledAxisCaption` (`mcq-labels.js`, which groups
   only left-aligned lines), so each line alone matched and neither was
   owned. `claimSplitTitles` (`mcq-chart.js`, run by `kernel.js` before the
   charts) lets a sketch take back one-line text it does not own when the
   text is set line over line with a title line it owns (or, wholly loose,
   ends beside the figure's left edge, its middle level with the figure),
   aligned left, centre or right; loose text must be in the figure's option
   (or neither in one), text another figure owns only when that figure's
   chart leaves it unplaced. Two candidates for one place or two loose
   groups take nothing, and the lines move (owner and option) only when
   the figure's chart is then a sketch linking every one as an axis title.
   Completeness: a sketch with nothing `unrepresented`, no unplaced label
   and only lines and curves in axis fractions is stored `complete`
   (`drawableChart` keeps reading `mcq_chart` 7 runs). Ink from outside the
   figure reaching into the plot now records `outside_ink` instead of
   leaving a partial chart with no reason. Checked with
   `tools/whiskers.mjs extract` on 10 papers against the branch base:
   0654_s22_qp_21 Q5 B (hump: axes, `unread_marks`, partial) and D
   (complete) are new charts, A and C complete (their unplaced "rate of"
   gone); 0625_w23_qp_21 Q2 is a new sketch, speed in \pu{m/s} over time
   in \pu{s}, its curve's four pieces shaped, partial for the section
   letters A–D on the curve; sketches that were fully read became
   `complete` (0625_w23_qp_21 Q3, Q11; 0625_w22_qp_12 Q12; 0625_s24_qp_21
   Q11, Q27; 0654_s25_qp_21 Q14), nothing else changed. Guards
   0625_s23_qp_22, 0625_w25_qp_12, 0654_m24_qp_12, 0654_s23_qp_12 and the
   written 0625_s22_qp_43 identical apart from the `mcq_chart` version.
   The new charts were rendered beside page crops and inspected outside the
   app; not checked in the app. Not exercised: `outside_ink` on a chart (no
   case in the 10 papers); IB papers. Left: split titles of scaled charts
   and x titles left loose under a figure.
   Done (2026-12-21): **IB multiple choice, first coverage** (`ib_mcq_layout`
   2; no shared component bumped). `tools/whiskers.mjs extract` on 12 IB
   Paper 1 / 1A papers (Physics M21 TZ2 HL, M22 TZ1 SL, N23 TZ1 HL, M24 TZ2
   HL, M25 1A TZ1 HL; Chemistry N21 SL, M23 TZ2 HL, N24 HL, M25 1A TZ3 SL;
   Biology N22 HL; SEHS M22 HL; Design technology M23 TZ1 HL): all succeeded,
   labels 1..n, 450 questions, 373 figure and graph blocks, no flow graph or
   scale. Questions without choices A–D 18 → 11; scaled charts 3 complete + 6
   partial, unchanged (a wrong one the fix exposed is withheld, below);
   sketches 3 → 5; one number line. Three IB
   defects, fixed in the board module with a convention the shared MCQ
   layout reads; Cambridge paths are unchanged:
   - Option letters followed by a control glyph ("A.\b", U+0008, May 2021
     Physics) were not options: 11 of 40 questions had no choices and their
     letters became figure labels (4 still have none; those and the 7 in
     other papers were not inspected). `optionLines` ignores control characters;
     a line of nothing but control glyphs (a lone "\b" stored as text in the
     last question of 7 papers) is furniture.
   - IB prints each letter at the left of its option ("A." beside its own
     graph's y axis), but slots were cut midway between letters and text went
     to the nearest letter, so in every 2 × 2 grid of graphs the right part of
     A's graph and its x-axis label joined B's figure (M22 Q8 "s", M24 Q24,
     Q33, Q35 "t", "2T", M25 Q13, N23 Q2, Q6, Q36, N21 Q29). `optionLines`
     now marks dotted letters `leads`; when every printed letter leads,
     `questionLayout` cuts a row's slots just before each next letter
     (`artworkSlots`) and gives content to the row's last letter on its left
     (`choiceFor`, `textChoiceFor`, `choiceCaptions`). Bare letters (positions
     A–D on one drawing, M24 Q30) are not marked and read as before. With whole
     figures, M25 Q33 A and C read as sketches (increasing with decreasing
     gradient; constant).
   - Whole figures exposed a wrong chart: M22 Q16 A stored its y axis as
     categories "I" and "I₀" (the axis symbol and a symbolic tick). IB labels
     axes with italic symbols, so with the board's `symbolLabels` `mcqChart`
     stores no chart whose category is an italic one-letter symbol.
   Checked: page renders with the stored figure boxes, labels, axes, ticks and
   sketch lines overlaid for M22 Q8 and Q16, M24 Q30 and Q35, M25 Q33, N21 Q29
   and Q30, M21 Q3 and Q7, N23 Q8 and Q11, N24 Q27; the other IB questions
   compared before and after (text and figure ownership, only the changes
   above). Cambridge guards 0625_s23_qp_22, 0625_s24_qp_21, 0625_w22_qp_22,
   0654_m24_qp_12, 0654_w22_qp_23 and 0654_w23_qp_11: records identical, only
   the registry listing in `provenance` (`ib_mcq_layout`) differs. Not checked
   in the app. Left (IB): axes titled only by italic symbols at their ends (V,
   t; Eₖ, s; P, V; p, pV; I, θ) and symbolic ticks (T, 2T, I₀, x₀) are not
   sketches (most IB Physics option graphs, M22 Q8, M24 Q35); letters centred
   beside their graphs cut rows at the letter's top (N21 Q29 D's upper half
   in B's figure); choice tables with a double rule are one figure with the
   letters as labels (M21 Q3, Q14, Q17, Q29, Q33, Q37); y tick columns set
   as one block without confirmed marks (N22 Q6, Q8, M25 Q31) and an axis
   crossing mid-height (M22 Q13) give no chart; questions whose letters
   label one drawing keep it split into choice pieces (M24 Q30, before and
   after). Shared readers, also Cambridge: "m/z" is read as symbol m with unit
   "\text{z}" (N21 Q30: a one-letter word unit is accepted); the top axis of
   two stacked graphs in one figure is a number line with an unprinted dot at
   0 (N23 Q11). Both stored, partial; fixing them bumps `mcq_chart` (and
   `written_chart` for the first).
   Done (2026-12-21): **error bars** (`chart_series` 6, `mcq_chart` 9; §5).
   IB Biology M25 Paper 1B TZ2 HL Q4 (and the SL paper's same graph) prints
   a filled dot as a fill and an outline (two paths), and each capped
   error bar as three strokes (bar, two caps) painted twice over. The
   dots read as two series (`circle` and `dot`); bars of 10 pt or less were
   unread marks and the two longer ones were each read twice as `line`
   series (four lines), so Native drew stray lines and no bars. Now the dots
   are one series with `errors`, the stray lines are gone and nothing is
   unread; the chart stays `partial` because its x title "Laccase
   concentration / mg ml⁻¹" is not read. N23 Paper 3 HL (TZ1 and TZ2) Q18
   reads half bars (`[null, high]`) on its dot series; its square markers
   and their bars stay unread. `chart.js` draws the bars (class
   `error-bar`, width and colour from the series rules of the sheet).
   Checked with `tools/whiskers.mjs extract` on 11 papers against the
   branch base: the target, IB Biology M25 1B TZ2 SL, N23 P3 TZ1 and TZ2
   HL (also dots merged on Q11's scatter), M24 P3 TZ2 SL; guards
   0625_s22_qp_43, 0625_w22_qp_21, 0580_w24_qp_42, 0654_s23_qp_42, IB
   Physics P1 M22 TZ1 SL and N23 TZ1 HL identical apart from the version
   fields (M24 P3 too: its error bars are on bars or have no chart). The
   target's Q4 and N23 Q18 were rendered beside page crops outside the
   app; not checked in the app. Left: error bars on bar charts (M24 P3 Q2,
   Q15: one-sided, from the bar top), horizontal bars, square and triangle
   markers.
   Done (2026-12-21): **scale reasons, axis-foot labels, nested keys, value
   resolution** (`mcq_chart` 10, `chart_series` 7). A printed scale with ink
   standing on it now records `unread_marks` (0625_w25_qp_12 Q2 had none).
   On MCQ graphs the other axis confirms a tick label printed at its foot
   when no mark does (within 1 pt, as marks are): IB Biology P1 N22 HL Q6
   and Q8 (SL Q9, Q12 right graph, Q28) had no chart only because the first
   x label ("4", "400") or the y "0" sat 0.3–0.8 pt off the other axis. Ink
   inside a figure set within the graph (N22 Q6's key markers, its own
   figure block) is not read as the chart's: the key dot was a point at
   (7.5, 4.7). Values snap to a tenth of the step only when that is 1, 2 or
   5 times a power of ten, otherwise to that power (a step of 4 snapped to
   0.4 could not hold 15 or 150: 0625_w25_qp_12 Q14 bar D 148 → 150, SL Q28
   14.8 → 15). Checked with `tools/whiskers.mjs extract` on 19 papers against
   the branch base: only those charts changed; page renders compared. Left:
   N22 Q6's error bar on a triangle marker is a two-point `line` series; an
   x axis crossing mid-height (IB Physics P1 M22 TZ1 SL Q13: every grid line
   has the axes' weight, so no single axis pair is chosen, and its x ticks
   are confirmed only by gridlines).
   Done (2026-12-21): **squares, triangles, bar error bars**
   (`chart_series` 7, `mcq_chart` 10; §5). Read: M24 P3 TZ2 SL Q15 bar
   error bars (19–23, 26–32, 31–37, 41–57; the chart stays partial on its
   patterned fills); N23 P3 HL (TZ1, TZ2) Q18 grey squares with half bars;
   squares on M24 P3 TZ1 HL Q20 and TZ2 HL Q9(b), triangles on M24 P3 TZ2
   SL/HL Q11 and Q9(b) and M23 P3 TZ2 HL Q2 and Q18 (whose key samples
   inside the plot are no longer points: a key dot there was read before).
   M23 Q2's triangle bars stay unread: the crosses' bars at the same x pass
   through the triangles, so no bar has one owner. Checked with
   `tools/whiskers.mjs extract` on 20 papers against main; nothing else
   changed. Left: horizontal bars, histogram bars, grey-filled circles read
   as a `circle` and a `dot` series (M24 P3 Q11, Q9(b)), bar charts drawn
   only when complete or when a point is read (`readSomething`).
   Done (2026-12-21): **grey-filled outlined circles** (`chart_series` 13,
   `mcq_chart` 21; §5) are one `dot` with its `fill`, drawn natively as a
   filled circle with an outline: M24 P3 TZ2 SL Q11 (both graphs, #b2b2b2),
   TZ2 HL Q9(b), M23 P3 TZ2 HL Q4 and N23 P3 TZ1 HL Q23 (#333333) lose their
   duplicate `circle` series. Checked with `tools/whiskers.mjs extract` on 16
   papers against main; nothing else changed.
   Done (2026-12-21): **x axis crossing at mid-height** (`written_chart` 15,
   `mcq_chart` 21; §5). IB Physics P1 M22 TZ1 SL/HL Q13 (every gridline at
   the axes' 0.5 weight, both axes arrowed past the grid) is read complete:
   x 0–26.26 (ticks 5.0–25.0, minor 2.5), y −5.63–5.69 (ticks −5.0–5.0),
   one curve (peaks 4 at 0 and 20, trough −4 at 10). The x axis is the level
   line through the y axis's "0"; the axis stands in for the gridline it
   replaces when reading the grid's spacing. A gridline of a full grid now
   confirms an MCQ tick label with no mark, so Cambridge wave graphs whose x
   labels sit on gridlines get partial charts (y title above the axis
   unread): 0625_s22_qp_11 Q20, 0625_s22_qp_23 Q21, 0625_s18_qp_13 Q19,
   0625_s18_qp_23 Q19 (x 0–28, y −2–2, curve) and 0625_s18_qp_23 Q12 (x
   0–1.4, y −3–3; its zigzag stays unread, `too_many_lines`). Native draws
   the x axis, ticks and labels at the axis's height. Checked with
   `tools/whiskers.mjs extract` on 17 papers against the branch base: nothing
   else changed; page renders compared. Left: a grid framed by a box (N22 SL
   Q12: the frame's bottom edge forms a lower-left pair), "+2"-style labels
   (M18 TZ1 SL Q14), two graphs in one figure block (N23 TZ2 SL Q14, done below);
   Native draws gridlines to the axis ends, past a grid the arrows overrun.
   Done (2026-12-21): **horizontal bar error bars** (`chart_series` 13,
   `mcq_chart` 21, `written_artwork` 14, `flow_graph` 5; §5). Searched the
   page text of 233 English IB Biology/ESS papers for error-bar wording and
   scanned the drawings of 390 IB Biology/ESS and 2497 Cambridge
   0610/0970/9700/0653/0654/0680/9693/0438 papers for whiskers across a bar's
   end: the one printed case is IB Biology M18 P3 TZ1 SL Q5 (two horizontal
   bar charts); no histogram with error bars was found, so none is read. Q5
   left (turning angle) is now a chart: IGF 24 (raw 24.03), error bar
   [19, 29] (printed 18.93–29.09, read at 0.2), its caps thin filled
   rectangles in a Black separation; Control's whisker (no bar) stays
   unread.
   It needed its end tick labels owned: "−20" and "40" centre on the axis
   ends, 0.04 pt outside the figure, so a tick row may now centre within 1 pt
   of the figure's edges (`written_artwork` 14). Q5 right (neuron extension)
   prints no category names of its own and stays a figure. Also read: M18 P3
   TZ1 SL Q1 six point error bars (40–90, caps as fills; the line is now
   read), M23 P3 TZ2 HL Q2 seven triangle bars (x = 100 on; the first three
   overlap the crosses' and stay unread) and its "300" tick. Error values
   read before now carry the finer resolution: M24 P3 TZ2 SL Q15 bars
   [19, 22.8], [25.8, 31.9], [30.8, 36.9], [40.9, 57.1]; N21 P2 HL p7 half
   bars 846, 904, 1070, 1056 (840, 900, 1060, 1060 before; measured caps
   845.6, 903.0, 1069.7, 1055.4); N23 P3 TZ1 HL p35 and N22 P1 HL p7 alike.
   Checked with
   `tools/whiskers.mjs extract` on 19 papers (17 extracted; N19 P3 HL and N20
   P2 SL fail on their covers before and after) against the branch base:
   only these charts changed, and figures on M24 P3 TZ2 HL p25, N21 P2 HL p5,
   M23 P3 TZ2 HL p36 and 0580_s25_qp_33 p5 now own their end tick labels.
   Done (2026-12-21): **two graphs in one figure** (`mcq_chart` 21,
   `written_chart` 15, `mcq_layout` 27; §5). N23 P1 TZ2 SL Q14 (HL Q11):
   the figure splits at the one clear gap with a pair of axes either side
   (chart-axes.js chartRegions); each side is read alone, and both must read
   (else the figure is read whole, as before). Displacement/cm against
   distance/cm: x 0–8.574 (ticks 1–5), y −6.2–6.1 (ticks −5, 0, 5), a cosine
   (5 at 0, −5 at 2, 5 at 4, −5 at 6). Against time/s: x 0–4.09 (ticks
   0.5–3, from the runs "0.5 1", "1.5", "2 2.5 3" placed at their tick
   marks), a sine (5 at 0.5, −5 at 1.5, 5 at 2.5, 0 at 3). Both partial: the
   x titles sit past the arrows and the y titles outside the figure, unread.
   An axis tick between two tick labels no longer makes them a dot-and-cross
   diagram. MCQ only; written figures are still read whole. Checked with
   `tools/whiskers.mjs extract` on 20 papers against the branch base: only
   this figure's charts changed (M18 P1 TZ2 SL Q7's figures regroup their
   labels; neither read a chart before or after).
6. **Language support (paper content, added 2026-12-20).**
   **Deprioritised (owner, 2026-12-20)**: the plan below stays, not scheduled.
   IB papers come in
   `ENG`, `SPA` and `FRE` (schema/ib-groundwork.md: "English first, others
   held"); `intent_cues` data is already keyed `<board>/<lang>` with only `en`.
   - **Identity:** a document language (from the IB filename code or the cover),
     stored on the document row as decided in D5 (§12) and passed to every
     language-specific component. The schema change lands when this item is built.
   - **Extraction:** per-language named data, never inline rules. Wording cues
     (`intent_cues`, command words), figure and table references ("Fig.",
     "Figure", "Tableau", "Tabla"), answer prompts and units beside answer
     lines, and caption conventions.
   - **Quantities and validators:** a decimal comma, thin-space thousands and
     localised unit words are read into the same canonical `\pu{…}`. The
     printed text keeps the paper's form; validators accept the canonical form.
   - **Envelope and AI contract:** `language` on the §10 envelope and on
     `question_paper` drafts; `printed` stays in the paper's language.
   - **Linking:** the same question in several languages is one item with
     language versions, not separate questions (owner decision).
   - Translating Peep's own interface is a separate question, not part of this
     item.

7. **Native structure for common question task forms (added 2026-12-21).**
   **Low priority (owner)**: recorded, not scheduled. Keep it generic: one
   model for every task form, not one format per question type. A task form
   is a set of **items** (words, phrases, values, diagram parts), a set of
   **slots** to fill (a gap, a label line, a table cell, a position in an
   order, a group, a box), the **rule** that joins them (each item used once,
   more than once or not at all; one or several per slot; order matters or
   not) and, when the mark scheme is aligned, the **key**. Forms seen in the
   papers so far:
   - matching: lines drawn between two lists;
   - labelling a diagram: label lines or boxes on a figure, free or from a
     word bank (slots anchored to `labelled_figure` parts);
   - gap filling: blanks in a sentence, equation or word equation, free or
     from a word bank;
   - ordering: putting steps, events or values in sequence;
   - sorting: items into the groups or columns of a table;
   - choosing in place: circling, underlining or crossing out the correct
     word in each pair, ticking boxes or true/false cells in a grid;
   - completing a structure: a table, key, flowchart, food web, Punnett
     square or diagram with parts left blank (the slots belong to that
     structure's own native format).

   Each form is stored as its structure rather than as a picture of the
   layout, so remixing changes the content and keeps the task. It extends
   `response` (§5) with new forms. Answering them in Peep is a separate
   module ([ROADMAP.md](../ROADMAP.md#answering-questions)), not part of this
   plan. Like every native object, it is
   complete only when every item and slot is read, and the picture is kept.

8. **Done (2026-12-21): table cell glyphs without a box.** `tableInputs` in
   `webui/whiskers/tables.js` gives a drawn glyph with no box of its own the
   box of the page-text character of the same text at the same origin
   (0.01 pt), each page-text character once (mcq_layout 27, written_layout
   21; see the extraction error register). Written cells already took this
   text from the decoded page lines, so it matters only where the detector
   text is kept: mixed-size or straddling written cells and MCQ table cells.
9. **Measure before fixing (2026-12-22, first ranking below).** The 2026-12-21
   debugger-report work drifted into one question's follow-ups (sketch
   curves, dashed and dotted lines, ticks), each fixing 1–7 questions, with
   thresholds resting on one or two papers. Before more figure work:
   - rank failure categories across the banks with `tools/whiskers.mjs
     coverage --json` and `flags` (partial charts, loose labels, unread
     notation, unmatched marks …) by questions affected, and fix the largest
     with rules checked across many papers; reports become examples within a
     category, not the to-do list;
   - review the 2026-12-21 sketch thresholds together (0.3 pt one-way bend,
     1/50 axis split, 5° control-polygon turn, dash period 12 → 20 widths,
     label-alignment cue; commits `0646d3d`, `4f64cab`, `737c440`, `b6e10c9`,
     `cc741de`): find more examples or simplify;
   - when the report queue is empty, work down the ranked list.

   **First ranking (2026-12-22, Peep Full: 1838 question papers, 14,073
   questions).** `coverage` now reads the revision the bank shows (active,
   else newest approved, then draft; 12,602 questions had no active
   revision, so it had seen 638 questions with figures, now 3402). Report
   queue empty (15/15 addressed). By size:
   1. *Figures with no native object:* 5150 figures in 3064 questions;
      8291 1176, 0654 645, 9231 556, 0262 350, 0410 338, 8780 320, the
      868x languages ~800. All are stored as SVG with empty paint
      manifests, so the bank cannot say what they are; 1699 carry a
      `labelled_figure`. A sample of 80 (8291 18, 0654 18, 9231 16, 0262
      14, 0410 14; cropped from the PDF by source region and viewed) found
      **39 are not figures**: 24 answer tick boxes (0262 one per MCQ
      option, 0410 the four-box answer column), 9 inline maths fragments in
      9231 (often cut off top or bottom), 3 tables, 1 boxed article, 2
      decorative frames; and 3 more are empty answer grids or staves. Of the
      41 real figures: 9 charts or sketch graphs (vector, clean axes), 11
      apparatus or biological diagrams, 5 maths diagrams, 5 schematics, 4
      maps, 2 score/stave, 1 photo, 1 flow diagram, 1 circuit, a ray and a
      force diagram; 78 of 80 are vector. About 12 diagrams' regions stop
      short of their outer labels. The sample is per subject, not
      proportional, so shares do not scale to all 5150. Next: keep tick
      boxes (as `response`), maths fragments and tables out of figures,
      then re-rank.
      Re-run (2026-12-22, 10:06): the bank had grown to 2102 papers and
      15,776 questions; maintenance had re-extracted 196 papers with the
      tick-box rule (`written_artwork` 15) and none with the table-rule fix
      (16), so totals do not compare (5687 unread figures, 3367
      questions). By subject: 8291 1176 (161 papers, unchanged), the 868x
      languages ~1500 (growing with imports, not yet classified), 0654
      644, 9231 556, 0410 338 and 8780 320 (not yet re-extracted), 0262
      350 → 287. Re-rank again once maintenance has caught up.
      Second sample (40, same method): **8291** (20): 9 maps, 5 charts
      (2 pies, a 3-line graph, a climate graph of bars and two lines on
      two y axes, a biome chart; 1 empty grid), 1 succession sketch, 1
      pictorial cycle, 3 one-off schematics (circulation cycle,
      hydrological cross-section, seismogram), 1 raster render; errors: a
      box taking in the stem and answer lines (336962), the climate graph
      and a map in one block (44386). Maps are the largest type and not
      native; schematics are one-offs in both samples, so no schematic
      format. **Languages** (20; 8681 Chinese, 8685 and 8665 Spanish, 8687
      Hindi, 8689 Tamil, 8680 Arabic, 8682 French): none is a figure.
      11 are boxed "Example / Answer" worked examples with a real text
      layer, across 6 languages; 2 stray text; 6 Hindi, Tamil or Arabic
      text drawn as outlines with no text layer (needs OCR or the AI
      route); 1 Chinese composition grid (an answer space).
   2. *Undecoded notation glyphs* (run diagnostics): 57,634 glyphs in 167
      papers; 9231 22,777, 8291 12,850, 8021 3745, 0654 3651. **Corrected
      (2026-12-22):** 85% of these (52,783 of 62,227 in the later snapshot)
      are the 5 pt `AllAndNone2` page barcode, not maths. The real 9231
      notation fault is silent: MathType glyphs decode to wrong printable
      characters (θ→"i" ×600, ∑→"/", ≠→"!"; 3160 glyphs, 53 font/character
      pairs in 108 papers) and are never counted as undecoded. Formula
      reading plan: four steps (MathType glyph identity; formula rows from
      glyph runs in `displayRows`; fractions, radicals, |x| and limits as
      structure; displays without "="), about 4–6 sessions, awaiting the
      owner.
   3. *Partial tables:* 481 of 616 tables. `table_reasons` are not
      persisted (native `evidence_json` is `{}`), so they cannot be ranked
      from the bank.
   4. *Marks differ from the cover total:* 302 papers (86 read no marks),
      mostly 868x languages and 8291; written layout, not native.
   5. *Charts and diagrams:* 76 partial or undrawn charts, 34 undrawn flow
      graphs, 21 sketches (in 7 questions). The 2026-12-21 sketch work
      served this last row.

`column_arithmetic` is deferred until a paper needs it.

1. **Consumer first: registry and serialiser (no schema change).** Write
   `webui/native/formats.js` with the §5 ids and conventions. Write the
   read-only `question-serialise.js`, producing §10 from current rows:
   - `content_math` spans, classified as `\ce` or maths;
   - tables from `cells` and `header_rows`;
   - `response_shape` responses;
   - `figure_component` labels and captions;
   - evidence regions and picture paths;
   - `unrepresented` entries for picture-only figures.

   This is the smallest useful stage. An explainer prototype can start, and the
   output shows which gaps matter most.
2. **Storage and cheap producers.** Add the four tables (`ADDED_TABLES`, pruning
   rules). Produce:
   - `response` objects with prompt and unit links;
   - `\pu` quantities (notation bump);
   - label `native_link`s with anchors from existing ownership and leader lines;
   - `table` roles and quantity headers;
   - `column_arithmetic`.

   Add the Paper | Native switch. At this stage it changes only arithmetic and
   tables, but it sets up the mechanism.
3. **Validity and intent.** `mhchem`, `\pu` and arithmetic validators; the
   `intent_cues` component (wording cues, kept in named per-board data);
   computed MCQ distractors once scheme alignment exists; debugger format picker,
   points-at, intent and report v6.
4. **Interpretations.** First, pruning that keeps LLM revisions and human-diff
   bases; then the D1 hold changes. Human hints as diffs (`corrections_json` v6)
   applied over their base in the Human view; the AI `question_paper` profile with
   `peep.native.v1`; the LLM → Peep → Human default with colour-graded
   alternatives (D2).
5. **Figures by priority.** Chart axes, then series (AI or human first), with the
   native chart renderer in paper house style; number lines; flowcharts and food
   webs; logic circuits; electrical netlists, inline symbols and the own SVG
   symbol set; probability trees and Venn diagrams; molecules and reactions with
   RDKit.js; dot-and-cross diagrams with their own SVG (§5.1 rank 17); ray, force
   and geometry diagrams; sheet music (§5.1 rank 14).
6. **Style-training export** (§10.1), once a few formats have complete objects
   and checked renderers.
7. **Recognised diagrams and house versions (D8).** Label-vocabulary recognition
   for the commonest biology diagrams first (heart, digestive system, cells),
   then the diagram catalogue panel, then house SVGs for the major diagrams with
   part anchors, then other subjects (apparatus, optics, the eye).

### Future consideration: Manim output

Native content should eventually be piped into Manim for animated explanations
and remixes (owner, 2026-12-21). Keep this downstream use in mind when designing
native objects and the §10 serialisation: preserve addressable parts, semantic
relationships, quantities, coordinates and source provenance rather than only
rendered pictures. A future adapter should consume that shared native envelope,
not introduce a separate extraction model or store Manim-specific scene code as
the source of truth. Partial objects must retain their coverage and unknowns;
animation must not invent missing content or silently correct deliberate errors.
This is a design consideration, not a current implementation stage; scene
generation, animation authoring and rendering are deferred.

## 12. Owner decisions (2026-12-19)

- **D1. Re-extraction is always allowed.** LLM and human work never holds it.
  For efficiency, a human version is stored as a diff together with a copy of
  the contemporary Peep or LLM extraction it was made against (§3, §6.2, §7.4).
- **D2. Default priority LLM → Peep → Human.** Human input is not quite a
  correction. The switch shows that alternatives exist with a tint that grows
  stronger the newer they are than the shown interpretation and fades as they
  get older (§8.1).
- **D3. Paper is the default everywhere.** Native becomes the default one format
  at a time, only after its drawings have been checked against the paper (§8.3).
- **D4. Missing AI provenance (2026-12-20).** When an AI response gives no model or prompt hash, projection stores `unknown`, the date it was received, and the last model identified for that producer, rather than relaxing the `derivation_run` CHECK. Projection into the bank is built together with the paste/review screen, not before.
- **D5. Document language (2026-12-20).** A nullable BCP 47 `language` on the document row, with `language_source` (`filename`, `cover` or `manual`). NULL means unknown. Language versions of the same question are linked later through a table of their own.
- **D6. Native with style sheets; construct-irrelevant variance (2026-12-20).**
  The goal is native rendering of every format that is **able to look like the
  paper**: the paper house sheet reproduces it, and other sheets may look
  different. Extraction therefore captures everything that sheet needs (fills,
  paint order, every printed label); the look itself is a choice of sheet. Accommodating construct-irrelevant variance is a core design
  principle of Peep: look and accommodations (large print, contrast, colour,
  spacing) vary through style sheets; the assessed construct, and anything
  measurable, never varies (§8.3).
- **D7. Chart and graph decisions (2026-12-20)**, following D6 and fidelity to
  the paper:
  - Units and wording stay as printed: a word unit stays a word (`\text{minutes}`),
    never `\pu{min}`; Cambridge Lower Secondary and Primary are future targets.
  - Axis titles are always kept, with or without a unit; quantity, symbol and
    unit are resolved from a named quantities table; the italic letter at an
    axis arrow is the axis symbol.
  - Students never see duplicated marks: in Native, a partial chart shows the
    paper picture only (superseded by D10: its read parts, warned); the
    read-over-picture overlay belongs to the debugger.
  - Record what the paper sheet needs: bar fills and paint order (gridlines over
    or under bars), point labels as chart annotations, keys printed as separate
    figures, axes past the artwork margin.
  - Number lines with only the inequality's end ticks labelled are read and
    flagged as schematic (no scale). A number line with no marks is a
    `number_line` answer space. Peep may set a chart's `kind`.
  - Fraction bars are not underlines (fix in `underlines.js`).
  - Flow graphs keep arrows as printed; no `energy_to` or `organism` from
    subject context (AI or human may add them). Text inside a graph's box
    outlines belongs to its node.
  - The `chart` format stays v1 until the AI chart contract is written.
- **D8. Recognised diagrams (2026-12-20).** To avoid depending on the
  publisher's drawings, Peep recognises standard diagrams (heart, digestive
  system, cells…), offers a catalogue to browse them, and ships its own house
  versions of the major ones, drawn independently. A house version replaces a
  picture only when it fits every part the question uses (§5.2).
- **Later:** a style-training export (§10.1).

Still open: the exact tint scale and colours, and how annotations, tags and
scheme mappings follow a re-extraction once their holds are lifted (§7.4).

- **D9. Diamonds decide only when they ask (2026-12-21).** A diamond in a flow
  graph is a `decision` node only when its text is a question (ends with "?").
  Otherwise it is a `process` node in a flowchart, or a `box` in a diagram such
  as 0654_m22_qp_22 Q27 ("fermentation", "process Y"). Only question diamonds
  and parallelograms make a graph `kind:"flowchart"` (flow_graph 4, mcq_chart 6).
- **D10. Partial charts are drawn, warned (2026-12-21).** Reversing D7's
  paper picture, Native draws a partial chart (sketches with unread lines and
  number lines included) with only the parts that were read; unread marks are
  simply not drawn and nothing is guessed. The student is warned: a
  dismissible banner on the drawing in the web UI, and a popup when printing
  (Ctrl+P / ⌘P), with the warning printed on each partial chart (§8.3).
  Flow graphs are unchanged. Manager's reading (to confirm with the owner):
  a partial chart with no plotted mark read keeps its picture with "Not read
  yet", since bare axes would make every option of a "which graph" question
  look alike. Owner, 2026-12-21: read bars count as plotted marks, so a bar
  chart with its bars read is drawn under the banner; and a partial table is
  rebuilt as now under the same banner, print warning and Ctrl+P prompt.
  Every partial table carries it, with or without recorded reasons
  (`unrepresented`): a table no check confirmed may not match the paper.

- **D11. Three rendering levels (owner, 2026-12-22).** The aim is that a graph
  is an actual graph and a table an actual table, not a picture restyled.
  Every native object can be shown at three levels, all from the one stored
  object:
  1. **Source SVG**: the captured picture, the evidence (Paper view).
  2. **Native SVG**: Peep's own drawing in a style sheet, the paper house
     sheet by default (today's `webui/native/chart.js` and flow graphs).
  3. **Live construct**: the real thing in the browser, built by Peep or a
     web library: an HTML `<table>`, a chart from its data, a circuit, a
     molecule (RDKit.js), a score (Verovio or OSMD), geometry (JSXGraph).
     A student can work with it, not only look at it.

  Level 3 is the target for each format; level 2 remains where the paper's
  exact look matters (the house sheet, `measurable` content, checking against
  the paper). For more unusual formats a web library is the expected route at
  level 3. The §8.2 Vega-Lite note now applies to level 2 only. Tables
  already render at level 3 (`question-layout.js`). Manager, 2026-12-22
  (to confirm with the owner): charts reach level 3 first, offered as a
  third position, Paper | Native | Live (§8.3), with Observable Plot (§8.2).
- **D12. Interpreters know the board and specification (owner, 2026-12-22).**
  Native producers read with the paper's awarding body and syllabus (from
  `paper_entry`), because every board draws charts, tables, circuits and
  answer spaces in its own house style. Cambridge IGCSE and IB DP come first:
  their conventions are the starting point, kept as named per-board data
  beside the shared producer (like `intent_cues`), never as unconditional
  rules. Another board's drawing is a variant added from its own examples,
  not a reason to loosen the starting rules; a board with no variant yet
  reads as partial rather than borrowing another board's assumptions. The
  proof bank and coverage report break results down by board and syllabus.
  Within a board, the current style comes first: papers of the current
  syllabus edition and recent series set the starting rules. Older styles
  failing is expected and lower priority; they become variants later and
  must not bend the current rules.
- **D13. A key belongs to its construct (owner, 2026-12-25).** The words of a
  key or legend, and any other name printed for a figure, are always part of
  that figure's native object, wherever on the page they stand: the meaning in
  the object's own value, with a link to the printed text, so that Native draws
  them and they are not left as loose question text. One key printed for several
  figures gives its meaning to each. A key that cannot be tied to its figure
  makes the reading `partial`. *Done for pedigrees (`pedigree_reading` 2); other
  formats are to be checked against this rule.*

## 13. Risks

| Risk | Mitigation |
| --- | --- |
| Wrong native objects mislead more than pictures do | Precision over recall; `partial`; evidence required; Native view falls back; Paper is the default |
| Two sources of truth (printed text vs native value) drift | `plain_text` is always the printed characters; native objects are readings that point at spans or blocks; renderers never rewrite text |
| A remixer or explainer "fixes" deliberate errors | Intent with basis in every serialisation; validity never alters (a) |
| Layout hints creep back in as meaning | `layout` is optional and ignorable by definition; the meaning must stand without it, and the format schemas reject meaning in `layout` |
| Whole-library re-extraction on each new producer | Batch bumps; maintenance is background and newest-first |
| Schema fragility | New tables only; formats validated in JS, not SQL CHECK |
| Bundle size and licences | Lazy loading; own SVG where libraries do not fit; avoid GPL; check at adoption |
| AI-invented structure (a netlist that is not on the page) | Evidence per element; review before projection; unknown provenance never stamped |
| Board- and language-specific intent cues | `intent_cues` reads named per-board data, as the generalisation standard requires |
| Always-on re-extraction prunes a human diff's base or an LLM revision | Pruning keeps them (§6.2) before any hold is lifted; bank-integrity check |
| Human hints read as an answer key | Human is never the default; hints are serialised and exported as hints with their base |
| Scope creep | Stages ship separately; stage 1 is read-only |

## 14. Audit: content captured as a picture of itself today

| Current capture | Where | Native target |
| --- | --- | --- |
| Composite figures: labels overlaid by source box in `foreignObject`, font-fitted, skewed and rotated, with no record of what each label names | `compositeFigure` in `webui/question-layout.js`; `figure_component` | `labelled_figure` + `native_link` (element key, anchor); compositing stays a Paper-view technique |
| Answer lines inside figures drawn as dashed SVG lines | `compositeFigure` (`response_space` branch) | `response` objects, drawn natively |
| Dotted leaders in table cells stored as dot characters and found by regex at render | `nativeTable` in `question-layout.js` | `table` cell role `response` |
| Column sums stored as a LaTeX array of digits with `\hline`, plus owned rules | `written-math.js`, `math_sources` | `column_arithmetic`; the array is generated from it |
| Text left painted inside SVG (undecoded or control-code glyphs kept by the capture filter; raster text) | `figure_capture`; glyph stopgap | glyph assignment for text, AI or human readings for raster labels; one destination per glyph |
| Inline drawn symbols (⊗, component symbols) become a separate figure after the sentence | MCQ layout (0654_s16_qp_11 Q15) | span `symbol` object over U+FFFC |
| Axis scales joined into one label string; axis captions as labels | `mcq-labels.js`, written artwork | `chart.axes` (min, max, step, quantity, unit) + links |
| Keys and legends as text blocks owned by a table or figure | MCQ layout ("key ✓ = yes ✗ = no") | legend map in `table` or `chart` |
| MCQ choice rows matched to table rows by string comparison | `choiceInTable` | choice-to-row link in `table` |
| Flowchart labels fitted into shapes; arrows only in the picture | written artwork, typography (0478 cases) | `flow_graph` — written, done (v1, 2026-12-20); MCQ, done (`mcq_chart` 5, 2026-12-21) |
| Quantities as maths layout (`1331\,\mathrm{cm}^{3}`) | `inline-math.js` | `\pu{1331 cm^3}` |
| Circuits, molecules, ray and force diagrams, geometry, graphs with data | captured SVG only | the formats of §5 |
| Diagram choices ("which diagram shows…") as pictures | MCQ choices | native object per choice + computed `distractor` intent |
| Shading and plotting grids captured as figures | written layout (0580 grids) | `response` with `form: grid`, plus `chart` axes when printed |
| Debugger "combine" planned as figures composited in page layout | manual-revision plan | keep as evidence; meaning through a native object |

Already semantic and kept as they are: `\ce` chemistry and nuclides,
`content_math` LaTeX, table `cells`/`header_rows`, figure captions
(`figure_component` kind `caption`), sections and resources, typography style
runs, and figure replay manifests (evidence).
