-- Peep authoring v1. This is not a source question bank.
PRAGMA application_id = 1346715989; -- PEAU
PRAGMA user_version = 1;

CREATE TABLE authoring_state (
    singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
    publication TEXT NOT NULL,
    current_scheme TEXT,
    open_paper TEXT CHECK (open_paper IS NULL OR json_valid(open_paper))
) STRICT;

CREATE TABLE exam_draft (
    singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
    content TEXT NOT NULL CHECK (json_valid(content) AND json_type(content) = 'object')
) STRICT;

CREATE TABLE teaching_scheme (
    position INTEGER PRIMARY KEY CHECK (position >= 0),
    content TEXT NOT NULL CHECK (json_valid(content) AND json_type(content) = 'object')
) STRICT;
