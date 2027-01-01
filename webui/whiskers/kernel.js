import { pageGrounds, registrationMarks, union, within, withoutWatermark } from "./geometry.js";
import { writtenGridRuleTest } from "./fractions.js";
import { placeTables, figureWindows } from "./written-tables.js";
import { chartOfBlock, chartRegions, chartRows, onRows } from "./chart-axes.js";
import { longTitle, withRight, withTitles, chartAmong, chartSeries, CURVE_EQUATION } from "./chart-series.js";
import { drawnPaths } from "./printed-ink.js";
import { readDrawing } from "./drawing-readers.js";
import { placeGlyphReviews } from "./glyph-review.js";
import { geometryFigure } from "./geometry-figure.js";
import { claimPyramids, joinSides } from "./pyramid.js";
import { flowGraph } from "./flow-graph.js";
import { claimLetterOptions, claimSplitTitles, leftChart, mcqChart, mcqFlow, shareKey } from "./mcq-chart.js";
import { placeArtwork } from "./written-artwork.js";
import {
  columnArithmetic,
  stackedNumericFractions,
  splitArithmetic,
  caseFractions,
  inlineRows,
  looseFragments, scriptLevels,
  textBarPaths, dashRules, arrowGlyphs, raisedMinus,
  mixedNumbers,
  inlineRowOrder,
  imageRules,
  rules,
  meanBars,
  vectorArrows,
} from "./written-math.js";
import { completeCover, identifyDocument, resolveRoute } from "./identification.js";
import {
  WrittenLayout,
  contentLines,
  bodyLine,
  referencePage,
  responseKind,
} from "./written-layout.js";
import { choiceMarkers, joinNumbers, questionMarkers, runningMarkers, separateLetters } from "./mcq-boundaries.js";
import * as ibMcq from "./boards/ib/mcq.js";
import * as ibWritten from "./boards/ib/written.js";

// What is laid over text withheld from a page. A page that draws nothing but
// white fills prints none of them; the box behind a notice ("Awaiting copyright
// clearance.") is no figure, and the text it hides is not printed.
const withheld = /^(?:Awaiting copyright clearance|Content removed (?:due to copyright restrictions|for copyright reasons))\.?$/i;
function textCovers({ paths, images, pageText }) {
  const shown = paths.filter((path) => path.paint !== "endPath" && path.visibleBox);
  if (!images.length && shown.every((path) => path.paint === "fill" && path.fill === "#ffffff")) return { covers: shown, hidden: new Set() };
  const lines = Object.entries(pageText.lines), notices = lines.filter(([, line]) => withheld.test(readingText(line).trim()));
  const covers = shown.filter((path) => path.paint === "fill" && notices.some(([, line]) => within(path.visibleBox, line.bbox)));
  return { covers, hidden: new Set(lines.filter((entry) => !notices.includes(entry) && covers.some((path) => within(path.visibleBox, entry[1].bbox))).map(([key]) => key)) };
}
// A manuscript answer grid (genkō yōshi, 8281 essays) prints only character
// counts ("5", "10", "(600)") and a box for the chosen question's number.
const gridCount = /^\(?\d{1,4}\)?$/;
function answerGrid(data) {
  const text = Object.values(data.lines)
    .filter((line) => line.bbox[1] > 55 && line.bbox[1] < data.height * 0.65)
    .map((line) => readingText(line).trim())
    .filter(Boolean);
  return text.filter((item) => gridCount.test(item)).length >= 5 &&
    text.every((item) => gridCount.test(item) || /選んだ問題の番号|^[\p{Script=Hiragana}\s]+$/u.test(item));
}
import { readAnswerKey } from "./boards/ib/scheme.js";
import { readMathsMarkscheme, readTextMarkscheme } from "./boards/ib/maths-markscheme.js";
import { readWrittenMarkscheme } from "./boards/ib/markscheme.js";
import { isIbLicencePage } from "./ib-identification.js";
import { questionLines, questionLayout } from "./mcq-layout.js";
import { layoutDrawings } from "./layout-drawings.js";
import { applyWrittenScripts, writtenScriptRuns } from "./scripts.js";
import { plainScripts, inlineExpressions, uprightFunctionNames, tightStops, inlineNotation, inlineVariables, joinNuclides, joinNuclideEquations } from "./inline-math.js";
import { joinParagraphs } from "./paragraphs.js";
import { settleSymbols } from "./unread-symbols.js";
import { captureTypography, textRuns } from "./text-styles.js";
import { vectorAsset } from "./assets.js";
// Blocks shown as captured artwork rather than as text.
const artworkKinds = ["figure", "graph", "matching"];
import { readScheme } from "./mark-scheme.js";
import { readExaminerReport } from "./boards/cambridge/examiner-report.js";
import { mcqExpressions } from "./mcq-math.js";
import { sectionPreamble } from "./mcq-sections.js";
import { answerFurniture, isFrame, labelledMarkers, framedPictures, labelledPage, optionLabels, outsidePictures, sectionPicture, tickBoxes } from "./mcq-labelled.js";
import { greekLatex } from "./greek.js";
import { barPatterns } from "./bar-patterns.js";
import { coverMarks } from "./cover-marks.js";
import { coverLineText, coverText, printedCoverText, readingText } from "./cover-text.js";
import { answerPage, cardCover, choiceLines, contentsPage, namedLines, oneTask, scriptHeading, unreadableReason } from "./choice-layout.js";

// Shared reconstruction stages. The model is not an API v1 publication result
// until all applicable stages and relational projection have been implemented.
// Geometry figures, in what no other reader knows: with the loose text of the
// question that stands nearer this figure than another, which becomes its own.
function readGeometry(block, number, blocks, text, paths, excluded, images, maths = true) {
  const gap = (a, b) => Math.hypot(Math.max(a[0] - b[2], 0, b[0] - a[2]), Math.max(a[1] - b[3], 0, b[1] - a[3]));
  const figures = blocks.filter((other) => other !== block && artworkKinds.includes(other.kind) && other.box);
  const loose = blocks.filter((other) => ["text", "equation"].includes(other.kind) && !other.owner && other.box &&
    figures.every((figure) => gap(other.box, figure.box) > gap(other.box, block.box)));
  const found = geometryFigure(block, number, blocks.filter((other) => other.owner === block), text, paths, excluded, images, loose);
  if (!found || !maths && (found.completeness !== "complete" || !found.value.solids || Object.values(found.value.layout.points).some(({ dot }) => dot))) return;
  const { claims, ...geometry } = found;
  for (const label of claims) label.owner = block;
  block.geometry = geometry;
}

// The charts of two graphs in one figure (chartRegions), each read among its own
// labels; a line of text over both, alone at the top, is the text's again. Null
// unless both read whole.
function chartHalves(block, blocks, text, paths, excluded, chartOf) {
  const owned = blocks.filter((other) => other.owner === block && other.box), [first, ...rest] = [...owned].sort((p, q) => p.box[1] - q.box[1]);
  const over = first && rest.every(({ box }) => box[1] >= first.box[3] - 1) ? first : null;
  const regions = (over && chartRegions(block, owned.filter((label) => label !== over), paths, excluded, true)) ?? chartRegions(block, owned, paths, excluded, true);
  if (!regions) return null;
  const before = blocks.map((other) => [other, other.owner]), held = regions.flatMap(({ owned: own }) => own), y0 = Math.min(...held.map(({ box }) => box[1])) - 1;
  const charts = regions.map(({ box, owned: own }) => {
    const area = { ...block, box: over && !held.includes(over) ? [box[0], Math.max(box[1], y0), box[2], box[3]] : box };
    for (const label of own) label.owner = area;
    const chart = chartOf(area);
    if (chart?.value && chart.completeness !== "complete") longTitle(chart, area, [], (label) => String(text.get(label) ?? "").trim(), true);
    for (const label of blocks) if (label.owner === area) label.owner = block;
    return chart;
  });
  if (!charts.every((chart) => chart?.value && chart.completeness === "complete")) {
    for (const [other, owner] of before) other.owner = owner;
    return null;
  }
  if (over && !held.includes(over)) over.owner = null, block.box = [block.box[0], Math.max(block.box[1], y0), block.box[2], block.box[3]];
  return charts;
}

