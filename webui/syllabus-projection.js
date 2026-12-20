// A reviewed `syllabus` reading (schema/ai-document, contract v1) projected into
// the library's syllabus tables. Pure: no DOM, no files. The review dialog reads
// the plan; the library worker writes it inside its own transaction.
//
// Only node kinds the syllabus_node table can hold faithfully are projected.
// Components, routes, guidance, rules and the rest stay in the stored reading
// until the schema can represent them (README: never force them into topic).

export const PROJECTED_KINDS = ["discipline", "topic", "outcome", "assessment_objective", "skill"];
const ID = /^[A-Za-z0-9][A-Za-z0-9_.:/-]*$/;
const SHA256 = /^[0-9a-f]{64}$/;

// Original 0654-style sets map onto the existing tier column; anything else
// (0580 Extended, English) has no tier rather than an invented equivalence.
function tierOf(sets) {
  const known = new Set(sets);
  if (![...known].every((set) => set === "core" || set === "supplement")) return null;
  if (known.size === 2) return "shared";
  return known.has("core") ? "core" : known.has("supplement") ? "supplement" : null;
}

// Prose as written; LaTeX kept as data, delimited so it is not mistaken for prose.
function blockText(blocks) {
  const lines = [];
  for (const block of blocks ?? []) {
    if (block.text) lines.push(block.text);
    if (block.latex) lines.push(`\\(${block.latex}\\)`);
  }
  return lines.join("\n").trim() || null;
}

