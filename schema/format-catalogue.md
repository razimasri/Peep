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
Examples: 0620 is not in the import archive. These are from 0971, its 9–1
version, which uses the same question papers. Found by searching the text of
the 0971 question papers for "dot-and-cross", "outer shell electrons" and
"electron arrangement"; more than 40 papers match, so this is a selection.
- 0654_y17_qp_2 Q14: four drawings of "O C O", one of them right (multiple
  choice).
- Covalent, choose the diagram (MCQ, four options): 0971_s22_qp_12 Q7,
  0971_s22_qp_21 Q6 (nitrogen), 0971_s22_qp_22 Q6, 0971_s23_qp_12 and
  0971_s23_qp_22 (ammonia), 0971_s24_qp_22 Q4 (water) *(agent)*
- Atom, choose the diagram: 0971_s22_qp_11 Q25 (outer shell of a noble gas) *(agent)*
- Covalent, complete a part-drawn diagram (written): 0971_s18_qp_31 (ammonia),
  0971_w18_qp_42 (ethyne), 0971_s19_qp_42 (phosphine), 0971_w21_qp_32 (water),
  0971_w21_qp_42 (COCl₂), 0971_s22_qp_42 (NCl₃), 0971_s23_qp_42 (ethanoic
  acid) *(agent)*
- Covalent, draw from nothing (written): 0971_w19_qp_32 (methane),
  0971_w19_qp_42 (methanol) *(agent)*
- Ionic, complete with ions and charges (written): 0971_s20_qp_41,
  0971_s20_qp_42 (magnesium ions), 0971_s21_qp_41 (outer shells of the ions),
  0971_s22_qp_42, 0971_w22_qp_42 Q(iv) *(agent)*
- Atom, complete the shells (written): 0971_s19_qp_31 (oxygen atom),
  0971_w22_qp_32 (silicon atom) *(agent)*
Variants: covalent Lewis style (symbols with electron marks between them);
outer-shell only, or full shells drawn as circles; ionic (bracketed ions with
charges, ions side by side); single atoms as shells; a blank or part-drawn
diagram to complete; a diagram drawn from nothing in an empty space.
Tasks on it: choose the correct diagram; complete it; draw it; deduce the
formula or bond type.
Meaning to keep: atoms, electron marks as printed (dot, cross) and which atom
they come from, shared pairs, charges and brackets. Counts as drawn, never
corrected, because the wrong options are the point.
Status: format designed (`electron_diagram`, native-formats.md §5.2, rank 17;
priority not set). MCQ layout keeps the diagrams whole (2026-12-21). No reader.

### Pedigree diagrams (family trees)
Kind: both
Subjects: 0610, 0970, 0654 biology; 9700
Examples: found by searching the text of the 0970 and 0654 question papers for
"pedigree", "family tree" and "affected male"; this is a selection.
- 0654_m25_qp_22 Q12 **(owner)**; not in the import archive, so not checked
- 0970_s24_qp_21 Q34: four pedigrees; which proves a dominant allele (MCQ) *(agent)*
- 0654_w20_qp_23 Q11, 0654_w24_qp_22 Q11: inheritance of a recessive
  condition (MCQ) *(agent)*
- 0654_w21_qp_22 Q11: a disease caused by a dominant allele (MCQ) *(agent)*
- 0654_s21_qp_21: long and short fur in cats; count the heterozygous cats (MCQ) *(agent)*
- 0654_s21_qp_22 Q11 (rabbits), 0654_w23_qp_21 (cats, polydactyly),
  0654_w24_qp_21 (cattle with and without horns): animals (MCQ) *(agent)*
- 0654_s17_qp_32 Q13: family tree with each member's genotype written on it
  (written) *(agent)*
- 0970_w18_qp_42 (haemophilia), 0970_s20_qp_41 and 0970_s22_qp_42 (colour
  blindness), 0970_w21_qp_22 (alleles written as Xᴴ): sex-linked *(agent)*
- 0970_s18_qp_21 Q32, 0970_w24_qp_42 Q5: blood groups (codominance) *(agent)*
- 0654_s16_qp_22 and 0654_s16_qp_32 Fig. 10.1, 0654_w23_qp_41 Q1(a),
  0970_w21_qp_32: cystic fibrosis (written) *(agent)*
- 0970_s20_qp_42 (cheetahs), 0970_w25_qp_32 (pod colour in pea plants):
  non-human populations (written) *(agent)*
