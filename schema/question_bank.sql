-- Draft schema. Run with foreign key enforcement enabled on every connection.
PRAGMA foreign_keys = ON;

CREATE TABLE local_file (
    id INTEGER PRIMARY KEY,
    sha256 TEXT NOT NULL UNIQUE CHECK (length(sha256) = 64 AND sha256 NOT GLOB '*[^0-9a-f]*'),
    relative_path TEXT NOT NULL UNIQUE CHECK (
        length(relative_path) > 0 AND substr(relative_path, 1, 1) <> '/' AND
        instr(relative_path, char(92)) = 0 AND instr(relative_path, ':') = 0 AND
        instr('/' || relative_path || '/', '/../') = 0 AND
        instr('/' || relative_path || '/', '/./') = 0
    ),
    media_type TEXT NOT NULL,
    byte_count INTEGER NOT NULL CHECK (byte_count >= 0)
) STRICT;

CREATE TABLE file_content (
    file_id INTEGER PRIMARY KEY REFERENCES local_file(id),
    content BLOB NOT NULL
) STRICT;

CREATE TABLE document (
    id INTEGER PRIMARY KEY,
    file_id INTEGER NOT NULL UNIQUE REFERENCES local_file(id),
    kind TEXT NOT NULL CHECK (kind IN (
        'question_paper', 'mark_scheme', 'examiner_report', 'grade_threshold',
        'confidential_instructions', 'erratum', 'syllabus', 'other',
        'pre_release_material', 'administrative_notice', 'archive', 'resource'
    )),
    original_filename TEXT NOT NULL,
    metadata_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(metadata_json))
) STRICT;

CREATE TABLE whiskers_job (
        document_id INTEGER PRIMARY KEY REFERENCES document(id),
        signature TEXT NOT NULL,
        state TEXT NOT NULL CHECK(state IN ('running','failed','succeeded')),
        attempts INTEGER NOT NULL,
        message TEXT NOT NULL DEFAULT ''
    ) STRICT;

-- Byte identity is unique in document; locations and container membership are
-- repeatable evidence. Never overwrite the original name on a duplicate import.
CREATE TABLE document_occurrence (
    id INTEGER PRIMARY KEY,
    document_id INTEGER NOT NULL REFERENCES document(id),
    original_filename TEXT NOT NULL,
    source_path TEXT NOT NULL,
    container_document_id INTEGER REFERENCES document(id),
    member_path TEXT NOT NULL DEFAULT '',
    identification_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(identification_json)),
    CHECK (container_document_id IS NULL OR container_document_id <> document_id),
    CHECK ((container_document_id IS NULL AND member_path = '') OR
           (container_document_id IS NOT NULL AND member_path <> ''))
) STRICT;

CREATE UNIQUE INDEX document_occurrence_location ON document_occurrence
    (document_id, source_path, ifnull(container_document_id, 0), member_path, original_filename);

-- Validated identities relate source-only resources without claiming that any
-- paper, syllabus edition or extracted question has been created.
-- language is '' for the original paper and the ISO 639-1 code of an IB
-- translation ('de', 'es', 'fr'): a translated paper is a sibling of its original.
CREATE TABLE document_identity (
    document_id INTEGER NOT NULL REFERENCES document(id),
    awarding_body TEXT NOT NULL,
    syllabus_code TEXT NOT NULL,
    exam_year INTEGER NOT NULL,
    series_code TEXT NOT NULL,
    component TEXT NOT NULL DEFAULT '',
    variant TEXT NOT NULL DEFAULT '',
    language TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (document_id, awarding_body, syllabus_code, exam_year, series_code, component, variant, language)
) STRICT;

CREATE TABLE document_page (
    document_id INTEGER NOT NULL REFERENCES document(id),
    page_index INTEGER NOT NULL CHECK (page_index >= 0),
    printed_label TEXT,
    width_pt REAL NOT NULL CHECK (width_pt > 0),
    height_pt REAL NOT NULL CHECK (height_pt > 0),
    rotation INTEGER NOT NULL DEFAULT 0 CHECK (rotation IN (0, 90, 180, 270)),
    PRIMARY KEY (document_id, page_index)
) STRICT;

CREATE TABLE source_region (
    id INTEGER PRIMARY KEY,
    document_id INTEGER NOT NULL,
    page_index INTEGER NOT NULL,
    x0 REAL NOT NULL,
    y0 REAL NOT NULL,
    x1 REAL NOT NULL,
    y1 REAL NOT NULL,
    CHECK (x0 >= 0 AND y0 >= 0 AND x1 > x0 AND y1 > y0),
    FOREIGN KEY (document_id, page_index) REFERENCES document_page(document_id, page_index)
) STRICT;

CREATE TABLE document_cover_code (
    document_id INTEGER NOT NULL REFERENCES document(id),
    printed_code TEXT NOT NULL,
    source_region_id INTEGER REFERENCES source_region(id),
    PRIMARY KEY (document_id, printed_code)
) STRICT;

CREATE TABLE syllabus (
    id INTEGER PRIMARY KEY,
    awarding_body TEXT NOT NULL,
    code TEXT NOT NULL,
    qualification TEXT NOT NULL,
    title TEXT NOT NULL,
    UNIQUE (awarding_body, code)
) STRICT;

CREATE TABLE syllabus_edition (
    id INTEGER PRIMARY KEY,
    syllabus_id INTEGER NOT NULL REFERENCES syllabus(id),
    first_exam_year INTEGER NOT NULL,
    last_exam_year INTEGER NOT NULL CHECK (last_exam_year >= first_exam_year),
    publication_version TEXT NOT NULL,
    document_id INTEGER REFERENCES document(id),
    source_url TEXT,
    UNIQUE (syllabus_id, first_exam_year, last_exam_year, publication_version)
) STRICT;

-- The points of a syllabus: anything a question can be tagged with, or a
-- crosswalk can name (webui/syllabus-points.js lists the kinds and what each is
-- about). kind 'item' is one part of a statement, made by Peep, down to the
-- last level of every list. node_key is the point's address (A1.1.1.b): given
-- once, kept by every later reading of the edition, never given to another
-- point and never shown as if printed. Keys with '/', ':' or spaces are older
-- than addresses. outcome_text holds the point's own words, not its items'. A
-- point without content sets of its own is not marked for a level.
CREATE TABLE syllabus_node (
    id INTEGER PRIMARY KEY,
    edition_id INTEGER NOT NULL REFERENCES syllabus_edition(id),
    parent_id INTEGER,
    node_key TEXT NOT NULL,
    printed_label TEXT,
    position INTEGER NOT NULL CHECK (position >= 0),
    kind TEXT NOT NULL CHECK (kind <> ''),
    tier TEXT CHECK (tier IN ('core', 'supplement', 'shared')),
    title TEXT NOT NULL,
    outcome_text TEXT,
    source_region_id INTEGER REFERENCES source_region(id),
    UNIQUE (edition_id, node_key),
    UNIQUE (edition_id, id),
    CHECK (parent_id IS NULL OR parent_id <> id),
    FOREIGN KEY (edition_id, parent_id) REFERENCES syllabus_node(edition_id, id)
) STRICT;
-- For the list of syllabuses: how many topics each edition has.
CREATE INDEX syllabus_node_topic ON syllabus_node(edition_id) WHERE kind='topic';