// Read and check a response. Returns { response, errors, warnings, plan }; plan
// is null when there are errors. Structural checks only: the Python validator
// (tools/validate_ai_document.py) remains the full JSON Schema check, and no
// check here proves the transcription is right.
export function readSyllabusReading(text) {
  const errors = [], warnings = [];
  let response;
  try { response = JSON.parse(text); } catch (error) { return { errors: ["Not valid JSON: " + error.message], warnings, plan: null }; }
  const fail = (message) => { errors.push(message); return { response, errors, warnings, plan: null }; };
  if (!response || typeof response !== "object" || Array.isArray(response)) return fail("The reading is not a JSON object.");
  if (response.contract !== "peep.ai-document" || response.contract_version !== 1) return fail("This is not a Peep document reading (contract peep.ai-document, version 1).");
  if (response.profile?.name !== "syllabus" || response.profile?.version !== 1) return fail(`Expected a syllabus reading (profile syllabus, version 1), not ${response.profile?.name ?? "an unknown profile"}.`);
  for (const field of ["sources", "nodes", "relations", "coverage", "issues"])
    if (!Array.isArray(response[field])) return fail(`Missing ${field} list.`);
  const producer = response.producer;
  if (!producer || !["external_ai", "api_ai", "human"].includes(producer.mode)) return fail("Missing or unknown producer.");

  const sources = new Map();
  for (const source of response.sources) {
    if (!ID.test(source?.id ?? "") || sources.has(source.id)) errors.push(`Source ${source?.id ?? "?"} has a missing or repeated ID.`);
    else if (!SHA256.test(source.sha256 ?? "")) errors.push(`Source ${source.id} (${source.filename}) has no SHA-256, so it cannot be checked against its original.`);
    else sources.set(source.id, source);
  }
  if (!sources.size) errors.push("The reading names no source document.");
  const evidenceOk = (list, where) => {
    for (const item of list ?? []) {
      const source = sources.get(item?.source_id);
      if (!source) errors.push(`${where}: evidence names unknown source ${item?.source_id}.`);
      else if (!Number.isInteger(item.page_index) || item.page_index < 0 || (source.page_count && item.page_index >= source.page_count))
        errors.push(`${where}: page ${item.page_index} is outside ${source.filename}.`);
    }
  };

  const identity = response.syllabus?.identity;
  if (!identity) return fail("Missing syllabus identity.");
  evidenceOk(identity.evidence, "Identity");
  const years = [...new Set(identity.exam_years ?? [])].sort((a, b) => a - b);
  if (!identity.awarding_body || !identity.code) errors.push("The identity needs an awarding body and syllabus code.");
  if (!years.length || !years.every(Number.isInteger)) errors.push("The identity needs its examination years.");
  else if (years.at(-1) - years[0] + 1 !== years.length)
    errors.push(`Examination years ${years.join(", ")} are not continuous; a library edition is one span of years.`);
  // Unknown publisher versions are never filled in (README, historical identity).
  if (!identity.publication_version) errors.push("The identity has no publication version. Peep does not supply one.");
  const contentSets = new Set((response.syllabus.content_sets ?? []).map((set) => set.id));

  const byId = new Map();
  response.nodes.forEach((node, index) => {
    if (!ID.test(node?.id ?? "") || byId.has(node.id)) { errors.push(`Node ${index + 1} has a missing or repeated ID.`); return; }
    if (typeof node.kind !== "string" || !node.kind) errors.push(`Node ${node.id} has no kind.`);
    if (!Number.isInteger(node.position) || node.position < 0) errors.push(`Node ${node.id} has no position.`);
    for (const set of node.content_sets ?? []) if (!contentSets.has(set)) errors.push(`Node ${node.id} names undeclared content set ${set}.`);
    evidenceOk(node.evidence, `Node ${node.id}`);
    byId.set(node.id, node);
  });
  for (const node of byId.values()) {
    if (node.parent_id != null && !byId.has(node.parent_id)) errors.push(`Node ${node.id} has unknown parent ${node.parent_id}.`);
    const seen = new Set([node.id]);
    for (let parent = byId.get(node.parent_id); parent; parent = byId.get(parent.parent_id)) {
      if (seen.has(parent.id)) { errors.push(`Node ${node.id} is inside a parent cycle.`); break; }
      seen.add(parent.id);
    }
  }
  for (const relation of response.relations)
    if (!byId.has(relation?.from) || !byId.has(relation?.to)) errors.push(`A ${relation?.predicate ?? ""} relation names an unknown node.`);
  for (const entry of response.coverage)
    for (const id of entry?.node_ids ?? []) if (!byId.has(id)) errors.push(`Coverage ${entry.scope} names unknown node ${id}.`);
  if (errors.length) return { response, errors, warnings, plan: null };

  // Stable keys: printed labels (or titles) from the root, with the content
  // sets for outcomes that reuse a label across Core and Supplement. A later
  // reading of the same edition reaches the same keys, so nodes, and the tags
  // that point at them, are updated in place rather than duplicated.
  const children = new Map();
  for (const node of byId.values()) {
    const list = children.get(node.parent_id ?? null) ?? [];
    list.push(node);
    children.set(node.parent_id ?? null, list);
  }
  const nodes = [], kept = {};
  let skipped = 0;
  const count = (node) => { kept[node.kind] = (kept[node.kind] ?? 0) + 1; };
  const hide = (node) => { count(node); for (const child of children.get(node.id) ?? []) { if (PROJECTED_KINDS.includes(child.kind)) skipped++; hide(child); } };
  const visit = (parentId, parentKey, depth) => {
    const siblings = (children.get(parentId) ?? []).slice().sort((a, b) => a.position - b.position);
    const used = new Map();
    for (const node of siblings) {
      if (!PROJECTED_KINDS.includes(node.kind)) { hide(node); continue; }
      const label = (node.printed_label ?? node.title ?? "untitled").trim().replace(/\s+/g, " ").replaceAll("/", "∕");
      const sets = [...(node.content_sets ?? [])].sort();
      let segment = (sets.length ? sets.join("+") + ":" : "") + label;
      const repeat = (used.get(segment) ?? 0) + 1;
      used.set(segment, repeat);
      if (repeat > 1) segment += "#" + repeat;
      const key = parentKey == null ? segment : parentKey + "/" + segment;
      const text = blockText(node.blocks);
      nodes.push({
        localId: node.id, parentLocal: parentId, key, parentKey, depth, kind: node.kind,
        label: node.printed_label ?? null, position: node.position, tier: tierOf(sets),
        title: node.title ?? text?.split("\n")[0].slice(0, 200) ?? node.printed_label ?? "", text,
      });
      visit(node.id, key, depth + 1);
    }
  };
  visit(null, null, 0);
  if (!nodes.length) warnings.push("Nothing in this reading can be saved as syllabus content yet.");
  if (skipped) warnings.push(`${skipped} topic or outcome node(s) sit under content that is not saved yet, so they are kept only in the reading.`);
  for (const entry of response.coverage)
    if (entry.state !== "present") warnings.push(`${entry.scope}: ${entry.state.replace("_", " ")}${entry.reason ? ". " + entry.reason : ""}`);

  return {
    response, errors, warnings,
    plan: {
      identity: {
        board: identity.awarding_body, qualification: identity.qualification ?? null, code: identity.code,
        title: identity.title ?? null, first: years[0], last: years.at(-1), version: identity.publication_version,
        published: identity.published_date_text ?? null,
      },
      sources: [...sources.values()].map(({ id, filename, sha256, page_count }) => ({ key: id, filename, sha256, pages: page_count })),
      producer, nodes, kept, issues: response.issues.length,
      coverage: response.coverage.map(({ scope, state, reason }) => ({ scope, state, reason })),
    },
  };
}