export async function reconstructDocument(document, ...rest) {
  return settleSymbols(await reconstruct(document, ...rest), document.symbols?.());
}
async function reconstruct(
  document,
  filename,
  onProgress = () => {},
  options = {},
) {
  const reconstructionStarted = performance.now(),
    firstStarted = performance.now();
  const first = await document.page(1);
  let evidenceMs = performance.now() - firstStarted;
  let cover = coverText(first.evidence.pageText);
  // IB question papers carry a licence notice before the printed cover.
  let printedCover = printedCoverText(first.evidence.pageText);
  if (isIbLicencePage(cover) && document.pageCount > 1) {
    const second = await document.page(2);
    cover += "\n" + coverText(second.evidence.pageText);
    printedCover += "\n" + printedCoverText(second.evidence.pageText);
    document.release(2);
  }
  // A cover whose stored order hides its identity is read in printed order.
  if (identifyDocument(filename, cover).validation.state !== "verified" &&
      identifyDocument(filename, printedCover).validation.state === "verified") cover = printedCover;
  const completed = await completeCover(cover, async (number) => {
    if (number > document.pageCount) throw new Error("No such page.");
    const page = await document.page(number);
    try { return coverText(page.evidence.pageText); } finally { document.release(number); }
  });
  cover = completed.cover;
  const coverLines = Object.values(first.evidence.pageText.lines);
  const codes = new Set(
    coverLines.flatMap((line) =>
      [...coverLineText(line).matchAll(/\b\d{4}\/\d{2}\b/g)].map((match) => match[0]),
    ),
  );
  const coverCodes = [...codes].sort().map((code) => ({
    code,
    box: [...coverLines.find((line) => coverLineText(line).includes(code)).bbox],
  }));
  const route = resolveRoute(filename, cover, options);
  // Geometry figures are read in mathematics papers: elsewhere such drawings are apparatus, forces or sketch graphs.
  const mathsPaper = /\bmathematics\b/i.test(cover);
  // A board module supplies its written stages; Cambridge uses the defaults.
  const writtenBoard = route.path === "ib/written" ? ibWritten : null;
  // Language A1 and A2 papers (IB) have questions without parts: "(1)" or "(a)"
  // at the edge is text.
  const languagePaper = writtenBoard?.languagePaper(route) ?? null;
  const genres = Boolean(writtenBoard?.genrePaper(route));
  const rightward = writtenBoard?.rightToLeftPaper(route) ?? null;
  const numbered = writtenBoard?.numberedPaper(route) ?? null;
  const written = new WrittenLayout(writtenBoard ? { partMargin: languagePaper ? 0 : writtenBoard.partMargin, markEdge: writtenBoard.markEdge, joinedReferences: writtenBoard.joinedReferences, letteredQuestions: writtenBoard.letteredQuestions, unnumbered: Boolean(options.unnumbered), sourceText: writtenBoard.sourceText && !options.unnumbered && !languagePaper } : { groups: true, named: options.named, unnumbered: options.unnumbered, resumed: options.resumed, headless: options.headless }),
    // Multiple-choice sections: heading, instructions, response key, questions.
    mcqSections = [],
    // Text and figures printed once for several multiple-choice questions.
    stems = [],
    questions = [],
    references = [],
    missing = new Set(),
    glyphs = { inputs: {}, unresolved: [], conflicts: [] },
    // For update scopes (run-state.js), never output: the figures each drawing
    // reader was given, and the fonts' names.
    facts = { tried: {}, fonts: new Set() },
    excludedPaints = {},
    tablePlacements = {},
    assets = new Map(),
    pages = [],
    // Printed question totals the board reads (IB "[Maximum mark: N]").
    maxima = new Map(),
    // "Each question is worth [N marks]" statements, in reading order (IB essays).
    markStatements = [];
  // Margins are measured from the board's text edge (no Cambridge imprint).
  if (writtenBoard) written.indent = writtenBoard.textEdge - 49.6;
  if (route.path === "cambridge/report") {
    const evidence = [];
    for (let number = 1; number <= document.pageCount; number++) {
      onProgress(number, document.pageCount);
      const page = await document.page(number);
      try {
        evidence.push({ pageText: page.evidence.pageText });
        recordGlyphs(glyphs, page.evidence.glyphs);
        recordFonts(facts, page.evidence.fonts);
        for (const issue of page.evidence.missing) missing.add(issue);
      } finally {
        document.release(number);
      }
    }
    return { status: "partial", route, parts: [], questions: [], assets: [], references: [],
      examiner_report: readExaminerReport(evidence), missing: [...missing], glyphs,
      not_extracted: ["examiner report storage", "links to questions"] };
  }
  if (route.path === "cambridge/scheme" || route.path === "ib/scheme") {
    const evidence = [];
    for (let number = 1; number <= document.pageCount; number++) {
      onProgress(number, document.pageCount);
      const page = await document.page(number);
      try {
        evidence.push({ pageText: page.evidence.pageText, tables: page.tables(), paths: page.evidence.paths, images: page.evidence.images });
        recordGlyphs(glyphs, page.evidence.glyphs);
        recordFonts(facts, page.evidence.fonts);
        for (const issue of page.evidence.missing) missing.add(issue);
      } finally {
        document.release(number);
      }
    }
    const scheme = route.path === "ib/scheme" ? (route.scheme === "written" ? readWrittenMarkscheme(evidence)
      : route.scheme === "maths" ? readMathsMarkscheme(evidence, route.subject)
      : route.scheme === "text" ? readTextMarkscheme(evidence, route.subject, route.timezone) : readAnswerKey(evidence))
      : readScheme(evidence, options.question_structure ?? []);
    return {
      status: "partial",
      route,
      parts: [],
      questions: [],
      assets: [],
      references: [],
      mark_scheme: scheme && { ...scheme, glyphs, facts: { fonts: fontNames(facts) } },
      missing: [...missing],
      not_extracted: ["scheme notation", "persistent scheme alignment", "database publication"],
    };
  }

  // These survive page release, but are fresh on each whole-paper retry.
  const scan = {
    route, options, writtenBoard, written, languagePaper, markStatements, references, bodies: [],
    coverPages: completed.pages, versionPages: 0, repeated: false,
    // IB unnumbered fallback: one task, no withheld source or choice, enough body text.
    taskMark: null, removedContent: false, bodyLetters: 0, choice: false,
  };
  // Whether a Cambridge paper prints "Either" and "Or" beside its numbers.
  const choices = scan.choices = { active: false, cards: /\bOral Assessment A\b/.test(cover) };
  const writing = {
    written, writtenBoard, languagePaper, genres, rightward, numbered, options, choices,
    maxima, excludedPaints, tablePlacements,
  };
  const mcq = {
    route, questions, mcqSections, stems,
    // Shared material still running when a page ends.
    openStem: null,
    // Labelled questions: the section picture, introduction and option list now in force.
    introduction: null, optionList: null, picture: null,
    // Set once a page's closing sources begin: they may run on to later pages.
    closed: false,
  };
  const capture = { document, options, assets, assetMs: 0 };

  for (let number = 1; number <= document.pageCount; number++) {
    onProgress(number, document.pageCount);
    const evidenceStarted = performance.now();
    const page = await document.page(number);
    evidenceMs += performance.now() - evidenceStarted;
    try {
      const context = { number, page, data: page.evidence.pageText, layouts: [], missing, mathsPaper, tried: facts.tried };
      recordPageEvidence(context, pages, glyphs);
      recordFonts(facts, page.evidence.fonts);
      if (!scanQuestionPage(context, scan)) continue;
      if (route.path === "cambridge/written" || writtenBoard) readWrittenPage(context, writing);
      else readChoicePage(context, mcq);
      await captureLayouts(context, capture);
      placeGlyphReviews(page.evidence.glyphs?.unresolved, context.layouts);
    } finally {
      document.release(number);
    }
  }
  const { bodies, removedContent, bodyLetters, choice } = scan;
  let { taskMark } = scan;
  const { assetMs } = capture;
  attachSharedStems(stems, questions, mcqSections);
  const parts = written.snapshot();
  const fault = (languagePaper && writtenBoard.languageFault(languagePaper, parts)) || (rightward && writtenBoard.rightToLeftFault(rightward, parts)) ||
    (!languagePaper && numbered && writtenBoard.numberFault(numbered, parts, maxima));
  if (fault) throw new Error(fault);
  // An IB paper that is one task (Philosophy P3 to 2015: an unseen text and one
  // response; Classical Greek P1: one translation) prints no question number
  // or part label anywhere. It is read again as one question, after its cover,
  // with the paper's maximum. A paper with a number or label that opened
  // nothing, one offering a choice of texts or questions, one with a withheld
  // source, or one with under 200 letters of text after its cover (some 40
  // words; a task's passage runs to hundreds) still finds no questions.
  if (writtenBoard && !options.unnumbered && !parts.some((part) => !part.path) && !written.numbered && !choice && !languagePaper &&
      !removedContent && bodyLetters >= 200)
    return reconstruct(document, filename, onProgress, { ...options, unnumbered: true });
  // A Cambridge paper in which no question opened is read again: as one task
  // when its cover sets one, else with the numbers named in words.
  if (route.path === "cambridge/written" && !parts.some((part) => !part.path) && !options.named && !options.unnumbered) {
    const reason = unreadableReason(cover, bodies);
    if (reason) throw new Error(reason);
    return reconstruct(document, filename, onProgress, { ...options, [oneTask(cover) ? "unnumbered" : "named"]: true });
  }
  if (options.unnumbered && !writtenBoard) taskMark = coverMarks(cover).total;
  // A total printed before its question ended ("Part A … [Total: 5]", then a
  // Part B with marks and no new number), or a question only its heading
  // numbers: read again with those known.
  written.closeGroup();
  if (!options.resumed && (written.unclaimed.size || written.unnumberedHeads.size))
    return reconstruct(document, filename, onProgress, { ...options, resumed: [...written.unclaimed], headless: [...written.unnumberedHeads] });
  applyWrittenMarks(parts, { options, taskMark, written, missing, maxima, writtenBoard, markStatements, route, cover });
  // "[5]" after the last of five questions one heading introduces is a mark each.
  if (options.named) for (const { group, questions } of written.sections) {
    const own = questions.map((label) => parts.find((part) => part.question === label && !part.path)), last = own.at(-1);
    if (group?.first && own.length > 1 && own.length === group.last - group.first + 1 && own.every(Boolean) && last.marks === own.length && own.slice(0, -1).every((part) => part.marks == null))
      for (const part of own) part.marks = 1;
  }
  assignResponseKinds(parts, writing);
  return {
    status: "partial",
    route,
    cover,
    cover_codes: coverCodes,
    pages,
    parts,
    questions,
    references,
    sections: [...written.sections, ...mcqSections]
      .filter((section) => section.questions.length)
      .map(({ label, title, instruction, page, box, questions, more, continued = more }) => ({
        label, title, instruction: instruction.join(" "), page, box, questions,
        ...(continued?.length ? { continued } : {}),
      })),
    missing: [...missing],
    glyphs,
    facts: { tried: facts.tried, fonts: fontNames(facts) },
    excluded_paints: excludedPaints,
    table_placements: tablePlacements,
    assets: [...assets.values()],
    timings: {
      evidence_collection_ms: evidenceMs,
      asset_generation_ms: assetMs,
      semantic_reconstruction_ms: Math.max(
        0,
        performance.now() - reconstructionStarted - evidenceMs - assetMs,
      ),
    },
    not_extracted: [
      "full notation pipeline",
      options.captureArtwork
        ? "complete artwork paint manifests"
        : "artwork assets",
    ],
  };
}

