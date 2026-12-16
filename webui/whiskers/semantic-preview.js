import { placeTables } from "./written-tables.js";
import {
  columnArithmetic,
  stackedNumericFractions,
  splitArithmetic,
} from "./written-math.js";
import { resolveRoute } from "./identification.js";
import {
  WrittenLayout,
  contentLines,
  referencePage,
  responseKind,
} from "./written-layout.js";
import { questionMarkers, choiceMarkers } from "./mcq-boundaries.js";
import { within } from "./geometry.js";

// A diagnostic view of ported stages, deliberately not an API v1 publication
// result. Partial structure must never be presented as successful extraction.
export async function semanticPreview(
  document,
  filename,
  onProgress = () => {},
) {
  const first = await document.page(1);
  const cover = Object.values(first.evidence.pageText.lines)
    .map((line) => line.text)
    .join("\n");
  const route = resolveRoute(filename, cover);
  const written = new WrittenLayout(),
    questions = [],
    references = [],
    missing = new Set(),
    excludedPaints = {},
    tablePlacements = {};
  if (route.path === "cambridge/scheme")
    throw new Error("Mark-scheme reconstruction has not been ported.");
  for (let number = 1; number <= document.pageCount; number++) {
    onProgress(number, document.pageCount);
    const page = await document.page(number);
    try {
      const data = page.evidence.pageText;
      for (const issue of page.evidence.missing) missing.add(issue);
      const reference = referencePage(data);
      if (reference) {
        references.push({
          page: number,
          kind: reference[0],
          title: reference[1],
        });
        continue;
      }
      if (route.path === "cambridge/written") {
        const { boundaries, lines } = written.page(number, data);
        const parts = [
          ...new Set(boundaries.map(([, part]) => part).filter(Boolean)),
        ];
        const excluded = columnArithmetic(
          number,
          lines,
          parts,
          page.evidence.paths,
          data.raw,
        );
        for (const id of stackedNumericFractions(
          number,
          lines,
          parts,
          page.evidence.paths,
        ))
          excluded.add(id);
        splitArithmetic(number, lines, parts, data.raw);
        excludedPaints[number] = [...excluded];
        tablePlacements[number] = placeTables(
          number,
          boundaries,
          lines,
          page.tables().tables,
          page.evidence.paths,
          excluded,
        ).map((item) => ({
          question: item.part.question,
          path: item.part.path,
          box: item.box,
          kind: item.kind,
        }));
      } else {
        const lines = contentLines(data.lines),
          markers = questionMarkers(lines);
        for (let index = 0; index < markers.length; index++) {
          const marker = markers[index];
          const box = [
            40,
            Math.round(marker.bbox[1]) - 10,
            555,
            index + 1 === markers.length
              ? 790
              : Math.round(markers[index + 1].bbox[1]) - 15,
          ];
          const selected = Object.fromEntries(
            Object.entries(lines).filter(([, line]) => within(box, line.bbox)),
          );
          questions.push({
            label: marker.text.trim(),
            page: number,
            box,
            choices: choiceMarkers(selected),
          });
        }
      }
    } finally {
      document.release(number);
    }
  }
  const parts = written.snapshot();
  const actualParts = [...written.parts.values()];
  for (let index = 0; index < parts.length; index++) {
    const part = parts[index];
    const descendants = parts.some(
      (other) =>
        other !== part &&
        other.question === part.question &&
        (!part.path || other.path.startsWith(part.path + "/")),
    );
    part.response_kind = responseKind(actualParts[index], descendants);
  }
  return {
    status: "partial",
    route,
    parts,
    questions,
    references,
    missing: [...missing],
    excluded_paints: excludedPaints,
    table_placements: tablePlacements,
    not_extracted: [
      "full notation pipeline",
      "artwork",
      "typography projection",
      "mark schemes",
      "database publication",
    ],
  };
}