CREATE TABLE concept (
    id INTEGER PRIMARY KEY,
    concept_key TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL CHECK (kind IN ('knowledge', 'skill')),
    title TEXT NOT NULL,
    definition TEXT
) STRICT;

CREATE TABLE syllabus_node_concept (
    node_id INTEGER NOT NULL REFERENCES syllabus_node(id),
    concept_id INTEGER NOT NULL REFERENCES concept(id),
    relation TEXT NOT NULL CHECK (relation IN ('assesses', 'supports')),
    review_state TEXT NOT NULL CHECK (review_state IN ('proposed', 'approved', 'rejected')),
    rationale TEXT,
    PRIMARY KEY (node_id, concept_id)
) STRICT;

CREATE TABLE syllabus_crosswalk (
    id INTEGER PRIMARY KEY,
    source_node_id INTEGER NOT NULL REFERENCES syllabus_node(id),
    target_node_id INTEGER NOT NULL REFERENCES syllabus_node(id),
    relation TEXT NOT NULL CHECK (relation IN ('equivalent', 'broader', 'narrower', 'overlaps')),
    rationale TEXT NOT NULL,
    limitations TEXT,
    evidence_region_id INTEGER REFERENCES source_region(id),
    derivation_run_id INTEGER REFERENCES derivation_run(id),
    review_state TEXT NOT NULL CHECK (review_state IN ('proposed', 'approved', 'rejected', 'superseded')),
    reviewed_by TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (source_node_id <> target_node_id)
) STRICT;

CREATE UNIQUE INDEX syllabus_crosswalk_one_approved_pair
    ON syllabus_crosswalk (
        min(source_node_id, target_node_id), max(source_node_id, target_node_id)
    ) WHERE review_state = 'approved';

-- Which edition an edition follows, where that is not simply the edition of the
-- same syllabus examined before it: a subject that was renamed, split into
-- several or merged from several has one row per edition it came from. Without
-- rows an edition follows its own syllabus's previous one
-- (webui/syllabus-changes.js). What changed between the two is not stored: it
-- is read from the links between their points (syllabus_crosswalk).
CREATE TABLE syllabus_lineage (
    edition_id INTEGER NOT NULL REFERENCES syllabus_edition(id),
    parent_edition_id INTEGER NOT NULL REFERENCES syllabus_edition(id),
    stated_by TEXT NOT NULL,
    note TEXT,
    review_state TEXT NOT NULL CHECK (review_state IN ('proposed', 'approved', 'rejected')),
    reviewed_by TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (edition_id, parent_edition_id),
    CHECK (edition_id <> parent_edition_id)
) STRICT;

CREATE VIEW approved_syllabus_crosswalk AS
    SELECT id, source_node_id, target_node_id, relation, rationale, limitations
    FROM syllabus_crosswalk WHERE review_state = 'approved'
    UNION ALL
    SELECT id, target_node_id, source_node_id,
           CASE relation WHEN 'broader' THEN 'narrower' WHEN 'narrower' THEN 'broader'
                         ELSE relation END,
           rationale, limitations
    FROM syllabus_crosswalk WHERE review_state = 'approved';

CREATE TABLE assessment_format (
    id INTEGER PRIMARY KEY,
    format_key TEXT NOT NULL,
    format_revision TEXT NOT NULL,
    description TEXT NOT NULL,
    UNIQUE (format_key, format_revision)
) STRICT;

CREATE TABLE paper (
    id INTEGER PRIMARY KEY,
    exam_year INTEGER NOT NULL,
    series_code TEXT NOT NULL,
    maximum_marks INTEGER CHECK (maximum_marks > 0),
    UNIQUE (id, exam_year, series_code)
) STRICT;

-- An entry's language follows document_identity.language.
CREATE TABLE paper_entry (
    paper_id INTEGER NOT NULL,
    edition_id INTEGER NOT NULL REFERENCES syllabus_edition(id),
    exam_year INTEGER NOT NULL,
    series_code TEXT NOT NULL,
    component_code TEXT NOT NULL,
    variant_code TEXT NOT NULL DEFAULT '',
    assessment_format_id INTEGER NOT NULL REFERENCES assessment_format(id),
    tier TEXT,
    language TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (edition_id, exam_year, series_code, component_code, variant_code, language),
    FOREIGN KEY (paper_id, exam_year, series_code) REFERENCES paper(id, exam_year, series_code)
) STRICT;

CREATE TABLE paper_document (
    paper_id INTEGER NOT NULL REFERENCES paper(id),
    document_id INTEGER NOT NULL REFERENCES document(id),
    PRIMARY KEY (paper_id, document_id)
) STRICT;

CREATE TABLE series_document (
    edition_id INTEGER NOT NULL REFERENCES syllabus_edition(id),
    exam_year INTEGER NOT NULL,
    series_code TEXT NOT NULL,
    document_id INTEGER NOT NULL REFERENCES document(id),
    PRIMARY KEY (edition_id, exam_year, series_code, document_id)
) STRICT;

CREATE TABLE extraction_run (
    id INTEGER PRIMARY KEY,
    document_id INTEGER NOT NULL REFERENCES document(id),
    importer_name TEXT NOT NULL,
    importer_version TEXT NOT NULL,
    components_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(components_json)),
    profile_key TEXT NOT NULL,
    profile_version TEXT NOT NULL,
    configuration_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(configuration_json)),
    state TEXT NOT NULL CHECK (state IN ('started', 'succeeded', 'needs_review', 'failed')),
    diagnostics_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(diagnostics_json)),
    raw_snapshot_file_id INTEGER REFERENCES local_file(id),
    started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;

CREATE TABLE derivation_run (
    id INTEGER PRIMARY KEY,
    purpose TEXT NOT NULL,
    producer_kind TEXT NOT NULL CHECK (producer_kind IN ('human', 'ai', 'rule')),
    producer_ref TEXT NOT NULL,
    model_ref TEXT,
    prompt_template_ref TEXT,
    prompt_sha256 TEXT,
    configuration_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(configuration_json)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (producer_kind <> 'ai' OR (model_ref IS NOT NULL AND prompt_sha256 IS NOT NULL))
) STRICT;

CREATE TABLE question (
    id INTEGER PRIMARY KEY,
    origin TEXT NOT NULL CHECK (origin IN ('paper', 'authored')),
    paper_id INTEGER REFERENCES paper(id),
    source_key TEXT,
    printed_label TEXT,
    active_revision_id INTEGER,
    CHECK (
        (origin = 'paper' AND paper_id IS NOT NULL AND source_key IS NOT NULL AND printed_label IS NOT NULL) OR
        (origin = 'authored' AND paper_id IS NULL AND source_key IS NULL AND printed_label IS NULL)
    ),
    UNIQUE (paper_id, source_key),
    FOREIGN KEY (id, active_revision_id) REFERENCES question_revision(question_id, id)
) STRICT;

CREATE TABLE question_revision (
    id INTEGER PRIMARY KEY,
    question_id INTEGER NOT NULL REFERENCES question(id),
    revision_number INTEGER NOT NULL CHECK (revision_number > 0),
    extraction_run_id INTEGER REFERENCES extraction_run(id),
    derivation_run_id INTEGER REFERENCES derivation_run(id),
    review_state TEXT NOT NULL DEFAULT 'draft' CHECK (
        review_state IN ('draft', 'approved', 'rejected', 'superseded')
    ),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (question_id, revision_number),
    UNIQUE (question_id, id)
) STRICT;

