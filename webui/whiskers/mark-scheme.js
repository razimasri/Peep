// Conservative marking-group capture ported from mark_scheme.py at 1ba451e.
// Entries are source groups, not independently awardable points.
import { union } from "./geometry.js";
import { contentLines } from "./written-layout.js";
import { answerTableRows } from "./scheme-structure.js";
import { columnEntries, outlineEntries } from "./scheme-fallbacks.js";
import { markingCodeLegend, semanticRules } from "./scheme-semantics.js";
import { readSchemeLayout, turnedPage, withoutSeams } from "./scheme-layout.js";
import { schemeCellRuns } from "./scheme-notation.js";
import { readSchemeOutline } from "./scheme-outline.js";
import { readRuledScheme } from "./scheme-ruled.js";
import { componentSnapshot } from "./versions.js";
const labelPattern = /^\d+(?:\([a-zivx]+\))*$/i;
const normalize = (line) =>
  line.spans
    .map((span) => span.decoded_text ?? span.text)
    .join("")
    .trim();
const usedKey = (page, line) => JSON.stringify([page, line]);
function readingCoordinates(data) {
  const rotation = ((data.rotation % 360) + 360) % 360;
  if (!rotation) return data;
  const result = structuredClone(data);
  if (rotation === 90 || rotation === 270)
    [result.width, result.height] = [data.height, data.width];
  const point = ([x, y]) =>
    rotation === 90
      ? [data.height - y, x]
      : rotation === 180
        ? [data.width - x, data.height - y]
        : [y, data.width - x];
  const box = (bounds) =>
    union(
      [bounds[0], bounds[2]].flatMap((x) =>
        [bounds[1], bounds[3]].map((y) => {
          const [px, py] = point([x, y]);
          return [px, py, px, py];
        }),
      ),
    );
  for (const line of Object.values(result.lines)) {
    line.bbox = box(line.bbox);
    for (const span of line.spans) {
      span.bbox = box(span.bbox);
      span.origin = point(span.origin);
    }
  }
  result.lines = Object.fromEntries(
    Object.entries(result.lines).sort(
      ([, a], [, b]) =>
        Math.round(a.bbox[1] / 3) - Math.round(b.bbox[1] / 3) ||
        a.bbox[0] - b.bbox[0],
    ),
  );
  return result;
}
function entryFor(label, answer, marking, guidance, simple, source, bbox) {
  const maximum = /^\d+$/.test(marking) ? Number(marking) : null,
    unresolved = simple ? [] : ["marking_logic_not_interpreted"];
  if (maximum === null)
    unresolved.push("non_scalar_or_missing_mark_allocation");
  const rules = {
    schema_version: 1,
    kind: simple ? "choice" : "marking_group",
    allocation_text: marking,
    unresolved,
    source,
  };
  if (simple) rules.correct_choice = answer;
  return {
    printed_label: label,
    maximum_marks: maximum,
    answer_text: answer,
    guidance_text: guidance || null,
    rules,
    bbox,
  };
}
// Older multiple-choice keys: an unruled "Question Number | Key" grid, often
// two column pairs per page. Each number takes the nearest A–D letter on its
// row to its right. Accepted only as one complete 1..N sequence.
function keyGridEntries(pages) {
  const found = [];
  for (const [page, data] of pages.entries()) {
    const lines = Object.entries(data.lines);
    if (!lines.some(([, line]) => /^Key$/i.test(line.text.trim()))) continue;
    const letters = lines.filter(([, line]) => /^[A-D]$/.test(line.text.trim()));
    const taken = new Set();
    for (const [key, line] of lines) {
      if (!/^[1-9]\d{0,2}$/.test(line.text.trim())) continue;
      const mid = (line.bbox[1] + line.bbox[3]) / 2, height = line.bbox[3] - line.bbox[1];
      const match = letters
        .filter(([id, other]) => !taken.has(id) && other.bbox[0] > line.bbox[2] &&
          Math.abs((other.bbox[1] + other.bbox[3]) / 2 - mid) < height * 0.6)
        .sort(([, a], [, b]) => a.bbox[0] - b.bbox[0])[0];
      if (!match) continue;
      taken.add(match[0]);
      found.push({ page, label: line.text.trim(), answer: match[1].text.trim(),
        ids: [key, match[0]], bbox: union([line.bbox, match[1].bbox]) });
    }
  }
  const labels = found.map((item) => Number(item.label)).sort((a, b) => a - b);
  if (labels.length < 5 || labels.some((label, i) => label !== i + 1)) return { entries: [], used: [] };
  return {
    entries: found.sort((a, b) => a.label - b.label).map((item) => entryFor(item.label, item.answer, "1", "", true,
      { page_index: item.page, line_ids: item.ids, region_coordinates: "displayed_page", method: "key_grid" }, item.bbox)),
    used: found.flatMap((item) => item.ids.map((id) => usedKey(item.page, id))),
  };
}
export function extractScheme(evidence, questionStructure = []) {
  let entries = [];
  const used = new Set(),
    issues = [];
  for (let page = 0; page < evidence.length; page++) {
    const data = readingCoordinates(evidence[page]),
      lines = contentLines(data.lines);
    let tagged = answerTableRows(data);
    const taggedIds = new Set(tagged.flatMap((row) => row.line_ids));
    if (
      tagged.length &&
      Object.values(lines).some((line) => line.text.trim() === "Question")
    ) {
      const tops = tagged.flatMap((row) =>
        row.line_ids
          .filter((key) => lines[key])
          .map((key) => lines[key].bbox[1]),
      );
      if (
        tops.length &&
        Object.entries(lines).some(
          ([key, line]) =>
            !taggedIds.has(key) &&
            Math.min(...tops) <= line.bbox[1] &&
            line.bbox[1] < data.height * 0.92 &&
            line.bbox[0] > data.width * 0.12 &&
            !["Question", "Answer", "Mark", "Marks"].includes(line.text.trim()),
        )
      )
        tagged = [];
    }
    for (const row of tagged) {
      const {
        question: label,
        answer,
        marks: marking,
        guidance = "",
      } = row.values;
      if (!labelPattern.test(label) || !answer) continue;
      const simple =
        /^[ABCD]$/.test(answer) &&
        /^\d+$/.test(marking) &&
        Number(marking) === 1 &&
        !guidance;
      entries.push(
        entryFor(
          label,
          answer,
          marking,
          guidance,
          simple,
          {
            page_index: page,
            line_ids: row.line_ids,
            region_coordinates: "displayed_page",
            method: "pdf_structure",
            table_id: row.table,
            row_id: row.row,
          },
          union(row.line_ids.map((key) => lines[key].bbox)),
        ),
      );
      for (const key of row.line_ids) used.add(usedKey(page, key));
    }
    const headers = [];
    for (const line of Object.values(lines)) {
      if (line.text.trim() !== "Question") continue;
      const peers = Object.values(lines).filter(
        (other) => Math.abs(other.bbox[1] - line.bbox[1]) < 3,
      );
      const answer = peers.find((other) => other.text.trim() === "Answer"),
        marks = peers.find((other) =>
          ["Mark", "Marks"].includes(other.text.trim()),
        );
      if (
        answer &&
        marks &&
        line.bbox[0] < answer.bbox[0] &&
        answer.bbox[0] < marks.bbox[0]
      ) {
        const guidance = peers.find((other) =>
          ["Guidance", "Partial Marks", "Additional Guidance"].includes(
            other.text.trim(),
          ),
        );
        headers.push([line, marks, guidance]);
      }
    }
    for (let h = 0; h < headers.length; h++) {
      const [header, marks, guidance] = headers[h],
        top = header.bbox[3],
        bottom =
          h + 1 < headers.length
            ? headers[h + 1][0].bbox[1]
            : data.height * 0.92;
      const labelRight = header.bbox[2] + 2;
      const candidates = Object.entries(lines)
        .filter(
          ([, line]) =>
            top < line.bbox[1] &&
            line.bbox[1] < bottom &&
            line.bbox[0] < labelRight &&
            labelPattern.test(line.text.trim()),
        )
        .sort(([, a], [, b]) => a.bbox[1] - b.bbox[1]);
      for (let index = 0; index < candidates.length; index++) {
        const [key, label] = candidates[index];
        if (used.has(usedKey(page, key))) continue;
        const y0 = label.bbox[1] - 2,
          y1 =
            index + 1 < candidates.length
              ? candidates[index + 1][1].bbox[1] - 2
              : bottom;
        const owned = Object.entries(lines).filter(
          ([id, line]) =>
            y0 <= line.bbox[1] &&
            line.bbox[1] < y1 &&
            line.bbox[0] >= header.bbox[0] - 3 &&
            !used.has(usedKey(page, id)),
        );
        const answers = [],
          allocations = [],
          guides = [];
        for (const [id, line] of owned) {
          if (id === key) continue;
          const cells = [[], [], []];
          for (const span of line.spans) {
            if (!span.text.trim()) continue;
            const x = span.bbox[0];
            if (
              guidance &&
              x >= marks.bbox[2] + (marks.bbox[3] - marks.bbox[1]) * 0.5
            )
              cells[2].push(span);
            else if (x >= marks.bbox[0] - 3) cells[1].push(span);
            else if (x > labelRight) cells[0].push(span);
          }
          for (let column = 0; column < 3; column++)
            if (cells[column].length)
              [answers, allocations, guides][column].push({
                spans: cells[column],
              });
        }
        const answer = answers.map(normalize).join("\n");
        let marking = allocations.map(normalize).join("\n"),
          guidanceText = guides.map(normalize).join("\n");
        const combined = guidance
          ? marking.match(/^(\d+)\s+((?:[MAB]\d+|FT|SC\d+)\b[^\n]*)$/)
          : null;
        if (combined) {
          marking = combined[1];
          guidanceText = combined[2] + (guidanceText ? " " + guidanceText : "");
        }
        const simple =
          /^[ABCD]$/.test(answer) &&
          /^\d+$/.test(marking) &&
          Number(marking) === 1 &&
          !guides.length;
        entries.push(
          entryFor(
            label.text.trim(),
            answer,
            marking,
            guidanceText,
            simple,
            {
              page_index: page,
              line_ids: owned.map(([id]) => id),
              region_coordinates: "displayed_page",
            },
            union(owned.map(([, line]) => line.bbox)),
          ),
        );
        for (const [id] of owned) used.add(usedKey(page, id));
      }
    }
  }
  let variant = entries.length ? "answer_table" : "unresolved_source";
  const fallback = () =>
    evidence.map((data) => ({ ...data, lines: contentLines(data.lines) }));
  if (!entries.length) {
    const captured = columnEntries(fallback());
    // Labels sharing a line are more often an outline's than a column's: then
    // the reading that finds more answers holds.
    const outline = captured.shared && outlineEntries(fallback(), questionStructure).entries.length > captured.entries.length;
    if (!outline) {
      entries = captured.entries;
      for (const key of captured.used) used.add(key);
      if (entries.length) variant = "scoped_answer_columns";
    }
  }
  if (!entries.length) {
    const captured = keyGridEntries(fallback());
    entries = captured.entries;
    for (const key of captured.used) used.add(key);
    if (entries.length) variant = "key_grid";
  }
  if (!entries.length) {
    const captured = outlineEntries(fallback(), questionStructure);
    entries = captured.entries;
    for (const key of captured.used) used.add(key);
    if (entries.length) variant = "indented_outline";
  }
  if (!entries.length)
    issues.push({
      reason: "No supported mark-scheme layout; source structure unresolved",
    });
  if (entries.some((entry) => entry.rules.unresolved.length))
    issues.push({
      reason: "Marking groups preserved; some scoring logic remains unresolved",
    });
  const legend = markingCodeLegend(evidence);
  for (const entry of entries) {
    entry.rules.semantics = semanticRules(entry, legend);
    const label = entry.printed_label;
    const targets = questionStructure.filter(
      (part) =>
        part.label === label &&
        (!entry.paper_scope || part.paper_scope === entry.paper_scope),
    );
    entry.rules.associations = targets.map((part) => ({
      label: part.label,
      state: "proposed",
      scope: questionStructure.some((other) =>
        other.label.startsWith(label + "("),
      )
        ? "subtree"
        : "part",
    }));
  }
  const unassigned = evidence.map((data, page) => ({
    page_index: page,
    line_ids: Object.keys(data.lines).filter(
      (key) => !used.has(usedKey(page, key)),
    ),
  }));
  return {
    schema_version: 1,
    variant,
    entries,
    pages: evidence,
    unassigned,
    issues,
  };
}