// The page context lives only until release. Record even skipped pages; no
// layout owns their ink. Removing watermarks precedes every use of paths.
function recordPageEvidence({ number, page, data, missing }, pages, glyphs) {
  Object.assign(page.evidence, withoutWatermark(page.evidence, drawnPaths(page.evidence), data.width, data.height));
  pages.push({
    page_index: number - 1,
    width: data.width,
    height: data.height,
    rotation: data.rotation,
    printed_label: data.printed_label ?? null,
  });
  for (const issue of page.evidence.missing) missing.add(issue);
  // Glyph assignment keys looked up, and glyphs left raw (evidence providers
  // that identify glyphs supply these).
  recordGlyphs(glyphs, page.evidence.glyphs);
}

function recordFonts(facts, fonts) {
  for (const { name } of Object.values(fonts ?? {})) if (name) facts.fonts.add(name.replace(/^[A-Z]{6}\+/, ""));
}
// Left out when there are too many to be worth keeping: then unknown.
const fontNames = ({ fonts }) => fonts.size <= 40 ? [...fonts].sort() : undefined;
function countTried(tried, block) {
  for (const name of block.tried_readers ?? []) tried[name] = (tried[name] ?? 0) + 1;
  delete block.tried_readers;
}

function recordGlyphs(glyphs, page) {
  if (!page) return;
  Object.assign(glyphs.inputs, page.inputs);
  glyphs.unresolved.push(...(page.unresolved ?? []));
  glyphs.conflicts.push(...(page.conflicts ?? []));
}

// A skipped page can still supply cover facts, marks, diagnostics or references.
// Keep the board probes in order; some update the state of later pages.
function scanQuestionPage({ number, page, data }, scan) {
  const { route, options, writtenBoard, written, languagePaper, markStatements, references, bodies } = scan;
  // The cover (Cambridge page 1, or 2 behind a notice; IB licence and cover pages). A multiple-choice
  // cover's imprint ("11_0985_12_2025_FP") is no question 1.
  if (["cambridge/written", "cambridge/mcq"].includes(route.path) && number <= scan.coverPages) return false;
  if (route.path === "cambridge/written" && (answerGrid(data) || contentsPage(data.lines, data.width))) return false;
  if (route.path === "cambridge/written") {
    const foot = Math.min(...Object.values(data.lines).filter((line) => /^Permission to reproduce\b/.test(readingText(line).trim())).map((line) => line.bbox[1]));
    const body = Object.values(data.lines).filter((line) => bodyLine(line) && line.bbox[1] < foot);
    bodies.push({ letters: body.reduce((total, line) => total + (readingText(line).match(/\p{L}/gu)?.length ?? 0), 0), images: page.evidence.images.length });
    if (options.named && answerPage(data.lines, data.height)) return false;
    if (options.named && scan.choices.cards) {
      const letter = cardCover(data.lines);
      if (letter) scan.choices.letter = letter;
      if (letter !== null) return false;
    }
    if (options.named && scriptHeading(data.lines) && scan.versionPages++) scan.repeated = true;
  }
  // A booklet in two scripts (IB Chinese B) repeats the paper after its
  // second version title page; only the first version is read.
  if (writtenBoard?.versionPage?.(data.lines) && scan.versionPages++) scan.repeated = true;
  if (scan.repeated || writtenBoard?.versionPage?.(data.lines)) return false;
  if (writtenBoard) markStatements.push(...writtenBoard.markStatements(data.lines).map((item) => ({ ...item, page: number })));
  if (writtenBoard) {
    scan.taskMark ??= writtenBoard.taskMarks(data.lines);
    scan.removedContent ||= writtenBoard.removedContent(data.lines);
    scan.choice ||= writtenBoard.offersChoice(data.lines);
    if (!writtenBoard.coverPage(data.lines))
      for (const line of Object.values(data.lines))
        if (line.bbox[1] >= 60 && line.bbox[1] < 780) scan.bodyLetters += readingText(line).match(/\p{L}/gu)?.length ?? 0;
    if (languagePaper && !writtenBoard.coverPage(data.lines)) writtenBoard.readLanguageText(languagePaper, data.lines);
  }
  if (writtenBoard?.frontPage(data.lines)) return false;
  if (options.unnumbered && !written.lastQuestion && writtenBoard?.coverPage(data.lines)) return false;
  const reference = referencePage(data);
  if (reference) {
    references.push({
      page: number,
      kind: reference[0],
      title: reference[1],
      plain_text: Object.values(data.lines)
        .map(readingText)
        .join("\n"),
    });
    return false;
  }
  return true;
}

// Written order: the same parts, blocks and exclusion set pass through every
// stage. Never run a later stage for one part before the earlier one finishes
// for the page: neighbouring parts can supply labels or share artwork.
function readWrittenPage(context, writing) {
  const layout = layoutWrittenText(context, writing);
  const excluded = claimWrittenInk(context, layout, writing);
  placeWrittenMaterial(context, layout, excluded, writing.tablePlacements);
  readWrittenInline(context, layout, excluded, writing.excludedPaints);
  readWrittenFigures(context, layout, excluded);
  collectWrittenLayouts(context, layout, excluded);
}

