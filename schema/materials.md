# Supporting materials and document relationships

Status: **proposal (M1, 22 December 2026).** There is no migration yet. This
contract is handed to M2–M6 in [roadmap/materials.md](../roadmap/materials.md).
Tables marked *new* are additive `CREATE TABLE`s that an existing bank gains
through `addMissingTables`. No existing column or `CHECK` changes.

## Principles

Four separate facts are recorded. None implies the next.

1. **Present.** These bytes exist (`local_file`) and were found at these
   paths or archive members (`document_occurrence`).
2. **Identified.** What the document claims to be: its role and placement,
   with the evidence and the identifier version that read it.
3. **Linked.** A reviewed relationship to a syllabus, series, paper,
   component, question, part or another document, with its own state.
4. **Understood.** Extracted content: pages, regions, text, tracks and time
   spans. This is optional and owned by the reader for that kind of file.

One mechanism serves every file type. Format-specific work is limited to
*evidence readers* (PDF cover, MP3 header, archive directory) and *viewers*
(PDF, media player, data preview). Identity, linking, review, visibility and
publication are shared.

## What exists today

Verified IB case studies and pre-released statements already have a
source-only path:

| Step | Where | Behaviour |
| --- | --- | --- |
| Identify | `whiskers/ib-identification.js` → `catalogue.js:178` | Printed type `pm` becomes `pre_release_material`, with the route reason "kept, not extracted". |
| Intake gate | `intake.js` `supportedMaterial` | Requires IB, `pre_release_material`, verified, a paper key and no container. |
| Publish | `library-storage.js` `publishMaterialIntake` → `keepSource` | Writes one identity per session it serves. The variant is `''`. |
| Store | `library-worker.js` `catalogueSource` | Writes `local_file`, `document`, `document_occurrence` and `document_identity`. It writes no `paper_document`, so the paper may arrive later. |
| Show | `app.js:1871` | Lists `kind = 'pre_release_material'` documents whose identity matches the question's paper in any time zone. |

The pattern is sound: **link by identity and resolve when reading**, so
arrival order does not matter. Its limits are what this proposal generalizes:

- The kind is hard-coded, and IB is the only board.
- It has no role, audience or review state. A `''` variant means "every time
  zone", but it also means "this paper has no variant".
- A second copy of the same bytes throws instead of adding an occurrence.
- It has no question-level links, document-to-document links or way to record
  a rejection.

Other relevant structures:

- `paper_resource` / `part_resource` are **extraction-derived** regions
  inside a question paper, such as sections. They belong to a revision's
  reconciliation, so external files must not be put there.
- `series_document` needs a `syllabus_edition` row, so it cannot hold a
  material that arrives first.
