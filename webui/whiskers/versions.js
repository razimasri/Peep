// JavaScript behavior revisions; declare what each new one can affect in
// scopes.js. These describe executable JS stages; they
// never claim that an unported Python component ran or that outputs have parity.
export const components = Object.freeze({
  // metadata 3: a Cambridge cover with only "The total mark for this paper is
  // N" (2020 onwards, answered in a booklet) is a question paper.
  // metadata 4: a cover printing two syllabus codes (0580/0581) verifies when
  // the filename names one of them, which leads the syllabus list.
  // metadata 5: a two-variant file opening with a "Location Entry Codes" notice
  // is identified from the cover after it and kept, not extracted.
  // metadata 6: a translated IB paper's identity adds its language (catalogue.js).
  // metadata 7: a Cambridge insert or resource booklet ("INSERT", "READING
  // BOOKLET INSERT", "INSTRUCTIONS (Resource Booklet)"; filename role `in`) is
  // identified as a resource of its paper, never as a question paper.
  // metadata 8: a Cambridge listening transcript (heading "TRANSCRIPT";
  // filename role `qr`, older `ts`) is a resource of its paper. Recordings
  // (`sf`, `su`) parse from the filename as an unverified claim.
  // metadata 9: the transcript heading may share its line (pdf.js joins
  // "TRANSCRIPT   Approximately 50 minutes"), so browsers identify it too.
  // metadata 10: a Cambridge cover printing its code only in the job reference
  // ("IB04 11_9691_01/2RP"), or a test window ("1 March – 30 April") as its date;
  // IB covers per ib-identification.js revision 18.
  // metadata 11: pdf.js joins the duration before an insert's heading ("2 hours
  // INSERT"), so browsers and the importer identify it too.
  // metadata 12: a mark scheme printed with a placeholder in its code
  // ("0530/COMP", "CODE/21") takes the missing half from its filename.
  // 13: cover routing honours corrected spans even under printable codes.
  metadata: { version: 13, dependencies: [] },
  // Facts read from an audio file's head (whiskers/media.js); not in a pipeline.
  media_probe: { version: 1, dependencies: [] },
  // Grade threshold tables (whiskers/threshold-layout.js); not in a pipeline.
  // v2: marks shared by several rows, rows headed only "Component", rows
  // printed without marks, sheets with one overall result, and the total each
  // option is out of (Core or Extended, A2 papers only, a second route).
  threshold_layout: { version: 2, dependencies: [] },
  // Examiner report headings (whiskers/report-layout.js), read when shown; not in a pipeline.
  // v3: joint papers, headings printed without bold or under other names,
  // drawn bullets and Symbol codes, page numbers beside the copyright line.
  report_layout: { version: 3, dependencies: [] },
  classification: { version: 1, dependencies: ["metadata"] },
  // v13: reviewed drawn "←" (assignment arrows as filled outlines, 0478).
  // Drawn "path:" entries are tracked per run (glyph_inputs), so adding one
  // (the filled "→" of 0654_m25_qp_22) needs no bump.
  // v14: SymbolMT reads through the Adobe Symbol encoding: Word's subsets map
  // glyphs to their Symbol codes ("q" is θ), equation editors' subsets name
  // them by original glyph id ("g84" is θ; glyph-names.js symbolMtGlyphText).
  // SymbolEP (Word's Symbol under another name) and private-use Symbol codes
  // (U+F044 is Δ) read the same way; its bracket pieces read as ⎛ ⎜ ⎝.
  // A glyph in a font that strays from the page's bulk font is checked against
  // reviewed outlines even when its text reads (ChemTimes "À" is ⦵).
  // v15: MathMagic maths fonts (MMGreekItalic "i" is θ, MMVariable "/" is ∑,
  // MMRelation "G" is ⩽, MMVariableA brackets) read by font name, a font
  // name's subset prefix or ",Italic" suffix aside; a font that draws one
  // character with several glyphs (the merged "AllAndNone" font of w24/s25
  // papers) has every glyph checked against reviewed outlines, which carry
  // the same MathMagic readings.
  // v16: private-use Symbol codes read for every code (SymbolEP U+F02B is
  // "+"), in a font named plain "Symbol" too, with the Adobe corporate-use
  // bracket pieces (U+F8EB is ⎛); MathType's MT Extra codes by name (U+F083
  // ⇌, U+F06F °, U+F065 ⊙); the glyph names of Cambridge's in-house maths
  // fonts (NewMathSymb "thetaslant" is θ, NewMathExtn "lparB" is "(");
  // SymbolMT "cNNN" names as Symbol code NNN; every subset prefix of a font
  // name is removed ("CMOLCA+LVOAAA+NewMathSymb"). A glyph without Unicode
  // reads as the identical outline of a same-named font drawn on the page
  // (Word's second ArialMT subset in structural formulae). Drawn shapes up
  // to 3 em wide are looked up (filled reaction arrows), and a drawn + − ×
  // on the line's maths axis sits on the line, not as a script.
  // glyphs 17: a letter of a font that keeps no italic style (the merged
  // "AllAndNone" font of w24/s25 papers, Word's converted "TTFB7o00"
  // subsets) is italic when its outline leans (glyph-identity.js
  // outlineItalic): its glyph record says italic: true and it takes a span
  // of its own flagged italic. Every engine test of italic glyphs and spans
  // reads text-styles.js isItalic. A traced glyph is found a thousandth away
  // from its text origin (MuPDF rounds the two apart); a third merged-font λ.
  // glyphs 18: a filled path whose subpaths stand apart, each a reviewed
  // shape, is several glyphs (a "−" and a "×" painted as one path); drawn
  // glyphs with printed text between them fill separate gaps of their line,
  // and only the line's last drawing takes a space after it; a drawing splits
  // a span when its characters' middles lie either side (their boxes may
  // reach under it). Merged-font outlines read as ′ and the ratio colon; a
  // thinner drawn exponent minus. glyphs 19: an outline's x, X, z, Z or y is italic when
  // its top tenth lies right of its foot (glyph-identity.js outlineItalic):
  // merged-font variables x, y, z.
  // glyphs 20: MathMagic's later fonts (MMaGreek, MMEtc, MMVariableA) read
  // by reviewed outline: α θ λ μ π, the prime and tall parentheses.
  // glyphs 21: MMVariable's tall bracket and brace pieces read by reviewed
  // outline (⎛ ⎜ ⎝ ⎞ ⎟ ⎠ ⎧ ⎨ ⎩ ⎪).
  // glyphs 22: more MathMagic symbols by reviewed outline: ± ∪ ∈ ℝ Δ ⩾ ∑
  // and the recurring-decimal dot (U+0307).
  // glyphs 23: AllAndNone's merged MathMagic × ÷ ≡ ∝ ℰ by reviewed outline; an
  // italic θ drawn as an outline (path entry), spaced from the word before it
  // like a drawn arrow; letters of Word's ToUnicode-less ArialMT subsets read
  // from reviewed shapes when no sibling on the page shows them (blankOutlines).
  // glyphs 24: AllAndNone's recurring-decimal dot (U+0307) by reviewed outline.
  // glyphs 25: more MathMagic symbols by reviewed outline: ∩ (MMBinary "+" and
  // "k"), ° (MMEtc "c"), ÷ (MMBinary "'"), the mapping colon, ↦ and ∈ of
  // "f : x ↦ ..., x ∈ ℝ", AllAndNone's ellipsis ("f"), MathematicalPi-Two's ℰ;
  // Times New Roman's full stop where ToUnicode maps it to U+FFFD
  // (blankOutlines).
  // glyphs 26 (mupdf-evidence.js): same-named subsets that number their
  // glyphs differently and so disagree on a glyph id (one MMBinary holds only
  // ∪ as ",", the other ∩ as "+" and ∪ as ",") are settled by the program
  // that names the glyph for the character printed, so the ∪ of "A′ ∪ B′" is
  // no longer left a comma.
  // glyphs 27 (glyph-outlines.js): the merged AllAndNone font's ⩽ of the
  // 2025 papers (printed "G"), by outline.
  // Also 27: the same font's brace pieces ⎧ ⎨ ⎩ ⎪ (printed "Z", "[", "\",
  // "]"), so a function defined by cases is built.
  // glyphs 28 (glyph-identity.js mathName): the in-house extension font's
  // bracket names with the size suffix "BB" ("lbraBB", the tall brace of a
  // function defined by cases, printed U+FFFD).
  // glyphs 29 (glyph-outlines.js, unicode-defaults.js): MMGreekItalic's ω
  // (printed "~"), by outline. glyph-identity.js readDrawnGlyphs: two half
  // arrows painted apart, → over ←, stacked and aligned, are one ⇌; an
  // arrow goes to a full-size line, never into a script's line set beside
  // it (the charge of NO₂⁻ before the sign).
  // glyphs 30 (glyph-outlines.js): the merged AllAndNone font's whole tall
  // brace of a 2024 paper (one glyph, printed "*"), by outline.
  // glyphs 31 (glyph-outlines.js blankOutlines): the full stop of a second
  // merged font that carries no ToUnicode ("AllAndNone2"), by outline; an
  // unread full stop also stopped the maths before it being read.
  // Also 31: σ and ∩ of the merged font by outline (stored as "v" and "+");
  // a filled arrow is matched to a reviewed arrow shape within one rounding
  // step, its shaft any length, upright or mirrored (glyph-identity.js
  // reviewedArrow), where the exact path hash missed.
  // glyphs 32 (mupdf-evidence.js identifyGlyphs; 31 is main's): a same-named
  // subset that leaves a glyph empty does not dispute the subset that draws
  // it (Helvetica's ≈ without text read "\ufffd": 9702 m21 Paper 33).
  // glyphs 33 (glyph-outlines.js): two pairs of tall round brackets that carry
  // no readable text (a merged AllAndNone font's, MathematicalPi-Three's).
  // glyphs 34 (unread-symbols.js, mupdf-evidence.js): a maths font's private
  // code that no reviewed outline names, drawn unlike its character in every
  // ordinary face, is an unread symbol: U+FFFD with its shape, not the code's
  // letter (MathMagic's "g" printing ⋯).
  // glyphs 35: 273 more outlines (glyph-outlines.js), from a sweep of the maths
  // and science papers and schemes since 2019: relations, set signs, Greek,
  // one-piece brackets and integral pieces of the merged and MathMagic fonts,
  // MathType's MT Extra and Euclid fonts, and letters drawn without any text;
  // Wingdings' arrows by their private-use codes (unicode-defaults.js).
  // glyphs 36: the older papers (2004–2018). glyph-outlines.js: 37 outlines of
  // their pi fonts (′ ″ ℝ ↦ ∈ ∫ θ, tall bars and brackets, "!" printed for +,
  // "0" for −) and of the relation signs in Word's unnamed subsets ("Y" for
  // ⩽, "[" for ⩾, "I" for <). glyph-identity.js mathName: MathSymb's "mapsto"
  // and MathExtn's TeX-named brackets, braces and roots ("braceleftbigg").
  // mupdf-evidence.js: the widthless bar of ↦ and the arrow drawn on it are
  // one ↦; a widthless stroke through "=" makes it ≠; a blank glyph mapped to
  // a sign in such a subset is a space ("⩽=3"); a blank glyph without text
  // under a tenth of an em (a typesetter's thin space) is no character.
  // Also 36 (glyph-identity.js glyphNameText): Adobe's names of the pieces of
  // a tall bracket ("parenlefttp", "braceleftmid") read as those pieces in any
  // font; they carried private-use codes.
  // glyphs 36 (glyph-outlines.js, mupdf-evidence.js): an equation font whose
  // code "R" draws "=" reads "="; in a font so shown to print other than its
  // codes, a glyph that draws nothing is a blank (0654 s14 MS Paper 23).
  // glyphs 36 also (glyph-outlines.js): the brackets drawn as filled shapes
  // around the coordinates of a figure's label read "(" and ")" (0606 s10
  // Paper 12, "B (π/4, 7)"); confirmed by the owner, 2026-12-26.
  // glyphs 36 also (glyph-identity.js): a TrueType glyph made of other glyphs
  // (Wingdings 3's →, its ← mirrored) has the outline of its parts, so a
  // reviewed shape can name it.
  // glyphs 36 also (glyph-outlines.js): ℤ, ℕ and ℝ printed under the codes
  // "w", "k" and "o" in the 0607 papers of 2009 to 2011.
  // glyphs 36 also (glyph-identity.js, glyph-outlines.js): a CFF font keyed by
  // character ids finds its outlines through its charset (⩽, <, ∩, ↦, ∫ and
  // tall brackets of 0606 w09 and w10 were dropped); set signs, ⩽ and letters
  // drawn as shapes are read, at their own place in a span with blanks.
  // page_text also (mupdf-evidence.js): a missing glyph under a code no
  // character has is a space. written_notation also (inline-math.js): "–2 <"
  // after a word opens an inequality, and ʹ is a set's prime.
  // The owner's rulings of 2026-12-27: a "+" underlined before a number is ±
  // (page_text also, underlines.js); the d of a differential is \mathrm{d}
  // where printed upright (written_layout also, written-display.js); a
  // function of a number is a formula, tan 60° (written_notation also).
  // glyphs 36 also (glyph-outlines.js): ℕ, ℤ, ℚ, ℝ, ℂ and π of the IB maths
  // papers (MT Extra fonts), once dropped with nothing in their place.
  // glyphs 37 (mupdf-evidence.js, cover-text.js): in a file whose fonts keep no
  // codes, a glyph that draws nothing is a space, and the cover is identified
  // by its decoded text; ≡ of Arial by its outline.
  // glyphs 38 (glyph-identity.js, glyph-outlines.js): Δ, σ, π and the standard
  // state sign drawn as curves in an equation object, with the letters and
  // figures drawn beside them (ΔH⦵, E⦵), are read from reviewed shapes and
  // placed in the line's gap. A word with a shape not known stays a drawing.
  // glyphs 39 (mupdf-evidence.js): a composite font named for its encoding too
  // is found by its descendant's name, so its blank glyph reads as a space
  // (glyph-identity.js): a filled reaction arrow up to 5 em long is read; a
  // line cut after an operator beside a drawn word is one line.
  // glyphs 40 (glyph-outlines.js, glyph-identity.js readDrawnGlyphs): the O, P,
  // Q and R of vectors drawn as shapes (0607 w11 Paper 2), and drawn letters set
  // against each other go into one line.
  // glyphs 41 (glyph-outlines.js): the A and B of a vector drawn as shapes
  // (0580 s14 Paper 43).
  // glyphs 42 (glyph-outlines.js): the brackets and set signs ∪ ∩ of the
  // MathematicalPi fonts in a subset with no text (0606 w17 Paper 23); the
  // ring of a drawn ⦵ outlined from its outer edge (9701 s25 Paper 42).
  // glyphs 43: distinguish Zapf ticks and crosses encoded as 3 and 8 from
  // actual digits by comparing the drawing with both reference faces.
  // 44: include ordinary dominant slots in exact recognition; preserve
  // conflicting readings and negative assignment lookups across routes.
  // 45: classify probable barcode runs separately and retain review context
  // and layout ownership for unresolved glyphs.
  // 46: exact verified CFF weight per glyph in merged font programmes.
  // 47: verified upright/italic CFF faces and Times matrix weights;
  // recognise a merged face even on pages without a duplicate code.
  glyphs: { version: 47, dependencies: [] },
  // page_text 11: a Devanagari vowel sign mapped twice ("पााठ") reads once.
  // page_text 12: text filled in paper white on blank paper is not read.
  // page_text 13: of several font dictionaries sharing one subset name, glyph
  // identity reads the program whose advances match the glyphs drawn; a full-
  // size glyph stepping down a line starts a new line (typography.js
  // splitSteppedSpans: a numerator merged into prose); filled radical outlines
  // are signs, and a radicand may span lines on one baseline (radicals.js);
  // the runs of a radical's expression on its baseline join its line; a
  // radical over a fraction (characters above and below a bar inside it) is
  // a line of its own, the sign alone.
  // page_text 14 (radicals.js): a radicand set over several lines is a
  // fraction only when its full-size characters stand on two rows; a script
  // line (the ² of √(x² − 2x + 5)) no longer stops the radical being read.
  // page_text 15: blanks at a stepped line's cut join neither line's text or
  // width (typography.js splitSteppedSpans), so a lone sign keeps its own.
  // page_text 16 (page-text.js joinInterleavedLines): lines MuPDF returns
  // per text object of a formula editor are joined when they share a
  // baseline and size and one's glyphs fill the other's gaps; a line within
  // half an em of such a row continues it (never prose, unless the line
  // begins with the script of the row's last glyph, "⁻¹ to" after "8 ms";
  // a row reaching an equals sign keeps only its interleaved lines, which
  // the written layout reads as pieces), and a smaller line raised or
  // lowered just after a row's glyph is its script; a line reads left to
  // right by glyph position, stacked glyphs keeping their order, and alone
  // only a script drawn before its base moves. Space glyphs drawn over one
  // another, or together no wider than a normal space (0.3 em), are one
  // space (singleSpaces).
  // page_text 17: a line joined by page text never begins like a part label
  // ("(x)" from the "( )" and "x" of f(x)) unless one of its lines did or
  // words follow the label ("(t) of X").
  // page_text 18: a line that begins with the script of another line's last
  // full-size glyph, or with a script following or set under that glyph's
  // own script, continues it on its baseline, prose lines included (E⦵ and
  // a lowered "cell", ΔH⦵ and "f", HCO₃ and "⁻ (aq)"); a raised and a
  // lowered script with no base before them stay a case fraction.
  // page_text 19: spans of one font and size, split only by a leaning
  // letter and drawn out of reading order side by side, read left to right
  // (an italic x painted after the ")" to its right: "x)", not ")x").
  // page_text 20 (bidi.js ligatureTails): on a line
  // with right-to-left letters, the letters one ligature glyph stands for keep
  // their order ("الأقل", read "األقل" before; Urdu کے, Kurdish ڵا), and a vowel
  // sign MuPDF lists on the line before goes to the letter it is drawn on. Lines
  // without such letters are read as before.
  // page_text 21 (page-text.js stackedBrackets): bracket and brace pieces
  // stacked at one x, a whole stack in runs of their own, are one tall
  // bracket glyph with the stack's box.
  // page_text 22 (page-text.js): a decimal point drawn before the digit to
  // its left follows that digit ("9.78", not ".9 78"); a raised degree sign
  // alone in its line, in the box of a space of a line on its row, joins
  // that line ("623°C").
  // page_text 23 (mupdf-evidence.js, unicode-defaults.js): a space set back
  // inside the ligature before it is no gap ("De\ufb01ne"); Wingdings bullets.
  // page_text 24 (radicals.js): a drawn radical over fractions in a row
  // (√(s₁²/n₁ + s₂²/n₂): bars on one level, the ink between them across that
  // level) is a sign of its own, like one over a fraction; such a sign keeps
  // the box its overbar covers.
  // page_text 25 (radicals.js): a glyph whose font box reaches past a sign
  // drawn just over it is under the sign when its baseline is at the foot
  // (√2); a sign placed in a line has a box to the top of its rise.
  // page_text 26 (page-text.js marksOverGlyphs): combining marks that lead a
  // line but are drawn over glyphs of another (the dots of a recurring
  // decimal, "0.27" then "̇ ̇ as a fraction.") go after the glyphs they are
  // over, and the rest of their line, set on from that line's end, joins it.
  // page_text 27 (underlines.js): a rule under part of a word with one
  // italic letter of the next line fitting under it is that letter's mean
  // bar (X̄), not an underline, and stays a path for meanBars.
  // page-text.js scriptLed: a lowered label under a raised sign set a
  // little apart from its base (the cell of E⦵cell, the sign padded by a
  // space) continues the row, also in a row that reaches an equals sign.
  // greekWordGaps: a word set 0.15 em or more after a Greek letter or a
  // closing bracket of another font, with no space character, is spaced
  // from it ("μ has", "f(θ) is").
  // page_text 28 (radicals.js filledRadical, radicandOf, readRadicals): a
  // filled radical whose overbar is traced apart from its hook and rise, as
  // thin rectangles running on from the rise's top, is one sign (T/√d and
  // √((d − L)/d) lost their roots); the same outline stroked as well is the
  // same sign; a fraction's part under the root is told from its baseline
  // where the font's box reaches across the bar.
  // page_text 29 (radicals.js placeSign, nestSigns): a drawn sign records
  // where its overbar ends (`extent`), and a sign drawn under another
  // sign's overbar is marked `radical` like the characters there
  // (√(k + √(k + √k)) read as a sum of three roots).
  // Also 29: a sign taller than six times its line's size is a drawn line,
  // not a root (a graph's line read as "0√15"); a joined expression's spans
  // follow its glyphs from left to right (radicals.js glyphOrder: "⁻¹" was
  // stored "1⁻"). scripts.js markedScriptText: the space before a raised or
  // lowered sign is padding where the sign starts inside it or it is a hair
  // space the sign touches ("V ⁺", "Br ⁻").
  // page_text 30 (radicals.js; 29 is main's): a fraction's part under a
  // root is also told where its glyph starts within half an em of the bar
  // and its baseline is 0.45 em below it; a root's index is read for a
  // fraction radicand too (the cube root of x/y read as a square root).
  // page_text 31 (mupdf-evidence.js; 30 is main's): a glyph with no outline
  // and an unreadable code is not text where it has no width or another glyph
  // is drawn at its origin (ArialMT's blank glyphs printed "�" before
  // bullets and inside NaClO); the space after an element's italic script l
  // is padding where the next glyph starts inside it or less than 0.16 em is
  // left ("NaCl O", "Cl –", "LiAl H₄"); a single leaning letter drawn ahead
  // of a line that keeps a space at its origin takes that space's place
  // ("cosec t3" for cosec 3t).
  // page_text 32 (mupdf-evidence.js endLine; 31 is main's): the padding
  // after an element's script l is measured along the line, so a word gap on
  // a turned page stays (landscape mark schemes read "C–Clbond").
  // page_text 33 (radicals.js printedSigns; 32 is main's, mupdf-evidence.js, page-text.js
  // splitOffsetDigits): a printed root sign with a drawn rule marks its
  // radicand, stands on the radicand's baseline and, alone on its line at
  // the start of a row, joins the radicand's line; a glyph of a line split
  // at offset digits goes to one piece, by its middle (the c of √c − 1 was
  // in two).
  // page_text 34 (33 is main's): a raised minus that opens a line against a
  // row ending in an upright letter continues it in an equation row too,
  // neither holding the equals sign (page-text.js powerLed: "T = … is
  // 14.2 ms" / "⁻¹." left the power outside its unit); the leaning-letter
  // and empty-glyph rules of page_text 31 are measured for turned pages.
  // page_text 35 (unicode-defaults.js; 34 is main's): Euclid Math One's private-use codes
  // U+F052 (the script R, ℛ) and U+F0A0 (a blank) are read, and Euclid Math
  // Two's U+F084 (⩽); they were dropped. No paper of the review corpus changed.
  // page_text 36 (radicals.js printedSigns): a small 3 or 4 in a printed
  // root sign's own line, over its crook, is its index (∛(2 + 18 ln 3 − q));
  // a tall sign from an extension font that maps to no character, alone on
  // its line with a thin rule running right from its top, is read as a
  // drawn one, a fraction bar under it an image or a path (−√(5/(2 − a))).
  // page_text 37 (page-text.js singleSpaces): a control character the pen does
  // not move on (InDesign's "indent to here", U+0007, after "step 2" and its
  // tab) prints nothing and is dropped: its line's scripts were not placed.
  // page_text 38: a root's index in the sign's own line (the 3 of "−0.2 +
  // ∛0.729") makes it ∛ or ∜ as one alone on its line does, and a root over
  // brackets enlarged around a fraction (√(1 − p²/l²)) stands on the row the
  // brackets hold (radicals.js); a comma or full stop painted before the word
  // it closes is read after it (page-text.js: "π/4 + h, where"); an integral
  // sign printed in pieces (⌠ ⎮ ⌡ of reviewed outlines) is one ∫, as a
  // bracket's pieces are one bracket.
  // page_text 39 (page-text.js partedScripts, radicals.js otherIndex): scripts
  // of two glyphs of a row read as one line ("4 3" of a²b⁴c³) are lines of
  // their own, and so is the start of a raised fraction's part that ends a
  // full-size line (the x of e^{1/(x + 2)}); a root's index other than 3 or 4
  // stands before its sign (⁶√x, ⁿ√x).
  // page_text 40 (underlines.js): a rule whose end meets a graph's axis or the
  // shaft of an arrow drawn in one stroke with other pieces is no underline
  // ("reactants" set close over its level on an energy diagram).
  // page_text 41 (scripts.js scriptFragments): scripts on a line turned on its
  // side are measured across the writing ("Fe²⁺" in a y axis's title).
  // page_text 42 (mupdf-evidence.js endLine): an Arabic ligature read whole
  // from its outline reads once when the text layer lists its other letters
  // too ("العلاقات", not "العلااقات").
  // page_text 43: the maths of extraction round 11, merged from the branch
  // night-r11-all on 2026-12-27. There these notes were numbered 40 and 41,
  // numbers main had meanwhile given to the three changes above.
  // page_text 43 (underlines.js): the foot of a tall bracket beside a fraction,
  // set on the denominator's baseline, does not make the fraction's bar an
  // underline of its numerator (½(3π/16) lost both bars).
  // page_text 43 (page-text.js stackedBrackets): pieces read by their glyph
  // names, or printed by the in-house maths extension font, stack into one
  // bracket as pieces read by outline do; the last extension piece may be
  // printed over the bottom piece; a round bracket's extension piece with no
  // other piece over or under it is an upright bar (|a – b|).
  // Also 43 (radicals.js printedSigns): the older papers' root without an
  // overbar, a tall sign before tall brackets of its own font around a
  // fraction (√(2g/5a)), is the root of what the brackets hold; the brackets
  // go with the sign. Around one row the brackets stay and the sign, a line
  // of its own height, stands before them in their line (∫ √(4 + x²) dx is
  // then one row). A page without drawn rules is read too (its fraction bars
  // are one-pixel images).
  // page_text 43 also (radicals.js filledRadical): a filled radical whose
  // overbar is traced again in short pieces inside the bar already drawn is
  // still one sign (the √ of a√6/b and 16/√2, 0606 s10 Paper 22).
  // Also (radicals.js filledRadical): the overbar's end traced as a sliver of
  // five or six points is part of the sign (the √ of log_p √X, 0606 s09
  // Paper 2, which had become a figure).
  // page_text 43 also (page-text.js greekWordGaps, mupdf-evidence.js leaning):
  // a space is kept after a closing modulus sign, a number set's sign or the
  // maths font's own z where a word follows ("|2x − 3| and", "ℝ by"), and that
  // z is an italic letter ("the complex numbers $z$ which").
  // page_text 44 (radicals.js): a radical drawn as an outline filled by the
  // even-odd rule is read as one filled the other way is; its strokes drawn
  // one by one along that outline leave the artwork with it.
  // page_text 45 (radicals.js): strokes that left the artwork with a filled
  // radical are not read again as a second sign ("√√11").
  // page_text 46 (mupdf-evidence.js): a picture mask that is no hatching is
  // still looked at as a sign (⩽ and … lost since chart_series 40).
  // page_text 47 (page-text.js, glyph-identity.js): the standard-state sign set
  // as a source line of its own (a small o under a drawn bar, 9701 2023-24) or
  // drawn alone as a shape (9701 s25) joins the line of the H, G, S, E or U
  // before it, and the row runs on through its label ("ΔH", "o", "f , and …").
  // 48: share resolved characters with drawn text, tables and formula regions.
  // 49: preserve verified bold and regular ranges in the same source span.
  // 50: aligned source ranges preserve weight and slant independently.
  page_text: { version: 50, dependencies: ["glyphs"] },
  // mcq_layout 24 / written_layout 17: tables record the cells printed bold
  // (`cell_bold`, text-styles.js boldCells) and why their cells may not be the
  // whole printed table (table_reasons), so a native table can be complete.
  // Written table cells take their text from the decoded page lines inside
  // them (ligatures and symbols fixed by glyph identity), not raw glyphs.
  // mcq_layout 26 / written_layout 18 (tables.js, shared by every layout and
  // the scheme readers): rules snap only where they overlap, within a span of
  // the tolerance, and cover only what their clips show, so dense hatching no
  // longer merges every rule on the page; cell text keeps narrow spaces.
  // Fraction bars: a rule of a ruled grid is never one (geometry.js
  // gridRuleTest), in mcq_notation 24 and written_notation 18 too. MCQ stacked
  // labels stay apart across a drawn rule.
  // mcq_layout 27 / written_layout 21 (tables.js tableInputs): a drawn glyph
  // with no box of its own (another font record, or drawn twice over itself)
  // takes the box of the page-text character of the same text at the same
  // origin, so its text stays in the detector's cell text. The scheme readers
  // take only cell boxes from tables.js and need no bump.
  // mcq_layout 27 / written_layout 21: table cells set in more than one size
  // are read with their scripts (inline-math.js cellScripts): the cell text
  // gets Unicode scripts ("4.87 × 10²⁴", "C₂H₄", "⁷⁹Br") and `cell_runs` holds
  // the formulas (\ce, \pu, powers of ten, R_{\text{f}}); `scripts` stays
  // only for cells whose scripts could not all be placed with certainty.
  // mcq_layout 27 also: an axis's tick (a short straight stroke standing on a
  // straight line at least 30 pt long) is no mark of a dot-and-cross diagram,
  // so tick labels either side of one stay the graph's.
  // mcq_layout 29 / written_layout 36 / scheme_layout 5 / ib_markscheme_layout 6
  // (tables.js): a rule painted as an image (a one-pixel mask stretched to a
  // strip at most 2 pt thick, 9231 2018-19) is a table rule; thin images along
  // cell edges (the strips and their square joins) are ruling, not a picture.
  // mcq_layout 30 (mcq-tables.js stemTable): a ruled table in the stem, above
  // every choice, is a table whatever its first column holds (no longer only
  // numbered statements); an unruled body splits at the first column's lines
  // when every other line is level with one (blanks stay blank), else each
  // ruled row keeps its cells' lines.
  // mcq_layout 31: prose beside a fraction bar, outside every figure, and a
  // small script set against a fraction part (the ₀ of λ₀) are not labels;
  // a bracket drawn in pieces beside a bar, the script on its closing piece
  // and a factor at its opening piece take the fraction's choice; so does a
  // radical sign over a fraction.
  // mcq_layout 32: a line's inked extent is that of its inked glyphs (a
  // numerator "1 " whose blank sits on the row baseline), unless a filled
  // shape lies over it (an operator drawn, not typed); a fraction part never
  // joins a row piece of another row ("5.0² ×" over a bar beside "h =");
  // scripts set as lines of their own against a part (the ⁻⁶ of 10⁻⁶) take
  // the fraction's choice; a piece continuing a line that ends in a
  // superscript joins it before any figure-label test ("… 10⁻³" | "s.").
  // mcq_layout 33 (mcq-tables.js): in a choice table read as a figure with
  // labels (an arrow in its header), a charge printed as its own raised line
  // beside a formula joins that formula's label ("VO₄" | "³⁻" → VO₄³⁻), which
  // keeps the formula line's top for reading order (scripts.js ionCharges,
  // shared with the stem's charge joins).
  // mcq_layout 34 (mcq-tables.js): a thin rule inside a table cell with text
  // just above and below it is a stacked heading's or fraction's bar, not a
  // picture, so the grid stays a choice or stem table; a heading printed as
  // quantity over a bar over unit reads "quantity\n/ unit" (IGCSE).
  // mcq_layout 35 / written_layout 47 (paragraphs.js): a span in a
  // Monotype font (SymbolMonotype) is not fixed pitch, so a wrapped line
  // holding one still joins its paragraph.
  // mcq_layout 36 (mcq-boundaries.js): question numbers printed off the standard
  // edge (43 to 57 pt, 2002-2004) are read when they carry on from the last
  // question, bold or not; a number typed in two pieces ("1" | "2") is one.
  // mcq_layout 37 (scripts.js largest): enlarged brackets alone do not set
  // a line's full size (see written_layout 80).
  // mcq_layout 38: the crosses of a dot-and-cross drawing painted as one path
  // are looked at stroke by stroke, so the drawing stays one figure.
  // mcq_layout 39 (mcq-labelled.js): questions headed "Question N"; three
  // options (A–C) or one list (A–H) shared by several questions; option
  // pictures by their printed frames; tick boxes, dotted answer lines and
  // printed marks are not content (the mark is stored); "Exercise N" sections
  // with their title and picture, and the bold line introducing questions.
  // mcq_layout 40: a drawing wholly inside another figure is part of it.
  // mcq_layout 41 (mcq-graphics.js displayedEquations): an equation of
  // displayed formulae is one figure, its flat bonds, signs and letters included.
  // mcq_layout 42 (molecule.js equationRow): the same with wider spaces in it.
  // mcq_layout 43 (mcq-tables.js): option letters printed beside their table are its
  // first column (IB); data tables with merged headings; a fraction in a cell is maths;
  // four small tables that are the four options; an arrow between two words of a
  // heading; white patches are no ink (tables.js tableInk).
  // 44: a watermark is no drawing (geometry.js withoutWatermark).
  // mcq_layout 45 (paragraphs.js): as written_layout 98 (round 11, merged from
  // the branch night-r11-all, where it was numbered 43).
  // mcq_layout 46 / mcq_notation 48 (mcq-tables.js, mcq-math.js): a cell of a
  // choice table that holds a fraction bar is read from its lines by the
  // fraction rules, as loose text is, so its choice block is the formula and
  // the cell's text is the formula's ("1/2E"); a fraction in a leaf heading
  // goes into the heading's cell_runs. In a choice table read as a figure
  // with labels the labels of such a cell join into the formula too. A
  // formula never takes text from outside its cell; an unread heading
  // fraction marks the table "maths".
  // mcq_layout 47: a fraction's part or script is never a margin note (the p
  // of m_p under the last option's bar, lower than its letter).
  // mcq_layout 48 (kernel.js): page 1 of a Cambridge paper is its cover and holds
  // no question (the imprint "11_0985_12_2025_FP" was read as a second question 1).
  // mcq_layout 49: table cells with ⦵ over a label read as formulas (inline-math.js).
  // mcq_layout 50 (mcq-labels.js figureKey): a key's entries may stand as far apart as
  // swatchKeys allows, and count when their sample already joined them to the figure.
  // mcq_layout 51 (mcq-graphics.js, geometry.js): white boxes with nothing under them and a very
  // faint watermark's pieces are no drawing.
  mcq_layout: { version: 51, dependencies: ["page_text", "classification"] },
  // written_layout 19: a line fragment whose glyphs cannot be found (unmapped
  // dots) spans only the line between the fragments found beside it, so an
  // answer space no longer covers its unit (records.js links the unit).
  // written_layout 20 / written_artwork 11: a bare "%" after an answer space is
  // its unit, \% (quantities.js answerUnit).
  // written_layout 21: furigana are not lines; a page whose next question sits
  // left of the standard edge (8281 essays) reads from that edge; one stray
  // unmapped glyph beside a little text no longer drops the line. Language
  // essay papers: a topic title opens the question below it, each question
  // takes the cover total, and a manuscript answer grid page is not read.
  // written_layout 22: a page with no letters keeps the reading direction of
  // the page before it (Hebrew B listening gap-fill pages).
  // written_layout 23: a heading the board marks (IB listening "Texte B")
  // opens a section before the first question or after another such section;
  // a paper of one unnumbered question opens question 1 at its first part;
  // pinyin over Chinese is dropped like furigana.
  // written_layout 24: table cell glyph boxes and scripts, as mcq_layout 27.
  // written_layout 25: an instruction set clear of the text above it, at the
  // number edge directly over the next question (Choose the correct answer.),
  // leads that question while one is open, not the question before.
  // written_layout 26: a marked heading's words after its dash are the section title.
  // written_layout 27: a mark on a section's instruction is the next question's
  // when that question offers at least as many options.
  // written_layout 28: a Cambridge essay paper answering N questions ("Answer
  // three questions in total", 75) gives each question an equal share.
  // written_layout 29: a wrapped range at the margin ("16 to 18.") opens no question.
  // written_layout 30: Chinese question totals ("[总分：5]", "[总 5 分]",
  // "[总分：15 + 5 = 20]").
  // written_layout 31: a page framed or set 5–14 pt in is read from its own
  // edge when that edge holds the next question; a mark after answer dots, or
  // alone on such a page, counts from 80% of the width.
  // written_layout 32: a total ("[Jumla: 8]") that is exactly the sum of the
  // marked questions since the last total is theirs, not the last question's.
  // written_layout 33: "All questions in this paper carry 20 marks" on a cover
  // gives each unmarked question 20.
  // written_layout 34: a section heading with its marks ("SECTION A [16 marks]").
  // written_layout 35: "Each question is marked out of 50" / "Every essay is
  // marked out of 25" on a cover marks each unmarked question (cover-marks.js).
  // written_layout 36: rules painted as images (see mcq_layout 29).
  // written_layout 37: a display row whose pieces overlap ("( )" around the
  // "x" of P(x), set as separate lines) is not read (written-display.js); a
  // display may hold Greek letters (2 + sin 2θ, θ now read from MathMagic).
  // written_layout 38 (written-display.js, roadmap E5 step 2): display rows
  // are built from glyph runs. A line joining two rows (a numerator's "+" and
  // the full stop) splits at a baseline step; scripts set as their own lines
  // join their host ("(x² + y²)²"); prose around a formula stays text with the
  // formula as a span, labelled lines ("(a) Show that …") included; a row may
  // hold several formulas; sin, cosh, ln … are upright functions. A row with
  // unread ink beside it (a ∑, a leading term) or starting or ending on an
  // operator is not read.
  // written_layout 39 / written_artwork 17 / mcq_artwork 4 / mcq_chart 23 /
  // written_chart 16: quantities.js units read more (see mcq_notation 26) in
  // displays, answer-space units, "quantity / unit" headers and chart axes.
  // written_layout 40 (written-display.js, roadmap E5 step 3; 39 is main's
  // quantities change): pieces of a row set inside one another (y = f(x),
  // Pₙ(x)) merge in glyph order; small fractions (½π) and parts running into
  // the row are read; drawn upright modulus signs are "|", drawn vector arrows
  // \overrightarrow; ∑ limits may be several pieces (r = 1, ∞); a command
  // name is spaced from the next letter (\rho A); a word-final full stop or
  // comma is prose. A column vector, a ratio or unread drawn ink beside a
  // formula is not read.
  // written_layout 41: the same stacked "quantity / unit" headings in ruled
  // tables (written-tables.js), and a word over a bar over a unit (an axis
  // label) is that heading, not \frac (written-layout.js stackFractions).
  // written_layout 42 (written-display.js, roadmap E5 step 3 continued): a
  // drawn radical's "√" (radicals.js) is \sqrt over the glyphs it marks, with
  // a script on its last; an integral sign (a tall ∫, a run of its own) with
  // limits set against its top and foot, which may hold small fractions with
  // their own bars and radicals, anchors a formula that must end in its
  // differential (dx, dθ); a reaction arrow drawn as one filled shape between
  // two pieces of a row is its "→" or "←". A ΔH-style change carrying a
  // raised "o" stays out of a reaction display (the text route reads ⦵).
  // written_layout 43: a marker's row owns the lines that start above the
  // marker by their box: a line on or below its baseline, a raised piece (a
  // numerator, exponent, over-arrow, matrix top row) less than 0.9 em up and
  // nearer its baseline than any full-size row above, and a smaller piece
  // touching the row up to 2 em up (an integral's limits). They follow the
  // row's last marker, so they are no longer filed under the previous part.
  // written_layout 44 (written-display.js, roadmap E5 step 4): ⩽ ⩾ ≤ ≥ < >
  // ≠ ≈ ≡ anchor formulas as "=" does ("for 0 ⩽ x ⩽ 2π", "x > 0", "a ≠ 0");
  // a relation inside a prose line is split from it on maths evidence (a
  // decoded relation symbol, or < > beside an italic or Greek letter); ° is
  // ^{\circ}; a fraction in a sentence with no relation (the ratio
  // I_X/I_Y) is a formula when its parts carry an italic or Greek letter or a
  // script; modulus bars up to 3 em tall stand around a fraction whose bar
  // lies between them, and a formula beside a tall drawn upright nothing read
  // is refused. A display block's box leaves out its label (written-layout.js
  // takes `textBox`), so a wrapped paragraph's next line joins it.
  // written_layout 45 (written-display.js): a case fraction (small digits
  // over small digits at one x, not set against a letter, digit or bracket)
  // is \frac inside a formula (λ ≠ −\frac{3}{2}, \frac{1}{6}n(n+1)); a row
  // holding one outside its formulas ("is ½") stays with the text route,
  // which joins it as \frac. Its digits are never written as scripts.
  // written_layout 46 (written-display.js): a display row reads a prime
  // after a letter or bracket (p′(−1) as p'(-1)) and a colon set alone
  // between two terms as a ratio's (AP : PB = 1 : 3).
  // written_layout 47: as mcq_layout 35 (paragraphs.js, Monotype).
  // written_layout 48 (written-display.js): a charge set as a run of its own
  // touches its formula in a reaction (SO₄²⁻), so a half-equation with e⁻ is
  // one \ce display (chemistry.js); a bold letter in a formula is \mathbf
  // (r = −5j + λ(5i + 2k)); a small raised ring after a number is a degree
  // sign whatever its code (the ring operator of older x-font papers, 0◦).
  // written_layout 49 (written-display.js): a stacked fraction's term may be
  // a Greek letter alone (π/4), and a prime in a font of its own (MMEtc) is a
  // display piece by itself (f′(x)).
  // written_layout 50 (written-display.js): entries between a pair of tall
  // brackets, in two or more rows at one pitch, are a matrix or column vector
  // (\begin{pmatrix}), with fractions as entries; a fraction bar between
  // the rows (drawn, image mask) keeps the bracketed fraction as it was.
  // written_layout 51 (written-display.js): matrices side by side (")("),
  // brackets set in pieces (⎛ ⎜ ⎝, Symbol corporate codes), a line running
  // into a bracket on a row's baseline (the "−" of "B = −"), a script on the
  // nearest row; a matrix alone anchors a sentence ("by the vector (0; −2)");
  // a row reaches every piece of a line it holds across spaced gaps; bold
  // capitals before a relation are matrices (CAB = …).
  // written_layout 52 (written-display.js): a page with a fraction bar and
  // no relation sign is read for display rows too; a fraction alone on its
  // row with at least two glyphs in each part is one ("Simplify. (x² − 25)/
  // (x² − x − 20)"), unless its parts hold words (a ratio in prose); a
  // letter italic by its glyph (not only its font's name) is maths evidence
  // for a fraction without a relation (4x/5 − 3x/10). A row set just over
  // or under a bar it does not read, with other ink centred on the bar's far
  // side, is part of a larger fraction and is left to the text route.
  // written_layout 53 (written-display.js): a function defined by cases, a
  // tall "{" after a relation with rows of expression and condition, is
  // \begin{cases}; a condition's words are text ("otherwise.").
  // written_layout 54 (written-display.js, written-layout.js, kernel.js): a
  // fraction bar painted as a one-pixel image mask is a rule for displays
  // and for stacked fractions (d²y/dx² and rational functions in the x-font
  // papers); a bar that reads no fraction leaves the row's pieces whole; a
  // pair of tall extension-font brackets around a fraction (origin at the
  // top) sits on the fraction's baseline, and a script on a tall bracket may
  // sit up to half its height high ((dy/dx)²); a script set in several spans
  // is one group (S_{2n+1}); an image bar read is not drawn.
  // written_layout 55 (written-layout.js): an upright function name in a
  // stacked fraction's part is its operator (\frac{\sin ^{6}x}{\cos x}).
  // written_layout 56 (written-display.js): a limit set at the start of the
  // integrand's line ("0 y dx") is a piece of its own, so ∫ takes both
  // limits; "lim" with its limit under it is \lim_{n\to \infty}; a ligature
  // is letters in a prose word ("ﬁnd").
  // written_layout 57 (written-display.js): a vector arrow set as a line of
  // glyphs (−−→, its head maybe undecoded) over a word of capitals makes it
  // a term \overrightarrow{OA}, which anchors a row as a matrix does; a
  // point between two vectors is \cdot; a part split from a piece starts
  // at its ink.
  // written_layout 58 (written-display.js): a page whose only fraction bar
  // is an image bar is read for displays too.
  // written_layout 59 (written-display.js): the differential that ends an
  // integrand is set off by a thin space (\int_{0}^{1}y\,dx).
  // written_layout 60 (written-layout.js): a bold next number that opens a page
  // set in by 14 to 24 pt, with nothing left of it, is a question; "[Total: 25
  // marks]" closes one, and "END OF QUESTION 1" is furniture.
  // written_layout 61 (written-layout.js, kernel.js; Cambridge): text naming the
  // questions after it ("Scenario 4, Questions 5 and 6", "Exercise 2 Questions
  // 6-10"), or standing between a closed question and the next number, is their
  // section; "Section 1", dated titles ("Section B: The USA, 1944-92") and
  // "Depth Study 2: ..." open sections; marked text after a printed total goes on
  // with that question, and a question only its heading names is kept.
  // written_layout 62 (written-display.js): a vector term is read alone
  // when the formula at its row's relation is refused.
  // written_layout 63 (written-display.js): a cases entry may run from a
  // fraction's part into the term beside it (split at the bar); small
  // digits raised one over the other against a glyph are its exponent
  // fraction, (4-x)^{\frac{1}{2}}.
  // written_layout 64 (written-display.js, written-math.js meanBars): a
  // short bar drawn or painted over one italic letter, with no numerator
  // over it, is a mean's bar: \bar{x} (text x̄), and the bar is read.
  // written_layout 65 (written-display.js): a drawn radical over more than a
  // number in a line of prose is a term of its own, \sqrt{…} over exactly
  // its marked radicand, which anchors a row as a vector does.
  // written_layout 66 (written-display.js): a sum sign of the text's size
  // with no limits (∑(x − x̄)²) is \sum in a formula.
  // written_layout 67 (written-layout.js glyphFragment): text left at a
  // line's end when a label is cut from its start takes the box of the
  // glyphs there, not of the same characters in the label (the "(" after
  // "(ii) ").
  // written_layout 68 (written-display.js): a radical sign of its own over
  // fractions in a row is \sqrt{…} of those fractions and the ink between
  // them, and is one part of a fraction whose bar it is set under (the
  // t-test's denominator); a script stacked on the other kind at its x (s₁²)
  // is read, except after a function's name (tan ½θ); a fraction's drawn ink
  // (a modulus, a mean's bar) is claimed.
  // written_layout 69 (written-display.js): a fraction in a sentence without
  // a relation splits a line run from its part into the row beside it
  // (⁵⁵⁄₂₇i − 5j + ²²⁄₂₇k), as one in a relation's row does.
  // written_layout 70 (written-display.js): a full-size line a line-space
  // below a formula's row, with no bar over it, is the sentence after it,
  // not unread ink of the formula (as one a line-space above already was).
  // written_layout 71 (written-display.js): capitals under a vector arrow
  // drawn as a path in a line of prose are a vector term of their own,
  // \overrightarrow{OX}, as under an arrow of glyphs.
  // written_layout 72 (written-display.js): prose beside a formula set in
  // pieces of brackets, digits, signs and commas is joined without spaces
  // inside a point ("at the point (-2, -1).").
  // written_layout 73 (written-display.js, written-layout.js fractionPiece):
  // a radical sign with no drawn bar covers only the digits set right after
  // it at full size (√3, (√2)ⁿ⁻², 7√3 over 9); a word with a letter
  // subscript is not prose ("1)Iₙ"), and a subscript letter is not one of
  // three letters making a word ("nIₙ₋₁").
  // written_layout 74 (written-display.js): an ellipsis is a character of a
  // display row ("(r+1)(r+2)\ldots (r+9)" beside a sum with limits).
  // written_layout 75 (written-display.js, written-layout.js stackFractions,
  // written-tables.js fractionHeading): fractions set inside a sentence or a
  // table heading. One line holding both parts of a small fraction is split
  // into them ("p(21" of p(½ cosec θ)); a row whose line runs on past the bar
  // hosts the fraction ("speed ½v in"); the bar of a fraction the row read
  // does not make the next line a denominator; a drawn solidus between two
  // fractions is their "/" ((1/Q)/(1/N)), a part that is one upright letter
  // a symbol. A row's own line may touch the end of a full-size fraction's
  // bar (f = uv/D.), a radical's vinculum excepted. A heading cell with a
  // fraction beside its unit or across a solidus reads "1/I / A⁻¹".
  // written_layout 76 (written-display.js; written-math.js imageRules):
  // limits and scripts of a formula in a sentence. A word of italic letters
  // with a differential's upright d is maths ("3xdx" ends ∫₁³ x² ln 3x dx);
  // an integral limit's fraction takes a bar under 4pt and a numerator set
  // close over it (∫ from ½ to 1); brackets alone, enlarged up to 0.3 em off
  // the baseline, are in their row ("((" of ∑((α² + r)² + …)); a script's
  // own script is nested (x^{w_{r+1}}); a sentence's line up to a quarter em
  // off a formula's baseline is in its row, and the drawn bar of a case
  // fraction the formula read from its digits (q^⅓) is read.
  // written_layout 77 (written-display.js): a case fraction set as an
  // exponent in a formula of a sentence. Its numerator, a line of its own up
  // to 1.5 em over the baseline on a short rule, joins the row
  // ((3x + 2)^{−⅓}); a script joined to its host is one piece with the line
  // whose head it stands over ((5x − 1)^½ then "− 2 passes", no longer read
  // as a power of 2); a raised sign leads the fraction, and script glyphs
  // after it continue its script (e^{−½π}). Enlarged brackets around a row,
  // the closing one with a script, stand on the row's baseline and anchor
  // it ((1 + (px − 2x²))⁶). Also 77 (written-layout.js markersFirst): a
  // question number comes before a part's line on its baseline that sorts
  // first, past a raised script between them ("2" beside "(a) Show that
  // 2x² + …"), so the part is the new question's.
  // written_layout 78 (written-tables.js placeTables): a built fraction alone
  // in a table cell, already read as one formula from all the cell's lines,
  // is stored as read ("3/2") with its \frac in `cell_runs`, not "3\n2".
  // written_layout 79 (written-display.js): a function name set in two
  // pieces is one name, the longest that its touching upright letters spell
  // ("cos" + "ec" is cosec x, not \cos ecx). An upright "l" alone between
  // operators in a formula whose variables are italic is the digit 1 set
  // with the letter's glyph ("l − x ln x" printed for 1 − x ln x).
  // Also 79, and written_notation 60 (geometry.js gridRuleTest `junctions`,
  // used by the written readers only): a rule that ends on an upright rule
  // and runs on past it in another segment is a frame's, never a fraction
  // bar (an open-sided stem-and-leaf frame, "1 | 7" over "2 |", read 1/2).
  // Also 79 (written-display.js, fractions in a sentence): the row's line
  // may begin or end with the fraction's part ("⅓ and the third coin …");
  // a row line centred on the bar with a gap for the fraction is parted at
  // the bar ("x > −" [⅓] " by"); a sign on the row right before the bar is
  // maths evidence for a numeric fraction ("is −8/3."); an upright short
  // word beside an operator stays a word ("is"), not a product.
  // Also 79 (written-display.js): an integral later in a sentence no longer
  // refuses the equation before it ("a graph of y = ln x to show … the
  // true value of ∫₁⁴ ln x dx."), so both read; a sum or integral sign
  // beside a fraction's bar is not the fraction's row (Σ (ln r)/r² at a
  // sentence's end).
  // Also 79 (radicals.js placeSign): a small 3 or 4 alone on its line in
  // the crook of a drawn radical is the root's index: the sign reads ∛ or ∜
  // (\sqrt[3]{…} in a formula) and the digit's line is gone ("3" /
  // "√343 − √40.96"). written-display.js: ordinary brackets whose closing
  // one carries a raised number, around digits and operators, anchor their
  // row ((192 + 4 × 16)^1.25); a × or ÷ set smaller on the baseline is in
  // its row.
  // Also 79 (written-display.js expression, scripts.js functionLatex):
  // upright Im and Re before an italic letter or a bracket are operator
  // names, \operatorname{Im}z, not the product "Imz".
  // Also 79 (radicals.js radicandOf, written-display.js): a drawn radical
  // over one fraction among terms on its level, y = √(x² + d²/4), is a
  // root of its own as for fractions in a row; a term's script stands off
  // the level, and a line running on past the overbar's end (the full stop
  // of ").") is parted there. written-math.js meanBars: a rule ending in a
  // drawn arrowhead is a dimension line, not a mean's bar (a diagram's
  // label x read \bar{x}).
  // Also 79 (written-display.js cases): fractions are read from the top
  // row down and a part one fraction took is not offered to the next (the
  // 16 of 1/16 over the bar of 1/(k√x)). A sign that is itself a script is
  // no evidence for a numeric fraction in a sentence (the −½ of
  // (2x − 5)^{−½} stays an exponent).
  // written_layout 80 (scripts.js largest, written-math.js rowOf): enlarged
  // brackets alone do not set a line's full size, so the runs between them
  // are no scripts ("tan(β − α/2)" read "tan(β⁻α₂)" with its words run
  // together). written-math.js proseFraction: a sentence's line ending
  // with a numerator (a number or one letter) over a bar, the next line
  // beginning with the denominator, is one line with the fraction.
  // written-display.js fraction: a part that is all prose words is \text
  // with its spaces (density of the rock over density of water).
  // written-display.js displayRows, fraction: a full-size fraction in a
  // sentence's row may have its numerator 0.1 em over the bar, and a part's
  // extent is its ink (a space set after the denominator on another baseline
  // kept 1/I out of "values of 1/I / A⁻¹ in Fig. 2.3."); mathPiece: a
  // solidus then an upright unit keeps the unit (/\pu{A-1}).
  // cases: a small numerator may stand 0.1 em over its bar (3/4000).
  // matrices: rows stand at least 0.8 em apart (the −e and its exponent
  // −xₙ inside brackets were read as a two-row matrix). written-tables.js
  // coordinateGrid: axes labelled Re and Im, the horizontal axis's label at
  // the axis's own height, make a dashed grid a graph, not a table.
  // summation, integral: a limit holding ¹ ² or ³ (N², outside the
  // superscript block of the others) is read.
  // written-layout.js hangingPieces: a pair of tall brackets set as lines
  // of their own up to 2.2 em above a part's row, with a piece of the row
  // between them, and the entries above the row between them, are the
  // row's (a column vector in "(iv) … then Ax = (−1; 0; φ) has no
  // solution." was filed under part (iii)). algebra: a row whose relation
  // reads no formula is tried from its matrix. proseWord: a word with a
  // raised smaller letter is maths (Aⁿ is no "An"). proseFraction: a
  // numerator alone over a bar between the line that leads up to it and
  // the line beginning with the denominator (sin⁻¹(z/w)).
  // A row's line running on past a fraction of its relation's row is parted
  // at the bar there too ("k ≠ −" [½] ", has distinct, real roots.").
  // written_layout 81 (written-tables.js decodedCellText): digits set as
  // lines of their own, each against the last, are one number in a cell
  // ("30 < t ⩽ 35", never "3 5").
  // written_layout 82 (written-display.js displayRows, expression,
  // cellFraction; written-tables.js placeTables): a fraction and "=" before
  // an answer line of dots is the fraction, then "=" ("(stem² − units²)/(stem
  // + units) = ……" was three lines reading as an equation); the dots are
  // none of the row's ink. A word of four or more upright letters in a
  // formula is \text{…}, not a product of letters. A built fraction of more
  // than numbers alone in a table cell is read as a display's is.
  // Also 82 (written-layout.js fractionPiece, written-display.js): a
  // stacked fraction's part under a drawn radical is \sqrt over the glyphs
  // the sign marks (\frac{1}{\sqrt{x}}, \frac{5+6\sqrt{5}}{6+\sqrt{5}};
  // they carried a bare "√"); a root over fractions alone stands on the
  // baseline under their bars, so its sentence's row reaches it. proseJoin:
  // no space before a comma or full stop that goes on with prose.
  // Also 82 (written-display.js displayRows, withScripts): a piece stands
  // on its ink's baseline, not that of a space leading its largest span (the
  // π of an axis label ¼π, read "1 π" / "4"); a script that continues a
  // script written inside a piece joins it (the 1 of tan⁻¹ over "tan⁻ (", so
  // p = ½ tan⁻¹(3/(2p)) is one formula).
  // Also 82 (written-display.js cases): a row whose expression ends under
  // 1.5 em from its condition is split where the other rows' conditions
  // start, flush left (3/16 (2 − √x) then 0 ⩽ x < 1).
  // Also 82 (written-display.js fraction, runs, straddling, displayRows):
  // fractions in a sentence still in pieces. A line of the sentence above,
  // a line-space over the bar and wider than it, is none of the fraction
  // (200/x² − 100/x³). A line that opens with a script of the line before
  // it is parted after the script ("n =" of Sₙ = ln((n+2)/(2(n+1)))). A
  // script of the row set clear of the bar in a part's line is the row's
  // (the ² of ¼ + ½t + ¼t², in the line of its numerator). A piece of
  // another line may stand between a label and its line's text (the 5 of
  // "(b) 5 sin(4B − π/8) + 2 = 0").
  // Also 82 (written-display.js summation, withScripts, caseFractions):
  // a sum's limit wider than its sign takes the small pieces that touch it
  // on its baseline, and is never read beginning or ending with "="
  // (\sum_{=n+1}^{2n} with a stray r). A denominator set under a small
  // raised numerator that ends its host's line joins that host, and digits
  // stacked right after an upright function name are its argument's
  // fraction, not scripts (∫ from ¼π to ½π of 3 sin x cot ½x dx).
  // Also 82 (written-display.js reach, algebra, expression): a calculation
  // set with wide spaces, each number and sign a piece of its own, is reached
  // token by token across gaps under 1.2 em ("5 − 4 × 3 − 9 − 2 = 0" was
  // eleven lines); a mapping's arrow stands where a relation does and may be
  // set larger than its row (f : x ↦ (2x + 3)² is \mapsto).
  // Also 82 (written-display.js withScripts, runs, proseJoin): the
  // denominator-under-a-raised-numerator join applies only in a row that
  // holds a built part or no prose (a sentence's "t = ⅙π" stays the text
  // route's); a script with a sign opening a line does not part it (a charge
  // "2– + 4H+" leaves the reaction's line whole), nor one with only
  // punctuation set against it (a denominator "24." stays its case
  // fraction's; a spaced "2 ." is parted); no space
  // before a comma after a subscript.
  // Also 82 (written-display.js runs, enlarged, expression, proseWord): a
  // fraction inside brackets set half as large again is in its row (the
  // Nernst equation E = 0.40 − (0.059/z) log([OH⁻]²)); a concentration's
  // square brackets around upright letters are read, the letters \mathrm;
  // a function's name against its opening bracket is maths.
  // written_layout 83 (written-display.js expression): roots under roots
  // are nested by their overbars' extents ("x = \sqrt{a+}\sqrt{b+x}" is
  // \sqrt{a+\sqrt{b+x}}). written-layout.js claimOrphans: sentences above
  // the first question on its page that hold worked maths ("=", displays),
  // which a section's plain text cannot keep, open that question.
  // Also 83: a unit under a negative power closing a displayed expression
  // is \pu, a thin space after what it measures (written-display.js
  // rateUnit: \sqrt{40}\,\pu{m s-1}), two unit symbols or more (h⁻¹(x) is a
  // function); a spare page headed "Additional Page" over "If you use the
  // following …" is read into no question, and "Question 12 is printed on
  // the next page." is page furniture (written-layout.js).
  // written_layout 84 (written-display.js; 83 is main's): formulas in a
  // sentence. A row is no longer dropped whole for a neighbouring line (the
  // next line's small fraction bar taken as an unread main bar, the line
  // above or the next part's mark taken as a matrix or cases row: rows
  // outside a bracket's box must continue the pitch of those inside), for a
  // word with a letter script it could read (ln(ke^a)), for a root's own
  // vinculum, a printed root sign set from its top, or the digits of a
  // sign-led case fraction on a line of their own ((2 − 3x)^(−1/3)). A
  // numeric fraction right against a root, a vector or a product of italic
  // letters is its coefficient (½√3, ⅔a, ⅓πr²h), closing punctuation left
  // outside; a letter exponent is no word (at^m); box overlap is tested on
  // ink, not on trailing spaces; a formula that fills its line and ends the
  // sentence begun above keeps its full stop outside. Upright letters among
  // italic ones are \mathrm as scripts, under a subscript, or as e under an
  // exponent, as the text route writes them.
  // written_layout 85 (written-display.js): formulas left as fragments. A
  // power on a tall closing bracket stands up to half the bracket's height
  // over the baseline, with the digits of a fraction after its sign
  // ((4 − x/16)⁶, (y⁸/16x¹⁶)^(−¾)); a script that leads a letter is read
  // (ⁿC₅, ⁿ⁺¹P₅); every relation of a sentence line is tried as the
  // formula's; raised brackets around a row need no script on the closing
  // one (an integrand); a column vector one digit wide, and ink in a
  // bracket's own line, are in the matrix; a root over fractions takes the
  // row's base; relations in one column are a system, and a word between
  // two formulas of a row is in the row ("… and OD = 3i + 2k.");
  // italic is told by the glyph, not the font name. Small ink
  // beside a row and above it is unread ink, and a script under or over a
  // full-size glyph of a line is not that line's.
  // written_layout 86 (written-display.js, written-layout.js): a fraction
  // standing in or after a sentence with no relation is read when a part
  // holds a root sign or is worked (three glyphs with an inner + − × ÷:
  // (2 + 5√5)/4, (5 sin 30 − 8)/11); a digit raised on the limit before it
  // is that limit's power (∫ from a to a³); a tall modulus bar whose origin
  // is above its row stands on the piece beside it (|3^{y+1} − 5| = …); a
  // term that opens with a raised small sign right after the term before is
  // that term's exponent (3t^{−½}); a short level rule over a full-size
  // letter that nothing read is unread ink (x̄ drawn). Small ink ending just
  // above a question's first line, right of its number, opens the question
  // with it (the 1 of (9 − 3x)^½ on a page's first line). A span of spaces
  // sets no baseline for ink of its own size beside it (the s of s/a).
  // written_layout 87 (written-display.js): unread ink read instead of
  // refusing the row. Brackets around a fraction: printed tall across the
  // bar in a part's line ((V₂/V₁)d), in a line of their own beside it
  // (p(½), with the tall pair as the fraction's evidence), or in two
  // halves no matrix took (⎛ over ⎝: a = −(2k/m)x); a bracket set large in
  // a line of words sets no size for the line. A prime that opens a line
  // right after a letter is that letter's (p″(½)), and a prime follows a
  // prime. A fraction exponent on a tall closing bracket stands a script's
  // line higher than a power ((x²/4)^{3/2}); a bracket set off the baseline
  // carries a power up to 1.2 em up ((1 + x²)ⁿ). A drawn modulus sign
  // joined into a line of the row is read with it (y = |(x² − 4)(x − 2)|).
  // An integral sign whose box is a letter's is as tall as its limits show.
  // A script that is a line of its own inside a fraction part's run goes
  // where it stands, and ± is an operator (the quadratic formula). A larger
  // piece half its size over a small numerator is the row above. A formula
  // that opens or closes a bracket of the sentence leaves it to the
  // sentence (a coordinate pair). A short level rule or image over any
  // letter of the row's lines that nothing read is unread ink.
  // written_layout 88 (written-display.js): a script's own script joins it
  // (the 2 of e^{−x²}); a raised letter after an operator sign leads the
  // letter after it (ⁿC₃ + ⁿC₂); after an integral sign the integrand runs
  // to its differential in a font that names no italic (∫(f(x) + sin x) dx);
  // a cases brace set in its relation's own line ("= {") has that relation;
  // a bracket pair whose glyph boxes are their font's, around one row, is
  // read on that row ((1 + e^{x²})(x + 5)); a factorial sign is read (n!);
  // a round pair around two rows right before the italic letter it
  // multiplies, or in a row of factorials, is \binom; a space set at a
  // script's size before the script parts no word ("d ²" is d²).
  // written_layout 89 (written-display.js): a fraction's parts are placed and
  // centred by their ink, not the spaces after it, and a sum over one digit
  // is read alone on its row ((5x − 2)/3 beside other expressions); a
  // numeric fraction beside another across a comma is a point's ((π/9, ½)),
  // and a bracket one formula gives back leads the prose before the next;
  // an "=" that ends its line reaches the fraction up to two ems on; a
  // concentration may end in its state or solvent ([X(aq)]); an exponent may
  // hold a fraction with a sign and brackets (e^{−(t/RC)}); italic letters
  // with a capital after the first are a product (αBNx√(k/m)); a root sign
  // with a fraction under its bar is read with no relation (√(⁴⁄₃ga)); a
  // line of text left of a cases brace is no case; a power raised over a
  // full stop is no denominator. Tables (written-tables.js): a × or ÷ set a
  // little smaller makes no cell of mixed sizes, a sign alone in its line
  // reads as the page reads it (× for "#"), and a fraction of Greek letters
  // or roots alone in a cell is built as one of Latin letters is.
  // written_layout 90 (written-layout.js; kernel.js): right-to-left papers of
  // lettered choices without question numbers (Arabic 0508 P2): each section
  // is a question opened at its (a); the "or" between choices is no text of
  // theirs, and a picture or table lying across several choices is left out.
  // A label parted by a space, "(a )", or a turned bracket, "(a (", is a label.
  // written_layout 91 (written-display.js): a fraction's part may overhang its
  // bar by 0.3 em (an italic letter's box); brackets up to 2.4 times the row's
  // size stand around its fraction (ln(V/V₀)), and a root is parted from the
  // line it ends ("R = √" of R = √(1 − p²/l²)); a script far off its part's row
  // goes to the part it is set against; scripts of both kinds on one base read
  // lower then upper (p²_{Cl₂}), a script's own script with them; a formula
  // before "=" and an answer line may hold more than its fraction; an equation
  // in words keeps its fraction ("rate of cooling = …"); an extension font's
  // brackets stand in a numerator (4 sin(n − ½) sin ½); a sentence's "(see
  // diagram)" holds no stack. written-math.js meanBars: a dash that ends at a
  // corner of a larger shape is no mean's bar; geometry.js gridRuleTest: row
  // rules that stop short of their upright are still a frame's. Tables
  // (written-tables.js, inline-math.js cellScripts): nuclides, a mixed number
  // alone in a cell, and text where the ruling is left open. A flat arrow over
  // or under a figure is part of it (written-artwork.js).
  // written_layout 92 (written-display.js): an integral sign with no term but
  // a built fraction near it stands on the fraction's row (∫ 10/(5x + 2) dx); a
  // sum's "=" is parted from the bracket of its term, and an answer line's
  // dots are no limit; a stop drawn before the letter it follows is read in
  // printed order ("d .x"); what follows a fraction in an exponent goes on
  // with it ((1 − x²)^{−½n}), and the lower digit of such a fraction may stand
  // on the baseline (x^{2/3} over x^{8/3}); a root sign without a bar covers
  // the brackets set against it (3/√(1 + 4x), √(ln(1 + x))); a root over a row
  // that holds a fraction keeps its scripts (√(sin²t + 4cos²(½t)cos t)); a bar
  // may run an em past parts centred on it; a printed "/" as tall as the
  // fractions either side is a solidus; a tall ")" that opens a line of the
  // sentence is parted from it; square brackets around an equation in words,
  // and a unit in brackets after a fraction's word; a matrix's entries take
  // their size from what is not a fraction's digits (½√2).
  // written_layout 92 also (written-display.js, inline powers): a power on a tall bracket runs on
  // over several pieces ((1/9)^{4 − 3x}); a small piece that is the script of
  // the line below is no unread ink of the row; brackets opened at the end of
  // a line of words are a formula; a fraction set against a letter that is
  // bold or that an operator follows is its coefficient (⅓a − b); a bracketed
  // fraction is the power of the letter that ends a sentence's line
  // (e^{(1/(x + 2))}); a root's index printed before its sign.
  // 93: a gridded graph also owns a run of tick numbers of any length, a turned
  // y title of up to 62 characters and words level with it just past its right
  // side ("baseline") (written-tables.js gridLabels).
  // written_layout 94: Cambridge essay papers that print "Either" and "Or"
  // beside the number (Literature in English; choice-layout.js): "Either 1",
  // "Or 1(b)", or the number on the row below; the centred set text over
  // "Either" heads the questions after it, and the section keeps the printed
  // choice ("Either 1(a) Or 1(b)"). Each alternative takes the cover's mark
  // ("Each question is worth 25 marks" too). A "CONTENTS" page is skipped, and
  // a box over withheld text is no figure and the text under it is not read.
  // written_layout 95: a Cambridge written paper in which no question opened
  // is read a second time (choice-layout.js namedLines): "Pregunta 1", "Task
  // 1" and "Question 1(a)" number a question; so do "選擇 1", "或者 2" under
  // "第一部分". A paper that is one task
  // (a passage to translate, one theme) is one question with the cover's
  // total. A file that holds only its cover, or whose questions are pictures
  // of text, fails with that reason.
  // written_layout 96 (written-tables.js cellLayout): merged cells and places
  // printed without a box are kept with a table's cells; a white patch in a table
  // is no ink (tables.js tableInk).
  // 97: a watermark is no drawing (geometry.js withoutWatermark).
  // written_layout 98: the maths and paragraphs of extraction round 11, merged
  // from the branch night-r11-all on 2026-12-27. There these notes were
  // numbered 93 and 94, numbers main had meanwhile given to the changes above.
  // written_layout 98 (written-display.js): a sum's limits are the pieces
  // nearest its sign (a sentence above it, or a letter of the numerator
  // beside it, is centred over it too); a raised sign that opens a line goes
  // on with the exponent the term before it ends in (10^{ax + b}, x^{1 − n});
  // the next line's own brackets refuse no row above it; "ln(cosh" is maths.
  // written_layout 98 (written-display.js): a fraction alone on its line with a
  // root or a script in a part (9/√3, y⁵/y²) is one, where nothing else is drawn
  // beside it; a × or ÷ set smaller than its row beside a bar stands on the
  // row's baseline (24u/5y × 10/3u, n × 5/13).
  // written_layout 98: a letter printed beside a numeral that opens the
  // question, or further in, is a part of that numeral (10 (i) (a), (b), then
  // (ii)); the page's number set just inside the text block (June 2024),
  // "Question 2 continues on the next page.", "For Examiner′s Use" typed with a
  // prime and the older copyright notices are no text of a question; EITHER and
  // OR, each alone on its line in a question of two alternatives, are its
  // divisions, each with its own stem, parts and marks.
  // written_layout 98 (paragraphs.js): lines of one sentence are one paragraph
  // also where one span is larger ("(II)"), a fraction makes the line tall, a
  // figure or answer box beside both lines narrows the column, the paragraph is
  // set narrower than the page, a wide space cut a justified line in two, or
  // the line hangs under a bullet's words; a figure box lying across the lines
  // is not beside them. A bullet, and a stop after a formula, left as blocks of
  // their own join their line. The rule of underscores that closes a question
  // is no text.
  // written_layout 98 (written-display.js cases): of two "f(x) =" at one x on a
  // page, a brace takes the one level with it; the marks printed after the
  // last row ("[3]") are not part of that row.
  // Also 98 (written-display.js): words over words on a bar with only the
  // sentence's stop or comma beside it are a ratio of two named quantities,
  // each part \text (intensity of transmitted beam over intensity of incident
  // beam); alone on its row, with nothing beside it, such a pair stays prose.
  // written_layout 98 also (written-display.js): an integral in a sentence
  // whose name is set tight between its letters ("∫xlnx dx": \int x\ln x\,dx);
  // an integral sign 1.4 lines high (the older papers' ∫ of 16 pt beside 11 pt
  // text); a one-column frame the table finder makes of a page's background
  // bands hides no formula (0606 w04 Paper 1).
  // written_layout 98 also (written-math.js dashRules, from kernel.js): a
  // fraction bar printed as a run of dashes with ink over and under it is a
  // rule like a drawn one, so its fraction is read ("log_p (X² / ––– / Y)" is
  // \log _{p}(\frac{X^{2}}{Y}); "dy / –– / dx" is \frac{dy}{dx}); such a bar
  // is never artwork.
  // written_layout 98 also (written-display.js expression, integral): a
  // fraction printed as one glyph is read (the ½ of (4x + 12)^½ is
  // \frac{1}{2}); a pi font's integral sign, its box far taller than its ink
  // and set a little under the row, is told by its size; a tall bracket alone
  // is no row for the sign (∫(2 + 5x − 1/(x − 2)²) dx).
  // written_layout 98 also (written-math.js dashRules): a dash bar read into
  // one line with its numerator and denominator ("+ –2–x )" for + 2/x) is a
  // rule too: two or more touching dashes with a baseline within 0.6 em over
  // and one within 1.2 em under ((x² + 2/x)⁹, 0606 s10 Paper 22).
  // written_layout 98 also (written-math.js dashRules; written-display.js
  // algebra): one dash between two glyphs set on its middle, close over and
  // under it, is a fraction bar ("4–3 πr³" is \frac{4}{3}\pi r^{3}, not 4 − 3);
  // where no relation of a row reads, a fraction standing before the first
  // of them is read alone ("point B (π/4, 7). The line y = 5 …").
  // written_layout 98 also (written-display.js algebra, displayRows): a
  // fraction in a row that did not read with what stands beside it is read
  // alone ("log_p (1/X),"; "y ∝ 1/√x" is one line); a word with a letter
  // script in a piece whose base is a tall bracket is read on its own
  // largest glyph (the "log_p" before "(").
  // written_layout 98 also (paragraphs.js joinParagraphs): a line of text
  // ending in a digit and a line that begins on the same baseline where it
  // ends are one line, joined without a space, and the digits lead the
  // formula that begins there ("with roots 3" + "α + 1, …" is
  // "with roots $3\alpha+1$, …").
  // written_layout 98 also (written-display.js, written-math.js dashRules):
  // a bar printed as dashes is no axis nor tick, so a letter over a letter
  // on it is a fraction where nothing stands beside it (the axis label
  // y/x²); a point's italic name before its coordinates' bracket, the first
  // of them a fraction, is a variable and the bracket the sentence's
  // ("$B$ ($\frac{\pi}{4}$, 7)"); dashes are taken from a line whose spans
  // stand in another order than its glyphs by the span that holds each.
  // written_layout 98 also (written-display.js): a logarithm with its base
  // before a bracket of the sentence that holds one formula alone is one
  // formula with it ("$\log _{p}(\frac{1}{X})$,").
  // written_layout 98 also (written-display.js): a fraction and the unit
  // printed after it are one quantity ("$\frac{1}{\pi}\,\pu{cm s-1}$").
  // written_layout 98 also (written-display.js): upright letters that spell
  // a unit after a column vector are its unit ("(27 48) km" is
  // "\begin{pmatrix}27 \\ 48\end{pmatrix}\,\pu{km}", not the letters km).
  // written_layout 98 also (written-math.js arrowGlyphs, from kernel.js): a
  // vector's arrow printed as one glyph over its capitals, alone in a line or
  // a span of another, is an arrow like a drawn one ("$\overrightarrow{OA}=
  // \begin{pmatrix}-17 \\ 25\end{pmatrix}$", "parallel to $\overrightarrow{AB}$,").
  // written_layout 98 also (written-display.js matrices): a tall bracket's
  // partner may stand one digit off, a quarter of the bracket's size ("(1 0)
  // is a unit vector due east" in 24 pt brackets).
  // written_layout 98 also (written-display.js, written-math.js raisedMinus,
  // geometry.js): a row vector ("\begin{pmatrix}1 & 2\end{pmatrix}", not (12)),
  // a raised "_" before a number as its minus, bold known by a glyph's font
  // and not its name (page_text too), and formulas side by side as one row.
  // written_layout 98 also (written-display.js), from IB Further Mathematics
  // November 2020: "lim" with its limit set at full size under it, in the row
  // of the fraction beside it; matrices in square brackets (bmatrix); a
  // function by cases whose conditions stand close after a comma; an integral
  // whose upper limit stands over its sign; ½ + ¾ ln 2; large brackets round
  // a denominator, 1/(1 + x²)³; a control character ending a line is no ink.
  // A fraction after a printed √ is left to the root (√(½ga), 9231 s24 P33).
  // written_layout 98 also (written-display.js, written-math.js vectorArrows): a
  // power that is a fraction in a function by cases (e^{−x/θ}); a matrix's
  // scripts set in the line of the row under it; a √ alone in its line and the
  // number after it; a fraction beside a tall bracket or under a part like 2e;
  // an integral sign up to 2.4 times its row's size and its limit −2 with an en
  // dash; a vector's arrow drawn as a flat shaft and a separate head.
  // written_layout 99: table cells with ⦵ over a label read as formulas (inline-math.js).
  // written_layout 100 (written-display.js, written-math.js imageRules): a mapping
  // of a column vector ("$\mathrm{T}:…\mapsto \mathbf{A}…$"), a subscript at the
  // head of the next line under any of a raised run (z₁³ᵏ + z₂³ᵏ), a case
  // fraction leading an exponent that a bracket follows (e^{⅚kπi}), and a set
  // of vectors in braces built from pieces ("$S=\left\{…\right\}$").
  // written_layout 101 (written-math.js vectorArrows): a letter is under a
  // vector's arrow with two fifths of its width (the arrow of AB may start at
  // the middle of its A).
  // written_layout 102 (geometry.js, written-tables.js): a very faint watermark's pieces are no
  // drawing; a filled-in table printed over a graph's grid is a table, not part of the figure.
  // written_layout 103: "key:" beside a graph is part of it, not a line of the text over it.
  // written_layout 104: a number on a graph's scale at the left margin opens no question.
  // 105: use resolved line readings for semantic layout decisions.
  // 106 (choice-layout.js): starred numbers ("*1", "1*", "† 2"), capitals and the Spanish
  // "Alternativamente"/"o" beside Either/Or; numbers a copy lost are passed over and noted.
  written_layout: { version: 106, dependencies: ["page_text", "classification"] },
  // mcq_notation 25: a choice letter printed "A." never joins a fraction on its
  // row; fraction parts read in glyph order with digit scripts (λ₁, x²) and
  // italic letters as variables; italic "units" are variables (2g, 4A).
  // mcq_notation 25 / written_notation 19 (quantities.js): a thin space joins
  // a compound unit ("2.0 N s", "kg m²"); rad is a unit.
  // mcq_notation 25 also: in fraction parts upright words are \text and
  // upright sin, cos, tan, ln, log, exp operators; a radical sign's radicand
  // is \sqrt; a wider bar is a ratio of words when both parts are centred on
  // it; Greek letters and ∆ may stand in a fraction's row; a bracket drawn in
  // pieces around a fraction wraps it (\left(\frac{…}{…}\right)^{3}); a half
  // touching a letter (ΔR over R) is not a digit fused into prose; a choice
  // under a radical may hold italic variables, scripts and function names
  // (\sqrt{2gx\sin\theta}), and a space inside a radicand does not end it;
  // a radical sign spanning a fraction on its left wraps it (\sqrt{\frac{…}{…}});
  // Greek printed in a symbol font (or italic) is a variable in prose (α, 2ρ,
  // λ₁, β⁻, −x₀, ΔR), also beside fractions; a choice of variables, function
  // names and operators is one expression (2θ, ω x₀ cos ω t, p = sq + r);
  // a stacked ½ in a reaction row makes the row one \ce (1/2 O2); an equation
  // inside a sentence is inline \ce, not the whole line; a thin or no-break
  // space may precede a state or charge; a full-size ⦵ after ΔH, ΔG or E is
  // ^{\ominus}, also before "=" in a quantity line.
  // mcq_notation 26 / written_notation 20 (quantities.js, nuclides.js):
  // compound units with bare one-letter factors (N m, Ω m, kg m s⁻¹), a
  // bracketed group after a slash (J / (kg °C)), the ohm sign U+2126 and dB;
  // a sign after "=" set apart from its number joins it; orbitals (4s, 1s²)
  // and a symbol before a bracket (2A(g)) are not quantities. Nuclides take
  // particle bases (p, n, e, β, γ), signed and letter scripts (⁰₋₁e,
  // ᴬ⁺¹_{Z−1}X), a staggered mass number and a charge magnitude (W²⁺); a
  // smaller number over a larger before an italic letter is \frac{1}{2}T.
  // MCQ: a choice of nuclides, "+" and one arrow is one \ce equation; a
  // smaller number before a unit is not its value (3 over 2 before kT); a
  // formula inside a quantity's unit is the unit (3.0 GeV).
  // mcq_notation 27 (mcq-math.js, math-glyphs.js): stacked-fraction parts
  // may hold decimals (9.8, 3.3 × 10⁻⁶) but never two numbers with nothing
  // read between them; pieces of a part on one baseline are words apart
  // across a gap and one run without (\text{total}\ \text{energy}, ^{-6});
  // a wide bar's narrower part need only be centred; symbols beside a
  // fraction keep their scripts (V₁ =, = N_p × N_s) and symbols set as
  // pieces of their own join the row (g = 4π²l/t²); a raw glyph past its
  // line's right edge is the next line's; upright words never make a
  // fractionChoices product (½ × force × extension); a fraction coefficient
  // fused into a choice line with the variable after it is one formula (¼I₀);
  // a raised degree is ^{\circ}.
  // mcq_notation 28 / written_notation 21 (chemistry, both routes): a complex
  // ion in square brackets with its charge outside them is one formula,
  // \ce{[Co(H2O)6]^{2+}}, its ligands may be lowercase abbreviations (en, ox);
  // a bracket without a signed charge after it is a concentration. The space
  // printed after the italic script l of Cl and Al (set small or overlapped
  // by the next glyph) is padding: LiAlH₄, NaCl(aq), Cl₂. A word gap before a
  // prescript stays ("atom of ₉F", "ion of ⁵⁶Fe"). The standard-state sign may
  // be a raised o overstruck by a dash ("o–") and may stand on a bare E, H,
  // G or S (E⦵, S⦵) as well as on ΔH, ΔG, ΔS.
  // mcq_notation 28 also: a fragment printed twice in a row ("O₂" also inside
  // "SO₂", "Sn²⁺ … Sn²⁺") is placed by its rank, not dropped; four options of
  // symbols with a subscript are formulas only when every symbol is an
  // element (G₁, G₂, M, S are cell-cycle phases).
  // written_notation 21 also: scripts are placed on a line whose text the
  // dropped padding shortens (PCl₅, 800 cm³, J K⁻¹ mol⁻¹, MgCl₂), and a
  // formula's italic script l completes its element symbol (HCl, Al₂O₃); a
  // charge stacked over a closing subscript that MuPDF set as the next line
  // joins it ("One MnO₄" | "⁻ ion" → MnO₄⁻, the MCQ layout's rule); a
  // standard-state sign in prose is E^{\ominus}, \Delta S^{\ominus}.
  // written_notation 22 (written-math.js, scripts.js): a bar with a letter
  // centred over or under it, a radical's vinculum, or drawn ink among its
  // parts is no numeric fraction (d²y/dx² was \frac{2}{2}); a case fraction
  // (a small digit over a short bar over a small digit, ⅙π) inside a prose
  // row is \frac and joins the row's two blocks, binding a letter set
  // against it, or is the exponent of the letter before it when set above
  // the baseline (x^{-\frac{2}{3}}); a script in several pieces on one raised
  // or lowered baseline is one script (e^{2t}, 4^{n+2}, x_{n+1}, 800e^{kt});
  // Greek in these spans is LaTeX commands.
  // mcq_notation 29 / written_notation 23 (quantities.js): a narrow no-break
  // space may separate number and unit; a value with its uncertainty is one
  // quantity, \pu{(0.80 \pm 0.02) mm}.
  // mcq_notation 30 (mcq-math.js): a number MuPDF sets as two text objects
  // ("8 31" with its "." printed into the blank) is one number in a fraction
  // part, and a script opening with a blank joins the script before it
  // (10^{-3} after a drawn minus); a fraction is not formed while unread
  // glyph-sized drawn ink lies in a part. Prose beside a fraction keeps its
  // scripts and quantities (Density ($\pu{g cm-3}$) = 10.044/3.70); Greek and
  // ∆ symbols beside it keep their scripts (ΔH =). An expression ending in
  // "=" and the expression straight after it are one equation (V_p/V_s =
  // N_p/N_s). A reaction and its ΔH read as prose with formula spans, or
  // naming a value by an upright letter (ΔH = W), are one statement. A lone
  // italic letter set as its own piece of a row is a variable (3 × 10⁵ $G$).
  // written_notation 24 (written-math.js, scripts.js): a case-fraction
  // numerator set as a line of its own, even in the part before, is the
  // exponent of the letter that ends the line before the bar (y = 4e^{½t},
  // x^{5/2}), and raised small glyphs after the denominator continue it; a
  // case fraction hanging from the baseline after a letter is its subscript
  // (t_{½}); a comma beside a bar no longer vetoes it. A script after an
  // upright function name or an italic symbol starting with a capital takes
  // the word as its base (\cos^{n-1}, \sec^{n}, the allele Hb^{A}). Script
  // runs are read in labels a figure owns too (S_{2n} over S_{2n+1}).
  // mcq_notation 31 / written_notation 25 (nuclides.js): the neutrino ⁰₀νₑ
  // (ν, or an italic v with both scripts 0, and its low flavour letter) is a
  // nuclide; a nuclear equation takes whole-number coefficients and the bare
  // photon or neutrino ("4γ") as terms, and is joined on the written route
  // too (kernel.js), not only in MCQ stems and choices.
  // mcq_notation 32 (mcq-math.js): beside a stacked fraction, italic letters
  // set together are a product of variables (mgh + ½mv² is one formula), a
  // raised script against the piece after the fraction is its power (mv²),
  // and the italic variables and Greek of prose either side keep their
  // formula spans (velocity $v$ to a velocity v/2, a distance $d$) unless set
  // against another piece's letter (the l of l|n). A Roman numeral in
  // brackets against a word is an oxidation state, not a variable
  // (chlorate(I)).
  // written_notation 26 (inline-math.js, chemistry, kernel): a lone italic
  // letter in prose is a variable formula ($t$, $E_{0}$, $10E$, $\Delta s$),
  // not one joined by an operator to another symbol (y = kx − 4 stays whole
  // for the maths rows); Unicode scripts and a ⦵ after it are its own (x²,
  // S₂, \Delta S^{\ominus}). Greek in written formula spans is LaTeX in
  // the stored spans too (\theta), as in runs. A thin space before a state
  // symbol and a hair space before a complex ion's closing bracket are
  // padding (\ce{2ICl(g)}, \ce{[Ni(NH3)6]^{2+}}). A
  // unit is not a formula (1.105 GeV is \pu, not \ce{GeV}). A joined nuclide
  // keeps its word spaces; the text around it still takes quantities.
  // Variables are read after script runs and case fractions, which claim
  // their letters first (x^{\frac{1}{2}}); an italic ligand abbreviation in a
  // complex ion stays chemistry (\ce{[Ni(en)3]^{2+}}).
  // mcq_notation 33 (chemistry.js): the thin padding space before a state
  // symbol stays in the formula (\ce{CO2(g)}, \ce{S(s)}).
  // mcq_notation 34 / written_notation 27 (quantities.js): unit symbols set
  // together before a negative power are a compound by convention, "ms⁻¹"
  // \pu{8 m s-1} (not per millisecond) and "kmh⁻¹" \pu{1.25 km h-1}; a run
  // that is one unit ("mm⁻¹") stays one. Answer units, table headings and
  // axis units that read through unitOnly follow the same rule.
  // written_notation 28 (inline-math.js italicVariables): a lone italic
  // letter in brackets against an italic word is a label ("Answer(a)"), one
  // joined to a word by an apostrophe or prime is part of it ("Examiner′s"),
  // and one after a currency sign stays text ("$x"), so no formula
  // delimiter is set against the sign.
  // mcq_notation 35 / written_notation 29 (inline-math.js, scripts.js,
  // chemistry.js, mcq-math.js): a lone italic letter joined by a sign to a
  // number, or to a function name or a letter tight before its bracket, is
  // part of an expression and stays plain like its siblings ((3a + 2) cm,
  // sin(x − 30°), f(k + 1)); a lone italic a or I before "and"/"or" is a
  // variable. A lowered label after or under a standard-state sign is its
  // subscript (E^{\ominus}_{\text{cell}}), also across a padding space before
  // the sign (ΔH ⦵c). A metal with a bracketed ligand in square brackets is
  // a neutral complex (\ce{[Pt(NH3)2Cl2]}), and spaces between the parts of
  // a complex are padding (\ce{[Cr(H2O)4Cl2]^{+}}). A charge's number and
  // sign drawn in two fonts are one charge in a reaction line (Mn^{2+}); an
  // element symbol set in italic and the letter of a state symbol stay
  // upright there, and a label before an equation ("Step II:") stays text.
  // mcq_notation 36 / written_notation 30 (chemistry.js, both routes): an
  // electron (e⁻, 2e⁻) joins an equation's chain, so a half-equation is one
  // \ce span, never chemistry alone. written_notation 30 (inline-math.js): a
  // raised number on a bold capital is a matrix power (\mathbf{A}^{2}), and a
  // lone bold letter in text that is not bold is not a unit (no \pu{A2}).
  // written_notation 31 (inline-math.js): where structure rewrote part of a
  // block's text (a stacked fraction set as π/4, a display drawn from several
  // source lines), inline variables and scripts are found by their unchanged
  // neighbours, so the prose beside keeps them ("values of $k$").
  // mcq_notation 37 / written_notation 38 (quantities.js): decades ("the
  // 1970s"), codes ("seat 035C") and lettered references ("Fig. 4A") are not
  // quantities.
  // mcq_notation 37 / written_notation 38 (chemistry.js): plural abbreviations
  // ("CDs", "PCs") are not formulas.
  // mcq_notation 38 / written_notation 59 (chemistry.js): an R opening a
  // formula is its alkyl group, so "RCOOH(aq) + NaOH(aq) → RCOONa(aq) +
  // H₂O(l)" is one \ce equation and the drawn arrow between its halves is
  // read (written-display.js). R formulas alone in prose stay as they were
  // unless they carry a state symbol or a charge.
  // mcq_notation 39, written_notation 61 (quantities.js, chemistry.js): see
  // written_notation 61.
  // mcq_notation 40: see written_notation 62 (quantities.js, nuclides.js,
  // scripts.js lg).
  // mcq_notation 41: see page_text 29 (scripts.js markedScriptText, the
  // padding before a sign script), which MCQ text shares.
  // mcq_notation 42: see written_notation 66 (scripts.js scriptFragments,
  // inline-math.js lineScripts), which MCQ text shares.
  // mcq_notation 43: see written_notation 68 (inline-math.js, nuclides.js),
  // which MCQ text shares.
  // mcq_notation 44: see written_notation 72 (scripts.js), shared.
  // mcq_notation 45: see written_notation 74 (scripts.js, quantities.js), shared.
  // mcq_notation 46: see written_notation 75 (inline-math.js), shared.
  // mcq_notation 47: see written_notation 76 (the upright i, Greek quantity
  // letters), shared.
  // mcq_notation 48: see mcq_layout 46 (fractions in table cells).
  // mcq_notation 49 (mcq-math.js): one row under a drawn radical whose scripts
  // are lines of their own (a table cell's ε₀√2) is one expression; a choice
  // table's cell takes its text.
  // mcq_notation 50 (mcq-math.js): a formula with scripts over a reaction
  // arrow (ΔH⦵c) stays maths there.
  // mcq_notation 51: a symbol with letter scripts printed several times in a
  // line, or with a numbered label (ΔH⦵₁), is a formula each time; text over
  // several rows with scripts is read as a table's cell is (inline-math.js).
  // mcq_notation 52 (mcq-math.js): a label that is a function of one variable
  // alone is a formula, an axis's "$\sin \theta$".
  // mcq_notation 53 (mcq-math.js): a symbol with "=", "<" or ">" and a plain
  // number after it, before a word or a stop, is one formula ("At $t=0$ the
  // object is at rest", "If $\Delta G^{\ominus}<0$, then $K>1$").
  // mcq_notation 54 (mcq-math.js): two symbols with only "=", "<" or ">"
  // between them are one formula ("$t=2T$").
  // mcq_notation 55 (inline-math.js plainScripts; kernel.js): a raised or
  // lowered figure no rule set as a formula is set last, never left as a
  // Unicode character (owner's ruling, 2026-12-28): a number to a power, a
  // whole chemical formula, a unit with its power, a letter with its script.
  // mcq_notation 56: such a formula always has a font (a paper could not be saved), and one
  // in a table's cell, whose text says the same, leaves the table whole.
  mcq_notation: { version: 56, dependencies: ["mcq_layout", "glyphs"] },
  // written_notation 32 (written-math.js): a case-fraction numerator set
  // alone after a raised sign is an exponent like an unsigned one
  // (e^{-\frac{1}{2}x}), and a smaller glyph set lower against the
  // exponent's last letter is its subscript (e^{-\frac{1}{2}x_{n}}); each
  // segment of a stroke drawn as a few level segments in one path is a rule
  // (the bars of 5/w = 3/(w + 1)), for display rows too (written_layout 51).
  // written_notation 33 (written-math.js inlineRows): blocks of one row an
  // equation editor set run by run ("2", "tan", "x", "=") that touch, one of
  // them maths alone, are one line of text with their formulas; a small run
  // of digits or signs between two (the ⁻¹ of f⁻¹(x)) is a Unicode script;
  // runs set inside one another ("( )" round the x of f(x)) read in glyph
  // order after their variables are placed.
  // written_notation 34 (written-math.js inlineRows, inlineRowOrder): a
  // run whose glyphs step back round a bracket is set in glyph order even
  // when alone or already holding a script span; a span the order splits
  // (x^{20} read from ")x²⁰" of (1 + 2x)²⁰) is dropped and its lone italic
  // letter stays a variable, so a script right of ")" stays the bracket's.
  // written_notation 35 (inline-math.js): a lone italic variable is also
  // read against its block's stored text, so a row printed as several source
  // lines keeps its terms whole: one joined there to a number, a function
  // name or another symbol stays plain like its siblings (x − 2 is a factor,
  // 2x − 5); arg is a function name and a ratio's colon an operator.
  // written_notation 36 (written-math.js glyphOrder): a block of several
  // source lines on one row is set in glyph order too ("2)" with its x drawn
  // between and ²⁰ on the bracket: (1 + 2x)²⁰); only full-size glyphs side
  // by side change places.
  // written_notation 37 (written-math.js drawnBars, inlineRows,
  // inlineRowOrder; kernel.js): modulus signs drawn as thin upright rules on
  // a row of text, in pairs with ink between, are written "|" after the
  // variables are placed (y = |2x + 1|, 4|4x + 5| > 5|4 − 4x²|), all or none
  // on a row; a sign in the gap between runs joins them.
  // written_notation 39 (written-math.js inlineRows): a smaller run holding
  // letters, raised (italic) or lowered beside a letter or a number, is a
  // script span on its base (e^{−θ}, u_{r}); a Unicode script digit at the
  // base's end joins it (e² and x: e^{2x}); one drawn on a space inside a
  // run goes into that space (the rx of e (e²: e^{rx}(e^{2x})).
  // written_notation 40 (written-math.js inlineRows; written-display.js
  // caseFractions exported): small digits stacked one over the other in a
  // script, read by the display's case-fraction rule against the script
  // glyph before them, are a fraction in that script (e^{-\frac{1}{2}\pi});
  // raised Greek letters need not be italic.
  // written_notation 41 (written-math.js rowOf, inlineRows): a row's
  // baseline is not taken from a span that begins with a space set on a
  // script; a source line that begins with the script of the base before
  // it, and a script run right after a formula ending in a script on that
  // side, continue that script (u₁ = 1 and u_{n+1} = 2uₙ + 1).
  // written_notation 42 (inline-math.js inlineExpressions; kernel.js): an
  // expression in prose is one formula ($x^{2}-2x=6$, $y=3x-1$,
  // $f(x)=2\ln (3x-4)$): the longest run of the block's italic symbols,
  // numbers, signs and relations, balanced brackets, Unicode scripts and
  // function names, with a symbol and an operator after its first term; a
  // word, comma or full stop ends it, and a run touching what it cannot
  // read (a built-up formula, a root over more than a number, a slash, a
  // ratio's colon, a word set tight against it) is left as it was; groups
  // of three digits keep their thin spaces (1\,560\,000); spans of one
  // symbol and its scripts, \mathrm{e}^{rx} too, are taken in
  // ($u_{r}=\mathrm{e}^{rx}(\mathrm{e}^{2x}-2\mathrm{e}^{x}+1)$). A
  // letter inside a formula already set no longer joins a variable beside
  // it to the expression (the t of \mathrm{G}_{X}(t) stays $t$). A Unicode
  // script on a symbol that already has one of its kind (e^{x} then ²) is
  // not read, and no formula with two superscripts or two subscripts on one
  // symbol, or unbalanced braces, is set. A small digit inside a span taken
  // in is that span's script, not a stacked number ($u_{n+1}=2u_{n}+1$).
  // written_notation 43 (inline-math.js italicVariables, kernel.js): a lone
  // italic letter under a mean's bar is \bar{x}, maths whatever the words
  // beside it.
  // written_notation 44 (written-math.js inlineRows): an operator sign set
  // at 0.55–0.85 of the size on a row's baseline (a × of 9.5 pt in 11.5 pt
  // text) is one of the row's runs, not a script: (4.5 × 10⁸⁵) × (3 × 10³⁶).
  // written_notation 45 (written-math.js inkPlaces, inlineRows): digits of
  // a script drawn inside a run, right after that run's own script in
  // Unicode (the 1 of ⁻¹ drawn before its sign), continue it there: 16 ms⁻¹,
  // f⁻¹ exists, $10^{-1}$; the gap they fill is no word space. A block's
  // glyphs are matched to its text past a label cut from its line.
  // written_notation 46 (inline-math.js inlineExpressions): a span built up
  // from a fraction or a root inside an expression is one of its terms, kept
  // as set, when a sign or relation joins it to the run (beside it or in it):
  // $y=\frac{1}{3}x+1$, $v=\frac{\sqrt{2}}{5}u$, $y=18-\frac{3}{8}x^{\frac{5}{2}}$;
  // a √ over the digits after it in a fraction's part is set as \sqrt.
  // written_notation 47 (written-math.js glyphOrder, inlineRows,
  // inlineRowOrder): interleaved source lines of a row are set in glyph order
  // with their spans, and a script moves with them (the v drawn inside
  // "ms⁻¹", the 2 of u_{2n} drawn after its n); scripts brought together
  // after an italic letter are its script, and digits continuing a script
  // go into its place there.
  // written_notation 48 (written-math.js inlineRows, glyphOrder): a letter
  // script after interleaved runs takes the last base in their glyph order,
  // an upright function name too ($\log_{a}$ after "(log" whose "(" is a
  // line of its own); a script digit or sign written plain after a
  // full-size glyph of a run (its span's origin a space's on the baseline)
  // is written in Unicode, unless a small glyph is drawn over or under it:
  // ($\log_{a}$ 5)², and γ⁻ takes its 1 drawn before the sign (γ⁻¹); a
  // sign on the space right before a Unicode script leads it (j⁻¹(x)).
  // written_notation 49 (inline-math.js inlineExpressions): a drawn radical
  // (radicals.js) covers exactly the characters it marks, so √5x in an
  // expression is \sqrt{5}x.
  // written_notation 50 (inline-math.js inlineExpressions): a symbol or
  // symbol span applied to a bracket set tight after it is a function's
  // value and needs no operator ($f(7)$, $\mathrm{G}_{X}(t)$, $P_{n}(x)$).
  // value and needs no operator ($f^{-1}(x)$, $\mathrm{G}_{X}(t)$, $P_{n}(x)$).
  // A block's symbols are located on its text as inline variables read it
  // and carried through the row order ("Differentiate $3x-x^{3}$"), and an
  // item is also found by the two characters on one side of it.
  // A letter under a mean's bar keeps \bar in an expression
  // ($\Sigma(t-\bar{t})^{2}=876$), and spans of one symbol set as \bar{x}
  // or \mathbf{x} are taken in ($\bar{x}=6.246$).
  // A lone bold upright lowercase letter in prose is a vector, \mathbf{p},
  // as a variable or a symbol of an expression ($\mathbf{p}=2\mathbf{i}-5\mathbf{j}$),
  // unless it is a bracketed label or beside a bold word.
  // written_notation 51 (inline-math.js italicVariables, written-math.js
  // vectorArrows): capitals that are exactly the letters under one drawn
  // vector arrow, on a line no display takes, are a vector
  // ("$\overrightarrow{CB}$ =", "(d) $\overrightarrow{QP}$").
  // written_notation 52 (written-math.js inlineRowOrder): a row joined from
  // several runs is read for quantities again (quantities.js), outside its
  // spans, so a number and a unit in runs of their own, or a unit completed
  // by a script drawn apart, are one \pu quantity: $\pu{24 m s-1}$. A unit
  // with no number is a compound of two symbols or more (m s⁻¹): one symbol
  // alone is a name (A⁻¹, g⁻¹).
  // written_notation 53 (written-math.js inlineRows): the space before a
  // script digit or sign written plain is no word gap when it is set at the
  // script's size or the script is within 0.15 em of its base: f⁻¹, E(X²).
  // written_notation 54 (inline-math.js italicVariables): a spacing macron
  // (¯) printed just before a letter and set over it is a mean's bar,
  // \bar{x} ("¯x = mean").
  // written_notation 55 (inline-math.js inlineExpressions): a minus or ±
  // set tight before an expression leads it after a word when an operator
  // follows its first term ("the vector $-a\mathbf{i}+2\mathbf{j}+4\mathbf{k}$",
  // "for $-\frac{1}{4}\pi<\theta<\frac{3}{4}\pi$").
  // A symbol standing alone as a symbol at every such place on a block's
  // source lines, and alone as often in its stored text, is a symbol at each
  // of those places, so a row set from interleaved lines keeps its symbols.
  // A drawn root over more than letters and digits whose radicand reads as
  // an expression is one term and maths by itself ("$\sqrt{1+x^{2}}$").
  // Upright Var set tight before its bracket heads it ("$\operatorname{Var}(X)$").
  // written_notation 56 (written-math.js inlineRows, inline-math.js
  // inlineExpressions): a printed radical sign set as a line of its own,
  // raised up to an em, is a run of the row beside it ("3√(30)", "(2√6)i");
  // a root alone in prose is a term of its own, \sqrt{3}, and a sign with no
  // drawn bar before a term span takes only its number (\sqrt{3}W).
  // written_notation 57 (inline-math.js): an ellipsis is a term of an inline
  // expression ("$w_{r}=r(r+1)(r+2)\ldots (r+9)$").
  // written_notation 58 (written-math.js inlineRows, glyphOrder): scripts
  // set as lines of their own inside a run. Letters after a script written
  // in Unicode continue it on its base (2^{4n} from "2⁴ +" and "n"); digits
  // on the space after a variable standing alone are its index (Π₁, α³),
  // and letters right after them one script with them (x^{2n}); digits after
  // a script that opens a run continue it (f⁻¹). Runs that only touch are
  // read in order ("a" and ")²" of (x + a)²), and a row joins on an
  // interleaved or tucked maths run ("ti" / "+ and is parallel …" / "j").
  // A sign alone between runs is no script; a script's own trailing space
  // and the scripts of the row above do not keep it from its row.
  // written_notation 59 (written-math.js inlineRows): a set sign (∪, ∩) makes
  // runs side by side a formula's row and has a space before it however
  // close it is set ("A′ ∪ B′", each glyph a line of its own).
  // Also 59 (written-math.js inlineRows): a bracket opened at the end of one
  // run and closed in the next joins their row ("in the form (" /
  // "2x − 1)q(x)").
  // Also 59 (chemistry.js): an R opening a formula is its alkyl group (see
  // mcq_notation 38).
  // written_notation 60: frame rules at a junction are no fraction bars (see
  // written_layout 79).
  // written_notation 61 (inline-math.js inlineQuantities, quantities.js,
  // chemistry.js): a bold letter after a number that is not bold is a matrix
  // it multiplies, not a unit (5A); a whole number before a lone capital
  // counts letters where the same text counts another in the plural ("2 Os
  // and at least 1 T"); a molecule's symbol numbered otherwise in the same
  // text is a label of a series (pins P₃ and P₄), not chemistry.
  // Also 61 (written-math.js caseFractions): a case fraction whose
  // denominator is a line of its own, its numerator inside the row's line
  // (under a drawn radical: √(4/3 ga)) or a line of its own over a gap the
  // row leaves (sin⁻¹(4/5)), is read in the row. inlineRows: a formula
  // already read in a run counts as one character of a short maths run.
  // written-math.js mixedNumbers: a whole number right before a numeric
  // fraction is its whole part (1\frac{1}{3}); written-display.js
  // proseJoin: a degree sign set as its own piece stands against its
  // number (cos 20°).
  // inline-math.js inlineVariables: a script set in two runs on one side
  // is one script (b^{-1}, never the invalid b^{-}^{1}); written-math.js
  // scriptSpan merges likewise, and a script's later glyphs follow its
  // first into Unicode ("sin–1(" is sin⁻¹().
  // inline-math.js lineScripts: a raised small Greek letter against a
  // letter is its exponent whatever the font's style (2e^α).
  // written_notation 62. inline-math.js lineScripts: a lowered capital is
  // its symbol's subscript across a space set under it (F_D), inside its
  // base's wide font box (θ_R), after a Δ (Δθ_S) and on the last of two or
  // three italic letters (BT_P); a Greek base is written bare.
  // expressionSpans: a number before two or three italic letters is a
  // product of symbols, no unit (5mg). standardStates: the sign's rise is
  // read from its own glyph where its span opens with a space (S⦵, E⦵).
  // inlineQuantities: a money amount takes its thousands groups
  // (\$56\,000); a series label is known from the rest of its question
  // (pin P₄ alone). written-math.js inlineRows: a digit drawn on the space
  // after a script that opens its run as printed continues it ("f" / "- ."
  // / "1" is f⁻¹); a digit with its decimal point after an enlarged bracket
  // is no script ("(0.059"). scripts.js: lg is a function name.
  // mcq_notation 40 / written_notation 62 (quantities.js): negative unit
  // powers to ⁻¹² (mol² dm⁻⁶); nuclides.js: a smaller number over a larger
  // before an upright element symbol is the formula's fraction coefficient
  // (\ce{1/2 O2}), not isotope scripts.
  // written_notation 63 (written-math.js inlineRows): letters right after
  // digits that continue a script written in the run are one exponent with
  // them on the script's base (4e^{−2x}: "−" in the run, "2" and "x" lines
  // of their own; the x was left a stray line, the value read 4e⁻²).
  // Also 63 (written-math.js caseFractions): a small fraction alone beside
  // a graph, digits smaller than the page's text each a block of its own
  // over and under a short bar with no row beside them, is one \frac (an
  // axis label ½ read "1" before its figure and "2" after it).
  // Also 63 (written-math.js inlineRows): a tall bracket of an extension
  // font set as a line of its own is a run of the row its box crosses (the
  // ")" of "(⅑π, ⅙π)" stood after the full stop); a run ending in a binary
  // operator goes on in the next run of its row ("an² +" / "bn − 5.").
  // written_notation 64 (inline-math.js expressionSpans, alignGlyphs): a
  // drawn root's characters are placed by aligning the stored text with its
  // glyphs when the two do not match in one piece (scripts set as lines of
  // their own, "⁻¹" stored where "-1" was printed); its radicand runs to the
  // end of its overbar, holds roots drawn under it and a decimal that runs
  // on ("2.4494..."), and takes a script that could not be placed when the
  // script's glyph is marked under the bar; a root with terms against it is
  // maths with no other operator (6v√(v + 9), k√5), a numeric one too (√42).
  // Also 64: drawn bars on a line of text stay out of artwork and a lone
  // bar between ink is read (written-math.js textBarPaths, drawnBars:
  // "|p|", "{x | x is …}"); an italic letter tight before upright unit
  // letters under a negative power is a variable, one formula with its unit
  // (quantities.js variablesBeforeUnits: "vms⁻¹" is v\,\pu{m s-1}); a
  // lowered ∞ is a subscript (V_{\infty}).
  // written_notation 65 (written-math.js inkPlaces; 64 is main's): a line
  // whose mark was cut from its end is matched to its glyphs from the start
  // ("45 m s⁻¹, find …" stayed in four pieces).
  // written_notation 66 (65 is main's): a double prime is read as a prime is
  // (written-display.js, written-math.js: f''(x) joins its formula); upright
  // unit letters set as their own piece straight after a formula's number
  // are its unit (written-display.js mathPiece: "$OA=5cm$" is
  // OA=5\,\pu{cm}); a hair space between a script's sign and its digits is
  // padding (scripts.js scriptFragments: "10– 4 F"); a script that starts
  // inside its base's trailing space is measured from the base's last inked
  // glyph (inline-math.js lineScripts: "$l$ max" is l_{\mathrm{max}}); a
  // script at the start of a line whose mark was cut from its end is placed
  // at the start (inline-math.js locateLineItems: "VL= 1.7").
  // written_notation 67 (written-math.js looseFragments, inlineRows,
  // meanBars; 66 is main's): a short piece left inside a row's band is placed by its
  // geometry, as a run of the row, a script on the glyph before it, the rest
  // of a script, or a leading script; one with other small ink stacked over
  // or under it stays as it was. A run led by × or ÷ after a number, or by a
  // root sign, joins its row ("The 3" / "×3 matrix"); a radicand's rule is
  // no mean bar.
  // written_notation 68 (67 is main's): a digit lowered inside its italic
  // letter's trailing space is its subscript (inline-math.js italicVariables:
  // "l 0 = 2.3" read l0=2.3), and an item that opens a later source line is
  // placed as one that opens the first (locateLineItems); a lowered word
  // after a script-size blank is a subscript (lineScripts: ΔH_latt as a
  // diagram label); units inside a formula piece and after a closing
  // variable (written-display.js measuredExpression, algebraAt: "5.0 cm ⩽ p
  // ⩽ 45.0 cm", "BC = x m"); a small fraction before a word that runs on is
  // no formula coefficient (nuclides.js: ¼Var(X) read \ce{1/4 Va}).
  // written_notation 69 (written-math.js looseFragments, scriptLevels,
  // baseRange; scripts.js scriptRuns, runLatex; kernel.js): a script goes
  // with all of its level. A loose piece is no script while other small ink
  // of its level beside it is not one, and a sign alone is never one; small
  // glyphs side by side on one level, some written as scripts and some
  // plain, are one script (e² x is e^{2x}), and an upright letter after an
  // italic one is a symbol of its own (te^{2t}, xe^{2x}). A smaller glyph
  // raised or lowered inside a script is that script's own (e^{−x²},
  // b^{x²}). A small fraction is an exponent: a lone numerator over a bar
  // over a raised denominator ((243y¹⁰)^{3/5}, (9 − 3x)^{1/2}), or both
  // parts loose after a full-size glyph, with a raised sign (8^{−1/x},
  // e^{x/2}), on a bracket with all it holds; never with other raised ink
  // beside the stack. The pass runs again once the rows are in glyph order.
  // written_notation 70 (written-math.js looseFragments, meanBars,
  // stackedNumericFractions): a loose fraction after a sign already written
  // as the row's script is that sign's exponent ((1 − 2x)^{−3/2}, the lone
  // ⁻ leaves); a mean's bar painted as any kind of path counts by its box;
  // a larger number half its size over a small numerator is the row above
  // (the 0 of a case over ¹⁄₈₁, not "01/81").
  // written_notation 71 (written-math.js looseFragments): a loose letter
  // power on a closing bracket stands on the bracket with all it holds
  // ((1 + 4x)ⁿ); a short run of the text's size carries a stacked exponent
  // (the e of "y = e" under x over 2) and goes on with the run after it
  // within 0.15 em of its baseline, as inlineRows joins rows.
  // written_notation 72 (written-math.js): a case fraction raised beside a
  // full-size letter, number or bracket in a block of its own is its
  // exponent (16^{−½}), and on a formula that ends in its base ("x = y" and
  // ⅓) that letter's; a raised sign alone leads the script digits after it
  // (m s⁻¹), and a unit to the power one is no unit; a tall bracket from an
  // extension font whose box is not its ink joins its row, holding a case
  // fraction too (tan⁻¹(⁴⁄₃) = …); a glyph that maps to nothing stacks over
  // no script (M⁻¹); a row read from interleaved lines finds its glyphs from
  // left to right (e^{−x}). scripts.js: the thin space between a number and
  // its signed power is padding (10⁻²³).
  // written_notation 73 (inline-math.js, written-display.js): an unread symbol
  // stands as a term of its formula, as an ellipsis does.
  // written_notation 74 (scripts.js markedScriptText): a hair space between a
  // script's sign and its digit no longer keeps the line's scripts from being
  // placed ("10⁻⁴ F" read "10⁻" and "4 F"). quantities.js: a number under a
  // root is no part of the unit after it (40√2 m s⁻¹); one capital to the
  // power −1 after a word is as printed ("Find A⁻¹"), not a unit.
  // written_notation 75 (written-math.js, inline-math.js): a case fraction is
  // the power of a number, of a product's last letter or of a bracket, also
  // when its numerator went to the part before (6789^{⅓}, kt^{½}); a decimal
  // point inside a power (7^{0.3}); a subscript over the next line's subscript
  // joins its letter (l₁ over l₂); two numbers with a bar between them are no
  // nuclide's (½e); formulas already read stand under a drawn root; cube and
  // other indexed roots are read in a run; an axis label may have a sign and a
  // letter beside its fraction (−¼π).
  // written_notation 76 (written-math.js caseFractions): a case fraction that
  // opens its row, its numerator alone over the denominator that starts the
  // row's line and no ink left of it, is read on the row (⅓ × area of base ×
  // perpendicular height; ¼π alone beside a graph's line).
  // written_notation 76 also (inline-math.js italicVariables): an upright i
  // set tight before an italic letter, after a sign, is the imaginary unit of
  // that term and joins its formula ("in the form x + iy": x+\mathrm{i}y).
  // A Greek letter set as a run of its own is a quantity ("the temperature θ of
  // the hot water", "roots α, β, γ", "mean μ"): not the name of a particle, ray
  // or bond ("α-particles", "alpha (α) particles", "sigma (σ) and pi (π) bonds").
  // A mapping in a sentence (inline-math.js expressionSpans) is one formula:
  // its arrow stands where a relation does, its name and colon join it, the
  // name upright as printed, and modulus bars after a sign open and close as
  // brackets do ("f: x ↦ |x² – 8x + 7|": \mathrm{f}:x\mapsto |x^{2}-8x+7|).
  // A function's name printed upright before its bracket is written upright
  // (inline-math.js uprightFunctionNames, after every formula reader, from
  // kernel.js): "y = f(x)" is y=\mathrm{f}(x), also g⁻¹(x), p'(x), E(X), P(Y > 2).
  // Tall modulus bars set no size for their line (scripts.js largest,
  // inline-math.js italicVariables, expressionSpans): "|2x + 10| = 7" with
  // 16 pt bars is |2x+10|=7, once "|²x ⁺¹⁰| = 7".
  // A root after its coefficient across the two spaces left for a drawn sign
  // is one term (inline-math.js expressionSpans: "7  √3" is 7\sqrt{3}).
  // A logarithm's base set as one italic letter lowered on an upright "log"
  // is its subscript, and the name with its base heads its formula
  // (inline-math.js lineScripts, expressionSpans: "logp X = 6" is
  // \log _{p} X=6, "logY X" is \log _{Y} X).
  // A point's name before the bracket of its coordinates, the first of them
  // a formula already set, is a variable of its own (inline-math.js
  // placeLineItems: "the point B (π/4, 7)" keeps its B).
  // The argument of a logarithm with its base, one or two italic letters
  // after it or in its bracket, is a term (inline-math.js expressionSpans:
  // \log _{p} Y=6, \log _{p} (XY)).
  // A function of one letter raised on an upright e is its exponent
  // (inline-math.js lineScripts: "y = ecos x sin³x" is
  // y=\mathrm{e}^{\cos x}\sin ^{3}x).
  // A comma, a space and a number that is a symbol's coefficient end one
  // formula of a list and begin the next (inline-math.js expressionSpans:
  // "i + 9j, 5i − 3j and k(i + 3j)" are three formulas of bold vectors).
  // written_notation 76 also (inline-math.js tightStops, kernel.js): a
  // formula set off its comma or stop by less than 0.24 em takes
  // that padding ("$\log _{p} \sqrt{X}$," not "… ,").
  // written_notation 76 also (inline-math.js inlineQuantities,
  // expressionSpans): one letter to the power −1 is no unit before a bracket
  // or where the question applies that letter to a bracket ("g⁻¹ (15)",
  // "represents h⁻¹" after "y = h(x)" are as printed, not \pu{g-1},
  // \pu{h-1}); modulus bars printed with the extension piece ⏐ open and
  // close as "|" does ("$y=|3x+9|$").
  // written_notation 76 also (inline-math.js lineScripts): one raised italic
  // letter on the last of two italic letters is its exponent ("p = kvn" is
  // "$p=kv^{n}$").
  // written_notation 76 also (inline-math.js italicVariables): bold upright
  // capitals in a line that is not bold are matrices, \mathbf, where one of
  // them stands against a coefficient, a power or a relation with both its
  // sides ("$3\mathbf{A}-2\mathbf{B}$", "$\mathbf{M}^{-1}$", "the matrix
  // $\mathbf{X}$ such that $\mathbf{X}\mathbf{C}=\mathbf{D}$").
  // written_notation 76 also (inline-math.js expressionSpans): a function's
  // name before its one argument needs no sign ("$\sec x$", "$\lg p$",
  // "$\sec ^{4}x\tan ^{2}x$", "$\cot (\frac{1}{14}k\pi)$"); an upright i after
  // a sign and before a function is the imaginary unit; functions composed
  // are one name and an inverse may stand a space off its bracket
  // ("$\mathrm{fg}(x)=\mathrm{g}^{-1}(15)$").
  // written_notation 76 also (inline-math.js expressionSpans): set notation is
  // a formula ("$A\cup (B\cap C^{\prime})$", "$\mathrm{n}(P\cup Q)^{\prime}=2$",
  // "$x\in \mathbb{R}$"), a set given by its rule, and a mapping between
  // number sets ("$\mathrm{T}:\mathbb{R}^{4}\to \mathbb{R}^{3}$").
  // written_notation 76 also (inline-math.js): an upright i after a bracketed
  // number or root is the imaginary unit ("$1-(2\sqrt{6})\mathrm{i}$"), and a
  // vector under its arrow is read after a word or an answer's label ("Write
  // $\overrightarrow{FG}$ as", "Answer(b) $\overrightarrow{FG}$ =").
  // written_notation 77 (inline-math.js, scripts.js): ⦵ with a label under it
  // is one symbol's scripts in a table cell; a script printed in pieces is one.
  // written_notation 78 (inline-math.js): a slanted capital of a font named bold
  // is a matrix as an upright one is, and a bold 0 after a relation in such a
  // line the zero matrix ("$\mathbf{A}^{2}-\alpha\mathbf{A}+\beta\mathbf{I}=\mathbf{0}$").
  // written_notation 79 (inline-math.js): an upright i after a number that a
  // sign leads is the imaginary unit ("$-1+7\mathrm{i}$"); f, g or h applied to
  // a number is a formula ("$\mathrm{gf}(3)$"), and the "=" ending an answer's
  // line is left out of it ("$\mathrm{f}^{-1}(x)$ ="); a Greek letter alone in
  // a run that holds its whole line is a quantity, never before a charge and
  // "decay"; a letter joined to a word by a hyphen joins no expression ("θ
  // (y-axis)"); a number in standard form is one number of an expression; and
  // a vector between modulus bars is one formula ("$|\overrightarrow{AB}|$").
  // written_notation 80 (inline-math.js): one symbol with scripts that hold a
  // figure or a letter is a formula by itself ("$\beta^{-1}$" beside
  // "$\alpha^{-1}$", "$ar^{-1}$", "$\Pi_{1}$"; never the charge of "β⁻
  // decay"), and so is the inverse of f, g or h named alone ("$\mathrm{f}^{-1}$").
  // written_notation 81 (inline-math.js): a Greek letter already set is a
  // term an expression can join ("$\lambda=1$", "$\alpha=0$"), and a symbol
  // already set that "=" and a number follow opens the expression pass
  // ("$\mathrm{e}^{x}=1+6\mathrm{e}^{-x}$").
  // written_notation 82 (inline-math.js): a bold run of three capitals is a
  // product of matrices where the line has one ("$\mathbf{P}\mathbf{D}\mathbf{P}^{-1}$").
  // written_notation 83 (inline-math.js): a product with a script in it, set
  // tight, is a formula ("$0.40A_{0}$", "$(3a^{2}c^{3})^{4}$"); so is a product
  // of symbols with a Greek letter ("$n\pi$") or one that stands with a script
  // elsewhere in the block ("$ar$ and $ar^{-1}$"); composed inverses
  // ("$\mathrm{g}^{-1}\mathrm{f}(x)$", "$(\mathrm{gf})^{-1}(x)$"); and a number
  // set with its "=" joins the symbol before it ("$\Sigma x^{2}= 5663.5$").
  // written_notation 84 (inline-math.js): the imaginary unit is known by the
  // sign on the source line before it, where each piece of a row is a line
  // ("$6-8\mathrm{i}$", "$x+\mathrm{i}y$"); a lone letter set apart by spaces
  // is a word, so the maths before a unit is read ("$(2+\sqrt{3})$ m",
  // "$kv^{2}$ N").
  // written_notation 85 (inline-math.js): a unit after an expression is part
  // of its formula, by the owner's ruling ("$(2+\sqrt{3}) \ \pu{m}$",
  // "$kv^{2} \ \pu{N}$", "$\pi(16+9\sqrt{3}) \ \pu{m3}$"); the raised figure
  // of f⁻¹ set as a source line after the sentence is found beside its sign
  // ("$\mathrm{f}^{-1}$ exists"). The standard-state sign is always its
  // symbol's superscript (owner's ruling): a little higher or further than a
  // script, over a label that comes first in the source ("E", "cell", "o"),
  // or leading its label in a table cell ("$\Delta H^{\ominus}_{\text{f}}$ / kJ mol⁻¹").
  // written_notation 86 (inline-math.js plainScripts; kernel.js): the same
  // last rule as mcq_notation 55: "$0.5$, $0.5^{3}$ and $0.5^{5}$" is not
  // reached (the first 0.5 has no script), "0.5³" becomes "$0.5^{3}$".
  // written_notation 87: as mcq_notation 56.
  written_notation: { version: 87, dependencies: ["written_layout", "glyphs"] },
  // typography v2: turned writing keeps its direction (source_spans text_matrix).
  mcq_typography: { version: 2, dependencies: ["mcq_notation"] },
  written_typography: { version: 2, dependencies: ["written_notation"] },
  figure_capture: { version: 4, dependencies: [] },
  // mcq_artwork 3 (records.js): a table's cells and row letters are not
  // labels, so a choice table has no `labelled_figure` object beside its table.
  mcq_artwork: { version: 4, dependencies: ["mcq_layout", "figure_capture"] },
  // IB Diploma multiple choice (boards/ib/mcq.js): IB markers, options and
  // furniture around the shared MCQ choice and block layout. 2: options
  // followed by a control glyph, letters that lead their options, italic
  // axis symbols that are never chart categories. 3: translated papers'
  // furniture and closing references (German, French, Spanish, M25).
  // 4: a page larger than A4 with the A4 page centred on it (Physics P1 Spanish
  // N20) is read at its own offset; under half the questions the cover counts
  // is a failure (records.js).
  // 5: text and figures above the first of several questions they name
  // ("Questions 13 and 14 are about …", every Design technology case study) are
  // a section of those questions; their figures, tables and equations head each
  // one, and the question before no longer takes them.
  // ib_mcq_layout 6 (contentEnd): the German source list headed "Quellen:"
  // ends the questions, as "Quellenangaben:" does.
  // Sources that run on to a further page (kernel.js) end them there too.
  ib_mcq_layout: { version: 6, dependencies: ["page_text", "mcq_layout"] },
  // IB multiple-choice markschemes (boards/ib/scheme.js): the answer grid.
  ib_scheme_layout: { version: 2, dependencies: ["page_text"] },
  // IB written markschemes (boards/ib/markscheme.js): the Question | Answers |
  // Notes | Total table, one entry per row.
  // v5: the shared ruled-table reader (see mcq_layout 26).
  // v6: rules painted as images (see mcq_layout 29).
  // ib_markscheme_layout 7: a part split by a page break ("continued …") reprints
  // its label; science schemes to 2015 without a table are read as
  // ib_text_markscheme (sections lettered "A1", "B2" included).
  // ib_markscheme_layout 9: a table not headed "Question" is a new table; it was read with
  // the page before's columns, which lost its answers.
  // ib_markscheme_layout 10 (round 11, merged from the branch night-r11-all,
  // where it was numbered 8): each row carries `points[]` as the ruled Cambridge
  // schemes do: the print up to each tick is one point worth one mark, with
  // `answer_runs` / `guidance_runs` from scheme_notation (a built formula keeps
  // its rows together); the notes stand on the first point, or on the point a
  // paragraph names ("MP2 …"). In a cell without ticks a ";" at a line's end
  // closes a point (Biology from N20). Labels, maxima and plain texts are as before.
  // `unassigned` lists every line with print no row took. A sentence in the
  // question column no longer stalls the label pattern (Biology P3 N20 HL).
  // Landscape pages set through /Rotate (Chemistry M17, M18; Biology N16, N18),
  // whose table is reported across the print, are read as printed: they gave
  // no entries, or a few through the running-text reader.
  ib_markscheme_layout: { version: 10, dependencies: ["page_text", "scheme_notation"] },
  // IB Mathematics markschemes (boards/ib/maths-markscheme.js): labelled running text.
  // ib_maths_markscheme_layout 7: also Mathematics HL and SL, Mathematical studies and
  // Further mathematics (to 2021); "2. Part A" and "Part B" (to 2013) hold their
  // labels, "2 Part A(a)"; Mathematical studies' "QUESTION 1", "(C2)" and row-end marks.
  // ib_maths_markscheme_layout 8: marking points as the ruled-table schemes have them
  // (`points[]` with `answer_runs`, `guidance_runs`, `allocation_text`; `alternatives`;
  // `unassigned` lines), read by the scheme notation reader over each point's spans.
  // Labels, marks and plain texts are as before.
  ib_maths_markscheme_layout: { version: 8, dependencies: ["page_text", "scheme_notation"] },
  // Other IB markschemes (Computer science, ESS, Individuals and societies, the
  // language subjects): the same reader, marks printed per part or in a column.
  // ib_text_markscheme_layout 8 (M10–N15): "[6 marks]", "[3×2 marks]"; one mark
  // each where language P1 schemes say so, checked against each text's total;
  // a question total alone on its row (Latin P2) is not the last part's mark.
  // ib_text_markscheme_layout 9: Physics P2 questions in parts ("B1. Part 1 …",
  // "Part 2 …", to 2015) give their answers as "B1 Part 2(a)", not withheld.
  // ib_text_markscheme_layout 10: "Criterion D — … [8]" (ITGS P2) gives the question below
  // it its mark, which went to the part before.
  ib_text_markscheme_layout: { version: 10, dependencies: ["page_text", "ib_maths_markscheme_layout"] },
  // IB Diploma written papers (boards/ib/written.js): front pages, furniture,
  // question numbers and answer lines before the shared written layout.
  // ib_written_layout 19: "Do not write solutions on this page." and
  // "Answers must be written within the answer boxes provided." are furniture.
  // ib_written_layout 20: a text heading with its title ("Text B — Es wird
  // etwas geschehen", "Option A — Databases") is a text heading.
  // ib_written_layout 21: translated papers (German, French, Spanish, M25):
  // furniture, blank pages, closing references, question totals, "Teil A" and
  // "Sección A" headings, and mark statements ("Cada pregunta vale [15 puntos]").
  // ib_written_layout 22 (M10–M15 papers that found no questions): a
  // right-to-left number set as one run ".1" at the right edge; a text heading
  // with a number ("Teks 1", "Текст 1", "テキスト 1", "第1 篇", "النص األول") opens
  // that question when every question so far opened so; a paper with no
  // number or part label anywhere (Philosophy P3, Classical Greek P1) is read
  // again as one question after its cover, with the paper's maximum; choice
  // covers "Answer one essay question only", "… commentary/analysis on one
  // passage/text only" and bulleted maximum lines mark each question; "Each
  // text is worth"; kana join like Han; "1." up to 4 pt left of the edge is
  // placed at the margin. The shared written layout gained the hooks
  // (`unnumbered`, `textNumber`, `numbered`), which change nothing without a
  // board, so written_layout is not bumped (Cambridge output unchanged).
  // ib_written_layout 23: papers to May 2013
  // label questions by section or option ("A1." under "SECTION A", "D1." under
  // "Option D — Evolution"), in increasing order within the section; "SECCIÓN A"
  // and "Sección a" are Section A; "Wahlpflichtbereich D — …" is a text heading.
  // The shared layout reads lettered labels only when a board asks, so
  // written_layout is not bumped (Cambridge output unchanged).
  // ib_written_layout 24: a footnote figure at the text edge is known by its
  // smaller size and raised baseline, also when it stands on its own line beside
  // its note (Latin P1 2012–2014 glossaries, read as questions before).
  // ib_written_layout 25: "Question 1.\t Horace Odes …" opens question 1 (Latin and
  // Classical Greek P2 to 2015); "Extract 1", "Option A: Vergil" and "Genre: epic"
  // introduce the question below them, with the passage between; "[3 marks]" at
  // the mark edge is a mark; "Translate one text" gives each text the maximum.
  // The shared layout gained the hook (`introduces`), which changes nothing
  // without a board, so written_layout is not bumped (Cambridge output unchanged).
  // ib_written_layout 26 (May 2019 to November 2020): the licence page without a
  // copyright line is a front page; "Chinese B – Traditional version" opens the
  // second script; "10. 吃牛排" with only the number bold is question 10;
  // "[Maximum mark:  6]"; option notes ("(Option A continued)", "End of Option
  // A") are furniture; on a page larger than A4 the header and footer bands move
  // with the text. A page or more of text before question 1 is the section
  // "Source material", and a section's text may run on to the next page. The
  // shared layout's hook (`sourceText`) changes nothing without a board.
  // ib_written_layout 27: a question in printed parts
  // (Physics P2 to 2015: "Part 1", "Partie 2") holds each part's labels under it,
  // part-2/a/i, and says so when an announced part was not found; "(Question
  // B1, part 2 continued)" is furniture; "(f\u200a)", with a hair space, is
  // part (f). The shared layout gained the hook (`division`), which changes nothing
  // without a board, so written_layout is not bumped (Cambridge output unchanged).
  // ib_written_layout 28: Language A1 and A2 question papers (2010–2012) by their
  // subject name: the sections of A2 Paper 1 are its two questions; a genre
  // heading goes to the question below it; "10. 请…" and "一、…" open questions;
  // a bare number at the edge and "(1)" are text; outlines drawn over a heading
  // are not a figure. A paper drawn as images, set in a font without a character
  // map, in an unchecked script or vertically, with a withheld passage or with
  // text or questions missing fails with that reason (languageFault). Other IB
  // papers read as before; written_layout is not bumped (Cambridge unchanged).
  // ib_written_layout 29: "Criterion D — A solution to … [8]" (ITGS P2) introduces the
  // question below it, and a mark on such a heading's row is that question's.
  // ib_written_layout 30: A1 and A2 papers in Arabic script are read (languageFault
  // failed them); "١. ناقشوا …" and "٨ ." at the right edge number questions.
  // ib_written_layout 31 (Latin P2 from 2024): a page holding a centred "Option B" and
  // its passage belongs to the question on the next page, and "Answer either part
  // (a) or part (b)." to the question below it. The shared layout gained the hook
  // (`holdsPage`), which changes nothing without a board (Cambridge unchanged).
  // ib_written_layout 32: Language A Literature P2 to 2015: a genre heading goes to
  // the question below it (genreHeading); Persian "10. \t…" opens question 10.
  // ib_written_layout 33: the same heading rule for Literature P2 of 2016 to 2020;
  // "10. \t…" opens a question to 2015 only, as before.
  // ib_written_layout 35: right-to-left Literature papers
  // open questions at "3\t.…" and "10. \t…" in the right margin (rightNumber), and
  // a Paper 2 whose numbers were not all read fails (rightToLeftFault).
  // ib_written_layout 36: the subjects examined to 2021 (Mathematics HL and SL,
  // Mathematical studies, Further mathematics, ITGS, Literature and performance) and
  // History and Business and management to 2017: a numbered list in a History P1
  // source is text, only bold numbers open questions; "Part A" and "Part B" of a
  // mathematics question hold their labels (part-a/a) and printed totals; "… of
  // operation. [6 marks]" is a mark; a paper whose bold numbers or question totals
  // disagree with what was read fails with that reason (numberFault).
  // ib_written_layout 37: the frame on a page left blank is no figure.
  // ib_written_layout 38 (round 11, merged from the branch night-r11-all): a
  // Symbol sign kept under a digit's code (the − under "3") is no footnote
  // marker.
  ib_written_layout: { version: 38, dependencies: ["page_text", "written_layout"] },
  // Examiner reports (boards/cambridge/examiner-report.js): components,
  // sections and per-question comments. Capture only.
  examiner_report_layout: { version: 1, dependencies: ["page_text"] },
  // MCQ axes and series (native chart) of multiple-choice graphs. Reads the
  // layout's owned labels and drawn strokes; the artwork only captures assets.
  // Shares chart-axes.js and chart-series.js, so changes there bump mcq_chart too.
  // v2: plotted series, series drawn in one path with the axes, axes beside a
  // plotted line of their weight, separate zeros, ticks confirmed within the
  // label's box; no chart with an unconfirmed tick or rotated tick labels.
  // v3: written_chart 8 and chart_series 5 (dashed gridlines, axis arrowheads,
  // thousands separators, dashed construction lines, pieces in either order).
  // v4: printed scales without arrowheads (rulers, meters: `scale: true`
  // number lines), each label confirmed by a tick at one shared offset.
  // v5: flow graphs (flowcharts, food chains and webs, cycles) of MCQ figures
  // that are not charts, read by flow-graph.js, so changes there bump mcq_chart
  // too; partial when ink reaches into the figure from outside it.
  // v6: a diamond is a decision only when its text is a question (D9).
  // v7: sketch graphs (kind "sketch"): unscaled axes with titles and at most
  // "0" at the origin; series in axis fractions, kept only where the shape is confirmed.
  // v8: sketches take back axis title lines the layout split from them; a
  // sketch whose lines were all read is complete; ink from outside the figure
  // is recorded (`outside_ink`).
  // v9: chart_series 6 (error bars, filled-and-outlined dots) through chartSeries.
  // v10: a printed scale with ink standing on it records `unread_marks`; the
  // other axis confirms the tick label at its foot (within 1 pt); ink inside a
  // figure set within the graph (a key's sample markers) is not the chart's;
  // chart_series 7 (value resolution) through chartSeries.
  // v10: chart_series 7 (square and triangle markers, error bars on bars and squares).
  // v11: written_chart 9 (gridlines as heavy as the axes, "% of total").
  // v12: written_chart 10 and chart_series 8 (outlined open arrowheads, lines
  // cut at an axis they start just beyond); a sketch's axes may be named by
  // letters past their arrowed ends, kept only when a line or curve is read.
  // v13: written_chart 11 (class-interval and slanted category labels).
  // v14: chart_series 9 (lines over a categorical axis in category positions).
  // v15: written_chart 12 (a sketch may print a scale on one axis).
  // v16: chart_series 10 (inflected sketch curves); a sketch curve's one clear
  // turning point is stored (`extrema`), in data units along a scaled axis.
  // v17: chart_series 11 (dashed series, peak labels, inflections confirmed
  // by control points); sketchShape is given the curve's own Béziers.
  // v18: written_chart 13 (a sketch's scaled axis keeps its unlabelled tick marks).
  // v19: written_chart 14 (unlabelled tick marks on scaled charts with no grid).
  // v20: chart_series 12 (straight dashed and dotted series); sketch lines
  // that share a start or an end and fan out are separate series (only one's
  // end meeting another's start joins them).
  // v21: chart_series 13 (a fill and an outline of different paints are one dot);
  //      written_chart 15 (an x axis crossing at mid-height, also inside a
  // closed box frame); a gridline of a full grid confirms a tick label with no mark.
  //      also chart_series 13 (a Black separation's tint is ink) and flow_graph 5.
  //      also two graphs in one figure, apart, each with its own axes
  //      (chart-axes.js chartRegions): a chart each, both or neither; and
  //      written_chart 15's runs of tick labels placed at their tick marks;
  //      and its signed tick labels ("+2") and fine-grid zero line.
  //      also sketch shapes (chart-series.js sketchShape): a straight upright
  //      piece of a line is a vertical jump ("rising vertically", "falling
  //      vertically"), so step lines keep their points; a wave of three or more
  //      alternate humps from and back to the axis is "oscillating about zero"
  //      with its cycles and amplitude; and chart_series 13's sampling and ticks.
  // v22: flow_graph 6 (a drawing with labelled arrows is no graph).
  // v24: chart_series 14 (widths in page points).
  // v25: chart_series 15 (printed positions of points beside their values).
  // v26: chart_series 16 (keys of points and lines).
  // v27: chart_series 17 (markers by their shape).
  // v28: written_chart 17 and chart_series 18.
  // v29: sketch graphs keep every line read, also without a shape in words;
  // arrows and guides are marks of their own (`marks`), and the origin, points,
  // levels, places, lines and marks take their printed names. The sketch rules
  // in chart-series.js touch no other chart, so chart_series stays.
  // v30: written_chart 18 and chart_series 19.
  // v31: chart_series 20.
  // v32: written_chart 19 and chart_series 21.
  // v33: chart_series 22.
  // v34: written_chart 20 and chart_series 23.
  // v35: chart_series 24.
  // v36: chart_series 25; more of a sketch's labels find what they name: names
  // set as one label ("Q₁ Q₂"), stacked beside line ends or below arrows' tails,
  // words with leaders, coordinates by dots, area letters, "NOT TO SCALE".
  // v37: written_chart 21 and chart_series 26; names over several lines keep
  //      them, "AR = P = D" and "45°" are names, and a line named by a letter
  //      outside the y axis takes the name at its far end.
  // v38: written_chart 22 and chart_series 27 (Lorenz diagrams).
  // v39: written_chart 23 and chart_series 28; a sketch's names set as one label, a second name at a
  //      line's other end or foot, letters at guide crossings, words at a
  //      guide's end and raised or lowered figures of a name.
  // v40: written_chart 24 and chart_series 29; leaders of names on sketches.
  // v41: chart_series 30; the arrow at the right end of a sketch's x axis is a
  // second y axis (`axis`), named by the text beside it.
  // v42: option letters printed on the graph, names of several lines beside or
  // below a sketch, and the places a sketch marks on its axes (written_chart 25).
  // v43: titles split between two options' graphs, a letter under a sketch's x
  // axis, tinted areas, and the arrowed lines as the axes; what is printed on a
  // sketch and not placed leaves it partial.
  // v44: a number of the scale printed on one line with the title's words.
  // v45: keys with two markers and grey grids (chart_series 32).
  // v46: written_chart 28 and chart_series 33.
  // v47: chart_series 34.
  // v48: chart_series 35 to 37; patterned bars; brackets over a stretch of a sketch, and its lines
  // run on beside the x axis's arrowhead.
  // v49: written_chart 30.
  // v50: written_chart 31.
  // v51: written_chart 32; sketch labels: places named on an axis with their tick, formulas on
  // a level, names printed twice on one spot, a guide's name at its foot, a brace over a stretch.
  // v52: written_chart 33, chart_series 38.
  // v53: chart_series 39.
  // v54: written_chart 34, chart_series 40.
  // v55: written_chart 35, chart_series 41.
  // v56: written_chart 36, chart_series 42.
  // v57: written_chart 37, chart_series 43.
  // v58: chart_series 44 (names in a key that run over two lines).
  // v59: the key beside one option's graph names the other options' lines (shareKey).
  // v60: written_chart 38, chart_series 45.
  // v61: written_chart 39, chart_series 46.
  // v62: written_chart 40.
  // v63: written_chart 41, chart_series 47; names on and beside the axes, of several lines, and formulae
  // each go to the line or axis they stand by.
  // v64: written_chart 42, chart_series 48; a curve that turns back once, an upright line between
  // two dots, words left on a sketch as notes.
  // v65: written_chart 43, chart_series 49; a pale upright bar under a sketch's line as a guide,
  // one y title printed between two graphs.
  // v66: written_chart 44, chart_series 50; symbols set one under another in one line ("r₂" over "r₁"),
  // "f" and "( )x" as one name, a circle on the axes, a currency beside two graphs.
  // v67: written_chart 45, chart_series 51; arrows with open heads, solid or dashed, on a sketch.
  // mcq_chart 68: hatched areas on sketches.
  // mcq_chart 69: loose keys and titles of sketches (chart_series 53).
  // mcq_chart 70: as chart_series 54 and written_chart 47.
  // mcq_chart 71: as chart_series 55 and written_chart 48.
  // mcq_chart 72: as chart_series 58 and written_chart 49; upright and slanted numbers of a scale are read.
  mcq_chart: { version: 72, dependencies: ["mcq_layout"] },
  // Mark schemes: ruled-grid reading, marking points and level descriptors.
  // v3: the shared ruled-table reader (see mcq_layout 26).
  // scheme_layout 4: an unruled band table ("22+" … "0–5", 8670 P4) is a
  // levels-only scheme; the cover's paper total is kept.
  // scheme_layout 5: rules painted as images (see mcq_layout 29).
  // scheme_layout 6: marking points follow the ruled rows. A ruled cell with
  // one mark beside it belongs to that point whole (a tall fraction starts
  // above its mark); a cell merged across several marked rows stays whole on
  // the first. Wrapped allocations are one mark ("B2, 1," over "0"; "DB" over
  // "2,1,0", lower values kept as `partial`); "(M1)" is a code (`bracketed`),
  // "B1 FT", "(A1) dep", "B1*", "2dep" and run-on codes ("M1A1") are parsed;
  // a bold "or" row between two marked routes is an alternative separator;
  // labels such as "11B(i)" start entries; a span that crosses the Marks
  // rule is cut after "(M2)" or "B1dep", and a span's leading space no
  // longer pulls guidance words into the Marks column.
  // scheme_layout 7: each point knows its ruled cell in the answer and
  // guidance columns, and carries `answer_figure` / `guidance_figure: true`
  // where the notation reader finds a figure there (also in a cell with no
  // print). The plain fields are unchanged.
  // scheme_layout 8: where one ruled row holds several marks, a built
  // fraction goes whole to one of them (its rows follow its bar); a row
  // printed across the whole table before its first label is a note on the
  // questions below (`table_note` in the next entry's diagnostics), not more
  // of the question above.
  // scheme_layout 9: one ruled answer cell beside several marks: the points
  // without print carry the same `answer_runs` and `answer_shared: true`.
  // scheme_layout 10: a tall bracket set in pieces (a column vector, a
  // matrix) goes whole to one point: the print of every row between its top
  // and bottom piece goes where its middle goes.
  // scheme_layout 11: a ruled row that crosses the Marks column, or stands all
  // in bold with no mark ("Method 2 – …", "Accuracy (Q) marks", "Special
  // Case: …"), heads the mark below it, not the cell above; not where the
  // mark below has no print of its own (a printed total) or an alternative's
  // own heading comes first.
  // scheme_layout 12: a marks heading on two lines ("Partial" over "Marks") and
  // "Question Answer" set as one string are headings too; such schemes had no
  // table and were not read at all.
  // scheme_layout 12: a label printed with its letter ("Q6(i)") is a label:
  // its rows had gone to the question above.
  // scheme_layout 12 (scheme-outline.js): the unruled outlines of 2002-2016, mostly
  // science, give entries with marking points and typeset runs as the modern grid
  // does, no longer one plain text per part; question numbers from 10 on, "(ii)"
  // under a letter carried down, the part's "[2]" and "[Total: 10]" are read, and
  // the ruled tables inside such a scheme (Physics Papers 3 and 5) go row by row.
  // scheme_layout 12 (scheme-ruled.js): the older ruled tables of 2002-2016,
  // mostly mathematics, give entries with marking points and typeset runs as the
  // modern grid does, no longer one plain text per part: columns from the ruled
  // uprights and what stands in them, labels from their column or the head of
  // an answer's line, each mark with the lines it stands beside, printed totals.
  scheme_layout: { version: 12, dependencies: ["page_text"] },
  // Mark-scheme notation (scheme-notation.js). 1: each marking point carries
  // its answer and guidance cells whole as runs (`answer_runs`,
  // `guidance_runs`): every printed row in the order of the plain text, with
  // raised and lowered scripts read by the question-paper cell reader
  // (inline-math.js cellScripts, on evidence turned into the reading frame).
  // It depends on written_notation because it runs that component's code
  // (inline-math.js, scripts.js, quantities.js, chemistry.js).
  // 2: built maths per cell. The display reader (written-display.js
  // displayRows) runs on each cell's own lines, glyphs and paths; where it
  // reads nothing, a stacked fraction on a drawn bar and tall brackets in
  // pieces are composed into their row. Scheme words ("oe", "their", "isw")
  // come out of formulas as text; a cell that cannot be composed keeps the
  // version 1 reading. A unit product after a quantity stays whole ("N s").
  // 3: a band of built maths is read from its glyphs (scheme-blocks.js): a
  // cell is cut into bands of print, and a band with a fraction bar, a drawn
  // root, brackets in pieces or a sum or integral sign is set as a whole
  // (nested fractions, roots, tall brackets, matrices, limits, scripts, a
  // raised bracketed power, "dy/dx |x=…"), its upright words and the scheme's
  // own ("their", "oe", "M1 for") kept as text. Other bands keep their
  // reading; a band that cannot be read whole stays as it was.
  // 4: a band of plain rows that prints small raised or lowered figures and
  // whose row reading gives none back ("A = 106" for 10⁶, "v2Y" for v_Y²) is
  // read from its glyphs as well. A small figure on or just under the line
  // is a subscript; a raised "o" after a figure is a degree sign; a raised
  // dot close between figures is a decimal point; "or ¹²C₄" keeps its "or".
  // 5: more of a band is read: a determinant or modulus between two drawn
  // upright strokes, a tall bracket with limits ("[tan⁻¹θ]" 0 to π), a
  // circumflex over a letter (AB̂C), dashes used as minus signs. A fraction
  // takes only what stands against its bar (a lower limit under "¾π" is not
  // its denominator's); a root stands on its radicand's line.
  // 6: a short cell that is mostly scripts ("e^{−3x+2} ≠ 0") is measured by
  // its largest letters, so its powers are read.
  // 7: from schemes not seen before: a root's index in the crook of its sign
  // (∛, an 18th root); an arrow set in pieces over letters is a vector's; a
  // raised integral sign is in a power (e^{−∫…}); a function's name set
  // loosely ("co s"); the line of a row is its letters' and figures', not its
  // brackets'; a line whose text is not what its glyphs spell is read from
  // the glyphs.
  // 8: rows inside tall brackets that each hold full-size print or a
  // fraction are a matrix before they are one line (a 2×2 matrix of halves
  // was set as scripts), and a drawn root keeps its entry in one column; a
  // script before a symbol belongs to it and not to the sign before
  // ("+ ⁸C₁", a nuclide's numbers, a root's index after "="); capitals that
  // are not a scheme word are not prose ("SO₃²⁻").
  // 9: a filled radical arrives as a "√" glyph (radicals.js) with the box
  // its overbar covers, or with its radicand's glyphs marked: it is a root
  // here too (a root over a fraction had been stored without its root); a
  // band holding slanted or curved ink that is no radical is not read.
  // 10: two upright strokes drawn as one path are a determinant's or a
  // modulus's; an integral sign under a small limit fraction is not in the
  // fraction, nor is a second row of like print with no bar between (the 0
  // under a limit π⁄4).
  // 11: from an independent check of 30 schemes: a fraction whose print
  // stands off its bar loosely is a fraction (not prescripts), and one of the
  // line's size is on the line; a fraction's subscript is only an
  // evaluation's; smaller print beside an enlarged formula is not a script;
  // a vector's arrow spelt in a font that is not embedded; limits under a
  // small fraction; a row whose pieces are set inside one another is read
  // from its glyphs in place; marks' codes and "Example 1:" are the
  // sentence's.
  // 12: a row whose reading leaves a subscript on a row of its own, or that
  // holds two statements set apart (white wider than a product's between two
  // operands, "=" on each side), is read from its glyphs; a small opening
  // bracket on the line opens a subscript (E₍P₎).
  // 13: signs drawn as small pictures. The MuPDF adapter gives each small
  // image mask's ink as `ink` (boxes and a column profile; nothing else
  // reads it, so it is counted here and question papers are unchanged). By
  // shape, awaiting the owner's confirmation: an arrow over letters, a dot
  // over a letter (ẋ), a product's dot, an ellipsis of three dots, the
  // slanted ⩽ and ⩾, the tilde. A cell whose runs would hide a drawn root,
  // arrow or other small picture ends with a note in words,
  // " [not read here: a root sign, …]".
  // 14: a figure in a ruled cell (a picture, a sketch of slanted or curved
  // ink larger than a formula's signs, an axis with ticks): the runs leave
  // out its loose labels and end with "[figure: not read here]"; the point
  // carries `answer_figure` / `guidance_figure` (scheme_layout 7).
  // 15: a letter joined to a word by a hyphen keeps it ("y-intercept", no
  // minus); the script R of Euclid Math One (unicode-defaults.js) is read
  // and set `\\mathcal{R}`.
  // 16: from a second independent check. Two statements set apart are told
  // by any relation on each side (">" … "<"); print of nearly the line's size
  // a little off its baseline is on the line (a formula in a smaller face
  // was read as scripts of "E.g."); a raised figure between a word and a
  // letter with a subscript is that letter's (ⁿC_r); quote marks round a
  // value are `\\text{'}`, no primes; a raised "o" after a figure is the
  // degree sign; "In2" is ln 2 in the runs; a small figure dash is a script
  // minus; a curve drawn in touching pieces is a figure, and the parts of a
  // fraction in a line beside a figure are not its labels.
  // scheme_notation 17 (scheme-blocks.js, scheme-notation.js): a column of
  // rows after an unpaired brace is `cases` (value & condition); a value set
  // over a root keeps its bar; smaller print carrying on an enlarged formula
  // stays on the line; limits after a tall "]"; table rules are no
  // determinant; the Symbol overline piece is `\bar`; a small figure or
  // letter printed on the baseline after a symbol is its subscript, and a
  // padding blank before a script is dropped (ΔH_sol, mol⁻¹, Cl⁻); a unit
  // letter a space after a number, or bracketed after a bracketed number, is
  // upright in maths; a line of working the row readers set half, with no
  // word, unit or chemical formula in it, is read whole as one formula.
  // (Euclid Math Two's U+F084 as ⩽ is page_text 35, with the script R.)
  // scheme_notation 18 (third check): a root or a vector's arrow the runs do
  // not show is set where its ink is (what it covers, printed once in the
  // plain text or told by its turn, becomes `\sqrt{…}` or
  // `\overrightarrow{…}` there; only a sign with no such place stays in the
  // end note, now worded in the plural properly); a root of the line's size
  // a whole line lower is the next answer of a list, no script; a raised
  // number before C or P is a count of selections with both its scripts,
  // never an isotope (the row is read by the band reader, also where it
  // stands clear of the print before); "_" and "^" placeholders; italic
  // letters tight after a formula's closing figure are its variables
  // ("2as"); a private font's pieces on a drawn arrow's level, and a private
  // code printed where a small picture is drawn, are that drawing's place in
  // the text; MT Extra's ⋯, …, product dot and ∼ are read in the band
  // reader; one path's level strokes are each a rule (a mean's bar and two
  // fraction bars in one path); bold capitals set together are a product.
  // scheme_notation 19: expressions printed side by side are formulas of
  // their own, with a space of text between. The white between them decides
  // (0.68 of the print's size; measured over 152 schemes, factors of one
  // formula reach 0.66 and separate ones start at 0.69), less between two
  // numbers, after "%" and before a condition ("k ≠ 9"), and an inner
  // table's upright rule always divides; not beside a sign, a comma or a
  // bracket that carries on ("[= …]", "(+ c)"). A row of plain numbers is
  // text. A power over a letter's subscript is no second row of a fraction;
  // small print on the line is a subscript only straight after a symbol; a
  // word's underline and a cell's or inner table's border are no fraction
  // bar; a short rule close over one letter is its bar (x̄); a root's own
  // overbar needs no room above it; |OP⃗|, and determinants and matrices
  // whose cells hold fractions and roots, are read whole; a picture may
  // reach into the cell's padding (`answer_figure`).
  // scheme_notation 20: a row whose reading shows fewer of its small letters
  // and figures as scripts than are printed ("H0" for H₀, the A and B of
  // μ_A = μ_B on a line of their own), and a row of two statements set apart
  // ("2lg x = lg 3   lg x = 2lg 3"), is read by the band reader. ∓, ± and ℝ
  // drawn as pictures are known by their shape, a dot drawn over a figure
  // marks a recurring decimal, and a picture takes the place of an unread
  // code too.
  // scheme_notation 21: a formula in smaller print on the line is no subscript
  // of the word before it, nor its letters of each other (scheme-blocks.js);
  // a sentence wrapped only for want of room in its column runs on.
  // A drawn root covers what its bar covers, its last power included; a minus
  // left of an integral sign, on its lower limit's row, is the limit's.
  // scheme_notation 22: function names stand apart in plain text ("ln A"); a
  // sentence also runs on into a line that holds a fraction; a root under
  // another's bar but below its foot is its own.
  scheme_notation: { version: 22, dependencies: ["scheme_layout", "written_notation"] },
  // Wording cues for part-level intent (written pipeline only).
  intent_cues: { version: 1, dependencies: ["written_notation"] },
  // Chart axes of written graphs (numeric or categorical) and number lines (native chart).
  // v8: dashed gridlines (layout.grid.dashed), 2D axis arrowheads
  // (layout.axes[key].arrows), digit groups with narrow spaces ("10 000").
  // v9: gridlines as heavy as the axes (the axes are the pair meeting at the
  // lower left corner when every other candidate is a full-length gridline);
  // a percentage of a named whole ("% of total") as a unit.
  // v10: an open V arrowhead outlined as a fill (rounded tip) is an axis arrowhead.
  // v11: category labels may be class intervals or bounds ("20.0–20.9", "≥ 30")
  // and set at a slant (measured by font size; layout records label_angle
  // and label_offset).
  // v12: one axis of a sketch (MCQ only) may print a scale confirmed by tick
  // marks when the other prints at most its origin "0".
  // v13: a sketch's scaled axis records its unlabelled tick marks on one lattice
  // of the labelled step (axis minor, layout.axes[key].minor_ticks).
  // v14: unlabelled tick marks on any scaled axis of a chart with no printed
  // grid, including a consistently shorter set (layout tick_pt, minor_tick_pt).
  // v15: an x axis crossing the plot at mid-height, among gridlines as heavy
  // as the axes: the level line through the "0" beside the y axis; the axis
  // stands in for the gridline it replaces when reading grid spacing.
  // Inside a plot framed by a closed box, that line is the x axis (not the
  // frame's bottom) when numeric labels stand just under it and none under
  // the frame.
  // Also v15: a horizontal bar chart printing no category names takes the
  // rows of the bar chart beside it on the page when its bars stand exactly
  // on them (chart-axes.js chartRows, onRows; kernel.js).
  // Also v15: an x scale whose separate labels do not fit alone may take runs
  // of tick labels set as one label ("0.5 1"), each number placed at the one
  // tick mark under its share of the run.
  // Also v15: a tick label may carry a plus sign touching its digits ("+2" is
  // 2, printed as given; "+ 2" stays unread). The mid-height x axis through
  // the "0" is matched within half the label's height, or within a quarter
  // when a fine grid as heavy as the axes leaves several lines within half.
  // v17: minus signs set apart by a thin space ("– 8"), gridlines one way only
  // (their other spacing is 0), and a plotted line running along an axis is not
  // taken for part of it. Labels with no marks are set by their zero on the
  // other axis; a wide minus no longer shifts a tick; "-1" near the crossing
  // goes to the axis its neighbours stand on.
  // v18: "ln y" and "x²" at an axis's end are its symbol; titles over several
  // lines beside the y axis, past an axis's end or with a unit in brackets,
  // as an amount of money ("earnings $") or "counts / s" are read whole.
  // v19: an x axis's end label set off its mark by a wide minus is a tick;
  // gridlines may stop at 85% of an axis that runs on to its arrow.
  // v20: axes that print only a few numbers besides their 0 (no `major`), or skip
  // some; the axes known by the most numbers when nothing else marks them; clock
  // times (`clock`) and degrees; blank lettered axes to sketch on (`empty`);
  // sketches with neither arrowheads nor a 0 when their quantities are known.
  // v21: a grid's dash patterns; heavy gridlines one way only stay that way.
  // v22: the far sides of a framed plot place the numbers printed at them; a
  // title over several lines beside the y axis need not be centred on it.
  // v23: names of guides under a sketch's x axis are no part of its title.
  // v24: "%" or "$m" alone as a y title, a title off the middle of the x axis,
  // bars' names with a number under each, upright gridlines between names; a
  // "Source:" line is no title.
  // v25: numbers and names where a sketch's guides or lines meet an axis are
  // places, not a scale; axis titles of two lines and past the axis's end.
  // v26: numbers naming the corners of a journey, a title past the x axis's end or
  // level with its numbers, and few numbers without a 0.
  // v27: a number of the scale printed on one line with the title's words.
  // v28: a bar's name of more than two lines; labels up to 2 pt off evenly placed tick
  // marks take those marks' places.
  // 29: a power set apart at the end of a title that runs up the page;
  // the sides of tall bars are no gridlines.
  // 30: gridlines of a middle weight keep their spacing and width.
  // 31: the grid's own extent, where the axes run on past it.
  // 32: the numbers of a scale stored as one piece of text are read one by one.
  // 33: gridlines drawn dash by dash or cell by cell, or under white dashes; gridlines
  // between the numbers of bars (`minor_at`); an axis carried on to its arrowhead by further strokes.
  // 34: a second y axis on the right, with its own numbers and title; class names set over
  // three lines; dividers between the names under the x axis.
  // 35: a last number off the steps at the end of the x axis, printed on with the one before it.
  // 36: names up the page in sets, places left out between them and a title under each;
  // tick marks at the names.
  // 37: the grid of a sketch, or of a graph with numbers on one axis only.
  // written_chart 38: x axes counted both ways from a 0 between their ends.
  // written_chart 39: an x axis with a number at each end alone, over a ruled grid.
  // written_chart 40: a grid ends where most of its lines do, its heavy and light lines share one spacing,
  // and numbers with no tick mark stand on their gridlines.
  // written_chart 41: axis numbers run together are split by the step; a bent line drawn dash by dash
  // is no axis; the one solid line over a dashed grid is plotted.
  // written_chart 42: a grid uneven one way is kept line by line; titles of several lines are read to
  // their end, and a money sign on a scale's top number.
  // written_chart 43: slanted names of unlike lengths, a scale printed again along the top, words
  // with an arrow to a place on an axis, a grid past an axis's end, a name's second line.
  // written_chart 44: two graphs whose lines share one path are read apart, two or three gridlines at an
  // axis's numbers are its grid, a y axis's short last piece belongs to it, a currency sign is a unit.
  // written_chart 45: a cross-section: a titled scale of heights, the other axis with only places on it.
  // written_chart 46: a title's unit in brackets on a line of its own.
  // written_chart 47: a sketch's place with a low letter (Y with F) is no part of the x title.
  // written_chart 48: short names set several to a line ("Jan Feb Mar") are categories; long bracketed titles as printed.
  // written_chart 49: years and other numbers under bars, or in the middle of a stretch between marks, are names;
  // years under months; slanted numbers; shares ("20%") up the y axis; gridlines in pieces, or upright only behind
  // lying bars; a lighter foot line under a heavy frame; level lines alone with no y axis printed (`undrawn`); times of day in one
  // row; a 0 and one number at a guide; names under a plot whose bars go below zero (`names_top`); "Station →" is no title;
  // names that begin again (Q1 to Q4 per year) in sets; several bars in one outline; long marks part the stretches;
  // a number line under a ruled grid (for a box plot).
  // written_chart 50: evenly spaced bars of which only some are named: the others have blank names.
  written_chart: { version: 50, dependencies: ["written_artwork"] },
  // Plotted points, lines, curves and bars read through those axes; keys; number-line marks.
  // v5: dashed construction lines and their caps are not lines; pieces of one
  // line join listed in either order; a round mark at an axis end is no arrowhead.
  // v6: capped vertical error bars on plotted points (`errors`); a dot filled
  // and outlined as two paths is one dot.
  // v7: values snap to a tenth of the step only when that is 1, 2 or 5 times
  // a power of ten (a step of 4 snaps to 0.1, not 0.4).
  // v7: square and upright triangle markers (a fill and an outline over each
  // other are one, keeping the fill); error bars on them and centred on the
  // tops of upright unstacked bars.
  // v8: a line starting or ending just beyond an axis (up to two of its widths)
  // is cut where it crosses the axis.
  // v9: a line or curve over a categorical axis that reaches across two or
  // more category centres and is not level is read, its points in category
  // positions there (`category_axis`).
  // v10: a sketch curve bending both ways is split at its steepest point into
  // two pieces when each bends one way clearly (sketchShape).
  // v11: a curve stroked with a regular dash pattern is a series (with its
  // caps; layout.series[key].dashed); a label just over a line's highest
  // point names it; a gentler inflection (under a fiftieth of the y axis)
  // splits when the curve's Bézier control polygon confirms it.
  // v12: a straight line stroked with a short regular dash or dot pattern is
  // a series (`dashed: true | "dotted"`) when it starts at another line's end
  // and runs on to a label naming a line; caps paired with lines nearest
  // first; labels stacked beside as many crowded line ends match in order.
  // v13: a round fill and outline of different paints over each other (one to
  // one, same box within 0.3 pt) are one dot keeping the fill (layout fill).
  // Also v13: error bars on horizontal unstacked bars (level, centred on the bar's
  // end); a cap may be a thin filled rectangle; a one-ink Black separation's
  // tint is ink (tint 1 black; read as white, and its paint inverted, before);
  // error-bar ends are read at a hundredth of the step (points and bars keep
  // a tenth); an end off by over a quarter of the point resolution, or with
  // no value, leaves its error bar unread.
  // Also v13: a Bézier is sampled at its turning points in y (each takes the
  // nearest inner sample's place), so a crest is read at its printed height;
  // short pieces standing across an axis in a line's own path are tick marks.
  // v14: line widths and dash patterns in page points, also for paths drawn
  // under a scaling matrix (a 1 pt line was kept as 21 to 33 pt).
  // v15: the printed position of every point and line or curve vertex
  // (layout.series[key].points), beside its rounded value.
  // v16: keys of points and lines name their series; words beside a marker name
  // that point; marks printed twice, diamonds, triangles outlined by a fill with
  // a hole, white halos round labels, error bars of any length.
  // v17: only round shapes are dots and circles (outlined letters were); crosses
  // and pluses printed as filled outlines are read.
  // v18: lines of several series drawn in one stroke are told apart, names
  // printed beside lines and a curve's own equation name them, and one or two
  // lettered dots on a line are read; so are letters at a straight line's corners.
  // v19: an axis named by a letter alone is named; an axis with a printed title
  // nobody read is `untitled_axis`, words left over are `unplaced_label`, and
  // a grid with nothing plotted is read whole (`empty`).
  // v20: a stroke half as long as the plot's diagonal is a line, not a pointer,
  // also when it runs on a little past the plot; a letter or digit beside a line
  // names it, as words with an arrow to each line do; a key's sample drawn over
  // by a fill of no height is read.
  // v21: shapes and shaded regions (`shapes`), named by their letters; lines
  // bounding a region, or heavier than the grid on axes named by letters, are
  // lines though they cross the whole plot; white strokes behind a minus are no ink.
  // v22: a histogram begun with one bar; equal bars centred on ticks stand for
  // single numbers (`at`, a bar chart); a key printed inside a bar chart's plot;
  // brackets for names under the axis; bars on the y axis are not shapes.
  // v23: numbers printed beside a figure but outside it are its scale when every
  // one reads as a tick; short ends of dashed gridlines are no marks; numbers in
  // a column past the plot are a second scale, not names. A written figure that
  // nothing else reads is tried as an MCQ graph (leftChart in mcq-chart.js).
  // v24: level and upright dashed lines from an axis to a point of the graph are
  // guides (`marks`), as on sketches, also along the plot's edges; the caps of
  // two dashed gridlines at a corner are part of them.
  // v25: a sketch's only strokes, as heavy as its axes, are lines, not leaders.
  // v26: sketch lines fanning out from one point stay apart, may run below the
  //      x axis (MR) or slope dashed from an axis; a scale takes its one missing
  //      number from the loose text.
  // v27: Lorenz diagrams: a dashed line from corner to corner, curves that share
  //      both ends, names with arrows ("line of perfect equality"), letters of
  //      close lines, areas between lines, and an angle at its arc.
  // v28: lines drawn in one stroke part where they meet on an axis or, on a
  // sketch, turn sharply back; upright sketch lines with a name at each top are
  // lines; the arc of a printed angle is a mark.
  // v29: years under groups of bars or stacked bars are names; parts of bars
  // thinner than 2 pt; a key over the chart; numbers printed on bars and points
  // are their values; dashed lines of several pieces; the line at 0; printed dashes
  // and the leaders of lines' names are kept.
  // v30: tints of black ink as a page shows them; a key's title set just outside
  // the figure is its own; open circles painted with paper say so.
  // v31: tinted areas of a sketch.
  // 32: a key's sample with its marker at both ends of the line, and grids printed in grey.
  // 33: bars hatched or dotted take their pattern as their paint, and the key its;
  // a bar left for the candidate to finish is a mark, without a value; the chart's
  // own title over the plot is a title; open markers of every shape painted with
  // paper say so, also over others; a grid of one weight in two greys keeps both.
  // 34: an error bar with no point is a mark, a key's samples keep their error bars,
  // triangles keep where they stand round their point, and no point is moved to
  // where a fitted curve happened to be sampled.
  // 35: a key the layout set apart as a small figure is its chart's, and an arrow from
  // words to a value on the x axis is a mark.
  // 36: a photo beside a graph is a figure of its own; a key's row names a line
  // drawn in pieces; a line drawn first in white is one; curves of many turns keep more points.
  // 37: periods named in a row over the graph, and a bar over a stretch of the x axis
  // with its name and arrow, are marks; numbers set apart that carry on a scale are its.
  // 38: one or two plotted crosses, named dots on coordinate grids, numbered points; lines
  // drawn dash by dash, told apart in keys by their dashes; asymptotes; names of several lines
  // in one label; letters in bars; a brace by a name; arrows down from words; bars in one stroke.
  // 39: a letter in brackets on its own line ends an axis title ("(y)").
  // 40: series read on the second y axis; points over named places; short end pieces of a
  // dashed curve; striped pictures as hatching (mupdf-evidence.js `hatch`); unfinished bars on a
  // scale of numbers; an arrow along the foot of the graph.
  // 41: a shaded area named by a tinted square in the key is a series; dots strung along a
  // line are its beads; a line of straight pieces, one a little bowed, is no curve; curved
  // outlines keep their corners when thinned.
  // 42: a y axis broken near its foot by a zigzag, with the number under it.
  // 43: a sketch whose printed grid is not read is not whole.
  // chart_series 45: words led to a place from outside the plot; the tip of a peak drawn in
  // dashes; dashed lines keep their gentle bends.
  // chart_series 46: stacked areas.
  // chart_series 47: names beside a line's end, key names over two lines, a loose "Key:" heading.
  // chart_series 48: dashed curves drawn in pieces, thin and patterned bars, lines of best fit, a plot's
  // far sides, words on the plot as notes, titles over it, and tight bends followed closely.
  // chart_series 49: parts of one stacked bar each with its pattern, crosses and dashed hatching,
  // key names under their swatches, titles of several lines, side arrows, two graphs in one figure.
  // chart_series 50: a heavy line that runs up to the origin from the left.
  // chart_series 51: a key's name runs on over a line set under it; a sketch's scale
  // printed on both sides.
  // chart_series 52: bars lying along a scale of numbers, bars up and down from 0,
  // a key beside its graph with its names loose, areas hatched with a picture.
  // chart_series 53: keys and titles the layout left loose, sketches' too; every second number of a scale;
  // a letter beside a dot names the dot.
  // chart_series 54: names of functions left loose at the ends of curves; a raised letter in a name is a power.
  // chart_series 55: touching bars drawn without the side they share, on sketches too (heights as axis fractions);
  // equations naming a sketch's lines; a right scale down the page, its axis and end mark in one stroke;
  // a line that changes weight; pattern lines as wide as printed.
  // chart_series 56: dots along a line over bars, its row in the bars' key; bars on the right axis in its values.
  // chart_series 57: a curve keeps the Béziers it was printed with (layout pieces), beside its points.
  // chart_series 58: a figure cut short takes the rest of its ruling, loose numbers of its scale and loose names;
  // a loose "Key" over its names; a break's teeth drawn one by one; values inside bars; a heavy level line over a grid;
  // a right-hand scale set as one block; letters naming areas; values at bars below zero; box plots, lying on a number line or upright over names.
  // chart_series 59: loose names over years the figure already has are its names.
  chart_series: { version: 59, dependencies: ["written_chart"] },
  // Directed graphs in written figures: flowcharts, food chains and webs, cycles; long gaps, text arrows.
  // MCQ figures share flow-graph.js through mcq_chart, so changes there bump mcq_chart too.
  // v5: a one-ink Black separation's tint is ink (shared white() of chart-series.js);
  // also the shared subpaths() samples a Bézier at its turning points in y.
  // v6: no graph where the names with a picture of their own are outnumbered
  // by the names without one and the pictures that are no node's (apparatus
  // with "heat" and an arrow under it; a food web of drawn organisms stays).
  flow_graph: { version: 6, dependencies: ["written_artwork"] },
  // E8: each of the 16 readers in drawing-readers.js now has a separate
  // geometry search budget. A skip is stored on the figure, not a failure.
  // Electrical circuits (netlist.electric), written and MCQ (circuit.js): figures
  // that are no chart and no flow graph; symbols as Cambridge prints them in 2024–2025.
  // v2: the layout keeps slanted strokes, light arrows and label leaders; a dashed line is no wire.
  // v3: transformers with two coils on a core; gaps left in a circuit to fill.
  // v4: the layout keeps the printed arrowheads, solid or open; titles and notes
  // of the whole figure; sliding contacts, a motor's line, symbols shown apart,
  // and the resistor with light leaving it, a wrong symbol papers offer.
  circuit_reading: { version: 5, dependencies: ["figure_capture"] },
  // Logic gates (netlist.logic), written and MCQ (logic.js): the distinctive
  // shapes of 0478 and 9618, read before a figure is tried as an electrical circuit.
  logic_reading: { version: 2, dependencies: ["figure_capture"] },
  // Venn diagrams (venn), written and MCQ (venn.js): sets, regions, contents and shading.
  // 2: the universal set's letter past the figure's edge is linked too.
  // 3: sets drawn as upright ellipses (`radius_y`).
  venn_reading: { version: 4, dependencies: ["figure_capture"] },
  // Probability trees (tree), written and MCQ (tree.js): outcomes, branches,
  // stages and the probability or blank on each branch.
  tree_reading: { version: 2, dependencies: ["figure_capture"] },
  // Displayed formulae (molecule), written and MCQ (molecule.js): atoms, bonds
  // and a SMILES string for each molecule.
  // Structures in the cells of a ruled table: its rules, headings and letters.
  // molecule_reading 3: structures either side of an arrow are a chemical
  // equation, a `reaction` object with the species of each side.
  // 4: CH₂OH groups and the R of a general formula.
  molecule_reading: { version: 5, dependencies: ["figure_capture"] },
  // Electron diagrams (electron_diagram), written and MCQ (electrons.js): the
  // electrons on each shell or beside each symbol, and those shared.
  // 2: atoms without a symbol, with their nucleus printed ("9p 9n") or drawn as
  // circles, and symbols off the middle of their shell.
  // 3: the answer space for a charge beside the brackets belongs to the diagram.
  electron_reading: { version: 4, dependencies: ["figure_capture"] },
  // Pedigrees (pedigree), written and MCQ (pedigree.js): individuals, couples,
  // their children and the key.
  // 2: the words of a key past the edge of the figure are linked too.
  // 3: hatching cut to its symbol, half filled symbols, a box round individuals.
  pedigree_reading: { version: 4, dependencies: ["figure_capture"] },
  // Ray diagrams (optics), written and MCQ (optics.js): surfaces, blocks and
  // lenses, rays and where they meet them, normals, angles and media.
  // 2: objects drawn as circles, graph paper, measured distances on one line,
  // dashed rays behind a mirror, mirrors by name, a ray along a surface, ranges.
  // 3: drawings in the cells of a ruled table, square corners drawn with three
  // sides, an image's arrow of any length, hatching painted as pictures, a
  // letter beside a dot; seismic waves are refused.
  // 4: graph paper keeps its heavier lines; the tall head of an object's arrow
  // is no prism.
  // 5: a surface hatched with a painted pattern is a mirror.
  // 6: the depth, spacing and slope of printed hatching, and what is printed in grey.
  // 7: two mirrors in a corner, dashed ways on from both sides of a point, the edge of a
  // filled block, letters on measured distances, lenses of two curves, hollow arrows; a lens
  // with its axis and object alone; figures the question's own words say are about light.
  // 8: the paint of a block or lens (grey glass), and which of its sides are drawn.
  // 9: a thin ray leaving where a heavier one arrives is a ray, no distance; a ray's
  // name on two lines below the figure is its label; an option's letter is none.
  // 10: budget repeated ray searches per figure, recording skips without limiting line count.
  optics_reading: { version: 11, dependencies: ["figure_capture"] },
  // Geometry figures (geometry) of mathematics papers (geometry-figure.js), in what no
  // other reader knows: points, straight lines, angles, equal and parallel
  // marks, printed sizes and distances. Names and sizes loose beside the figure
  // become its own.
  // v2: circles and the arcs of sectors; a distance's far end and head are kept;
  // an arc's angle where the corner stands off its centre; labels printed twice.
  // v3: solids (geometry-solids.js): rims, and cylinders, cones, frustums,
  // hemispheres, spheres, cuboids, prisms and pyramids by their edges.
  // v4: lines break where a size is printed over them.
  // v5: square grids (geometry-grid.js), their painted squares, and places on them.
  // v6: shapes with nothing printed on them, and how many sides they have.
  // v7: painted areas keep their colour, and dotted grids drawn from the bottom up stay dotted.
  // v8: solids in science papers, and the guide lines of a distance are its own.
  // v9: solids that hide the lines behind them (layout.covers), dotted curved rims,
  // and lines break only under a size printed on them.
  // v10: lines printed in fine dots are told from dashed ones (`dots`).
  geometry_reading: { version: 10, dependencies: ["figure_capture"] },
  // Force diagrams (forces), written and MCQ (forces.js): arrows on a box, a bar
  // with its pivot or one point, distances along a bar, angles between arrows.
  forces_reading: { version: 2, dependencies: ["figure_capture"] },
  // Magnetic and electric field diagrams (field), written and MCQ (fields.js):
  // magnets, plates, charges, wires end-on or through a card, field lines, compasses.
  // v2: what a body or a white stroke hides, names clear of lines, names printed beside the figure.
  field_reading: { version: 3, dependencies: ["figure_capture"] },
  // Wave diagrams (wave), written and MCQ (waves.js): wavefronts with barriers,
  // gaps and boundaries, and waves drawn as curves with their marked distances.
  // v2: boundaries hatched with a painted pattern, and barriers painted over the wavefronts.
  // v3: the depth and slope of printed hatching; a wave drawn in pieces has no doubled points.
  // v4: curves that close on themselves or run straight are no arcs (a figure with one never ended); curves
  // cut to a shape as they are painted keep only the part that shows.
  wave_reading: { version: 5, dependencies: ["figure_capture"] },
  // Pie charts (pie), written and MCQ (pie.js): sectors with their names, sizes
  // and shading, and circles to complete.
  // 2: also where the question does not say pie chart, when every sector is named.
  // 3: a circle in nearly equal parts is no pie.
  pie_reading: { version: 4, dependencies: ["figure_capture"] },
  // Paper chromatograms (chromatogram.js). 1: the paper, baseline, solvent front,
  // spots, scale and measured distances.
  chromatogram_reading: { version: 2, dependencies: ["figure_capture"] },
  // Boxes of text (panels.js): number lists, rules and worked lines in a ruled box,
  // and number cards. 1: the boxes, with the words of each.
  panel_reading: { version: 2, dependencies: ["figure_capture"] },
  // Particles and counters (particles), written and MCQ (particles.js): circles in boxes
  // or bags, counted by kind and by how they are joined.
  // 2: signs and symbols in the circles, and lattices told by their bonds.
  particles_reading: { version: 3, dependencies: ["figure_capture"] },
  // Stem-and-leaf diagrams (stem_leaf), written and MCQ (stem-leaf.js): rows of stems
  // and leaves as printed or left to fill, with their key.
  stem_leaf_reading: { version: 2, dependencies: ["figure_capture"] },
  // Population pyramids (chart kind "pyramid"), written and MCQ (pyramid.js):
  // ages, two sides of bars and their mirrored scale, keys, named age ranges.
  // A pyramid the layout cut into a male and a female figure is joined.
  pyramid_reading: { version: 1, dependencies: ["figure_capture"] },
  // written_artwork 12: a one-line title centred just above a figure is its label.
  // 13: a titled caption ("Figure 3: …") is no label; records.js links it as
  // the figure's caption.
  // 14: a chart's tick-label row may centre up to 1 pt past the figure's edges
  // (end labels centred on the axis ends); a "+2" counts towards the scale
  // down a chart's left edge, as "−2" does.
  // 15: printed tick boxes (empty ruled squares in a row or column, each beside
  // a line of text) are box answer spaces, not figures.
  // 16: rules painted as images inside a placed table are its ruling, not
  // figures (see mcq_layout 29).
  // 18: an image read with the text (an image-mask fraction bar, see
  // written_layout 54) is no figure.
  // 19: a probability tree's forks, printed apart, are one figure with its
  // outcomes, headings, blanks and the fractions on its branches (tree.js); a
  // stroke passing behind a fraction is not the fraction's bar.
  // 20: the outer letters of a displayed formula, at the ends of its bonds,
  // are the figure's (molecule.js atomText).
  // 21: an equation of displayed formulae is one figure, not one each side of
  // its arrow (molecule.js equationRow).
  // 22: a title of four lines beside a scale, its unit's line of up to six words.
  written_artwork: {
    version: 22,
    dependencies: ["written_notation", "figure_capture"],
  },
});
// Native-format validators (webui/native/validators.js). Host code, outside the
// component graph: a bump never invalidates extraction.
export const validators = Object.freeze({
  mhchem: { version: 1 },
  quantity: { version: 1 },
});
// Checks made on a finished extraction, outside the extraction graph: no
// semantic component depends on one, versions() does not list them, and adding
// or bumping one never invalidates or re-runs extraction. A check's result
// records its own snapshot (componentSnapshot of its pipeline) beside the run
// it read.
// maths_second_opinion (second-opinion.js, formula-regions.js, latex-compare.js,
// formula-reader.js): each printed formula that holds notation of three or more
// tokens, an unread symbol (U+FFFD) or formula pieces left as tiny blocks, read
// again whole from the page picture and compared with everything extracted from
// that place. A formula in pieces names every stretch it covers, for showing
// the second reading in the question (../second-reading.js).
export const checks = Object.freeze({
  maths_second_opinion: { version: 5, dependencies: ["mcq_notation", "written_notation"] },
});
const registry = { ...components, ...checks };
const pipelines = {
  second_opinion: ["maths_second_opinion"],
  mcq: ["mcq_notation", "mcq_artwork", "mcq_typography", "mcq_chart", "circuit_reading", "logic_reading", "venn_reading", "tree_reading", "molecule_reading", "electron_reading", "pedigree_reading", "optics_reading", "geometry_reading", "forces_reading", "field_reading", "wave_reading", "pie_reading", "panel_reading", "chromatogram_reading", "particles_reading", "stem_leaf_reading", "pyramid_reading"],
  written: ["written_artwork", "written_typography", "intent_cues", "written_chart", "chart_series", "flow_graph", "circuit_reading", "logic_reading", "venn_reading", "tree_reading", "molecule_reading", "electron_reading", "pedigree_reading", "optics_reading", "geometry_reading", "forces_reading", "field_reading", "wave_reading", "pie_reading", "panel_reading", "chromatogram_reading", "particles_reading", "stem_leaf_reading", "pyramid_reading"],
  // Capture only: not yet published, so verifiedPipeline still rejects it.
  scheme: ["scheme_layout", "scheme_notation"],
  // IB runs are published but not maintained yet (maintenance skips them).
  ib_mcq: ["ib_mcq_layout", "mcq_notation", "mcq_artwork", "mcq_typography", "mcq_chart", "circuit_reading", "logic_reading", "venn_reading", "tree_reading", "molecule_reading", "electron_reading", "pedigree_reading", "optics_reading", "geometry_reading", "forces_reading", "field_reading", "wave_reading", "pie_reading", "panel_reading", "chromatogram_reading", "particles_reading", "stem_leaf_reading", "pyramid_reading"],
  ib_scheme: ["ib_scheme_layout"],
  ib_markscheme: ["ib_markscheme_layout"],
  ib_maths_markscheme: ["ib_maths_markscheme_layout"],
  ib_text_markscheme: ["ib_maths_markscheme_layout", "ib_text_markscheme_layout"],
  // No IB wording cues yet, so intent_cues is not part of it.
  ib_written: ["ib_written_layout", "written_artwork", "written_typography", "written_chart", "chart_series", "circuit_reading", "logic_reading", "venn_reading", "tree_reading", "molecule_reading", "electron_reading", "pedigree_reading", "optics_reading", "geometry_reading", "forces_reading", "field_reading", "wave_reading", "pie_reading", "panel_reading", "chromatogram_reading", "particles_reading", "stem_leaf_reading", "pyramid_reading"],
  // Capture only: examiner reports are read, not stored.
  report: ["examiner_report_layout"],
};
export function componentSnapshot(pipeline) {
  if (!pipelines[pipeline])
    throw new Error("Unsupported JS extraction pipeline: " + pipeline);
  const snapshot = {},
    visiting = new Set();
  function visit(name) {
    if (visiting.has(name))
      throw new Error("Cyclic component dependency: " + name);
    if (snapshot[name]) return;
    const component = registry[name];
    if (
      !component ||
      !Number.isSafeInteger(component.version) ||
      component.version < 1
    )
      throw new Error("Invalid extraction component: " + name);
    visiting.add(name);
    for (const dependency of component.dependencies) visit(dependency);
    visiting.delete(name);
    snapshot[name] = {
      version: component.version,
      inputs: Object.fromEntries(
        component.dependencies.map((dependency) => [
          dependency,
          registry[dependency].version,
        ]),
      ),
    };
  }
  for (const name of pipelines[pipeline]) visit(name);
  return snapshot;
}
// Published routes and the registered pipeline each runs.
const routePipelines = { "cambridge/mcq": "mcq", "cambridge/written": "written", "ib/mcq": "ib_mcq", "ib/written": "ib_written" };
// The pipeline of a run by the current engine and evidence provider, whatever
// its component versions.
export function runPipeline(run, provider) {
  const config = JSON.parse(run.configuration_json);
  const pipeline = Object.hasOwn(routePipelines, config.resolved_path) ? routePipelines[config.resolved_path] : null;
  const current = versions();
  return pipeline && config.engine === current.engine && config.engine_revision === current.engine_revision &&
    config.evidence_provider === provider && run.importer_name === "whiskers-js-" + pipeline ? pipeline : null;
}
export function verifiedPipeline(run, provider) {
  const pipeline = runPipeline(run, provider);
  return pipeline && run.components_json === JSON.stringify(componentSnapshot(pipeline)) ? pipeline : null;
}

export function versions() {
  return {
    api_version: 1,
    engine: "whiskers-js",
    engine_revision: 1,
    components: Object.fromEntries(
      Object.entries(components).map(([name, value]) => [name, value.version]),
    ),
    dependencies: {
      "PDF.js": "6.5.438",
      "MuPDF.js": "1.28.6",
      "SQLite WASM": "3.55.0",
    },
  };
}