// Establish text boundaries and display ownership before any loose artwork.
// Keep the original page paths as well as those left by display recognition.
function layoutWrittenText({ number, page, data, missing }, writing) {
  const { written, writtenBoard, languagePaper, genres, rightward, numbered, options, choices, maxima } = writing;
  raisedMinus(data);
  dashRules(data, page.evidence.paths);
  arrowGlyphs(data, page.evidence.paths);
  // Short horizontal rules: candidate bars of stacked fractions, never
  // rules of a ruled grid.
  const gridRule = writtenGridRuleTest(page.evidence.paths);
  const bars = page.evidence.paths
    .filter(
      (path) =>
        path.paint !== "endPath" &&
        path.bbox &&
        path.bbox[3] - path.bbox[1] <= 2 &&
        path.bbox[2] - path.bbox[0] >= 4 &&
        path.bbox[2] - path.bbox[0] <= 80 &&
        !gridRule(path.bbox),
    )
    .map((path) => path.bbox)
    // Bars some editors paint as one-pixel image masks.
    .concat(imageRules(page.evidence.images).map((rule) => rule.ink)
      .filter((box) => box[2] - box[0] <= 80 && !gridRule(box)));
  const { covers, hidden } = writtenBoard ? { covers: [], hidden: new Set() } : textCovers(page.evidence);
  const shift = writtenBoard ? writtenBoard.pageShift(data.width) : 0;
  const pageLines = writtenBoard ? writtenBoard.pageLines(data.lines, shift, data.width, languagePaper, genres, rightward, numbered) : (options.named ? namedLines : choiceLines)(hidden.size ? Object.fromEntries(Object.entries(data.lines).filter(([key]) => !hidden.has(key))) : data.lines, data.width, choices, data.raw);
  const tables = covers.length ? page.tables().tables.filter((table) => !covers.some((path) => within(path.visibleBox, table.bbox, 2))) : page.tables().tables;
  if (writtenBoard) { written.indent = writtenBoard.textEdge - 49.6 + shift; written.shift = shift; }
  for (const [question, marks] of writtenBoard?.questionMaximum(data.lines, shift) ?? []) maxima.set(question, marks);
  const { boundaries, lines, displayPaints } = written.page(number, {
    ...data, lines: pageLines,
    bars, paths: page.evidence.paths, images: page.evidence.images, tables,
  });
  // The cover's instructions are not a question's sources.
  if (writtenBoard?.coverPage(data.lines)) written.sources.length = 0;
  const parts = [
    ...new Set(boundaries.map(([, part]) => part).filter(Boolean)),
  ];
  // Nothing on a page left blank is a question's.
  const paths = writtenBoard?.leftBlank(data.lines, languagePaper, numbered) ? [] : page.evidence.paths.filter((path) => !displayPaints.has(path.seqno));
  const across = written.acrossChoices(number),
    overlaid = page.evidence.images.filter((image) => across(image.bbox));
  if (overlaid.length) missing.add(`A picture laid over the choices on page ${number} was left out; words printed in it were not read`);
  return { boundaries, lines, parts, tables, paths, displayPaints, covers, across, overlaid };
}

// Arithmetic, fraction bars, text signs and page furniture take precedence
// over tables and pictures. Snapshot these claims before artwork can add more.
function claimWrittenInk({ number, page, data }, layout, { languagePaper, writtenBoard, excludedPaints }) {
  const { lines, parts, paths, displayPaints, covers, across } = layout;
  const excluded = columnArithmetic(
    number,
    lines,
    parts,
    paths,
    data.raw,
  );
  for (const paint of displayPaints) excluded.add(paint);
  // (A bar printed as dashes is never artwork, read or not.)
  for (const path of paths) if (path.printed_dashes) excluded.add(path.seqno);
  for (const path of paths) if (across(path.bbox)) excluded.add(path.seqno);
  for (const { seqno } of covers) excluded.add(seqno);
  if (languagePaper)
    for (const path of paths) if (writtenBoard.tracedText(path, data.lines)) excluded.add(path.seqno);
  for (const id of stackedNumericFractions(
    number,
    lines,
    parts,
    paths,
    data.raw,
  ))
    excluded.add(id);
  for (const path of registrationMarks(
    page.evidence.paths,
    data.width,
    data.height,
  ))
    excluded.add(path.seqno);
  for (const { seqno } of pageGrounds(page.evidence.paths)) excluded.add(seqno);
  // Modulus and "such that" bars drawn on a line of text are that
  // line's signs (written-math.js drawnBars), never artwork.
  for (const id of textBarPaths(paths, data.raw)) excluded.add(id);
  splitArithmetic(number, lines, parts, data.raw);
  applyWrittenScripts(number, lines, data.raw, parts);
  joinNuclides(number, data.raw, parts, [...rules(paths), ...imageRules(page.evidence.images, 2)].map((rule) => rule.ink));
  joinNuclideEquations(number, data.raw, parts);
  excludedPaints[number] = [...excluded];
  return excluded;
}

// Measure windows before placing tables. Artwork sees those placements and
// may claim further text, leaders and paints in the live exclusion set.
function placeWrittenMaterial({ number, page, data }, layout, excluded, tablePlacements) {
  const { boundaries, lines, parts, tables, across, overlaid } = layout;
  const windows = new Map(
    parts.map((part) => [part, figureWindows(part, number)]),
  );
  const grounds = pageGrounds(page.evidence.paths);
  const placedTables = placeTables(
    number,
    boundaries,
    lines,
    tables.filter((table) => !across(table.bbox) && !grounds.some(({ bbox }) => table.bbox.every((value, side) => Math.abs(value - bbox[side]) <= 2))),
    page.evidence.paths,
    excluded,
    null,
    page.evidence.images,
    data.raw,
  );
  tablePlacements[number] = placedTables.map((item) => ({
    question: item.part.question,
    path: item.part.path,
    box: item.box,
    kind: item.kind,
  }));
  placeArtwork(
    number,
    overlaid.length ? { ...page.evidence, images: page.evidence.images.filter((image) => !overlaid.includes(image)) } : page.evidence,
    boundaries,
    placedTables,
    excluded,
    windows,
  );
}

// Work on the remaining text. Case fractions also report their newly claimed
// bars in the earlier snapshot. Both passes over loose fragments are needed:
// ordering the row can expose a different neighbour.
function readWrittenInline({ number, page, data, missing }, { lines, parts, paths }, excluded, excludedPaints) {
  for (const part of parts) {
    // After tables and figures have claimed their text.
    if (
      inlineNotation(
        part.blocks.get(number) ?? [],
        lines,
        data.raw,
        part.text_overrides,
        part.formulas,
        // The question's text so far: a label of a numbered series
        // (pin P₄ alone beside P₃) is known from its other labels.
        parts.filter((other) => other.question === part.question)
          .flatMap((other) => [...other.text_overrides.values()]).join("\n"),
      )
    )
      missing.add(
        "Some subscripted variables could not be placed in their text",
      );
  }
  // Scripts in several pieces and case fractions (⅙π), which join the
  // blocks of their row (written-math.js, scripts.js).
  writtenScriptRuns(number, data.raw, parts);
  for (const id of caseFractions(number, lines, parts, data.raw, paths, page.evidence.images, excluded))
    excludedPaints[number].push(id);
  inlineRows(number, lines, parts, data.raw, paths);
  looseFragments(number, lines, parts, data.raw, paths);
  mixedNumbers(number, parts);
  const means = meanBars(data.raw, page.evidence.paths, page.evidence.images), arrows = vectorArrows(data.raw, paths);
  for (const part of parts)
    inlineVariables(part.blocks.get(number) ?? [], lines, data.raw, part.text_overrides, part.formulas, means, arrows);
  inlineRowOrder(number, parts);
  // Short pieces still loose in a row's band, once the rows are in glyph order.
  looseFragments(number, lines, parts, data.raw, paths);
  scriptLevels(number, parts, data.raw);
  // Expressions in prose as one formula, on the text in its final order.
  for (const part of parts)
    inlineExpressions(part.blocks.get(number) ?? [], lines, data.raw, part.text_overrides, part.formulas, means, arrows);
  for (const part of parts) uprightFunctionNames(part.blocks.get(number) ?? [], data.raw, part.formulas);
  for (const part of parts) tightStops(part.blocks.get(number) ?? [], data.raw, part.text_overrides, part.formulas);
  joinParagraphs(number, lines, parts);
}

