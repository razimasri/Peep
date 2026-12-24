// A reviewed `syllabus` reading (schema/ai-document, contract v1) projected into
// the library's syllabus tables. Pure: no DOM, no files. The review dialog reads
// the plan; the library worker writes it inside its own transaction.
//
// Node kinds the syllabus_node table can hold faithfully are projected there.
// Papers, entry routes and weightings go to the exam make-up tables. Every
// other node goes to syllabus_other under its own kind, to be reconciled when
// the schema gives it a home (README: never force them into topic). Content
// sets, tracks, each node's details and the links between all of these are
// saved under the reading's own names.

import { identityProblems, suggestIdentity } from "./syllabus-identity.js";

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

const has = (value) => value != null && value !== "";
const levelOf = (route) => {
  const name = `${route.printed_label ?? ""} ${route.title ?? ""}`;
  return /\bHL\b|higher level/i.test(name) ? "H" : /\bSL\b|standard level/i.test(name) ? "S" : null;
};

// The code each described paper is filed under: local node ID → code. Two levels
// may set different papers under one printed number (IB SL and HL Paper 1).
// IB papers take the library's own codes, level then number (HP1A). Elsewhere a
// number whose descriptions disagree between routes is told apart by its route. A
// component a route includes but no number names (internal assessment) keeps its
// printed label, so that its share of the qualification is not lost.
function paperCodes(response, byId, board) {
  const papers = [...byId.values()].filter((node) => node.kind === "component");
  const routesOf = new Map(papers.map((node) => [node.id, new Set()]));
  const parts = new Map();
  const partOf = (child, parent) => { if (routesOf.has(child) && routesOf.has(parent)) parts.set(child, [...(parts.get(child) ?? []), parent]); };
  for (const node of papers) partOf(node.id, node.parent_id);
  const reach = (id, route, seen = new Set()) => {
    if (seen.has(id)) return;
    seen.add(id);
    routesOf.get(id)?.add(route);
    for (const relation of response.relations)
      if (relation.from === id && (relation.predicate === "option" || (id === route && relation.predicate === "includes"))) reach(relation.to, route, seen);
  };
  for (const node of byId.values()) if (node.kind === "route") reach(node.id, node.id);
  for (const relation of response.relations) if (relation.predicate === "part_of") partOf(relation.from, relation.to);
  // A booklet belongs to the routes of the paper it is part of.
  for (let changed = true; changed;) {
    changed = false;
    for (const [child, parents] of parts) for (const parent of parents) for (const route of routesOf.get(parent))
      if (!routesOf.get(child).has(route)) { routesOf.get(child).add(route); changed = true; }
  }
  const printed = (node) => String(node.attributes?.["peep.assessment.v1"]?.component_code ?? "").trim();
  const sameRoutes = (a, b) => a.size === b.size && [...a].every((route) => b.has(route));
  const facts = (node) => {
    const a = node.attributes?.["peep.assessment.v1"] ?? {};
    return [a.duration_minutes, a.maximum_marks, a.question_count, a.weight_percent, node.content_sets?.length ? [...node.content_sets].sort().join("+") : null];
  };
  const disagree = (a, b) => facts(a).some((value, index) => has(value) && has(facts(b)[index]) && value !== facts(b)[index]);
  const routeNames = (routes) => [...routes].map((route) => slug(byId.get(route).printed_label ?? byId.get(route).title ?? route)).join(", ");
  const codes = new Map();
  const assign = (node) => {
    if (codes.has(node.id)) return codes.get(node.id);
    codes.set(node.id, null);
    const code = printed(node), routes = routesOf.get(node.id);
    let result;
    if (!code) {
      // An unnumbered part of a paper (Section A) is named after its paper, so
      // that two levels' sections stay apart.
      const label = slug(node.printed_label ?? node.title ?? node.id);
      const parent = (parts.get(node.id) ?? []).map((id) => assign(byId.get(id))).find(Boolean);
      // One label for components that differ between routes (internal assessment
      // worth 30% at SL and 20% at HL) is told apart by route, like a number.
      const apart = !parent && routes.size && papers.some((other) => other !== node && !printed(other) && routesOf.get(other.id).size &&
        slug(other.printed_label ?? other.title ?? other.id) === label && !sameRoutes(routes, routesOf.get(other.id)) && disagree(node, other));
      result = parent ? `${parent} ${label}` : apart ? `${label} (${routeNames(routes)})` : routes.size ? label : null;
    } else {
      const levels = board === "IB" && /^\d[A-Z]?$/i.test(code) ? new Set([...routes].map((route) => levelOf(byId.get(route))).filter(Boolean)) : new Set();
      const split = routes.size && papers.some((other) => other !== node && printed(other) === code && routesOf.get(other.id).size &&
        !sameRoutes(routes, routesOf.get(other.id)) && disagree(node, other));
      result = levels.size ? (levels.size > 1 ? "B" : [...levels][0]) + "P" + code.toUpperCase()
        : split ? `${code} (${routeNames(routes)})` : code;
    }
    codes.set(node.id, result);
    return result;
  };
  for (const node of papers) assign(node);
  return { codes, parts };
}

