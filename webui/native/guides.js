// What a language model that has never seen Peep needs to read the native
// formats, in the shape the envelope gives them (question-serialise.js), which
// renames and resolves what is stored. Pure data and text: no DOM, no storage.
// `fields` are the names a figure's reading has in the envelope. `read` says
// what they mean, `remix` what must stay consistent in a changed question.
// Examples are made up, never taken from a paper.

const GENERAL = [
  "This is one exam question. parts are its printed parts in order: path and label name a part, marks is its mark allocation, content is what is printed there from top to bottom, choices are multiple-choice options, and parts are sub-parts. A part's content also introduces its sub-parts.",
  "printed is the paper's own text and is never corrected. Every other field is a reading of it; if they disagree, trust printed and say so.",
  "What is printed may be wrong on purpose, such as an unbalanced equation or a ray drawn wrongly. An intent of deliberate_error says so. A validity of invalid with no intent is unexplained: point it out, do not silently repair it.",
  "Readings record what is drawn, not what is true, and nothing is worked out: a name, size, value or link that is absent was not printed or not read.",
  "completeness partial means some of the figure was not read; unrepresented, at the end, lists the reasons per figure (its entries of kind picture only say that the exact look is in the picture). Do not guess the missing part: ask for the picture or say it is needed. A figure whose format is picture and which has no other reading is known only by its labels and picture.",
  "Keys such as person:2, net:1 or point:5 are Peep's names for things and are not printed. Do not show them to a student: use the printed label, or describe the thing.",
  "blank: true, and items of type response, are where the student writes; the answer is not given there. mark_scheme holds the answers by part path; review proposed means the link to the question is unconfirmed.",
  "Positions (evidence, anchor, layout) are PDF points [x, y] or [left, top, right, bottom] from the page's top left, y downwards. They locate things on the page and carry no meaning.",
  "interpretation, source and alternatives say where this reading comes from. human_hints, when present, are a person's corrections: applied ones are already in the reading, the others are not.",
];

const REMIX = "To change a question, change the readings, the printed text, the labels and the answers together, so that every number and name agrees everywhere. Keep deliberate errors deliberate. Do not remix a partial figure without its picture. Omit evidence, picture and layout from anything new: they describe the original.";

