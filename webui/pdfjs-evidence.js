// Debugger-only observer, pinned to Peep's bundled PDF.js.
import * as pdfjs from "./vendor/pdfjs-6.5.438/pdf.min.mjs";
import { evidenceDocument } from "./whiskers/document.js";
import { pageText } from "./whiskers/page-text.js";
import { annotateTextRuns } from "./whiskers/text-evidence.js";
import { unicodeRegistry } from "./whiskers/unicode.js";
import unicodeDefaults from "./whiskers/unicode-defaults.js";
import { undecodable } from "./whiskers/glyph-identity.js";

const { OPS, Util } = pdfjs;
const names = Object.fromEntries(Object.entries(OPS).map(([name, id]) => [id, name]));
function transformedBounds(box, placement) {
  const bounds = [Infinity, Infinity, -Infinity, -Infinity];
  Util.axialAlignedBoundingBox(box, placement, bounds);
  return bounds;
}

const translate = (x, y) => [1, 0, 0, 1, x, y];

function openEvidenceDocument(data) {
  if (pdfjs.version !== "6.5.438") throw new Error("Unsupported PDF.js evidence adapter version");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdfjs-6.5.438/pdf.worker.min.mjs", import.meta.url).href;
  return pdfjs.getDocument({ data, fontExtraProperties: true, disableFontFace: true });
}

