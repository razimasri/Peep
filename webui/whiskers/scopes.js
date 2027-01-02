// Which papers each version of a component can affect. Data only: the rules are
// in schema/extraction-versioning.md ("Update scopes") and run-state.js applies
// them. A version not listed here affects every paper.
// Every new version in versions.js gets an entry: conditions under `affects`, or
// "all" with the reason. When in doubt, "all".
const question = ["question_paper"];
// Stopping a search early can only take a reading from a stored figure or note
// the stop on one. readDrawing is called for figure blocks alone.
const searchBudget = { affects: [{ role: question, figures: true }],
  why: "Each drawing reader stops after a set number of comparisons; only figures are given to them." };

// The limits are gone: a figure whose reader was stopped is read to the end.
// Which were stopped is stored only for recent runs.
const noLimit = { affects: [{ role: question, figures: true }],
  why: "A reader once stopped by a limit on comparisons, pieces or marks now finishes; older runs do not store which were stopped." };

// What a page really prints (printed-ink.js) reaches a reading through its figures.
const printedInk = { affects: [{ role: question, figures: true }],
  why: "Ink cut away by a clip is left out and dotted graph paper is read as lines; which figures hold either is not stored. Pictures look the same, so schemes keep theirs." };

// The fault stopped the whole reading, so no paper that was read is affected (no
// role is listed). One that failed is tried again whenever a version changes.
const failedOnly = (what) => ({ affects: [{ role: [] }], why: `${what} ended the reading of the paper with an error; readings that succeeded did not meet it.` });

