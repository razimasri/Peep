// JavaScript alpha evidence provider. One MuPDF display list per retained page serves
// structured text, vector/device evidence and native SVG replay on both hosts.
import * as mupdf from "../vendor/mupdf-1.28.6/dist/mupdf.js";
import { evidenceDocument } from "./document.js";
import { union, transformBox } from "./geometry.js";
import { fixedPitchEvidence, splitOffsetDigits } from "./typography.js";
import { unicodeRegistry } from "./unicode.js";
import unicodeDefaults from "./unicode-defaults.js";

const identity = [1, 0, 0, 1, 0, 0];
const events = [
  "fillPath",
  "strokePath",
  "clipPath",
  "clipStrokePath",
  "fillText",
  "strokeText",
  "clipText",
  "clipStrokeText",
  "ignoreText",
  "fillShade",
  "fillImage",
  "fillImageMask",
  "clipImageMask",
  "popClip",
  "beginMask",
  "endMask",
  "beginGroup",
  "endGroup",
  "beginTile",
  "endTile",
  "beginLayer",
  "endLayer",
];
const paints = new Set([
  "fillPath",
  "strokePath",
  "fillText",
  "strokeText",
  "fillShade",
  "fillImage",
  "fillImageMask",
]);
function releaseArguments(args) {
  for (const value of new Set(args)) {
    if (
      value &&
      typeof value === "object" &&
      typeof value.destroy === "function"
    )
      value.destroy();
  }
}
function pathSegments(path) {
  const segments = [];
  path.walk({
    moveTo: (...args) => segments.push(["M", ...args]),
    lineTo: (...args) => segments.push(["L", ...args]),
    curveTo: (...args) => segments.push(["C", ...args]),
    closePath: () => segments.push(["Z"]),
  });
  return segments;
}
function colorValue(space, color) {
  // Preserve unknown color spaces as raw source properties, never guess RGB.
  const name = space.getName();
  const rgb =
    name === "DeviceRGB"
      ? color
      : name === "DeviceGray"
        ? [color[0], color[0], color[0]]
        : null;
  return rgb
    ? "#" +
        rgb
          .map((value) =>
            Math.round(Math.max(0, Math.min(1, value)) * 255)
              .toString(16)
              .padStart(2, "0"),
          )
          .join("")
    : null;
}
function fontInfo(font) {
  return {
    name: font.getName().replace(/^[A-Z]{6}\+/, ""),
    bold: font.isBold(),
    italic: font.isItalic(),
    monospace: font.isMono(),
    serif: font.isSerif(),
  };
}
function quadBox(quad) {
  return union(
    [0, 2, 4, 6].map((index) => [
      quad[index],
      quad[index + 1],
      quad[index],
      quad[index + 1],
    ]),
  );
}
function textEvidence(list, evidence, registry) {
  const structured = list.toStructuredText(
    "preserve-ligatures,preserve-whitespace",
  );
  const lines = [],
    raw = new Map();
  const trace = new Map();
  const glyphKey = (font, origin) =>
    JSON.stringify([font, ...origin.map((value) => Math.round(value * 1000))]);
  for (const run of evidence.textRuns)
    for (const glyph of run.glyphs) {
      const key = glyphKey(run.font, glyph.origin);
      if (!trace.has(key)) trace.set(key, []);
      trace.get(key).push(glyph);
    }
  let line, chars;
  try {
    structured.walk({
      beginLine(bbox, wmode, direction) {
        line = {
          text: "",
          bbox: [...bbox],
          direction: [...direction],
          spans: [],
        };
        chars = [];
      },
      onChar(c, origin, font, size, quad) {
        const id = String(font.pointer);
        const info = (evidence.fonts[id] ??= fontInfo(font));
        const flags =
          (info.bold ? 16 : 0) |
          (info.italic ? 2 : 0) |
          (info.monospace ? 8 : 0) |
          (info.serif ? 4 : 0);
        const bbox = quadBox(quad),
          previous = line.spans.at(-1);
        const positioned = trace.get(glyphKey(id, origin)) ?? [];
        // The upstream structured-text wrapper uses fromCharCode. Recover
        // supplementary code points only when the device trace corroborates it.
        const supplementary = positioned.filter(
          (glyph) =>
            glyph.text?.codePointAt(0) > 0xffff &&
            String.fromCharCode(glyph.text.codePointAt(0)) === c,
        );
        if (supplementary.length === 1) c = supplementary[0].text;
        const matched = positioned.filter((glyph) => glyph.text === c);
        if (matched.length === 1) {
          matched[0].bbox = bbox;
          matched[0].bboxKind = "layout";
        }
        if (previous && previous.font_id === id && previous.size === size) {
          previous.text += c;
          previous.bbox = union([previous.bbox, bbox]);
        } else
          line.spans.push({
            text: c,
            font: info.name,
            font_id: id,
            flags,
            size,
            origin: [...origin],
            bbox,
          });
        chars.push({ c, origin: [...origin], bbox, font: info.name, size });
        font.destroy();
      },
      endLine() {
        if (!line.spans.length) return;
        line.text = line.spans
          .map((span) => span.text)
          .join("")
          .trim();
        for (const span of line.spans) {
          const value = registry.normalise(span.text, span.font);
          if (value !== span.text) span.decoded_text = value;
          // MuPDF supplied logical quads, not Canvas ink hulls.
          const spanChars = chars.filter(
            (char) =>
              char.origin[0] >= span.bbox[0] - 0.1 &&
              char.origin[0] <= span.bbox[2] + 0.1,
          );
          if (spanChars.map((char) => char.c).join("") === span.text) {
            const pitch = fixedPitchEvidence(spanChars);
            if (pitch) span.fixed_pitch = pitch;
          }
        }
        for (const fragment of splitOffsetDigits(line, chars)) {
          lines.push(fragment);
          raw.set(
            fragment,
            chars.filter(
              (char) =>
                char.origin[0] >= fragment.bbox[0] - 0.1 &&
                char.origin[0] <= fragment.bbox[2] + 0.1,
            ),
          );
        }
      },
    });
  } finally {
    structured.destroy();
  }
  lines.sort(
    (a, b) =>
      Math.round(a.bbox[1] / 3) - Math.round(b.bbox[1] / 3) ||
      a.bbox[0] - b.bbox[0],
  );
  evidence.pageText = {
    width: evidence.width,
    height: evidence.height,
    rotation: evidence.rotation,
    printed_label: null,
    lines: Object.fromEntries(
      lines.map((value, index) => [String(index + 1), value]),
    ),
    raw: Object.fromEntries(
      lines.map((value, index) => [
        String(index + 1),
        raw.get(value).map((char) => ({
          ...char,
          c: registry.normalise(char.c, char.font),
        })),
      ]),
    ),
    missing: [],
  };
}
function observe(list, evidence) {
  let seqno = 0;
  const callbacks = Object.fromEntries(
    events.map((name) => [
      name,
      (...args) => {
        const index = seqno++;
        try {
          const operation = { seqno: index, op: name };
          if (name === "beginGroup")
            Object.assign(operation, {
              bbox: [...args[0]],
              colorSpace: args[1]?.getName() ?? null,
              isolated: args[2],
              knockout: args[3],
              blendMode: args[4],
              alpha: args[5],
            });
          if (name === "beginMask")
            Object.assign(operation, {
              bbox: [...args[0]],
              luminosity: args[1],
              colorSpace: args[2]?.getName() ?? null,
              color: [...args[3]],
            });
          if (name === "beginTile")
            Object.assign(operation, {
              area: [...args[0]],
              view: [...args[1]],
              xStep: args[2],
              yStep: args[3],
              matrix: [...args[4]],
            });
          evidence.operations.push(operation);
          if (
            ["fillPath", "strokePath", "clipPath", "clipStrokePath"].includes(
              name,
            )
          ) {
            const [path, rule, matrix, space, color, alpha] = args,
              stroke = name.includes("Stroke") || name === "strokePath";
            const painted = paints.has(name);
            const value = space ? colorValue(space, color) : null;
            evidence.paths.push({
              seqno: index,
              paint: painted
                ? stroke
                  ? "stroke"
                  : rule
                    ? "eoFill"
                    : "fill"
                : "endPath",
              segments: pathSegments(path),
              matrix: [...matrix],
              bbox: path.getBounds(null, matrix),
              stroke: stroke ? value : null,
              fill: !stroke ? value : null,
              strokeAlpha: stroke ? (alpha ?? 1) : 1,
              fillAlpha: !stroke ? (alpha ?? 1) : 1,
              lineWidth: stroke ? rule.getLineWidth() : 0,
              lineCap: stroke
                ? ["butt", "round", "square", "triangle"][rule.getLineCap()]
                : "butt",
              lineJoin: stroke
                ? ["miter", "round", "bevel", "miter"][rule.getLineJoin()]
                : "miter",
              miterLimit: stroke ? rule.getMiterLimit() : 10,
              dash: stroke ? (rule.getDashes() ?? []) : [],
              dashOffset: stroke ? rule.getDashPhase() : 0,
              clip: !painted
                ? stroke
                  ? "stroke"
                  : rule
                    ? "evenodd"
                    : "nonzero"
                : null,
              colorSpace: space?.getName() ?? null,
              color: color ? [...color] : null,
            });
          } else if (
            ["fillImage", "fillImageMask", "clipImageMask"].includes(name)
          ) {
            const [image, matrix] = args;
            const width = image.getWidth(),
              height = image.getHeight();
            evidence.images.push({
              seqno: index,
              width,
              height,
              matrix: mupdf.Matrix.concat(
                [1 / width, 0, 0, 1 / height, 0, 1],
                matrix,
              ),
              sourceMatrix: [...matrix],
              bbox: transformBox([0, 0, 1, 1], matrix),
              kind: name,
            });
          } else if (
            name === "fillText" ||
            name === "strokeText" ||
            name === "ignoreText"
          ) {
            const text = args[0],
              matrix = name === "strokeText" ? args[2] : args[1];
            let run, spanFont;
            text.walk({
              beginSpan(font, trm) {
                spanFont = font;
                const id = String(font.pointer);
                evidence.fonts[id] ??= fontInfo(font);
                run = {
                  seqno: index,
                  font: id,
                  size: Math.hypot(trm[0], trm[1]),
                  textMatrix: [...trm],
                  source: [],
                  glyphs: [],
                };
                evidence.textRuns.push(run);
              },
              showGlyph(font, trm, gid, code, wmode) {
                const placement = mupdf.Matrix.concat(trm, matrix);
                const value =
                  code >= 0 && code <= 0x10ffff
                    ? String.fromCodePoint(code)
                    : null;
                const advance = gid >= 0 ? font.advanceGlyph(gid, wmode) : null;
                run.glyphs.push({
                  text: value,
                  gid,
                  origin: placement.slice(4),
                  matrix: placement,
                  intrinsicAdvance: advance,
                  writingMode: wmode,
                });
                run.source.push({ text: value, gid, width: advance });
              },
              endSpan() {
                spanFont?.destroy();
                spanFont = null;
              },
            });
          }
          if (name === "beginTile") return 0;
        } finally {
          releaseArguments(args);
        }
      },
    ]),
  );
  const device = new mupdf.Device(callbacks);
  try {
    list.run(device, identity);
    device.close();
  } finally {
    device.destroy();
  }
}