CREATE TABLE question_part (
    id INTEGER PRIMARY KEY,
    revision_id INTEGER NOT NULL REFERENCES question_revision(id),
    parent_id INTEGER,
    part_path TEXT NOT NULL,
    printed_label TEXT,
    position INTEGER NOT NULL CHECK (position >= 0),
    response_kind TEXT CHECK (response_kind IN (
        'single_choice', 'multiple_choice', 'written', 'numeric', 'table',
        'graph', 'drawing', 'matching', 'practical', 'mixed'
    )),
    maximum_marks INTEGER CHECK (maximum_marks >= 0),
    CHECK ((parent_id IS NULL AND part_path = '') OR
           (parent_id IS NOT NULL AND parent_id <> id AND part_path <> '')),
    UNIQUE (revision_id, part_path),
    UNIQUE (revision_id, id),
    UNIQUE (revision_id, parent_id, position),
    FOREIGN KEY (revision_id, parent_id) REFERENCES question_part(revision_id, id)
) STRICT;

-- Removing a revision checks that no part of another still names one of its
-- parts as parent; without this the check reads every part in the library.
CREATE INDEX question_part_parent ON question_part(parent_id) WHERE parent_id IS NOT NULL;

CREATE TABLE part_source (
    part_id INTEGER NOT NULL REFERENCES question_part(id),
    position INTEGER NOT NULL CHECK (position >= 0),
    region_id INTEGER NOT NULL REFERENCES source_region(id),
    PRIMARY KEY (part_id, position)
) STRICT;

CREATE TABLE question_choice (
    id INTEGER PRIMARY KEY,
    part_id INTEGER NOT NULL REFERENCES question_part(id),
    label TEXT NOT NULL,
    position INTEGER NOT NULL CHECK (position >= 0),
    UNIQUE (part_id, label),
    UNIQUE (part_id, position),
    UNIQUE (part_id, id)
) STRICT;

CREATE TABLE content_block (
    id INTEGER PRIMARY KEY,
    part_id INTEGER NOT NULL REFERENCES question_part(id),
    choice_id INTEGER,
    position INTEGER NOT NULL CHECK (position >= 0),
    kind TEXT NOT NULL CHECK (kind IN (
        'text', 'equation', 'figure', 'graph', 'table', 'response_space',
        'matching', 'reference'
    )),
    plain_text TEXT,
    payload_version INTEGER NOT NULL DEFAULT 1 CHECK (payload_version > 0),
    payload_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(payload_json)),
    asset_file_id INTEGER REFERENCES local_file(id),
    FOREIGN KEY (part_id, choice_id) REFERENCES question_choice(part_id, id)
) STRICT;

CREATE UNIQUE INDEX part_block_order ON content_block(part_id, position) WHERE choice_id IS NULL;
CREATE UNIQUE INDEX choice_block_order ON content_block(choice_id, position) WHERE choice_id IS NOT NULL;

CREATE TABLE block_source (
    block_id INTEGER NOT NULL REFERENCES content_block(id),
    position INTEGER NOT NULL CHECK (position >= 0),
    region_id INTEGER NOT NULL REFERENCES source_region(id),
    PRIMARY KEY (block_id, position)
) STRICT;

CREATE TABLE content_math (
    id INTEGER PRIMARY KEY,
    block_id INTEGER NOT NULL REFERENCES content_block(id),
    char_start INTEGER NOT NULL CHECK (char_start >= 0),
    char_end INTEGER NOT NULL CHECK (char_end > char_start),
    source_region_id INTEGER NOT NULL REFERENCES source_region(id),
    latex TEXT NOT NULL CHECK (length(trim(latex)) > 0),
    font_family TEXT NOT NULL,
    font_size REAL NOT NULL CHECK (font_size > 0),
    UNIQUE (block_id, char_start, char_end)
) STRICT;

CREATE TABLE figure_component (
    figure_block_id INTEGER NOT NULL REFERENCES content_block(id),
    position INTEGER NOT NULL CHECK (position >= 0),
    kind TEXT NOT NULL CHECK (kind IN ('vector', 'raster', 'label', 'caption')),
    source_region_id INTEGER NOT NULL REFERENCES source_region(id),
    asset_file_id INTEGER REFERENCES local_file(id),
    label_block_id INTEGER REFERENCES content_block(id),
    CHECK (
        (kind IN ('label', 'caption') AND label_block_id IS NOT NULL AND asset_file_id IS NULL) OR
        (kind IN ('vector', 'raster') AND asset_file_id IS NOT NULL AND label_block_id IS NULL)
    ),
    PRIMARY KEY (figure_block_id, position)
) STRICT;

CREATE TABLE figure_replay (
    figure_block_id INTEGER NOT NULL REFERENCES content_block(id),
    source_region_id INTEGER NOT NULL REFERENCES source_region(id),
    asset_file_id INTEGER NOT NULL REFERENCES local_file(id),
    paint_manifest_json TEXT NOT NULL CHECK (json_valid(paint_manifest_json)),
    PRIMARY KEY (figure_block_id, source_region_id)
) STRICT;

CREATE TABLE paper_resource (
    id INTEGER PRIMARY KEY,
    paper_id INTEGER NOT NULL REFERENCES paper(id),
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    plain_text TEXT
) STRICT;

-- A paper's resources are read again each time it is re-extracted.
CREATE INDEX paper_resource_paper ON paper_resource(paper_id);

CREATE TABLE resource_source (
    resource_id INTEGER NOT NULL REFERENCES paper_resource(id),
    position INTEGER NOT NULL CHECK (position >= 0),
    region_id INTEGER NOT NULL REFERENCES source_region(id),
    PRIMARY KEY (resource_id, position)
) STRICT;

CREATE TABLE part_resource (
    part_id INTEGER NOT NULL REFERENCES question_part(id),
    resource_id INTEGER NOT NULL REFERENCES paper_resource(id),
    PRIMARY KEY (part_id, resource_id)
) STRICT;

CREATE TABLE mark_scheme (
    id INTEGER PRIMARY KEY,
    extraction_run_id INTEGER REFERENCES extraction_run(id),
    authored_revision_id INTEGER REFERENCES question_revision(id),
    general_guidance TEXT,
    structure_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(structure_json)),
    CHECK ((extraction_run_id IS NULL) <> (authored_revision_id IS NULL))
) STRICT;

CREATE TABLE mark_entry (
    id INTEGER PRIMARY KEY,
    scheme_id INTEGER NOT NULL REFERENCES mark_scheme(id),
    position INTEGER NOT NULL CHECK (position >= 0),
    printed_label TEXT,
    maximum_marks INTEGER CHECK (maximum_marks >= 0),
    answer_text TEXT,
    guidance_text TEXT,
    rules_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(rules_json)),
    UNIQUE (scheme_id, position)
) STRICT;

CREATE TABLE mark_entry_source (
    entry_id INTEGER NOT NULL REFERENCES mark_entry(id),
    position INTEGER NOT NULL CHECK (position >= 0),
    region_id INTEGER NOT NULL REFERENCES source_region(id),
    PRIMARY KEY (entry_id, position)
) STRICT;