// Each part first claims charts and equation labels, then retries unread
// figures with shared rows, drawing readers, sketches and finally geometry.
// Cache bar patterns across parts, but take a fresh view of free ink per part.
function readWrittenFigures({ number, page, mathsPaper, tried }, { lines, parts, paths }, excluded) {
  let patterns = null; // of the page's bars, read once
  // Numeric axes of written graphs (native chart, partial when plotted).
  for (const part of parts) {
    const unread = [], blocks = part.blocks.get(number) ?? [], free = paths.filter((path) => !excluded.has(path.seqno));
    joinSides(number, blocks, part.text_overrides, lines, paths, excluded);
    // The axes, then the plotted series (chart_series) read through
    // them, among the part's text (an axis title left loose there).
    const chartOf = (block, options = {}, equations = []) => chartAmong(block, blocks, part.text_overrides, lines, free, page.evidence.images, () => {
      const owned = blocks.filter((other) => other.owner === block || equations.includes(other));
      const chart = chartOfBlock(block, number, owned, part.text_overrides, lines, paths, excluded, options);
      return chart && (chartSeries(chart, block, owned, part.text_overrides, paths, excluded,
        page.evidence.images, blocks.filter((other) => other !== block), (patterns ??= barPatterns(page.evidence))) ?? chart);
    });
    for (const block of [...blocks])
      if (["graph", "figure"].includes(block.kind)) {
        // A key set apart, now its chart's (chart-series.js withKey).
        if (!blocks.includes(block)) continue;
        // Population pyramids (pyramid_reading), one chart each.
        if (claimPyramids(block, number, blocks, part.text_overrides, lines, paths, excluded)) continue;
        // A curve's equation printed inside a graph is its label, once a chart is read.
        const equations = blocks.filter((other) => other.kind === "equation" && !other.owner &&
          block.box[0] <= other.box[0] && other.box[2] <= block.box[2] && block.box[1] <= other.box[1] && other.box[3] <= block.box[3] &&
          CURVE_EQUATION.test(String(part.text_overrides.get(other) ?? "").trim()));
        const chart = chartOf(block, {}, equations);
        // Two graphs side by side in one figure, when each reads whole by itself.
        const halves = chart?.value && chart.completeness !== "complete" ? chartHalves(block, blocks, part.text_overrides, paths, excluded, chartOf) : null;
        if (halves) [block.chart] = block.charts = halves;
        else if (chart) block.chart = chart;
        else unread.push(block);
        if (chart) for (const equation of equations) equation.owner = block;
      }
    // A bar chart printing no category names beside another's rows
    // takes those rows when its bars stand exactly on them (chart-axes.js
    // chartRows, onRows).
    const rows = (part.blocks.get(number) ?? []).filter((other) => other.chart?.value.kind !== "pyramid").map((other) => chartRows(other.chart)).filter(Boolean);
    for (const block of unread) {
      if (!blocks.includes(block)) continue;
      const owned = (part.blocks.get(number) ?? []).filter((other) => other.owner === block);
      for (const shared of rows) {
        const read = chartOf(block, { rows: shared });
        if (onRows(read, shared)) {
          block.chart = read;
          break;
        }
      }
      // Flowcharts, food webs and cycles (flow_graph) in figures that are not charts.
      let drawn = Boolean(block.chart);
      if (!drawn && block.kind === "figure") {
        const others = (part.blocks.get(number) ?? []).filter((other) => other.kind === "text" && other.owner !== block);
        const spaces = (part.blocks.get(number) ?? []).filter((other) => other.kind === "response_space");
        const flow = flowGraph(block, number, owned, part.text_overrides, paths, excluded, page.evidence.images, others, spaces);
        if (flow) block.flow = flow;
        // Other drawings, in figures that are neither.
        drawn = Boolean(flow) || readDrawing(block, number, owned, part.text_overrides, paths, excluded, page.evidence.images, others, spaces, page.evidence, (part.blocks.get(number) ?? []).filter((other) => other.kind === "equation"));
        countTried(tried, block);
      }
      // Sketch graphs and two graphs in one figure, in what is still left (mcq-chart.js).
      const leftOf = () => leftChart(block, number, part.blocks.get(number) ?? [], part.text_overrides, lines, free, page.evidence.images, (patterns ??= barPatterns(page.evidence)));
      let chart = drawn ? null : leftOf();
      // One with scales is read among the text round it too.
      if (chart && !Array.isArray(chart) && chart.value.kind !== "sketch")
        chart = chartAmong(block, part.blocks.get(number) ?? [], part.text_overrides, lines, free, page.evidence.images, leftOf);
      // A sketch may print its scale on both sides (a cross-section's heights).
      else if (chart && !Array.isArray(chart) && chart.completeness !== "complete" && chart.value.axes.some(({ orientation, scale }) => orientation === "y" && scale === "linear"))
        chart = withRight(block, part.blocks.get(number) ?? [], part.text_overrides, free, leftOf) ?? chart;
      // Its axes with a letter each may have their titles loose beside them.
      if (chart && !Array.isArray(chart) && chart.value.kind === "sketch" && chart.value.axes.some(({ symbol }) => symbol))
        chart = withTitles(chart, block, part.blocks.get(number) ?? [], part.text_overrides, leftOf);
      if (Array.isArray(chart)) [block.chart] = block.charts = chart;
      else if (chart) block.chart = chart;
      else if (!drawn && block.kind === "figure")
        readGeometry(block, number, part.blocks.get(number) ?? [], part.text_overrides, paths, excluded, page.evidence.images, mathsPaper);
    }
  }
}

// Capture uses the final live claims, not the earlier diagnostic snapshot.
function collectWrittenLayouts({ number, layouts }, { lines, parts }, excluded) {
  for (const part of parts) {
    layouts.push({
      question: part.question,
      blocks: part.blocks.get(number) ?? [],
      lines,
      text: part.text_overrides,
      formulas: part.formulas,
      excluded: [...excluded],
    });
  }
}

// MCQ order is per region, not per page. A picture, an option list or a
// shared stem must be in force before the next question on this page.
function readChoicePage(context, mcq) {
  const plan = planChoiceRegions(context, mcq);
  for (let index = 0; index < plan.starts.length; index++) {
    const region = layoutChoiceRegion(context, plan, index);
    const reading = readChoiceText(context, region);
    readChoiceFigures(context, plan, region.result, reading);
    collectChoiceLayout(context, plan, region, reading, mcq);
  }
}