function observe(gfx, evidence, scale) {
  const root = gfx.ctx;
  const normalize = [1 / scale, 0, 0, 1 / scale, 0, 0];
  const transform = (ctx = gfx.ctx) => {
    const { a, b, c, d, e, f } = ctx.getTransform();
    return Util.transform(normalize, [a, b, c, d, e, f]);
  };
  const missing = new Set();
  let run = null;
  let glyph = null;

  function onPage(kind) {
    if (gfx.ctx === root) return true;
    missing.add(kind + " in an offscreen group");
    return false;
  }

  function wrap(name, before, after) {
    const original = gfx[name];
    if (typeof original !== "function") throw new Error("Missing renderer hook: " + name);
    const wrapped = function (...args) {
      const state = before(...args);
      try { return original.apply(this, args); }
      finally { after?.(state); }
    };
    gfx[name] = wrapped;
    if (OPS[name] !== undefined) gfx[OPS[name]] = wrapped;
  }

  wrap("showText", (seqno, items) => {
    const { font, fontSize, textMatrix, textRenderingMode } = gfx.current;
    const previous = run;
    run = null;
    if (!gfx.contentVisible || !onPage("Text") || !font) return previous;
    if (font.isType3Font || font.isInvalidPDFjsFont) {
      missing.add("Type 3 or invalid-font glyph positions");
      return previous;
    }
    const id = font.loadedName;
    evidence.fonts[id] ??= {
      name: font.name ?? null, family: font.fallbackName, bold: font.bold, italic: font.italic,
      vertical: font.vertical, missingFile: font.missingFile, fontMatrix: font.fontMatrix,
      fontBBox: font.bbox,
    };
    // Keep source glyphs/TJ adjustments separate from paint records (e.g. accents).
    const source = items.map(item => typeof item === "number" ? item : ({
      text: item.unicode, fontChar: item.fontChar, originalCharCode: item.originalCharCode,
      width: item.width, accent: item.accent, verticalMetrics: item.vmetric,
    }));
    run = { seqno, font: id, size: fontSize, textMatrix: textMatrix ? Array.from(textMatrix) : null,
      textRenderingMode, source, glyphs: [],
      textState: {
        charSpacing: gfx.current.charSpacing, wordSpacing: gfx.current.wordSpacing,
        horizontalScale: gfx.current.textHScale, rise: gfx.current.textRise,
        fontDirection: gfx.current.fontDirection, fontMatrix: Array.from(gfx.current.fontMatrix),
      } };
    evidence.textRuns.push(run);
    return previous;
  }, previous => {
    if (run) {
      if (run.glyphs.length < run.source.filter(item => typeof item !== "number").length) {
        missing.add("Some source glyphs have no observed paint position");
      }
      const mapping = new Map();
      for (const source of run.source) {
        if (typeof source === "number") continue;
        const prior = mapping.get(source.fontChar);
        mapping.set(source.fontChar, prior === undefined || prior === source.text ? source.text : null);
      }
      for (const glyph of run.glyphs) glyph.text = mapping.get(glyph.fontChar) ?? null;
      for (let i = 1; i < run.glyphs.length; i++) {
        const prior = run.glyphs[i - 1];
        prior.nextOriginDelta = run.glyphs[i].origin.map((v, j) => v - prior.origin[j]);
      }
    }
    run = previous;
  });

  wrap("paintChar", (seqno, fontChar, x, y) => {
    const previous = glyph;
    if (!run || !onPage("Glyph")) return previous;
    const placement = Util.transform(transform(), translate(x, y));
    glyph = { fontChar, origin: placement.slice(4), matrix: placement };
    run.glyphs.push(glyph);
    const id = gfx.current.font.loadedName;
    const key = id + "_path_" + fontChar;
    if (gfx.commonObjs.has(key)) {
      const path = gfx.commonObjs.get(key)?.path;
      if (path) {
        const outline = id + ":" + fontChar;
        evidence.outlines[outline] ??= Array.from(path);
        glyph.outline = outline;
        const em = gfx.current.fontSize / gfx.current.fontSizeScale;
        glyph.outlineMatrix = Util.transform(placement, [em, 0, 0, -em, 0, 0]);
        const box = outlineBounds(path, glyph.outlineMatrix);
        if (box) {
          glyph.bbox = box;
          glyph.bboxKind = "outline-control-hull";
        }
      }
    }
    return previous;
  }, previous => { glyph = previous; });

  // The renderer has computed placement, including spacing and fallback
  // adjustments. Only Canvas ink metrics are called glyph boxes here.
  const tracker = gfx.dependencyTracker;
  const recordCharacter = tracker.recordCharacterBBox;
  tracker.recordCharacterBBox = function (seqno, ctx, font, size = 1, x = 0, y = 0, measure) {
    if (run && ctx === root) {
      const placement = Util.transform(transform(ctx), translate(x, y));
      const record = glyph ?? { origin: placement.slice(4), matrix: placement };
      if (!glyph) run.glyphs.push(record);
      const m = measure?.();
      const box = m && [-m.actualBoundingBoxLeft, -m.actualBoundingBoxAscent,
        m.actualBoundingBoxRight, m.actualBoundingBoxDescent];
      if (box?.every(Number.isFinite)) {
        record.bbox = transformedBounds(box, placement);
        record.bboxKind = "canvas-ink-metrics";
      }
    }
    return recordCharacter.apply(this, arguments);
  };

  wrap("constructPath", (seqno, paint, packed, bounds) => {
    if (!gfx.contentVisible || !onPage("Path")) return;
    const ctm = transform();
    const ctx = gfx.ctx;
    const current = gfx.current;
    evidence.paths.push({
      seqno, paint: names[paint] ?? paint, matrix: ctm,
      // Packed DrawOPS: M=0, L=1, C=2, Q=3, Z=4. Coordinates are local.
      segments: unpackPath(packed?.[0] ?? []),
      bbox: bounds ? transformedBounds(bounds, ctm) : null,
      clip: gfx.pendingClip ?? null, lineWidth: current.lineWidth,
      lineCap: ctx.lineCap, lineJoin: ctx.lineJoin, miterLimit: ctx.miterLimit,
      dash: ctx.getLineDash(), dashOffset: ctx.lineDashOffset,
      stroke: typeof current.strokeColor === "string" ? current.strokeColor : null,
      fill: typeof current.fillColor === "string" ? current.fillColor : null,
      strokeAlpha: current.strokeAlpha, fillAlpha: current.fillAlpha,
    });
  });

  const images = gfx.imagesTracker;
  if (images) {
    const record = images.record;
    images.record = function (ctx, width, height) {
      if (ctx === root) evidence.images.push({ width, height, matrix: transform(ctx) });
      else missing.add("Image transformations in an offscreen group");
      return record.apply(this, arguments);
    };
  }
  return missing;
}