CREATE TABLE part_mark_entry (
    part_id INTEGER NOT NULL REFERENCES question_part(id),
    entry_id INTEGER NOT NULL REFERENCES mark_entry(id),
    review_state TEXT NOT NULL CHECK (review_state IN ('proposed', 'approved', 'rejected')),
    PRIMARY KEY (part_id, entry_id)
) STRICT;

CREATE TABLE mark_scheme_alignment (
    id INTEGER PRIMARY KEY,
    scheme_id INTEGER NOT NULL REFERENCES mark_scheme(id),
    paper_id INTEGER REFERENCES paper(id),
    input_signature TEXT NOT NULL,
    inputs_json TEXT NOT NULL CHECK (json_valid(inputs_json)),
    components_json TEXT NOT NULL CHECK (json_valid(components_json)),
    state TEXT NOT NULL CHECK (state IN ('pending', 'proposed', 'needs_review', 'stale')),
    result_json TEXT NOT NULL CHECK (json_valid(result_json))
) STRICT;

CREATE TABLE derivation_input (
    run_id INTEGER NOT NULL REFERENCES derivation_run(id),
    part_id INTEGER NOT NULL REFERENCES question_part(id),
    input_role TEXT NOT NULL,
    PRIMARY KEY (run_id, part_id, input_role)
) STRICT;

-- A person's interpretation of extracted questions, made in the debugger as
-- corrections against one extraction run. Kept as evidence of extraction pain
-- points for later (LLM) extraction; it changes no revision. The derivation
-- run is producer_kind 'human' and dates it.
CREATE TABLE human_correction (
    id INTEGER PRIMARY KEY,
    derivation_run_id INTEGER NOT NULL UNIQUE REFERENCES derivation_run(id),
    document_id INTEGER NOT NULL REFERENCES document(id),
    extraction_run_id INTEGER REFERENCES extraction_run(id),
    question_revision_id INTEGER REFERENCES question_revision(id),
    report TEXT NOT NULL,
    corrections_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(corrections_json))
) STRICT;
CREATE INDEX human_correction_revision ON human_correction(question_revision_id);
CREATE INDEX human_correction_document ON human_correction(document_id);

-- A person's reading of a symbol glyph the extractor could not identify, made
-- in the debugger. key is 'outline:<sha256>' (exact embedded outline) or
-- 'name:<font>/<glyph name>'; it decodes that glyph in every paper. Runs record
-- the keys they looked up, so maintenance re-extracts only the papers affected.
CREATE TABLE glyph_assignment (
    key TEXT PRIMARY KEY,
    text TEXT NOT NULL CHECK (length(text) BETWEEN 1 AND 8),
    example_document_id INTEGER,
    example_page INTEGER,
    assigned_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;

-- A person's report, from the question preview, that a question looks wrong
-- (mostly a Native graph, table or figure that is wrong or missing), for a
-- developer to list and fix by cause: node tools/whiskers.mjs flags BANK.
-- revision_id is the revision shown, kept without a reference because old
-- revisions are pruned; view is the preview's Paper | Native choice. A flag
-- is open until resolved_at is set.
CREATE TABLE question_flag (
    id INTEGER PRIMARY KEY,
    question_id INTEGER NOT NULL REFERENCES question(id),
    revision_id INTEGER,
    view TEXT NOT NULL CHECK (view IN ('paper', 'native')),
    note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 2000),
    created_at TEXT NOT NULL,
    resolved_at TEXT
) STRICT;
CREATE INDEX question_flag_question ON question_flag(question_id, resolved_at);

-- A person's check, from the question preview, that a question looks right in
-- Native beside Paper: its graphs, tables and figures were read correctly. The
-- positive counterpart of question_flag, for a proof bank of fully read
-- figures: node tools/whiskers.mjs coverage BANK. revision_id is the revision
-- shown (no reference: checks made before revisions were kept may name a pruned
-- one). The checked revision is kept while the check stands: re-extraction
-- moves the check to a new revision that shows the same and leaves it on the
-- kept one when the reading changed, so the question needs checking again. A
-- check stands until withdrawn_at is set.
CREATE TABLE question_check (
    id INTEGER PRIMARY KEY,
    question_id INTEGER NOT NULL REFERENCES question(id),
    revision_id INTEGER,
    created_at TEXT NOT NULL,
    withdrawn_at TEXT
) STRICT;
CREATE INDEX question_check_question ON question_check(question_id, withdrawn_at);

-- How candidates did on a question, or one part of it (part_path, '' is the
-- whole question), as an examiner report says it: evidence of difficulty from
-- real results, which outranks an estimate from the wording. measure 'correct'
-- is a published percentage of right answers; 'option' the percentage that
-- chose one option of a multiple-choice question; 'rating' the level those
-- figures or the examiner's words give. Figures are kept as published, so that
-- levels can be worked out again. bound: "over 90%" is at_least. quote is the
-- sentence it rests on. report_label is the paper's name in the report. The
-- derivation run says who judged it: a rule, an AI or a person, whose rating
-- always stands. It names the question
-- and path, which outlive a revision, so it never holds back re-extraction.
CREATE TABLE question_performance (
    id INTEGER PRIMARY KEY,
    question_id INTEGER NOT NULL REFERENCES question(id),
    part_path TEXT NOT NULL DEFAULT '',
    document_id INTEGER NOT NULL REFERENCES document(id),
    report_label TEXT NOT NULL,
    page INTEGER,
    measure TEXT NOT NULL CHECK (measure IN ('rating', 'correct', 'option')),
    rating TEXT CHECK (rating IN ('easy', 'medium', 'hard')),
    option_label TEXT NOT NULL DEFAULT '',
    percent REAL CHECK (percent BETWEEN 0 AND 100),
    bound TEXT NOT NULL DEFAULT 'exact' CHECK (bound IN ('exact', 'about', 'at_least', 'at_most')),
    quote TEXT NOT NULL CHECK (length(quote) BETWEEN 1 AND 600),
    derivation_run_id INTEGER NOT NULL REFERENCES derivation_run(id),
    CHECK ((measure = 'rating') = (rating IS NOT NULL)),
    CHECK ((measure = 'rating') = (percent IS NULL)),
    CHECK ((measure = 'option') = (option_label <> ''))
) STRICT;
CREATE UNIQUE INDEX question_performance_one ON question_performance(question_id, part_path, document_id, measure, option_label);
CREATE INDEX question_performance_document ON question_performance(document_id, report_label);

-- Native formats (schema/native-formats.md §6.2). A typed reading of a block,
-- or of characters in its text when char_start is set. value is the canonical
-- form of format, validated in JS (webui/native/formats.js), not here. LaTeX,
-- mhchem and \pu spans stay in content_math. Belongs to its block's revision
-- and producer; never corrected to pass validation.
CREATE TABLE native_object (
    id INTEGER PRIMARY KEY,
    block_id INTEGER NOT NULL REFERENCES content_block(id),
    position INTEGER NOT NULL CHECK (position >= 0),
    char_start INTEGER CHECK (char_start >= 0),
    char_end INTEGER,
    format TEXT NOT NULL CHECK (length(format) > 0 AND format NOT GLOB '*[^a-z0-9_.]*'),
    format_version INTEGER NOT NULL CHECK (format_version > 0),
    value TEXT NOT NULL CHECK (length(value) > 0),
    completeness TEXT NOT NULL CHECK (completeness IN ('complete', 'partial')),
    evidence_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(evidence_json)),
    CHECK ((char_start IS NULL AND char_end IS NULL) OR
           (char_start IS NOT NULL AND char_end > char_start)),
    UNIQUE (block_id, position)
) STRICT;
CREATE INDEX native_object_block ON native_object(block_id, position);
CREATE INDEX native_object_format ON native_object(format);

