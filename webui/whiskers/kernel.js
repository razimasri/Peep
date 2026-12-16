import { placeTables, figureWindows } from "./written-tables.js";
import { placeArtwork } from "./written-artwork.js";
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
import { applyWrittenScripts } from "./scripts.js";
import { captureTypography, textRuns } from "./text-styles.js";
import { vectorAsset } from "./assets.js";

// Shared reconstruction stages. The model is not an API v1 publication result
// until all applicable stages and relational projection have been implemented.
export async function reconstructDocument(
  document,
  filename,
  onProgress = () => {},
  options = {},
) {
  const first = await document.page(1);
  const cover = Object.values(first.evidence.pageText.lines)
    .map((line) => line.text)
    .join("\n");
  const route = resolveRoute(filename, cover, options);
  const written = new WrittenLayout(),
    questions = [],
    references = [],
    missing = new Set(),
    excludedPaints = {},
    tablePlacements = {},
    assets = new Map();
  let assetMs = 0;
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
        applyWrittenScripts(number, lines, data.raw, parts);
        excludedPaints[number] = [...excluded];
        const windows = new Map(
          parts.map((part) => [part, figureWindows(part, number)]),
        );
        const placedTables = placeTables(
          number,
          boundaries,
          lines,
          page.tables().tables,
          page.evidence.paths,
          excluded,
        );
        tablePlacements[number] = placedTables.map((item) => ({
          question: item.part.question,
          path: item.part.path,
          box: item.box,
          kind: item.kind,
        }));
        placeArtwork(
          number,
          page.evidence,
          boundaries,
          placedTables,
          excluded,
          windows,
        );
        for (const part of parts) {
          if (options.captureArtwork) {
            for (const block of part.blocks.get(number) ?? []) {
              if (!["figure", "graph", "matching"].includes(block.kind))
                continue;
              const started = performance.now();
              try {
                const labels = (part.blocks.get(number) ?? [])
                  .filter((label) => label.owner === block)
                  .map((label) => label.box);
                const asset = await vectorAsset(document, number, block.box, {
                  excludedPaints: [...excluded],
                  excludedTextRegions: labels,
                });
                assets.set(asset.path, asset);
                block.asset = {
                  path: asset.path,
                  media_type: asset.media_type,
                };
              } catch (error) {
                missing.add(
                  "Vector capture page " + number + ": " + error.message,
                );
              }
              assetMs += performance.now() - started;
            }
          }
          for (const block of part.blocks.get(number) ?? []) {
            if (!["text", "equation"].includes(block.kind)) continue;
            const text = part.text_overrides.get(block) ?? "";
            const formulas = part.formulas.get(block) ?? [];
            const sources = block.lines
              .filter((id) => lines[id])
              .map((id) => [id, lines[id]]);
            const captured = captureTypography(sources, text, formulas, {
              prose: block.kind === "text",
            });
            block.source_style_evidence = captured.evidence;
            block.typography = captured.mappings;
            block.runs = textRuns(text, formulas, block.kind === "text");
          }
        }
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
    assets: [...assets.values()],
    timings: { asset_generation_ms: assetMs },
    not_extracted: [
      "full notation pipeline",
      "artwork",
      "mark schemes",
      "database publication",
    ],
  };
}