async function collectPageEvidence(page, { canvas = document.createElement("canvas"), scale = 1 } = {}) {
  const started = performance.now();
  const viewport = page.getViewport({ scale, rotation: 0 });
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const evidence = {
    number: page.pageNumber, userUnit: page.userUnit,
    width: viewport.width / scale, height: viewport.height / scale, rotation: page.rotate,
    textRuns: [], paths: [], images: [], fonts: Object.create(null), outlines: Object.create(null),
  };
  // Each experimental document belongs to this adapter; never reuse stale
  // recorder results when returning to a previously inspected page.
  page.recordedBBoxes = null;
  page.imageCoordinates = null;
  const task = page.render({
    canvas, canvasContext: canvas.getContext("2d"), viewport, annotationMode: pdfjs.AnnotationMode.DISABLE,
    recordOperations: true, recordImages: true,
  });
  let missing, hookError;
  task.onContinue = resume => {
    task.onContinue = null;
    try {
      const gfx = task._internalRenderTask?.gfx;
      if (!gfx?.dependencyTracker) throw new Error("PDF.js main-thread renderer tracker unavailable");
      missing = observe(gfx, evidence, scale);
    } catch (error) { hookError = error; }
    resume();
  };
  await task.promise;
  if (!missing || hookError) throw hookError ?? new Error("PDF.js renderer hook did not run");
  const rendered = performance.now();
  const [text, structure] = await Promise.all([
    page.getTextContent({ includeMarkedContent: true, disableNormalization: true }), page.getStructTree(),
  ]);
  evidence.pdfStructure = structure;
  const pageMatrix = page.getViewport({ scale: 1, rotation: 0 }).transform;
  evidence.textContent = {
    ...text,
    items: text.items.map(item => item.transform ? { ...item, pageTransform: Util.transform(pageMatrix, item.transform) } : item),
  };
  // The public operator-list call uses a separate intent/cache key.
  const { fnArray, argsArray } = task._internalRenderTask.operatorList;
  const bounds = page.recordedBBoxes;
  evidence.operations = fnArray.map((op, seqno) => {
    const item = { seqno, op: names[op] ?? op };
    if (op === OPS.dependency) item.resources = argsArray[seqno];
    if (op === OPS.paintFormXObjectBegin) {
      const [matrix, clip] = argsArray[seqno] ?? [];
      if (matrix) item.formMatrix = Array.from(matrix);
      if (clip) item.formClip = Array.from(clip);
    }
    if (bounds && seqno < bounds.length && !bounds.isEmpty(seqno)) {
      item.bbox = [bounds.minX(seqno) * canvas.width / scale, bounds.minY(seqno) * canvas.height / scale,
        bounds.maxX(seqno) * canvas.width / scale, bounds.maxY(seqno) * canvas.height / scale];
    }
    return item;
  });
  evidence.missing = [...missing];
  evidence.timings = { renderAndObserveMs: rendered - started, totalMs: performance.now() - started };
  return evidence;
}

export function unpackPath(commands) {
  const segments = [];
  for (let index = 0; index < commands.length;) {
    const op = commands[index++];
    const count = [2, 2, 6, 4, 0][op];
    if (count === undefined || index + count > commands.length) throw new Error("Unsupported PDF.js path encoding");
    segments.push(["MLCQZ"[op], ...commands.slice(index, index + count)]);
    index += count;
  }
  return segments;
}

const point = ([x, y], [a, b, c, d, e, f]) => [a * x + c * y + e, b * x + d * y + f];

// Use actual glyph ink metrics when present. For outline rendering, retain
// a conservative control-point hull; do not substitute an entire font bbox.
function outlineBounds(commands, matrix) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (let index = 0; index < commands.length;) {
    const count = [2, 2, 6, 4, 0][commands[index++]];
    if (count === undefined || index + count > commands.length) return null;
    const end = index + count;
    while (index < end) {
      const [x, y] = point(commands.slice(index, index + 2), matrix);
      index += 2;
      left = Math.min(left, x); top = Math.min(top, y);
      right = Math.max(right, x); bottom = Math.max(bottom, y);
    }
  }
  return Number.isFinite(left) ? [left, top, right, bottom] : null;
}

/**
 * Takes ownership of data. The optional canvas factory belongs to the caller;
 * server adapters can implement the same document interface without DOM APIs.
 */
export async function openPdfjsEvidence(data, createCanvas = () => document.createElement("canvas"), scale = 1) {
  const task = openEvidenceDocument(data);
  try {
    const pdf = await task.promise;
    const registry = unicodeRegistry(unicodeDefaults);
    const labels = pdf.getPageLabels();
    return evidenceDocument({
      pageCount: pdf.numPages,
      async readPage(number) {
        const page = await pdf.getPage(number);
        try {
          const evidence = annotateTextRuns(await collectPageEvidence(page, { canvas: createCanvas(number), scale }), registry);
          evidence.printed_label = (await labels)?.[number - 1] ?? null;
          evidence.pageText = pageText(evidence, registry);
          evidence.missing = [...new Set([...evidence.missing, ...evidence.pageText.missing])];
          // Glyph identity from embedded font programs (glyph names, outline
          // fingerprints) is implemented only by the MuPDF provider.
          if (evidence.textRuns.some((run) => undecodable(run.decoded_text)))
            evidence.missing.push("Undecoded symbol glyphs: font-program glyph identity is implemented only by the MuPDF provider");
          return evidence;
        } finally {
          page.cleanup();
        }
      },
      close: () => task.destroy(),
    });
  } catch (error) {
    await task.destroy();
    throw error;
  }
}