CREATE TABLE native_object_source (
    object_id INTEGER NOT NULL REFERENCES native_object(id),
    position INTEGER NOT NULL CHECK (position >= 0),
    region_id INTEGER NOT NULL REFERENCES source_region(id),
    PRIMARY KEY (object_id, position)
) STRICT;
CREATE INDEX native_object_source_region ON native_object_source(region_id);

-- A text block plays a role for an element of a native object: a label names a
-- part, a prompt or unit belongs to an answer space, a caption titles an axis.
-- anchor_x/y: where a leader line touches, in PDF points on the object's page.
CREATE TABLE native_link (
    object_id INTEGER NOT NULL REFERENCES native_object(id),
    position INTEGER NOT NULL CHECK (position >= 0),
    role TEXT NOT NULL CHECK (length(role) > 0),
    element_key TEXT NOT NULL DEFAULT '',
    block_id INTEGER NOT NULL REFERENCES content_block(id),
    anchor_x REAL,
    anchor_y REAL,
    CHECK ((anchor_x IS NULL) = (anchor_y IS NULL)),
    PRIMARY KEY (object_id, position)
) STRICT;
CREATE INDEX native_link_block ON native_link(block_id);

-- Why printed content is as it is, as a hint. No row means unknown. Validity is
-- computed, never stored here.
CREATE TABLE content_intent (
    id INTEGER PRIMARY KEY,
    part_id INTEGER NOT NULL REFERENCES question_part(id),
    choice_id INTEGER REFERENCES question_choice(id),
    block_id INTEGER REFERENCES content_block(id),
    math_id INTEGER REFERENCES content_math(id),
    object_id INTEGER REFERENCES native_object(id),
    element_key TEXT NOT NULL DEFAULT '',
    intent TEXT NOT NULL CHECK (intent IN ('deliberate_error', 'distractor',
        'faulty_working', 'misprint_suspected', 'misreading_suspected', 'as_intended')),
    basis TEXT NOT NULL CHECK (basis IN ('question_wording', 'mark_scheme',
        'erratum', 'producer_judgement')),
    note TEXT,
    evidence_region_id INTEGER REFERENCES source_region(id)
) STRICT;
CREATE INDEX content_intent_part ON content_intent(part_id);
CREATE INDEX content_intent_choice ON content_intent(choice_id);
CREATE INDEX content_intent_block ON content_intent(block_id);
CREATE INDEX content_intent_math ON content_intent(math_id);
CREATE INDEX content_intent_object ON content_intent(object_id);
CREATE INDEX content_intent_region ON content_intent(evidence_region_id);

-- What a question, or one part of it, is about: a syllabus point, of this or
-- another syllabus. It names the question and the part's path ('' is the whole
-- question), which outlive a revision, so a tag never holds back re-extraction.
-- read_sha256 is the fingerprint of the words it was judged on (null for a
-- person's): it tells a question that changed from one only extracted again.
-- origin 'rule' is a command term found in the words. Of the rows for one part
-- and point, all but one are superseded. relation: 'primary' is what the part is
-- mainly about, 'supporting' is also needed, 'alternative' is one of several
-- points the mark scheme accepts, 'combination' is one of several points that
-- are all essential together, none of them the main one alone.
CREATE TABLE part_syllabus_tag (
    id INTEGER PRIMARY KEY,
    question_id INTEGER NOT NULL REFERENCES question(id),
    part_path TEXT NOT NULL DEFAULT '',
    node_id INTEGER NOT NULL REFERENCES syllabus_node(id),
    relation TEXT NOT NULL CHECK (relation IN ('primary', 'supporting', 'alternative', 'combination')),
    origin TEXT NOT NULL CHECK (origin IN ('manual', 'import', 'ai', 'rule', 'crosswalk')),
    derivation_run_id INTEGER REFERENCES derivation_run(id),
    crosswalk_id INTEGER REFERENCES syllabus_crosswalk(id),
    review_state TEXT NOT NULL CHECK (review_state IN ('proposed', 'approved', 'rejected', 'superseded')),
    rationale TEXT,
    reviewed_by TEXT,
    confidence REAL CHECK (confidence BETWEEN 0 AND 1),
    read_sha256 TEXT CHECK (length(read_sha256) = 64 AND read_sha256 NOT GLOB '*[^0-9a-f]*'),
    CHECK (origin NOT IN ('ai', 'rule') OR derivation_run_id IS NOT NULL),
    CHECK (origin <> 'crosswalk' OR crosswalk_id IS NOT NULL)
) STRICT;

CREATE UNIQUE INDEX part_syllabus_one_live
    ON part_syllabus_tag(question_id, part_path, node_id) WHERE review_state <> 'superseded';
CREATE INDEX part_syllabus_search ON part_syllabus_tag(node_id, review_state, question_id);
-- Every tag of a question, superseded ones too. Without it, removing one question
-- read the whole table to check that no tag refers to it.
CREATE INDEX part_syllabus_question ON part_syllabus_tag(question_id);

-- A structured reading of documents (schema/ai-document), kept whole as received.
-- A batch is approved only by a person's review; projection follows approval.
CREATE TABLE document_import_batch (
    id INTEGER PRIMARY KEY,
    contract_version INTEGER NOT NULL CHECK (contract_version > 0),
    profile_name TEXT NOT NULL,
    profile_version INTEGER NOT NULL CHECK (profile_version > 0),
    payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
    payload_sha256 TEXT NOT NULL UNIQUE CHECK (length(payload_sha256) = 64 AND payload_sha256 NOT GLOB '*[^0-9a-f]*'),
    derivation_run_id INTEGER NOT NULL REFERENCES derivation_run(id),
    review_state TEXT NOT NULL DEFAULT 'draft' CHECK (review_state IN ('draft', 'approved', 'rejected')),
    reviewed_by TEXT,
    reviewed_at TEXT,
    received_at TEXT NOT NULL,
    CHECK (review_state <> 'approved' OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL))
) STRICT;

CREATE TRIGGER document_import_payload_immutable
BEFORE UPDATE OF payload_json, payload_sha256, contract_version, profile_name, profile_version ON document_import_batch
BEGIN SELECT RAISE(ABORT, 'Create another batch; preserve the original reading'); END;

-- The exact original each source of a batch was checked against. The original
-- need not be a library document yet (syllabuses are not catalogued).
CREATE TABLE document_import_source (
    batch_id INTEGER NOT NULL REFERENCES document_import_batch(id),
    source_key TEXT NOT NULL,
    sha256 TEXT NOT NULL CHECK (length(sha256) = 64 AND sha256 NOT GLOB '*[^0-9a-f]*'),
    original_filename TEXT NOT NULL,
    document_id INTEGER REFERENCES document(id),
    PRIMARY KEY (batch_id, source_key)
) STRICT;
CREATE INDEX import_source_document ON document_import_source(document_id);