// "Paper HP1A", but "Internal assessment" as it is.
export const paperName = (code) => /^[A-Z]{0,2}\d/.test(code) ? "Paper " + code : code;
// A paper's label and title without saying the label twice.
export const paperTitle = ({ code, label, title }) => !label || title?.startsWith(label) ? title ?? paperName(code) : `${label} ${title ?? ""}`.trim();
// The columns of a weighting table: each assessment objective, or group of
// objectives weighted together, that a weighting names. labelOf: objective → label.
export function objectiveGroups(weightings, labelOf) {
  const groups = new Map();
  for (const weight of weightings) if (weight.objectives.length) groups.set(weight.objectives.join("\n"), weight.objectives.map(labelOf).join(" + "));
  return [...groups].map(([key, label]) => ({ key, label })).sort((a, b) => a.label.localeCompare(b.label));
}

// Exam make-up and everything else in a reading, in the shape the tables take.
// keyOf: local node ID → node_key of the nodes projected into syllabus_node.
function makeup(response, byId, children, keyOf, board, warnings) {
  const assessment = (node) => node.attributes?.["peep.assessment.v1"] ?? {};
  const rest = (object, used) => Object.fromEntries(Object.entries(object ?? {}).filter(([name, value]) => !used.includes(name) && value != null));
  const fill = (target, source) => { for (const [name, value] of Object.entries(source)) if (target[name] == null || target[name] === "" || (Array.isArray(target[name]) && !target[name].length)) target[name] = value; };

  // Papers by code. A paper described twice (overview, then details) is one
  // paper: the later description fills what the first left empty.
  const components = new Map(), byCode = new Map(), { codes, parts } = paperCodes(response, byId, board);
  for (const node of byId.values()) {
    if (node.kind !== "component") continue;
    const a = assessment(node), code = codes.get(node.id);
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
  // The paper a booklet or section is part of.
  for (const [id, paper] of components) {
    const parent = (parts.get(id) ?? []).map((other) => components.get(other)?.code).find((code) => code && code !== paper.code);
    if (parent) paper.parentCode ??= parent;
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

  const routeKeyOf = new Map(routes.map((route) => [route.localId, route.key]));

  // Weightings: a paper's share of the qualification, and the share of the
  // qualification or of one paper that an objective has, alone or weighted
  // together with others ("AO1 + AO2"). The last statement of a pair stands.
  const weightings = new Map(), placed = new Set();
  const weigh = (code, keys, percentage, approximate) => {
    if (typeof percentage !== "number") return false;
    const objectives = [...new Set(keys)].sort();
    weightings.set(JSON.stringify([code, objectives]), { code, objectives, percentage, approximate: Boolean(approximate) });
    return true;
  };
  for (const paper of byCode.values()) weigh(paper.code, [], paper.weight, paper.approximate);
  const objectives = new Map();
  for (const node of byId.values()) {
    if (node.kind !== "assessment_objective" || !keyOf.has(node.id)) continue;
    objectives.set(node.id, keyOf.get(node.id));
    const own = node.attributes?.["peep.objective.v1"];
    if (own) weigh(null, [keyOf.get(node.id)], own.weight_percent, own.weight_approximate);
  }
  for (const relation of response.relations) {
    const weight = relation.attributes?.["peep.weight.v1"];
    if (!weight || !["weighting", "weights"].includes(relation.predicate)) continue;
    const [objective, paper] = objectives.has(relation.from) ? [relation.from, relation.to] : [relation.to, relation.from];
    const together = [objective, ...(weight.joint_with ?? [])];
    if (together.every((id) => objectives.has(id)) && components.has(paper) &&
      weigh(components.get(paper).code, together.map((id) => objectives.get(id)), weight.percentage, weight.approximate)) placed.add(relation);
  }
  const weights = [...weightings.values()];

  // Sums a reviewer would otherwise have to add up by hand.
  const share = new Map(weights.filter((w) => !w.objectives.length).map((w) => [w.code, w.percentage]));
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
    const within = weights.filter((w) => w.code === paper.code && w.objectives.length);
    if (within.length && !near(within.reduce((sum, w) => sum + w.percentage, 0), 100)) {
      const without = [...objectives].filter(([, key]) => !within.some((w) => w.objectives.includes(key))).map(([id]) => byId.get(id).printed_label ?? byId.get(id).title);
      warnings.push(`${paperName(paper.code)}: its assessment objectives add up to ${within.reduce((sum, w) => sum + w.percentage, 0)}%, not 100%.` +
        (without.length ? ` The reading gives none of its own to ${without.join(", ")}.` : ""));
    }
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
          parentComponentCode: components.get(node.parent_id)?.code ?? null, parentRouteKey: routeKeyOf.get(node.parent_id) ?? null,
          position: node.position, label: node.printed_label ?? null, title: node.title ?? text?.split("\n")[0].slice(0, 200) ?? node.printed_label ?? category,
          text, reason: mark?.reason ?? null,
          data: { content_sets: node.content_sets ?? [], attributes: node.attributes ?? {}, blocks: node.blocks ?? [], evidence: node.evidence ?? [] } });
      }
      walk(node.id, step);
    }
  };
  walk(null, "");

  // Links between whatever each end was saved as. Route membership and
  // weightings are already in their own tables.
  const refOf = (id) => keyOf.has(id) ? ["node", keyOf.get(id)] : components.has(id) ? ["component", components.get(id).code]
    : routeKeyOf.has(id) ? ["route", routeKeyOf.get(id)] : otherKeys.has(id) ? ["other", otherKeys.get(id)] : null;
  const relations = new Map();
  let unlinked = 0;
  for (const relation of response.relations) {
    if (placed.has(relation)) continue;
    if (relation.predicate === "includes" && routeKeyOf.has(relation.from) && (components.has(relation.to) || groupsUsed.has(relation.to))) continue;
    if (relation.predicate === "option" && groupsUsed.has(relation.from)) continue;
    const from = refOf(relation.from), to = refOf(relation.to);
    if (!from || !to) { unlinked++; continue; }
    if (from[0] === to[0] && from[1] === to[1]) continue;
    relations.set(JSON.stringify([relation.predicate, from, to]), { from, to, predicate: relation.predicate,
      basis: relation.basis === "explicit" ? "explicit" : "inferred", data: { attributes: relation.attributes ?? {}, evidence: relation.evidence ?? [] } });
  }
  if (unlinked) warnings.push(`${unlinked} link(s) name a choice of papers, which has no row of its own, so they are not saved.`);
  return { components: [...byCode.values()], routes, weightings: weights, other, relations: [...relations.values()] };
}

