# IB development log

Plan and stages: [IB Diploma groundwork](../schema/ib-groundwork.md).

## Session 1: 18 December 2026, corpus census and covers (stage 1)

Scope: the last five examination years, 2021–2025. Read-only. No engine code
changed. Evidence was taken from filenames and MuPDF page text through the
existing `mupdf-evidence.js` adapter. There was no visual review. The census,
the cover sample and the scripts are retained under `generated/ib-development/`
(ignored by git).

### Corpus

Root: `\\192.168.1.202\examarchive\IBO\IB PAST PAPERS - YEAR\<year> Examination Session\`.
Inside each year there are `May <year> Examination Session/` and
`November <year> Examination Session/` folders. Some years also have
`DONATED PAPERS <M|N><yy>/` folders. Below the session level, papers are
grouped by subject group, and sometimes sit under `files and resources/`,
`PDFs/` or `HTML/files and resources/`. May 2024 has both a `PDFs/` and an
`HTML/` copy. The archive also holds 2010–2020 and `_original_zips/`; these
are not in scope yet.

| Count, 2021–2025 | Files |
| --- | ---: |
| PDFs (excluding `resources/` and `audio/`) | 7,701 |
| Match the filename grammar below | 6,904 |
| Unmatched | 797 |
| Basenames occurring more than once | 1,277 |

Most unmatched files are language-acquisition listening comprehension papers,
which have no paper number. The rest have not been classified.

The distinct English papers in science, computer science and mathematics were counted
by key: session, subject, paper, descriptor, time zone, level and role. Donated folders are excluded.

| Session | QP | MS |
| --- | ---: | ---: |
| May 2021 | 57 | 55 |
| Nov 2021 | 35 | 33 |
| May 2022 | 57 | 55 |
| Nov 2022 | 35 | 33 |
| May 2023 | 81 | 79 |
| Nov 2023 | 72 | 70 |
| May 2024 | 87 | 84 |
| Nov 2024 | 57 | 54 |
| May 2025 | 126 | 122 |

The subjects are Biology, Chemistry, Physics, Computer science, Design technology,
ESS, Sports exercise and health science, Maths AA and Maths AI. Thirty-five
question papers have no markscheme under the same key; most are resource or case-study booklets.

### Filename grammar (observed)

`<Subject>_paper_<n>[A|B][_<descriptor>]_[TZn_][[Lang]_]<HL|SL|HLSL>[_markscheme][_<Language>].pdf`

- Paper numbers are 1, 2 or 3; from May 2025 the sciences have `1A` and `1B`.
- Descriptors: `question_booklet`, `resource_booklet`, `text_booklet`, `case_study`,
  `reading_comprehension…`, `history_of_…`, `pre-released_statement`.
- Time zones: none, `TZ0`, `TZ1`, `TZ2` or `TZ3`. Language: none means English;
  otherwise `_French`, `_Spanish`, or `[German]_`.
- Separators are inconsistent (single or double underscores). The grammar must
  tolerate this, never rely on it.

### Covers (12-document seeded sample, seed 20261218)

Strata cover years 2021–2025, both sessions, QP and MS, sciences and maths,
SL and HL, papers 1, 1A, 1B, 2 and 3, and one ESS resource booklet.
The current identification classifies every IB question paper as `other` and
every markscheme as `mark_scheme`, with the expected Cambridge-evidence issue.
All stay `unverified`, as intended.

- **Question papers** begin with a one-page IB licence notice. The printed cover
  is PDF page 2. It shows the subject, level (`Standard level`/`Higher level`), `Paper 1A` or
  `Paper 1 – resource booklet`, the full date, duration, instructions,
  `The maximum mark … is [40 marks]`, a document number such as `2221 – 6507`, and the
  printed page count (PDF pages minus one).
- **Time zone is not printed on question papers.** From November 2024 the covers
  list `Zone A/B/C` with a time of day for all three zones. The time-zone variant of a question paper is
  only a filename claim.
- **Markschemes** have the printed cover on PDF page 1. Up to May 2023 they show a reference code such as
  `M21/4/PHYSI/HPM/ENG/TZ1/XX/M` (session and year / group / subject / level and paper / language / TZ).
  From November 2023 they show a document number instead, such as `8823 – 7202M`. The cover then reads `Markscheme | <Month year> |
  <subject> | <level> | Paper <n> | <n> pages`. The internal licence text is on page 2.
- **Document number**: in all five sampled numbers the first four digits are
  `2` (May) or `8` (November), then `2`, then the two-digit year. A markscheme carries its
  question paper's number plus `M` (`2225 – 6720` ↔ `2225 – 6720M`, Physics HL
  1B TZ3). This is the printed pairing key from November 2023. Earlier pairs share no printed
  key; they match only on subject, level, paper, session and the filename time zone.
- Every inner page has a running header: `– n –` and the document number (or the old reference code on markschemes).
  This page furniture must be removed. Some papers have a
  barcode-like footer such as `08EP01` or `20EP01`.
- MCQ markscheme (2021 Physics P1): a multi-column answer grid (`1. D … 31. A …`).
  2025 1B markscheme: `Question | Answers | Notes | Total` grid, preceded by
  numbered general marking rules (ECF, «optional text», units and significant figures).
- Answer lines in the 2025 1B question paper read as runs of `�`, so the dotted leaders
  are unmapped glyphs. Expect `glyphs`/`written_layout` work.

### Consequences for the plan

1. Identity must read PDF page 2 for question papers and page 1 for markschemes, or find the
   cover by its content rather than assuming a page.
2. Variant (time zone) for question papers: filename-only. This needs an explicit
   policy (see the open decisions in the plan). The Cambridge rule says that folder names never
   establish identity, and printed evidence must agree with the filename.
3. The syllabus code comes from the subject name. The old reference code gives
   `PHYSI`/`CHEMI`/`COMSC`, but newer documents print only the subject name, so the code needs
   a name-to-code table, verified against old reference codes.
4. Duplicates (folder copies, donated papers) are expected; deduplicate by SHA-256
   as for Cambridge.

### Not done

No PDFs were copied into `repository/IBO/`. There were no identification changes,
extraction runs or AI reference transcriptions. Humanities, languages and
2010–2020 are out of scope.

## Session 2: 18 December 2026, identification (stage 2)

Built `webui/whiskers/ib-identification.js`, dispatched from `identifyDocument`
when a cover has IB evidence and no Cambridge evidence. `catalogue.js` reads PDF page 2
after an IB licence page (both `readCover` adapters now take a page number). IB results get a
placement such as `["IB","PHYSI",2021,"may","HP2","TZ2"]` and a repository path, and no route.
Identification only: nothing is extracted or imported.

**Additional evidence.** Old-style markscheme references for all nine in-scope subjects
(2021 to May 2023) give these codes: `BIOLO CHEMI PHYSI COMSC DESTE ENVSO SPEXS MATHX MATHY`.
The level and paper token is `H`/`S`/`B` + `P` + paper, with `M` for an MCQ Paper 1. `TZ0` means a single zone.
Markscheme covers name no publisher; the IB reference or the `…M` document number is the board evidence.

**Printed variants found during checking** (each now handled, with a comment at its rule):

- `2224 –7108M`: no space after the dash (Maths AA HL P3 TZ2 markscheme, May 2024).
- `Higher` without "level" (Physics HL P1 markscheme, Nov 2024).
- May-session papers dated `29 April 2025` (Physics 1B). The session comes from April/May
  or October/November and is cross-checked against the document-number digit.
- Source typo, held: the Nov 2021 Physics HL P1 markscheme cover prints `N21/4/PHISI/…`,
  but its page 2 prints `PHYSI`. The printed claims conflict, so it stays unverified for review.

**Checks.** `inspectDocument` was run through MuPDF on two seeded samples (seeds 1812 and
2412). Each sample had 4 documents per session for each of the 9 sessions, plus 2 non-English documents.

| Sample | English verified | English held | Non-English held |
| --- | ---: | ---: | ---: |
| Seed 1812 | 35 / 36 | 1 (PHISI typo) | 2 / 2 |
| Seed 2412 (held out) | 36 / 36 | 0 | 2 / 2 |

The seed 1812 run also included two Cambridge documents (0478_s15 QP and MS): both are still verified,
with routes `cambridge/written` and `cambridge/scheme`. Spot-checked identities matched
their filenames and covers. No whole-corpus run was made, so the verified rate across all
2021–2025 documents is unknown.

**Not done:** CS case studies, question booklets and resource booklets other than ESS have no
cover rules; they stay unverified. Pairing by document number, persistence,
`sessionLabel` names for IB, and the browser intake view were not exercised.

## Session 3: 20 December 2026, multiple choice (stage 3)

Built the `ib/mcq` route on branch `ib-mcq`. Routing: `identification.js` `ibRoute` gives
`ib/mcq` to a verified IB question paper whose cover prints "choose the answer you consider
to be the best"; everything else stays identified only. The kernel reads the IB cover from
page 2 after the licence page. IB stages are a board module, `webui/whiskers/boards/ib/`,
registered as `ib_mcq_layout` (depends on `page_text` and the shared `mcq_layout`) in the
`ib_mcq` pipeline; Cambridge code paths are unchanged (questions identical on 9702/9701/9700
m24 qp 12 and 9702 m24 qp 22).

**Printed conventions.** Question numbers "12." at 42.5 pt; options "A." to "D." at 70.9 pt
with their text at 99.2 pt; furniture "– 3 –", "2224 – 6201", "Turn over"; the last page
ends with "Disclaimer:" and "References:" whose numbered entries are not questions. 2025
Paper 1A covers state "The maximum mark for paper 1A is [40 marks]".

**PDF.js covers.** Browser intake reads covers with PDF.js, which splits digit groups
("8 May 20 24", "2 2 24 – 6201"); dates and document numbers are now read with the pieces
rejoined (`ib_metadata` 1 → 2).

**Checks.** CLI extract (MuPDF), all succeeded with labels 1..n in order: Biology HL S21,
Chemistry SL S21, Biology SL and Physics HL M24, Chemistry HL M24 TZ1, Biology SL and
Chemistry HL N24, Biology and Chemistry HL Paper 1A M25 (30 or 40 questions; 3.7 to 4
options per question; options drawn on a graph, such as Chemistry M24 TZ1 Q19, are kept as
the figure). Browser intake on a scratch library: Chemistry M24 and Biology 1A M25 saved
(syllabus `IB`/`CHEMI`/`IBDP`, entries `may`/`HP1`/`TZ1`, runs `whiskers-js-ib_mcq`), the
markscheme listed as not importable yet.

**Not done:** IB markschemes (answer keys), written papers, maintenance, non-English papers,
the reaction arrow drawn as a path in equations (Chemistry M24 Q19 reads "2HCl (aq)  S (s)").

**Answer keys (same session).** `boards/ib/scheme.js` reads Paper 1 / 1A markschemes of
BIOLO, CHEMI, PHYSI, DESTE and SPEXS (`ib/scheme`, component `ib_scheme_layout`): each "12."
with the letter printed on its row, "–" for a question that does not exist. Checked: Chemistry
HL M24 TZ1 (40), Biology HL 1A M25 (40), Chemistry SL M21 TZ1 (30), no issues. Browser intake
on a scratch library imported both papers and both keys, 40/40 linked each; the scheme runs
record `ib/scheme` as their route and profile.

## Session 4: 20 December 2026, written papers (stage 4)

**Route.** A verified IB question paper that is not multiple choice routes to `ib/written`
(profile `ib-alpha-written`). `boards/ib/written.js` (component `ib_written_layout`, pipeline
`ib_written`) prepares each page for the shared written layout:

- Pages 1 (licence) and 2 (cover) hold no questions.
- Question numbers print as "1." at 42.5 pt (Cambridge: "1" at 49.6 pt). They read as "1",
  and margins are measured from that edge. Part labels stand at 70.9 pt "(a)" and 99.2 pt
  "(i)", deeper than the shared 105 pt limit allows once shifted, so the board sets its
  own part margin (a `WrittenLayout` option; Cambridge keeps 105).
- Furniture: "(Question 5 continued)", "(This question continues on the following page)"
  or "on page 7", "Turn over", "All other texts, graphics and illustrations ©…", and from
  "Disclaimer:"/"References:" on. Mathematics heads each question with "[Maximum mark: 6]",
  which its parts' marks already give.
- Answer lines in the answer boxes are unmapped glyphs, read as "\b�����…". They read as dots,
  so they become answer space. A page of nothing but answer lines (the shared answer pages
  after Section B) belongs to no single question and is left out.
- No IB wording cues exist yet, so `intent_cues` is not in the pipeline.

**Checks.** CLI extract (MuPDF), no errors, question labels in order:

| Paper | Questions | Parts | Marks / printed |
| --- | --- | --- | --- |
| Biology HL P2 M21 TZ1 | 8 | 39 | 85 / 72 (Section B choice) |
| Physics HL P2 M21 TZ1 | 10 | 70 | 90 / 90 |
| Biology HL P2 M24 TZ1 | 8 | 45 | 85 / 72 (Section B choice) |
| Chemistry HL P2 M24 TZ1 | 7 | 84 | 90 / 90 |
| Chemistry HL P3 M24 TZ1 | 24 | 136 | 135 / 45 (options) |
| Physics SL P2 M24 TZ1 | 8 | 37 | 50 / 50 |
| Biology SL P2 M25 TZ1 | 7 | 33 | 64 / 50 (Section B choice) |
| Chemistry HL P2 M25 TZ1 | 8 | 78 | 90 / 90 |
| Physics HL P1B M25 TZ1 | 3 | 19 | 20 / 20 |
| Maths AA SL P1 M24 TZ1 | 9 | 40 | 80 / 80 |

Browser intake on a scratch library saved Chemistry HL P2 M25 and Physics SL P2 M24
(runs `whiskers-js-ib_written`, format `ib-written`, maximum marks 90 and 50, part marks
90 and 50; integrity and foreign keys clean; nothing needing attention). Cambridge written
output (9702 m24 qp 22, 0654 s17 qp 41 and 42) is unchanged apart from the provenance list of
registered components.

**Known limits.**
- Optional questions (Biology Section B "answer two", Chemistry Paper 3 options) are not
  marked as alternatives; their parts' marks exceed the printed total, which is reported.
- Symbol-font glyphs without a reading (SymbolEP, MT-Extra, SymbolMT; for example the
  equilibrium arrow) are missing from equations and reported as undecoded. Readings belong
  in `glyph-outlines.js`, which is shared with Cambridge.
- Mathematics: a frequency table read as stacked fractions; a subscript lost ("un" for uₙ).
- Figures were not reviewed visually. Computer science papers were not sampled.
- Maintenance stays off for IB runs.

## Session 5: 20 December 2026, written markschemes (stage 5)

**Route.** Markschemes of Biology, Chemistry and Physics other than Paper 1 / 1A route to
`ib/scheme` with `scheme: "written"` (profile `ib-alpha-markscheme`); the kernel reads them
with `boards/ib/markscheme.js` (component `ib_markscheme_layout`, pipeline `ib_markscheme`).
The schemes are landscape ruled tables, one row per smallest sub-part. The first row of each
table holds the header cells Question, Answers, Notes (not in every scheme) and Total; their
cell edges give the columns, because the headings may be centred (2021, 2024) or left
aligned (2025). The question cell prints "1." "(b)" "(ii)", in older schemes "1." "b" "ii",
sometimes in one span "6. (b) (i)". A row without a question label continues the previous
entry across a page break. Each entry keeps the answers and notes as printed lines and the
Total as its maximum mark. Saved scheme runs need review, as Cambridge written schemes do.

**Identification** (`ib_metadata` 2 → 3).
- The dash of a markscheme's document number can be a glyph without a mapping, read as
  "2224�œ�6002M" (MuPDF) or "2224ௗ±ௗ6002M" (PDF.js; Biology HL P2 M24). The separator is now
  one to three characters other than digits, spaces and Latin letters.
- The 2025 Paper 1B markscheme cover prints "Paper 1" (the 1A cover prints "Paper 1A"); a
  filename 1A/1B then refines the printed Paper 1, recorded as `paper_evidence: "filename"`.

**Checks.** CLI reading, every row labelled and totalled, no issues:

| Markscheme | Entries | Marks | Matches the paper's parts |
| --- | --- | --- | --- |
| Physics HL P2 M21 TZ1 | 49 | 90 | 49 of 49 leaf parts |
| Biology HL P2 M24 TZ1 | 35 | 85 | 35 of 35 |
| Chemistry HL P2 M24 TZ1 | 61 | 90 | 61 of 61 |
| Chemistry HL P2 M25 TZ1 | 56 | 90 | 56 of 56 |
| Physics HL P1B M25 TZ1 | 13 | 20 | 13 of 13 |

Browser intake on a scratch library imported Chemistry HL P2 M25 and Biology HL P2 M24 with
their markschemes: 56/56 and 35/35 linked; integrity and foreign keys clean; nothing needing
attention. Cambridge scheme readings (9702 m24 ms 12 and 22) are unchanged.

**Known limits.**
- Mathematics markschemes are not tables (method and accuracy marks in running text) and
  are not routed yet; nor are other subjects' written markschemes.
- Built-up formulas in the answers (fractions, Word equation objects) read out of order, and
  some equation glyphs map to unrelated characters ("퐽퐽 푚푚푚푚" in Chemistry M25).
- Marking points are not separated: the tick (✔) after each point, lettered points "a. … ;",
  "OR" alternatives and "max" caps stay in the answer text.
- Maintenance does not re-read IB schemes.

## Session 6: 21 December 2026, mathematics markschemes (stage 5)

**Sample.** Seven markschemes with their papers, both courses, all three papers, SL and HL:
AA SL P1 M21 TZ1, AI HL P2 M21 TZ1, AA HL P2 N23 TZ2, AI HL P3 N23, AA HL P1 M25 TZ1,
AI SL P2 M25 TZ2, AA HL P3 M25 TZ3. All identify as verified (`MATHX` = Analysis and
approaches, `MATHY` = Applications and interpretation).

**Route.** Markschemes of `MATHX` and `MATHY` route to `ib/scheme` with `scheme: "maths"`
(profile `ib-alpha-maths-markscheme`); the kernel reads them with
`boards/ib/maths-markscheme.js` (component `ib_maths_markscheme_layout`, pipeline
`ib_maths_markscheme`). These schemes are running text, not tables: a question opens with
"N.", parts with "(a)" and "(i)", mark codes (A1, (M1), R1, AG) sit at the right edge, a
part ends with "[N marks]" ("[1 mark]", "[3marks]") and a question with "Total [N marks]" or
"[Total: 28 marks]". Label columns differ between schemes (parts at x 42.6, 70.9, 78.6 or
85.2; "7. (a)" and "(a) normals of" can be one span), so labels are taken by sequence: the
next question number, the next letter, the next roman numeral; "(i)" after "(h)" is a
sub-part unless the letter already has sub-parts. A "1." restarts the reading until the
first question total, which passes over the numbered instructions (items 1–10 at the front).
A part total shared by sub-parts ("(a) (i) … (ii) … [5 marks]") goes to the last of them,
as the question paper extraction does, and every entry of the group records
`rules.shared_total`. Marking printed before a part's sub-parts (AI HL P2 M21 2(b), 7(b))
stays a part-level entry in the group. Parts still open at the question total take what it
leaves, which also gives a question without parts its marks. Each question's part marks are
checked against its total.

**Checks.** CLI reading, every entry labelled, no issues; label comparison with the
extracted papers:

| Markscheme | Entries | Marks | Against the paper |
| --- | --- | --- | --- |
| AA SL P1 M21 TZ1 | 28 | 80 | 28 of 28 leaf parts |
| AI HL P2 M21 TZ1 | 45 | 110 | 43 of 43 leaves, 2 part-level groups |
| AA HL P2 N23 TZ2 | 37 | 110 | 37 of 37 |
| AI HL P3 N23 | 27 | 55 | 25 leaves; 1(a)(i), 2(a)(i) missing from the paper reading |
| AA HL P1 M25 TZ1 | 33 | 110 | 33 of 33 |
| AI SL P2 M25 TZ2 | 41 | 80 | 41 of 41 |
| AA HL P3 M25 TZ3 | 20 | 55 | 20 of 20 |

Every mark the paper reading has agrees with the scheme. Browser intake on a scratch library
imported AA HL P1 M25 and AI SL P2 M25 with their markschemes: 33/33 and 41/41 linked;
integrity and foreign keys clean. A Cambridge scheme (9702 m24 ms 12) reads as before.

**Found in the paper readings** (`ib/written`).
- Questions without parts got no marks: their only mark is "[Maximum mark: N]", which
  `boards/ib/written.js` drops as furniture (AA HL P1 M25 read 87 of 110). Fixed
  (`ib_written_layout` 1 → 2): the board reads each "[Maximum mark: N]" with the question
  number on its row, and a question none of whose parts prints a mark takes it. The Maths
  sample now reads 80, 110, 110, 55, 80 and 110 of the printed totals; the science papers
  of session 4 are unchanged.
- AI HL P3 N23: 1(a)(i) and 2(a)(i) were lost, merged into their stems. The label line reads
  "(i)\u0003": IB papers put stray control characters at line edges ("\u0007Use…", ".\b"),
  and the shared layout drops a short line in which they are more than a quarter of the
  characters as unreadable. Fixed (`ib_written_layout` 2 → 3): the board removes control
  characters at a line's edges (lines with them inside are unchanged). Across the 16 sampled
  papers only these two labels change; text otherwise loses stray trailing spaces and keeps
  full stops after built-up formulas, some of which now hold a formula's drawn bar as a small
  figure (AI SL P2 M25 5(b), as 5(c) and 5(d) already did).

**Known limits.**
- Built-up formulas in the answers read as fragments on separate lines; "Note:" lines,
  METHOD alternatives and mark codes stay in the answer text in printed order.
- Pre-2021 Mathematics (Mathematical studies, Mathematics SL/HL) and Further mathematics
  are not routed. Maintenance does not re-read IB schemes.

## Session 7: 21 December 2026, more science markschemes (stage 5)

**Survey** (May 2025, Experimental sciences). Design technology (`DESTE`) and Sports, exercise
and health science (`SPEXS`) print their written markschemes as the same Question | Answers
| Notes | Total table; their Paper 1 is multiple choice (answer keys, already routed).
Computer science (`COMSC`) and Environmental systems and societies (`ENVSO`) are not tables
and stay unrouted: Computer science is running text whose marks appear only as "Award max
[4]."; ESS repeats each question with its "[4]" at the right margin, followed by lettered
points "a. … ;" under "Pros [3max]:"-style headings. All sampled documents identify as
verified.

**Changes.**
- `boards/ib/markscheme.js` (`ib_markscheme_layout` 1 → 2): `DESTE` and `SPEXS` route to
  the table reader. A guidance page shows a sample table row ("4. (b)(ii)"); entries before
  the first entry of question 1 are dropped. Labels may print a full stop after each token
  ("1." "c" "i.", Design technology 2023).
- `boards/ib/written.js` (`ib_written_layout` 3 → 4): control characters inside a line that
  is only a part label or question number ("(\u0007a)", Sports science HL P2 M21) are
  removed, as at line edges; before, those labels were dropped and 3(a), 4(a)… merged into
  their questions. Across 24 sampled IB papers only that paper changes.

**Checks.** CLI reading against the extracted papers:

| Markscheme | Entries | Marks | Against the paper |
| --- | --- | --- | --- |
| Design technology P2 M25 TZ1 | 26 | 90 | 26 of 26, marks agree |
| Design technology P3 HL M25 TZ1 | 12 | 40 | 12 of 12 |
| Design technology P2 M23 | 26 | 90 | 26 of 26 |
| Design technology P2 M21 | 26 | 90 | 26 of 26 |
| SEHS P2 SL M25 TZ1 | 25 | 90 | 25 of 25 |
| SEHS P3 HL M25 | 46 | 100 | 46 of 46 |
| SEHS P2 HL M23 | 40 | 126 | 40 of 40; 8(e) prints no total (paper: 4) |
| SEHS P2 HL M21 | 42 | 136 | 41 entries match; see below |

SEHS HL P2 M21 prints scheme quirks that the reading keeps as printed: the Total column
gives 9(b)(i) and (ii) the group total 6 ("Award [2 max] for each part"; the paper gives 2
each) and 9(b)(iii) none; 11(a) is one row for (i)–(iii), linked to the part 11(a). The five
Biology, Chemistry and Physics markschemes of session 5 read as before.

**Computer science and ESS.** Both lay their markschemes out like Mathematics ("N.", "(a)",
"(i)" and text between), so `boards/ib/maths-markscheme.js` now holds one labelled-text
reader with three ways to find a part's mark: Mathematics closes a part with "[N marks]"
(unchanged); ESS prints "[4]" ("[2 max]" in 2021) at the right margin of the reprinted
question; Computer science prints the first "Award [2 max]", "Award max [4].", "Award [5] max"
or "Award up to [2 max]" after the label. They route to `ib/scheme` with `scheme: "text"`
(profile `ib-alpha-text-markscheme`, component `ib_text_markscheme_layout`, pipeline
`ib_text_markscheme`). The shared label rules (`ib_maths_markscheme_layout` 1 → 2) also take
a label without its opening bracket alone in its span ("c)", ESS 2025), a full stop after
the bracket ("(c).") or no space before the text ("(c)Award"), and the letter restated before
its next sub-part ("(b) (ii)"). Where each part prints its own mark, a part's stem before its
sub-parts has none and is not flagged. The seven Mathematics schemes of session 6 read
exactly as before.

| Markscheme | Entries | Marks | Against the paper |
| --- | --- | --- | --- |
| ESS P2 SL M25 TZ1 | 27 | 105 | 27 of 27, marks agree |
| ESS P1 SL M25 TZ1 | 20 | 35 | 20 of 20, marks agree |
| ESS P2 SL N23 TZ1 | 27 | 105 | 27 of 27, marks agree |
| ESS P2 SL M21 | 27 | 105 | all parts; 1(a) is a stem |
| Computer science P1 HL M25 TZ2 | 30 | 100 | 30 of 30, marks agree (after the fix below) |
| Computer science P2 SL M25 TZ2 | 63 | 174 | 63 of 63; 5(c), 9(d) differ (below) |
| Computer science P2 SL N23 | 62 | 181 | 62 of 62; 8(c) 2 against 1 |

Computer science marks are sometimes composite: 5(c) prints "Award [4 max]" and then "Award
[2 max] for an evaluative statement" (paper: 6); 9(d) "Award upto [2 max] for each cluster"
(paper: 6). The first award is kept.

**Identification under PDF.js** (`ib_metadata` 3 → 4). The browser reads covers with PDF.js,
which differs from MuPDF on three samples:
- "2225 – 65 07 M" (Design technology P2 M25, Mathematics AA HL P2 N23 markschemes): spaces in
  the number and before "M" are accepted; before, the cover was not recognised as IB.
- "Mathematics : analysis and approaches" (AA SL P1 M21 markscheme): a space before a colon
  or comma in the subject name is ignored.
- "Candidate session number 24EP01 Environmental systems and societies" (ESS P2 M21 paper): a
  line before the level that ends with a subject name gives the subject.
All 58 sampled IB documents under their published names verify with both PDF.js and MuPDF;
Cambridge samples (9702 m24 ms 12, qp 22) identify as before. Browser intake on a scratch
library imported Computer science P1 HL, Design technology P2 and ESS P2 (May 2025) with their
markschemes: 30/30, 26/26 and 27/27 linked; integrity and foreign keys clean.

**Paper reading: marks on the text edge** (`ib_written_layout` 4 → 5). The paper reading gave
Computer science P1 HL M25 13(b) 98 marks: array indices "[23] [24]" of a figure near the
right margin (right edges 525 and 545 pt) counted as marks, since the shared layout accepts any
bracketed number ending past 86% of the page width. IB marks are right-aligned on the text
edge, 552.8 pt, so the board sets the shared layout's new `markEdge` option to 550 pt; Cambridge
keeps the default. Across the 32 sampled IB papers only that part changes (13(b) now 4).

## Session 8: 21 December 2026, sample check of IB markschemes

**Sample.** 63 English markschemes of the eight routed subjects, seven from each session May
2021 – May 2025 (one per subject within a session, least-used subject and paper first, fixed
seed), read from the archive in place with main at 31d78f4; each identified, read and
compared with its extracted question paper. 38 matched completely: answer keys 10 of 12,
science tables 13 of 23, Mathematics 9 of 15, Computer science and ESS 6 of 12.

Failures, by cause:
- Science tables: older schemes print the question number on a question's first row only;
  later rows read "b", "aii", "bi", "(b)" and were dropped (Biology P2 N21 and N22, Biology P3
  M23, Physics P2 N24, Chemistry P1B M25). Repeated labels in Design technology P3 M24 (66
  marks against 40) and SEHS P2 N23 (7(a)).
- Mathematics: "(i)" after "(h)" read as a sub-part (AI SL P2 N22); question totals that do not
  match their parts (AI HL P1 M21, AA HL P2 N22, AI SL P2 N22); label mismatches (AA HL P1 M21
  TZ2 question 2, AI HL P1 M24 15(a)).
- Computer science: composite awards, as in session 7.
- Answer keys: "D B" (Physics P1 N22 question 28); question 1 missing (Design technology P1 N23).
- Papers and identification: Mathematics AA SL P2 N21 extracts "No written questions found";
  Physics P1A TZ1 SL M25 does not identify (no printed session or year found).

**Fix: rows without a question number** (`ib_markscheme_layout` 2 → 3). A row whose question
cell reads a part without a number continues the previous row's question: "b" → (b), "aii" →
(a)(ii), "bi" → (b)(i), a numeral alone the next numeral of the letter ("i" after (h)
without numerals is the letter); a numeral that is not next is left unreadable. Totals
"Max 2" and "2 Max." are read. Of the 23 sampled table schemes the five above now match their
papers' labels; Biology P2 N21 (27 entries, 64 marks), Biology P2 N22 (37, 85), Biology P3
M23 (69, 135) and Chemistry P1B M25 (19, 25) match completely; Physics P2 N24 reads 48 of 50
because the scheme prints no total for 5(b)(i). The other 18 read as before, as do the
science, Design technology and SEHS schemes of sessions 5 and 7.

**Fix: repeated rows and the letter (i)** (`ib_markscheme_layout` 3 → 4,
`ib_maths_markscheme_layout` 2 → 3). In table schemes each span now belongs to the first row
that takes it, so overlapping tables no longer read rows twice, and guillemets are dropped
from question cells. Design technology P3 M24 reads 12 entries and 40 marks (was 19 and 66),
SEHS P2 N23 30 and 90 (was 31 and 95), Chemistry P2 N22 58 and 90 with no issues; the other
20 sampled tables are unchanged. In Mathematics, "(i)" after "(h)" with no numeral open is
the letter when it stands in the letters' column: AI SL P2 N22 reads 43 entries and 80 marks
with no issues. The seven Mathematics baselines are unchanged.

**Fix: a letter without its total** (`ib_maths_markscheme_layout` 3 → 4). A part total now
closes only the parts of its own letter. A letter that prints no total takes what the question
total leaves: AA HL P2 N22 7(a) has no "[3 marks]", so it was folded into 7(b)'s total.
That scheme now reads 110 marks with no issues, and the Maths baselines and the other sampled
Maths, CS and ESS schemes are unchanged. AI HL P1 M21 question 16 stays flagged: the scheme
itself prints [3] and [2] against "Total [6 marks]".

**Fix: joined sub-parts and a lone (a)** (`ib_maths_markscheme_layout` 4 → 5). Sub-parts
answered together, "(a) (i)&(ii)" or "(i) and (ii)", each get an entry and share the printed
total (AI HL P1 M24 15(a): 45 entries, matching the paper). A question whose only part is "(a)"
is the question itself (AA HL P1 M21 TZ2 2, where the paper has no parts). Maths baselines and
the other sampled Maths, CS and ESS schemes are unchanged.

**Fix: corrected answers** (`ib_scheme_layout` 1 → 2). In Physics P1 N22 the answer to
question 28 is a "B" painted over an earlier "D" in the same cell; the page shows B. Of two
answers drawn at one place, the later is read: 30 entries, matching the paper. The other 12
sampled answer keys are unchanged. Not fixed: in Design technology P1 N23 the answer to question
1 ("C") is drawn as outlines, not text, so the scheme has no entry for it.

**Fix: a text block centred on a wider page** (`ib_written_layout` 5 → 6). Mathematics AA SL
P2 N21 has 637 × 884 pt pages, with the A4 text block centred on them: numbers at 63.5 pt,
marks at 562 pt. The board now moves its edges by half the extra width, through the layout's
indent and a new per-page `shift` that moves the body's right bound. The paper reads 32 parts
and 80 marks, all matching its scheme (was "No written questions found"). On A4 pages the shift
is 0, so other papers and Cambridge are unchanged.

**Fix: "May / 2025"** (IB identification revision 4 → 5). The Physics P1A TZ1 SL M25 scheme
cover prints its session as "May / 2025", so no session or year was read. A slash between
month and year is now accepted. The scheme verifies under MuPDF and PDF.js, and its 25 answers
pair with the paper.

Sample state after session 8: every failure but these is fixed. AI HL P1 M21 16 (the scheme's
own parts and total disagree), Physics P2 N24 5(b)(i) (no printed total), Design technology P1
N23 1 (answer drawn as outlines), SEHS P3 N24 13(a) (paper has no parts), and Computer science
composite awards.

## Session 9: 21 December 2026, Computer science awards

Every Computer science part in the 8 sampled schemes and the 3 of session 7 was listed where
its text holds more than one award or its mark differs from the paper's. The first award is
the part's total in all but two parts. The later awards break it down ("Award [5 max]" then
"[2 max] for concerns", "[2 max] for benefits", "[1 max] for conclusion") or cap it ("Award
[2 max] if there is no reference to …"). Summing them would be wrong far more often than right,
so the first award stays the rule. The two real composites remain differences: P2 SL M25 TZ2
5(c) ([4 max] + [2 max] for an evaluative statement) and 9(d) ([2 max] for each cluster).
Three differences are misprints in the schemes: P2 SL M23 7(e), P2 SL M25 3(a) and P2 SL N23
8(c) print an award above the paper's mark.

**Fix: "Award [2 max.]"** (`ib_text_markscheme_layout` 1 → 2): a full stop inside the bracket
is read (P2 SL M23 12(d)(ii)).

**Fix: "(a) and (b)." opening a line** (`ib_written_layout` 6 → 7). In P1 SL M21, 13(d)'s
question runs onto a line beginning "(a) and (b).", which was read as part (a) again, so (a)
took (d)'s [2] (6 against the scheme's 4). A new board option of the shared layout,
`joinedReferences`, reads such a line as text; it is off for Cambridge. The paper now matches
its scheme. The sampled Maths, CS, ESS and science table papers are otherwise unchanged.

## Session 10: 21 December 2026, markscheme numbers without M

Eight May 2025 Biology markschemes (P1B and P2, TZ2 and TZ3, HL and SL) were unverified with
"No Cambridge publisher evidence". Their covers print the document number without the `M`
(`2225 – 6014`, against TZ1's `2225 – 6008M`), so no IB evidence was found. **Fix**
(`ib_metadata` 5 → 6): the `M` is optional when the cover also has its `Markscheme` line, and
only an `M` claims the document type. All eight now verify and read their scheme entries.

## Session 11: 21 December 2026, subjects without a list

The owner asked that a subject list no longer gate import. A subject outside the list is now
identified by the name printed on the line above the level (`ib_metadata` 6 → 7). Its code is
the name in capitals with spaces and punctuation removed ("Digital society" and "Digital
Society" → `DIGITALSOCIETY`). The printed name is kept in the metadata as `subject_name` and
becomes the syllabus title. The nine Individuals and societies subjects joined the list with
the codes of their 2021–2022 references (from the `ib-essay-schemes` branch), so they never
get a name code that a later list entry would contradict. A code, once used, should stay.

Sampled (M25): Digital society P1 HL paper and P1 SL, P1 HL, P2 TZ2 markschemes, Business
management P1 TZ1 paper and P2 TZ1 HL markscheme and Economics P1 TZ1 HL paper and
markscheme verify. The papers route to `ib/written` and read their parts (Digital society P1
HL: 29). Their markschemes have no reader yet. Biology and Maths samples are unchanged.
Three-language covers (Studies in language and literature, Language acquisition: "English A:
literature – Higher level – Paper 1", "Arabic / Arabe / Árabe B") are not read yet.

## Session 12: 21 December 2026, essay marks

Pure-essay papers print one mark for every question instead of a mark per part, on the
question paper, not the markscheme (which gives markbands only): "Each question is worth
[15 marks]." on the cover (History P2 M25, with a non-breaking space) or "Each question in
this section is worth [25 marks]." under each section heading (Philosophy P1 M25, wrapped
over two lines). **Fix** (`ib_written_layout` 7 → 8): a question that prints no mark at all
takes the last such statement before it. History P2 TZ1 now gives 15 to each of its 24
questions; Philosophy P1 TZ2 HL, SL and TZ3 HL give 25 to each of 16. Biology P2 TZ1 HL and
Maths AA P1 TZ1 HL are unchanged. The markschemes themselves still have no marks.

**Fix: "[2+2]"** (`ib_written_layout` 8 → 9, `ib_text_markscheme_layout` 3 → 4). Geography
prints a part of two points of two marks as "[2+2]", on the paper and in the scheme. Both now
read the sum. Geography P2 TZ1 M25: paper and scheme agree on every part (1(b), 1(c), 2(b),
2(c), 3(b), 3(c) gave no mark, and the scheme read 2(b) as 1). This was the unchecked
Geography pairing: the booklet and scheme share their paper key and labels.

## Session 13: 21 December 2026, language subjects

Studies in language and literature and Language acquisition print their covers in English,
French and Spanish (`ib_metadata` 7 → 8). The English heading is read as the usual name,
level and paper lines:
- Question papers: one line, "English B – Higher level – Paper 1" (or "… – Paper 2 –
  Listening comprehension", a question paper).
- Markschemes: "Marking notes" (French B: "Marking notes Zone 1") or "Markscheme", a date
  "May / Mai / Mayo de 2025", the name ("English A: literature" above its two translations,
  or "English / Anglais / Inglés B", read as "English B"), then the level, alone with
  "Paper / Épreuve / Prueba 1" below, or with the paper on one line (Spanish ab initio).
- Chinese B listening prints the variety: "Chinese B (Cantonese)" on the paper,
  "Cantonese / Cantonais / Cantonés" below the scheme's name. It is part of the subject, so
  the Cantonese and Mandarin papers stay apart (`CHINESEBCANTONESE`, `CHINESEBMANDARIN`).
- A language subject's own papers carry its language as a filename suffix
  ("Spanish_ab_initio_…_Spanish", all French B and Spanish B files); they are not
  translations. Latin's "_Spanish" files still are, and stay out.
- The English A Language and literature P1 TZ2 scheme prints "Eng A"; a shortened first
  word is spelt out from the filename, so it pairs with its paper.

Sampled (M25): one paper and one scheme of every Language acquisition subject (70 files) and
all 16 English-language-named Language A schemes verify; Latin, Classical Greek, Akan A,
Literature and performance verify. Papers route to `ib/written` and read their questions.
**Fix** (`ib_written_layout` 9 → 10): "Each question is allocated [1 mark] unless otherwise
stated." is read like "is worth"; English B listening HL now totals its printed 25. The
essay papers of these subjects print only the paper's maximum and have no marks yet. Their
markschemes have no reader yet. Biology, Maths, Physics, Economics and Digital society
samples are unchanged.

**Fix: one-question papers** (`ib_written_layout` 10 → 11). Essay papers of the language
subjects print only the paper's maximum. Where the cover has a line opening "Answer one
question.", "Complete one task." or "Write a guided analysis of text 1 or text 2." (or "…
of one of the following texts."), a question that prints no mark takes the paper's maximum:
English A Literature P2 (30), English B P1 HL and SL (30), English A Literature SL P1 (20).
HL P1, where both texts are answered, stays without marks. "Section B: answer one question."
(sciences) does not open a line so; Biology P2 TZ1 HL M23 and M25 and Maths AA P1 TZ1 HL M25
are unchanged, as are History P2 and Philosophy P1.

## Session 14: 21 December 2026, markschemes of every subject

**Route.** Every IB markscheme the table, mathematics and answer-key readers do not take now
goes to the text reader (`ib/scheme`, `scheme: "text"`); a subject outside its list reads
margin marks. Digital society, the language subjects and name-coded subjects therefore get
a reading instead of no answers.

**Fix: mark columns** (`ib_text_markscheme_layout` 4 → 5). Reading and listening
markschemes of Language acquisition are ruled tables (Question, Target answer, Accept, Do
not accept, Marks) whose last column holds each answer's mark as a bare number. The header
is printed in the scheme's language ("Points", "Punkte", "Puntos", "分数"), so it is told by
its shape: four or more cells 30 pt apart, no digits, the last a single word at the right
edge; a bare number under that cell is the entry's mark. In such a table a lone "(a)" opens
the answer (an optional article: English B P2 TZ1 HL "2. (a) unique perspective") and is
kept in its text, not read as a part.

Sampled (M25, reader on MuPDF text):

| Markscheme | Entries | Marked | Marks |
| --- | ---: | ---: | ---: |
| English B P2 TZ1 HL | 37 | 37 | 40 |
| English B listening HL | 21 | 21 | 25 |
| English ab initio P2 SL | 36 | 36 | 40 |
| French B P2 TZ1 HL | 38 | 38 | 40 |
| German B listening HL | 21 | 21 | 25 |
| Chinese B P2 TZ1 HL | 38 | 38 | 40 |
| Spanish B P2 TZ1 HL | 38 | 38 | 40 |
| Digital society P1 HL | 22 | 19 | 82 |
| Digital society P2 TZ2 | 6 | 5 | 24 |
| Digital society P3 TZ2 HL | 6 | 6 | 30 |

Multi-select questions take their column total (English B P2 27: "B, D, E, H", 4). Business
management P1 and P2, Economics P1 and P2, Geography P1 and P2, Global politics P2, History
P2, Philosophy P3, Psychology P1 and four Computer science P1 schemes read exactly as
before.

**Known limits.**
- Digital society P1 HL prints "(ii)" twice in 3(b) where the paper has (iii); the scheme
  joins them under 3(b)(ii), so the reading has 19 marked parts to the paper's 20.
- A text's "Total 14" row and the next text's heading stay at the end of the answer before
  them.
- Essay and writing schemes have no labelled answers: Language A P1 gives its two texts
  without marks, English B P1 and English ab initio P1 give no entries ("No IB markscheme
  questions found"), as History P2 and Philosophy P3 already did.
- No browser intake was run.

## Session 15: 21 December 2026, units after unmapped answer lines

Biology P1B TZ1 SL M25 2(a)(i) and (ii) showed their answer lines as rows of "�": the
dotted leaders have no Unicode mapping and end with the unit, "�…�µm", so they were not
recognised as leaders and read as text. **Fix** (`ib_written_layout` 11 → 12): an unmapped
leader may end with up to 12 characters (not "[" or "�"), kept after the dots; the shared
layout reads the line as answer space and the unit. The paper now has no "�" in its
extraction; lines of leaders alone read as before.

## Session 16: 21 December 2026, papers without marks

A census of every May 2025 question paper in Studies in language and literature, Language
acquisition, Individuals and societies, Experimental sciences and Mathematics (583 files,
translations included) through the CLI `extract`, counting leaf questions without a mark.

**Fix: tasks and two texts** (`ib_written_layout` 12 → 13).
- "Section A: complete one task. Each task is worth [15 marks]." reads like "Each question
  is worth": every ab initio Paper 1 (English, French, German, Spanish: 6 tasks, 15 each).
- A cover that sets every text, "Write a guided analysis of text 1." and "… text 2.", shares
  the paper's maximum between them: Language A HL Paper 1 (English, both courses, all zones)
  20 and 20 of [40 marks].

**Fix: reading comprehension booklets** (`ib_metadata` 8 → 9). Language B and ab initio
Paper 2 print "Paper 2 – Reading comprehension" on both booklets, so all 48 question
booklets had no document type. The cover's instruction heading names them ("Question and
answer booklet – Instructions to candidates" or "Text booklet – …"), and a filename
descriptor ending "question booklet" is a question paper. 43 now extract; Latin-script
booklets total their printed 40 (Spanish B TZ2 SL 37 of 40 read).

**Fix: History Paper 3 regions** (`ib_metadata` 8 → 9). "Paper 3 – history of Europe" (and
of the Americas, of Africa and the Middle East, of Asia and Oceania) is a question paper, on
the cover and in the filename. All 12 English papers extract: 36 questions of 15 marks.

**Fix: footnote figures** (`ib_written_layout` 13 → 14). Sources number their footnotes with
a raised figure at the margin (8 pt before 15 pt text), read as "1 the United Nations
Security Council: …" and taken for question 1. Global politics P1 (all zones) had its four
questions merged into "4" with the paper's 25 marks; it now reads 3, 4, 8 and 10. A figure
under 70% of the next span's height opening a line reads as a superscript ("¹ …"). The same
footnotes had added spurious questions to Language A Paper 1 in some zones (English A
Literature P1 TZ2: 4 questions and 80 marks, now 2 and 40), Latin and Classical Greek Paper 1
(Classical Greek P1 HL: questions 1–3 and 4–6 of 30, 4 and 6 per option, 40 each).

No other paper in the census changed. Multiple-choice papers carry no marks on the question
side (as Cambridge's do); the key gives them.

**Remaining without marks or questions.**
- Right-to-left papers (Arabic, Hebrew, Persian, Urdu A P2 and B P1/listening): "No written
  questions found". English ab initio and Portuguese B listening likewise: their numbers
  ("1.\t" at 50 pt) are cells of a tick-box table ("With whom does the speaker… Family /
  Friends / Both"), not at the margin.
- Chinese, Japanese and Mandarin reading booklets read too few questions (Chinese B P2 TZ1
  HL: 9 questions, 13 marks of 40).
- History P3 markschemes route to the text reader but find no labelled answers.
- Case studies and pre-released statements stay without a type (resources).

## Session 17: 21 December 2026, pure-essay markschemes

Pure-essay markschemes print no mark per question, only markbands: a "Marks | Level
descriptor" table whose bands run down from the top ("13–15", History P2 and P3; "21–25",
Global politics P2 and Philosophy P1). **Fix** (`ib_text_markscheme_layout` 5 → 6): when no
entry has a mark and no entry has parts, each takes the top band, if every markband table
on a page with a "Level descriptor" header tops out alike. A scheme with a "Criterion A: …"
heading (Language A and B, marked by adding criteria) is left alone.

All 309 May 2025 markschemes of Individuals and societies, Studies in language and
literature and Language acquisition (translations excluded) were read before and after; 16
changed, the rest are identical:

| Markscheme | Entries | Each |
| --- | ---: | ---: |
| History P2 TZ1, TZ2, TZ3 | 24 | 15 |
| Global politics P2 TZ1, TZ2, TZ3 | 8 | 25 |
| World religions P2 SL | 14 | 15 (the paper: "Each question is worth [15 marks]") |
| History P3 Africa and the Middle East TZ1–3 | 24 of 36 | 15 |
| History P3 Asia and Oceania TZ1–3 | 20 of 36 | 15 |
| History P3 the Americas TZ1–3 | 10 of 36 | 15 |

Philosophy P1 already read 25 per question from its margin marks.

**Known limit.** History P3 schemes number questions 1–10 in bold, indented ("1."), and from
11 in the body font at the margin, with zone-specific questions in one scheme ("11 TZ1.
Compare …", "19. TZ2 & 3. Evaluate …"). The reader stops where the style changes; the
Europe schemes read no questions. Reading them needs zone selection within a scheme.

## Session 18: 21 December 2026, History Paper 3 markschemes

The three zone files of each History P3 markscheme carry one scheme for all zones. Questions
1–10 (or 1–20) are shared; later ones are set per zone and tagged after the number: "11
TZ1.", "11 TZ2 & 3.", "27 TZ1 & 2.", "33 TZ1 & TZ2.", once "19. TZ2 & 3.". The tagged
numbers are in the body font at the margin, unlike the bold, indented "1." before them, so
the reader stopped there. Europe numbers "1)" … "20)", so it read nothing.

**Fix** (`ib_text_markscheme_layout` 6 → 7). The scheme route carries the document's zone
(`timezone`). A question tagged for another zone is passed over to the next question; one
tagged for this zone reads as its number, and its font and edge then also mark untagged
numbers ("13."). A tagged number may follow a gap, which is reported ("Question missing from
the scheme"). Question numbers may end with ")" as well as ".".

All 12 May 2025 History P3 schemes now read 36 questions of 15 marks, each zone its own
variant (the Americas 11: TZ1 "Compare and contrast the independence processes …", TZ2 and
TZ3 "… the factors that led to the independence …"; 15 differs in all three), except the
Americas TZ3: 35, because the scheme has no TZ3 question 32 ("To what extent were domestic
policies affected by the Cold War?" on the paper); the gap is reported. Every other
markscheme of Individuals and societies, Studies in language and literature, Language
acquisition, Mathematics (30), Computer science and ESS (18) reads as before (345 of 357).

## Session 19: 21 December 2026, listening papers without questions

English ab initio and Portuguese B listening (HL, SL) found no questions.
- English ab initio prints its numbers in the first cell of a tick-box table ("With whom does
  the speaker… Family / Friends / Both"; "1." at 50 pt, 7.5 pt in from the margin).
- Portuguese B is a gap fill: the summary text carries gaps "[ – 1 – ]", and the answers are
  labelled with the same "[ – 1 – ]" at the margin before a dotted line.

**Fix** (`ib_written_layout` 14 → 15). A number up to 10 pt in from the margin is a question
number and is placed at the margin, where the shared layout opens questions; a gap label
alone at the margin reads as its number. English ab initio listening: 22 questions, 25
marks; Portuguese B listening HL and SL: 22 questions, 25 marks (the printed maximum).

All 583 May 2025 question papers of the five subject groups were extracted with the
committed engine and with the change: only these three changed.

## Session 20: 21 December 2026, Chinese and Japanese booklets

Chinese, Japanese and Mandarin papers read too few questions (Chinese B P2 TZ1 HL: 9
questions, 13 of 40 marks).
- From question 10, the number and its text come as one line, tabbed: "10.\t 左边水槽里的水…"
  (questions 1–9 put "1." on its own line). Only a lone "1." was read as a number.
- Chinese B prints the booklet twice, after title pages "Simplified version" and
  "Traditional version"; the repeat ran into the last question (38: 324 blocks).
- The blank page before each version ("Please do not write on this page." in three
  languages, wrapped) stayed in the question before it.

**Fix** (`ib_written_layout` 15 → 16). A margin line "N.\t text" reads as "N text". The
kernel skips an IB version title page and, from the second, the rest of the booklet
(`versionPage` in `boards/ib/written.js`). A page asking not to be written on is dropped.

All 583 May 2025 question papers were extracted with the committed engine and with the
change; the 18 that changed are all Chinese, Japanese or Mandarin, and each now totals its
printed maximum: every Chinese B, Japanese, Mandarin ab initio reading booklet 40 (was
13–30), Chinese B listening 25 (was 26–27), Japanese B listening 25 (was 21–24), Mandarin ab
initio listening 25 (was 23).

## Session 21: 21 December 2026, right-to-left papers

All 13 Arabic, Hebrew, Persian and Urdu papers found no questions.
- The question number stands at the right margin in pieces: "1", "." and an empty glyph;
  "1", "0", "." for 10; the "." may open the question's text (".كيف يمثّل…") or the last
  digit may (from 18: "8ماذا…"). No piece was a number at the mirrored margin, which the
  layout expects 49.6 pt in (IB's text edge is 42.5 pt).
- Marks read mirrored: "]5[".
- Hebrew B listening gap-fill pages hold only labels and the Latin "Notes/Notas:" and
  "Turn over / Tournez la page / Véase al dorso", so they were read left to right.

**Fix** (`ib_written_layout` 16 → 17, `written_layout` 21 → 22). The IB pre-pass joins
the digits on the row of a "." at the right text edge into one number placed 49.6 pt in,
and strips a "." or digit that opened the text. "]N[" reads as [N]. "Notes/Notas:" and the
three-language "Turn over" are page furniture. A page with no letters keeps the reading
direction of the page before it.

All 583 May 2025 question papers were extracted with the committed engine and with the
change; only the 13 right-to-left papers changed, each from failed to its printed total:
listening 25 (Arabic ab initio 22 questions, Arabic B HL 17, SL 20, Hebrew B 21), paper 1 90,
literature and language and literature paper 2 four questions, 120. Urdu text is garbled
(its font has no usable Unicode mapping). Cambridge 8680 papers are unchanged.

## Session 22: 21 December 2026, text headings, answer letters, Philosophy P3, level-only schemes

- Listening papers: the "Text B" heading and its introduction ended the question before
  it (French B HL Q5 took "Texte B … Choisissez la bonne réponse."). The IB pre-pass marks
  a text heading: a word and a letter alone on its row at the text edge ("Texte B",
  "Текст Б", "文本A", "पाठांश क"), or at the right edge reversed in right-to-left papers
  ("«ب» صنلا" is "النص «ب»", "'א טסקט" is "טקסט א'"). The layout opens a section for it
  before the first question (first letter only) or after another such section, so
  "Source D" (Global politics P1) and "Stimulus A" (SCA P1) stay text. Hindi B HL Q5 no
  longer takes the "[5]" of the next text's instructions (29 → 25 marks).
- Right-to-left options: the letter lies inside its option's box, whose text opens with
  the letter's full stop; read as "أ. عشرة أشهر.". "هـ" tabbed to its text and mirrored gap
  labels "] – 1 – [" are read the right way round.
- Philosophy P3 TZ3 HL: one unnumbered question, a passage then (a) [10] and (b) [15]. A
  paper with no question yet opens question 1 at its first part "(a)"; the passage is its
  text (0 → 25 marks).

- Mandarin ab initio sets pinyin over every character, so each character came as its own
  line ("选|出|五|个…") with the pinyin read as text. Pinyin over Chinese is dropped like
  furigana (the base's size is read from all its spans, as a board may blank some), and
  characters touching on one row are one line again, also after a question number
  ("13 公" + "寓的居民…").
- An answer line of unmapped dots after a part label ("(a)  �…", Mandarin ab initio
  listening 6) or a prompt ("Justification :  �…", French B P2) is an answer line, as one
  without either already was; 41 reading booklets now give their justification lines as
  answer spaces with the prompt (text only; the same questions and marks).

`ib_written_layout` 17 → 18, `written_layout` 22 → 23. All 583 May 2025 question papers
were extracted with the committed engine and with the change: only listening papers (a
section per text, the same questions and marks except Hindi B HL) and Philosophy P3 changed;
the Chinese and answer-line changes then changed only the text of 25 language papers
(Japanese and Chinese papers, and listening papers with labelled unmapped answer lines),
with the same questions and marks.

Cambridge (`scheme_layout` 3 → 4): a mark scheme with only a band table (8670 P4, "22+" …
"0–5", unruled) was saved with nothing read. It is now a levels-only scheme, and a
levels-only scheme gets one entry per question of its paper (or per question its tables
name), linked by label, with the bands as guidance. Its maximum is the top band's; for an
open top band, the question's own from its paper, else the smallest equal share of the
cover total above the band ("maximum raw mark 75", "22+": 25). Maintenance reads
Cambridge schemes saved with nothing read once (117 in the Cambridge library). Tested on
a copy of that library: 8670 s11 P4 saves 8 entries of 25, all linked.

## Session 23: 21 December 2026, instruction lines lead the next question

An instruction line between two questions ("Choose the correct answer.", "Answer the
following question.", "Write a guided analysis of the following text.", and the same in
every language) went to the end of the question before it. A line now leads the next
question when it stands alone at the question-number edge, directly above that number,
ends with a full stop, and is clear of the text above it (more than 10 pt). It applies
only while a question is open, so section instructions stay with their section. Lines
ending with a colon ("References/Références/Referencias:", code prompts) are left alone.
"Do not write solutions on this page." and "Answers must be written within the answer
boxes provided." are IB furniture. written_layout 25, ib_written_layout 19.

A/B on the 583 IB papers: no structural change; text changed in 83 papers (listening and
reading booklets, Language A paper 1, Geography P1, Maths papers losing the furniture line).
Cambridge: no change. Known remaining: a "Text B — …" heading still leaks into the
question before it in German B P2 TZ2 HL (Q13), and Geography P1's "Option B — …".

Titled text headings. "Text B — Es wird etwas geschehen" and "Option A — Databases" at the
text edge are now text headings like a bare "Text B": the label is "Text B", the words
after the dash its title. Reading booklets (37 papers, English, French, German, Spanish,
Korean) gain Text A–C sections and option papers (Computer science P2, Geography P1,
SEHS P3) gain their Option sections; parts and marks unchanged, Cambridge unchanged.
written_layout 26, ib_written_layout 20. This also ends the German B and Geography
heading leaks noted above.

Section-instruction marks. Spanish B P2 TZ2 SL prints "Elige las cuatro frases verdaderas.
(Párrafos 1–3) [4]" under the Text A heading, above question 1, so the 4 went into the
section instruction and the paper read 37 of 40. A mark at the mark edge on a section's
instruction is now held for the next question and given to it when the question has no
mark of its own and at least that many option labels (A–H). Hindi B listening HL's "[5]"
over the true/false statements 6–10 is a group total and stays out (25 of 25).
written_layout 27. A/B: only that paper changed (now 40); Cambridge unchanged.

Marks against the printed maximum, all 583 IB papers: apart from that paper, every paper
whose questions sum above the cover total is a choice paper (answer N of M), as expected.

Devanagari doubled signs. MuPDF reads Noto Sans Devanagari with each part of a vowel
sign or anusvara mapped to the sign ("पााठांं�श", "मेंं", "केे"). A dependent sign never
repeats, so the evidence provider now drops an identical sign directly after itself in the
same font ("पाठां�श", "में", "के"). page_text 11. A/B: text changed only in the five IB
Hindi papers and Cambridge 8687_w20_qp_02; structure unchanged. Not fixed: the U+FFFD
after some signs are unmapped consonant glyphs (varied gids 25–60), not duplicates, so
they stay unknown rather than being dropped.

Cambridge 2020 covers. Question papers answered in a booklet (9093, 9699, 8695, 9715–9719
and others, 2020 onwards) print neither "QUESTION PAPER" nor "READ THESE INSTRUCTIONS
FIRST", only INSTRUCTIONS and INFORMATION, so their type was missing and they failed
"The filename and cover do not match". "The total mark for this paper is N" now marks a
question paper (headed documents such as mark schemes and inserts are told first).
metadata 3. All 41 such papers in the Cambridge census now identify. On a random 3,000 of
the 87,690 PDFs in the Cambridge import folder, 124 change, all named qp, all from
unverified to verified question papers (s20–w25); nothing else changes. About 4% of
that folder should therefore publish on the next intake with this engine.

Cambridge essay shares. The newly identified 2020 literature and essay papers (8665,
8673, 8695 P9, 9093 P4, 9715–9719 P4) print no marks beside their questions; the cover
says "Answer three questions in total" / "Answer two questions" and "The total mark for
this paper is 75/50". Each question now takes total ÷ N (25), as "Answer one question"
already took the whole total; nothing changes when any question prints a mark or the
share is not whole. written_layout 28. Cambridge census: only the formerly failing w20
papers change. Not fixed: 8686 (Urdu) P2/P3 read no questions (Urdu text order).

## Session 24: 22 December 2026, the attention register, shared covers, case studies, translations

Attention register (48 entries). Five are expected duplicates and one is an empty file
(8679_w17_er). The other 42 "No written questions found" are not layout faults: their
question text is not in the text layer. 30 print it as raster images (8680 Arabic 2009–2018,
8281 P3 2011–12, 8675 P4 2011; only "[1]", answer leaders and Latin furniture are text).
6 draw it as vector outlines or a single image (8681 P2 2014, 8680 P3 2015, 8681 s02 P3).
6 use a Chinese font with no Unicode mapping (8681 P3 2014/2016: every glyph reads
U+FFFD, numbers "1�"). Deferred in the ledger (source:question-text-as-images,
source:question-text-as-outlines, evidence:unmapped-cjk-font-8681-p3) for OCR or the AI
document route. The IB right-to-left fix (Session 21) does not apply: there is no Arabic
text to order.

Library census (faults the register cannot see). For each of the 1,839 papers in the
Cambridge library, the questions' marks (a question's own total where printed, else its
parts) against the cover total. The stored runs are from older engines (written_layout
18–24), so one paper per syllabus/component cluster was re-read with main (920452e).
Not faults: choice papers ("Answer one question": 200/40 and the like); language Paper 2
"15 + 5 = 20" questions (5 marks for quality of language, held at question level);
multiple-choice papers (their questions are not parts). Suspects left: 0410 P1 (85/70, 27
papers), 8281 P2 w10 (one question), 8681 P2 (115/70), 0262 P1/P2 (17/60, 24/30), 9231 P1
(114, one part unmarked), unmarked parts in 0654 P3 and 8780 P3/P4, and 9014/8058 P1 and
0408 P2 with no marks at all. 1,307 papers store no cover total, which limits this check.

Cover totals. 1,307 library papers store no paper total. records.js reads only "Maximum
Mark: N" and "The total mark for this paper is N", and neither appears on any of them:
556 say only "The number of marks is given in brackets", 332 "All questions carry equal
marks", 207 nothing (8291 P1/P2, 9011, 9014, 8058, 8041 P2, multiple-choice papers). 228
state the total in another form: "Your essay will be marked out of 40 …" (language P3,
"Answer one question", 189) and "Each question/essay is marked out of N" (9274, 8058, 39).
Those are also why the language P3 essays store no marks: the "Answer one question" share
needs a cover total. Not yet changed.

Shared covers (metadata 4). Covers such as 0580_s04_qp_4 print "0580/04 0581/04" while the
filename names one code, and failed "Filename syllabus disagrees with the printed cover."
Identification now accepts the cover when the filename's code is among the printed ones,
and that code leads the syllabus list. Extraction stores one paper with a paper_entry and
document_identity per printed code. Publication accepts those extra entries only when they
match the printed codes, and every entry keeps the existing-identity hold. Re-extraction
matches placements by code. When the other syllabus's own file arrives (0581_s04_qp_4,
different bytes), intake keeps it as another original of the stored paper without
extracting it, and refuses it unless the stored paper is entered under exactly the codes
its cover prints. Census (4,596 PDFs, 920452e against the change): 171 changed, all
unverified → verified shared covers (0580/0581, 0445/0446, 0449/7094, 9709/8719,
9709/0390), and nothing else. Published end to end on a scratch bank; intake not run in a
browser. Not fixed, seen in that census: covers with no readable syllabus (0580_w08_qp_02,
0445_w10_qp_11, ~45 in the sample), 240 "Missing printed type" in 0580/0581/0445/0449,
0581 grade thresholds printing only 0580, 0445_s13_ms_23 printing 0455, insert filenames
(_in_, _i2_) unrecognised, ~170 IB files in the Cambridge import.

Case studies and pre-released statements (ib_metadata 9 → 10; the IB board is versioned
apart from Cambridge's metadata). The Computer science P3 case study and the Business
management P1 and Digital society P3 pre-released statements (M25) were `other`: their
covers print no level line, but the subject, "Case study: The perfect chatbot" /
"Pre-released statement: …", "For use in May [and November] 2025" and the papers they
serve ("required for higher level paper 1 and standard level paper 1" → BP1). They now
identify as pre_release_material (material, title and sessions in the metadata) and are
never routed. Intake keeps a verified one unextracted, with a document_identity per session
served and variant '' (one booklet serves every time zone) and no paper_document row, so
the paper may come before or after; the Original panel lists it beside its paper. Census:
8 of 1,282 IB May 2025 PDFs changed, all of them these files (3 English now verify, 5
translations wait for the language work); 0 of 1,000 Cambridge PDFs. Stored on a scratch
bank in Node; intake not run in a browser.

Two-variant files (metadata 5). Of 413 covers in the shared-cover census with no printed
syllabus, 45 open with CIE's "Location Entry Codes" notice (2008–09 IGCSE 0580/0581/0500
and others): the printed cover is page 2, and the file holds both variants, each with its
own cover (0580_w08_qp_02: 0580/21 on pages 2–13, 0580/22 on pages 14–25). Read as one
paper it would merge both (140 marks against 70). Identification now reads page 2 as the
cover after the notice; such a file gets its series but no paper key and is kept, not
extracted, "until variants can be split" (the extractor still refuses it). A/B on the
4,596-file census: 45 changed, all notice files: 18 question papers and 12 mark schemes
verified, 11 examiner reports and 4 "ms_11+12" files stay unverified; no paper key or
route changed anywhere. The other no-syllabus covers: 21 image covers (OCR), 41 guides,
FAQs and inserts, and ~300 older IB papers in the Cambridge import folder.

Translated papers (metadata 6, ib_metadata 11, ib_written_layout 21, ib_mcq_layout 3).
May 2025 prints 264 translations of non-language papers (German, Spanish, French:
Biology_paper_2_TZ3_[German]_HL, …_HL_Spanish). Their cover follows the licence page in
the paper's language ("Mathematik: Analyse und Ansätze / Leistungsstufe / 1. Klausur /
15. Mai 2025"). The filename gives the English subject and the language; the cover must
corroborate level, paper, month and year in that language, and translated subject names
map to the English codes. metadata.language ('de', 'es', 'fr') joins the paper key, the
stored path (…_HP2_TZ2_es.pdf) and a new `language` column in the primary keys of
paper_entry and document_identity ('' = the English original). Old banks are rebuilt
losslessly on their next save, inside the figure-caption upgrade's atomic publish (only a
table whose stored SQL is exactly the old definition; row counts, foreign_key_check and
integrity_check verified, else the publish stops). The IB written and MCQ stages learned the
translated furniture, question totals, "Teil A"/"Sección A" and mark statements.
Census: of 1,282 IB May 2025 PDFs only translations changed (219 question papers and 7
resource booklets verified); no English or Cambridge document changed. 208 of the 219
reconstruct exactly as their English siblings (questions, parts, marks, sections); 11
differ only in section labels (own option labels; five Chemistry 1A MCQ without "Section
A"). Of 552 English papers, only German and Spanish ab initio P1 changed, gaining Section
A/B like French. Upgrade tested on a copy of the library's backup bank (808 MB): every
legacy row language '', checks clean, a Spanish Biology P2 TZ2 published beside its English
sibling. After merging with the shared covers, the 0580/0581 publication was re-run on a
scratch bank (both entries and identities with language ''). Not done: translated
markschemes (identified, unverified: the scheme readers know English headings only),
translated case studies and statements, option continuation notes and "O bien"/"Soit".
Known, older: private-append writes document_identity.awarding_body 'Cambridge' for IB
papers (schema/ib-groundwork.md).

### Census suspects: marks faults (written_layout 29–35, page_text 12)

The census suspects were checked one by one. Not faults: 0410 P1's 86 of 70 (Section D
offers two 16-mark set works), 9231_w19_qp_12's 114 (an alternative of Q11), 0408_w19_qp_23
("Both questions carry equal marks", no number), and the unmarked parts of 0654 P3 and 8780
P3 (census artefact: paths use "/"). Fixed, one cause each:
- Wrapped range (0410 P1): a margin line that is only a range ("16 to 18.") opened question
  16. Such a line now opens no question (written_layout 29).
- Unprinted white text (8681 P2 from 2015): every answer line but a part's last ends with a
  white "[3]", so papers summed 107–157 of 70. The mupdf provider now drops a glyph painted
  in paper white or alpha 0 over blank paper, unless the same character is printed within
  1 pt (map-label halos) (page_text 12). Also drops white leaders in 8291/8001 and the white
  original under 8673 s13 P43's copyright notice.
- Chinese and composite totals: "[总分：5]", "[总 5 分]" and "[Total: 15 + 5 = 20]" close
  questions; the colon stays required (a bare "[Total 30]" is not one). Language P2 8682–8684
  now read 70/80 (written_layout 30).
- Framed and indented pages (0262 P1 notebook frame, 8681 P2 2021–23 Q5 set 12 pt in): when
  the standard edge lacks the next question, a page is read from a line 5–14 pt in that
  holds it, as "N text" or a bold "N"; a lone mark there counts from 80% of the width
  (written_layout 31).
- Exercise totals ("[Jumla: N]" in 0262, depth-study "[Total: 45]" in 0409 P2, the paper's
  "[Total: 30]" in 8987/9239 P1) are left to the questions they sum (written_layout 32).
- Cover-stated marks: "All questions in this paper carry N marks", "Each/Every question/essay
  is marked out of N" and "Your essay will be marked out of 40 …" are read by one reader,
  cover-marks.js, used by the layout (unmarked questions) and records.js (paper maximum)
  (written_layout 33, 35).
- "SECTION A [16 marks]" is a section heading (0410 P1 gains Sections A–D) (written_layout 34).
A/B against 920452e over all 1,838 library question papers: 190 structural and 16 text-only
changes, all in these classes; IB May 2025 (552 compared) unchanged at every step. Of 305
papers whose cover now yields a total, extract gives 298 a paper maximum and nothing else
(7 have no text layer). Merged onto main without conflicts; spot checks on main: 0262_s23
P1 60, 8681_w22 P2 70, 8682_s19 P2 70, 0410_s21 P12 86 with 4 sections, and the 0580/0581
shared-cover publication re-run unchanged. Open: 8281 w10–12 and 8681 w10 (no text layer,
OCR); 8681_w16_22 Q4 total below the 788 pt page limit; 9231 EITHER/OR inside a question and
"(i) (a)" nesting; 8780 P4 phantom question 3.

## Session 25: 22 December 2026, older papers that found no questions (attention register)

Attention register snapshot 7dc6d5f28da7: 37 IB papers (M10–M15) with "No written questions
found." Three causes, fixed in `ib_written_layout` 22 (entries in the extraction error
register): right-to-left numbers set as one run ".1" (16: Hebrew, Persian, Urdu, Kurdish A,
Arabic ab initio); text headings that number the questions, "Teks 1", "Текст 1",
"テキスト 1", "النص األول" (6, with Japanese A Literature P1 HL numbers 1.5–3.4 pt left of the
edge); papers that are one unnumbered task, Philosophy P3 2010–2015 and Classical Greek P1
(12), read again as one question with the paper's maximum. Choice covers of the period
("Answer one essay question only", "… commentary on one passage only") now give each question
the paper's maximum. Not fixed: Pashto A1 M10 (text as images; deferred with
source:question-text-as-images) and Psychology P3 M12 (questions removed for copyright).
Checked by CLI against attention-night 6f47180 on the 37 papers, 9 more M15 papers of the same
causes and 40 control papers; no browser or PDF.js run.

## Session 26: 22 December 2026, papers to 2015 (attention register)

163 old-archive papers (May 2010–May 2015) failed "The filename and cover do not match."
Covers with answer boxes print the box label between subject and level and the boxes'
digits around the paper line; language A/B references name the subject by group and
language (AXEST, ABFRE); translations print TZ0 where the archive names a zone. All 163
now identify (`ib_metadata` 12). Paper 3 option booklets and Physics P2 to May 2013 label
questions "A1." by option or section; they now open as lettered questions
(`ib_written_layout` 23), from November 2013 they are numbered 1, 2, 3… as before. 159
extract; legacy Latin P1 (translation of Text 1 or Text 2, glossary notes read as
questions) and French B N13 question booklets (page images) stay open. Details, rules and
checks: [extraction errors](extraction-errors.md#ib-papers-to-2015-covers-with-answer-boxes-lettered-questions).
Legacy markschemes print "MARKSCHEME" in capitals and are read as question papers
(unverified); none was in this set.

## Session 27: 22 December 2026, markschemes to 2015

2,294 old-archive markschemes (May 2010–November 2015). `ib_metadata` 14 identifies them;
science schemes without a table are read as labelled text (`ib_markscheme_layout` 7),
and `ib_text_markscheme_layout` 8 reads "[6 marks]" and the one-mark rule of language P1.
Lettered labels ("A2(b)") are now saved and linked. The CLI reads schemes with `reconstruct`;
`extract` still refuses them, because intake saves schemes through `library-storage.js`.
Rules, checks and open families:
[extraction errors](extraction-errors.md#ib-markschemes-to-2015-read-as-question-papers-running-text-science-schemes).

## Session 28: 23 December 2026, May 2019 to November 2020

The licence page of these sessions has other words, so no cover was read (1,281 papers).
The wording is now accepted (`ib_metadata` 15) and 141 papers were checked before
recommending import. Their layout is that of 2016–2018 and 2021; the faults found were
general and are fixed in `ib_written_layout` 26 and `ib_mcq_layout` 4: pages larger than A4,
the second script of Chinese papers, sources printed before question 1, option notes, and
three missing marks. Rules, checks and what stays open:
[extraction errors](extraction-errors.md#ib-covers-of-2019-and-2020-behind-a-new-licence-page).
