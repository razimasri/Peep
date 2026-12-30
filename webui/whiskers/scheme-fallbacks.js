// Headerless columns and indented outline grammars from scheme_columns.py
// and scheme_outline.py at 1ba451e. Printed identifiers remain authoritative.
import { union } from "./geometry.js";
const normalize = (line) =>
  line.spans
    .map((span) => span.decoded_text ?? span.text)
    .join("")
    .trim();
const markerPattern = /^(?:(\d{1,2})(?:\s*\(([a-z])\))?|\(([a-z])\))$/;
const partsPattern = /^\s*((?:\((?:[a-z]|[ivx]{2,4})\)\s*)+)/;
const allocationPattern = /\[\s*(max\s*)?(\d+)\s*\]/gi;
const usedKey = (page, line) => JSON.stringify([page, line]);
export function columnEntries(evidence) {
  const entries = [],
    used = new Set(),
    roots = new Map();
  let shared = false;
  for (let page = 0; page < evidence.length; page++) {
    const data = evidence[page],
      lines = Object.entries(data.lines),
      headers = lines.filter(([, line]) => line.bbox[1] < data.height * 0.08);
    const paperHeader = headers.find(
        ([, line]) => line.text.trim() === "Paper",
      )?.[1],
      syllabusHeader = headers.find(
        ([, line]) => line.text.trim() === "Syllabus",
      )?.[1];
    if (!paperHeader || !syllabusHeader) continue;
    const paper = headers
      .find(
        ([, line]) =>
          line.bbox[1] > paperHeader.bbox[3] &&
          Math.abs(line.bbox[0] - paperHeader.bbox[0]) < 25 &&
          /^\d{2}$/.test(line.text.trim()),
      )?.[1]
      .text.trim();
    const codeLine = headers.find(
      ([, line]) =>
        line.bbox[1] > syllabusHeader.bbox[3] &&
        Math.abs(line.bbox[0] - syllabusHeader.bbox[0]) < 25 &&
        /\b\d{4}\b/.test(line.text),
    )?.[1];
    const codes = codeLine
      ? [...codeLine.text.matchAll(/\d{4}/g)].map((match) => match[0])
      : [];
    if (!paper || !codes.length) continue;
    const scope = codes.join("+") + "/" + paper,
      top = Math.max(...headers.map(([, line]) => line.bbox[3]));
    const body = lines.filter(
        ([, line]) => top < line.bbox[1] && line.bbox[1] < data.height * 0.91,
      ),
      numeric = new Map();
    for (const [, line] of body)
      if (
        /^\d{1,2}$/.test(line.text.trim()) &&
        data.width * 0.3 < line.bbox[0] &&
        line.bbox[0] < data.width * 0.7
      ) {
        const x = Math.round(line.bbox[0]);
        numeric.set(x, (numeric.get(x) ?? 0) + 1);
      }
    const common = [...numeric].sort((a, b) => b[1] - a[1])[0];
    if (
      !common ||
      common[1] < 3 ||
      body.some(([, line]) => line.text.includes("["))
    )
      continue;
    const markX = common[0],
      markers = body
        .filter(
          ([, line]) =>
            line.bbox[0] < data.width * 0.14 &&
            markerPattern.test(line.text.trim()),
        )
        .sort(([, a], [, b]) => a.bbox[1] - b.bbox[1]);
    for (let index = 0; index < markers.length; index++) {
      const [key, marker] = markers[index],
        match = marker.text.trim().match(markerPattern),
        root = match[1] ?? roots.get(scope);
      if (root === undefined) continue;
      roots.set(scope, root);
      const part = match[2] ?? match[3],
        label = root + (part ? "(" + part + ")" : ""),
        size = Math.max(...marker.spans.map((span) => span.size));
      const y0 = marker.bbox[1] - size * 0.4,
        y1 =
          index + 1 < markers.length
            ? markers[index + 1][1].bbox[1] - size * 0.4
            : data.height * 0.91;
      const owned = body.filter(
          ([, line]) => y0 <= line.bbox[1] && line.bbox[1] < y1,
        ),
        answers = [],
        allocations = [],
        guidance = [];
      // Two labels on one line ("1" and "(a)"): the second holds the row, and
      // the page may be an outline rather than columns (mark-scheme.js).
      if (!owned.length) {
        shared = true;
        continue;
      }
      for (const [id, line] of owned) {
        if (id === key) continue;
        const x = line.bbox[0];
        (x >= markX + size * 2
          ? guidance
          : x >= markX - size
            ? allocations
            : answers
        ).push(normalize(line));
      }
      let marking = allocations.join("\n");
      const scalar = marking.match(/^(\d+)\s+(ft|cao|oe)\b$/i);
      if (scalar) {
        marking = scalar[1];
        guidance.unshift(scalar[2]);
      }
      entries.push({
        printed_label: label,
        paper_scope: scope,
        maximum_marks: /^\d+$/.test(marking) ? Number(marking) : null,
        answer_text: answers.join("\n"),
        guidance_text: guidance.join("\n") || null,
        rules: {
          schema_version: 1,
          kind: "marking_group",
          paper_scope: scope,
          allocation_text: marking,
          unresolved: [
            "marking_logic_not_interpreted",
            "scoped_question_paper_alignment_required",
          ],
          source: {
            page_index: page,
            line_ids: owned.map(([id]) => id),
            region_coordinates: "displayed_page",
          },
        },
        bbox: union(owned.map(([, line]) => line.bbox)),
      });
      for (const [id] of owned) used.add(usedKey(page, id));
    }
  }
  return { entries, used, shared };
}
export function outlineEntries(evidence, structure = []) {
  const known = new Map(structure.map((part) => [part.label, part])),
    roots = new Set([...known.keys()].map((label) => label.match(/^\d+/)[0]));
  const entries = [],
    used = new Set();
  let current = null,
    root = null,
    parent = "",
    rootLeft = null;
  for (let page = 0; page < evidence.length; page++) {
    const data = evidence[page],
      headers = Object.values(data.lines).filter(
        (line) => line.bbox[1] < data.height * 0.08,
      );
    let pendingRoot = null;
    if (
      !headers.some((line) => line.text.includes("Mark Scheme")) ||
      !headers.some((line) => line.text.trim() === "Syllabus")
    )
      continue;
    const top = Math.max(...headers.map((line) => line.bbox[3])),
      body = Object.entries(data.lines).filter(
        ([, line]) => top < line.bbox[1] && line.bbox[1] < data.height * 0.91,
      );
    const candidates = body.filter(
      ([, line]) =>
        /^[1-9]\d?$/.test(line.text.trim()) &&
        line.bbox[0] < data.width * 0.15 &&
        (!roots.size || roots.has(line.text.trim())),
    );
    if (candidates.length)
      rootLeft = Math.min(...candidates.map(([, line]) => line.bbox[0]));
    if (rootLeft === null) continue;
    const anchors = body
      .filter(
        ([, line]) =>
          partsPattern.test(normalize(line)) &&
          line.bbox[0] <
            rootLeft + Math.max(...line.spans.map((span) => span.size)) * 5.5,
      )
      .map(([, line]) => line);
    const orderY = (line) =>
      anchors.find(
        (anchor) =>
          Math.abs(anchor.bbox[1] - line.bbox[1]) <
          Math.max(...anchor.spans.map((span) => span.size)) * 0.45,
      )?.bbox[1] ?? line.bbox[1];
    for (const [key, line] of body.sort(
      ([, a], [, b]) => orderY(a) - orderY(b) || a.bbox[0] - b.bbox[0],
    )) {
      let text = normalize(line);
      const x = line.bbox[0],
        size = line.spans.length
          ? Math.max(...line.spans.map((span) => span.size))
          : 10;
      if (/^[1-9]\d?$/.test(text) && Math.abs(x - rootLeft) < size * 0.5) {
        root = text;
        parent = "";
        current = null;
        pendingRoot = [key, line];
        continue;
      }
      if (/\[\s*Total\s*:\s*(\d+)\s*\]/i.test(text)) {
        if (current) current.rules.question_total_text = text;
        current = null;
        continue;
      }
      const marker =
        root && x < rootLeft + size * 5.5 ? text.match(partsPattern) : null;
      if (marker) {
        const tokens = [...marker[1].matchAll(/\(([a-z]+)\)/g)].map(
          (match) => match[1],
        );
        const direct = root + tokens.map((token) => "(" + token + ")").join(""),
          nested =
            root +
            (parent ? "(" + parent + ")" : "") +
            tokens.map((token) => "(" + token + ")").join("");
        let label =
          tokens.length === 1 &&
          parent &&
          (!known.size || known.has(nested)) &&
          x > rootLeft + size * 3
            ? nested
            : direct;
        if (known.size && !known.has(label))
          label =
            tokens.length === 1 && parent && x > rootLeft + size * 3
              ? nested
              : direct;
        if (tokens.length > 1 || label === direct) parent = tokens[0];
        current = {
          printed_label: label,
          maximum_marks: null,
          answer_text: "",
          guidance_text: null,
          rules: {
            schema_version: 1,
            kind: "marking_group",
            allocation_text: "",
            unresolved: ["marking_logic_not_interpreted"],
            source: {
              page_index: page,
              line_ids: [],
              region_coordinates: "displayed_page",
            },
            printed_allocations: [],
          },
          _lines: [],
          _texts: [],
        };
        entries.push(current);
        if (pendingRoot) {
          current.rules.source.line_ids.push(pendingRoot[0]);
          current._lines.push(pendingRoot[1]);
          used.add(usedKey(page, pendingRoot[0]));
          pendingRoot = null;
        }
        text = text.slice(marker[0].length).trim();
      }
      if (!current || current.rules.source.page_index !== page) continue;
      current.rules.printed_allocations.push(
        ...[...text.matchAll(allocationPattern)].map((match) => ({
          marks: Number(match[2]),
          is_cap: Boolean(match[1]),
          line_id: key,
        })),
      );
      current.rules.source.line_ids.push(key);
      current._lines.push(line);
      current._texts.push(text.replace(allocationPattern, "").trim());
      used.add(usedKey(page, key));
    }
  }
  for (const entry of entries) {
    entry.answer_text = entry._texts.filter(Boolean).join("\n");
    entry.bbox = union(entry._lines.map((line) => line.bbox));
    delete entry._texts;
    delete entry._lines;
    const allocations = entry.rules.printed_allocations,
      caps = allocations
        .filter((allocation) => allocation.is_cap)
        .map((allocation) => allocation.marks);
    if (caps.length === 1) entry.maximum_marks = caps[0];
    else if (allocations.length === 1)
      entry.maximum_marks = allocations[0].marks;
    else if (
      known.has(entry.printed_label) &&
      known.get(entry.printed_label).maximum_marks != null
    ) {
      entry.maximum_marks = known.get(entry.printed_label).maximum_marks;
      entry.rules.maximum_origin = "question_paper";
    }
    entry.rules.allocation_text = allocations
      .map(
        (allocation) =>
          "[" + (allocation.is_cap ? "max " : "") + allocation.marks + "]",
      )
      .join(" ");
    if (entry.maximum_marks === null)
      entry.rules.unresolved.push("non_scalar_or_missing_mark_allocation");
  }
  return { entries, used };
}
