function rows(database, sql, params = []) {
  return database.exec(sql, params)[0]?.values ?? [];
}

export const questionsPerPage = 20;

export function countQuestions(database) {
  return rows(database, "SELECT count(*) FROM question")[0][0];
}

const selectedParts = `
  WITH question_window AS (
    SELECT * FROM question ORDER BY id LIMIT ${questionsPerPage} OFFSET ?
  ), selected AS (
    SELECT q.id AS question_id, q.printed_label AS question_label, r.id AS revision_id, r.review_state,
      (SELECT d.original_filename FROM paper_document pd JOIN document d ON d.id = pd.document_id
       WHERE pd.paper_id = q.paper_id AND d.kind = 'question_paper' ORDER BY d.id LIMIT 1) AS source_name
    FROM question_window q LEFT JOIN question_revision r ON r.id = COALESCE(q.active_revision_id, (
      SELECT candidate.id FROM question_revision candidate
      WHERE candidate.question_id = q.id AND candidate.review_state IN ('approved', 'draft')
      ORDER BY candidate.review_state = 'approved' DESC, candidate.revision_number DESC LIMIT 1
    ))
  ), parts AS (
    SELECT selected.*, p.id AS part_id, p.parent_id, p.printed_label AS part_label, p.position
    FROM selected LEFT JOIN question_part p ON p.revision_id = selected.revision_id
  )
`;

export function readQuestions(database, offset) {
  const questions = new Map();
  const parts = new Map();
  for (const [questionId, questionLabel, state, partId, parentId, partLabel, source] of rows(database, selectedParts + `
    SELECT question_id, question_label, review_state, part_id, parent_id, part_label, source_name
    FROM parts ORDER BY question_id, position, part_id`, [offset])) {
    if (!questions.has(questionId)) questions.set(questionId, { label: questionLabel, state, source, parts: [] });
    if (partId == null) continue;
    parts.set(partId, { questionId, parentId, label: partLabel, text: [], choices: new Map(), answers: [], children: [] });
  }
  for (const [partId, id, label] of rows(database, selectedParts + `
    SELECT c.part_id, c.id, c.label FROM question_choice c JOIN parts p ON p.part_id = c.part_id
    ORDER BY c.part_id, c.position`, [offset])) {
    parts.get(partId).choices.set(id, { label, text: [] });
  }
  for (const [partId, choiceId, kind, text] of rows(database, selectedParts + `
    SELECT b.part_id, b.choice_id, b.kind, b.plain_text FROM content_block b JOIN parts p ON p.part_id = b.part_id
    ORDER BY b.part_id, b.position`, [offset])) {
    const part = parts.get(partId);
    const destination = choiceId == null ? part : part.choices.get(choiceId);
    destination.text.push(text || (["figure", "table", "graph", "equation"].includes(kind) ? "See the original PDF for this item." : ""));
  }
  for (const [partId, text] of rows(database, selectedParts + `
    SELECT l.part_id, m.answer_text FROM part_mark_entry l JOIN parts p ON p.part_id = l.part_id
    JOIN mark_entry m ON m.id = l.entry_id
    WHERE l.review_state <> 'rejected' AND m.answer_text IS NOT NULL ORDER BY m.position`, [offset])) {
    const answers = parts.get(partId).answers;
    if (!answers.includes(text)) answers.push(text);
  }
  for (const part of parts.values()) {
    const parent = parts.get(part.parentId);
    (parent ? parent.children : questions.get(part.questionId).parts).push(part);
  }
  return [...questions.values()];
}

function element(tag, text) {
  const item = document.createElement(tag);
  if (text) item.textContent = text;
  return item;
}

function renderPart(part, seen) {
  const section = element("div");
  if (seen.has(part)) return section;
  seen.add(part);
  if (part.parentId != null && part.label) section.append(element("h4", part.label));
  for (const text of part.text.filter(Boolean)) section.append(element("p", text));
  if (part.choices.size) {
    const choices = element("ul");
    for (const { label, text } of part.choices.values()) {
      choices.append(element("li", `${label}. ${text.filter(Boolean).join(" ")}`));
    }
    section.append(choices);
  }
  if (part.answers.length) {
    const answer = element("details");
    answer.append(element("summary", "Show answer"), ...part.answers.map((text) => element("p", text)));
    section.append(answer);
  }
  for (const child of part.children) section.append(renderPart(child, seen));
  return section;
}

export function renderQuestions(questions, offset) {
  return questions.map(({ label, state, parts, source }, index) => {
    const question = element("article");
    const heading = `Question ${label || offset + index + 1}`;
    question.append(element("h3", state === "draft" ? `${heading} · Draft` : heading));
    if (source) question.append(element("p", source));
    if (parts.length) {
      const seen = new Set();
      question.append(...parts.map((part) => renderPart(part, seen)));
    } else {
      question.append(element("p", "No question text is available."));
    }
    return question;
  });
}
