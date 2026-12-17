# Question content and presentation

> **Python-era document.** Peep's only engine is now Whiskers in `webui/whiskers/` (registry: `webui/whiskers/versions.js`). Python file names and workflows below refer to the `python-final` tag. Where this conflicts with [AGENTS.md](../AGENTS.md) or the JS code, those win.

The question bank is the shared semantic representation. Importers populate
revisions, parts, choices and ordered content blocks. The older
`peep_objects.py` classes describe extracted page items, including their
geometry. The SQLite question model supports authored questions and questions
that span several source pages.

```mermaid
flowchart TD
    E[Source extraction] --> Q[Stored question revisions]
    E --> G[Source evidence and geometry]
    Q --> B[Shared block query]
    B --> D[Diagnostic visualisation]
    G --> D
    B --> P[Presentation content]
    P -.-> L[Future layout and styling]
    L -.-> O[Browser and document outputs]
```

[`question_content.py`](../question_content.py) defines the common SQL projection.
The PDF debugger adds its document and source-region joins to this projection.
Its native fonts, source lines and positions, colours, classification overlays,
MathText, and figure and table reconstruction stay in the diagnostic path.
The source-specific asset replay, clipping, and tonal SVG utilities stay with
source reconstruction. The presentation layer takes figure asset references
from the bank, including SVG where available.

## Presentation entry point

`read_question_revision(connection, revision_id)` in
[`presentation.py`](../presentation.py) reads one explicit revision into
plain Python mappings and lists. The caller selects the revision. Parts,
choices and blocks within each owner follow their stored order. The read uses
a savepoint for a consistent view and preserves the caller's transaction
and connection configuration.

```python
from presentation import read_question_revision

question = read_question_revision(connection, revision_id)
for part in question["parts"]:
    for block in part["blocks"]:
        print(block["kind"], block["runs"])
```

Text and LaTeX runs preserve their order. The reader slices math spans before
treating single stored prose line breaks as spaces. It keeps blank lines as
paragraph separators within a block. Invalid or overlapping offsets raise an
error with the block ID. Stored LaTeX passes through verbatim. Source fonts,
positioning and diagnostic math layout data remain in the bank for the debugger.

Tables expose the stored cell matrix and optional spanning headers. When
`header_rows` is present, it describes the headers in place of the first matrix
row, with explicit column indices, row spans and column spans. Recognized
legacy JSON and pipe-separated table records also expose cells. Explicit legacy
headers populate header metadata and recorded blank or response cells pass
through. A table with unstructured data keeps its text runs and any asset
reference. Figure components identify their local asset or linked label block.
The reader leaves linked labels and stored choices available to the caller,
which can decide how to present them alongside a table or illustration.

## Output boundaries

Inline typography stays separate from canonical plain text and LaTeX math.
Source spans may retain `style_ranges` with source-relative character offsets
when one merged PDF span contains different styles. Typography projects those
per-character styles through text normalisation into the existing styled runs;
the original span and ranges remain evidence. Consumers must not infer one font
or weight for an entire anonymous span from one inline fragment. Unknown weight
remains unknown: a range container does not establish missing glyph evidence.
Verified CFF outline fingerprints can supply per-glyph bold/regular evidence
even when anonymous source-span flags discard that distinction. The shared
catalogue is bundled for native and browser extraction; unknown outlines keep
their existing metadata. No installed reference font is needed at runtime.

Presentation consumers can use native document text or HTML, translate canonical
LaTeX into MathML, SVG or OMML, and build native tables from cells. Future consumers
own typography, wrapping, alignment, and pagination. Worksheet composition can
order questions before layout. PDF and editable DOCX are output formats alongside
the browser. The current foundation ends at ordered content and asset references.
It leaves cross-block paragraph reconstruction, asset composition, font and
math-engine selection, and output adapters for later work.

## Validation

The unit tests use an in-memory canonical database and synthetic content.
They cover revision selection, ordered choices and parts, mixed text and LaTeX,
SVG references, invalid spans, table variants, and transaction behavior.

```powershell
.\.venv\Scripts\python.exe -B -m unittest discover -s tests
```

Local validation read 994 revisions and accounted for all 300 table blocks
across 35 SQLite snapshots. The reader exposed structured cells for 276 blocks.
A local HTML probe displayed plain matrices, legacy headers and spanning headers
as native tables in Chrome. Pixel comparisons matched all 28 pages of the
diagnostic fixture with the default layers and with the overlay visible.
The source PDFs, snapshots and inspection output are local.

## Browser spatial composition

The presentation reader now exposes ordered block `regions` and component `region`
(document, zero-based page, PDF-point box), together with label block IDs. Linked
labels also expose `spatial_runs` retaining source line breaks. This is a projection
of existing evidence, not a new extraction behaviour or a provenance revision.
Saved SQLite previews query the same relationships. Older browser envelopes can
recover these fields from their canonical `records` without re-extracting or writing
back to the bank.

