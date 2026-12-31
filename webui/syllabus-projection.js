// A reviewed `syllabus` reading (schema/ai-document, contract v1) projected into
// the library's syllabus tables. Pure: no DOM, no files. The review dialog reads
// the plan; the library worker writes it inside its own transaction.
//
// The points of a syllabus (syllabus-points.js) go to syllabus_node. Papers,
// entry routes and weightings go to the exam make-up tables. Every other node
// goes to syllabus_other under its own kind, to be reconciled when the schema
// gives it a home (README: never force them into topic). Content sets, tracks,
// each node's details and the links between all of these are saved under the
// reading's own names.

import { identityProblems, isLater, suggestIdentity } from "./syllabus-identity.js";
import { addressOthers, addressPoints, blockText, dashed, pointNamed, readingEntries } from "./syllabus-points.js";

// How Peep's own AI reading records the pages it was not asked to read.
export const NOT_REQUESTED = "pages not requested";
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
// number whose descriptions disagree between routes is told apart by its route;
// one that only counts for a different share on each is one paper. A component a
// route includes but no number names (internal assessment) keeps its printed
// label, so that its share of the qualification is not lost.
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
    return [a.duration_minutes, a.maximum_marks, a.question_count, node.content_sets?.length ? [...node.content_sets].sort().join("+") : null];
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
      // marked out of 24 at SL and 30 at HL) is told apart by route, like a number.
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
  return { codes, parts, routesOf };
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
// One paper's (or the whole qualification's) weightings for a group of
// objectives, '' for its own share, as text: "30%", or by route where the share
// depends on it, "60% (AS Level), 30% (A Level)". Null when none is given.
export const shareText = (weightings, key, routeName) => weightings.filter((weight) => weight.objectives.join("\n") === key)
  .map(({ percentage, approximate, route }) => `${approximate ? "≈" : ""}${percentage}%${route == null ? "" : ` (${routeName(route)})`}`).join(", ") || null;

// A node's attributes with each list of papers it names by their ids (where a
// text is set, where a formula is given) as change returns its entry.
export function withPapers(attributes, change) {
  const each = (entry) => Array.isArray(entry?.component_ids) ? change(entry) : entry;
  const lists = ["peep.availability.v1", "peep.formula.v1"].filter((name) => attributes?.[name]).map((name) => {
    const value = attributes[name];
    return [name, Array.isArray(value.entries) ? { ...value, entries: value.entries.map(each) } : each(value)];
  });
  return { ...attributes, ...Object.fromEntries(lists) };
}