export const GUIDES = Object.freeze({
  latex: {
    read: "An entry of notation gives the LaTeX (value) of a stretch of printed; chars is [start, end) in Unicode characters, counting from 0. Plain printed text can lose the layout of maths, such as raised powers and fractions, so take the maths from value. Italic single letters are variables; \\text{…} is upright words.",
    example: { printed: "Solve 3x2 = 48.", notation: [{ chars: [6, 9], format: "latex", value: "3x^2", printed: "3x2" }] },
    remix: "Rename a variable everywhere it occurs, also in tables, figures and answer prompts.",
  },
  mhchem: {
    read: "Chemistry in mhchem notation, \\ce{…}: H2O has subscripts, ^ starts a charge (SO4^2-) or a mass number (^{14}C), -> is a reaction arrow and <=> an equilibrium, and (s), (l), (g), (aq) are states. validity, when given, is an automatic check of atom and charge balance: invalid may be the point of the question, unchecked means no opinion.",
    example: { printed: "Mg + O2 → MgO", format: "mhchem", value: "\\ce{Mg + O2 -> MgO}", validity: { status: "invalid", findings: ["O 2→1: unbalanced"] } },
    remix: "Rebalance a changed equation, unless the task is to balance it.",
  },
  quantity: {
    read: "A number with its unit, or a unit alone, as \\pu{…}: \\pu{2.5 m/s^2}, \\pu{cm3}. A digit after a unit is a power. The number is kept as printed, with its significant figures.",
    example: { printed: "0.40 kg", format: "quantity", value: "\\pu{0.40 kg}" },
    remix: "Change a value in the text, figures and tables alike, keep sensible significant figures, and recompute what depends on it.",
  },
  table: {
    fields: ["cells"],
    read: "cells holds the printed rows from the top, each a list of columns from the left; column numbers count from 0. cell_roles has the same shape: header, given (printed content), response (a dotted line to write on) or blank (nothing printed: often to be filled in, but it can also be meant to be empty, or hidden under a merged cell). cell_spans lists the merged cells, each from its top left place; open_cells lists the places printed without a box, as an empty corner. column_quantities gives the quantity and unit of a heading such as \"time / s\", where the slash is not a division: the numbers below it are in that unit. partial with not_read merged_cell means the cells did not fit one grid, and scripts or maths that powers or fractions may look flat.",
    example: { type: "table", cells: [["mass / g", "length / cm"], ["100", "4.0"], ["200", ""]], cell_roles: [["header", "header"], ["given", "given"], ["given", "blank"]], column_quantities: [{ column: 0, quantity: "mass", unit: "\\pu{g}" }, { column: 1, quantity: "length", unit: "\\pu{cm}" }] },
    remix: "Keep every row the same length, and the pattern of the data unless an anomaly is the point.",
  },
  response: {
    fields: ["response"],
    read: "Space for the student's answer. form is line (one or more dotted lines), box, or number_line (the student draws on the figure that has this field). prompt is the text printed before the space, such as \"speed =\", and unit the unit printed after it: a printed unit is given to the student and need not be written. Several in a row are several lines or several answers; marks belong to the part.",
    example: { type: "response", form: "line", prompt: "speed =", unit: "\\pu{m/s}" },
    remix: "Keep prompt and unit in step with what the question asks for.",
  },
  picture: {
    read: "A figure kept as an image; picture is its file name in Peep's library, not something you can open. labels are the words printed on it and captions its titles. kind says what sort of block it is. Any other field on the item, such as chart or circuit, is a structured reading of the same figure and can stand in for the picture.",
    remix: "A figure with no structured reading cannot be changed, only reused.",
  },
  labelled_figure: {
    fields: ["labels"],
    read: "labels are the texts printed on or beside the figure. anchor, when given, is the page position where the label's pointer line touches the drawing. What is drawn there is not said: a label \"A\" with an anchor shows that something is named A, not what it is. A text already placed in a structured reading is listed here too, not printed twice. The order of labels means nothing.",
    example: { labels: [{ printed: "A", anchor: [212.4, 308] }, { printed: "stopper" }] },
    remix: "Letters used in the question must all still be on the figure.",
  },
  chart: {
    fields: ["chart", "charts"],
    read: "A graph; charts lists several in one figure. With no kind it is an ordinary graph with scales. An axis has a printed quantity, symbol and unit (or an unsplit title), min and max, major (the step between numbers) and minor (the step of the finest lines), or categories. series points are [x, y] in axis units, read off the drawing, so approximate. With coordinates axis_fraction, or kind sketch, there is no scale: 0 is the origin and 1 the end of the axis, giving shape and order but never values. category_axis means that coordinate counts categories, 0 being the first. A bar has category and value (where it ends on the scale; a stacked part begins at its from), or from, to and height in a histogram, where height is what the axis says, often frequency density; at is the one number a bar stands for. errors are [low, high]. A box is a box plot: min, q1, median, q3 and max, with its printed name in label or category. An interval on a number line has closed per end: true is a filled circle, value included; extends marks an end without limit. shapes are outlines or shaded regions, marks are arrows and guide lines, and annotations name (label_ref) a place (at). A pyramid has a left and a right series, both positive. No series on a complete chart means blank axes. Ignore layout.",
    example: { axes: [{ key: "axis:x", orientation: "x", quantity: "time", unit: "\\pu{s}", scale: "linear", min: 0, max: 10, major: 2 }, { key: "axis:y", orientation: "y", quantity: "speed", unit: "\\pu{m/s}", scale: "linear", min: 0, max: 8, major: 2 }], series: [{ key: "s1", kind: "line", points: [[0, 0], [4, 6], [10, 6]], read_from: "plotted" }], completeness: "complete" },
    remix: "Keep points inside min and max and readable at the minor step; recompute gradients, areas and readings; keep ticks in step with the scale.",
  },
  flow_graph: {
    fields: ["flow_graph"],
    read: "Boxes or words joined by arrows: a flowchart, food chain or web, cycle or process. nodes have the printed text; edges point from one node's key to another's, as the arrow is drawn, with any label printed on it (Yes, No). In a flowchart, shape decision is a diamond, io a parallelogram and terminator a rounded box; elsewhere shape says little. What an arrow means is not stated: in a food web it conventionally points from the food to the eater. blank marks a node the student fills in. The order of nodes is not the order of steps: follow the edges.",
    example: { nodes: [{ key: "node:1", shape: "text", text: "algae" }, { key: "node:2", shape: "text", text: "snail" }], edges: [{ key: "edge:1", from: "node:1", to: "node:2" }], completeness: "complete" },
    remix: "Every edge must join existing nodes, and a decision needs a labelled way out for each answer.",
  },
  "netlist.electric": {
    fields: ["circuit"],
    read: "Components and what they connect to. Each terminal names a net: one continuous piece of wire. Terminals with the same net are joined directly; two components between the same two nets are in parallel; a net with exactly two terminals joins them in series. Polarity is in the terminal names: + and -, anode and cathode; a and b have none. A potentiometer's slider is its moving contact; a transformer's coils are 1a–1b and 2a–2b. label and value are printed beside the component. state is a switch as drawn. Type terminal is a printed connection point, unknown a symbol not recognised. nets lists nets with a printed name, open the wires that end in nothing, arrows the marked currents, spans the voltages marked between two nets, gaps where the student completes the circuit. nonstandard is an invented symbol, offered as a wrong answer. arrangement separate is a set of symbols, not a circuit. Current and voltage are never worked out.",
    example: { components: [{ key: "component:1", type: "cell", value: "1.5 V", terminals: { "+": "net:1", "-": "net:2" } }, { key: "component:2", type: "lamp", label: "P", terminals: { a: "net:1", b: "net:2" } }, { key: "component:3", type: "lamp", label: "Q", terminals: { a: "net:1", b: "net:2" } }], completeness: "complete" },
    remix: "Give every terminal a net, and rewire by changing nets. An ammeter in parallel or a voltmeter in series may be the point: keep it if so.",
  },
  "netlist.logic": {
    fields: ["logic"],
    read: "Logic gates and the wires (nets) between them. type is and, or, not, nand, nor, xor or xnor; a gate reads its inputs, in order from the top, and drives its output. The same net in two places is one wire. The circuit's inputs and outputs are lists of nets; nets gives their printed names, such as A, B and X. A gate with no inputs is drawn unconnected. The truth table is not given: work it out from the gates.",
    example: { gates: [{ key: "gate:1", type: "nand", inputs: ["net:1", "net:2"], output: "net:3" }], inputs: ["net:1", "net:2"], outputs: ["net:3"], nets: [{ key: "net:1", label: "A" }, { key: "net:2", label: "B" }, { key: "net:3", label: "X" }], completeness: "complete" },
    remix: "Only one gate may drive a net. A changed gate changes any truth table or expression in the question.",
  },
  tree: {
    fields: ["tree"],
    read: "A probability tree, drawn left to right. Each branch runs from one node to the next; node:1 is the start, and outcome is the name printed at the branch's end. probability is the text printed on the branch; blank means the student fills in the probability or the outcome. stages are the printed column headings in order. Branches from one node are alternatives, so theirs should add to 1; multiply along a path.",
    example: { stages: ["First spin", "Second spin"], branches: [{ from: "node:1", to: "node:2", outcome: "win", probability: "0.3" }, { from: "node:1", to: "node:3", outcome: "lose", blank: true }, { from: "node:2", to: "node:4", outcome: "win", probability: "0.3" }, { from: "node:2", to: "node:5", outcome: "lose", blank: true }], completeness: "complete" },
    remix: "Branches from one node must still add to 1, and second-stage values must suit replacement or none.",
  },
  venn: {
    fields: ["venn"],
    read: "sets are the printed set names (set:1 when unnamed) and universal the name of the universal set, the rectangle. regions lists every separate region: in names exactly the sets it lies inside, so [\"A\"] is A only, not all of A, and [] is outside every circle. content is what is printed there; whether a number counts members or is itself a member is not said: decide from the question. shaded marks a shaded region, and blank one the student fills in.",
    example: { sets: ["A", "B"], universal: "ℰ", regions: [{ in: [], content: ["4"] }, { in: ["A"], content: ["7"] }, { in: ["B"], content: ["x"] }, { in: ["A", "B"], shaded: true, content: ["2"] }], completeness: "complete" },
    remix: "Region counts must add up to the totals in the text, and none may be negative.",
  },
  molecule: {
    fields: ["molecules"],
    read: "Displayed formulae. list has a SMILES string per drawn molecule and the name, number or letter printed by it. Hydrogens that are drawn are written [H]; a group printed as one label (CH3, OH) is written without them. * is an open end of a chain, and repeat_unit marks a polymer unit in brackets. An atom in square brackets may break the usual valency because it is drawn so. A molecule with no smiles could not be read.",
    example: { list: [{ name: "A", smiles: "[H]C([H])=C([H])[H]" }], completeness: "complete" },
    remix: "Keep to displayed style, with every hydrogen as [H] where they were drawn, and keep names and formulae in the text in step.",
  },
  reaction: {
    fields: ["reaction"],
    read: "A chemical equation with drawn structures. reactants and products list each species with count, the number of molecules, and smiles, or formula when it is typed. The overall smiles is reactants>>products, each species repeated count times. arrow is forward or equilibrium. conditions are printed at the arrow, energy_change beside the equation. Balance is not checked.",
    example: { arrow: "forward", reactants: [{ count: 1, smiles: "[H]C([H])=C([H])[H]" }, { count: 1, formula: "H2" }], products: [{ count: 1, smiles: "[H]C([H])([H])C([H])([H])[H]" }], conditions: "nickel", completeness: "complete" },
    remix: "Change count, structures and smiles together and recheck the atoms on both sides, and any bond energy sum.",
  },
  electron_diagram: {
    fields: ["electron_diagram"],
    read: "Electrons as drawn. In style shells, an atom's shells run from the innermost out, each counting its marks by type (dot, cross, circle); {} is an empty shell. In style lewis, beside counts the marks on each side of the symbol. shared lists the electrons drawn between two atoms. They are not included in shells or beside: to count an atom's outer electrons, add all the shared ones, for both atoms alike. The mark only shows which atom an electron is drawn as coming from. brackets and charge stand on the first atom of an ion and apply to all of it; charge_to_fill_in is a blank charge. nucleus says that the nucleus is drawn; nucleus_holds is what is printed in it (9p 9n: protons and neutrons), and nucleus_drawn counts the circles drawn there by the sign in them (none: an empty circle, which a key may name). An atom without a symbol is known only by its electrons or nucleus. Empty shells or an empty shared pair may be for the student to complete. Counts may be wrong on purpose.",
    example: { style: "shells", atoms: [{ key: "atom:1", symbol: "H", shells: [{}] }, { key: "atom:2", symbol: "F", shells: [{ dot: 2 }, { dot: 6 }] }], shared: [{ between: ["atom:1", "atom:2"], cross: 1, dot: 1 }], completeness: "complete" },
    remix: "Each atom's own marks and its share must match its element, unless it is a wrong option.",
  },
  pedigree: {
    fields: ["pedigree"],
    read: "A family tree. Each individual has a key, a printed label if any, the printed symbol (open, shaded or half-shaded; square or circle) and generation, the row counted from 1 at the top. meaning is what the printed key says of that symbol. With no meaning, the convention (square male, circle female, shaded affected) is likely but not stated: say that you assume it. couples join parents to their children, left to right; empty parents are brothers and sisters drawn without them. boxed groups people the paper draws a box round. blank is a person the student completes. Genotypes are never given.",
    example: { individuals: [{ key: "person:1", label: "1", symbol: "open square", meaning: "unaffected male", generation: 1 }, { key: "person:2", label: "2", symbol: "shaded circle", meaning: "affected female", generation: 1 }, { key: "person:3", label: "3", symbol: "open circle", meaning: "unaffected female", generation: 2 }], couples: [{ parents: ["person:1", "person:2"], children: ["person:3"] }], key: [{ symbol: "shaded circle", meaning: "affected female" }], completeness: "complete" },
    remix: "Symbols must follow the key, and the pattern must stay possible for the inheritance asked about.",
  },
  optics: {
    fields: ["ray_diagram"],
    read: "A ray diagram as drawn, right or wrong. elements are what light meets: surface, mirror, block (with its shape) or lens. points lie on an element. Each ray is one straight piece from one point to another, so a ray that bends or reflects is two rays sharing a point; a missing from or to is a free end. through lists elements crossed without bending. undirected has no arrow; unmarked has none but its direction follows from its neighbour. lines are normal, axis, plane (through a lens), extension (a ray traced back), construction or distance. angles lie between two of these at a point, and label is the printed size or letter; right is a marked right angle. arrows are upright objects or images, objects are bodies (dashed for an image), marks are places on the axis such as F, ranges name what lies between two rays, and media name the material of or beside (where) an element. Reflection, refraction and unprinted angles are not named.",
    example: { elements: [{ key: "element:1", kind: "mirror" }], points: [{ key: "point:1", on: "element:1" }], rays: [{ key: "ray:1", to: "point:1" }, { key: "ray:2", from: "point:1" }], lines: [{ key: "line:1", kind: "normal", at: "point:1" }], angles: [{ key: "angle:1", at: "point:1", between: ["ray:1", "line:1"], label: "35°" }], completeness: "complete" },
    remix: "Angles of incidence and refraction are measured from the normal: keep them consistent with the law and the media, unless a wrong ray is the point.",
  },
  forces: {
    fields: ["force_diagram"],
    read: "Arrows that stand for forces, and what they act on. direction is in degrees anticlockwise from the right (90 is up, 180 left, 270 down), as drawn; label is the printed size or name. on names the body or point a force acts on; towards means the arrow points at it. On a bar, at is a place along it, from 0 at its left end to 1 at its right: forces, pivots and ticks (printed marks) all use it, and a distance runs along the bar from one place to another. angles lie between the two arrows, axes or lines named; right is a right angle. slope is a line's tilt in the same degrees. not_to_scale means nothing may be judged by eye. Which kind of force an arrow is, and whether the forces balance, is not said.",
    example: { forces: [{ key: "force:1", direction: 270, on: "body:1", at: 0.1, label: "3.0 N" }, { key: "force:2", direction: 270, on: "body:1", at: 0.75, label: "F" }], bodies: [{ key: "body:1", kind: "bar" }], pivots: [{ key: "pivot:1", on: "body:1", at: 0.5, label: "pivot" }], ticks: [{ key: "tick:1", on: "body:1", at: 0, label: "0" }, { key: "tick:2", on: "body:1", at: 1, label: "100 cm" }], completeness: "complete" },
    remix: "Change sizes, places and printed distances together: at must agree with the marks and distances printed along the bar, and direction with the printed angles. Work out the resultant or the moments again before giving an answer.",
  },
  field: {
    fields: ["field_diagram"],
    read: "A magnetic or electric field diagram as drawn, right or wrong. direction is in degrees anticlockwise from the right (90 is up, 180 left, 270 down). sources are the things drawn: magnet, with poles naming the pole at each end (all when one letter stands for the whole block); plate or charge, with its printed sign; wire, seen end-on, with current in (a cross) or out (a dot); card, drawn in perspective; block, circle or point for anything else. A pole or sign that is not printed is left out, never guessed. lines follow their arrows: from and to name the source, and its pole, where a line starts and ends, and a missing one is a free end. shape loop closes on itself, around lists what is inside it, and turn is its direction. arrows none means that no arrow is printed, so from and to give no direction, and slope is only a tilt; both ways means that arrowheads disagree. A line may also be a wire, a path of particles or a current: see its label. compasses are plotting compasses, and direction is where the needle's arrow points. places are named positions; on and end put one at an end of a source. in_key marks a sign in the printed key. How far apart lines are, and where they run, is only in the picture.",
    example: { sources: [{ key: "magnet:1", kind: "magnet", poles: { left: "N", right: "S" } }], lines: [{ key: "line:1", shape: "curved", from: { of: "magnet:1", pole: "N" }, to: { of: "magnet:1", pole: "S" } }], compasses: [{ key: "compass:1", direction: 0, label: "P" }], completeness: "complete" },
    remix: "Field lines run from N to S and from + to -, and circle a wire clockwise when its current goes into the page: change poles, signs or currents together with every line and compass, unless a wrong pattern is the point.",
  },
  wave: {
    fields: ["wave_diagram"],
    read: "A wave diagram as drawn, right or wrong. Degrees run anticlockwise from the right (90 is up, 180 left, 270 down). fronts are rows of wavefronts: count of them, shape (straight, arc, circle or loop), the slope of straight ones, and the way arcs bulge. spacing, the distance between neighbours, and a gap's width are in hundredths of the picture's width: compare them with each other, they are not measurements. uneven means that the spacing changes. arrows with one head have a direction, and across names the wavefronts they cross; both_ways arrows mark a distance, spaces is how many wavefront spaces it covers. waves are waves drawn as a curve: crests and troughs are counted from the left, and uneven means that their heights differ. On them, an arrow runs from one feature to another: crest 1, trough 1 and crossing 1 (where the curve crosses its rest level) along the wave, or crest, trough and rest in height. Which arrow is a wavelength, an amplitude or neither is not said. axes are the rest level and the upright axis. bodies are bars (barriers), areas (such as water or glass) and other shapes; lines are boundaries, and hatched marks the back of a reflector. points sit on a wave at a feature, or at a height in hundredths of its amplitude. places are printed words or letters where they stand, in a body if it is named.",
    example: { fronts: [{ key: "fronts:1", shape: "straight", count: 5, slope: 90, spacing: 8 }, { key: "fronts:2", shape: "arc", count: 3, bulges: 0, spacing: 8 }], arrows: [{ key: "arrow:1", direction: 0, across: "fronts:1" }], bodies: [{ key: "body:1", kind: "bar", label: "barrier" }, { key: "body:2", kind: "bar" }], gaps: [{ between: ["body:1", "body:2"], width: 9 }], completeness: "complete" },
    remix: "Diffraction and reflection keep the spacing; refraction changes spacing and direction together, closer in the slower medium. Keep each marked distance and its printed size in step with the text, unless a wrong pattern is the point.",
  },
  stem_leaf: {
    fields: ["stem_and_leaf"],
    read: "A stem-and-leaf diagram as printed, right or wrong. Each leaf is one value: its row's stem followed by the leaf, scaled as the key says. A letter stands for an unknown digit. empty means the student fills the rows in.",
    example: { rows: [{ stem: "2", leaves: ["3", "5", "7"] }, { stem: "3", leaves: ["4", "6"] }], key: "2 | 5 represents 25", completeness: "complete" },
    remix: "Keep leaves in order, one digit each, and include every stem in the range, even one with no leaves. The key must fit the values and their unit.",
  },
  chromatogram: {
    fields: ["chromatogram"],
    read: "A paper chromatogram. lanes run from left to right, one for each place where something was put on the baseline, with the name printed there; spots are listed from the baseline up. rf is how far up a spot's middle is drawn, as a share of the way from the baseline to the solvent front; at is its height on the printed scale, when there is one. front, baseline and distances hold the names printed for them; a distance runs between the baseline, the solvent front or a spot.",
    example: { lanes: [{ name: "X", spots: [{ rf: 0.5, at: 4 }] }, { name: "Y", spots: [{ rf: 0.33, at: 2.6 }, { rf: 0.88, at: 7.1 }] }], baseline: ["baseline"], front: ["solvent front"], scale: { from: 0, to: 8, step: 1, title: "cm" }, completeness: "complete" },
    remix: "Keep the solvent front above every spot. Two substances that share a dye have a spot at the same height, and a pure substance has one spot. Change the question's Rf values with the spots.",
  },
  panel: {
    fields: ["text_boxes"],
    read: "Ruled boxes with words in them, in reading order: a list of numbers to choose from, a rule or formula, a worked calculation, a notice, or number cards side by side. text holds the lines of each box from top to bottom; … is a space where the student writes.",
    example: { boxes: [{ text: ["2  3  5  8  13  21"] }], completeness: "complete" },
    remix: "Change the words or numbers with the question that uses them: every number the question asks for must still be in the box, and only as often as it should be.",
  },
  particles: {
    fields: ["particle_diagram"],
    read: "Circles as drawn: atoms and molecules, or balls and counters. kinds are the different circles, by shade and size (a percentage of the largest), with how many there are. groups say which kinds are joined: of lists the circles of one group (one entry is a single circle), count how many such groups, and in the box or bag they are in. touching means the circles are packed against each other, as in a solid. mark is the sign or symbol printed in a circle. lattice says that all circles are bonded into one structure, with how many bonds join which kinds. What a kind stands for is in the question or its key.",
    example: { containers: [{ key: "container:1", kind: "box" }], kinds: [{ key: "kind:1", fill: "black", size: 100, count: 3 }, { key: "kind:2", fill: "white", size: 100, count: 5 }], groups: [{ in: "container:1", of: ["kind:1", "kind:2"], count: 3 }, { in: "container:1", of: ["kind:2"], count: 2 }], completeness: "complete" },
    remix: "One kind of group is a pure substance, several a mixture; groups of different kinds are a compound. For picking balls, keep the counts in step with the text and the probabilities.",
  },
  pie: {
    fields: ["pie_chart"],
    read: "A pie chart as drawn, right or wrong. sectors go clockwise: from is where one starts, in degrees clockwise from the top, and size is its drawn angle; 360 is the whole. label is the printed name and printed_size the angle or percentage printed in it (a figure not drawn to scale can differ from size). shading is a colour or hatched, and a key elsewhere may name it. empty is a circle for the student to divide, start a line already drawn in it, ticks a scale printed round it.",
    example: { sectors: [{ key: "sector:1", from: 0, size: 90, label: "Bus", printed_size: "90°" }, { key: "sector:2", from: 90, size: 270, label: "Walk" }], completeness: "complete" },
    remix: "Sizes must add up to 360 and match the frequencies: angle = frequency ÷ total × 360. Choose totals that divide 360 well (24, 36, 60, 72, 120).",
  },
  geometry: {
    fields: ["geometry"],
    read: "Points, and what joins them. Other parts refer to points by printed name; point:5 is an unnamed one. A point has on_grid [across, up], in squares from the grid's bottom left corner, or near [across, up], its rough place in hundredths of the picture's width from the bottom left: a guide to the look, never a measurement. not_to_scale means nothing may be judged by eye. A line lists its points in order. An angle is at its corner, between a point on each arm; right, reflex and arcs (equal numbers of arcs mark equal angles) are as drawn. size is the printed size of an angle, length, distance or arc; the ends of a distance, a size on its own arrowed line, are not said. marks: equal with count 2 is two ticks, and lines with the same count are equal; parallel counts arrowheads in the same way; direction is a vector from the first point to the second. circles and arcs have a centre, through (points on them) and touching (tangent lines); major is over half. rims are a solid's circular edges; two solids sharing a rim are joined there. shapes are single outlines. shaded lists painted areas by their corners; black means painted black, and an area not listed is white. grid.shaded lists [column, row] squares counted from 1 at the bottom left; grid.dots means only the crossings are printed, as dots. Anything not marked, such as equal sides or a right angle, must not be assumed.",
    example: { not_to_scale: true, points: [{ name: "A", near: [5, 10] }, { name: "B", near: [90, 10] }, { name: "C", near: [48, 70] }], lines: [{ key: "line:1", points: ["A", "B"] }, { key: "line:2", points: ["B", "C"] }, { key: "line:3", points: ["C", "A"] }], angles: [{ key: "angle:1", at: "A", between: ["B", "C"], size: "50°" }], marks: [{ key: "mark:1", kind: "equal", between: ["A", "C"], count: 1 }, { key: "mark:2", kind: "equal", between: ["B", "C"], count: 1 }], completeness: "complete" },
    remix: "Sizes must stay possible together: angle sums, triangle sides, equal and parallel marks. On a grid, move on_grid and any coordinates in the text together.",
  },
});