// Read and check a response. confirmed: the edition a person confirmed
// (syllabus-identity.js); without it the suggested one is used. known: the
// library's syllabuses. Returns { response, errors, warnings, plan, suggested,
// problems }; plan is null when there are errors, and cannot be saved while
// problems lists identity values still to enter. Structural checks only: the Python validator
// (tools/validate_ai_document.py) remains the full JSON Schema check, and no
// check here proves the transcription is right.
export function readSyllabusReading(text, { confirmed = null, known = [] } = {}) {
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

  // What the source does not print is asked for, not refused.
  const printed = response.syllabus?.identity ?? {};
  evidenceOk(printed.evidence, "Identity");
  const suggested = suggestIdentity(printed, known);
  const identity = confirmed ?? suggested.values;
  const problems = identityProblems(identity);
  const contentSets = new Set((response.syllabus?.content_sets ?? []).map((set) => set.id));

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
    if (!byId.has(relation?.from) || !byId.has(relation?.to) || (relation.attributes?.["peep.weight.v1"]?.joint_with ?? []).some((id) => !byId.has(id)))
      errors.push(`A ${relation?.predicate ?? ""} relation names an unknown node.`);
  for (const track of response.syllabus?.tracks ?? [])
    for (const set of track.includes_content_sets ?? []) if (!contentSets.has(set)) errors.push(`Track ${track.id} names undeclared content set ${set}.`);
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
        label: node.printed_label ?? null, position: node.position, tier: tierOf(sets), sets,
        title: node.title ?? text?.split("\n")[0].slice(0, 200) ?? node.printed_label ?? "", text,
        // Blocks are kept only where they hold more than the text column does.
        detail: { attributes: node.attributes ?? {}, evidence: node.evidence ?? [],
          ...((node.blocks ?? []).some((block) => block.data != null || block.latex) ? { blocks: node.blocks } : {}) },
      });
      visit(node.id, key, depth + 1);
    }
  };
  visit(null, null, 0);
  if (skipped) warnings.push(`${skipped} topic or outcome node(s) sit under content with no table of its own, so they are saved under Other, not in the syllabus tree.`);
  const extra = makeup(response, byId, children, new Map(nodes.map((node) => [node.localId, node.key])), identity.board, warnings);
  if (!nodes.length && !extra.components.length && !extra.routes.length && !extra.other.length) warnings.push("Nothing in this reading can be saved.");
  for (const entry of response.coverage)
    if (entry.state !== "present") warnings.push(`${entry.scope}: ${entry.state.replace("_", " ")}${entry.reason ? ". " + entry.reason : ""}`);

  return {
    response, errors, warnings, suggested, problems,
    plan: {
      identity: { ...identity, published: printed.published_date_text ?? null },
      sources: [...sources.values()].map(({ id, filename, sha256, page_count }) => ({ key: id, filename, sha256, pages: page_count })),
      producer, nodes, kept, makeup: extra, issues: response.issues.length,
      contentSets: (response.syllabus?.content_sets ?? []).map((set, position) => ({ key: set.id, label: set.label ?? set.id, position })),
      tracks: (response.syllabus?.tracks ?? []).map((track, position) => ({ key: track.id, label: track.label ?? track.id, position, sets: track.includes_content_sets ?? [] })),
      coverage: response.coverage.map(({ scope, state, reason }) => ({ scope, state, reason })),
    },
  };
}

