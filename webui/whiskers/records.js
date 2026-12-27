// Relational projection of the shared model, following CambridgeStore and the
// MCQ/written importers. The caller supplies a private, canonical-schema DB.
import * as ibRecords from "./boards/ib/records.js";
import { digest, sourcePath } from "./catalogue.js";
import { union, readingOrder } from "./geometry.js";
import { componentSnapshot } from "./versions.js";
import { headerQuantity } from "./quantities.js";
import { FORMATS } from "../native/formats.js";
import { INTENT_CUES, intentCues } from "./intent-cues.js";
import { coverMarks } from "./cover-marks.js";

// Cell roles (header, given, response, blank) aligned with cells, and the
// column quantities its headers state. With header_rows the first row of cells
// is the header; without, only a first row that is all "quantity / unit" is.
function tableReading(cells, headerRows) {
  const first = cells[0] ?? [],
    filled = first.filter((cell) => String(cell ?? "").trim());
  const headed = Array.isArray(headerRows) && headerRows.length > 0;
  const header = headed || (filled.length > 0 && filled.every((cell) => headerQuantity(cell)));
  const cell_roles = cells.map((row, index) =>
    row.map((cell) => {
      const text = String(cell ?? "").trim();
      if (header && index === 0) return "header";
      if (!text) return "blank";
      return /^(?:[.\u2026]\s*){3,}$/.test(text) ? "response" : "given";
    }));
  const headings = headed
    ? headerRows.flat().map((cell) => [cell.column, cell.text])
    : header ? first.map((text, column) => [column, text]) : [];
  const column_quantities = headings.flatMap(([column, text]) => {
    const found = headerQuantity(text);
    return found ? [{ column, ...found }] : [];
  });
  return column_quantities.length ? { cell_roles, column_quantities } : { cell_roles };
}

// A table is complete only when its layout confirmed that the cells are the
// whole printed table (table_reasons, written-tables.js and mcq-tables.js) and
// no text in it carries maths that the plain cells would read flat. A table
// no layout checked stays partial without a reason.
function tableCompleteness(block, blocks) {
  if (!Array.isArray(block.table_reasons)) return { completeness: "partial", reasons: [] };
  const reasons = [...block.table_reasons];
  const maths = ({ formulas }) => formulas?.some(({ plain }) => !plain);
  if (!reasons.includes("maths") && (maths(block) || blocks.some((other) => other.owner === block && maths(other))))
    reasons.push("maths");
  return { completeness: reasons.length ? "partial" : "complete", reasons };
}