-- Which batch node each syllabus node was projected from. local_id is the
-- reading's own, with "|block.entry" for an entry of a list.
CREATE TABLE syllabus_node_projection (
    batch_id INTEGER NOT NULL REFERENCES document_import_batch(id),
    local_id TEXT NOT NULL,
    node_id INTEGER NOT NULL REFERENCES syllabus_node(id),
    PRIMARY KEY (batch_id, local_id)
) STRICT;
CREATE INDEX syllabus_projection_node ON syllabus_node_projection(node_id);

-- Exam make-up of a syllabus edition, projected from a reviewed syllabus
-- reading (schema/ai-document). Rows are kept by their key, so a later reading
-- of the same edition updates them in place; batch_id is the reading that last
-- wrote the row. A reading of the whole syllabus removes the rows it does not
-- restate. details_json holds what the reading gave beyond the columns.

-- The examination years a saved edition applies to. last_exam_year is NULL
-- while the syllabus is still current (a guide prints "first assessment 2028"
-- and no end). A library paper belongs to the saved edition of its syllabus
-- with the latest first year that still covers the paper's exam year
-- (webui/syllabus-projection.js, editionPapers); syllabus_edition's own last
-- year and version are only filing keys. publication_version and batch_id are
-- the version the content follows and the whole reading it came from. A point
-- whose syllabus_node_detail names an earlier batch is withdrawn: that reading
-- no longer has it, but it stays for what is tagged or linked to it.
CREATE TABLE syllabus_edition_span (
    edition_id INTEGER PRIMARY KEY REFERENCES syllabus_edition(id),
    first_exam_year INTEGER NOT NULL,
    last_exam_year INTEGER CHECK (last_exam_year IS NULL OR last_exam_year >= first_exam_year),
    publication_version TEXT,
    batch_id INTEGER REFERENCES document_import_batch(id)
) STRICT;

-- The content sets an edition declares, under the reading's own names (core,
-- supplement, extended; IB standard level, additional higher level), and the
-- tracks that combine them (SL = sl; HL = sl + ahl). No set is treated as
-- equivalent to another board's.
CREATE TABLE syllabus_content_set (
    id INTEGER PRIMARY KEY,
    edition_id INTEGER NOT NULL REFERENCES syllabus_edition(id),
    set_key TEXT NOT NULL,
    label TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
    batch_id INTEGER NOT NULL REFERENCES document_import_batch(id),
    UNIQUE (edition_id, set_key)
) STRICT;
CREATE TABLE syllabus_track (
    id INTEGER PRIMARY KEY,
    edition_id INTEGER NOT NULL REFERENCES syllabus_edition(id),
    track_key TEXT NOT NULL,
    label TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
    batch_id INTEGER NOT NULL REFERENCES document_import_batch(id),
    UNIQUE (edition_id, track_key)
) STRICT;
CREATE TABLE syllabus_track_content_set (
    track_id INTEGER NOT NULL REFERENCES syllabus_track(id),
    content_set_id INTEGER NOT NULL REFERENCES syllabus_content_set(id),
    PRIMARY KEY (track_id, content_set_id)
) STRICT;
-- The sets a syllabus node belongs to; none means the node is not marked.
-- syllabus_node.tier remains the short form for Core and Supplement.
CREATE TABLE syllabus_node_content_set (
    node_id INTEGER NOT NULL REFERENCES syllabus_node(id),
    content_set_id INTEGER NOT NULL REFERENCES syllabus_content_set(id),
    PRIMARY KEY (node_id, content_set_id)
) STRICT;
CREATE INDEX syllabus_node_set ON syllabus_node_content_set(content_set_id);

-- What a reading gave about a syllabus node beyond its columns: attributes
-- (teaching hours), rich blocks (tables, LaTeX) and page evidence.
CREATE TABLE syllabus_node_detail (
    node_id INTEGER PRIMARY KEY REFERENCES syllabus_node(id),
    data_json TEXT NOT NULL CHECK (json_valid(data_json)),
    batch_id INTEGER NOT NULL REFERENCES document_import_batch(id)
) STRICT;

-- One examined paper as the syllabus defines it, or a part of one (a booklet,
-- a section) under parent_component_id. component_code matches
-- paper_entry.component_code, linking the library's papers to their make-up.
CREATE TABLE syllabus_component (
    id INTEGER PRIMARY KEY,
    edition_id INTEGER NOT NULL REFERENCES syllabus_edition(id),
    component_code TEXT NOT NULL,
    parent_component_id INTEGER REFERENCES syllabus_component(id),
    printed_label TEXT,
    title TEXT NOT NULL,
    method TEXT,
    duration_minutes REAL CHECK (duration_minutes IS NULL OR duration_minutes >= 0),
    maximum_marks INTEGER CHECK (maximum_marks IS NULL OR maximum_marks >= 0),
    question_count INTEGER CHECK (question_count IS NULL OR question_count >= 0),
    question_format TEXT,
    content_sets_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(content_sets_json)),
    grade_range TEXT,
    details_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(details_json)),
    batch_id INTEGER NOT NULL REFERENCES document_import_batch(id),
    UNIQUE (edition_id, component_code)
) STRICT;

-- An entry route: the papers one candidate takes (0654 Core, Extended; IB SL, HL).
CREATE TABLE syllabus_route (
    id INTEGER PRIMARY KEY,
    edition_id INTEGER NOT NULL REFERENCES syllabus_edition(id),
    route_key TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    grade_range TEXT,
    content_sets_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(content_sets_json)),
    details_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(details_json)),
    batch_id INTEGER NOT NULL REFERENCES document_import_batch(id),
    UNIQUE (edition_id, route_key)
) STRICT;

-- Papers of a route. Papers sharing a non-empty choice_group are alternatives
-- of which the candidate takes one (Paper 5 or Paper 6).
CREATE TABLE syllabus_route_component (
    route_id INTEGER NOT NULL REFERENCES syllabus_route(id),
    component_id INTEGER NOT NULL REFERENCES syllabus_component(id),
    choice_group TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (route_id, component_id)
) STRICT;

-- A printed weighting, in per cent: a paper's share of the qualification
-- (component only), the share of the qualification of one assessment objective
-- or of several weighted together ("AO1 + AO2 50%": objectives only), or their
-- share of one paper (both). objectives_key is the JSON list of the objectives'
-- node keys in order, '' for none; the objectives themselves are in
-- syllabus_weighting_objective. route_id is the route a share is printed for
-- (Paper 1 is 60% of the AS Level, 30% of the A Level), null when it is one
-- share whatever the route.
CREATE TABLE syllabus_weighting (
    id INTEGER PRIMARY KEY,
    edition_id INTEGER NOT NULL REFERENCES syllabus_edition(id),
    component_id INTEGER REFERENCES syllabus_component(id),
    objectives_key TEXT NOT NULL DEFAULT '',
    percentage REAL NOT NULL CHECK (percentage >= 0 AND percentage <= 100),
    approximate INTEGER NOT NULL DEFAULT 0 CHECK (approximate IN (0, 1)),
    batch_id INTEGER NOT NULL REFERENCES document_import_batch(id),
    route_id INTEGER REFERENCES syllabus_route(id),
    CHECK (component_id IS NOT NULL OR objectives_key <> '')
) STRICT;
CREATE UNIQUE INDEX syllabus_weighting_one ON syllabus_weighting(
    edition_id, coalesce(component_id, 0), objectives_key, coalesce(route_id, 0));