- `file_content` holds figure bytes only. Originals stay in `repository/`.
- Hosted `/api/file` serves byte ranges through the custom `X-Peep-Range`
  header, which a media element cannot send. Files over 16 MiB are streamed
  whole. The median MP3 is 29 MB and the largest is 129 MB, so playback needs
  its own route (see [Playback](#local-media-playback)).

## Corpus observations (filenames only, `import/`, 22 December 2026)

These are filename counts, not verified roles. Codes the Cambridge parser
does not yet recognize are marked †.

| Code | PDFs | Likely role (confirm from printed covers) |
| --- | --- | --- |
| `in` † | 3,242 | Insert / resource booklet, candidate |
| `ab` † | 1,380 | Answer booklet, candidate |
| `ir` (alias of `ci`) / `ci` | 606 / 591 | Confidential instructions, staff |
| `rp` † | 536 | Speaking materials such as role-play cards (to confirm) |
| `tn` † | 525 | Teacher notes, staff |
| `pm` / `pre` | 138 / 27 | Pre-release material |
| `ts` † | 50 | Listening transcript |
| `cs` † | 3 | Case study (to confirm) |
| `eq` | 10 | Erratum |

Other observations:

- **Non-PDF files:** 1,324 MP3s, 274 ZIPs, 29 CSVs and six MP4s, plus
  HTML/JS/CSS, fonts, and `.exe`, `.dll`, `.jar` and `.xul` files.
- **Shapes:**
  - `0547_s21_sf_11.mp3` has one recording per variant.
  - `0547_s15_su_1.mp3` uses an older code.
  - `Specimen Papers/Listening Tracks/164840-specimen-paper-4-audio-file.mp3`
    has a free-text name.
  - `9713_w16_sf_04/` is a folder of CSVs.
  - `9626_s17_sf_2/…Confidential Source Files…/Bee.mp4` is a confidential
    practical file.
  - `0478_s20_pm_21.zip` is a zipped pre-release.
  - `Geography_June_2014/TestViewer.exe` and a bundled runtime are executable
    debris.
  - `WhatsApp Video 2026-10-01….mp4` is personal, not exam material.
- **The `sf` code is overloaded.** It names listening audio in 0547 and
  practical data in 9713 and 9626. A code suggests a role; the media type and
  printed evidence decide it.
- **MP3 names (all 1,324, counted 22 December 2026).** P2 recognizes only the
  first shape. The others are evidence for `position` and for sharing across
  variants, both of which wait for `document_material`:

  | Shape | Files | Example |
  | --- | --- | --- |
  | `{syl}_{ser}{yy}_{sf\|su}_{cv}` (recognized) | 805 | `0510_m24_sf_22.mp3` |
  | IB language listening, session code plus language and level | 336 | `m242abswehliswetz0xxl.mp3` |
  | IB Group 6 `Track N` in a session's `audio/` folder | 82 | `…/November 2010…/Group 6 - The Arts/audio/Track 3.mp3` |
  | Free-text specimen | 55 | `665563-2025-specimen-audio-2.mp3` |
  | Component and variant split, role last (2018 only: 0511, 0520, 0530) | 14 | `0520_s18_1_3_sf.mp3` |
  | Variant plus track number | 5 | `0520_s14_su_11-2.mp3` |
  | Board's long name with variant | 3 | `0544 … June 2026 Supporting File 13.mp3` |
  | One recording for two variants | 1 | `0530_w15_su_12_13.mp3` |
  | Other (`jun2002.mp3`, copies, `IGCSE_French_Specimen.mp3`, …) | 23 | |

  `0520_s18_1_3_sf` is read as component 1, variant 3 (paper 13), going by its
  siblings `_1_1` and `_1_2`. This is not confirmed from a question paper.
  Recognizing it would change identification and bump `metadata`, which
  re-extracts every Cambridge paper, for 14 files. It waits for the next
  `metadata` change.

## Data model

### Reused unchanged

| Table | Use for materials |
| --- | --- |
| `local_file` | One row per distinct byte string. It holds the repository path, media type and size. Media and data files fit as they are. |
| `document` | One row per catalogued original. The **kind stays coarse**: `resource`, `pre_release_material`, `confidential_instructions`, `examiner_report`, `grade_threshold`, `erratum`, `syllabus`, `archive`, `administrative_notice`, `other`. Adding values would need a table rebuild, so the fine role goes in `document_material`. |
| `document_occurrence` | Every path and archive member where the bytes were seen. A duplicate adds an occurrence and never replaces the original name. |
| `document_identity` | What the document itself claims: its board, code, year, series, component, variant and language. It stays exact. Several rows are allowed, for example one per session. Existing readers and maintenance keep working. |
| `document_page`, `source_region` | Pages and regions of PDF materials (passages, figures, line spans for M4). |
| `document_import_batch/source` | Interpretations by AI or external readers ([AI document contract](ai-document/README.md)). |

### `document_material` (new): role, audience and identification

```sql
CREATE TABLE document_material (
    document_id INTEGER PRIMARY KEY REFERENCES document(id),
    role TEXT NOT NULL CHECK (length(role) > 0 AND role NOT GLOB '*[^a-z_]*'),
    audience TEXT NOT NULL CHECK (audience IN ('candidate', 'staff', 'reference', 'unknown')),
    restricted INTEGER NOT NULL DEFAULT 1 CHECK (restricted IN (0, 1)),
    version_kind TEXT NOT NULL DEFAULT 'original' CHECK (version_kind IN
        ('original', 'specimen', 'amended', 'translated', 'accessible', 'modified', 'unknown')),
    identifier TEXT NOT NULL,              -- e.g. 'whiskers-js/identification'
    identifier_version INTEGER NOT NULL,   -- component revision from versions.js
    catalogue_revision TEXT NOT NULL DEFAULT '',
    evidence_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(evidence_json)),
    review_state TEXT NOT NULL CHECK (review_state IN ('verified', 'approved')),
    reviewed_by TEXT,
    reviewed_at TEXT,
    CHECK (review_state <> 'approved' OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL))
) STRICT;
```

- **`role`** comes from one vocabulary in a registry module, not a `CHECK`.
  Roles include `insert`, `resource_booklet`, `answer_booklet`, `recording`,
  `recording_track`, `transcript`, `video`, `captions`, `case_study`,
  `pre_release`, `formula_booklet`, `data_booklet`, `source_text`,
  `practical_files`, `dataset`, `website_package`, `confidential_instructions`,
  `teacher_notes`, `speaking_materials`, `examiner_report`, `grade_thresholds`,
  `erratum`, `notice`, `syllabus` and `subject_guide`. A new role is a code
  change, not a migration.
- **`audience`** describes who uses the material in the examination. It is
  separate from `restricted`, the default for student views and exports.
  `restricted = 0` needs printed or reviewed evidence. A filename, folder or
  `unknown` audience keeps it at 1. For example, Cambridge confidential source
  files are `candidate` but stay `restricted = 1` until a teacher releases
  them. An examiner report is `reference`.
- Only `verified` (printed evidence read by a versioned identifier) and
  `approved` (a human decision) documents are published. Suggestions and
  ambiguous candidates stay in import review (see [intake](#intake-workflow)).
  They never become document rows.
- A version bump never rewrites `identifier_version`. That records who
  identified the material, as run provenance does.

**Legacy fallback:** an existing `pre_release_material` without a
`document_material` row is read as role `pre_release`, audience `candidate`,
`restricted = 1`, state `verified` (IB, printed). No backfill is needed.

### `material_link` (new): reviewed relationships

```sql
CREATE TABLE material_link (
    id INTEGER PRIMARY KEY,
    document_id INTEGER NOT NULL REFERENCES document(id),
    relation TEXT NOT NULL CHECK (relation IN
        ('serves', 'transcript_of', 'track_of', 'amends', 'comments_on', 'thresholds_for', 'supersedes')),
    scope TEXT NOT NULL CHECK (scope IN
        ('edition', 'series', 'component', 'paper', 'question', 'part', 'document')),
    -- Natural target key: the target need not be in the library yet.
    awarding_body TEXT NOT NULL DEFAULT '',
    syllabus_code TEXT NOT NULL DEFAULT '',
    first_year INTEGER,                    -- edition: year range; otherwise first = last = exam year
    last_year INTEGER,
    series_code TEXT NOT NULL DEFAULT '',
    component TEXT NOT NULL DEFAULT '',
    variant TEXT NOT NULL DEFAULT '',
    language TEXT NOT NULL DEFAULT '',
    target_sha256 TEXT,                    -- 'document' scope, and the paper original for question/part
    source_key TEXT,                       -- question/part: stable question address
    part_path TEXT,                        -- part
    position INTEGER CHECK (position >= 0),-- order among this target's materials of one role
    locator_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(locator_json)),
    state TEXT NOT NULL CHECK (state IN ('verified', 'approved', 'rejected', 'orphaned')),
    matcher TEXT NOT NULL,
    matcher_version INTEGER NOT NULL,
    evidence_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(evidence_json)),
    decided_by TEXT,
    decided_at TEXT,
    CHECK (state NOT IN ('approved', 'rejected') OR (decided_by IS NOT NULL AND decided_at IS NOT NULL)),
    CHECK (scope NOT IN ('question', 'part') OR (target_sha256 IS NOT NULL AND source_key IS NOT NULL)),
    CHECK (scope <> 'part' OR part_path IS NOT NULL),
    CHECK (scope <> 'document' OR target_sha256 IS NOT NULL)
) STRICT;
CREATE UNIQUE INDEX material_link_signature ON material_link (document_id, relation, scope,
    awarding_body, syllabus_code, ifnull(first_year, 0), ifnull(last_year, 0), series_code,
    component, variant, language, ifnull(target_sha256, ''), ifnull(source_key, ''), ifnull(part_path, ''));
CREATE INDEX material_link_target ON material_link (awarding_body, syllabus_code, first_year, series_code, component);
CREATE INDEX material_link_anchor ON material_link (target_sha256, source_key);
```

**Scope rules.** The `''` wildcard is not used:

| Scope | Matches |
| --- | --- |
| `edition` | Every series of a syllabus whose exam year falls within `first_year…last_year` (syllabus, formula booklet). |
| `series` | One board, code, year and series (report, thresholds, notice). |
| `component` | Every variant or time zone of one component in a series (IB case study, a recording shared by variants). |
| `paper` | One exact paper key including the variant (Cambridge insert `_in_12`). |
| `question` / `part` | A stable question address: paper original hash + `source_key` [+ `part_path`]. Survives re-extraction. |
| `document` | Another original by hash (a transcript of a recording; an erratum amending a paper). |

**`locator_json`** says where inside the material the linked content lies.
Each locator is typed and versioned: `{"type":"pages","v":1,"pages":[2,3]}`,
`{"type":"member","v":1,"path":"data/members.csv"}`,
`{"type":"time","v":1,"start_ms":…,"end_ms":…}` (M2) and
`{"type":"lines","v":1,…}` (M4 defines it). An empty locator means the whole
material.

**Rejected links are kept**, so the same signature is never suggested again.
An `approved` link outranks a later matcher result. If a question disappears
after re-extraction, its links become `orphaned` and are not deleted.

**Relation to `document_identity`.** A verified identity produces its
`serves` link automatically: `paper` scope when the printed key has a variant,
`component` scope when the material states that it serves every variant.
Identity says what is printed. The link says what it is used with and who
decided. Reads use `material_link`. For legacy documents without links they
fall back to `document_identity`, using today's IB rule.

### Media and packages (new, phase 2 and later)

```sql
-- Facts read from file headers by a versioned probe. No row means unknown.
CREATE TABLE media_probe (
    file_id INTEGER PRIMARY KEY REFERENCES local_file(id),
    container TEXT, codec TEXT,
    duration_ms INTEGER CHECK (duration_ms >= 0),
    channels INTEGER, sample_rate INTEGER,
    prober TEXT NOT NULL, prober_version INTEGER NOT NULL,
    evidence_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(evidence_json))
) STRICT;

-- Time spans only with evidence (printed script cue, human mark). Never fabricated.
CREATE TABLE media_segment (
    link_id INTEGER NOT NULL REFERENCES material_link(id),
    position INTEGER NOT NULL CHECK (position >= 0),
    start_ms INTEGER, end_ms INTEGER,
    label TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL CHECK (source IN ('printed_script', 'human', 'provider')),
    evidence_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(evidence_json)),
    CHECK (end_ms IS NULL OR start_ms IS NULL OR end_ms > start_ms),
    PRIMARY KEY (link_id, position)
) STRICT;
```

M3 owns the details of packages. A ZIP's membership already fits
`document_occurrence` (`container_document_id`, `member_path`). A loose folder
pack, such as `9713_w16_sf_04/` or a website, needs a grouping row:
`resource_package(id, role, label)` +
`resource_package_member(package_id, relative_path, document_id NULL, sha256, disposition)`.
A member's `disposition` is `catalogued`, `held`, `excluded_executable`,
`excluded_debris` or `duplicate`, so excluded members are recorded without
their bytes being copied.

### Relationship diagram

```mermaid
erDiagram
    local_file ||--o| document : "bytes (sha256)"
    local_file ||--o| media_probe : "header facts"
    document ||--o{ document_occurrence : "seen at path / in archive"
    document ||--o{ document_occurrence : "contains (container)"
    document ||--o{ document_identity : "printed claim"
    document ||--o| document_material : "role, audience, restricted"
    document ||--o{ material_link : "material"
    material_link ||--o{ media_segment : "time spans"
    material_link }o..o{ syllabus_edition : "edition scope (by key)"
    material_link }o..o{ paper_entry : "series/component/paper scope (by key)"
    material_link }o..o{ question : "question/part scope (paper hash + source_key)"
    material_link }o..o| document : "document scope (target_sha256)"
    paper ||--o{ paper_entry : ""
    paper ||--o{ paper_document : "question paper, scheme"
    resource_package ||--o{ resource_package_member : "relative paths"
```

Dotted lines are **key joins, not foreign keys**. This is what lets a material
arrive before its paper and stay linked when a paper is re-extracted.

## Decisions by question

1. **Identity, provenance and duplicates.**
   - A document's identity is its byte SHA-256. The same bytes again add a
     `document_occurrence` and remove the intake copy. The current
     `catalogueSource` rejection changes to an occurrence for materials.
   - The same filename with different bytes is never a duplicate. The
     repository path gets a short hash suffix on collision.
   - The same identity and role with different bytes (re-encode, amended
     print, second download) goes to review as "another version". The user
     picks `supersedes`, keeps both, or rejects. Nothing is replaced
     automatically.
   - Provenance (identifier, version, catalogue revision, evidence) is stored
     on `document_material` and `material_link`. It is never restamped.
2. **Relationship levels.** One `material_link` table covers edition, series,
   component, paper, question, part and document scope. The table above
   gives the scope rules.
3. **Shared resources.** One material carries several links: several
   identities or a `component`/`edition` scope. A different file with the
   same name is a different document.
4. **Materials before papers.** Links target natural keys. A verified material
   publishes at once and resolves when its paper arrives, as the IB material
   path already does. Question- and part-level links are suggested only once
   the paper's questions exist. The mark-scheme waiting rule is unchanged.
5. **Ambiguity and review.** Several plausible targets, filename-only
   evidence, conflicting printed and filename claims, or another version are
   all review items in the shared import review. They stay in `import/` with
   no recorded failure. Approval publishes with `approved` and records who
   decided and when. A rejection made after publication is kept as a
   `rejected` link.
6. **Playback.** See [Local media playback](#local-media-playback).
7. **Storage.** Original bytes live in `repository/`. Metadata, evidence,
   links, probes, segments and review states live in SQLite. No BLOBs and no
   JSON manifests are stored beside the database.
8. **Teacher-only versus student-visible.** `audience` and `restricted` fail
   closed. Student views and exports include only `restricted = 0` unless a
   teacher opts in. The question materials panel labels staff material.
9. **Archives and executables.** The importer takes recognised papers and
   recordings out of an archive (`webui/open-archives.js`); the rest stays held until M3's archive review
   exists. Peep never runs binaries, macros or scripts. It never serves
   HTML, SVG or JS from a material on Peep's origin, and never renders office
   macros. Executables and runtime folders are listed as excluded, not copied.
10. **Compatibility.** Only new tables and indexes are added. No `CHECK`,
    column or primary key changes. Legacy IB material reads through the
    fallback. Banks without the new tables keep working read-only.

## Intake workflow

```
discover ─► sniff type (extension + magic bytes, bounded) ─► hash
   │
   ├─ executable / runtime debris ─────────────► excluded (listed, never copied)
   ├─ archive ─────────────────────────────────► held (until archive review, M3)
   └─ document / media / data
        │
        ▼
     evidence readers ─► identify (role, key, audience, version_kind)
        │                    printed cover · strict board filename · catalogue map · folder hint
        ▼
     resolve targets against natural keys (the paper need not exist)
        │
        ├─ printed evidence, one target ─────────► publish (verified)
        ├─ strict filename, no conflict, no print ► "Ready to confirm" group ─► batch confirm ─► publish (approved)
        ├─ several targets / conflict / version ─► review item (held in import/)
        ├─ role unknown (e.g. a personal video) ─► "Not recognised" (held; user may ignore)
        └─ unreadable / unsupported ─────────────► own status, not a failure
```

- **Same publication path.** Generalize `catalogueSource` and `keepSource`:
  one transaction that writes `local_file`, `document`, an occurrence, its
  identity, `document_material` and `material_link` rows. Publication stays
  serialized, and duplicates are checked again against the current library.
  The intake copy is removed only after the commit is verified.
- **Batch confirmation** is a review action, not an import confirmation.
  Verified items keep streaming. One confirmation approves every item in the
  group, and each resulting link records the rule, its version and the person
  who confirmed it. This keeps 1,324 recordings practical without letting a
  mismatched recording attach silently.
- **Activity** shows held, unmatched and excluded counts. The catalogue view
  shows "materials waiting for their paper" from links whose key matches no
  `paper_entry`.

### Both arrival orders: Cambridge insert `0538_s24_in_01.pdf`

1. **Paper first.** Intake reads the insert cover: board, code `0538`, `s24`,
   component 1, variant per the printed code, insert marker. The identity
   gets a `serves` link with `paper` scope, state `verified`. The materials
   panel of every question of that paper lists it at once.
2. **Insert first.** The same rows are written. The catalogue shows one
   material waiting. When the paper publishes, the key join resolves it.
   Nothing is rewritten. A later re-extraction of the paper leaves the link
   alone.
3. **Ambiguous.** The cover lacks the insert marker, or the filename variant
   conflicts with the printed one. It goes to review and is not published.
   An insert must never be classified as a question paper because it carries
   a paper cover.

## Local media playback

| | Web | Hosted |
| --- | --- | --- |
| Source | `repository/` handle → `getFile()` (disk-backed, not read into memory) → `URL.createObjectURL`, revoked when the panel closes. | A new read-only `GET /api/media?path=repository/…` with standard `Range` (206 / 416, `Accept-Ranges: bytes`). The browser's Basic auth for the origin applies to `<audio>` requests automatically. |
| Seeking | Native on File-backed blobs. | Native through ranges. It does not touch the SQLite range reader or its locks. |
| Integrity | `file.size` must equal `byte_count`. A full re-hash runs on demand ("Verify original"), not on every play. | The response carries the size, which the client compares with `byte_count`. |
| Safety | Only `audio/*`, `video/*` and `text/vtt` from a fixed extension map are played inline. | The same allowlist, plus `nosniff` and `Content-Security-Policy: sandbox`. Other types are sent as attachments. No symlinks (`O_NOFOLLOW`), and paths stay inside `repository/`. |
| Unsupported codec | If `canPlayType` fails, offer "Download original". | Same. |

The Hosted endpoint is a small new route. It is not a change to shared storage
infrastructure. Land it with the L3 owner's agreement.

## Coordination with the database scalability thread (L1)

These are proposed interfaces only. This proposal changes no shared storage
code.

- **Schema:** additive tables and indexes, created through `addMissingTables`.
  The page reader and writer are untouched. It also asks for one index, named
  here `document_identity_key`, on `document_identity(awarding_body,
  syllabus_code, exam_year, series_code, component)`. Today a key lookup
  scans the table.
- **Reads:** a worker query that runs only when the materials panel opens,
  `materialsFor(paperKeys, { includeRestricted })`. It returns `[{ sha256,
  path, media_type, role, audience, restricted, scope, relation, position,
  locator, state }]`. Materials are not added to the open-time question
  listing.
- **Question for L1:** about 5,000 material documents would join the
  documents list that the shell loads when a library opens. Should that list
  exclude `document_material` rows and carry only counts?
- **Writes:** one transaction per material through the existing guarded
  publication path, with `listing.append({ documents: [id] })` unchanged.

## Phased plan

| Phase | Scope | Schema | Done when |
| --- | --- | --- | --- |
| **P1 · Inserts (smallest useful)** | Cambridge `in` (3,242 PDFs): parser role code, cover check for the insert marker, intake gate generalized from IB material, publish, show in the question materials panel. IB material read through the same panel code with the legacy fallback. Identification component bump in `versions.js`. | `document_material`, plus `material_link` with `serves` at `paper`/`component` scope only | Both arrival orders work. An insert is never extracted as a question paper. Duplicate bytes add an occurrence. An insert whose printed and filename claims conflict is held. |
| **P2 · Audio (M2)** | MP3 recordings (`sf`/`su` per variant, free-text specimen tracks): magic-byte sniff, versioned MP3 header probe (duration only when frame data allows), "Ready to confirm" batch review, `position` for multi-track sets, Web object URL and Hosted Range player in the materials panel, `ts` transcripts as `transcript_of` links. | `media_probe`; `media_segment` table created but written only from printed script cues or a human | One listening paper plays and seeks in Web and Hosted. A recording for the wrong variant is held. A missing track shows as missing. An unsupported codec offers the original. |
| P3 · Staff materials and audience | `ci`/`ir`, `tn`, `rp`, confidential source files; student-view and export filtering on `restricted`. Reports, thresholds and errata catalogued at `series` scope (content stays with M5/M6). Errata link by `amends`. | none | Restricted materials never appear in a student export by default. |
| P4 · Packages and archives (M3) | Archive review, member hashes, folder packs, exclusion of executables, data previews without script execution. | `resource_package`, `resource_package_member` | A practical pack is catalogued with excluded members listed. Nothing runs. |
| P5 · Fine scope | Question- and part-level links, source-text line locators (M4), video and captions, syllabus and formula booklets at `edition` scope. | none beyond the above | Links survive re-extraction or become `orphaned`. |

## P1 cover check (22 December 2026, eight files read)

| File | Printed code | Insert evidence | Today's identification |
| --- | --- | --- | --- |
| `0538_s24_in_01` | `0538/01` | `INSERT` heading, barcode `-I` | `other` |
| `0460_m22_in_42` | `0460/42` | `INSERT` heading, barcode `-I` | `other` |
| `0460_s04_in_1` | `0460/01` | `INSERT` heading | `other` |
| `9702_s06_in_3` | `9702/03` | `INSERT` heading | `other` |
| `8987_w12_in_11` | `8987/11` | `INSTRUCTIONS (Resource Booklet)` | `other` |
| `0500_w19_in_11`, `_in_33` | `0500/11`, `0500/33` | `READING BOOKLET INSERT`, barcode `-I` | **`question_paper`** (unverified) |
| `9708_m21_in_22` | `9708/22` | none. It is the question paper (instructions, "Answer two questions"). The series has no `qp` file. | `question_paper` (unverified) |

- **No `IN` in the code.** The printed code is the paper's own
  `syllabus/component+variant`. The insert evidence is a capitalized heading
  line: `INSERT`, `… INSERT`, `RESOURCE BOOKLET` or
  `INSTRUCTIONS (Resource Booklet)`. On 2019 and later covers it is also the
  barcode suffix `-I`.
- **Gap in the guard.** The insert guard in `parseFirstPage`
  (`identification.js:131`) does not match `READING BOOKLET INSERT`, so those
  covers fell through to `qp`. They stayed unverified, so nothing was
  imported. **Fixed in metadata 7:** printed type `in` → kind `resource`, and
  the filename role `in` is parsed. Seven of the eight now verify with their
  paper key. `9708_m21_in_22` stays unverified because the filename and cover
  types disagree.
- **Intake keeps verified inserts** through the IB material path, using
  existing tables only. It writes `document` kind `resource` (with the printed
  type `in` in `metadata_json`), an occurrence, and one `document_identity`
  per printed syllabus with the exact variant. It writes no `paper_document`.
  The materials panel shows an insert for the exact paper key.
  `document_material` and `material_link` are deferred until audience
  filtering or audio needs them, so P1 has no schema change. Known limit: a
  second insert with different bytes at the same repository path is refused
  rather than given a hash suffix.
- **P1 rule.** Print decides the role:
  - The insert evidence above gives role `insert`, at paper scope, from the
    printed code and session.
  - The `_in_` filename code is only a hint.
  - If the filename says `in` but the cover shows question-paper evidence and
    no insert heading (as in `9708_m21_in_22`), it is a conflict and goes to
    review. It must not become an insert, nor be imported silently as a
    question paper under an insert filename.

## P2 audio: first listening set (0510 March 2024, paper 22)

The set is `0510_m24_qp_22.pdf` (verified question paper),
`0510_m24_qr_22.pdf` (cover headed `TRANSCRIPT`) and `0510_m24_sf_22.mp3`
(129 MB, no ID3 tag, LAME `Info` header).

**Corpus:** filename patterns only, not verified roles.
- 805 of 1,324 MP3s follow `code_series_sf|su_componentvariant`.
- Some names cover two variants (`0530_w15_su_12_13`) or one track of several
  (`0525_s14_su_11-3`). Older names are free text (`jun2002.mp3`), and IB
  uses its own codes. These stay unmatched for review.
- Transcripts are `qr` (about 500 PDFs), or `ts` in older series.

**Step 1 (done, metadata 8 and media_probe 1):**
- **Transcripts** are verified from the printed `TRANSCRIPT` heading and
  kept like inserts, through the same path and exact paper key.
- **Recordings** are read by `whiskers/media.js`, which parses the MPEG
  Layer III frame header and reads the frame count from a
  Xing/Info/VBRI header. With no such header the duration is null; it is never
  estimated from the bitrate. A strict filename gives the claimed paper key,
  but the recording stays **unverified**, with evidence `filename`. Other
  names claim nothing.
- `0510_m24_sf_22.mp3` claims `["Cambridge","0510",2024,"m","2","2"]`, the
  verified paper's key. Its duration is 3,230,929 ms, mono, 44.1 kHz.

**Remaining steps:**
1. **Confirm recordings (done).** The import review has a "Recordings to
   confirm" group showing each recording's claimed paper and duration, with
   **Confirm** and **Confirm all**.
   - The confirmation is saved with the file's intake check, and the
     recording is then kept through the material path. It is stored as
     `audio/mpeg` at `…/0510_m24_sf_22.mp3`, linked to that exact paper key,
     with `metadata_json.media` (probe facts and revision) and
     `metadata_json.confirmation` (`evidence: "filename"`,
     `by: "library user"`, `at`).
   - Two recordings in the import folder claiming one paper key with
     different bytes are rivals. Neither is offered; both need attention.
   - A second recording for a paper already in the library is refused at the
     repository path.
2. **Play (done).** The materials panel shows an `<audio>` player for each
   recording kept for the question's exact paper.
   - **Web:** plays a File-backed object URL from `repository/`. It checks the
     size against `byte_count` and releases the URL when the panel is drawn
     again.
   - **Hosted:** plays from `GET /api/media` (`tools/hosted/server.mjs`).
     - Reads are single-range (206 or 416) on `.mp3` files under a
       `repository/` folder, opened with `O_NOFOLLOW`.
     - The response carries `nosniff` and `Content-Security-Policy: sandbox`.
     - `<audio>` cannot send Peep's headers, so the browser-set
       `Sec-Fetch-Site: same-origin` replaces the custom-header CSRF guard.
       The client and namespace come in the query, and the session ownership
       check still applies.
   - If `canPlayType` fails or playback errors, the panel points to "Open
     resource", which saves the original.
   - Not yet done: a size check in Hosted, labelling the source as "Recording"
     rather than "Resource", and the PDF-style name link in the import review.

3. **Confirm by listening (Hosted, done 26 December 2026).** A recording whose opening
   clearly matches its paper's printed transcript is confirmed without a person:
   `confirmation` then has `evidence: "opening matched to transcript"`, `by: "Peep"`, `at`
   and `heard` (engine, model, rules version, transcript hash, score, best other transcript and
   its score, papers with the same words, and the words heard). A recording its transcript
   does not settle can match by its question paper and mark scheme instead: `evidence` is
   `"recording matched to question paper and mark scheme"` and `heard.papers` has the score, the next
   best paper, and the name and hash of each file compared. See
   [M7](../roadmap/materials.md#confirm-a-recording-by-its-opening).

**Scratch-library test (22 December 2026).** This was headless Chromium
156 against copies of `0510_m23_{qp,qr}_42.pdf` and `0510_m23_sf_42.mp3`;
the live library was only read.

- **Web:** OPFS stood in for the folder picker, on committed code with the
  packaged schema rebuilt. The recording was listed to confirm ("49:45"),
  **Confirm** saved it as `audio/mpeg` linked to the exact paper key, and the
  intake copy was removed. The Source box plays it from a `blob:` URL:
  duration 2,985.1 s (the probe said 2,985,143 ms); it plays, seeks to the
  last 30 s and back to 10:00.
- **Hosted:** the same library was opened in the viewer. It plays from
  `/api/media` with the browser's cached login; seeking issued 206 ranges near
  the end and the middle. `curl` checks: full read 200; ranges 206 with
  matching bytes; suffix ranges; 416 past the end; 403 for cross-site, for no
  fetch metadata, outside `repository/` and for non-MP3; 409 for a wrong
  namespace; 401 without the password.
- **Found and fixed:** pdf.js joins `TRANSCRIPT` with the duration line, so
  browsers never verified a transcript. The heading now matches at the start
  of a line (metadata 9); the Hosted importer then kept `0510_m24_qr_22`.
- **Hosted confirmation (added after the test):** the importer reports up to
  200 waiting recordings (`path`, `sha256`, message) with its state. The
  viewer lists them in the import dialog and posts `{action:"confirm",
  recordings:[{path, sha256}]}` to `/api/jobs`. The server validates the
  list, stamps the time and relays it with the importer's next report. The
  importer confirms only a waiting recording with the same path and bytes.
  Checked on `0510_m24_sf_22.mp3`: saved as `audio/mpeg`, 3,230,929 ms,
  `confirmation.at` from the server.
- **Open:**
  - (Done) Activity lists waiting recordings under Issues, with **Confirm**
    and **Review**, in Hosted and in Web.
  - A confirmation was lost once after switching libraries within one page
    session. Not reproduced. One cause was found and fixed: a rescan rebuilt
    the review, so a confirmation survived only in browser storage. It now
    carries over from the previous review item with the same bytes.
  - `0510_m24_qp_22` fails extraction ("No multiple-choice questions found").
  - A stale `webui/runtime/whiskers/schema.sql` (made before the language
    columns) makes Web refuse question papers as a "legacy bank schema";
    `node tools/build_whiskers.mjs` fixes it.

**Acceptance:**
- `0510_m24` paper 22 shows its transcript and plays and seeks in Web and
  Hosted.
- `sf_22` never attaches to paper 12.
- `0530_w15_su_12_13` stays held.
- A paper without a recording shows none; a missing recording is a coverage
  gap, not an error.
- A recording kept before its paper appears when the paper is imported.

## Not checked

- Only eight insert covers were read, and they lean towards older papers and
  languages. Covers dated before 2004 and science practical inserts are
  unsampled.
- The meanings of `rp`, `ab`, `cs` and `su` come from names only.
- MP3 internals were read only by the P2 probe (ID3v2 skip, frame header,
  Xing/Info/VBRI count) on the few files listed above; no survey of the
  corpus's encoders.
- No archive was opened and no file was executed.