export function openMupdfEvidence(data) {
  const pdf = mupdf.Document.openDocument(data, "application/pdf"),
    pages = new Map(),
    rotations = new Map();
  const registry = unicodeRegistry(unicodeDefaults);
  if (pdf.needsPassword() || !pdf.countPages()) {
    pdf.destroy();
    throw new Error("PDF is empty or requires a password.");
  }
  function release(number) {
    const retained = pages.get(number);
    if (retained) {
      retained.list.destroy();
      retained.page.destroy();
      pages.delete(number);
    }
  }
  return evidenceDocument({
    pageCount: pdf.countPages(),
    async readPage(number) {
      const started = performance.now();
      let page = pdf.loadPage(number - 1);
      try {
        const object = page.getObject(),
          rotation =
            rotations.get(number) ?? object.getInheritable("Rotate").asNumber();
        rotations.set(number, rotation);
        object.put("Rotate", 0);
        page.destroy();
        page = pdf.loadPage(number - 1);
        const bounds = page.getBounds(),
          list = page.toDisplayList(false);
        pages.set(number, { page, list });
        const evidence = {
          number,
          width: bounds[2] - bounds[0],
          height: bounds[3] - bounds[1],
          rotation,
          provider: "mupdf-1.28.6",
          userUnit: 1,
          fonts: {},
          textRuns: [],
          paths: [],
          images: [],
          operations: [],
          missing: [
            "Verified glyph-outline mappings and raw tagged-content associations are not yet implemented",
          ],
        };
        observe(list, evidence);
        if (
          evidence.operations.some((operation) =>
            operation.op.startsWith("clip"),
          )
        ) {
          evidence.missing.push(
            "Semantic path visibility within arbitrary clips is not yet evaluated",
          );
        }
        textEvidence(list, evidence, registry);
        evidence.timings = { totalMs: performance.now() - started };
        return evidence;
      } catch (error) {
        if (pages.has(number)) release(number);
        else page.destroy();
        throw error;
      }
    },
    capturePage(
      number,
      box,
      { excludedPaints = [], excludedTextRegions = [] } = {},
    ) {
      const { list } = pages.get(number),
        output = new mupdf.Buffer();
      const writer = new mupdf.DocumentWriter(output, "svg", "text=path");
      let target, proxy;
      try {
        target = writer.beginPage([0, 0, box[2] - box[0], box[3] - box[1]]);
        const excluded = new Set(excludedPaints);
        if (excluded.size || excludedTextRegions.length) {
          const regions = excludedTextRegions.map((region) => {
            if (
              !Array.isArray(region) ||
              region.length !== 4 ||
              !region.every(Number.isFinite)
            )
              throw new Error("Invalid excluded text region.");
            return [
              region[0] - box[0],
              region[1] - box[1],
              region[2] - box[0],
              region[3] - box[1],
            ];
          });
          let index = 0;
          const callbacks = Object.fromEntries(
            events.map((name) => [
              name,
              (...args) => {
                try {
                  const current = index++;
                  if (name === "beginTile")
                    throw new Error(
                      "Selective SVG replay of tiling patterns is unsupported.",
                    );
                  if (paints.has(name) && excluded.has(current)) return;
                  if (
                    regions.length &&
                    (name === "fillText" || name === "strokeText")
                  ) {
                    const matrix = name === "strokeText" ? args[2] : args[1],
                      filtered = new mupdf.Text();
                    try {
                      args[0].walk({
                        showGlyph(font, trm, gid, code, wmode) {
                          const point = mupdf.Matrix.concat(trm, matrix).slice(
                            4,
                          );
                          if (
                            !regions.some(
                              (region) =>
                                region[0] <= point[0] &&
                                point[0] <= region[2] &&
                                region[1] <= point[1] &&
                                point[1] <= region[3],
                            )
                          ) {
                            filtered.showGlyph(font, trm, gid, code, wmode);
                          }
                        },
                      });
                      return target[name](filtered, ...args.slice(1));
                    } finally {
                      filtered.destroy();
                    }
                  }
                  return target[name](...args);
                } finally {
                  releaseArguments(args);
                }
              },
            ]),
          );
          proxy = new mupdf.Device(callbacks);
        }
        list.run(proxy ?? target, [1, 0, 0, 1, -box[0], -box[1]]);
        proxy?.close();
        writer.endPage();
        writer.close();
        return {
          media_type: "image/svg+xml",
          bytes: output.asUint8Array().slice(),
          box: [...box],
        };
      } finally {
        proxy?.destroy();
        target?.destroy();
        writer.destroy();
        output.destroy();
      }
    },
    release,
    close() {
      for (const number of [...pages.keys()]) release(number);
      pdf.destroy();
    },
  });
}