// Choose markers, then reserve section text, pictures and shared stems.
// Registration marks are removed before the drawing paths are partitioned.
function planChoiceRegions({ number, page, data }, mcq) {
  const { route, questions, mcqSections, stems, openStem } = mcq;
  // A board module supplies its own stages; Cambridge uses the defaults.
  const board = route.path === "ib/mcq" ? ibMcq : null;
  let lines = contentLines(data.lines);
  lines = board ? board.optionLines(lines) : joinNumbers(lines);
  const end = mcq.closed ? -Infinity : board ? board.contentEnd(lines) : Infinity;
  if (end < Infinity) mcq.closed = true;
  const shift = board ? board.pageShift(data.width) : 0;
  const standard = board ? board.questionMarkers(lines, shift) : questionMarkers(lines);
  const running = board ? [] : runningMarkers(lines, Number(questions.at(-1)?.label ?? 0));
  const labelled = board ? [] : labelledMarkers(lines, Number(questions.at(-1)?.label ?? 0));
  const headed = labelled.length > Math.max(running.length, standard.length);
  const seen = new Set(questions.map((question) => String(question.label)));
  let latest = Number(questions.at(-1)?.label ?? 0);
  const markers = (headed ? labelled : running.length > standard.length ? running : standard)
    .filter((marker) => marker.bbox[1] < end)
    // A number at the margin that repeats one already read and does not come
    // after the last, or jumps far ahead of it, is a label of a drawing or a
    // number set again: no new question.
    .filter((marker) => {
      const label = String(board ? board.label(marker.text) : marker.text).trim(), number = Number(label);
      if (latest && (number > latest + 5 || (seen.has(label) && number <= latest))) return false;
      seen.add(label);
      latest = Math.max(latest, number);
      return true;
    });
  const shared = headed ? labelledPage(lines, markers) : null,
    roles = shared ? [...shared.introductions, ...(shared.options ? [shared.options] : [])] : [],
    claimed = new Set(roles.flatMap((role) => role.lines));
  const preamble = sectionPreamble(
    claimed.size ? Object.fromEntries(Object.entries(lines).filter(([, line]) => !claimed.has(line))) : lines,
    markers.length ? markers[0].bbox[1] : Infinity, headed);
  if (preamble?.heading) {
    mcq.introduction = mcq.optionList = mcq.picture = null;
    mcqSections.push({
      label: preamble.heading,
      title: preamble.title ?? null,
      instruction: preamble.instruction,
      page: number,
      box: preamble.box,
      key: preamble.key,
      questions: [],
    });
  }
  const marks = registrationMarks(
    page.evidence.paths,
    data.width,
    data.height,
  );
  const drawings = layoutDrawings({
    ...page.evidence,
    paths: page.evidence.paths.filter((path) => !marks.has(path)),
  });
  const tables = page.tables({ snap_x_tolerance: 1 }).whiskers;
  const contains = (outer, inner) =>
    outer[0] <= inner[0] &&
    outer[1] <= inner[1] &&
    inner[2] <= outer[2] &&
    inner[3] <= outer[3];
  if (headed && preamble?.heading) {
    const drawn = sectionPicture(drawings.paths, drawings.images, preamble.headingBox,
      Math.min(markers[0].bbox[1], ...roles.map((role) => role.line.bbox[1])));
    if (drawn) roles.push(drawn);
  }
  // Shared material (a board's sharedStems) runs from its first line to the
  // next question, from the top of the page where it continues.
  const opened = (board?.sharedStems(lines, markers, Number(questions.at(-1)?.label ?? 0), shift) ?? [])
    .map((stem) => ({ ...stem, shift, pages: [] }));
  stems.push(...opened);
  const starts = [
    ...(openStem ? [{ stem: openStem, top: 66 + shift }] : []),
    ...[...markers.map((marker) => ({ marker, top: marker.bbox[1] })), ...[...opened, ...roles].map((stem) => ({ stem, top: stem.line.bbox[1] }))]
      .filter(({ top }) => top < end)
      .sort((a, b) => a.top - b.top),
  ];
  return { board, lines, end, shift, headed, drawings, tables, contains, starts };
}

// The region owns its selected lines, paths and images. Separate tick boxes
// and framed pictures before questionLayout assigns choices and table cells.
function layoutChoiceRegion({ data }, plan, index) {
  const { board, lines, end, shift, headed, drawings, tables, contains, starts } = plan;
  const { stem, top } = starts[index];
  const marker = starts[index].marker ?? { ...stem.line.spans[0], text: "", bbox: [0, 0, 0, 0] };
  const box = [
    40 + shift,
    Math.round(top) - 10,
    // Prose at the number's edge is set to the full text width.
    (stem ? 560 : 555) + shift,
    index + 1 === starts.length
      ? Math.min(790 + shift, end - 5)
      : Math.round(starts[index + 1].top) - 15,
  ];
  // Labelled questions follow one another without the usual gap.
  if (headed) {
    box[1] = top - 3;
    // The last mark of a full page is printed close above the imprint.
    box[3] = index + 1 < starts.length ? starts[index + 1].top - 2
      : Math.max(box[3], ...Object.values(lines).filter((line) => line.text.trim().startsWith("©")).map((line) => line.bbox[1]));
  }
  let selected = questionLines(marker.line ? Object.fromEntries(Object.entries(lines).filter(([, line]) => line !== marker.line)) : lines, box, marker, data.raw, board?.furniture),
    paths = drawings.paths.filter((path) => contains(box, path.bbox)),
    images = drawings.images.filter((image) => contains(box, image.bbox)),
    printedMarks = null, labels = "ABCD", pictures = [];
  if (!board && !headed) selected = separateLetters(selected, data.raw);
  if (stem?.role === "picture") {
    pictures = [{ kind: "figure", box: stem.box, choice: null, lines: [], owner: null,
      rasters: images.filter((image) => contains(stem.box, image.bbox)) }];
    selected = {};
    paths = images = [];
  } else if (headed) {
    ({ lines: selected, marks: printedMarks } = answerFurniture(selected));
    labels = stem?.labels ?? optionLabels(selected);
    const letters = choiceMarkers(selected, labels),
      answered = stem ? paths.filter(isFrame) : tickBoxes(marker.mirrored ? drawings.paths : paths, selected, letters, marker.mirrored);
    paths = paths.filter((path) => !answered.includes(path));
    const framed = stem ? null : framedPictures(paths, letters);
    if (framed) {
      const pictured = ({ bbox }) => framed.some(({ frame }) => within(frame, bbox));
      pictures = framed.map(({ choice, box }) => ({ kind: "figure", box, choice, lines: [], owner: null,
        rasters: images.filter((image) => contains(box, image.bbox)) }));
      const outside = new Set(outsidePictures([...paths, ...images], framed));
      paths = paths.filter((path) => outside.has(path));
      images = images.filter((image) => outside.has(image));
      selected = Object.fromEntries(Object.entries(selected).filter(([, line]) => !pictured(line)));
    }
  }
  const result = questionLayout(
    box,
    selected,
    paths,
    images,
    tables.filter((table) => contains(box, table.bbox)),
    data.raw,
    labels,
    pictures,
  );
  return { stem, marker, box, paths, labels, printedMarks, result };
}

// Resolve the stem's inline formulae before MCQ maths, then join prose within
// each choice. Keep formula-bearing cells' raw text and drop merged blocks.
function readChoiceText({ number, data }, { result, paths }) {
  // A nuclide printed inside a stem sentence ("An oxygen nucleus, ¹⁶₈O, is")
  // is typeset in place, as in written papers.
  const plainText = (block) =>
    block.lines
      .map((id) =>
        result.lines[id].spans
          .map((span) => span.decoded_text ?? span.text)
          .join("")
          .trim(),
      )
      .join(" ");
  const inline = {
    blocks: new Map([[number, result.blocks]]),
    text_overrides: new Map(
      result.blocks
        .filter((block) => block.kind === "text" && !block.choice && !block.owner)
        .map((block) => [block, plainText(block)]),
    ),
    formulas: new Map(),
  };
  joinNuclides(number, data.raw, [inline]);
  joinNuclideEquations(number, data.raw, [inline]);
  joinInlineRow(result.blocks, inline.text_overrides, inline.formulas);
  const math = mcqExpressions(
    result.blocks,
    result.lines,
    data.raw,
    paths,
  );
  const text = new Map(
    math.blocks.map((block) => [
      block,
      (inline.formulas.has(block) ? inline.text_overrides.get(block) : null) ??
        math.rendered.get(block)?.text ??
        block.lines
          .map((id, index) => {
            const line = result.lines[id],
              text = line.spans
                .map((span) => span.decoded_text ?? span.text)
                .join("")
                .trim(),
              previous = result.lines[block.lines[index - 1]];
            if (!previous || block.kind !== "text")
              return (previous ? "\n" : "") + text;
            // Pieces of one printed line (split by an inline symbol)
            // join with a space, not a line break.
            const size = line.spans[0]?.size ?? 0;
            return (Math.abs(
              (line.spans[0]?.origin[1] ?? 0) -
                (previous.spans[0]?.origin[1] ?? 0),
            ) <
              size * 0.3
              ? " "
              : "\n") + text;
          })
          .join(""),
    ]),
  );
  const formulas = new Map([
    ...[...math.rendered]
      .filter(([, value]) => value.formulas)
      .map(([block, value]) => [block, value.formulas]),
    ...inline.formulas,
  ]);
  // Wrapped lines of the stem, or of one choice, read as one paragraph.
  for (const choice of new Set(math.blocks.map((block) => block.choice ?? null)))
    joinParagraphs(number, result.lines, [{
      blocks: new Map([[number, math.blocks.filter((block) => (block.choice ?? null) === choice)]]),
      text_overrides: text,
      formulas,
    }]);
  joinStatementNumbers(math.blocks, text, formulas);
  // A choice table's cells read as its cell blocks do ("H⁺", "H₂"), not
  // as raw characters; a cell typeset with formulas keeps its raw text.
  for (const table of math.blocks)
    for (const [row, column, cell] of table.cellBlocks ?? [])
      if (text.has(cell) && !formulas.get(cell)?.length)
        table.cells[row][column] = text.get(cell);
  const blocks = math.blocks.filter((block) => text.has(block));
  return { blocks, text, formulas };
}