export const SCOPES = Object.freeze({
  metadata: {
    13: { affects: "all", why: "A cover is routed by its corrected letters; which covers were corrected is not stored." },
    14: { affects: [{ role: question, series: ["y"] }],
      why: "Specimen filenames alone: \"teacher-s-notes\" and \"roleplay\" no longer name a question paper." },
    15: { affects: [{ role: ["pre_release_material"] }],
      why: "Only a cover headed as pre-release material can now be a notice instead; no question paper or mark scheme is." },
    16: { affects: [{ role: [] }],
      why: "Files whose name and cover differ were refused until now, so none is stored; a file already verified has no difference to overrule." },
    17: { affects: [{ role: [] }],
      why: "An IB cover naming a language without its course; the stored paper changes its subject, not its content (misfiled.js languageCourses)." },
    18: { affects: [{ role: [] }],
      why: "Listed covers that misprint their paper (known-flaws.js), which were refused or are refiled (misfiled.js); IB schemes refused for a time zone only their filename gives." },
    19: { affects: [{ role: [] }],
      why: "The text booklet of IB reading comprehension, which has no reading of its own; stored ones are refiled (misfiled.js readingPapers)." },
    20: { affects: [{ role: [] }],
      why: "Files refused until now: several papers in one file (bundled-papers.js), covers read with their running footer, and covers whose printed reference, heading or filename settles what they leave out." },
    21: { affects: [{ role: [] }],
      why: "A session's mark schemes kept as one scheme go back to import/ and are filed one by one (misfiled.js release); nothing else is read differently." },
    22: { affects: [{ role: [] }],
      why: "Survey maps, refused until now because they print no paper (survey-map.js), names of a paper's second insert, and IB 1B markschemes whose re-reading failed because their cover leaves the letter out." },
  },
  glyphs: {
    43: { affects: "all", why: "Zapf ticks and crosses told from digits by their drawing; older runs do not store their fonts." },
    44: { affects: "all", why: "Each page's main font is now checked against reviewed outlines, on every board and in schemes; older runs did not record those lookups." },
    45: { affects: "all", why: "Unresolved glyphs are classified again; older runs do not hold what the classification needs." },
    46: { affects: "all", why: "Weight per glyph in merged fonts; older runs do not store their fonts." },
    47: { affects: "all", why: "Slant and weight per glyph from more fonts; older runs do not store their fonts." },
    48: failedOnly("A drawing with tens of thousands of points"),
  },
  page_text: {
    48: { affects: "all", why: "Corrected characters reach drawn text, tables and formulas; follows glyphs 44." },
    49: { affects: "all", why: "Bold and regular ranges inside one span; follows glyphs 46." },
    50: { affects: "all", why: "Weight and slant kept apart in one span; follows glyphs 47." },
  },
  written_layout: {
    104: { affects: [{ role: question, route: ["cambridge/written", "ib/written"] }],
      why: "A number on a graph's scale opens no question: WrittenLayout alone, which mark schemes and multiple choice do not run." },
    105: { affects: "all", why: "Layout decisions use corrected characters, also in the lines schemes read; follows glyphs 44." },
    106: { affects: [{ role: question, route: ["cambridge/written"] }],
      why: "Starred numbers and Either/Or (choice-layout.js) are read on this route alone. The new note on missing numbers needs a gap in them, which no stored IB paper has." },
    107: { affects: [{ role: question, route: ["cambridge/written", "ib/written"] }],
      why: "Notes pages, labels the text refers to and numbered answer lines are read by WrittenLayout, which mark schemes do not run. Which papers print them is not stored." },
    108: { affects: [{ role: question, route: ["cambridge/written", "ib/written"] }],
      why: "The page's own rule and white ground are left out of figures and tables in the written stages of kernel.js, which schemes and multiple choice do not run. A figure they hid may be found now, so papers without one are read too." },
    109: { affects: [{ role: question, route: ["cambridge/written"], syllabus: ["0652", "0653", "0654"], component: ["5"] }],
      why: "A page headed exactly \"Chemistry practical notes\" is left out. The whole library's word index holds that heading in 86 papers, all Paper 5 of these three syllabuses, 2002 to 2013." },
    110: { affects: [{ role: question, route: ["cambridge/written"] }],
      why: "An introduction printed between two parts goes to the next one; only the Cambridge written reading does this. Which papers print one is not stored." },
    111: { affects: [{ role: [] }],
      why: "More ways of numbering, known only to the second reading of a Cambridge paper in which no question opened. Those papers failed until now; the 29 stored ones that needed the second reading read the same." },
    112: { affects: [
      { role: question, route: ["cambridge/written"], syllabus: ["9489"], year: [2023, 2025] },
      { role: question, route: ["cambridge/written"], syllabus: ["9608"], year: [2015, 2021] },
      { role: question, route: ["cambridge/written"], syllabus: ["9702"], component: ["5"], year: [2015, 2015] },
      { role: question, route: ["cambridge/written"], syllabus: ["9707"], year: [2015, 2015] }],
      why: "The notice \"To avoid the issue of disclosure\" is left out. The whole library's word index holds it in the last question of 27 written papers, all of these." },
  },
  mcq_layout: {
    52: { affects: "all", why: "Raised figures above a question and formulas opening with a choice letter: which papers print them is not stored. Only multiple choice has this component." },
    53: { affects: "all", why: "Letters across stacked pictures, letters inside a drawing, upright arrows and white page backgrounds: which papers print them is not stored." },
    54: { affects: [{ board: ["Cambridge"] }],
      why: "Questions headed by a label word (\"Vraag 3\") are read for Cambridge papers alone; which of them print one is not stored." },
    55: { affects: [{ board: ["Cambridge"] }],
      why: "Choice letters set as one string (\"B C D\") are told apart in Cambridge papers alone; older runs do not store which questions they are missing from." },
    56: { affects: [{ board: ["Cambridge"], syllabus: ["0610", "0625", "0653", "0654", "0973", "8024", "9701", "9702", "9708"], year: [2016, 2023] }],
      why: "The notice \"To avoid the issue of disclosure\" is left out. The whole library's word index holds it in 17 multiple-choice papers, all of these syllabuses and years." },
  },
  scheme_layout: {
    13: { affects: "all", why: "Any scheme can hold the labels, totals, shading or turned pages read now; older runs do not store them. Only mark schemes have this component." },
    14: { affects: "all", why: "A part's row begins at the rule above its label, in any ruled scheme. Only mark schemes have this component." },
    15: { affects: "all", why: "A range of parts can label any scheme's entry; older runs keep only its first part. Only mark schemes have this component." },
    16: { affects: "all", why: "A label in two pieces, parts lettered otherwise than the paper's, or a line in the page's margin can stand in any scheme; older runs do not store them. Only mark schemes have this component." },
  },
  figure_capture: { 5: printedInk,
    6: { affects: [{ role: question, figures: true }, { role: question, year: [2026, 2026] }],
      why: "Version 5 alone took parts of a watermark for figures, or lost one it had told before; every watermarked paper found is of 2026. Older runs are due for 5 already." } },
  mcq_chart: { 73: printedInk, 74: noLimit },
  written_chart: { 51: printedInk, 52: noLimit },
  circuit_reading: { 5: searchBudget, 6: noLimit },
  logic_reading: { 2: searchBudget, 3: noLimit },
  venn_reading: { 4: searchBudget, 5: noLimit },
  tree_reading: { 2: searchBudget, 3: noLimit },
  molecule_reading: { 5: searchBudget, 6: noLimit },
  electron_reading: { 4: searchBudget, 5: noLimit },
  pedigree_reading: { 4: searchBudget, 5: noLimit },
  optics_reading: { 10: searchBudget, 11: searchBudget, 12: noLimit },
  forces_reading: { 2: searchBudget, 3: noLimit },
  geometry_reading: {
    11: { affects: [{ role: [] }], why: "Faster searches with the same result in every reader (near.js). Only a paper too slow to finish reads differently, and a failed one is tried again." },
  },
  field_reading: { 3: searchBudget, 4: failedOnly("A speck taken for a line"), 5: noLimit },
  wave_reading: { 5: searchBudget, 6: noLimit },
  pie_reading: { 4: searchBudget, 5: noLimit },
  chromatogram_reading: { 2: searchBudget, 3: noLimit },
  panel_reading: { 2: searchBudget, 3: noLimit },
  particles_reading: { 3: searchBudget, 4: noLimit },
  stem_leaf_reading: { 2: searchBudget, 3: noLimit },
});