const RESPONSE_FORMS = { dotted: "line", box: "box" };
// The nearest text block on the space's printed line, before it (side -1) or
// after it (side 1).
function beside(blocks, space, side) {
  const line = space.lines?.[0];
  // A space drawn as artwork has no line: match the row by vertical overlap.
  const y = (space.box[1] + space.box[3]) / 2;
  const near = blocks.filter((block) => block.kind === "text" &&
    (line === undefined ? block.box[1] <= y && y <= block.box[3] : block.lines?.includes(line)) &&
    (side < 0 ? block.box[2] <= space.box[0] + 1 : block.box[0] >= space.box[2] - 1));
  near.sort((a, b) => side < 0 ? b.box[2] - a.box[2] : a.box[0] - b.box[0]);
  return near[0] ?? null;
}
// Native objects (schema/native-formats.md §5, §6.2) for the blocks just
// stored: each answer space with its prompt and unit, each table's cell roles
// and quantities, and each labelled figure with its labels and the points
// where their leader lines touch it. Charts, flow graphs and tables say
// whether they are complete; the others are partial readings.
function addNativeObjects(database, document, page, blocks, stored) {
  const positions = new Map();
  const object = (block, format, value, links = [], more = {}) => {
    const owner = stored.get(block);
    if (!owner) return;
    const position = positions.get(owner.id) ?? 0;
    positions.set(owner.id, position + 1);
    const id = insert(database, "native_object", {
      block_id: owner.id,
      position,
      format,
      format_version: FORMATS[format].version,
      value: JSON.stringify({ v: FORMATS[format].version, ...value }),
      completeness: more.completeness ?? "partial",
      evidence_json: more.evidence ? JSON.stringify(more.evidence) : undefined,
    });
    insert(database, "native_object_source", { object_id: id, position: 0, region_id: owner.source });
    if (more.plot)
      insert(database, "native_object_source", { object_id: id, position: 1, region_id: region(database, document, page, more.plot) });
    // Then each plotted series, in series order (position 2 is s1).
    (more.series ?? []).forEach((box, index) =>
      insert(database, "native_object_source", { object_id: id, position: 2 + index, region_id: region(database, document, page, box) }));
    links.filter((link) => stored.has(link.block)).forEach((link, index) =>
      insert(database, "native_link", {
        object_id: id,
        position: index,
        role: link.role,
        element_key: link.key ?? "",
        block_id: stored.get(link.block).id,
        anchor_x: link.anchor?.[0] ?? null,
        anchor_y: link.anchor?.[1] ?? null,
      }));
  };
  const labels = new Map();
  // A chart's tick labels and captions are linked to its axes, and a flow
  // graph's labels to its nodes and edges, and a circuit's to its components, gates
  // and nets, not left as plain figure labels.
  // A figure printing two graphs has a chart for each (block.charts).
  const chartsOf = (block) => block.charts ?? (block.chart ? [block.chart] : []);
  const charted = new Set(blocks.flatMap((block) => [...chartsOf(block).flatMap((chart) => chart.links), ...(block.flow?.links ?? []), ...(block.circuit?.links ?? []), ...(block.logic?.links ?? []), ...(block.venn?.links ?? []), ...(block.tree?.links ?? []), ...(block.molecule?.links ?? []), ...(block.electrons?.links ?? []), ...(block.pedigree?.links ?? []), ...(block.optics?.links ?? []), ...(block.geometry?.links ?? []), ...(block.forces?.links ?? []), ...(block.field?.links ?? []), ...(block.wave?.links ?? []), ...(block.pie?.links ?? []), ...(block.panel?.links ?? []), ...(block.chromatogram?.links ?? []), ...(block.particles?.links ?? []), ...(block.stem_leaf?.links ?? [])]
    .map((link) => link.block)));
  for (const block of blocks) {
    // Typed dot leaders carry no shape: they are a line.
    if (block.kind === "response_space" && RESPONSE_FORMS[block.response_shape ?? "dotted"])
      object(block, "response", {
        form: RESPONSE_FORMS[block.response_shape ?? "dotted"],
        ...(block.unit ? { unit: block.unit } : {}),
      }, [
        { role: "prompt", block: block.prompt && beside(blocks, block, -1) },
        { role: "unit", block: block.unit && beside(blocks, block, 1) },
      ]);
    if (Array.isArray(block.cells)) {
      const { completeness, reasons } = tableCompleteness(block, blocks);
      object(block, "table", {
        ...tableReading(block.cells, block.header_rows),
        ...(reasons.length ? { unrepresented: [{ key: "table", reasons }] } : {}),
      }, [], { completeness });
    }
    for (const chart of chartsOf(block))
      object(block, "chart", chart.value, chart.links, {
        completeness: chart.completeness,
        plot: chart.value.layout.plot,
        series: chart.series_regions,
        evidence: {
          paints: chart.paints,
          fit_pt: chart.fit_pt,
          ...(chart.series_paints ? { series_paints: chart.series_paints } : {}),
        },
      });
    if (block.flow)
      object(block, "flow_graph", block.flow.value, block.flow.links, {
        completeness: block.flow.completeness,
        evidence: { paints: block.flow.paints },
      });
    if (block.circuit)
      object(block, "netlist.electric", block.circuit.value, block.circuit.links, { completeness: block.circuit.completeness });
    if (block.logic)
      object(block, "netlist.logic", block.logic.value, block.logic.links, { completeness: block.logic.completeness });
    if (block.venn)
      object(block, "venn", block.venn.value, block.venn.links, { completeness: block.venn.completeness });
    if (block.tree)
      object(block, "tree", block.tree.value, block.tree.links, { completeness: block.tree.completeness });
    if (block.molecule)
      object(block, block.molecule.format ?? "molecule", block.molecule.value, block.molecule.links, { completeness: block.molecule.completeness });
    if (block.electrons)
      object(block, "electron_diagram", block.electrons.value, block.electrons.links, { completeness: block.electrons.completeness });
    if (block.pedigree)
      object(block, "pedigree", block.pedigree.value, block.pedigree.links, { completeness: block.pedigree.completeness });
    if (block.optics)
      object(block, "optics", block.optics.value, block.optics.links, { completeness: block.optics.completeness });
    if (block.field)
      object(block, "field", block.field.value, block.field.links, { completeness: block.field.completeness });
    if (block.stem_leaf)
      object(block, "stem_leaf", block.stem_leaf.value, block.stem_leaf.links, { completeness: block.stem_leaf.completeness });
    if (block.particles)
      object(block, "particles", block.particles.value, block.particles.links, { completeness: block.particles.completeness });
    if (block.chromatogram)
      object(block, "chromatogram", block.chromatogram.value, block.chromatogram.links, { completeness: block.chromatogram.completeness });
    if (block.panel)
      object(block, "panel", block.panel.value, block.panel.links, { completeness: block.panel.completeness });
    if (block.pie)
      object(block, "pie", block.pie.value, block.pie.links, { completeness: block.pie.completeness });
    if (block.wave)
      object(block, "wave", block.wave.value, block.wave.links, { completeness: block.wave.completeness });
    if (block.forces)
      object(block, "forces", block.forces.value, block.forces.links, { completeness: block.forces.completeness });
    if (block.geometry)
      object(block, "geometry", block.geometry.value, block.geometry.links, { completeness: block.geometry.completeness });
    // A number line with nothing on it is where the student draws (a printed
    // scale is read, not drawn on).
    if (block.chart?.value.kind === "number_line" && !block.chart.value.scale && !block.chart.value.series && !block.chart.value.unrepresented)
      object(block, "response", { form: "number_line", expects: "drawing" });
    // A table's cells and row letters are read in its grid (`cells`): a table
    // is not also a labelled figure.
    if (block.owner && !charted.has(block) && !Array.isArray(block.owner.cells)) {
      if (!labels.has(block.owner)) labels.set(block.owner, []);
      labels.get(block.owner).push({ role: "label", block, anchor: block.leader_anchor });
    }
  }
  for (const [figure, links] of labels) object(figure, "labelled_figure", {}, links);
}

