# Format catalogue: recurring question structures

Status: **collecting (started 2026-12-21).** The owner adds questions as they
find them. When the list is broad enough, one agent designs a common
architecture for all of them at once, rather than one format at a time.

This file lists **what recurs**, with real examples. It does not design the
formats. Designs, data shapes and decisions live in
[native-formats.md](native-formats.md): its §5.1 registry, its §5.2 details and
the owner decisions in its §12. Where an entry already has a format there, the
entry links to it.

## Kinds

- **Format:** a visual structure with meaning, for example a dichotomous key,
  a dot-and-cross diagram or a supply and demand graph. It is stored as data,
  drawn natively and remixable.
- **Pseudo-format (task structure):** a recurring shape of the task itself,
  whatever the content: matching, gap filling, completing a table, ordering.
  This is roadmap item 7 and §5.1 rank 16. It is low priority as an
  implementation, but it is listed here so the shared architecture covers it.
- Many entries are both. A dichotomous key is a format, and "use the key to
  identify" or "complete the key" is a task on it.

## Entry template

```
### <name>
Kind: format | pseudo-format | both
Subjects: <syllabus codes>
Examples: <paper code + question>, one per line, with a word on each
Variants: <forms it is printed in>
Tasks on it: <what questions ask the student to do>
Meaning to keep: <what a remixer or explainer needs>
Status: none | partial | done, with a link to native-formats.md
```

Examples use the paper code (`0610_s23_qp_42 Q3`). Mark examples the owner
pointed at with **(owner)**, and examples an agent supplied with *(agent)*.

## Entries

### Dichotomous key
Kind: both
Subjects: 0610, 0654, 0970, 5090 biology; 9700 (rare); lower secondary science
Examples: from 0970, the 9–1 version of 0610 with the same question papers.
0610 is not in the import archive. Found by searching the text of 124 0970
question papers (2018–2025) for "dichotomous", "go to <n>" and "use the key";
12 papers hold a key. Papers 1 and 2 are multiple choice, 3 and 4 written.
- 0970_s19_qp_11 Q3: paired statements, "go to"; identify one insect (MCQ) *(agent)*
- 0970_w19_qp_12 Q5: paired statements, "go to"; identify one animal (MCQ) *(agent)*
- 0970_w21_qp_12 Q3: paired statements, outcomes are names and letters A–D;
  pictures A–D with a symbol key (= present, = absent) (MCQ) *(agent)*
- 0970_s24_qp_12 Q2: paired statements, "go to"; identify one animal (MCQ) *(agent)*
- 0970_w22_qp_42 Q1: paired statements for seven algae A–G; the student writes
  each letter in a box beside the key (written) *(agent)*
- 0970_s18_qp_11 Q4 (also 0970_s18_qp_21 Q4): branching tree with a feature on
  each branch ("flower has four petals"), outcomes A–D (MCQ) *(agent)*
- 0970_s21_qp_31 Q1: branching tree of yes/no questions; identify six trees
  from leaf pictures (written) *(agent)*
- 0970_w22_qp_32 Q1(a): "branching key" for six crustaceans (written) *(agent)*
- 0970_s20_qp_41 Q5: complete the key by writing the statements (written) *(agent)*
- 0970_w19_qp_42 Q1(a)(ii): a dichotomous key for four arthropods (written) *(agent)*
- 0970_w24_qp_22 Q3: identify a tree species from one leaf (MCQ; form not yet
  checked) *(agent)*
Variants:
- paired statements, numbered couplets (1 … "go to 3"), as a table or as
  indented text with dot leaders; outcomes are names, letters or "go to";
- branching tree with a feature on each branch;
- branching tree with a yes/no question at each split;
- a key with blank couplets for the student to write.
Tasks on it: identify the organisms (pictures, letters A–E) with the key, often
filling a table; complete or write a key from given features; say which feature
separates two organisms.
Meaning to keep: couplets as nodes, each with a feature statement and an
outcome (the next couplet or a named organism); the organisms with their
pictures and letters; links from the student's answer spaces to outcomes.
Status: none.

### Dot-and-cross and electron-shell diagrams (ionic and covalent bonding)
Kind: both
Subjects: 0620, 0654, 0971, 5070 chemistry; 9701
Examples:
- 0654_y17_qp_2 Q14: four drawings of "O C O", one of them right (multiple
  choice).
Variants: covalent Lewis style (symbols with electron marks between them);
outer-shell only, or full shells drawn as circles; ionic (bracketed ions with
charges, ions side by side); a blank or part-drawn diagram to complete.
Tasks on it: choose the correct diagram; complete it; draw it; deduce the
formula or bond type.
Meaning to keep: atoms, electron marks as printed (dot, cross) and which atom
they come from, shared pairs, charges and brackets. Counts as drawn, never
corrected, because the wrong options are the point.
Status: format designed (`electron_diagram`, native-formats.md §5.2, rank 17;
priority not set). MCQ layout keeps the diagrams whole (2026-12-21). No reader.

### Charts, graphs and number lines
Kind: format
Subjects: every science and maths syllabus; 0460 geography; 0455 economics;
0450 business
Variants: line and scatter graphs, bar charts, histograms, cumulative frequency,
number lines, rulers and scales, sketch graphs with no scale.
Status: partial. Written charts and MCQ axes, scales and flowcharts are done;
sketch graphs are in progress (native-formats.md §5.2 "Graphs and charts", §11).

### Flowcharts and directed graphs (food webs, cycles)
Kind: format
Subjects: 0478, 9618 computer science; 0610, 0654 biology; 0620 chemistry
Status: done, written and MCQ (`flow_graph`; owner decision D9 on diamonds).

## Subjects likely to hold many structures *(agent)*

Worth browsing for examples, roughly in order of how many distinct structures
they likely hold. Confirm each in the corpus before recording it as an entry.

| Subject | Structures to look for |
| --- | --- |
| Biology 0610, 0970 | dichotomous keys; genetic diagrams and Punnett squares; pedigrees; labelled organs and cells (recognised diagrams, D8); food webs |
| Chemistry 0620, 0971 | dot-and-cross; displayed and structural formulae; reaction pathway (energy profile) diagrams; chromatograms; apparatus set-ups; electrolysis cells |
| Chemistry 9701 (A Level) | skeletal formulae; mechanisms with curly arrows; mass, IR and NMR spectra |
| Physics 0625, 0972 | circuits; ray diagrams; force and free-body diagrams; wave diagrams; field patterns; meters and scales |
| Computer Science 0478, 9618 | logic-gate circuits; truth tables; trace tables; pseudocode; database tables and SQL; binary and hexadecimal grids |
| Mathematics 0580, 0606 | probability trees; Venn diagrams; transformations on grids; vectors; stem-and-leaf; box plots; regions shaded by inequalities; constructions |
| Geography 0460 | topographic maps with grid references; climate graphs (bars with a line); triangular graphs; population pyramids; cross-sections; rose diagrams |
| Economics 0455, 9708 | supply and demand diagrams with shifts; production possibility curves; cost and revenue curves |
| Accounting 0452, 9706 | ledger (T) accounts; journals; trial balances; income statements and statements of financial position |
| Business 0450 | break-even charts; decision trees |
| Music 0410 | staff notation (rank 14) |
| Languages (any) | gap fill; matching; ordering; true or false grids |
