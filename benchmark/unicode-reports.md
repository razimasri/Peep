# Unicode and symbol reports

Keep source identifiers and reported symptoms here for future regression checks.
Original papers and generated reviews stay in local ignored storage.

## Source encoding, meaning and rendering are separate

The original PDF can draw a glyph using its embedded subset and encoding even
when the extracted font has no usable Unicode mapping. In the earlier PyMuPDF
investigation, even a font with thousands of glyphs could return zero from
`has_glyph()` for ordinary Unicode characters. Reusing that subset as a
general Unicode font did not solve the problem. This is historical evidence,
not a Python dependency for Whiskers.

1. **Source:** retain the original reading in `source_text` when normalising,
   together with its font and glyph evidence. The provider's reading may be a
   private-use character or an ordinary letter; it is not necessarily the raw
   PDF character code or the intended text.
2. **Meaning:** consult [font-specific defaults](../webui/whiskers/unicode-defaults.js),
   [glyph names and identity](../webui/whiskers/glyph-identity.js) and
   [reviewed outlines](../webui/whiskers/glyph-outlines.js). Never replace a
   private-use code globally. Examples: Symbol U+F062 → β, U+F0B4 → ×,
   U+F02D → −; Wingdings U+F0FC → ✓; Wingdings2 U+F050 → ✓, U+F04F → ✗.
   A merged font may mix encodings; an anonymous subset may supply no useful
   code at all. See the [0654 tick and cross case](extraction-errors.md#wingdings-tick-and-cross-read-as-unknown-glyphs).
3. **Rendering:** these readings identify meaning, not the original drawing
   style. An independent Unicode fallback worked for maths. Check coverage
   for each required character rather than assuming one face covers everything.
   Preserve the printed evidence when meaning is unresolved.

The owner reports that a historical survey of **5,404 Cambridge PDFs** found
**130 distinct private-use codepoints**. The local `unicode_symbol_catalogue.csv`
and `unicode_symbol_catalogue.pdf` recorded font names, counts and representative
visual evidence. They were keyed by codepoint alone, not by (font, codepoint);
they are leads, not a complete mapping. The survey was not rerun here.

### Where the existing mappings live

Before adding a rule, distinguish missing knowledge from a failed lookup.
In the historical `python-final` tag, `importers/cambridge/unicode_map.py`
shipped 70 font/code replacements. All 70 gave identical results through
the current [registry](../webui/whiskers/unicode.js) with shipped defaults
(4 Wingdings, 4 Wingdings-Regular, 2 Wingdings2, 60 Symbol). This comparison
does not cover local annotations or prove the provider selected the right
font or code. [Glyph names](../webui/whiskers/glyph-names.js) and
[outline keys](../webui/whiskers/glyph-outlines.js) are separate lookups.

The old `unicode_registry.py` read observations from
`import/unicode_symbol_catalogue.csv` and `data/unicode/unicode_catalogue.csv`,
and confirmed overrides from `data/unicode/unicode_annotations.csv`.
The root CSV in commit `9e0d707` contained only a header and was deleted in
`87f7a6b`. It is not the populated survey. No populated copy was found in
the main checkout. Do not infer that the historical survey was empty.

## Exact outline reuse (December 2026, exploratory; not an approved precheck)

Across eight Cambridge syllabus/update and IB maths guide PDFs, none of 84
decoded embedded programs recurred between documents. Yet 2,307 of 2,639
used, non-empty program/glyph slots shared an exact Whiskers outline with
another document. Of 1,201 distinct used shapes, 45 had differing provider
readings, all involving private-use codes. Differences are not proven errors.

In 0654 P41 (s23, s24, w24, s25), successive papers added 235, 17, 5 and 3
new outline/reading pairs. P42 (s24, s25) added **429 and 64**: neither P42
shared any exact pair with P41. Both contained merged fonts. Sample different
production styles, not just subjects or years.

A frozen candidate core from those six papers contained 430 exact pairs seen
in at least two papers with one consistent reading, excluding whitespace,
private-use and replacement readings and disagreements with the checked
defaults or shipped outlines. On s24, w24 and s25 papers it covered these
**outlined ASCII letter and digit occurrences** (answer-line dots inflate
overall coverage):

| Held-out papers | Covered occurrences | Distinct pairs outside core, all outlined characters |
| --- | ---: | ---: |
| 0625 P41 | 26,003 / 27,928 | 254 / 508 |
| 0455 P21 | 19,720 / 19,788 | 28 / 166 |
| 0478 P21 | 20,434 / 24,473 | 503 / 758 |

Across the 15 papers, five shapes had competing readings (hyphen variants
or `3` versus ✓), none in the candidate core. Eight non-space occurrences
had no usable outline. Recurrence measures neither correctness nor speed.
Cache repeatable comparisons with their inputs and versions, not the first
meaning encountered. Only reviewed evidence should establish reusable
knowledge; import order and cache contents must not decide the reading.

## Encoding profiles (same 15 papers, report only)

Recognise predictable mappings before doing expensive comparisons. Do not
trust a font name or a range such as GIDs 1–200. Across regular, bold and
italic Arial, all 82,433 observed TrueType ASCII letter/digit occurrences
had GID = Unicode − 29. In simple CFF subsets, A had several GIDs even in
one paper. All 24,808 CFF letter/digit occurrences had MuPDF character ID
equal to Unicode in the Python measurement. The [JS provider](../webui/whiskers/mupdf-evidence.js)
gets GID and Unicode, not that separate ID.

An in-memory JS estimate counted non-space glyphs once per page and font
instance, approximating current selection (including the dominant-font
shortcut). Of 14,032 selected ASCII letter/digit checks across fonts, 5,243
had a single matching Arial dictionary and fit a candidate profile:
2,599 TrueType WinAnsi offset checks and 2,644 simple CFF checks where the
embedded program encoded the claimed character back to the drawn GID.
Another 2,453 Arial checks still had ambiguous dictionaries after comparing
advances. The CFF round trip can reflect the same evidence as decoding:
neither check proves the printed meaning.

Across fonts, an estimated 24,807 non-space reader/GID requests reduced to
7,039 distinct (document, dictionary, GID) keys. This measures repeated
work, not elapsed time. Reusing outline fingerprints within a document
could preserve [assignment lookups and invalidation](../schema/extraction-versioning.md)
without trusting more text. Do not cache a contextual decision by GID.

Limit any experiment to unambiguous, horizontal, single ASCII letters and
digits in ordinary Latin text. Exclude mixed or uncertain script contexts,
marks, ligatures, symbol or merged fonts, and ambiguous mappings. A Latin
code can conceal a symbol; retain existing recovery and confirmed readings.
These papers do not establish safety for other languages or scripts.

### Reading the CLI report

`node tools/whiskers.mjs font-profiles SOURCE.pdf` counts actual non-empty
fingerprints computed and reused per document, including merged-font maths
scans. The cache belongs to each font reader; assignments are still looked up
on every identification. The profile counts have a different denominator:
`asciiChecks` counts existing outline-only checks once per page, font instance
and GID with a single ASCII letter or digit reading. It excludes ordinary
the separate `dominant` group. Since glyphs 44 that group includes eligible
main-font slots checked against exact outlines. The numbering check alone
never supplies a replacement. `recognition` counts drawn occurrences of
corrections, disagreements and unresolved items separately from profile hits.

The report sets aside mixed or uncertain pages, merged fonts, ambiguous
dictionaries and unsupported profiles. For eligible Arial checks, a missing
outline or encoding is unavailable; a different GID is a mismatch; a matching
GID with a contrary reviewed reading is a conflict. A match is consistency,
not confirmation. Up to ten examples locate exceptions. `evidenceMs` includes
page evidence and diagnostics, not end-to-end import time or time saved.

The optional `--shortcut` experiment skips repeat identification only after
the same reader, GID and text passed the numerical check and the ordinary
lookup found a non-empty outline with no override. The assignment key is
checked again on reuse. `shortcuts` is a subset of matched checks, not extra
fingerprint hits. Normal extraction uses the fingerprint cache alone.

In the original experiment on 0654 s24 P41, 533 of 863 matching checks could skip repeat identification.
The dominant survey separately found 483 numerical matches, 389 ambiguous
and 36 excluded out of 908. On 0654 s25 P42 all 1,756 checks were excluded.
In four alternating, warmed P41 comparisons the profile shortcut did not
reliably beat fingerprint caching alone. Do not infer a speedup from counts.

## Zapf ticks and crosses misread as digits (glyphs 43)

These were Whiskers page-text errors, not just conflicting PDF codes.
The following are pre-fix observations, not approved catalogue entries.
Pages are one-based PDF pages.

- `6044a9b86f83d4242fc36a349bd1b7eb4d7ccc536604be08be0b3ddb8aac3db5`:
  ZapfDingbatsITC GID 22 reads as `3` in 0654 s23 P41 p21 (instruction and
  table), w24 P41 p12 and s25 P41 pp6,14. The identical outline reads as
  ✓ in 0654 s24 P41 pp3,11,23, including a table heading on p11.
- `14159edb4601592e8f5083ed8f6209ac9bebc9c8b4892fd203d07a0f8178e18d`:
  AllAndNone GID 138 reads as `3` in 0654 s25 P42 p13 (“Tick (3) two
  properties”) and p15 (six table cells and the key “3 = reaction”).
  The identical outline reads as
  ✓ in 0654 s24 P42 p21 (ZapfDingbatsITC GID 1) and 0478 w24 P21 p2
  (AllAndNone GID 113).

The existing [Zapf map](../webui/whiskers/glyph-names.js) knows a19 and
a24, but the TrueType subset lacks glyph names and the merged CFF carries
only CIDs. Codes 0x33 and 0x38 now nominate those names, never determine the
answer. Whiskers compares the drawing to the built-in Zapf reference and
ordinary digits before accepting a tick or heavy cross. The source stays
`3` or `8`; the reference reading is not a human assignment.
See [the error register](extraction-errors.md#zapf-ticks-and-crosses-read-as-digits).

## Shared reading decisions (glyphs 44)

Resolve before the page is returned. Source character and position remain
available for trace matching and replay. The semantic reading feeds drawn
text, table detection, formula regions and decoded spans. Consumers must not
reinterpret a digit from its surrounding words.

| Evidence | Decision | If uncertain |
| --- | --- | --- |
| Ordinary dominant face | Check used printable ASCII slots in ordinary runs against exact outlines, including library assignments. | Exclude slots also used in protected runs. Never infer a character from the Arial offset or round trip. |
| Other readable slots | Check the outline key; the library reading wins over the shipped reading for that key. Without a readable outline a scoped name assignment may apply. | Keep the font-normalised reading unless a supported correction or mismatch is established. |
| Undecodable or positioned marks, SymbolMT | Use scoped name assignments, supported maths names, Symbol order and named glyphs, then exact outline recovery. | Preserve existing blank, sibling, ligature, bidi and mark recovery. Do not apply Latin profiles to uncertain runs. |
| Competing dictionaries or slot readings | Use the existing advance and encoding evidence; report conflicting alternatives and their source positions. | Do not pick the first dictionary. Preserve the provider claim when the evidence cannot disprove it. |
| Verified reference mismatch | Use a supported candidate only with independent shape evidence, as for the Zapf cases above. | A proven mismatch without a name follows the unread-symbol path, not a guessed letter. |
| No programme evidence | Use applicable defaults and report missing evidence. | PDF.js has no equivalent embedded-outline identification. A missing shape is not proof of an error. |

Conflicts and corrections belong to the run. Only assignment lookups (including
misses), not distances or guessed meanings, feed selective maintenance. A
later assignment should reach older runs that consulted its key. Cache
geometry per reader, never the applicability of another page's context.

## Classify before asking for readings (glyphs 45)

On 0654 s25 P42, 1,930 unresolved occurrences (167 exact outlines) were all
in probable barcode runs. The 15 tick/cross corrections are separate.
The [classifier](../webui/whiskers/glyph-review.js) requires a regular row
of varied, unmapped rectangular bar shapes at the page edge or at a narrow
advance. A confirmed empty module may interrupt the row (pp8–9); a word
space, named character or isolated mark is not that evidence. Never infer
this from the font name: AllAndNone2 can also contain Arabic text.

The CLI reports probable barcode occurrences and distinct shapes separately
from remaining unknowns. The classification is local to a use, not a global
meaning or a deletion. Layout can associate remaining uses with question
blocks, table cells, figures and formula regions. Unplaced means no claim
was found, not that the symbol is unimportant. The debugger offers source
examples by assignment key and keeps probable barcodes available read-only.
No OCR, new reading or automatic assignment is involved.

### Controlled comparison: glyphs 42 to 45

Same original bytes and repository MuPDF, no library assignments, shortcut
off. Compared page characters by font, origin and box (in order at ties).
All 187,392 structured characters paired across 136 pages. The drawn view
separately contained 167,576 non-whitespace occurrences with positive GIDs,
12,902 distinct (page, font instance, GID) slots. These are different units.

| Original | Changed readings | Likely barcode occurrences / distinct outlines per paper |
| --- | --- | ---: |
| 0654 s23 P41 | 2 × 3 → ✓ | 0 |
| 0654 s25 P42 | 8 × 3 → ✓, 7 × 8 → ✘ | 1,930 / 167 |
| 0625 s17 P63 | None (including the previously recovered θ) | 0 |
| 0625 w24 P41 | None | 1,380 / 154 |
| 0455 s25 P21 | None | 0 |
| 0478 s24 P21 | None (including Wingdings) | 0 |
| 0478 w24 P21 | None | 1,100 / 149 |

Of 673 prior 3/8 readings, 656 stayed unchanged. Table detection now reads
the tick in the 0654 s23 p21 heading and six ticks and six crosses in the
s25 p15 grid. All 4,410 prior unresolved occurrences remain accounted for
as probable barcode components, not newly decoded text. No other page-text
changes were observed. This is a difference count, not independent truth:
it cannot measure missed errors shared by both versions or establish false
alarm rates. The sample lacks a confirmed unreadable body-text control.
No OCR, publication, display, timing or memory comparison in this step.

### Multilingual and storage follow-up

Both 12-page language papers retained identical page characters, origins and
decoded line readings from glyphs 42 to 45. No probable barcode was in the
body band of a non-cover page. Counts are occurrences, not distinct shapes.

| Original | Characters compared | Previously unresolved | Likely barcode | Still unresolved |
| --- | ---: | ---: | ---: | ---: |
| Arabic 8680 s25 P22 | 24,731 | 834 | 828 | 6 |
| Urdu 8686 s25 P2 | 22,088 | 1,337 | 823 | 514 |

Agreement does not establish that either version read the text correctly.
In particular the 514 remaining Urdu occurrences were not resolved by this work.

Standalone extraction of 0654 s23 P41 and s25 P42 succeeded with disposable
in-memory SQLite. The table cells read back into the display tree matched
the stored cells, including the P41 tick heading and all twelve P42 reaction
marks. P42's key retained source 3 and 8 separately from semantic ✓ and ✘.
This did not exercise browser rendering, assignment controls, live publication
or mark-scheme storage. Wider comparisons belong to E7; no OCR was used.

## Individual reports

| Reported (Bangkok time) | Source | Location | Report | Status |
| --- | --- | --- | --- | --- |
| 2026-12-14 | Cambridge IGCSE 0607, February/March 2024, paper 12; SHA-256 `518bac581fb31795538da19a6777ccc715d07538fb793a641d801281d7c14734` | Question 6, printed page 4 | Multiplication sign was extracted as `#`; the embedded MMBinary CFF glyph depicts multiplication. | Fixed by identifying the embedded glyph; awaiting user visual review. |
