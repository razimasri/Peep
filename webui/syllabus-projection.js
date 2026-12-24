// A reviewed `syllabus` reading (schema/ai-document, contract v1) projected into
// the library's syllabus tables. Pure: no DOM, no files. The review dialog reads
// the plan; the library worker writes it inside its own transaction.
//
// Node kinds the syllabus_node table can hold faithfully are projected there.
// Papers, entry routes and weightings go to the exam make-up tables. Every
// other node goes to syllabus_other under its own kind, to be reconciled when
// the schema gives it a home (README: never force them into topic).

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

const slug = (text) => String(text).trim().replace(/\s+/g, " ").replaceAll("/", "∕");
const near = (total, target) => Math.abs(total - target) <= 0.5;

// Exam make-up and everything else in a reading, in the shape the tables take.
// keyOf: local node ID → node_key of the nodes projected into syllabus_node.
function makeup(response, byId, children, keyOf, warnings) {
  const assessment = (node) => node.attributes?.["peep.assessment.v1"] ?? {};
  const rest = (object, used) => Object.fromEntries(Object.entries(object ?? {}).filter(([name, value]) => !used.includes(name) && value != null));
  const fill = (target, source) => { for (const [name, value] of Object.entries(source)) if (target[name] == null || target[name] === "" || (Array.isArray(target[name]) && !target[name].length)) target[name] = value; };

  // Papers by code. A paper described twice (overview, then details) is one
  // paper: the later description fills what the first left empty.
  const components = new Map(), byCode = new Map();
  for (const node of byId.values()) {
    if (node.kind !== "component") continue;
    const a = assessment(node), code = a.component_code == null ? "" : String(a.component_code).trim();
    if (!code) continue;
    const read = {
      code, label: node.printed_label ?? null, title: node.title ?? node.printed_label ?? "Paper " + code, method: a.method ?? null,
      duration: a.duration_minutes ?? null, marks: a.maximum_marks ?? null, questionCount: a.question_count ?? null,
      questionFormat: a.question_format ?? null, sets: [...(node.content_sets ?? [])].sort(), gradeRange: a.grade_range ?? null,
      weight: a.weight_percent ?? null, approximate: Boolean(a.weight_approximate), text: blockText(node.blocks),
      details: rest(a, ["component_code", "method", "duration_minutes", "maximum_marks", "question_count", "question_format", "grade_range", "weight_percent", "weight_approximate"]),
    };
    const first = byCode.get(code);
    if (first) { const { details, ...fields } = read; fill(first, fields); fill(first.details, details); }
    else byCode.set(code, read);
    components.set(node.id, byCode.get(code));
  }

  // Routes with their papers; a choice group's papers are alternatives.
  const routes = [], groupsUsed = new Set(), routeKeys = new Set();
  const from = (id, predicate) => response.relations.filter((relation) => relation.from === id && relation.predicate === predicate).map((relation) => byId.get(relation.to));
  for (const node of byId.values()) {
    if (node.kind !== "route") continue;
    let key = slug(node.printed_label ?? node.title ?? node.id);
    while (routeKeys.has(key)) key += "#";
    routeKeys.add(key);
    const members = new Map();
    for (const target of from(node.id, "includes")) {
      if (components.has(target.id)) members.set(components.get(target.id).code, "");
      else if (target.kind === "choice_group") {
        groupsUsed.add(target.id);
        for (const option of from(target.id, "option")) if (components.has(option.id)) members.set(components.get(option.id).code, slug(target.title ?? target.printed_label ?? target.id));
      }
    }
    routes.push({ localId: node.id, key, title: node.title ?? key, description: blockText(node.blocks), gradeRange: assessment(node).grade_range ?? null,
      sets: [...(node.content_sets ?? [])].sort(), details: rest(node.attributes?.["peep.route.v1"], []),
      members: [...members].map(([code, group]) => ({ code, group })) });
  }

  // Weightings: a paper's or an objective's share of the qualification, and
  // an objective's share of one paper. The last statement of a pair stands.
  const weightings = new Map();
  const weigh = (code, objective, percentage, approximate) => {
    if (typeof percentage !== "number") return;
    weightings.set(JSON.stringify([code, objective]), { code, objective, percentage, approximate: Boolean(approximate) });
  };
  for (const paper of byCode.values()) weigh(paper.code, null, paper.weight, paper.approximate);
  const objectives = new Map();
  for (const node of byId.values()) {
    if (node.kind !== "assessment_objective" || !keyOf.has(node.id)) continue;
    objectives.set(node.id, keyOf.get(node.id));
    const own = node.attributes?.["peep.objective.v1"];
    if (own) weigh(null, keyOf.get(node.id), own.weight_percent, own.weight_approximate);
  }
  for (const relation of response.relations) {
    const weight = relation.attributes?.["peep.weight.v1"];
    if (!weight || !["weighting", "weights"].includes(relation.predicate)) continue;
    const [objective, paper] = objectives.has(relation.from) ? [relation.from, relation.to] : [relation.to, relation.from];
    if (objectives.has(objective) && components.has(paper)) weigh(components.get(paper).code, objectives.get(objective), weight.percentage, weight.approximate);
  }
  const weights = [...weightings.values()];

  // Sums a reviewer would otherwise have to add up by hand.
  const share = new Map(weights.filter((w) => w.objective == null).map((w) => [w.code, w.percentage]));
  for (const route of routes) {
    if (!route.members.length) { warnings.push(`Route ${route.title} names no papers.`); continue; }
    if (!route.members.every((member) => share.has(member.code))) continue;
    const groups = new Map();
    let total = 0;
    for (const member of route.members) {
      if (!member.group) total += share.get(member.code);
      else groups.set(member.group, [...(groups.get(member.group) ?? []), share.get(member.code)]);
    }
    for (const [group, values] of groups) {
      if (new Set(values).size > 1) warnings.push(`Route ${route.title}: the alternatives in “${group}” have different weightings (${values.join(", ")}%).`);
      total += values[0];
    }
    if (!near(total, 100)) warnings.push(`Route ${route.title}: its papers' weightings add up to ${total}%, not 100%.`);
  }
  const overall = weights.filter((w) => w.code == null);
  if (overall.length && !near(overall.reduce((sum, w) => sum + w.percentage, 0), 100))
    warnings.push(`The assessment objectives' weightings add up to ${overall.reduce((sum, w) => sum + w.percentage, 0)}%, not 100%.`);
  for (const paper of byCode.values()) {
    const within = weights.filter((w) => w.code === paper.code && w.objective != null);
    if (within.length && !near(within.reduce((sum, w) => sum + w.percentage, 0), 100))
      warnings.push(`Paper ${paper.code}: its assessment objectives add up to ${within.reduce((sum, w) => sum + w.percentage, 0)}%, not 100%.`);
  }
  if (byCode.size && !routes.length) warnings.push("The reading describes papers but no entry route (which papers a candidate takes).");

  // Everything else, in tree order so parents come first.
  const other = [], otherKeys = new Map(), used = new Map();
  const walk = (parentId, path) => {
    for (const node of (children.get(parentId) ?? []).slice().sort((a, b) => a.position - b.position)) {
      const step = (path ? path + "/" : "") + slug(node.printed_label ?? node.title ?? "untitled");
      const homed = keyOf.has(node.id) || components.has(node.id) || node.kind === "route" || groupsUsed.has(node.id);
      if (!homed) {
        const mark = node.attributes?.["peep.other.v1"];
        const category = node.kind === "other" ? slug(mark?.category ?? "other") : node.kind;
        let key = category + ":" + step;
        const repeat = (used.get(key) ?? 0) + 1;
        used.set(key, repeat);
        if (repeat > 1) key += "#" + repeat;
        otherKeys.set(node.id, key);
        const text = blockText(node.blocks);
        other.push({ localId: node.id, key, category, parentNodeKey: keyOf.get(node.parent_id) ?? null, parentOtherKey: otherKeys.get(node.parent_id) ?? null,
          position: node.position, label: node.printed_label ?? null, title: node.title ?? text?.split("\n")[0].slice(0, 200) ?? node.printed_label ?? category,
          text, reason: mark?.reason ?? null,
          data: { content_sets: node.content_sets ?? [], attributes: node.attributes ?? {}, blocks: node.blocks ?? [], evidence: node.evidence ?? [] } });
      }
      walk(node.id, step);
    }
  };
  walk(null, "");
  return { components: [...byCode.values()], routes, weightings: weights, other };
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
  if (skipped) warnings.push(`${skipped} topic or outcome node(s) sit under content with no table of its own, so they are saved under Other, not in the syllabus tree.`);
  const extra = makeup(response, byId, children, new Map(nodes.map((node) => [node.localId, node.key])), warnings);
  if (!nodes.length && !extra.components.length && !extra.routes.length && !extra.other.length) warnings.push("Nothing in this reading can be saved.");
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
      producer, nodes, kept, makeup: extra, issues: response.issues.length,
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

  // Exam make-up, kept by key like the nodes. A reading of a few pages may name
  // a paper or objective saved by an earlier reading, so both are looked up.
  const { components, routes, weightings, other } = plan.makeup;
  const json = (value) => JSON.stringify(value ?? {});
  const upsert = (table, where, whereValues, columns, values) => {
    const existing = one(db, `SELECT id FROM ${table} WHERE ${where}`, whereValues)?.[0];
    if (existing != null) { db.run(`UPDATE ${table} SET ${columns.map((column) => column + "=?").join(", ")} WHERE id=?`, [...values, existing]); return existing; }
    db.run(`INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`, values);
    return lastId(db);
  };
  for (const paper of components)
    upsert("syllabus_component", "edition_id=? AND component_code=?", [edition, paper.code],
      ["edition_id", "component_code", "printed_label", "title", "method", "duration_minutes", "maximum_marks", "question_count", "question_format",
        "content_sets_json", "grade_range", "details_json", "batch_id"],
      [edition, paper.code, paper.label, paper.title, paper.method, paper.duration, paper.marks, paper.questionCount, paper.questionFormat,
        JSON.stringify(paper.sets), paper.gradeRange, json({ ...paper.details, ...(paper.text ? { text: paper.text } : {}) }), batch]);
  const componentId = (code) => one(db, "SELECT id FROM syllabus_component WHERE edition_id=? AND component_code=?", [edition, code])?.[0];
  const nodeId = (key) => ids.get(key) ?? one(db, "SELECT id FROM syllabus_node WHERE edition_id=? AND node_key=?", [edition, key])?.[0];
  for (const route of routes) {
    const id = upsert("syllabus_route", "edition_id=? AND route_key=?", [edition, route.key],
      ["edition_id", "route_key", "title", "description", "grade_range", "content_sets_json", "details_json", "batch_id"],
      [edition, route.key, route.title, route.description, route.gradeRange, JSON.stringify(route.sets), json(route.details), batch]);
    // A route's papers are restated whole by the reading that describes it.
    if (route.members.length) db.run("DELETE FROM syllabus_route_component WHERE route_id=?", [id]);
    for (const member of route.members)
      db.run("INSERT INTO syllabus_route_component (route_id, component_id, choice_group) VALUES (?, ?, ?)", [id, componentId(member.code), member.group]);
  }
  let unplaced = 0;
  for (const weight of weightings) {
    const component = weight.code == null ? null : componentId(weight.code);
    const objective = weight.objective == null ? null : nodeId(weight.objective);
    if ((weight.code != null && component == null) || (weight.objective != null && objective == null)) { unplaced++; continue; }
    upsert("syllabus_weighting", "edition_id=? AND coalesce(component_id, 0)=? AND coalesce(objective_node_id, 0)=?", [edition, component ?? 0, objective ?? 0],
      ["edition_id", "component_id", "objective_node_id", "percentage", "approximate", "batch_id"],
      [edition, component, objective, weight.percentage, weight.approximate ? 1 : 0, batch]);
  }
  // Other content keeps its reconciliation state when a later reading restates it.
  const otherIds = new Map();
  for (const item of other) {
    const parentOther = item.parentOtherKey == null ? null : otherIds.get(item.parentOtherKey) ?? null;
    otherIds.set(item.key, upsert("syllabus_other", "edition_id=? AND item_key=?", [edition, item.key],
      ["edition_id", "item_key", "category", "parent_node_id", "parent_other_id", "position", "printed_label", "title", "content_text", "reason", "data_json", "batch_id"],
      [edition, item.key, item.category, item.parentNodeKey == null ? null : nodeId(item.parentNodeKey) ?? null, parentOther, item.position, item.label,
        item.title, item.text, item.reason, json(item.data), batch]));
  }
  const total = one(db, "SELECT count(*) FROM syllabus_node WHERE edition_id=?", [edition])[0];
  const papers = one(db, "SELECT count(DISTINCT paper_id) FROM paper_entry WHERE edition_id=?", [edition])[0];
  return { batch, edition, newEdition, identity, added, updated, untouched: total - added - updated, papers, kept: plan.kept,
    makeup: { components: components.length, routes: routes.length, weightings: weightings.length - unplaced, unplaced, other: other.length } };
}