CREATE TABLE syllabus_weighting_objective (
    weighting_id INTEGER NOT NULL REFERENCES syllabus_weighting(id),
    node_id INTEGER NOT NULL REFERENCES syllabus_node(id),
    PRIMARY KEY (weighting_id, node_id)
) STRICT;

-- Syllabus content with no table of its own: aims, guidance, rules, rubrics,
-- resources, changes, and anything a reader marked "other" as important.
-- category is the reading's own kind or label, kept as given; 'item' is an entry
-- of a list, whose words content_text of the row above has too. Its parent is a
-- syllabus node, another such row, a paper or a route. item_key is an address,
-- like node_key (A1.1.2:guidance.1, rule.4.b); keys that begin with the category
-- and a colon are older. Rows wait here, unreconciled, until a later schema
-- gives them a home.
CREATE TABLE syllabus_other (
    id INTEGER PRIMARY KEY,
    edition_id INTEGER NOT NULL REFERENCES syllabus_edition(id),
    item_key TEXT NOT NULL,
    category TEXT NOT NULL,
    parent_node_id INTEGER REFERENCES syllabus_node(id),
    parent_other_id INTEGER REFERENCES syllabus_other(id),
    parent_component_id INTEGER REFERENCES syllabus_component(id),
    parent_route_id INTEGER REFERENCES syllabus_route(id),
    position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
    printed_label TEXT,
    title TEXT NOT NULL,
    content_text TEXT,
    reason TEXT,
    data_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(data_json)),
    reconciliation_state TEXT NOT NULL DEFAULT 'unreconciled'
        CHECK (reconciliation_state IN ('unreconciled', 'reconciled', 'dismissed')),
    reconciliation_note TEXT,
    batch_id INTEGER NOT NULL REFERENCES document_import_batch(id),
    UNIQUE (edition_id, item_key)
) STRICT;
CREATE INDEX syllabus_other_category ON syllabus_other(edition_id, category, reconciliation_state);
CREATE INDEX syllabus_other_parent ON syllabus_other(parent_other_id) WHERE parent_other_id IS NOT NULL;
-- For the same list: the versions each edition's changes name.
CREATE INDEX syllabus_other_change ON syllabus_other(edition_id, json_extract(data_json, '$.attributes."peep.change.v1".version')) WHERE category='change';

-- A link a reading states between two things of one edition: guidance for an
-- outcome, a linking question's target, what a paper assesses, a change to an
-- earlier entry. Each end is exactly one of a syllabus node, a syllabus_other
-- row, a paper or a route. predicate is the reading's own word. Route
-- membership and weightings have their own tables and are not repeated here.
CREATE TABLE syllabus_relation (
    id INTEGER PRIMARY KEY,
    edition_id INTEGER NOT NULL REFERENCES syllabus_edition(id),
    from_node_id INTEGER REFERENCES syllabus_node(id),
    from_other_id INTEGER REFERENCES syllabus_other(id),
    from_component_id INTEGER REFERENCES syllabus_component(id),
    from_route_id INTEGER REFERENCES syllabus_route(id),
    to_node_id INTEGER REFERENCES syllabus_node(id),
    to_other_id INTEGER REFERENCES syllabus_other(id),
    to_component_id INTEGER REFERENCES syllabus_component(id),
    to_route_id INTEGER REFERENCES syllabus_route(id),
    predicate TEXT NOT NULL,
    basis TEXT NOT NULL CHECK (basis IN ('explicit', 'inferred')),
    data_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(data_json)),
    batch_id INTEGER NOT NULL REFERENCES document_import_batch(id),
    CHECK ((from_node_id IS NOT NULL) + (from_other_id IS NOT NULL) + (from_component_id IS NOT NULL) + (from_route_id IS NOT NULL) = 1),
    CHECK ((to_node_id IS NOT NULL) + (to_other_id IS NOT NULL) + (to_component_id IS NOT NULL) + (to_route_id IS NOT NULL) = 1)
) STRICT;
CREATE UNIQUE INDEX syllabus_relation_one ON syllabus_relation(edition_id, predicate,
    coalesce(from_node_id, 0), coalesce(from_other_id, 0), coalesce(from_component_id, 0), coalesce(from_route_id, 0),
    coalesce(to_node_id, 0), coalesce(to_other_id, 0), coalesce(to_component_id, 0), coalesce(to_route_id, 0));
CREATE INDEX syllabus_relation_to_node ON syllabus_relation(to_node_id) WHERE to_node_id IS NOT NULL;
CREATE INDEX syllabus_relation_to_other ON syllabus_relation(to_other_id) WHERE to_other_id IS NOT NULL;
CREATE INDEX syllabus_relation_from_other ON syllabus_relation(from_other_id) WHERE from_other_id IS NOT NULL;

CREATE TABLE exemplar_target (
    part_id INTEGER NOT NULL REFERENCES question_part(id),
    concept_id INTEGER NOT NULL REFERENCES concept(id),
    reference_node_id INTEGER REFERENCES syllabus_node(id),
    selection_kind TEXT NOT NULL CHECK (selection_kind IN ('selected', 'author_created')),
    expected_reasoning TEXT NOT NULL,
    minimality_rationale TEXT NOT NULL,
    review_state TEXT NOT NULL CHECK (review_state IN ('draft', 'approved', 'rejected')),
    PRIMARY KEY (part_id, concept_id)
) STRICT;

-- The state of the list a library opens with (webui/library-listing.js), derived
-- from the tables above and never authoritative: 'state' records the reader
-- version and the file change counter it is valid for. 'base' and 'delta' are the
-- list's old form, one value and what later saves changed; the list now lies in
-- listing_piece, and the old rows go once all its pieces are made.
CREATE TABLE library_listing (
    id INTEGER PRIMARY KEY,
    part TEXT NOT NULL CHECK (part IN ('state', 'base', 'delta')),
    value TEXT NOT NULL
) STRICT;

-- The list a library opens with (webui/listing-pieces.js) and what its filters and
-- Statistics count by (webui/question-facts.js), in pieces: derived from the
-- tables above and never authoritative. library_listing's state says whether they
-- are current. A slot is a range of document or paper IDs; its row with whole = 1
-- is the piece, and later rows are what saves changed since.
CREATE TABLE listing_piece (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('documents', 'questions', 'facts')),
    slot INTEGER NOT NULL CHECK (slot >= 0),
    whole INTEGER NOT NULL CHECK (whole IN (0, 1)),
    value BLOB NOT NULL
) STRICT;
CREATE INDEX listing_piece_slot ON listing_piece(kind, slot, id);

-- What each recent save changed: the IDs only. The token tells this library
-- from a copy put in its place.
CREATE TABLE listing_save (
    id INTEGER PRIMARY KEY,
    token TEXT NOT NULL UNIQUE,
    changed_json TEXT NOT NULL CHECK (json_valid(changed_json))
) STRICT;