// Figure titles and keys can claim loose blocks. Use page drawing paths here,
// not the region subset used for maths. The pattern cache is per region.
function readChoiceFigures({ number, page, mathsPaper, tried }, { board, drawings }, result, { blocks, text }) {
  // Numeric axes and plotted series of multiple-choice graphs (native chart),
  // after sketch graphs take back title lines the layout split from them.
  claimLetterOptions(number, blocks, text, result.lines, drawings.paths, page.evidence.images,
    { symbolLabels: Boolean(board?.symbolLabels) });
  claimSplitTitles(number, blocks, text, result.lines, drawings.paths, page.evidence.images,
    { symbolLabels: Boolean(board?.symbolLabels) });
  joinSides(number, blocks, text, result.lines, drawings.paths);
  let patterns = null; // of the page's bars, read once
  for (const block of [...blocks])
    if (["graph", "figure"].includes(block.kind) && blocks.includes(block)) {
      // Population pyramids (pyramid_reading), one chart each.
      if (claimPyramids(block, number, blocks, text, result.lines, drawings.paths)) continue;
      const chart = chartAmong(block, blocks, text, result.lines, drawings.paths, page.evidence.images,
        () => mcqChart(block, number, blocks, text, result.lines, drawings.paths, page.evidence.images,
          { symbolLabels: Boolean(board?.symbolLabels), patterns: (patterns ??= barPatterns(page.evidence)) }));
      // Two graphs in one figure: a chart each (block.charts, in order).
      if (Array.isArray(chart)) [block.chart] = block.charts = chart;
      else if (chart) block.chart = chart;
      // Flowcharts, food webs and cycles (flow_graph) in figures that are not charts.
      else if (block.kind === "figure") {
        const flow = mcqFlow(block, number, blocks, text, drawings.paths, page.evidence.images);
        if (flow) block.flow = flow;
        // Other drawings, in figures that are neither.
        else {
          const owned = blocks.filter((other) => other.owner === block);
          const others = blocks.filter((other) => other.kind === "text" && other.owner !== block);
          if (!readDrawing(block, number, owned, text, drawings.paths, new Set(), page.evidence.images, others, [], page.evidence, blocks.filter((other) => other.kind === "equation")))
            readGeometry(block, number, blocks, text, drawings.paths, new Set(), page.evidence.images, mathsPaper);
          countTried(tried, block);
        }
      }
    }
  shareKey(blocks);
}

// All regions contribute to capture, including those kept for later questions.
// Only a question ends the open stem and adds a question to its section.
function collectChoiceLayout({ number, layouts }, { board, headed }, region, reading, mcq) {
  const { stem, marker, box, labels, printedMarks, result } = region;
  const { blocks, text, formulas } = reading;
  const { questions, mcqSections } = mcq;
  layouts.push({
    blocks,
    lines: result.lines,
    text,
    formulas,
    excluded: [],
  });
  if (stem?.role) {
    if (stem.role === "options") {
      mcq.optionList = { page: number, blocks, choices: result.markers, labels };
      // Printed below the questions that share it, on their page.
      if (stem.below)
        for (const question of questions.filter((question) => question.page === number && !Object.keys(question.choices).length)) {
          Object.assign(question, { choices: result.markers, labels });
          question.shared.push(mcq.optionList);
        }
    }
    else if (stem.role === "picture") mcq.picture = { page: number, blocks };
    else mcq.introduction = { page: number, blocks };
    return;
  }
  if (stem) {
    if (blocks.length) stem.pages.push({ page: number, box: union(blocks.map((block) => block.box)), blocks });
    mcq.openStem = stem;
    return;
  }
  mcq.openStem = null;
  // In a multiple-completion section the key defines choices A–D.
  const section = mcqSections.at(-1),
    unlettered = !Object.keys(result.markers).length,
    keyed = unlettered && section?.key,
    listed = headed && unlettered ? mcq.optionList : null;
  const label = board ? board.label(marker.text) : marker.label ?? marker.text.trim();
  layouts.at(-1).question = label;
  section?.questions.push(label);
  questions.push({
    label,
    page: number,
    box,
    marker_box: [...marker.bbox],
    choices: keyed
      ? Object.fromEntries(section.key.choices.map(({ label, box: cell }) => [label, [null, cell]]))
      : listed?.choices ?? result.markers,
    blocks,
    ...(headed ? {
      labels: listed?.labels ?? labels,
      marks: printedMarks,
      shared: [mcq.picture, mcq.introduction, listed].filter(Boolean),
    } : {}),
  });
}

// Capture waits for *all* page layouts. Within a layout keep the block walk
// sequential: plainScripts consults the text assigned so far for footnotes.
async function captureLayouts(context, capture) {
  const { number, layouts, missing } = context;
  const { document, options, assets } = capture;
  const { drawnPaints, textGlyphs } = shownText(context);
  for (const layout of layouts) {
    for (const block of layout.blocks) {
      block.text = layout.text.get(block) ?? "";
      block.source_text = block.lines
        .map((id) => layout.lines[id]?.text ?? "")
        .join("\n");
      if (
        options.captureArtwork &&
        artworkKinds.includes(block.kind)
      ) {
        const started = performance.now();
        try {
          const { unmatchedText, ...asset } = await vectorAsset(
            document,
            number,
            block.box,
            {
              excludedPaints: [
                ...new Set([
                  ...layout.excluded,
                  ...(block.excluded_paints ?? []),
                  ...drawnPaints,
                ]),
              ],
              excludedGlyphs: textGlyphs,
            },
          );
          if (unmatchedText)
            missing.add(
              "Figure page " +
                number +
                ": " +
                unmatchedText +
                " extracted text glyphs were not found in its artwork and may appear twice",
            );
          assets.set(asset.path, asset);
          block.asset = { path: asset.path, media_type: asset.media_type };
        } catch (error) {
          missing.add(
            "Vector capture page " + number + ": " + error.message,
          );
        }
        capture.assetMs += performance.now() - started;
      }
      if (["text", "equation"].includes(block.kind)) finishTextBlock(context, layout, block);
    }
  }
}

// Every glyph is shown once: text that became a block, of any kind or
// owner, is left out of every figure captured on this page.
function shownText({ layouts, data }) {
  const shown = layouts.flatMap((layout) =>
    layout.blocks
      .filter((block) => !artworkKinds.includes(block.kind))
      .flatMap((block) => block.lines)
      .flatMap((id) => data.raw?.[id] ?? []),
  );
  // Text read from drawn outlines leaves by paint, not glyph origin.
  const drawnPaints = shown.flatMap((glyph) => glyph.paints ?? []);
  const textGlyphs = shown
    .filter((glyph) => !glyph.paints)
    // A glyph text cannot show (unmapped symbol fonts decode to control
    // or private-use codes) stays in the artwork until it is decoded.
    .filter(
      (glyph) => glyph.c.trim() && !/[\p{Cc}\p{Co}\uFFFD]/u.test(glyph.c),
    )
    .map((glyph) => [glyph.origin[0], glyph.origin[1]]);
  return { drawnPaints, textGlyphs };
}

// Keep formula ownership in sync with the part before it is snapshotted.
function finishTextBlock({ data, layouts, missing }, layout, block) {
  // Greek letters in notation are LaTeX commands (prose keeps them).
  // (With the raised and lowered figures no rule set: never left as Unicode.)
  const set = layout.formulas.get(block) ?? [],
    formulas = [...set, ...(block.kind === "text" ? plainScripts(block.text, block.lines.flatMap((id) => data.raw?.[id] ?? []), set, block.box,
      // (A raised figure that also opens a block on the page is a footnote's mark.)
      new Set(layouts.flatMap((other) => other.blocks).flatMap((other) => /^([¹²³⁴-⁹]+)\s*\S/u.exec(other.text ?? "")?.[1] ?? []))) : [])]
      .sort((a, b) => a.start - b.start).map((formula) => ({ ...formula, latex: greekLatex(formula.latex) }));
  if (
    formulas.some(
      (formula) => formula.bounds_evidence === "glyph_boxes",
    )
  ) {
    missing.add(
      "Some formula bounds use logical glyph boxes; exact ink bounds are unavailable",
    );
  }
  const sources = block.lines
    .filter((id) => layout.lines[id])
    .map((id) => [id, layout.lines[id]]);
  const captured = captureTypography(sources, block.text, formulas, {
    prose: block.kind === "text",
  });
  block.formulas = formulas;
  // The written snapshot reads its part's formulas: keep them the same.
  if (layout.formulas.has(block) || formulas.length) layout.formulas.set(block, formulas);
  block.source_style_evidence = captured.evidence;
  block.typography = captured.mappings;
  block.runs = textRuns(block.text, formulas, block.kind === "text");
}

