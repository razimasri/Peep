// Links between points of saved syllabuses from a file (schema/ai-document,
// Links): which point of one edition matches which of another, of the same
// syllabus or a related one. A file names points as any library knows them;
// this module places each link in the library it is given and saves those it can
// as proposals (syllabus_crosswalk). Pure: no DOM; the database arrives from the
// library worker (importSyllabusTags, which takes both kinds of file) or a Node tool.
import { readTagFile, tagEditions } from "./syllabus-tags.js";

export const LINK_CONTRACT = "peep.syllabus-links";
// As the first point stands to the second.
export const LINK_RELATIONS = ["equivalent", "broader", "narrower", "overlaps"];
export const LINK_PURPOSE = "syllabus-linking";
const PRODUCERS = ["ai", "rule", "human"];

const rows = (db, sql, params) => db.exec(sql, params)[0]?.values ?? [];
const one = (db, sql, params) => rows(db, sql, params)[0];
const text = (value) => typeof value === "string" || typeof value === "number" ? String(value) : "";

// A file of tags or of links, as an object; throws what makes all of it unusable.
export function readPointFile(source) {
  let file;
  try { file = JSON.parse(source); } catch { throw new Error("This file is not valid JSON."); }
  if (file?.contract !== LINK_CONTRACT) return readTagFile(source);
  const { version, producer, links } = file;
  if (version !== 1) throw new Error(`This is not a links file Peep can read (contract "${LINK_CONTRACT}", version 1).`);
  if (!PRODUCERS.includes(producer?.kind) || !text(producer.ref)) throw new Error("The links file does not say what made it: producer.kind (ai, rule or human) and producer.ref.");
  if (producer.kind === "ai" && !(text(producer.model) && /^[0-9a-f]{64}$/.test(producer.prompt_sha256 ?? "")))
    throw new Error("Links made by a model need producer.model and producer.prompt_sha256.");
  if (!Array.isArray(links) || !links.length) throw new Error("The links file holds no links.");
  return file;
}

// The saved editions a file of either kind names, as { board, code, first }.
export function editionsNamed(file) {
  if (!file.links) return tagEditions(file);
  return tagEditions({ tags: file.links.flatMap((link) => [link?.from, link?.to]).filter(Boolean) });
}

// Each link as { source, target, relation, rationale, limitations } of point ids,
// or the reason why this library cannot hold it.
export function placeLinks(db, file) {
  const placed = [], unplaced = [], cache = new Map();
  const once = (key, find) => { if (!cache.has(key)) cache.set(key, find()); return cache.get(key); };
  const point = (end) => {
    const { syllabus } = end ?? {};
    if (!syllabus || !text(end.address)) return "A link names a syllabus and an address at each end.";
    const identity = [syllabus.board, text(syllabus.code), Number(syllabus.first_exam_year)];
    const edition = once("edition " + JSON.stringify(identity), () => one(db, `SELECT sp.edition_id FROM syllabus_edition_span sp
      JOIN syllabus_edition e ON e.id=sp.edition_id JOIN syllabus s ON s.id=e.syllabus_id
      WHERE s.awarding_body=? AND s.code=? AND sp.first_exam_year=?`, identity)?.[0]);
    if (!edition) return `The edition of ${identity[1]} first examined in ${identity[2]} is not saved in the library.`;
    return once(`point ${edition} ${end.address}`, () => one(db, "SELECT id FROM syllabus_node WHERE edition_id=? AND node_key=?", [edition, text(end.address)])?.[0])
      ?? `The edition of ${identity[1]} has no point with the address ${end.address}.`;
  };
  file.links.forEach((link, index) => {
    const name = [link?.from, link?.to].map((end) => `${text(end?.syllabus?.code)} ${text(end?.address)}`.trim()).join(" and ");
    const refuse = (reason) => { unplaced.push({ tag: index + 1, name, reason }); };
    if (!LINK_RELATIONS.includes(link?.relation)) return refuse(`The relation must be one of ${LINK_RELATIONS.join(", ")}.`);
    if (!text(link.rationale)) return refuse("The link gives no reason.");
    const source = point(link.from), target = point(link.to);
    if (typeof source === "string") return refuse(source);
    if (typeof target === "string") return refuse(target);
    if (source === target) return refuse("A point is not linked to itself.");
    placed.push({ source, target, relation: link.relation, rationale: text(link.rationale), limitations: text(link.limitations) || null });
  });
  return { placed, unplaced };
}