-- A run's output as one short code, and the newest reading by later versions that
-- gave the same output and so was not saved again (webui/whiskers/reading-same.js).
-- The run keeps its own versions. Peep can work all of it out again.
CREATE TABLE reading_same (
    run_id INTEGER PRIMARY KEY REFERENCES extraction_run(id) ON DELETE CASCADE,
    fingerprint TEXT NOT NULL,
    -- Of that reading; NULL while the run's own are the newest.
    components_json TEXT CHECK (components_json IS NULL OR json_valid(components_json)),
    configuration_json TEXT CHECK (configuration_json IS NULL OR json_valid(configuration_json)),
    checked_at TEXT
) STRICT;

-- What waits to be read again, a row for each question paper and mark scheme
-- (webui/whiskers/work.js). Derived from the tables above and never authoritative:
-- a save rewrites the rows of its own documents, a new version goes through them in
-- slices, and library_listing's state says how far they can be trusted. They point
-- at documents and runs without a reference, so that deleting one never waits for them.
-- reading_group: what the runs of one set of versions have in common.
CREATE TABLE reading_group (
    id INTEGER PRIMARY KEY,
    key_json TEXT NOT NULL UNIQUE
) STRICT;
CREATE TABLE document_work (
    document_id INTEGER PRIMARY KEY,
    run_id INTEGER,
    group_id INTEGER NOT NULL,
    exam INTEGER NOT NULL,
    -- Its place among those to read again; NULL when it is not to be.
    rank INTEGER,
    -- Its place among those whose maths is to be read a second time.
    second INTEGER,
    -- Older but unaffected: where the safety sample draws it. -1: it was in the sample.
    sample INTEGER,
    -- 1: the last attempt failed. 2: held before these versions, and waits again.
    held INTEGER,
    facts_json TEXT NOT NULL
) STRICT;
CREATE INDEX document_work_next ON document_work(rank, document_id) WHERE rank IS NOT NULL;
CREATE INDEX document_work_second ON document_work(second, document_id) WHERE second IS NOT NULL;
CREATE INDEX document_work_held ON document_work(document_id) WHERE held IS NOT NULL;
CREATE INDEX document_work_group ON document_work(group_id, sample);

-- Totals over the library, changed by the save that changes them.
CREATE TABLE library_count (
    kind TEXT NOT NULL,
    place TEXT NOT NULL,
    value INTEGER NOT NULL,
    PRIMARY KEY (kind, place)
) STRICT;

-- Where each document belongs and how it stands, a row for each of its places
-- (webui/document-places.js). Derived from the tables above and never authoritative:
-- the save that changes a document rewrites its rows, and library_listing's state
-- says whether all have theirs. Sorted by place, so that a syllabus lies together.
-- Empty text or 0: not recorded at this place.
CREATE TABLE document_place (
    board TEXT NOT NULL,
    code TEXT NOT NULL,
    year INTEGER NOT NULL,
    series TEXT NOT NULL,
    component TEXT NOT NULL,
    variant TEXT NOT NULL,
    edition TEXT NOT NULL,
    first_year INTEGER NOT NULL,
    last_year INTEGER NOT NULL,
    kind TEXT NOT NULL,
    document_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    sha256 TEXT NOT NULL,
    run_state TEXT NOT NULL,
    standing TEXT NOT NULL,
    -- 1: the document has an earlier row, so that it is counted once.
    repeated INTEGER NOT NULL,
    -- How Files lists it where its kind alone does not say; on its first row.
    listed TEXT,
    facts_json TEXT NOT NULL,
    PRIMARY KEY (board, code, year, series, component, variant, edition, kind, document_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX document_place_document ON document_place(document_id);
CREATE INDEX document_place_listed ON document_place(listed, document_id) WHERE listed IS NOT NULL;

-- Reference columns used for lookups. Without these, finding the rows that
-- point at a part, region, file or revision reads the whole table, which in a
-- large library costs seconds per query. block_part also covers the search
-- text read on open without the block payloads.
CREATE INDEX block_part ON content_block(part_id, choice_id, position, id, plain_text);
CREATE INDEX block_asset ON content_block(asset_file_id);
CREATE INDEX block_source_region ON block_source(region_id);
CREATE INDEX math_region ON content_math(source_region_id);
CREATE INDEX figure_component_region ON figure_component(source_region_id);
CREATE INDEX figure_component_asset ON figure_component(asset_file_id);
CREATE INDEX figure_component_label ON figure_component(label_block_id);
CREATE INDEX figure_replay_region ON figure_replay(source_region_id);
CREATE INDEX figure_replay_asset ON figure_replay(asset_file_id);
CREATE INDEX part_source_region ON part_source(region_id);
CREATE INDEX resource_source_region ON resource_source(region_id);
CREATE INDEX mark_entry_source_region ON mark_entry_source(region_id);
CREATE INDEX cover_code_region ON document_cover_code(source_region_id);
CREATE INDEX syllabus_node_region ON syllabus_node(source_region_id);
CREATE INDEX crosswalk_region ON syllabus_crosswalk(evidence_region_id);
CREATE INDEX source_region_page ON source_region(document_id, page_index);
CREATE INDEX extraction_run_document ON extraction_run(document_id);
CREATE INDEX extraction_run_snapshot ON extraction_run(raw_snapshot_file_id);
CREATE INDEX revision_run ON question_revision(extraction_run_id);
CREATE INDEX question_active_revision ON question(active_revision_id);
-- Catalogue and working-set reads should not walk document metadata or
-- scan identities in document order to find one subject.
CREATE INDEX document_subject ON document_identity(awarding_body, syllabus_code, document_id);
CREATE INDEX document_by_kind ON document(kind, id);
CREATE INDEX document_filenames ON document(id, original_filename, kind, file_id);
CREATE INDEX paper_entry_by_edition ON paper_entry(edition_id, paper_id);
CREATE INDEX paper_document_document ON paper_document(document_id);
CREATE INDEX paper_entry_by_paper ON paper_entry(paper_id, edition_id);
CREATE INDEX mark_scheme_run ON mark_scheme(extraction_run_id);
CREATE INDEX part_mark_entry_entry ON part_mark_entry(entry_id);
-- The links a person has reviewed, which are few: maintenance asks for them on
-- every first plan, and would otherwise read every link in the library.
CREATE INDEX part_mark_entry_reviewed ON part_mark_entry(entry_id) WHERE review_state<>'proposed';
-- Deleting a row pointed at looks for what points at it.
CREATE INDEX question_revision_derivation ON question_revision(derivation_run_id) WHERE derivation_run_id IS NOT NULL;
CREATE INDEX part_syllabus_tag_derivation ON part_syllabus_tag(derivation_run_id) WHERE derivation_run_id IS NOT NULL;
CREATE INDEX part_resource_resource ON part_resource(resource_id);
CREATE INDEX syllabus_crosswalk_source ON syllabus_crosswalk(source_node_id, target_node_id);
CREATE INDEX syllabus_crosswalk_target ON syllabus_crosswalk(target_node_id, source_node_id);
CREATE INDEX document_occurrence_container ON document_occurrence(container_document_id) WHERE container_document_id IS NOT NULL;
CREATE INDEX mark_scheme_authored ON mark_scheme(authored_revision_id) WHERE authored_revision_id IS NOT NULL;

-- Question-bank migration baseline: canonical maintenance job storage.
PRAGMA user_version = 1;