// Exam make-up and everything else in a reading, in the shape the tables take.
// entries: the reading as syllabus-points.js gives it, its points with their
// addresses. saved: the edition's other rows, for a reading to meet.
function makeup(response, byId, entries, saved, board, warnings) {
  const assessment = (node) => node.attributes?.["peep.assessment.v1"] ?? {};
  const rest = (object, used) => Object.fromEntries(Object.entries(object ?? {}).filter(([name, value]) => !used.includes(name) && value != null));
  const fill = (target, source) => { for (const [name, value] of Object.entries(source)) if (target[name] == null || target[name] === "" || (Array.isArray(target[name]) && !target[name].length)) target[name] = value; };

  // Papers by code. A paper described twice (overview, then details) is one
  // paper: the later description fills what the first left empty.
  const components = new Map(), byCode = new Map(), { codes, parts, routesOf } = paperCodes(response, byId, board);
  const attributesOf = (node) => withPapers(node.attributes, ({ component_ids: ids, ...entry }) => ({ ...entry, components: ids.map((id) => codes.get(id)).filter(Boolean) }));
  for (const node of byId.values()) {
    if (node.kind !== "component") continue;
    const a = assessment(node), code = codes.get(node.id), { "peep.availability.v1": availability } = attributesOf(node);
    if (!code) continue;
    const read = {
      code, label: node.printed_label ?? null, title: node.title ?? node.printed_label ?? "Paper " + code, method: a.method ?? null,
      duration: a.duration_minutes ?? null, marks: a.maximum_marks ?? null, questionCount: a.question_count ?? null,
      questionFormat: a.question_format ?? null, sets: [...(node.content_sets ?? [])].sort(), gradeRange: a.grade_range ?? null, text: blockText(node.blocks),
      details: { ...rest(a, ["component_code", "method", "duration_minutes", "maximum_marks", "question_count", "question_format", "grade_range", "weight_percent", "weight_approximate"]),
        ...(availability ? { "peep.availability.v1": availability } : {}) },
      shares: typeof a.weight_percent === "number" ? [{ percentage: a.weight_percent, approximate: a.weight_approximate, routes: [...routesOf.get(node.id)] }] : [],
    };
    const first = byCode.get(code);
    if (first) { const { details, shares, ...fields } = read; fill(first, fields); fill(first.details, details); first.shares.push(...shares); }
    else byCode.set(code, read);
    components.set(node.id, byCode.get(code));
  }
  // The paper a booklet or section is part of.
  for (const [id, paper] of components) {
    const parent = (parts.get(id) ?? []).map((other) => components.get(other)?.code).find((code) => code && code !== paper.code);
    if (parent) paper.parentCode ??= parent;
  }

  // Routes with their papers; a choice group's papers are alternatives. A share
  // printed for one route is on its link to the paper, or on its group's.
  const routes = [], groupsUsed = new Set(), routeKeys = new Set(), routeShares = [];
  const from = (id, predicate) => response.relations.filter((relation) => relation.from === id && relation.predicate === predicate);
  for (const node of byId.values()) {
    if (node.kind !== "route") continue;
    let key = slug(node.printed_label ?? node.title ?? node.id);
    while (routeKeys.has(key)) key += "#";
    routeKeys.add(key);
    const members = new Map();
    const take = (group, ...links) => {
      const { code } = components.get(links[0].to), share = links.map((link) => link.attributes?.["peep.weight.v1"]).find(Boolean);
      members.set(code, group);
      if (share) routeShares.push([code, share, key]);
    };
    for (const link of from(node.id, "includes")) {
      const target = byId.get(link.to);
      if (components.has(target.id)) take("", link);
      else if (target.kind === "choice_group") {
        groupsUsed.add(target.id);
        for (const option of from(target.id, "option")) if (components.has(option.to)) take(slug(target.title ?? target.printed_label ?? target.id), option, link);
      }
    }
    routes.push({ localId: node.id, key, title: node.title ?? key, description: blockText(node.blocks), gradeRange: assessment(node).grade_range ?? null,
      sets: [...(node.content_sets ?? [])].sort(), details: rest(node.attributes?.["peep.route.v1"], []),
      members: [...members].map(([code, group]) => ({ code, group })) });
  }

  const routeKeyOf = new Map(routes.map((route) => [route.localId, route.key]));

  // Weightings: a paper's share of the qualification, and the share of the
  // qualification or of one paper that an objective has, alone or weighted
  // together with others ("AO1 + AO2"). A share that depends on the route names
  // it. The last statement of a pair stands.
  const weightings = new Map(), placed = new Set();
  const weigh = (code, keys, { percentage, approximate }, route = null) => {
    if (typeof percentage !== "number") return false;
    const objectives = [...new Set(keys)].sort();
    weightings.set(JSON.stringify([code, objectives, route]), { code, objectives, route, percentage, approximate: Boolean(approximate) });
    return true;
  };
  // Descriptions of one paper that differ in its share give it to their routes.
  for (const { code, shares } of byCode.values()) {
    const agreed = shares.every((share) => share.percentage === shares[0].percentage);
    for (const share of shares) for (const route of agreed || !share.routes.length ? [null] : share.routes) weigh(code, [], share, routeKeyOf.get(route));
  }
  for (const [code, share, route] of routeShares) weigh(code, [], share, route);
  const objectives = new Map();
  for (const { id, kind, node, address } of entries) {
    if (kind !== "assessment_objective") continue;
    objectives.set(id, address);
    const own = node.attributes?.["peep.objective.v1"];
    if (own) weigh(null, [address], { percentage: own.weight_percent, approximate: own.weight_approximate });
  }
  for (const relation of response.relations) {
    const weight = relation.attributes?.["peep.weight.v1"];
    if (!weight || !["weighting", "weights"].includes(relation.predicate)) continue;
    const [objective, whole] = objectives.has(relation.from) ? [relation.from, relation.to] : [relation.to, relation.from];
    const together = [objective, ...(weight.joint_with ?? [])], paper = components.get(whole)?.code ?? null, route = routeKeyOf.get(whole);
    if (together.every((id) => objectives.has(id)) && (paper || route) && weigh(paper, together.map((id) => objectives.get(id)), weight, route)) placed.add(relation);
  }
  const weights = [...weightings.values()];

  // Sums a reviewer would otherwise have to add up by hand. On a route, its own
  // figure for a paper or objective stands before the general one.
  const sum = (list) => list.reduce((total, { percentage }) => total + percentage, 0);
  const onRoute = (route, list) => list.filter((weight) => weight.route === route || (weight.route == null &&
    !list.some((other) => other.route === route && other.code === weight.code && other.objectives.join() === weight.objectives.join())));
  const shared = weights.filter((weight) => !weight.objectives.length);
  for (const route of routes) {
    if (!route.members.length) { warnings.push(`Route ${route.title} names no papers.`); continue; }
    const share = new Map(onRoute(route.key, shared).map((weight) => [weight.code, weight.percentage]));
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
  const overall = weights.filter((w) => w.code == null), weighted = [...new Set(overall.map((w) => w.route))];
  for (const route of weighted.length > 1 ? weighted.filter(Boolean) : weighted) {
    const total = sum(onRoute(route, overall));
    if (!near(total, 100)) warnings.push(`The assessment objectives' weightings${route ? ` for ${route}` : ""} add up to ${total}%, not 100%.`);
  }
  for (const paper of byCode.values()) {
    const within = weights.filter((w) => w.code === paper.code && w.objectives.length);
    if (within.length && !near(sum(within), 100)) {
      const without = [...objectives].filter(([, key]) => !within.some((w) => w.objectives.includes(key))).map(([id]) => byId.get(id).printed_label ?? byId.get(id).title);
      warnings.push(`${paperName(paper.code)}: its assessment objectives add up to ${sum(within)}%, not 100%.` +
        (without.length ? ` The reading gives none of its own to ${without.join(", ")}.` : ""));
    }
  }
  if (byCode.size && !routes.length) warnings.push("The reading describes papers but no entry route (which papers a candidate takes).");

  // Everything else, under what it is printed under, with the entries of its
  // lists and of the papers' and routes'. A choice of papers has no row of its own.
  const refs = new Map(), unsaved = new Set(), others = [];
  for (const entry of entries) {
    const paper = components.get(entry.id), route = routeKeyOf.get(entry.id);
    if (entry.point) refs.set(entry.id, ["node", entry.address]);
    else if (paper) { Object.assign(entry, { address: "paper-" + dashed(paper.code), ref: "component " + paper.code }); refs.set(entry.id, ["component", paper.code]); }
    else if (route) { Object.assign(entry, { address: "route-" + dashed(route), ref: "route " + route }); refs.set(entry.id, ["route", route]); }
    else if (groupsUsed.has(entry.id) || (!entry.node && unsaved.has(entry.above))) unsaved.add(entry);
    else { if (unsaved.has(entry.above)) entry.above = null; others.push(entry); }
  }
  addressOthers(others, saved);
  const other = others.map((entry) => {
    const { id, node, above, address, kind, position, label, title, text } = entry;
    const [end, key] = refs.get(above?.id) ?? [], under = (table) => end === table ? key : null;
    refs.set(id, ["other", address]);
    const attributes = node && attributesOf(node), about = attributes?.["peep.change.v1"];
    // Restated without points, as a notice often does, a change keeps those it has and their links.
    const keeps = kind === "change" && !about?.points?.length;
    if (keeps && entry.saved?.names?.length) attributes["peep.change.v1"] = { ...about, points: entry.saved.names };
    return { localId: id, key: address, saved: entry.saved?.id ?? null, keeps, category: kind, parentNodeKey: under("node"), parentOtherKey: under("other"),
      parentComponentCode: under("component"), parentRouteKey: under("route"), position, label, title, text, reason: node?.attributes?.["peep.other.v1"]?.reason ?? null,
      data: node ? { content_sets: node.content_sets ?? [], attributes, blocks: node.blocks ?? [], evidence: node.evidence ?? [] } : {} };
  });

  // Links between whatever each end was saved as. Route membership and
  // weightings are already in their own tables.
  const relations = new Map();
  let unlinked = 0;
  const link = (from, to, predicate, basis, data) => relations.set(JSON.stringify([predicate, from, to]), { from, to, predicate, basis, data });
  for (const relation of response.relations) {
    if (placed.has(relation)) continue;
    if (relation.predicate === "includes" && routeKeyOf.has(relation.from) && (components.has(relation.to) || groupsUsed.has(relation.to))) continue;
    if (relation.predicate === "option" && groupsUsed.has(relation.from)) continue;
    const from = refs.get(relation.from), to = refs.get(relation.to);
    if (!from || !to) { unlinked++; continue; }
    if (from[0] === to[0] && from[1] === to[1]) continue;
    link(from, to, relation.predicate, relation.basis === "explicit" ? "explicit" : "inferred", { attributes: relation.attributes ?? {}, evidence: relation.evidence ?? [] });
  }
  if (unlinked) warnings.push(`${unlinked} link(s) name a choice of papers, which has no row of its own, so they are not saved.`);
  // A point hangs from a point; what else it is printed under (a paper, a heading of its own) is a link.
  for (const { id, point, node } of entries) {
    const under = point && refs.get(node?.parent_id);
    if (under && under[0] !== "node") link(refs.get(id), under, "part_of", "explicit", { attributes: {}, evidence: node.evidence ?? [] });
  }
  return { attributesOf, components: [...byCode.values()], routes, weightings: weights, other, relations: [...relations.values()] };
}

// Read and check a response. confirmed: the edition a person confirmed
// (syllabus-identity.js); without it the suggested one is used. known: the
// library's syllabuses. saved: what the edition already holds (savedRows), so
// that what is met again keeps its row and address. Returns { response, errors,
// warnings, plan, suggested, problems }; plan is null when there are errors, and
// cannot be saved while problems lists identity values still to enter.
// Structural checks only: response.schema.json is the full shape, and no check
// here proves the transcription is right.
export function readSyllabusReading(text, { confirmed = null, known = [], saved } = {}) {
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
  for (const node of byId.values()) withPapers(node.attributes, (entry) => {
    for (const id of entry.component_ids) if (!byId.has(id)) errors.push(`Node ${node.id} names unknown paper ${id}.`);
  });
  // An update notice, or a reading of a changes page alone, changes an edition already saved; it is never one itself.
  const [first] = sources.values();
  const notice = first?.document_kind === "syllabus_update" || (response.nodes.length > 0 && response.nodes.every((node) => node?.kind === "change"));
  const stray = new Set(notice ? response.nodes.map((node) => node?.kind).filter((kind) => kind !== "change") : []);
  if (stray.size) errors.push(`An update notice is read as its changes alone, but this reading also holds ${[...stray].join(", ")}.`);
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

  const entries = readingEntries(byId.values()), points = entries.filter((entry) => entry.point);
  addressPoints(points, saved?.points);
  const { attributesOf, ...extra } = makeup(response, byId, entries, saved?.others, identity.board, warnings);
  const nodes = points.map(({ id, node, above, address, saved: row, kind, label, position, sets, title, text }) => ({
    localId: id, parentLocal: above?.id ?? null, key: address, parentKey: above?.address ?? null, saved: row?.id ?? null, kind, label, position, tier: tierOf(sets), sets, title, text,
    // Blocks are kept only where they hold more than the text column does.
    detail: node ? { attributes: attributesOf(node), evidence: node.evidence ?? [],
      ...((node.blocks ?? []).some((block) => block.latex || Object.keys(block.data ?? {}).length) ? { blocks: node.blocks } : {}) } : {},
  }));
  if (!nodes.length && !extra.components.length && !extra.routes.length && !extra.other.length) warnings.push("Nothing in this reading can be saved.");
  // A whole reading considered every page of its first source, so that what it
  // does not state is no longer there. A page left out on purpose was considered.
  const considered = new Set(response.coverage.filter((entry) => entry.source_id === first.id && entry.state !== "failed" && entry.scope !== NOT_REQUESTED)
    .flatMap((entry) => entry.page_indexes ?? []));
  const whole = !notice && nodes.length > 0 && first.page_count > 0 && [...Array(first.page_count).keys()].every((page) => considered.has(page));
  for (const entry of response.coverage)
    if (entry.state !== "present") warnings.push(`${entry.scope}: ${entry.state.replace("_", " ")}${entry.reason ? ". " + entry.reason : ""}`);

  return {
    response, errors, warnings, suggested, problems,
    plan: {
      identity: { ...identity, published: printed.published_date_text ?? null },
      sources: [...sources.values()].map(({ id, filename, sha256, page_count }) => ({ key: id, filename, sha256, pages: page_count })),
      producer, whole, notice, nodes, makeup: extra, issues: response.issues.length,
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
  const found = rows(db, `SELECT component_code, count(DISTINCT paper_id) FROM (${COVERED}) GROUP BY component_code`, [edition]);
  return { total: found.reduce((sum, [, count]) => sum + count, 0), codes: Object.fromEntries(found) };
}
const COVERED = `SELECT pe.* FROM syllabus_edition_span s JOIN syllabus_edition e ON e.id=s.edition_id
  JOIN syllabus_edition own ON own.syllabus_id=e.syllabus_id JOIN paper_entry pe ON pe.edition_id=own.id
  WHERE s.edition_id=? AND pe.exam_year>=s.first_exam_year AND pe.exam_year<=coalesce(s.last_exam_year, 9999)
    AND NOT EXISTS (SELECT 1 FROM syllabus_edition_span later JOIN syllabus_edition le ON le.id=later.edition_id
      WHERE le.syllabus_id=own.syllabus_id AND later.first_exam_year>s.first_exam_year AND later.first_exam_year<=pe.exam_year
        AND (later.last_exam_year IS NULL OR pe.exam_year<=later.last_exam_year))`;
// The entries of those papers, one per paper: [paper, year, series, component, variant, language].
export const editionPaperEntries = (db, edition) => rows(db, `SELECT paper_id, exam_year, series_code, component_code, variant_code, language
  FROM (${COVERED}) GROUP BY paper_id ORDER BY exam_year, series_code, component_code, variant_code, language`, [edition]);

// What an edition holds, for a later reading to meet (syllabus-points.js).
function savedRows(db, edition) {
  return {
    // held: something is tagged with the point or linked to it, so its address stays whatever happens.
    points: rows(db, `SELECT id, parent_id, node_key, kind, printed_label, title, outcome_text,
        EXISTS (SELECT 1 FROM part_syllabus_tag t WHERE t.node_id=n.id) OR EXISTS (SELECT 1 FROM syllabus_crosswalk c WHERE n.id IN (c.source_node_id, c.target_node_id))
      FROM syllabus_node n WHERE edition_id=?`, [edition])
      .map(([id, parent, key, kind, label, title, text, held]) => ({ id, parent, key, kind, label, title, text, held: Boolean(held) })),
    others: rows(db, `SELECT o.id, coalesce('node ' || o.parent_node_id, 'other ' || o.parent_other_id, 'component ' || c.component_code, 'route ' || r.route_key, ''),
        o.item_key, o.category, o.printed_label, o.title, o.content_text, json_extract(o.data_json, '$.attributes."peep.change.v1"')
      FROM syllabus_other o LEFT JOIN syllabus_component c ON c.id=o.parent_component_id LEFT JOIN syllabus_route r ON r.id=o.parent_route_id WHERE o.edition_id=?`, [edition])
      .map(([id, below, key, kind, label, title, text, about]) => {
        const { version, points: names } = JSON.parse(about ?? "{}");
        return { id, below, key, kind, label, title, text, version, names };
      }),
  };
}

// A whole reading states its edition whole, so what it did not restate goes:
// papers, routes, shares, links and other content. Points stay, withdrawn, with
// whatever is tagged or linked to them. Other content a person has dealt with
// stays, and so does a change, unless it came from an earlier reading of the
// same PDF (sha256), which this one replaces.
function removeUnstated(db, edition, batch, sha256) {
  const list = (sql, ...params) => `(${rows(db, sql, params).map(([id]) => id).join(",")})`;
  const kept = list(`WITH RECURSIVE kept(id) AS (SELECT id FROM syllabus_other WHERE edition_id=? AND batch_id<>?
      AND (reconciliation_state<>'unreconciled' OR (category='change' AND batch_id NOT IN (SELECT batch_id FROM document_import_source WHERE sha256=?)))
    UNION SELECT o.id FROM syllabus_other o JOIN kept ON o.parent_other_id=kept.id WHERE o.edition_id=? AND o.category='item' AND o.batch_id<>?) SELECT id FROM kept`, edition, batch, sha256, edition, batch);
  const old = (table, and = "") => list(`SELECT id FROM ${table} WHERE edition_id=? AND batch_id<>?${and}`, edition, batch);
  const other = old("syllabus_other", ` AND id NOT IN ${kept}`), component = old("syllabus_component"), route = old("syllabus_route");
  const weighting = old("syllabus_weighting"), track = old("syllabus_track");
  // Links to what goes go too, even new ones: a change may name a paper that is no more.
  db.run(`DELETE FROM syllabus_relation WHERE edition_id=? AND (to_other_id IN ${other} OR to_component_id IN ${component} OR to_route_id IN ${route}
    OR (batch_id<>? AND (from_other_id IS NULL OR from_other_id NOT IN ${kept})))`, [edition, batch]);
  db.run(`DELETE FROM syllabus_weighting_objective WHERE weighting_id IN ${weighting}`);
  db.run(`DELETE FROM syllabus_weighting WHERE id IN ${weighting}`);
  db.run(`DELETE FROM syllabus_route_component WHERE route_id IN ${route} OR component_id IN ${component}`);
  for (const [column, gone] of [["parent_other_id", other], ["parent_component_id", component], ["parent_route_id", route]])
    db.run(`UPDATE syllabus_other SET ${column}=NULL WHERE id IN ${kept} AND ${column} IN ${gone}`);
  db.run(`DELETE FROM syllabus_other WHERE id IN ${other}`);
  db.run(`DELETE FROM syllabus_component WHERE id IN ${component}`);
  db.run(`DELETE FROM syllabus_route WHERE id IN ${route}`);
  db.run(`DELETE FROM syllabus_track_content_set WHERE track_id IN ${track}`);
  db.run(`DELETE FROM syllabus_track WHERE id IN ${track}`);
  // A set that withdrawn points belong to stays for them.
  db.run(`DELETE FROM syllabus_content_set WHERE id IN ${old("syllabus_content_set", ` AND NOT EXISTS (SELECT 1 FROM syllabus_node_content_set x WHERE x.content_set_id=syllabus_content_set.id)`)}`);
}

// The version of the content an edition holds, and the changes recorded for it,
// each with the points and papers it names. One is outstanding while its version is
// later than the held one: compared here, never stored, so saving that version settles it.
export function editionChanges(db, edition) {
  const held = one(db, `SELECT coalesce(s.publication_version, e.publication_version) FROM syllabus_edition e
    LEFT JOIN syllabus_edition_span s ON s.edition_id=e.id WHERE e.id=?`, [edition])?.[0] ?? null;
  const links = rows(db, `SELECT from_other_id, to_node_id, to_component_id FROM syllabus_relation WHERE edition_id=? AND predicate='revises' AND from_other_id IS NOT NULL`, [edition]);
  const named = (change, end) => links.filter((link) => link[0] === change && link[end] != null).map((link) => link[end]);
  return { held, changes: rows(db, `SELECT id, title, content_text, json_extract(data_json, '$.attributes."peep.change.v1"') FROM syllabus_other
    WHERE edition_id=? AND category='change' ORDER BY position, id`, [edition]).map(([id, title, text, about]) => {
    const { version = null, published = null, area = null, points: names = [] } = JSON.parse(about ?? "{}");
    return { id, title, text, version, published, area, names, points: named(id, 1), papers: named(id, 2), outstanding: isLater(version, held) };
  }) };
}

// Write an accepted reading. The caller holds the transaction and has checked
// each source against its original: verified maps source key to SHA-256.
// Returns a summary; repeating an identical reading changes nothing.
export function projectSyllabus(db, { text, payloadSha256, verified, receivedAt, reviewer, identity: confirmed }) {
  if (!confirmed) throw new Error("The edition has not been confirmed.");
  const checked = readSyllabusReading(text, { confirmed });
  if (!checked.plan) throw new Error(checked.errors.join(" "));
  if (checked.problems.length) throw new Error(checked.problems.join(" "));
  const { response, plan: { identity, whole, notice } } = checked;
  for (const source of checked.plan.sources)
    if (verified?.[source.key] !== source.sha256) throw new Error(`${source.filename} has not been checked against its original.`);
  const earlier = one(db, "SELECT id FROM document_import_batch WHERE payload_sha256=?", [payloadSha256]);
  if (earlier) {
    // Say where it is: this time it may have been given another edition.
    const saved = one(db, `SELECT s.code, s.title, e.first_exam_year, CASE WHEN sp.edition_id IS NULL THEN e.last_exam_year ELSE sp.last_exam_year END,
        coalesce(sp.publication_version, e.publication_version) FROM syllabus_node_projection p
      JOIN syllabus_node n ON n.id=p.node_id JOIN syllabus_edition e ON e.id=n.edition_id JOIN syllabus s ON s.id=e.syllabus_id
      LEFT JOIN syllabus_edition_span sp ON sp.edition_id=e.id WHERE p.batch_id=? LIMIT 1`, [earlier[0]]);
    return { already: true, batch: earlier[0], identity: saved ? { board: identity.board, code: saved[0], title: saved[1], first: saved[2], last: saved[3], version: saved[4] } : identity };
  }

  // Syllabus: existing course rows keep their names unless still a placeholder.
  let syllabus = one(db, "SELECT id, qualification, title, code FROM syllabus WHERE awarding_body=? AND code=?", [identity.board, identity.code]), renamed = false;
  if (syllabus) {
    if (identity.qualification && syllabus[1] !== identity.qualification)
      throw new Error(`The library files ${identity.code} as ${syllabus[1]}, but this reading says ${identity.qualification}.`);
    renamed = Boolean(identity.title) && syllabus[2] === syllabus[3];
    if (renamed) db.run("UPDATE syllabus SET title=? WHERE id=?", [identity.title, syllabus[0]]);
    syllabus = syllabus[0];
  } else if (!notice) {
    if (!identity.qualification || !identity.title) throw new Error("A new syllabus needs its qualification and title.");
    db.run("INSERT INTO syllabus (awarding_body, code, qualification, title) VALUES (?, ?, ?, ?)",
      [identity.board, identity.code, identity.qualification, identity.title]);
    syllabus = lastId(db);
  }
  // An edition is its syllabus and first exam year, whatever the version: one
  // that holds a reading, or one filed for exactly the same years. The years and
  // version of a syllabus_edition row are what papers are filed by, so they are
  // never changed; the span says what the edition holds.
  let [edition, holds, held] = one(db, `SELECT e.id, s.edition_id IS NOT NULL, coalesce(s.publication_version, e.publication_version)
    FROM syllabus_edition e LEFT JOIN syllabus_edition_span s ON s.edition_id=e.id WHERE e.syllabus_id=? AND e.first_exam_year=?
      AND (s.edition_id IS NOT NULL OR (e.last_exam_year=? AND e.publication_version<>'unverified'))
    ORDER BY s.edition_id IS NULL, e.id LIMIT 1`, [syllabus ?? null, identity.first, identity.last ?? identity.first]) ?? [];
  if (notice && !holds) throw new Error(`This notice changes the ${identity.code} syllabus for examinations from ${identity.first}, which is not saved yet. Save that first.`);
  if (whole && holds && isLater(held, identity.version))
    throw new Error(`The library holds version ${held} of this syllabus, which is later than this reading's version ${identity.version}.`);
  const newEdition = edition == null;
  if (newEdition) {
    db.run("INSERT INTO syllabus_edition (syllabus_id, first_exam_year, last_exam_year, publication_version) VALUES (?, ?, ?, ?)",
      [syllabus, identity.first, identity.last ?? identity.first, identity.version]);
    edition = lastId(db);
  }
  // A last year, once given, closes the span; a later reading without one leaves it.
  if (!notice) db.run(`INSERT INTO syllabus_edition_span (edition_id, first_exam_year, last_exam_year) VALUES (?, ?, ?)
    ON CONFLICT(edition_id) DO UPDATE SET last_exam_year=coalesce(excluded.last_exam_year, last_exam_year)`, [edition, identity.first, identity.last ?? null]);
  identity.last = one(db, "SELECT last_exam_year FROM syllabus_edition_span WHERE edition_id=?", [edition])[0];
  // Read again beside what the edition holds, so that what is met keeps its row and address.
  const { plan } = readSyllabusReading(text, { confirmed, saved: savedRows(db, edition) });
  // A reading of some pages keeps the edition's order: what it adds follows what
  // is before it in the reading, or comes last.
  if (!whole) for (const [list, table] of [[plan.nodes, "syllabus_node"], [plan.makeup.other, "syllabus_other"]]) {
    const places = new Map(rows(db, `SELECT id, position FROM ${table} WHERE edition_id=?`, [edition]));
    if (!places.size) continue;
    let place = Math.max(...places.values()) + 1;
    for (const item of list) item.position = place = places.get(item.saved) ?? place;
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
      component_versions: producer.component_versions ?? {}, confirmed_edition: confirmed, ...(producer.model ? {} : { last_identified_model: lastModel }) }),
    receivedAt]);
  const run = lastId(db);
  db.run(`INSERT INTO document_import_batch (contract_version, profile_name, profile_version, payload_json, payload_sha256,
      derivation_run_id, review_state, reviewed_by, reviewed_at, received_at) VALUES (?, ?, ?, ?, ?, ?, 'approved', ?, ?, ?)`,
    [response.contract_version, response.profile.name, response.profile.version, text, payloadSha256, run, reviewer, receivedAt, receivedAt]);
  const batch = lastId(db);
  if (whole) db.run("UPDATE syllabus_edition_span SET publication_version=?, batch_id=? WHERE edition_id=?", [identity.version, batch, edition]);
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

  // Points, parents first (the plan is in reading order). One met before is
  // updated in place, so its tags, concepts and crosswalks stay attached.
  const ids = new Map();
  let added = 0, updated = 0;
  for (const node of plan.nodes) {
    const values = [node.parentKey == null ? null : ids.get(node.parentKey), node.key, node.label, node.position, node.kind, node.tier, node.title, node.text];
    if (node.saved != null) {
      db.run(`UPDATE syllabus_node SET parent_id=?, node_key=?, printed_label=?, position=?, kind=?, tier=?, title=?, outcome_text=?
        WHERE id=?`, [...values, node.saved]);
      ids.set(node.key, node.saved);
      updated++;
    } else {
      db.run(`INSERT INTO syllabus_node (parent_id, node_key, printed_label, position, kind, tier, title, outcome_text, edition_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, [...values, edition]);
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
  for (const paper of components) if (paper.parentCode || whole)
    db.run("UPDATE syllabus_component SET parent_component_id=? WHERE id=?", [paper.parentCode ? componentId(paper.parentCode) : null, componentId(paper.code)]);
  const nodeId = (key) => ids.get(key) ?? one(db, "SELECT id FROM syllabus_node WHERE edition_id=? AND node_key=?", [edition, key])?.[0];
  for (const route of routes) {
    const id = upsert("syllabus_route", "edition_id=? AND route_key=?", [edition, route.key],
      ["edition_id", "route_key", "title", "description", "grade_range", "content_sets_json", "details_json", "batch_id"],
      [edition, route.key, route.title, route.description, route.gradeRange, JSON.stringify(route.sets), json(route.details), batch]);
    // A route's papers are restated whole by the reading that describes it.
    if (route.members.length || whole) db.run("DELETE FROM syllabus_route_component WHERE route_id=?", [id]);
    for (const member of route.members)
      db.run("INSERT INTO syllabus_route_component (route_id, component_id, choice_group) VALUES (?, ?, ?)", [id, componentId(member.code), member.group]);
  }
  let unplaced = 0;
  for (const weight of weightings) {
    const component = weight.code == null ? null : componentId(weight.code), route = weight.route == null ? null : routeId(weight.route);
    const objectives = weight.objectives.map(nodeId);
    if ((weight.code != null && component == null) || objectives.some((id) => id == null)) { unplaced++; continue; }
    const key = weight.objectives.length ? JSON.stringify(weight.objectives) : "";
    const id = upsert("syllabus_weighting", "edition_id=? AND coalesce(component_id, 0)=? AND objectives_key=? AND coalesce(route_id, 0)=?", [edition, component ?? 0, key, route ?? 0],
      ["edition_id", "component_id", "objectives_key", "route_id", "percentage", "approximate", "batch_id"],
      [edition, component, key, route, weight.percentage, weight.approximate ? 1 : 0, batch]);
    db.run("DELETE FROM syllabus_weighting_objective WHERE weighting_id=?", [id]);
    for (const node of objectives) db.run("INSERT INTO syllabus_weighting_objective (weighting_id, node_id) VALUES (?, ?)", [id, node]);
  }
  // Other content keeps its reconciliation state when a later reading restates it.
  const otherIds = new Map();
  for (const item of other) {
    const parentOther = item.parentOtherKey == null ? null : otherIds.get(item.parentOtherKey) ?? null;
    otherIds.set(item.key, upsert("syllabus_other", "id=?", [item.saved],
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
  const link = ([fromEnd, from], [toEnd, to], predicate, basis, data) => {
    if (from == null || to == null) return;
    const cells = [...ends.map((end) => end === fromEnd ? from : null), ...ends.map((end) => end === toEnd ? to : null)];
    upsert("syllabus_relation", `edition_id=? AND predicate=? AND ${columns.map((column) => `coalesce(${column}, 0)=?`).join(" AND ")}`,
      [edition, predicate, ...cells.map((cell) => cell ?? 0)],
      ["edition_id", "predicate", ...columns, "basis", "data_json", "batch_id"], [edition, predicate, ...cells, basis, json(data), batch]);
    links++;
  };
  // A change is linked to the points, papers and other parts (an analysis table)
  // it names, by printed code or name. Restated with points it is linked afresh; without, it keeps its links.
  const changes = other.filter((item) => item.category === "change").map((item) => ({ id: otherIds.get(item.key), keeps: item.keeps, names: item.data.attributes?.["peep.change.v1"]?.points ?? [] }));
  const linksOf = (list) => `edition_id=? AND predicate='revises' AND from_other_id IN (${list.map(({ id }) => id).join(",")})`;
  db.run(`UPDATE syllabus_relation SET batch_id=? WHERE ${linksOf(changes.filter(({ keeps }) => keeps))}`, [batch, edition]);
  db.run(`DELETE FROM syllabus_relation WHERE ${linksOf(changes)} AND batch_id<>?`, [edition, batch]);
  if (changes.some(({ names }) => names.length)) {
    const points = rows(db, "SELECT id, node_key, printed_label, title, kind FROM syllabus_node WHERE edition_id=?", [edition]).map(([id, key, label, title, kind]) => ({ id, key, label, title, kind }));
    const papers = rows(db, "SELECT id, printed_label, title, 'Paper ' || component_code, 'Component ' || component_code FROM syllabus_component WHERE edition_id=?", [edition]);
    const parts = rows(db, "SELECT id, item_key, title FROM syllabus_other WHERE edition_id=? AND category NOT IN ('change', 'item')", [edition]);
    for (const { id, names } of changes) for (const name of names) {
      const point = pointNamed(points, name), called = point ? [] : papers.filter((paper) => paper.includes(name, 1));
      const titled = point || called.length ? [] : parts.filter((part) => part.slice(1).some((value) => value?.toLowerCase() === String(name).toLowerCase()));
      link(["other", id], point ? ["node", point.id] : titled.length === 1 ? ["other", titled[0][0]] : ["component", called.length === 1 ? called[0][0] : null], "revises", "explicit", {});
    }
  }
  for (const { from, to, predicate, basis, data } of relations) link([from[0], rowOf(from)], [to[0], rowOf(to)], predicate, basis, data);
  if (whole) removeUnstated(db, edition, batch, plan.sources[0].sha256);
  const total = one(db, "SELECT count(*) FROM syllabus_node WHERE edition_id=?", [edition])[0];
  const papers = editionPapers(db, edition).total;
  const missing = total - added - updated;
  return { batch, edition, newEdition, notice, renamed, identity, added, updated, untouched: whole ? 0 : missing, withdrawn: whole ? missing : 0, papers,
    makeup: { components: components.length, routes: routes.length, weightings: weightings.length - unplaced, unplaced, other: other.filter((item) => item.category !== "item").length, links } };
}