const rows = (db, sql, params) => db.exec(sql, params)[0]?.values ?? [];
const one = (db, sql, params) => rows(db, sql, params)[0];
const lastId = (db) => one(db, "SELECT last_insert_rowid()")[0];

// The library's papers a saved edition applies to: those of its syllabus whose
// exam year its span covers and no later saved edition's does. Returns
// { total, codes: { component code: papers } }.
export function editionPapers(db, edition) {
  const span = one(db, `SELECT e.syllabus_id, s.first_exam_year, s.last_exam_year FROM syllabus_edition_span s
    JOIN syllabus_edition e ON e.id=s.edition_id WHERE s.edition_id=?`, [edition]);
  if (!span) return { total: 0, codes: {} };
  const [syllabus, first, last] = span;
  const found = rows(db, `SELECT pe.component_code, count(DISTINCT pe.paper_id) FROM paper_entry pe JOIN syllabus_edition own ON own.id=pe.edition_id
    WHERE own.syllabus_id=? AND pe.exam_year>=? AND pe.exam_year<=?
      AND NOT EXISTS (SELECT 1 FROM syllabus_edition_span later JOIN syllabus_edition le ON le.id=later.edition_id
        WHERE le.syllabus_id=own.syllabus_id AND later.first_exam_year>? AND later.first_exam_year<=pe.exam_year
          AND (later.last_exam_year IS NULL OR pe.exam_year<=later.last_exam_year))
    GROUP BY pe.component_code`, [syllabus, first, last ?? 9999, first]);
  return { total: found.reduce((sum, [, count]) => sum + count, 0), codes: Object.fromEntries(found) };
}