const rows = (db, sql, params) => db.exec(sql, params)[0]?.values ?? [];
const one = (db, sql, params) => rows(db, sql, params)[0];
const lastId = (db) => one(db, "SELECT last_insert_rowid()")[0];

// Write an accepted reading. The caller holds the transaction and has checked
// each source against its original: verified maps source key to SHA-256.
// Returns a summary; repeating an identical reading changes nothing.
export function projectSyllabus(db, { text, payloadSha256, verified, receivedAt, reviewer }) {
  const { response, errors, plan } = readSyllabusReading(text);
  if (!plan) throw new Error(errors.join(" "));
  for (const source of plan.sources)
    if (verified?.[source.key] !== source.sha256) throw new Error(`${source.filename} has not been checked against its original.`);
  const earlier = one(db, "SELECT id FROM document_import_batch WHERE payload_sha256=?", [payloadSha256]);
  const { identity } = plan;
  if (earlier) return { already: true, batch: earlier[0], identity };

  // Syllabus: existing course rows keep their names unless still a placeholder.
  let syllabus = one(db, "SELECT id, qualification, title, code FROM syllabus WHERE awarding_body=? AND code=?", [identity.board, identity.code]);
  if (syllabus) {
    if (identity.qualification && syllabus[1] !== identity.qualification)
      throw new Error(`The library files ${identity.code} as ${syllabus[1]}, but this reading says ${identity.qualification}.`);
    if (identity.title && syllabus[2] === syllabus[3]) db.run("UPDATE syllabus SET title=? WHERE id=?", [identity.title, syllabus[0]]);
    syllabus = syllabus[0];
  } else {
    if (!identity.qualification || !identity.title) throw new Error("A new syllabus needs its qualification and title.");
    db.run("INSERT INTO syllabus (awarding_body, code, qualification, title) VALUES (?, ?, ?, ?)",
      [identity.board, identity.code, identity.qualification, identity.title]);
    syllabus = lastId(db);
  }
  let edition = one(db, `SELECT id FROM syllabus_edition WHERE syllabus_id=? AND first_exam_year=?
    AND last_exam_year=? AND publication_version=?`, [syllabus, identity.first, identity.last, identity.version])?.[0];
  const newEdition = edition == null;
  if (newEdition) {
    db.run("INSERT INTO syllabus_edition (syllabus_id, first_exam_year, last_exam_year, publication_version) VALUES (?, ?, ?, ?)",
      [syllabus, identity.first, identity.last, identity.version]);
    edition = lastId(db);
  }

  // Provenance as received. Missing model or prompt identity is stored as
  // unknown with the last model seen for this producer (native-formats D4);
  // Peep's own component versions are never copied onto someone else's work.
  const { producer } = plan;
  const kind = producer.mode === "human" ? "human" : "ai";
  const reference = producer.provider ?? (kind === "human" ? "human" : producer.mode.replace("_", "-"));
  const lastModel = one(db, `SELECT model_ref FROM derivation_run WHERE producer_ref=? AND model_ref IS NOT NULL
    AND model_ref<>'unknown' ORDER BY id DESC LIMIT 1`, [reference])?.[0] ?? null;
  db.run(`INSERT INTO derivation_run (purpose, producer_kind, producer_ref, model_ref, prompt_template_ref, prompt_sha256, configuration_json, created_at)
    VALUES ('syllabus-reading', ?, ?, ?, ?, ?, ?, ?)`, [kind, reference,
    producer.model ?? (kind === "ai" ? "unknown" : null), producer.prompt_template ?? null,
    producer.prompt_sha256 ?? (kind === "ai" ? "unknown" : null),
    JSON.stringify({ mode: producer.mode, produced_at: producer.produced_at ?? null, received_at: receivedAt,
      component_versions: producer.component_versions ?? {}, ...(producer.model ? {} : { last_identified_model: lastModel }) }),
    receivedAt]);
  const run = lastId(db);
  db.run(`INSERT INTO document_import_batch (contract_version, profile_name, profile_version, payload_json, payload_sha256,
      derivation_run_id, review_state, reviewed_by, reviewed_at, received_at) VALUES (?, ?, ?, ?, ?, ?, 'approved', ?, ?, ?)`,
    [response.contract_version, response.profile.name, response.profile.version, text, payloadSha256, run, reviewer, receivedAt, receivedAt]);
  const batch = lastId(db);
  for (const source of plan.sources) {
    const document = one(db, "SELECT d.id FROM document d JOIN local_file f ON f.id=d.file_id WHERE f.sha256=?", [source.sha256])?.[0] ?? null;
    db.run("INSERT INTO document_import_source (batch_id, source_key, sha256, original_filename, document_id) VALUES (?, ?, ?, ?, ?)",
      [batch, source.key, source.sha256, source.filename, document]);
  }

  // Nodes by key, parents first (the plan is in tree order). Existing nodes are
  // updated in place, so their tags, concepts and crosswalks stay attached;
  // nodes this reading does not mention are left alone (readings may be partial).
  const ids = new Map();
  let added = 0, updated = 0;
  for (const node of plan.nodes) {
    const parent = node.parentKey == null ? null : ids.get(node.parentKey);
    const values = [parent, node.label, node.position, node.kind, node.tier, node.title, node.text];
    const existing = one(db, "SELECT id FROM syllabus_node WHERE edition_id=? AND node_key=?", [edition, node.key])?.[0];
    if (existing != null) {
      db.run(`UPDATE syllabus_node SET parent_id=?, printed_label=?, position=?, kind=?, tier=?, title=?, outcome_text=?
        WHERE id=?`, [...values, existing]);
      ids.set(node.key, existing);
      updated++;
    } else {
      db.run(`INSERT INTO syllabus_node (parent_id, printed_label, position, kind, tier, title, outcome_text, edition_id, node_key)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, [...values, edition, node.key]);
      ids.set(node.key, lastId(db));
      added++;
    }
    db.run("INSERT INTO syllabus_node_projection (batch_id, local_id, node_id) VALUES (?, ?, ?)", [batch, node.localId, ids.get(node.key)]);
  }
  const total = one(db, "SELECT count(*) FROM syllabus_node WHERE edition_id=?", [edition])[0];
  const papers = one(db, "SELECT count(DISTINCT paper_id) FROM paper_entry WHERE edition_id=?", [edition])[0];
  return { batch, edition, newEdition, identity, added, updated, untouched: total - added - updated, papers, kept: plan.kept };
}