// Save what placeLinks placed, each as a proposal of the file's one derivation
// run. Two points already linked, in either direction and not superseded, are
// left alone, so a file saved twice changes nothing (already).
export function saveLinks(db, { file, sha256, placed, unplaced, createdAt }) {
  const { producer } = file, digest = `json_extract(configuration_json, '$.file_sha256')`;
  let run = one(db, `SELECT id, json_extract(configuration_json, '$.unplaced') FROM derivation_run WHERE purpose=? AND ${digest}=?`, [LINK_PURPOSE, sha256]);
  const pair = ({ source, target }) => `${Math.min(source, target)} ${Math.max(source, target)}`;
  const seen = new Set(), fresh = placed.filter((link) => {
    if (seen.has(pair(link))) return false;
    seen.add(pair(link));
    return !one(db, `SELECT 1 FROM syllabus_crosswalk WHERE review_state<>'superseded'
      AND ((source_node_id=? AND target_node_id=?) OR (source_node_id=? AND target_node_id=?))`, [link.source, link.target, link.target, link.source]);
  });
  const summary = { added: fresh.length, present: placed.length - fresh.length, unplaced, links: true,
    already: !placed.length || (Boolean(run) && !fresh.length && run[1] === unplaced.length) };
  if (summary.already) return summary;
  const configuration = JSON.stringify({ contract: LINK_CONTRACT, version: file.version, file_sha256: sha256, links: file.links.length, unplaced: unplaced.length });
  if (run) db.run("UPDATE derivation_run SET configuration_json=? WHERE id=?", [configuration, run[0]]);
  else {
    db.run(`INSERT INTO derivation_run (purpose, producer_kind, producer_ref, model_ref, prompt_sha256, configuration_json, created_at) VALUES (?,?,?,?,?,?,?)`,
      [LINK_PURPOSE, producer.kind, text(producer.ref), producer.model ?? null, producer.prompt_sha256 ?? null, configuration, createdAt]);
    run = one(db, "SELECT last_insert_rowid()");
  }
  for (const { source, target, relation, rationale, limitations } of fresh)
    db.run(`INSERT INTO syllabus_crosswalk (source_node_id, target_node_id, relation, rationale, limitations, derivation_run_id, review_state, created_at)
      VALUES (?,?,?,?,?,?,'proposed',?)`, [source, target, relation, rationale, limitations, run[0], createdAt]);
  return summary;
}

// Links that follow from the wording alone, with no model, between two saved
// editions { board, code, first }: points with the same words, found first at
// the same address, then where the words occur once on each side, then below
// points already linked. Two points whose points below all match are
// equivalent; where only one side's all do, that side is the narrower; else they
// overlap. Returns the links of a file; points withdrawn by a notice are left out.
export function identicalLinks(db, from, to) {
  const load = (syllabus) => {
    const edition = one(db, `SELECT sp.edition_id FROM syllabus_edition_span sp JOIN syllabus_edition e ON e.id=sp.edition_id
      JOIN syllabus s ON s.id=e.syllabus_id WHERE s.awarding_body=? AND s.code=? AND sp.first_exam_year=?`, [syllabus.board, text(syllabus.code), Number(syllabus.first)])?.[0];
    if (!edition) throw new Error(`The library has no saved edition of ${syllabus.board} ${syllabus.code} first examined in ${syllabus.first}.`);
    const points = new Map(rows(db, `SELECT n.id, n.parent_id, n.node_key, n.kind, n.title, coalesce(n.outcome_text, '') FROM syllabus_node n
      JOIN syllabus_edition_span sp ON sp.edition_id=n.edition_id LEFT JOIN syllabus_node_detail d ON d.node_id=n.id
      WHERE n.edition_id=? AND coalesce(d.batch_id >= sp.batch_id, 1) ORDER BY n.position, n.id`, [edition])
      .map(([id, parent, key, kind, title, words]) => [id, { id, parent, key, kind: kind === "item" ? "outcome" : kind,
        words: `${title}\n${words.startsWith(title) ? words : `${title} ${words}`}`.replace(/\s+/g, " ").trim(), below: [], match: null }]));
    for (const point of points.values()) points.get(point.parent)?.below.push(point);
    return { points: [...points.values()], byId: points,
      end: (point) => ({ syllabus: { board: syllabus.board, code: text(syllabus.code), first_exam_year: Number(syllabus.first) }, address: point.key }) };
  };
  const a = load(from), b = load(to);
  const same = (x, y) => x.kind === y.kind && x.words === y.words;
  const join = (x, y) => { x.match = y; y.match = x; };
  // 1. The same address and words.
  const byKey = new Map(b.points.map((point) => [point.key, point]));
  for (const x of a.points) { const y = byKey.get(x.key); if (y && !y.match && same(x, y)) join(x, y); }
  // 2. Words that occur once on each side, where they are long enough to say
  // what the point is: a short entry ("water") or opening ("State that:") says
  // nothing about where it sits, and is left to step 3.
  const index = (points) => {
    const found = new Map();
    for (const point of points) found.set(point.kind + "\n" + point.words, [...(found.get(point.kind + "\n" + point.words) ?? []), point]);
    return found;
  };
  const inA = index(a.points), inB = index(b.points);
  for (const [words, [x, more]] of inA) {
    const [y, other] = inB.get(words) ?? [];
    if (!more && y && !other && !x.match && !y.match && x.words.length >= 25) join(x, y);
  }
  // 3. Below two linked points, or at the top of both: the one with the same words.
  for (let changed = true; changed;) {
    changed = false;
    for (const x of a.points) {
      if (x.match) continue;
      const above = a.byId.get(x.parent);
      if (x.parent != null && !above?.match) continue;
      const among = (above ? above.match.below : b.points.filter((point) => point.parent == null)).filter((y) => !y.match && same(x, y));
      if (among.length === 1 && (above ? above.below : a.points.filter((point) => point.parent == null)).filter((other) => !other.match && same(other, x)).length === 1) {
        join(x, among[0]);
        changed = true;
      }
    }
  }
  // Whether everything below a point is matched by something below its match, all the way down.
  const whole = (point) => point.whole ??= point.below.every((below) => below.match && below.match.parent === point.match.id && whole(below));
  return a.points.filter((x) => x.match).map((x) => {
    const y = x.match, mine = whole(x), theirs = whole(y);
    const relation = mine && theirs ? "equivalent" : mine ? "narrower" : theirs ? "broader" : "overlaps";
    return { from: a.end(x), to: b.end(y), relation, rationale: "The wording is identical.",
      ...(relation === "equivalent" ? {} : { limitations: relation === "overlaps" ? "Not every point below either of them is matched below the other."
        : `The ${relation === "narrower" ? "second" : "first"} has points below it that the other does not.` }) };
  });
}
