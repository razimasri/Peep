# Question content and presentation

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