export function rows(database, sql, params = []) {
  const result = database.exec(sql, params)[0];
  return result
    ? result.values.map((values) =>
        Object.fromEntries(
          result.columns.map((name, index) => [name, values[index]]),
        ),
      )
    : [];
}
export function insert(database, table, values) {
  const entries = Object.entries(values).filter(
    ([, value]) => value !== undefined,
  );
  if (
    ![table, ...entries.map(([name]) => name)].every((name) =>
      /^[a-z][a-z0-9_]*$/.test(name),
    )
  )
    throw new Error("Invalid relational identifier.");
  return database.insert(
    'INSERT INTO "' +
      table +
      '" (' +
      entries.map(([name]) => '"' + name + '"').join(",") +
      ") VALUES (" +
      entries.map(() => "?").join(",") +
      ")",
    entries.map(([, value]) => value),
  );
}
// source_region requires an on-page box with positive area. Evidence can break
// both: ink that starts just outside the page, and text whose glyphs have no
// advance (a line of combining marks). Clamp to the page origin and keep a
// hairline extent, so one such box cannot fail the whole document.
function region(database, document, page, box) {
  const [x0, y0, x1, y1] = box.map((value) => Math.round(value * 1000) / 1000),
    left = Math.max(0, x0),
    top = Math.max(0, y0);
  return insert(database, "source_region", {
    document_id: document,
    page_index: page,
    x0: left,
    y0: top,
    x1: Math.max(x1, left + 0.001),
    y1: Math.max(y1, top + 0.001),
  });
}
function decodeBase64(value) {
  const text = atob(value), bytes = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index += 1) bytes[index] = text.charCodeAt(index);
  return bytes;
}
// A component a reviewer assigned because the cover does not print one.
function assignedComponent(value) {
  const tiers = ["core", "extended", "shared"];
  if (
    !value ||
    typeof value.description !== "string" ||
    !value.description.trim() ||
    value.description.length > 80 ||
    !tiers.includes(value.tier)
  )
    throw new Error("An assigned component needs a name and a tier of core, extended or shared.");
  return { description: value.description.trim(), tier: value.tier };
}
// Syllabuses missing from the reference list take their subject and
// qualification from the cover ("FURTHER MATHEMATICS 9231/32").
function coverSyllabus(cover, code) {
  const lines = cover.split("\n").map((text) => text.trim());
  const at = lines.findIndex((text) => new RegExp("\\b" + code + "\\s*/\\s*\\d").test(text));
  // The subject precedes the code on its line, or is the line above it.
  let subject = at < 0 ? null : lines[at].slice(0, lines[at].search(new RegExp("\\b" + code))).trim();
  if (at >= 0 && !subject)
    subject = lines.slice(0, at).reverse().find(Boolean) ?? null;
  if (subject && (/^Cambridge\b/i.test(subject) || /\d/.test(subject))) subject = null;
  const small = new Set(["and", "of", "the", "for", "in", "with"]);
  const title = subject && /\p{L}{3}/u.test(subject) && subject.length <= 60
    ? subject === subject.toUpperCase()
      ? subject.toLowerCase().replace(/[\p{L}']+/gu, (word, at) => at && small.has(word) ? word : word[0].toUpperCase() + word.slice(1))
      : subject
    : null;
  const qualification = /\bO Level\b|\bOrdinary Level\b/i.test(cover) ? "O_LEVEL" :
    /\bA Level\b|\bAS Level\b|\bAdvanced (?:Subsidiary )?Level\b/i.test(cover) ? "AS_A_LEVEL" :
    /\bIGCSE\b/i.test(cover) ? "IGCSE" : null;
  return { title, qualification };
}
// Replace the code-only placeholder an earlier import stored for a syllabus
// once a real name is known; never overwrite a name.
export function nameSyllabus(db, id, { code, title, qualification }) {
  if (title && title !== code)
    db.run("UPDATE syllabus SET title=?, qualification=COALESCE(?, qualification) WHERE id=? AND title=code", [title, qualification, id]);
}
// Names stored with the stripes of the cover's barcode read as "=" and "≡"
// ("≡== First Language Russian"), before glyph-identity.js barcodes().
const barcodeNames = {
  "0515": "Dutch – Foreign Language", "0516": "Russian – First Language", "0521": "Korean – First Language",
  "0540": "Portuguese – Foreign Language", "0543": "Greek – Foreign Language", "0545": "Indonesian – Foreign Language",
};
export function repairBarcodeNames(db) {
  for (const [code, title] of Object.entries(barcodeNames))
    db.run("UPDATE syllabus SET title=? WHERE awarding_body='Cambridge' AND code=? AND title GLOB '[=≡]*'", [title, code]);
}
function paperFormat(metadata, cover, pipeline, assigned) {
  // Cover labels never block an import: what is not printed gets a default
  // and a review note, and a reviewer's assignment replaces it.
  if (pipeline === "mcq") {
    return {
      key: "cambridge-mcq",
      description: "Cambridge multiple choice",
      tier:
        cover
          .match(/Multiple Choice\s*\(?(Core|Extended)\b/i)?.[1]
          .toLowerCase() ?? null,
    };
  }
  // The component is whatever the cover prints after "Paper N" on that line,
  // up to the session or date; any syllabus's component names are accepted.
  const session =
    /\s*(?:(?:February|March|May|June|October|November)(?:\s*\/\s*(?:March|June|November))?\b|Specimen\b|For [Ee]xamination\b|\d{4}\b).*$/;
  const name = [...cover.matchAll(/\bPaper \d+[ \t]+([^\n]+)/g)]
    .map((match) => match[1].replace(session, "").trim())
    .find(Boolean);
  if (!name && assigned)
    return { key: "cambridge-written", ...assignedComponent(assigned), assigned: true };
  // No tier is inferred where none is printed.
  if (!name)
    return { key: "cambridge-written", description: "Paper " + metadata.paper, tier: null,
      defaulted: "The cover names no component; stored as Paper " + metadata.paper + " with no tier." };
  // A tier is read only where printed, bracketed or not; older covers print
  // it bare, so store one spelling.
  const tier = name.match(/\(?\b(Core|Extended)\b\)?/i);
  return {
    key: "cambridge-written",
    description: name.replace(/^\(?(Core|Extended)\)?$/i, "($1)"),
    tier: tier?.[1].toLowerCase() ?? "shared",
  };
}
function addPartSources(database, document, partId, part, descendants) {
  const byPage = new Map();
  for (const owned of part.path ? [part] : [part, ...descendants]) {
    for (const [page, box] of owned.printed_at ?? []) {
      if (!byPage.has(page)) byPage.set(page, []);
      byPage.get(page).push(box);
    }
    for (const [page, blocks] of Object.entries(owned.pages)) {
      const number = Number(page);
      if (!byPage.has(number)) byPage.set(number, []);
      byPage.get(number).push(...blocks.map((block) => block.box));
    }
  }
  let position = 0;
  for (const [page, boxes] of [...byPage].sort((a, b) => a[0] - b[0]))
    if (boxes.length) {
      insert(database, "part_source", {
        part_id: partId,
        position: position++,
        region_id: region(database, document, page - 1, union(boxes)),
      });
    }
}
// A "Fig. 1.2" or "Table 2.5" caption stays a text block in the question and is
// linked to the figure or table it names: the nearest one above or below it on
// the same page, overlapping it across. Figures prefer their caption below,
// tables above. Ambiguous or distant captions stay unlinked.
// "Fig. 1.1", "Table 2", or titled after a colon or dash: "Figure 3: Mean
// daily maximum temperature" ("Table 2 shows…" is prose, not a caption).
const CAPTION = /^(Fig(?:ure)?|Table)\.?\s*\d+(?:\.\d+)*(?:(?:\s*[:–—]|\s+-)\s+\S.*)?$/i;
function captionTargets(blocks) {
  const targets = new Map();
  const artwork = blocks.filter((b) => ["figure", "graph", "matching", "table"].includes(b.kind) || b.cells);
  for (const block of blocks) {
    const match = block.kind === "text" && !block.owner && CAPTION.exec((block.text ?? "").trim());
    if (!match) continue;
    const table = /^t/i.test(match[1]);
    const [l, t, r, b] = block.box;
    const scored = artwork
      .filter((a) => Math.min(r, a.box[2]) - Math.max(l, a.box[0]) > 0 && (table ? a.kind === "table" || a.cells : a.kind !== "table"))
      .map((a) => {
        const below = t >= a.box[3] - 2, above = b <= a.box[1] + 2;
        const gap = below ? t - a.box[3] : above ? a.box[1] - b : Infinity;
        return { a, gap: gap + ((table ? below : above) ? 20 : 0) };
      })
      .filter(({ gap }) => gap <= 60)
      .sort((x, y) => x.gap - y.gap);
    if (scored.length && (scored.length < 2 || scored[1].gap - scored[0].gap > 5)) targets.set(block, scored[0].a);
  }
  return targets;
}
// Wording cues (schema/native-formats.md §10): one deliberate_error hint per
// part, from the first part-level text block that states it. Labels, captions,
// choices and response prompts or units are not part-level wording.
function addIntentCues(database, partId, blocks, stored, cues) {
  if (!cues?.set || cues.done) return;
  const skip = new Set([...captionTargets(blocks).keys()]);
  for (const space of blocks.filter((block) => block.kind === "response_space"))
    for (const side of [-1, 1]) {
      const near = beside(blocks, space, side);
      if (near) skip.add(near);
    }
  const texts = blocks
    .filter((block) => block.kind === "text" && !block.owner && !block.choice && !skip.has(block) && stored.has(block))
    .map((block) => ({ block, text: block.text }));
  const hit = intentCues(texts, cues.set)[0];
  if (!hit) return;
  const owner = stored.get(hit.block);
  insert(database, "content_intent", {
    part_id: partId,
    block_id: owner.id,
    object_id: null,
    element_key: "",
    intent: hit.intent,
    basis: "question_wording",
    note: `cue:${hit.rule}: ${hit.sentence.slice(0, 120)}`,
    evidence_region_id: owner.source,
  });
  cues.done = true;
}
function storeBlocks(
  database,
  document,
  partId,
  page,
  blocks,
  choices,
  assets,
  positions,
  markers,
  cues = null,
) {
  const stored = new Map();
  for (const block of blocks) {
    const text = block.text ?? "",
      formulas = block.formulas ?? [];
    const payload = {
      source_text: block.source_text ?? text,
      line_ids: block.lines,
      source_page: page + 1,
      source_spans: block.source_style_evidence ?? [],
      typography: block.typography ?? [],
    };
    const mathSources = formulas
      .filter((formula) => formula.source_paths?.length)
      .map((formula) => ({
        char_start: formula.start,
        paths: formula.source_paths,
      }));
    if (mathSources.length) payload.math_sources = mathSources;
    if (
      markers &&
      block.choice &&
      block.lines[0] === markers[block.choice]?.[0]
    )
      payload.choice_marker = true;
    for (const key of ["cells", "header_rows", "cell_bold", "cell_runs", "cell_spans", "open_cells", "math_layout", "response_shape", "symbols"])
      if (block[key] != null) payload[key] = block[key];
    const source = region(database, document, page, block.box),
      choice = choices.get(block.choice) ?? null;
    const position = positions.get(choice) ?? 0;
    positions.set(choice, position + 1);
    const file = block.asset ? assets.get(block.asset.path) : null;
    if (block.asset && !file)
      throw new Error("Missing captured asset: " + block.asset.path);
    const id = insert(database, "content_block", {
      part_id: partId,
      choice_id: choice,
      position,
      kind: block.kind,
      plain_text: text || null,
      payload_json: JSON.stringify(payload),
      asset_file_id: file ?? null,
    });
    insert(database, "block_source", {
      block_id: id,
      position: 0,
      region_id: source,
    });
    for (const formula of formulas)
      insert(database, "content_math", {
        block_id: id,
        char_start: formula.start,
        char_end: formula.end,
        latex: formula.latex,
        source_region_id: region(database, document, page, formula.box),
        font_family: formula.font_family,
        font_size: formula.font_size,
      });
    if (file && ["figure", "graph", "matching"].includes(block.kind)) {
      // No per-paint visibility manifest is fabricated from an SVG container.
      insert(database, "figure_replay", {
        figure_block_id: id,
        source_region_id: source,
        asset_file_id: file,
        paint_manifest_json: "[]",
      });
    }
    stored.set(block, { id, source });
  }
  const counts = new Map();
  for (const block of blocks)
    if (block.owner) {
      const owner = stored.get(block.owner),
        label = stored.get(block);
      if (!owner)
        throw new Error("Figure label owner is outside its source layout.");
      const position = counts.get(owner.id) ?? 0;
      counts.set(owner.id, position + 1);
      insert(database, "figure_component", {
        figure_block_id: owner.id,
        position,
        kind: "label",
        source_region_id: label.source,
        label_block_id: label.id,
      });
    }
  for (const [block, target] of captionTargets(blocks)) {
    const owner = stored.get(target), caption = stored.get(block);
    if (!owner || !caption) continue;
    const position = counts.get(owner.id) ?? 0;
    counts.set(owner.id, position + 1);
    insert(database, "figure_component", {
      figure_block_id: owner.id,
      position,
      kind: "caption",
      source_region_id: caption.source,
      label_block_id: caption.id,
    });
  }
  addNativeObjects(database, document, page, blocks, stored);
  addIntentCues(database, partId, blocks, stored, cues);
}
export async function projectRecords(
  database,
  model,
  metadata,
  filename,
  bytes,
  syllabusIndex,
  provider,
  assigned = null,
) {
  const pipeline = model.route.path.split("/").at(-1);
  // A board module supplies its own syllabus, format and maximum mark; its
  // pipeline is registered separately in versions.js.
  const board = model.route.path.startsWith("ib/") ? ibRecords : null,
    registered = board ? "ib_" + pipeline : pipeline;
  // Wording cues are read for English written papers only.
  const intentSet = pipeline === "written" && !metadata.language ? INTENT_CUES[`${model.route.path.split("/")[0]}/en`] : null;
  if (
    !["mcq", "written"].includes(pipeline) ||
    metadata.type !== "qp" ||
    !metadata.syllabus.length ||
    (metadata.syllabus.length !== 1 && board)
  )
    throw new Error(
      "Relational JS extraction currently supports single-syllabus question papers only.",
    );
  const year = 2000 + Number(metadata.year),
    edition = model.route.edition;
  if (!(edition[0] <= year && year <= edition[1]))
    throw new Error(
      "Exam year must fall within the supplied syllabus edition.",
    );
  const format = board ? board.format(pipeline) : paperFormat(metadata, model.cover, pipeline, assigned),
    reference = syllabusIndex[metadata.syllabus[0]];
  const printedMaximum = board?.maximumMarks(model.cover);
  const coverTotal = board ? null : coverMarks(model.cover).total;
  const maximum = board ? (printedMaximum ? [null, printedMaximum] : null) : coverTotal ? [null, coverTotal] : null;
  const printed = coverSyllabus(model.cover, metadata.syllabus[0]);
  const syllabus = insert(database, "syllabus", board ? board.syllabus(metadata.syllabus[0], metadata.subject_name) : {
    awarding_body: "Cambridge",
    code: metadata.syllabus[0],
    qualification: reference?.qualification ?? printed.qualification ?? "IGCSE",
    title: reference?.subject ?? printed.title ?? metadata.syllabus[0],
  });
  const editionId = insert(database, "syllabus_edition", {
    syllabus_id: syllabus,
    first_exam_year: edition[0],
    last_exam_year: edition[1],
    publication_version: model.route.provisional_edition ? "unverified" : "1",
  });
  const form = insert(database, "assessment_format", {
    format_key: format.key,
    format_revision: "1",
    description: format.description,
  });
  const paper = insert(database, "paper", {
    exam_year: year,
    series_code: metadata.session,
    maximum_marks: maximum ? Number(maximum[1]) : null,
  });
  const entry = (edition_id) => insert(database, "paper_entry", {
    paper_id: paper,
    edition_id,
    exam_year: year,
    series_code: metadata.session,
    component_code: metadata.paper,
    variant_code: board ? board.variant(metadata) : metadata.timezone ?? "",
    assessment_format_id: form,
    tier: format.tier,
    language: metadata.language ?? "",
  });
  entry(editionId);
  // A cover shared by two syllabi (0580/0581) is one paper entered under each.
  for (const code of metadata.syllabus.slice(1)) {
    const other = syllabusIndex[code], named = coverSyllabus(model.cover, code);
    const id = insert(database, "syllabus", {
      awarding_body: "Cambridge",
      code,
      qualification: other?.qualification ?? named.qualification ?? "IGCSE",
      title: other?.subject ?? named.title ?? code,
    });
    entry(insert(database, "syllabus_edition", {
      syllabus_id: id,
      first_exam_year: edition[0],
      last_exam_year: edition[1],
      publication_version: model.route.provisional_edition ? "unverified" : "1",
    }));
  }
  const sourceHash = await digest(bytes),
    file = insert(database, "local_file", {
      sha256: sourceHash,
      relative_path: sourcePath(metadata, reference?.qualification ?? printed.qualification),
      media_type: "application/pdf",
      byte_count: bytes.byteLength,
    });
  const document = insert(database, "document", {
    file_id: file,
    kind: "question_paper",
    original_filename: filename,
    metadata_json: JSON.stringify(metadata),
  });
  insert(database, "paper_document", {
    paper_id: paper,
    document_id: document,
  });
  for (const page of model.pages)
    insert(database, "document_page", {
      document_id: document,
      page_index: page.page_index,
      printed_label: page.printed_label,
      width_pt: page.width,
      height_pt: page.height,
      rotation: page.rotation,
    });
  for (const { code, box } of model.cover_codes) {
    insert(database, "document_cover_code", {
      document_id: document,
      printed_code: code,
      source_region_id: region(database, document, 0, box),
    });
  }
  const configuration = {
    engine: "whiskers-js",
    engine_revision: 1,
    evidence_provider: provider,
    resolved_path: model.route.path,
    edition,
    edition_status: model.route.provisional_edition
      ? "exam_year_only"
      : "identified_or_supplied",
    // Kept under the option's name so later updates reuse the reviewer's choice.
    ...(format.assigned
      ? { component: { description: format.description, tier: format.tier } }
      : {}),
    // Glyph assignment keys this run looked up, with the text applied (null
    // when none was assigned). Maintenance re-extracts when one changes.
    ...(Object.keys(model.glyphs?.inputs ?? {}).length
      ? { glyph_inputs: model.glyphs.inputs }
      : {}),
  };
  const diagnostics = [
    ...(format.defaulted ? [{ reason: format.defaulted, review: "component" }] : []),
    ...model.missing.map((reason) => ({ reason })),
    ...(model.glyphs?.unresolved.length
      ? [{ reason: "Undecoded symbol glyphs", glyphs: model.glyphs.unresolved }]
      : []),
    ...(model.not_extracted?.length
      ? [{ reason: "Not extracted by this engine", not_extracted: model.not_extracted }]
      : []),
  ];
  const components = componentSnapshot(registered);
  const run = insert(database, "extraction_run", {
    document_id: document,
    importer_name: "whiskers-js-" + registered,
    importer_version: "1",
    profile_key: model.route.profile_key,
    profile_version: "1",
    configuration_json: JSON.stringify(configuration),
    components_json: JSON.stringify(components),
    state: "started",
  });
  const assets = new Map();
  for (const asset of model.assets) {
    const content = decodeBase64(asset.base64),
      hash = await digest(content);
    if (hash !== asset.sha256)
      throw new Error("Captured asset checksum mismatch.");
    let id = rows(database, "SELECT id FROM local_file WHERE sha256=?", [
      hash,
    ])[0]?.id;
    if (!id)
      id = insert(database, "local_file", {
        sha256: hash,
        relative_path: asset.path,
        media_type: asset.media_type,
        byte_count: content.byteLength,
      });
    insert(database, "file_content", { file_id: id, content });
    assets.set(asset.path, id);
  }
  const revisions = new Map(),
    partIds = new Map();
  if (pipeline === "mcq") {
    if (!model.questions.length)
      throw new Error("No multiple-choice questions found.");
    for (const question of model.questions) {
      const id = insert(database, "question", {
        origin: "paper",
        paper_id: paper,
        source_key: question.label,
        printed_label: question.label,
      });
      const revision = insert(database, "question_revision", {
        question_id: id,
        revision_number: 1,
        extraction_run_id: run,
      });
      revisions.set(question.label, revision);
      const part = insert(database, "question_part", {
        revision_id: revision,
        part_path: "",
        printed_label: question.label,
        position: 0,
        response_kind: "single_choice",
        ...(question.marks == null ? {} : { maximum_marks: question.marks }),
      });
      partIds.set(JSON.stringify([question.label, ""]), part);
      const choices = new Map(
        Object.keys(question.choices)
          .sort()
          .map((label, position) => [
            label,
            insert(database, "question_choice", {
              part_id: part,
              label,
              position,
            }),
          ]),
      );
      if (choices.size !== (question.labels ?? "ABCD").length)
        diagnostics.push({
          question: question.label,
          reason: "incomplete choice markers",
          found: [...choices.keys()],
        });
      insert(database, "part_source", {
        part_id: part,
        position: 0,
        region_id: region(
          database,
          document,
          question.page - 1,
          union([
            question.marker_box,
            ...question.blocks.map((block) => block.box),
          ]),
        ),
      });
      const positions = new Map();
      // Figures printed once for several questions head each of them. A list of
      // options printed once for them gives each its choices.
      for (const { page, blocks, choices: listed } of question.shared ?? [])
        storeBlocks(database, document, part, page - 1, blocks, listed ? choices : new Map(), assets, positions, listed ?? null);
      storeBlocks(
        database,
        document,
        part,
        question.page - 1,
        question.blocks,
        choices,
        assets,
        positions,
        question.choices,
      );
    }
    // IB: under half the questions the cover counts (one mark each): the margins
    // were misread, and the rest would be missing without a sign (IB Physics
    // P1 Spanish N20 gave 3 of 40).
    if (board && maximum && model.questions.length < Number(maximum[1]) / 2)
      throw new Error(`Only ${model.questions.length} of ${maximum[1]} multiple-choice questions were found.`);
    if (maximum && model.questions.length !== Number(maximum[1]))
      diagnostics.push({
        reason: "question count differs from cover total",
        printed: Number(maximum[1]),
        extracted: model.questions.length,
      });
  } else {
    if (!model.parts.some((part) => !part.path))
      throw new Error("No written questions found.");
    const siblings = new Map();
    for (const part of model.parts) {
      if (!part.path) {
        const id = insert(database, "question", {
          origin: "paper",
          paper_id: paper,
          source_key: part.question,
          printed_label: part.question,
        });
        revisions.set(
          part.question,
          insert(database, "question_revision", {
            question_id: id,
            revision_number: 1,
            extraction_run_id: run,
          }),
        );
      }
      const parentPath = part.path.includes("/")
        ? part.path.slice(0, part.path.lastIndexOf("/"))
        : "";
      const parent = part.path
        ? partIds.get(JSON.stringify([part.question, parentPath]))
        : null;
      if (part.path && !parent)
        throw new Error("Missing printed parent part: " + part.path);
      const siblingKey = JSON.stringify([part.question, parent]),
        position = siblings.get(siblingKey) ?? 0;
      siblings.set(siblingKey, position + 1);
      const id = insert(database, "question_part", {
        revision_id: revisions.get(part.question),
        parent_id: parent,
        part_path: part.path,
        printed_label: part.label ?? (part.path.split("/").at(-1) || part.question),
        position,
        response_kind: part.response_kind,
        maximum_marks: part.marks,
      });
      partIds.set(JSON.stringify([part.question, part.path]), id);
      const descendants = model.parts.filter(
        (other) =>
          other !== part &&
          other.question === part.question &&
          (!part.path || other.path.startsWith(part.path + "/")),
      );
      addPartSources(database, document, id, part, descendants);
      const positions = new Map(),
        cues = intentSet ? { set: intentSet, done: false } : null;
      for (const [page, blocks] of Object.entries(part.pages).sort(
        ([a], [b]) => Number(a) - Number(b),
      )) {
        storeBlocks(
          database,
          document,
          id,
          Number(page) - 1,
          readingOrder(blocks),
          new Map(),
          assets,
          positions,
          null,
          cues,
        );
      }
    }
    const leaves = model.parts.filter(
      (part) =>
        !model.parts.some(
          (other) =>
            other !== part &&
            other.question === part.question &&
            (!part.path || other.path.startsWith(part.path + "/")),
        ),
    );
    const extracted = leaves.reduce(
      (total, part) => total + (part.marks ?? 0),
      0,
    );
    if (maximum && extracted !== Number(maximum[1]))
      diagnostics.push({
        reason: "part marks differ from cover total",
        printed: Number(maximum[1]),
        extracted,
      });
  }
  for (const resource of model.references) {
    const id = insert(database, "paper_resource", {
      paper_id: paper,
      kind: resource.kind,
      title: resource.title,
      plain_text: resource.plain_text,
    });
    const dimensions = model.pages[resource.page - 1];
    insert(database, "resource_source", {
      resource_id: id,
      position: 0,
      region_id: region(database, document, resource.page - 1, [
        0,
        0,
        dimensions.width,
        dimensions.height,
      ]),
    });
  }
  // A printed section is a paper resource linked from each of its questions.
  for (const section of model.sections ?? []) {
    const id = insert(database, "paper_resource", {
      paper_id: paper,
      kind: "section",
      title: section.title ? `${section.label}: ${section.title}` : section.label,
      plain_text: section.instruction || null,
    });
    for (const [position, { page, box }] of [section, ...(section.continued ?? [])].entries())
      insert(database, "resource_source", {
        resource_id: id,
        position,
        region_id: region(database, document, page - 1, box),
      });
    for (const question of section.questions) {
      const part = partIds.get(JSON.stringify([question, ""]));
      if (part) insert(database, "part_resource", { part_id: part, resource_id: id });
    }
  }
  if (assets.size)
    diagnostics.push({
      reason:
        "Per-paint replay manifests are not yet available; retained SVG assets and label associations are stored",
    });
  database.run(
    "UPDATE extraction_run SET state='succeeded',diagnostics_json=? WHERE id=?",
    [JSON.stringify(diagnostics), run],
  );
  return {
    sourceHash,
    configuration,
    diagnostics,
    run,
    revisions: [...revisions.values()],
  };
}