// Shared material belongs to every question it names: its prose is a section
// of those questions, its figures, tables and equations head each of them.
function attachSharedStems(stems, questions, mcqSections) {
  for (const stem of stems) {
    const named = questions.filter(({ label }) => Number(label) >= stem.first && Number(label) <= stem.last);
    if (!named.length || !stem.pages.length) continue;
    const prose = (block) => ibMcq.sharedProse(block, stem.shift);
    const [{ page, box }, ...continued] = stem.pages;
    mcqSections.push({
      label: stem.label, title: null, page, box,
      continued: continued.map(({ page, box }) => ({ page, box })),
      // One line per paragraph; lines set solid are one paragraph.
      instruction: [stem.pages.flatMap(({ blocks }) => blocks.filter(prose).map((block, index, all) =>
        (!index ? "\n" : block.box[1] - all[index - 1].box[3] < 5 ? " " : "\n") +
        (block.formulas?.length ? block.source_text.replace(/\s*\n\s*/g, " ") : block.text).trim())).join("").trim()],
      questions: named.map(({ label }) => label),
    });
    const shared = stem.pages
      .map(({ page, blocks }) => ({ page, blocks: blocks.filter((block) => !prose(block)) }))
      .filter(({ blocks }) => blocks.length);
    if (shared.length) for (const question of named) question.shared = shared;
  }
}

// Only the final reading receives inferred marks. Each fallback checks
// existing marks before the next source of totals is considered.
function applyWrittenMarks(parts, { options, taskMark, written, missing, maxima, writtenBoard, markStatements, route, cover }) {
  if (options.unnumbered) {
    const root = parts.find((part) => !part.path);
    if (root && taskMark != null && parts.every((part) => part.marks == null)) root.marks = taskMark;
    if (root) missing.add("The paper prints no question number; its body was read as one question");
  }
  if (written.sections.some((section) => section.sources))
    missing.add("The text before question 1 is kept as the section Source material, without its layout and figures");
  // A question none of whose parts prints a mark takes its printed total.
  for (const [question, marks] of maxima) {
    const own = parts.filter((part) => String(part.question) === question);
    const root = own.find((part) => !part.path);
    if (root && own.every((part) => part.marks == null)) root.marks = marks;
  }
  // A question that announces parts whose headings were not all read may give
  // one label two questions' text and marks; the run says so.
  for (const root of writtenBoard ? parts.filter((part) => !part.path) : []) {
    const announced = writtenBoard.announcedParts(Object.values(root.pages).flat().map((block) => block.text).join(" "));
    if (parts.filter((part) => part.question === root.question && /^part-\d$/.test(part.path)).length < announced)
      missing.add(`Question ${root.question} is printed in parts that were not all told apart`);
  }
  // A question that prints no mark at all takes the last "Each question is
  // worth" statement before it.
  for (const root of markStatements.length ? parts.filter((part) => !part.path) : []) {
    const own = parts.filter((part) => part.question === root.question);
    const [page, box] = root.printed_at?.[0] ?? [];
    if (page == null || own.some((part) => part.marks != null)) continue;
    const statement = markStatements.filter((item) => item.page < page || (item.page === page && item.y < box[1])).at(-1);
    if (statement) root.marks = statement.marks;
  }
  // A Cambridge essay paper ("Answer one question", 8281 Paper 3) prints no
  // mark beside its questions: each takes the mark its cover states ("Your
  // essay will be marked out of 40", "Each question is marked out of 25", "All
  // questions in this paper carry 20 marks"), or an equal share of the total
  // ("Answer three questions in total", 75).
  const each = route.path === "cambridge/written" ? coverMarks(cover).each : null;
  if (options.named && each)
    // Marks printed under some of the questions only ("[Total: 40]" after the
    // answer lines of 0502 Section B) are the mark of each.
    for (const root of parts.filter((part) => !part.path)) {
      const own = parts.filter((part) => part.question === root.question);
      if (own.every((part) => part.marks == null) && parts.every((part) => part.marks == null || part.path || part.marks === each) && !written.alternatives.size && parts.some((part) => part.marks != null)) root.marks = each;
    }
  if (each && parts.every((part) => part.marks == null))
    for (const root of parts.filter((part) => !part.path)) {
      // "Either 1(a)", "Or 1(b)": each alternative is an answer with that mark.
      const alternatives = parts.filter((part) => part.question === root.question && written.alternatives.get(root.question)?.has(part.path));
      for (const part of alternatives.length ? alternatives : [root]) part.marks = each;
    }
}

function assignResponseKinds(parts, { written, choices, options, writtenBoard }) {
  const actualParts = [...written.parts.values()];
  for (let index = 0; index < parts.length; index++) {
    const part = parts[index];
    const descendants = parts.some(
      (other) =>
        other !== part &&
        other.question === part.question &&
        (!part.path || other.path.startsWith(part.path + "/")),
    );
    // An essay on a printed passage is written, whatever words the passage uses.
    // The tasks of a practical ("Task 1") are done at the computer.
    part.response_kind = choices.active || options.named || options.unnumbered && !writtenBoard
      ? descendants ? null : written.tasks ? "practical" : "written" : responseKind(actualParts[index], descendants);
  }
}

// Pieces of one printed stem row around an inline formula read as one line:
// "An oxygen nucleus," + "¹⁶₈O," + "is subjected to …".
function joinInlineRow(blocks, text, formulas) {
  const pieces = () =>
    blocks.filter((block) => text.has(block) && !block.choice && !block.owner);
  for (let changed = true; changed; ) {
    changed = false;
    for (const left of pieces()) {
      const size = left.box[3] - left.box[1];
      const right = pieces().find(
        (other) =>
          other !== left &&
          (formulas.has(left) || formulas.has(other)) &&
          other.box[0] >= left.box[2] - size * 0.2 &&
          other.box[0] - left.box[2] <= size * 0.6 &&
          Math.min(left.box[3], other.box[3]) - Math.max(left.box[1], other.box[1]) > size * 0.5,
      );
      if (!right) continue;
      mergeRight(blocks, text, formulas, left, right);
      changed = true;
      break;
    }
  }
}

// Join right into left with a space, keeping right's formulas at their text.
function mergeRight(blocks, text, formulas, left, right) {
  const before = text.get(left).trimEnd() + " ",
    value = text.get(right).trimStart(),
    shift = Array.from(before).length - (Array.from(text.get(right)).length - Array.from(value).length);
  text.set(left, before + value);
  const spans = [
    ...(formulas.get(left) ?? []),
    ...(formulas.get(right) ?? []).map((span) => ({ ...span, start: span.start + shift, end: span.end + shift })),
  ];
  if (spans.length) formulas.set(left, spans);
  left.lines = [...left.lines, ...right.lines];
  left.box = union([left.box, right.box]);
  blocks.splice(blocks.indexOf(right), 1);
  text.delete(right);
  formulas.delete(right);
}

// Numbered statements ("1", "2", … in a column at the margin) are one block
// with the statement printed beside each number: "1 Sample X is at …".
function joinStatementNumbers(blocks, text, formulas) {
  const free = (block) => text.has(block) && !block.choice && !block.owner,
    numbers = blocks.filter((block) => free(block) && block.kind === "text" && /^[1-9]$/.test(text.get(block).trim()));
  for (const left of numbers) {
    if (numbers.filter((other) => Math.abs(other.box[0] - left.box[0]) <= 2).length < 2) continue;
    const size = left.box[3] - left.box[1],
      right = blocks
        .filter(
          (other) =>
            other !== left && free(other) && !numbers.includes(other) &&
            other.box[0] >= left.box[2] && other.box[0] - left.box[2] <= size * 3 &&
            Math.min(left.box[3], other.box[3]) - Math.max(left.box[1], other.box[1]) > size * 0.5,
        )
        .sort((a, b) => a.box[0] - b.box[0])[0];
    if (right) mergeRight(blocks, text, formulas, left, right);
  }
}