// Write an accepted reading. The caller holds the transaction and has checked
// each source against its original: verified maps source key to SHA-256.
// Returns a summary; repeating an identical reading changes nothing.
export function projectSyllabus(db, { text, payloadSha256, verified, receivedAt, reviewer, identity: confirmed }) {
  if (!confirmed) throw new Error("The edition has not been confirmed.");
  const { response, errors, plan, problems } = readSyllabusReading(text, { confirmed });
  if (!plan) throw new Error(errors.join(" "));
  if (problems.length) throw new Error(problems.join(" "));
  for (const source of plan.sources)
    if (verified?.[source.key] !== source.sha256) throw new Error(`${source.filename} has not been checked against its original.`);
  const earlier = one(db, "SELECT id FROM document_import_batch WHERE payload_sha256=?", [payloadSha256]);
  const { identity } = plan;
  if (earlier) {
    // Say where it is: this time it may have been given another edition.
    const saved = one(db, `SELECT s.code, s.title, e.first_exam_year, CASE WHEN sp.edition_id IS NULL THEN e.last_exam_year ELSE sp.last_exam_year END,
        e.publication_version FROM syllabus_node_projection p
      JOIN syllabus_node n ON n.id=p.node_id JOIN syllabus_edition e ON e.id=n.edition_id JOIN syllabus s ON s.id=e.syllabus_id
      LEFT JOIN syllabus_edition_span sp ON sp.edition_id=e.id WHERE p.batch_id=? LIMIT 1`, [earlier[0]]);
    return { already: true, batch: earlier[0], identity: saved ? { board: identity.board, code: saved[0], title: saved[1], first: saved[2], last: saved[3], version: saved[4] } : identity };
  }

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
  // An edition is its syllabus, first year and version: the last year may not be
  // known yet. One already saved from a reading is preferred, then the same years.
  let edition = one(db, `SELECT e.id FROM syllabus_edition e LEFT JOIN syllabus_edition_span s ON s.edition_id=e.id
    WHERE e.syllabus_id=? AND e.first_exam_year=? AND e.publication_version=?
    ORDER BY s.edition_id IS NULL, e.last_exam_year<>?, e.id LIMIT 1`, [syllabus, identity.first, identity.version, identity.last ?? identity.first])?.[0];
  const newEdition = edition == null;
  if (newEdition) {
    db.run("INSERT INTO syllabus_edition (syllabus_id, first_exam_year, last_exam_year, publication_version) VALUES (?, ?, ?, ?)",
      [syllabus, identity.first, identity.last ?? identity.first, identity.version]);
    edition = lastId(db);
  } else if (identity.last != null) db.run("UPDATE OR IGNORE syllabus_edition SET last_exam_year=? WHERE id=?", [identity.last, edition]);
  // A last year, once given, closes the span; a later reading without one leaves it.
  db.run(`INSERT INTO syllabus_edition_span (edition_id, first_exam_year, last_exam_year) VALUES (?, ?, ?)
    ON CONFLICT(edition_id) DO UPDATE SET last_exam_year=coalesce(excluded.last_exam_year, last_exam_year)`, [edition, identity.first, identity.last ?? null]);
  identity.last = one(db, "SELECT last_exam_year FROM syllabus_edition_span WHERE edition_id=?", [edition])[0];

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
      component_versions: producer.component_versions ?? {}, confirmed_edition: confirmed, ...(producer.model ? {} : { last_identified_model: lastModel }) }),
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

  const json = (value) => JSON.stringify(value ?? {});
  const upsert = (table, where, whereValues, columns, values) => {
    const existing = one(db, `SELECT id FROM ${table} WHERE ${where}`, whereValues)?.[0];
    if (existing != null) { db.run(`UPDATE ${table} SET ${columns.map((column) => column + "=?").join(", ")} WHERE id=?`, [...values, existing]); return existing; }
    db.run(`INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`, values);
    return lastId(db);
  };

  // Content sets and tracks under the reading's names. A track's sets are
  // restated whole by the reading that declares it.
  const setIds = new Map(plan.contentSets.map((set) => [set.key, upsert("syllabus_content_set", "edition_id=? AND set_key=?", [edition, set.key],
    ["edition_id", "set_key", "label", "position", "batch_id"], [edition, set.key, set.label, set.position, batch])]));
  for (const track of plan.tracks) {
    const id = upsert("syllabus_track", "edition_id=? AND track_key=?", [edition, track.key],
      ["edition_id", "track_key", "label", "position", "batch_id"], [edition, track.key, track.label, track.position, batch]);
    db.run("DELETE FROM syllabus_track_content_set WHERE track_id=?", [id]);
    for (const set of new Set(track.sets)) db.run("INSERT INTO syllabus_track_content_set (track_id, content_set_id) VALUES (?, ?)", [id, setIds.get(set)]);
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
    const id = ids.get(node.key);
    db.run("INSERT INTO syllabus_node_projection (batch_id, local_id, node_id) VALUES (?, ?, ?)", [batch, node.localId, id]);
    // The reading that states a node states its sets and details whole.
    db.run("DELETE FROM syllabus_node_content_set WHERE node_id=?", [id]);
    for (const set of new Set(node.sets)) db.run("INSERT INTO syllabus_node_content_set (node_id, content_set_id) VALUES (?, ?)", [id, setIds.get(set)]);
    db.run(`INSERT INTO syllabus_node_detail (node_id, data_json, batch_id) VALUES (?, ?, ?)
      ON CONFLICT(node_id) DO UPDATE SET data_json=excluded.data_json, batch_id=excluded.batch_id`, [id, json(node.detail), batch]);
  }

  // Exam make-up, kept by key like the nodes. A reading of a few pages may name
  // a paper or objective saved by an earlier reading, so both are looked up.
  const { components, routes, weightings, other, relations } = plan.makeup;
  for (const paper of components)
    upsert("syllabus_component", "edition_id=? AND component_code=?", [edition, paper.code],
      ["edition_id", "component_code", "printed_label", "title", "method", "duration_minutes", "maximum_marks", "question_count", "question_format",
        "content_sets_json", "grade_range", "details_json", "batch_id"],
      [edition, paper.code, paper.label, paper.title, paper.method, paper.duration, paper.marks, paper.questionCount, paper.questionFormat,
        JSON.stringify(paper.sets), paper.gradeRange, json({ ...paper.details, ...(paper.text ? { text: paper.text } : {}) }), batch]);
  const componentId = (code) => one(db, "SELECT id FROM syllabus_component WHERE edition_id=? AND component_code=?", [edition, code])?.[0];
  const routeId = (key) => one(db, "SELECT id FROM syllabus_route WHERE edition_id=? AND route_key=?", [edition, key])?.[0];
  for (const paper of components) if (paper.parentCode)
    db.run("UPDATE syllabus_component SET parent_component_id=? WHERE id=?", [componentId(paper.parentCode), componentId(paper.code)]);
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
    const objectives = weight.objectives.map(nodeId);
    if ((weight.code != null && component == null) || objectives.some((id) => id == null)) { unplaced++; continue; }
    const key = weight.objectives.length ? JSON.stringify(weight.objectives) : "";
    const id = upsert("syllabus_weighting", "edition_id=? AND coalesce(component_id, 0)=? AND objectives_key=?", [edition, component ?? 0, key],
      ["edition_id", "component_id", "objectives_key", "percentage", "approximate", "batch_id"],
      [edition, component, key, weight.percentage, weight.approximate ? 1 : 0, batch]);
    db.run("DELETE FROM syllabus_weighting_objective WHERE weighting_id=?", [id]);
    for (const node of objectives) db.run("INSERT INTO syllabus_weighting_objective (weighting_id, node_id) VALUES (?, ?)", [id, node]);
  }
  // Other content keeps its reconciliation state when a later reading restates it.
  const otherIds = new Map();
  for (const item of other) {
    const parentOther = item.parentOtherKey == null ? null : otherIds.get(item.parentOtherKey) ?? null;
    otherIds.set(item.key, upsert("syllabus_other", "edition_id=? AND item_key=?", [edition, item.key],
      ["edition_id", "item_key", "category", "parent_node_id", "parent_other_id", "parent_component_id", "parent_route_id", "position", "printed_label",
        "title", "content_text", "reason", "data_json", "batch_id"],
      [edition, item.key, item.category, item.parentNodeKey == null ? null : nodeId(item.parentNodeKey) ?? null, parentOther,
        item.parentComponentCode == null ? null : componentId(item.parentComponentCode) ?? null, item.parentRouteKey == null ? null : routeId(item.parentRouteKey) ?? null,
        item.position, item.label, item.title, item.text, item.reason, json(item.data), batch]));
  }
  // Links, each end as the row it was saved as. A link the edition already
  // holds is restated, not repeated.
  const ends = ["node", "other", "component", "route"];
  const columns = [...ends.map((end) => `from_${end}_id`), ...ends.map((end) => `to_${end}_id`)];
  const rowOf = ([end, key]) => end === "node" ? nodeId(key) : end === "component" ? componentId(key) : end === "route" ? routeId(key)
    : otherIds.get(key) ?? one(db, "SELECT id FROM syllabus_other WHERE edition_id=? AND item_key=?", [edition, key])?.[0];
  let links = 0;
  for (const relation of relations) {
    const from = rowOf(relation.from), to = rowOf(relation.to);
    if (from == null || to == null) continue;
    const cells = [...ends.map((end) => end === relation.from[0] ? from : null), ...ends.map((end) => end === relation.to[0] ? to : null)];
    upsert("syllabus_relation", `edition_id=? AND predicate=? AND ${columns.map((column) => `coalesce(${column}, 0)=?`).join(" AND ")}`,
      [edition, relation.predicate, ...cells.map((cell) => cell ?? 0)],
      ["edition_id", "predicate", ...columns, "basis", "data_json", "batch_id"], [edition, relation.predicate, ...cells, relation.basis, json(relation.data), batch]);
    links++;
  }
  const total = one(db, "SELECT count(*) FROM syllabus_node WHERE edition_id=?", [edition])[0];
  const papers = editionPapers(db, edition).total;
  return { batch, edition, newEdition, identity, added, updated, untouched: total - added - updated, papers, kept: plan.kept,
    makeup: { components: components.length, routes: routes.length, weightings: weightings.length - unplaced, unplaced, other: other.length, links } };
}