The HTML preview leaves sequential text and inline math runs in normal flow.
Structured tables use native cells and spanning headers, replacing the table's
flattened text and retained grid artwork. A single composition plan removes a
linked label from normal flow only when its owner can represent it: table labels
must match a cell inside the table; figure labels require valid matching source
regions and an available image type. Other labels remain in reading order. A figure with a single known source region uses a local
SVG viewport containing its retained artwork and HTML label runs. The artwork
already preserves vector/raster paint order; individual vector components must
not be stretched to their paint bounds or replayed a second time. Labels share
the viewport scale and follow their recorded component order above the artwork.
Page and document identity must match before composition. Figure ownership comes
from stored component links; the question itself is never fixed to a page-sized viewport.

Source glyph metrics are not fully present in the semantic projection. Label font
size starts from recorded source size where available and is fitted to recorded
bounds; exact source font/baseline fidelity remains separate presentation work. Unknown
or multi-page geometry retains the sequential fallback. Synthetic Chromium checks:
`python tools/test_question_layout.py` (Playwright and Chrome required).

When glyph origins match between the PDF readers, source spans retain the PDF
text matrix. Figure labels with a consistent horizontal-baseline shear or a
quarter-turn use that transform in their shared figure viewport, including skewed instrument scales.
Missing, conflicting or unsupported transformations retain the normal fallback.

Explicit LaTeX runs are typeset by `webui/math.js` using locally vendored KaTeX
0.16.22 with native MathML output. Inline formulas remain in the prose flow;
equation blocks use display math. Spatial figure labels use the same renderer and
fit the rendered notation to their recorded bounds. Source LaTeX is retained in
MathML annotations. Invalid or unsupported notation falls back to the stored text
with an explanatory tooltip, leaving the rest of the question usable. Prose is
never scanned for math delimiters. No extraction change or re-import is needed.

`webui/text-flow.js` lays out adjacent text and equation blocks using their stored
source rectangles. Same-height, horizontally separated blocks share a row;
substantial source gaps become local CSS grid tracks with baseline alignment.
Source indents and column offsets scale with text size and contract on narrow
screens. Descriptions wrap within their column, keeping their labels alongside.
Closely spaced fragments and consecutive source lines at the same left edge form
reflowing paragraphs; larger vertical gaps preserve paragraph boundaries.
Grouping stays within each part/choice and contiguous text run, and never crosses
a source page/document or missing geometry. Standalone equations retain display
math; equations sharing a source row remain inline. These are reversible display
decisions over existing evidence, not new extraction output or stored ownership.
The composition planner and shared geometry validation isolate missing,
multi-region and cross-page evidence; uncertain relationships keep sequential
content rather than suppressing it. Typography is applied as each block renders,
so repeated words and code lines retain their own styles and identity.
Repeated aligned rows share their column spacing even when the final row has fewer
items. Multi-line prose with embedded answer spaces reflows as paragraphs, while
standalone answer rows retain their source-aligned layout. Sentence punctuation
after a dotted leader is retained as text when separately printed.
When answer geometry is missing, a visible labelled answer space remains; boxed
answer shapes stay boxed in both inline and standalone layouts.

Canonical extraction retains original font names, flags, sizes, span bounds and
decoded text in each block's `source_spans` payload. Its `typography` payload maps
canonical text runs to bold, italic and generic serif, sans-serif or monospaced segments and records code-line
grouping. Independent MCQ/written typography components track this output and its
notation inputs. Presentation consumers use these saved records; previews never
reopen a PDF to reconstruct fonts. Legacy blocks without evidence stay unknown.
Runs also retain their source font name, including unknown faces, so a transition
between distinct fonts remains visible in the extracted evidence even when no
generic family can be assigned. Font names can be anonymous or merged and do not
guarantee that every change in the source is detectable.
Anonymous merged fonts may conceal style information despite retaining every
available source flag; no bold or code classification is invented for them.
When varied consecutive source glyphs have a consistently fixed advance, page
evidence records the measured pitch and sample count. Typography uses that
evidence to identify monospaced spans even for anonymous merged fonts, including
short neighbouring spans from the same font on the same line. Insufficient or
uneven advances do not establish a family. Source text and indentation remain
unchanged; fixed-width lines retain their breaks and scroll horizontally.
A change from the surrounding body face is useful context, but a different font
alone does not establish fixed pitch: headings and emphasis can also use another
face. Merged PDF fonts can conceal that change altogether, so glyph positioning
remains an independent source of evidence.

Adjacent retained figures and intervening text/operators with disjoint horizontal
rectangles on the same source row share a local grid. Column widths and gaps use
stored geometry; existing figure and label ownership stays intact. Unknown,
overlapping and cross-page geometry keeps its sequential fallback. Compact answer
labels (at most ten source line heights wide) keep their expressions and units
unbroken while the writing spans shrink with available width.
