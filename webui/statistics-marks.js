// Read the same printed totals as the browser list. An unmarked MCQ's
// share must be calculated across the whole paper, never a filtered page.
import { questionMarks, sharedMarks } from "./question-summary.js";
import { rows } from "./question-rows.js";
import { shownRevision } from "./shown-revision.js";
import { aboutOf } from "./syllabus-tags.js";

function partsOf(db, revisions) {
  const parts = new Map(), roots = new Map();
  for (const [id, revision, parent, path, marks] of rows(db, `SELECT id, revision_id, parent_id, part_path, maximum_marks
      FROM question_part WHERE revision_id IN (SELECT value FROM json_each(?))`, [JSON.stringify(revisions)])) {
    parts.set(id, { revision, parent, path, marks, parts: [] });
    if (!roots.has(revision)) roots.set(revision, []);
  }
  for (const part of parts.values()) (parts.get(part.parent)?.parts ?? roots.get(part.revision)).push(part);
  return roots;
}

export function markReader(db) {
  const shares = new Map();
  return questions => {
    const roots = partsOf(db, questions.map(q => q.revision));
    const missing = new Set();
    for (const q of questions) {
      q.parts = roots.get(q.revision) ?? [];
      q.marks = questionMarks(q.parts);
      if (q.choice && q.marks == null && q.paper != null && !shares.has(q.paper)) missing.add(q.paper);
    }
    if (missing.size) {
      const all = rows(db, `SELECT q.paper_id, p.maximum_marks, r.id, EXISTS (
        SELECT 1 FROM question_part a JOIN question_choice c ON c.part_id=a.id WHERE a.revision_id=r.id)
        FROM question q JOIN paper p ON p.id=q.paper_id LEFT JOIN question_revision r ON r.id=${shownRevision("", "q", true)}
        WHERE q.paper_id IN (SELECT value FROM json_each(?))`, [JSON.stringify([...missing])]);
      const full = partsOf(db, all.map(row => row[2])), papers = new Map();
      for (const [paper, total, revision, choice] of all) {
        if (!papers.has(paper)) papers.set(paper, { total, items: [] });
        papers.get(paper).items.push({ marks: questionMarks(full.get(revision) ?? []), assessment: choice ? "multiple-choice" : null });
      }
      for (const [paper, { total, items }] of papers) shares.set(paper, total > 0 ? sharedMarks(items, total) : null);
    }
    for (const q of questions) if (q.choice && q.marks == null && shares.get(q.paper)) {
      q.marks = shares.get(q.paper);
      q.inferred = true;
    }
  };
}

// Prefer the split printed on the subparts when it accounts for the total.
// A combined task's marks are shared equally, not credited in full twice.
export function allocateMarks({ parts, marks, names, tags }, give) {
  if (marks == null) return;
  const main = tags.filter(tag => names.includes(tag.topic));
  function split(branches, amount, fallback) {
    if (branches.length && questionMarks(branches) === amount) {
      for (const part of branches) {
        const matched = part.path ? aboutOf({ paths: [part.path] }, main, "topic") : [];
        split(part.parts, questionMarks([part]), matched.length ? matched : fallback);
      }
    } else if (fallback.length) {
      for (const name of fallback) give(name, amount / fallback.length);
    } else give("Untagged", amount);
  }
  split(parts, marks, names);
}