// A band table set as text: a "Marks" heading over a column of ranges at the
// left ("22+", "20–21", "0–5"), each beside its descriptor's lines. Every
// descriptor line goes to the range nearest its middle.
function textBands(evidence) {
  const middle = (line) => (line.bbox[1] + line.bbox[3]) / 2;
  for (const [pageIndex, pageText] of evidence.entries()) {
    const lines = Object.values(pageText.lines).filter((line) => line.text.trim());
    const header = lines.find((line) => /^Marks$/i.test(line.text.trim()) && line.bbox[0] < 150);
    if (!header) continue;
    const ranges = lines
      .filter((line) => line.bbox[1] > header.bbox[3] && line.bbox[2] < header.bbox[2] + 40 &&
        /^\d{1,2}(?:\s*[–-]\s*\d{1,2}|\+)$/.test(line.text.trim()))
      .sort((a, b) => a.bbox[1] - b.bbox[1]);
    if (ranges.length < 4) continue;
    const edge = Math.max(...ranges.map((line) => line.bbox[2]));
    const bands = ranges.map((line, index) => {
      const [min, max] = line.text.trim().split(/\s*[–-]\s*|\+/).map((value) => (value === "" ? null : Number(value)));
      return { level: ranges.length - index, min, max: max ?? null, lines: [] };
    });
    if (bands.some((band, index) => index && band.max !== bands[index - 1].min - 1)) continue;
    for (const line of lines.filter((line) => line.bbox[0] > edge && line.bbox[1] > header.bbox[3])) {
      let nearest = 0;
      ranges.forEach((range, index) => {
        if (Math.abs(middle(range) - middle(line)) < Math.abs(middle(ranges[nearest]) - middle(line))) nearest = index;
      });
      bands[nearest].lines.push(line);
    }
    return [{
      page_index: pageIndex, pages: [pageIndex], heading: "", scope: [],
      bands: bands.map(({ lines: bandLines, ...band }) => ({
        ...band, descriptor: bandLines.sort((a, b) => a.bbox[1] - b.bbox[1]).map((line) => line.text.trim()).join(" "),
      })),
    }];
  }
  return [];
}