Variants: standard symbols (square male, circle female, shaded affected) with a
printed key; numbered individuals or generations; genotypes or blood groups
written beside individuals; four small pedigrees as MCQ options; animals and
plants as well as people.
Tasks on it: deduce whether an allele is dominant or recessive; give the
genotype of a numbered individual; count heterozygotes; probability of a
child's phenotype; explain the evidence; choose the pedigree that proves a
pattern.
Meaning to keep: individuals (sex, affected, number, any written genotype or
phenotype), matings, offspring and generations; the key's symbol meanings;
links from answer spaces to individuals.
Status: format named (`pedigree`, native-formats.md §5.2 "Other common
content", rank 13). No reader.

### Electrical circuit diagrams
Kind: both
Subjects: 0625, 0972, 0654 physics; 9702; 0478 and 9618 (logic only, see below)
Examples: found by searching the text of the 2019–2025 0625 question papers
for circuit wording; most papers hold at least one, so this is a selection.
- Read a given circuit (MCQ): 0625_s19_qp_12 Q32, 0625_s19_qp_13 Q32 (lamp,
  bell and switches S1–S3), 0625_m23_qp_12 Q27, 0625_m23_qp_22 Q28 (part of
  a circuit, with resistor values) *(agent)*
- Choose the circuit (MCQ, four circuits as options): 0625_s19_qp_12 ("ammeter
  and voltmeter correctly connected"), 0625_s23_qp_12 Q26 (measure a
  resistance), 0625_s23_qp_11 Q26 (four students' diagrams) *(agent)*
- Potential dividers: 0625_m19_qp_12 Q32, 0625_s21_qp_21 Q32 (LDR),
  0625_w19_qp_11 Q33 (resistance wire XY) *(agent)*
- Sensing circuits: 0625_s23_qp_22 Q29 (lamp switched by a change in the
  environment) *(agent)*
- Component symbols: 0625_s23_qp_13 Q27 (six components), 0625_s23_qp_33
  Q8(a); draw one symbol: 0625_s19_qp_61 (f) and 0625_w20_qp_53 (variable
  resistor), 0625_w19_qp_32 (a)(i) (cell) *(agent)*
- Complete a circuit (written): 0625_s19_qp_32 Q10 (two lamps in parallel),
  0625_s19_qp_52 (f), 0625_m19_qp_52 (add a variable resistor),
  0625_w19_qp_31 Q10 (draw the meters in) *(agent)*
- Draw or redraw a circuit (written): 0625_m19_qp_32 (c) (switches for lamps
  X and Y), 0625_s20_qp_61 (e) (three lamps), 0625_m23_qp_42 (series) *(agent)*
- Calculation on a given circuit (written): 0625_s23_qp_41 Q7 (battery, switch,
  voltmeter, three 40 Ω resistors), 0625_s23_qp_31 Q9 (series, two labelled
  components) *(agent)*
- Practical set-up as a circuit: 0625_s23_qp_53 Fig. 2.1 ("circuit A, set up
  for you") *(agent)*
Variants: standard symbols (cell, battery, lamp, resistor, variable resistor,
thermistor, LDR, diode, fuse, switch, motor, bell, ammeter, voltmeter, relay)
joined by wires; component labels and values (40 Ω, R1, S1); series and
parallel; part of a circuit; incomplete circuits with gaps; four circuits as
MCQ options.
Tasks on it: identify a component; choose the correct circuit; complete or draw
one; read meter positions; calculate current, voltage or resistance; predict
what happens when a switch closes.
Meaning to keep: a netlist (components with type, label and value, and the
nodes they join), meter placement, switch states, and the drawing's layout so
it can be redrawn as printed.
Status: format named (netlist and inline symbols, native-formats.md §5.1
rank 9). Read as `netlist.electric` in written and MCQ figures
(`circuit_reading`, native-formats.md §5.2), learned from the 0625 papers of 2024
and 2025; complete circuits are drawn in Native. Transformers and gaps to fill are read;
other coils are not, and there is no validator yet.

### Logic-gate circuits and truth tables
Kind: both
Subjects: 0625 physics; 0478, 9618 computer science
Examples:
- 0625_w19_qp_21 Q32 (a combination of gates, two inputs), 0625_w19_qp_22 Q33
  (which single gate matches the combination), 0625_w19_qp_23 (which truth
  table is the AND gate) (MCQ) *(agent)*
- 0625_s19_qp_42 (c) (truth table for a NAND gate), 0625_s19_qp_43 (b) (NOR
  gate) (written) *(agent)*
- 0478: logic gates are in almost every theory paper (72 of the 0478 question
  papers match "logic gate", "logic circuit", "truth table" or "logic
  expression"). A selection, by task:
  - draw a circuit from a logic statement or expression: 0478_m19_qp_12 Q5(a),
    0478_s19_qp_12 Q8(a) (gates limited to two inputs) *(agent)*
  - draw a circuit from a described system: 0478_w19_qp_13 (an alarm system in
    a factory, with a truth table for the problem) *(agent)*
  - redraw with fewer gates: 0478_s19_qp_13 (a) (only 4 gates) *(agent)*
  - complete the truth table for a circuit, statement or single gate:
    0478_s19_qp_13 (b), 0478_w19_qp_12 (b), 0478_s20_qp_12 (b),
    0478_w19_qp_11 *(agent)*
  - write the logic statement or expression for a circuit: 0478_w19_qp_12 (a),
    0478_w23_qp_21 (a) *(agent)*
  - work from a given expression (draw it, complete its table):
    0478_m23_qp_22 Q7, 0478_s23_qp_21 Q9, 0478_s23_qp_23 Q8, 0478_m24_qp_22 Q7,
    0478_s24_qp_21 Q8, 0478_w24_qp_22 Q9 *(agent)*
  - name gates: 0478_s20_qp_12 Q4(a) (the single gate that replaces a
    circuit), 0478_s21_qp_13 (three other gates in a circuit), 0478_w23_qp_23
    (identify each gate) *(agent)*
  - match functions to symbols: 0478_s24_qp_22 Q2, 0478_s24_qp_23 Q2(a),
    0478_w24_qp_23 Q3 (four functions or gates against five symbols) *(agent)*
Variants: gate symbols joined by wires with labelled inputs and outputs; truth
tables, complete or with blanks to fill; logic expressions in words (A AND
NOT B) or symbols; a described real system (alarm, sensors) with its
conditions; a matching grid of gate names, functions and symbols.
Tasks on it: complete the truth table; name the gate; choose the equivalent
gate; draw the circuit from a statement, expression or described system;
write the expression for a circuit; simplify (redraw with fewer gates);
match gate names or functions to symbols.
Meaning to keep: gates (type, inputs, output) and their connections; the truth
table as a table linked to the circuit's inputs and outputs.
Status: read as `netlist.logic` in written and MCQ figures (`logic_reading`,
native-formats.md §5.2), learned from 0478 and 9618; complete circuits are drawn in
Native and work in Live. A printed truth table is not yet linked to its circuit.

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