const contents = (parts) => parts.flatMap((part) => [
  ...(part.content ?? []), ...(part.choices ?? []).flatMap((choice) => choice.content ?? []), ...contents(part.parts ?? [])]);

// Whether a figure item has a structured reading, beside its picture and labels.
export const hasReading = (item) => Object.entries(GUIDES).some(([id, { fields }]) =>
  !["table", "response", "labelled_figure"].includes(id) && fields?.some((field) => item[field]));

// The formats an envelope's parts use, in the order of the guides.
export function usedFormats(parts) {
  const used = new Set();
  for (const item of contents(parts)) {
    if (item.format) used.add(item.format);
    for (const own of [item, ...(item.labels ?? []), ...(item.captions ?? [])]) for (const { format } of own.notation ?? []) used.add(format);
    for (const [id, { fields }] of Object.entries(GUIDES)) if (fields?.some((field) => item[field])) used.add(id);
  }
  return Object.keys(GUIDES).filter((id) => used.has(id));
}

// The guide for an envelope: general rules, and the formats it uses.
export function guideFor(parts) {
  return { general: GENERAL, remix: REMIX, formats: Object.fromEntries(usedFormats(parts).map((id) => {
    const { fields, ...guide } = GUIDES[id];
    return [id, { ...(fields ? { fields } : {}), ...guide }];
  })) };
}

// The same for a tutor with a small context: how to read what the question
// uses, without examples or remixing, or the pictures and label positions that
// it is not sent.
export function briefGuide(parts) {
  const formats = usedFormats(parts).filter((id) => !["picture", "labelled_figure"].includes(id)), readings = contents(parts).some(hasReading);
  return [
    "How to read the question data:",
    "- Printed text may be wrong on purpose. completeness partial means part of a figure was not read: say so, do not guess it.",
    "- Keys such as net:1 or point:5 are internal: never show them to the student.",
    ...(readings ? ["- A figure with a structured reading below can be used through it, although you cannot see the picture."] : []),
    ...formats.map((id) => `- ${(GUIDES[id].fields ?? [id]).join(", ")}: ${GUIDES[id].read}`),
  ].join("\n");
}
