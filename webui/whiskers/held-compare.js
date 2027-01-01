// A held update, shown beside what is saved (held-compare dialog). Reads the
// library and never writes to it: the new reading is made again, not kept.
import { glyphAssignments, hasTable } from "./maintenance.js";
import { rows } from "./records.js";
import { digest } from "./catalogue.js";
import { extractWithGlyphs } from "./private-append.js";

// One question as the dialog compares it: its parts, choices, marks and text.
function summarise(key, label, parts, choices, blocks) {
  const top = parts.filter(p => p.parent_id == null);
  const marks = top.every(p => p.maximum_marks != null) ? top.reduce((sum, p) => sum + p.maximum_marks, 0) : null;
  const path = new Map(parts.map(p => [p.id, p.part_path]));
  const choice = new Map(choices.map(c => [c.id, c.label]));
  return {
    key, label, marks,
    parts: parts.map(p => ({ path: p.part_path, label: p.printed_label, marks: p.maximum_marks })),
    choices: choices.map(c => (path.get(c.part_id) ? path.get(c.part_id) + " " : "") + c.label),
    text: blocks.filter(b => b.plain_text).map(b => (b.choice_id != null ? `(${choice.get(b.choice_id)}) ` : "") + b.plain_text),
  };
}

const inList = ids => `(${ids.map(() => "?").join(",") || "NULL"})`;

// The saved questions of the paper this original belongs to, as shown: the
// active revision, with what people added to each question.
function savedQuestions(db, hash) {
  const [paper] = rows(db, `SELECT pd.paper_id AS id, p.maximum_marks FROM local_file f JOIN document d ON d.file_id=f.id
    JOIN paper_document pd ON pd.document_id=d.id JOIN paper p ON p.id=pd.paper_id
    WHERE f.sha256=? AND d.kind='question_paper' LIMIT 1`, [hash]);
  if (!paper) throw new Error("This original is not a saved question paper.");
  const questions = rows(db, `SELECT id,source_key,printed_label,coalesce(active_revision_id,
      (SELECT id FROM question_revision WHERE question_id=question.id ORDER BY revision_number DESC LIMIT 1)) AS revision
    FROM question WHERE paper_id=? ORDER BY id`, [paper.id]);
  const revisions = questions.map(q => q.revision).filter(id => id != null);
  const parts = rows(db, `SELECT id,revision_id,parent_id,part_path,printed_label,maximum_marks FROM question_part
    WHERE revision_id IN ${inList(revisions)} ORDER BY position`, revisions);
  const partIds = parts.map(p => p.id);
  const choices = rows(db, `SELECT id,part_id,label FROM question_choice WHERE part_id IN ${inList(partIds)} ORDER BY part_id,position`, partIds);
  const blocks = rows(db, `SELECT part_id,choice_id,plain_text FROM content_block WHERE part_id IN ${inList(partIds)}
    ORDER BY part_id,position`, partIds);
  const ids = questions.map(q => q.id);
  const count = (table, where = "") => new Map(hasTable(db, table) ? rows(db, `SELECT question_id AS id,count(*) AS n FROM ${table}
    WHERE question_id IN ${inList(ids)}${where} GROUP BY question_id`, ids).map(r => [r.id, r.n]) : []);
  const peep = " AND origin IN ('ai','rule') AND review_state='proposed'";
  const tags = count("part_syllabus_tag", " AND review_state<>'superseded' AND NOT (origin IN ('ai','rule') AND review_state='proposed')");
  const peepTags = count("part_syllabus_tag", peep), flags = count("question_flag"), checks = count("question_check");
  return {
    total: paper.maximum_marks,
    questions: questions.map(q => {
      const own = parts.filter(p => p.revision_id === q.revision), mine = new Set(own.map(p => p.id));
      return {
        ...summarise(q.source_key, q.printed_label, own, choices.filter(c => mine.has(c.part_id)), blocks.filter(b => mine.has(b.part_id))),
        work: { tags: tags.get(q.id) ?? 0, peepTags: peepTags.get(q.id) ?? 0, flags: flags.get(q.id) ?? 0, checks: checks.get(q.id) ?? 0 },
      };
    }),
  };
}

function newQuestions(snapshot) {
  const { question, question_revision, question_part, question_choice, content_block, paper } = snapshot.records;
  return {
    total: paper[0]?.maximum_marks ?? null,
    status: snapshot.status,
    questions: question.map(q => {
      const revision = question_revision.find(r => r.question_id === q.id);
      const own = question_part.filter(p => p.revision_id === revision?.id), mine = new Set(own.map(p => p.id));
      return summarise(q.source_key, q.printed_label, own, question_choice.filter(c => mine.has(c.part_id)),
        content_block.filter(b => mine.has(b.part_id)));
    }),
  };
}

// image: the library, whole or read in pieces; data: the paper's original.
export async function compareHeld(image, data, filename, adapters, options = {}) {
  const hash = await digest(data);
  const db = new adapters.SQL.Database(image);
  let saved, glyphs;
  try {
    db.run("PRAGMA query_only=ON");
    saved = savedQuestions(db, hash);
    glyphs = glyphAssignments(db);
  } finally { db.close(); }
  const snapshot = await extractWithGlyphs(data, filename, adapters, options, glyphs);
  return { saved, fresh: newQuestions(snapshot) };
}