// Scheme reading v0.1: the ruled-grid reader (scheme_layout) first; documents
// without a recognised grid fall back to the ported legacy capture above.
// pages: [{ pageText, tables }]. Schema 2 adds marking points, printed totals,
// alternatives, level descriptors and page kinds to the schema 1 group contract.
export function readScheme(source, questionStructure = []) {
  const pages = source.map((page) => ({ ...page, pageText: withoutSeams(turnedPage(page.pageText)) }));
  const evidence = pages.map((page) => page.pageText);
  const grid = readSchemeLayout(pages, schemeCellRuns(pages));
  // No modern grid: the older ruled tables, where the pages read as one run of questions; then the older unruled
  // outline, where the pages are one.
  const ruled = grid.entries.length ? null : readRuledScheme(pages, grid);
  const outline = grid.entries.length || ruled ? null : readSchemeOutline(pages, grid), layout = ruled ?? outline ?? grid;
  const components = componentSnapshot("scheme");
  if (!layout.entries.length) {
    const legacy = extractScheme(evidence, questionStructure);
    // Levels-only schemes (assessment-objective grids, no answer table) are
    // captured as level schemes with their printed question scope; an unruled
    // band table (8670 P4: "22+", "20–21" … "0–5") is one for every question.
    const levels = layout.levels.length || legacy.entries.length ? layout.levels : textBands(evidence);
    // The cover's paper total: "Paper 4 (Texts), maximum raw mark 75".
    const total = Object.values(evidence[0]?.lines ?? {}).map((line) =>
      /\bmaximum (?:raw )?mark:?\s*(\d{1,3})\b/i.exec(line.text)?.[1]).find(Boolean);
    const levelsOnly = !legacy.entries.length && levels.length;
    return { ...legacy, schema_version: 2, components, page_kinds: layout.pages, levels,
      printed_maximum: total ? Number(total) : null,
      variant: levelsOnly ? "level_descriptors" : legacy.variant,
      unassigned: levelsOnly ? layout.unassigned : legacy.unassigned,
      issues: [...legacy.issues.filter((issue) => !levelsOnly || !/No supported/.test(issue.reason)), ...layout.issues] };
  }
  const legend = markingCodeLegend(evidence);
  const entries = layout.entries.map((entry) => {
    const unresolved = [];
    if (entry.maximum_marks == null) unresolved.push("non_scalar_or_missing_mark_allocation");
    if (entry.model === "point" && entry.points.length > 1) unresolved.push("marking_logic_not_interpreted");
    const rules = {
      schema_version: 2,
      kind: entry.model === "choice" ? "choice" : "marking_group",
      model: entry.model,
      allocation_text: entry.points.map((p) => p.allocation_text).filter(Boolean).join("\n"),
      unresolved,
      source: { page_index: entry.page_index, pages: entry.pages, region_coordinates: "unrotated_page", method: ruled ? "ruled_columns" : outline ? "outline" : "ruled_grid" },
      ...(entry.question_total_text ? { question_total_text: entry.question_total_text } : {}),
    };
    if (entry.model === "choice") rules.correct_choice = entry.answer_text;
    const result = { ...entry, rules };
    rules.semantics = semanticRules(result, legend);
    const targets = questionStructure.filter((part) => part.label === entry.printed_label);
    rules.associations = targets.map((part) => ({ label: part.label, state: "proposed",
      scope: questionStructure.some((other) => other.label.startsWith(entry.printed_label + "(")) ? "subtree" : "part" }));
    return result;
  });
  const issues = [...layout.issues];
  if (entries.some((entry) => entry.rules.unresolved.length))
    issues.push({ reason: "Marking groups preserved; some scoring logic remains unresolved" });
  return { schema_version: 2, variant: ruled ? "ruled_points" : outline ? "outline_points" : "ruled_table", components, entries, levels: layout.levels,
    page_kinds: layout.pages, pages: evidence, unassigned: layout.unassigned, issues };
}
