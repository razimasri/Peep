import { figureNumbers, renumberFigures } from "./exam-figures.js";
import { examParts, partPathName, partSelection } from "./exam-parts.js";
import { measureSpace } from "./exam-space.js";
import { appendTextFlow } from "./text-flow.js?v=choice-columns";
import { appendResponseRow, appendResponseParagraph, appendPartMarks } from "./response-flow.js";
import { appendBlockRuns, groupCodeParagraphs, markSecondReadings } from "./question-typography.js";
import { setPreviewFont } from "./preview-font.js";
import { appendFigureRow } from "./figure-flow.js";
import { compositionContext, planContent } from "./question-composition.js";
import { textWithSymbols } from "./unread-symbol.js";
import { choiceInTable, choiceIsComposed, compositeFigure, nativeTable } from "./question-layout.js";
import { singleRegion } from "./spatial.js";
import { chartObject, chartObjects, chartTitles, drawableChart, readSomething, renderChart } from "./native/chart.js";
import { flowGraphObject, flowGraphPicture } from "./native/flow-graph.js";
import { circuitObject, circuitPicture } from "./native/circuit.js";
import { enlivenCircuit, liveCircuitObject } from "./native/live-circuit.js";
import { logicObject, logicPicture } from "./native/logic.js";
import { enlivenLogic, liveLogicObject } from "./native/live-logic.js";
import { vennObject, vennPicture } from "./native/venn.js";
import { enlivenVenn, liveVennObject } from "./native/live-venn.js";
import { treeObject, treePicture } from "./native/tree.js";
import { enlivenTree, liveTreeObject } from "./native/live-tree.js";
import { moleculeObject, moleculePicture, withDrawnBonds } from "./native/molecule.js";
import { enlivenMolecule, liveMoleculeObject } from "./native/live-molecule.js";
import { electronObject, electronPicture } from "./native/electrons.js";
import { enlivenElectrons, liveElectronObject } from "./native/live-electrons.js";
import { opticsObject, opticsPicture } from "./native/optics.js";
import { fieldObject, fieldPicture } from "./native/fields.js";
import { waveObject, wavePicture } from "./native/waves.js";
import { pieObject, piePicture } from "./native/pie.js";
import { panelsObject, panelsPicture } from "./native/panels.js";
import { chromatogramObject, chromatogramPicture } from "./native/chromatogram.js";
import { particlesObject, particlesPicture } from "./native/particles.js";
import { stemLeafObject, stemLeafPicture } from "./native/stem-leaf.js";
import { forcesObject, forcesPicture } from "./native/forces.js";
import { geometryObject, geometryPicture } from "./native/geometry.js";
import { pedigreeObject, pedigreePicture } from "./native/pedigree.js";
import { enlivenPedigree, livePedigreeObject } from "./native/live-pedigree.js";
import { enlivenFlowGraph, liveFlowGraphObject } from "./native/live-flow-graph.js";
import { nativeRejected, nativeTypeTags, nativeVerdictPhrase } from "./native/type-tag.js";
import { developerMode } from "./development-engine.js";
import { button, element } from "./ui.js";

export function createQuestionRenderer(host) {
  const { $, preview, applyPreviewFont, readReading, savedQuestionId } = host;
  let focusedPart = "";
  const safeImages = new Set(["image/svg+xml", "image/png", "image/jpeg", "image/webp", "image/gif"]);
  // Human hints in the Human view: placed hints by block id, shown beside it.
  let humanNotes = new Map();
  const hintLine = hint => (hint.status === "applied" ? "Applied: " : "Human says: ") + hint.note;
  function humanSummary(chosen, hints) {
    const box = element("details", "", "human-corrections");
    box.open = true;
    const count = status => hints.filter(hint => hint.status === status).length;
    box.append(element("summary", `Human corrections over Peep's extraction: ${count("applied")} applied, ${count("shown")} shown beside their blocks, ${count("unplaced")} not placed`));
    if (chosen.stale) box.append(element("p", "Corrected on an older extraction", "human-note"));
    const unplaced = hints.filter(hint => hint.status === "unplaced");
    if (unplaced.length) {
      const list = element("ul");
      list.append(...unplaced.map(hint => element("li", hintLine(hint))));
      box.append(element("p", "Not placed on a block:"), list);
    }
    if (chosen.older?.length) box.append(element("p", "Older corrections on an earlier extraction (not applied): " +
      chosen.older.map(item => "#" + item.id + " " + (item.created ?? "")).join(", ")));
    const raw = element("details");
    raw.append(element("summary", "Raw report"), element("pre", chosen.report ?? ""));
    box.append(raw);
    return box;
  }
  // Paper | Native (schema/native-formats.md §8.3), offered on every question
  // with a table or figure. Paper is the printed look: figure pictures, and
  // tables as their printed region. Native draws charts and complete flow graphs
  // from their native objects and rebuilds tables; any other figure keeps its
  // picture with a "Not read yet" note. A partial chart (D10) is drawn with only
  // its read parts, never over the picture, under a dismissible warning that
  // also prints; a sketch graph whose lines were all read counts as fully read
  // although stored partial (drawableChart in native/chart.js). A partial chart
  // too incomplete to draw keeps its picture and note.
  // Live (D11 level 3) is Native with each chart built as a working chart
  // (native/live-chart.js, Observable Plot, loaded when first needed) and each
  // complete flow graph's arrows, or circuit's wires, made selectable
  // (native/live-flow-graph.js, native/live-circuit.js); every other figure and
  // table is shown as in Native. It is offered only on a question with a chart,
  // flow graph or circuit Live can build.
  const VIEW_KEY = "peep.questionView";
  let nativeView = "paper";
  try { const stored = localStorage.getItem(VIEW_KEY); if (["native", "live"].includes(stored)) nativeView = stored; } catch {}
  // Native and Live both show native objects; flags and checks record "native".
  const nativeOn = () => nativeView !== "paper";
  // A render is stale once the preview has moved on. The debugger's saved content
  // passes no sequence: it lives beside the preview and checks its own session.
  const stale = (sequence) => sequence != null && sequence !== host.renderSequence;
  // The Native style sheet (D6): Paper evokes the exam paper; the others are
  // accommodations in native/sheets.css that change presentation only. A view
  // preference kept in the browser and set on the root element.
  const SHEET_KEY = "peep.nativeSheet";
  const NATIVE_SHEETS = [["paper", "Paper style"], ["large-print", "Large print"], ["high-contrast", "High contrast"],
    ["blueprint", "Blueprint (test)"], ["dark", "Dark (test)"], ["whiteboard", "Whiteboard (test)"], ["minimal", "No grid (test)"]];
  let nativeSheet = "paper";
  try {
    const stored = localStorage.getItem(SHEET_KEY);
    if (NATIVE_SHEETS.some(([value]) => value === stored)) nativeSheet = stored;
  } catch {}
  function applyNativeSheet() {
    if (nativeSheet === "paper") delete document.documentElement.dataset.nativeSheet;
    else document.documentElement.dataset.nativeSheet = nativeSheet;
  }
  applyNativeSheet();
  // Native objects read the sheet when drawn. These redraw the preview's in
  // place when it changes, so selection, filters and scroll stay.
  let nativeRedraws = [];
  // The warning over a partial chart's drawing or table (D10). Dismissing hides
  // it on screen for this figure only; it still prints (desk.css).
  function partialWarning(text) {
    const note = element("div", "", "native-partial-note");
    note.append(element("span", text));
    const dismiss = button("✕", () => note.classList.add("dismissed"));
    dismiss.setAttribute("aria-label", "Dismiss this warning");
    note.append(dismiss);
    return note;
  }
  // A figure printing two graphs has a chart for each: each is drawn, in
  // order, or the figure keeps its picture when any one cannot be.
  function appendNativeChart(block, parent, blocks) {
    const objects = chartObjects(block);
    if (!objects.length || objects.some(object => !drawableChart(object) && !readSomething(object))) return false;
    const drawn = objects.map(object => {
      const titles = chartTitles(block, blocks, object);
      return { object, titles, svg: renderChart(object, { titles }) };
    });
    if (drawn.some(({ svg }) => !svg)) return false;
    for (const chart of drawn) {
      const figure = element("figure");
      figure.append(chart.svg);
      if (!drawableChart(chart.object)) {
        figure.classList.add("native-partial");
        figure.prepend(partialWarning("Some marks on this graph were not read — compare with Paper view."));
      }
      parent.append(figure);
      const live = () => {
        if (nativeView !== "live") return;
        import("./native/live-chart.js").then(({ renderLiveChart }) => renderLiveChart(chart.object)).then(next => {
          if (next && chart.svg.isConnected) { chart.svg.replaceWith(next); chart.svg = next; }
        }).catch(error => console.warn("Live chart unavailable; showing the Native drawing.", error));
      };
      live();
      nativeRedraws.push(() => {
        const next = renderChart(chart.object, { titles: chart.titles });
        if (next) { chart.svg.replaceWith(next); chart.svg = next; live(); }
      });
    }
    applyPreviewFont();
    return true;
  }
  // What Native draws as a picture: [its object in a block, the drawing, whether
  // Live can work it, and how].
  const DRAWINGS = [
    [flowGraphObject, flowGraphPicture, liveFlowGraphObject, enlivenFlowGraph],
    [vennObject, vennPicture, liveVennObject, enlivenVenn],
    [treeObject, treePicture, liveTreeObject, enlivenTree],
    [electronObject, electronPicture, liveElectronObject, enlivenElectrons],
    [pedigreeObject, pedigreePicture, livePedigreeObject, enlivenPedigree],
    [opticsObject, opticsPicture, () => null], // Native only: Live shows this drawing
    [fieldObject, fieldPicture, () => null], // no Live view yet
    [waveObject, wavePicture, () => null], // no Live view yet
    [pieObject, piePicture, () => null], // no Live view yet
    [panelsObject, panelsPicture, () => null], // no Live view yet
    [chromatogramObject, chromatogramPicture, () => null], // no Live view yet
    [particlesObject, particlesPicture, () => null], // no Live view yet
    [stemLeafObject, stemLeafPicture, () => null], // no Live view yet
    [forcesObject, forcesPicture, () => null], // no Live view yet
    [geometryObject, geometryPicture, () => null], // no Live view yet
    [moleculeObject, moleculePicture, liveMoleculeObject, enlivenMolecule],
    [logicObject, logicPicture, liveLogicObject, enlivenLogic],
    [circuitObject, circuitPicture, liveCircuitObject, enlivenCircuit],
  ];
  // The drawing of a complete flow graph, circuit, Venn diagram, tree, displayed formula,
  // electron diagram, pedigree, ray diagram, field diagram, wave diagram, pie chart, stem-and-leaf diagram, particle diagram, text box, chromatogram, force diagram or geometry figure: its object,
  // and its picture for the current sheet; or null.
  function nativeDrawing(block) {
    for (const [find, picture, live, enliven] of DRAWINGS) {
      const object = find(block);
      if (object) return { object, flow: find === flowGraphObject, picture: () => picture(object, block.regions[0].box), live: Boolean(live(block)), enliven };
    }
    return null;
  }
  // Text a flow graph or circuit links but its figure does not own (text inside a
  // box or a meter that layout left as question text): Native draws it in place.
  function boxText(block, blocks) {
    const owned = new Set((block.components ?? []).map(c => c.block_id)), drawing = nativeDrawing(block);
    return (drawing?.object.links ?? [])
      .filter(link => (drawing.flow ? link.role === "node_text" : link.role !== "response") && !owned.has(link.block_id) && blocks.get(link.block_id)?.regions?.length === 1)
      .map(link => link.block_id);
  }
  // A complete flow graph or circuit: its lines and symbols drawn from the
  // object, its own labels and box text composited over them as in Paper.
  function appendNativeDrawing(block, parent, context, sequence) {
    const drawn = nativeDrawing(block);
    if (!drawn) return false;
    const { object } = drawn, url = drawn.picture();
    const boxed = boxText(block, context.blocks).map(id => ({ kind: "label", block_id: id, region: context.blocks.get(id).regions[0] }));
    const composed = boxed.length ? { ...block, components: [...(block.components ?? []), ...boxed] } : block;
    const compose = (figure, blocks) => compositeFigure(figure, parent, blocks, () => Promise.resolve(url), () => !stale(sequence), true) &&
      parent.lastElementChild?.querySelector("svg");
    if (!(["molecule", "reaction"].includes(object.format) ? withDrawnBonds(composed, context.blocks, compose) : compose(composed, context.blocks))) return false;
    // The compositor's figure is the last appended; its artwork is the picture.
    // As for charts, the sheet sizes the whole drawing, labels included
    // (--paper-px-per-pt, page points wide), and inks its labels.
    const drawing = parent.lastElementChild?.querySelector("svg"), artwork = drawing?.querySelector(":scope > image");
    if (drawing) {
      drawing.style.maxWidth = `calc(${drawing.viewBox.baseVal.width}px * var(--paper-px-per-pt))`;
      drawing.style.color = "var(--paper-ink)";
      drawing.classList.add("native-flow-drawing");
    }
    if (artwork) nativeRedraws.push(() => artwork.setAttribute("href", drawn.picture()));
    if (nativeView === "live" && drawn.live) drawn.enliven(parent.lastElementChild, object, block.regions[0].box, id => {
      const label = context.blocks.get(id);
      return label?.printed ?? (label?.runs ?? []).map(run => run.text ?? run.latex ?? "").join("");
    });
    return true;
  }
  const hasViews = block => Boolean(block.table || block.asset || chartObject(block) || nativeDrawing(block) ||
    ["figure", "graph", "table"].includes(block.kind));
  function hasPaperAndNative(parts) {
    return (parts ?? []).some(part => (part.blocks ?? []).some(hasViews) ||
      (part.choices ?? []).some(choice => (choice.blocks ?? []).some(hasViews)) ||
      hasPaperAndNative(part.parts));
  }
  // A partial table is drawn under the D10 warning, with or without recorded
  // reasons: no check confirmed it is the whole printed table. Paper view's
  // stand-in table (no page picture to compare with) has none.
  const partialTable = block => (block.native ?? []).some(item => item.format === "table" && item.completeness === "partial");
  function appendTable(block, parent) {
    const wrap = element("div", "", "table-scroll question-table");
    wrap.append(nativeTable(block.table));
    let shown = wrap;
    if (nativeOn() && partialTable(block)) {
      shown = element("figure", "", "native-partial native-partial-table");
      shown.append(partialWarning("This table may not match the paper — compare with Paper view."), wrap);
    }
    parent.append(shown);
    return shown;
  }
  // A table in Paper: its printed region, drawn from the page of the original
  // (page-picture.js), sharp at any zoom. The rebuilt table stands in when that
  // cannot be drawn.
  function appendPaperTable(block, parent, sequence) {
    const region = singleRegion(block), bank = host.saved;
    const source = region && host.documents.find(doc => doc.id === region.document);
    if (!source?.path || !bank?.files) return false;
    const figure = element("figure", "", "paper-table");
    figure.append(element("figcaption", "Loading table…", "muted"));
    parent.append(figure);
    const width = (region.box[2] - region.box[0]) * 4 / 3;
    import("./page-picture.js")
      .then(({ regionPicture }) => regionPicture(source.sha256, () => bank.files.repositoryFile(source.path), region.page, region.box, width))
      .then(picture => {
        if (stale(sequence) || !figure.isConnected) return;
        picture.setAttribute("role", "img");
        picture.setAttribute("aria-label", "Table as printed. Choose Native to read it as text.");
        picture.style.cssText = `display:block;width:100%;max-width:${width}px;height:auto`;
        figure.replaceChildren(picture);
      })
      .catch((error) => {
        if (stale(sequence) || !figure.isConnected) return;
        const table = appendTable(block, element("div"));
        figure.replaceWith(table);
        if (error.name === "OriginalMissing") table.after(element("p", "Shown as Peep read it: the original isn’t included in this library.", "muted"));
      });
    return true;
  }
  function notReadYet() {
    const note = element("p", "Not read yet", "native-pending");
    note.title = "Peep has not read this figure into a native drawing yet, so the printed picture is shown.";
    return note;
  }
  function setNativeView(value) {
    nativeView = value;
    try { localStorage.setItem(VIEW_KEY, value); } catch {}
    if (host.questionDetail?.question) void preview(host.questionDetail.question);
  }
  // Printing partial charts and tables (D10). Peep has no Print action of its
  // own, so Ctrl+P / ⌘P asks first when any shown chart or table is partial. The
  // browser's own Print menu cannot be held from beforeprint, so each warning
  // also prints, dismissed or not (desk.css, @media print).
  document.addEventListener("keydown", event => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key?.toLowerCase() !== "p") return;
    const dialog = $("print-partial-dialog");
    const shown = [...document.querySelectorAll("figure.native-partial")].filter(figure => figure.getClientRects().length);
    const tables = shown.filter(figure => figure.classList.contains("native-partial-table")).length, graphs = shown.length - tables;
    if (!shown.length || dialog.open) return;
    event.preventDefault();
    const count = (n, noun) => n ? `${n} ${noun}${n === 1 ? "" : "s"}` : "";
    const items = [count(graphs, "graph"), count(tables, "table")].filter(Boolean).join(" and ");
    const noun = !tables ? "graphs" : !graphs ? "tables" : "figures";
    $("print-partial-title").textContent = `Print incomplete ${noun}?`;
    $("print-partial-text").textContent = `${items} on this page ${shown.length === 1 ? "is" : "are"}` +
      ` incomplete in ${nativeView === "live" ? "Live" : "Native"} view: some ${tables ? "parts" : "marks"} were not read. Each prints with a warning. Paper view prints the ${noun} as on the paper.`;
    dialog.showModal();
  });
  $("print-partial-anyway").onclick = () => { $("print-partial-dialog").close(); window.print(); };
  $("print-partial-paper").onclick = () => { $("print-partial-dialog").close(); setNativeView("paper"); };
  // A chart Live can build: any chart but a number line or measurable content,
  // with the drawing Native would show (Live replaces that drawing).
  const liveChart = block => chartObjects(block).some(object => object.value?.kind !== "number_line" && !object.value?.measurable && !(object.value?.axes ?? []).some(axis => axis.side === "right" || axis.break) && !(object.value?.series ?? []).some(series => series.kind === "area") &&
    (drawableChart(object) || readSomething(object)));
  const liveFigure = block => liveChart(block) || Boolean(nativeDrawing(block)?.live);
  function hasLiveFigure(parts) {
    return (parts ?? []).some(part => (part.blocks ?? []).some(liveFigure) ||
      (part.choices ?? []).some(choice => (choice.blocks ?? []).some(liveFigure)) || hasLiveFigure(part.parts));
  }
  function renderViewSwitch(detail) {
    const bar = $("question-view");
    bar.hidden = !hasPaperAndNative(detail.parts);
    const live = hasLiveFigure(detail.parts);
    const views = [["paper", "Paper"], ["native", "Native"], ...(live ? [["live", "Live"]] : [])];
    bar.replaceChildren(...views.map(([value, name]) => {
      const choice = button(name, () => setNativeView(value));
      // Without a chart or flow graph to build, Live shows as Native.
      choice.setAttribute("aria-pressed", String(nativeView === value || (value === "native" && nativeView === "live" && !live)));
      if (value === "live") choice.title = "Charts as working charts: hover or use the arrow keys to read values. Flowcharts and food webs: select a box or name to follow its arrows. Circuits: select a component to follow its wires. Logic circuits: switch the inputs between 0 and 1. Venn diagrams: select a region or a set. Probability trees: select an outcome to follow its path. Displayed formulae: select an atom to see its bonds. Electron diagrams: select an atom to count its electrons. Pedigrees: select a person to see parents, partner and children. Other figures as in Native.";
      return choice;
    }));
    // The sheet changes only Native drawings, so it is offered in Native and Live.
    if (!nativeOn()) return;
    const sheet = element("select");
    sheet.setAttribute("aria-label", "Native style sheet");
    sheet.title = "How Native drawings look. Values, scale and positions stay as printed.";
    sheet.append(...NATIVE_SHEETS.map(([value, name]) => new Option(name, value, false, value === nativeSheet)));
    sheet.addEventListener("change", () => {
      nativeSheet = sheet.value;
      try { localStorage.setItem(SHEET_KEY, nativeSheet); } catch {}
      applyNativeSheet();
      for (const redraw of nativeRedraws) redraw();
      applyPreviewFont();
    });
    bar.append(sheet);
  }
  function addBlocks(blocks, parent, image, sequence, context) {
    if (!context.exam && humanNotes.size && !context.splitForHints && blocks.some(block => humanNotes.has(block.id))) {
      const inner = { ...context, splitForHints: true };
      let run = [];
      const flush = () => { if (run.length) addBlocks(run, parent, image, sequence, inner); run = []; };
      for (const block of blocks) {
        if (!humanNotes.has(block.id)) { run.push(block); continue; }
        flush();
        const wrap = element("div", "", "human-block" + (block.excluded_by_human ? " human-excluded" : ""));
        const body = element("div");
        if (!context.hidden.has(block.id)) addBlocks([block], body, image, sequence, inner);
        const notes = element("div", "", "human-note");
        notes.append(...humanNotes.get(block.id).map(hint => element("p", hintLine(hint))));
        wrap.append(body, notes);
        parent.append(wrap);
      }
      flush();
      return;
    }
    const plan = planContent(blocks, context);
    const responseReference = plan.reference;
    blocks = plan.items;
    for (let index = 0; index < blocks.length; index++) {
      const block = blocks[index];
      if (block.kind === "figure_row") { appendFigureRow(block, parent, (item, cell) => addBlocks([item], cell, image, sequence, context)); continue; }
      if (block.kind === "response_row") { appendResponseRow(block, parent, responseReference); continue; }
      if (block.kind === "response_paragraph") { appendResponseParagraph(block, parent); continue; }
      if (context.hidden.has(block.id)) continue;
      // Developer mode names the native type assigned to each figure, table or
      // graph, so its assignment can be checked at a glance (not printed or copied).
      // A person's verdict on that type follows it (Peep's reading of the revision
      // corrected, and the Human reading). One that rejects the native reading
      // (not that kind of object, another type, read wrongly) has Native show
      // the block's picture instead, and the tag says so.
      const verdict = context.exam ? null : block.native_verdict, rejected = nativeRejected(verdict);
      const tags = developerMode && !context.exam ? nativeTypeTags(block).map(tag =>
        element("p", tag + (verdict ? " · " + nativeVerdictPhrase(verdict) : ""), "native-type-tag")) : [];
      parent.append(...tags);
      const fellBack = outcome => { if (nativeOn()) for (const tag of tags) tag.textContent += " — " + outcome; };
      if (rejected && !block.table) fellBack(block.asset ? "showing the picture" : "no picture to show");
      if (!context.exam && nativeOn() && !block.table && !rejected && (appendNativeChart(block, parent, context.blocks) ||
        appendNativeDrawing(block, parent, context, sequence))) continue;
      const pending = !context.exam && nativeOn() && !block.table && !rejected;
      if (!block.table && compositeFigure(block, parent, context.blocks, image, () => !stale(sequence))) {
        if (pending) parent.append(notReadYet());
        continue;
      }
      if (["text", "equation"].includes(block.kind) && !block.asset && !block.table && block.runs.length) {
        const text = [block];
        while (index + 1 < blocks.length) {
          const next = blocks[index + 1];
          if (context.hidden.has(next.id) || !["text", "equation"].includes(next.kind) || next.asset || next.table || !next.runs.length) break;
          text.push(next); index++;
        }
        appendTextFlow(text, parent, blocks.filter(b => !context.hidden.has(b.id) && ["text", "equation"].includes(b.kind)));
        continue;
      }
      if (!block.table && block.runs.length) {
        const paragraph = element("p");
        appendBlockRuns(paragraph, block, {inline:block.kind !== 'equation'});
        parent.append(paragraph);
      }
      if (block.table) {
        // A rejected table falls back on its printed region, as Paper draws it.
        const printed = (!nativeOn() || rejected) && appendPaperTable(block, parent, sequence);
        if (!printed) appendTable(block, parent);
        if (rejected) fellBack(printed ? "showing the printed table" : "no picture to fall back on, so the table is still drawn");
      }
      if (!block.table && block.asset && safeImages.has(block.asset.media_type)) {
        const figure = element("figure");
        const fallback = element("figcaption", "Loading figure…");
        figure.append(fallback);
        parent.append(figure);
        void image(block.asset).then((url) => {
          if (stale(sequence)) return;
          if (!url) { fallback.textContent = "Figure unavailable. See the original PDF."; return; }
          const img = element("img");
          img.alt = "Figure from the question paper";
          img.onerror = () => { fallback.textContent = "Figure unavailable. See the original PDF."; figure.replaceChildren(fallback); };
          img.src = url;
          figure.replaceChildren(img);
        }).catch(() => { fallback.textContent = "Figure unavailable. See the original PDF."; });
        if (pending) parent.append(notReadYet());
      } else if (!block.runs.length && !block.table && ["figure", "graph", "table", "matching", "equation"].includes(block.kind)) {
        parent.append(element("p", "See the original PDF for this item.", "muted"));
      }
    }
  }

  function renderParts(parts, parent, image, sequence, context, trail = "") {
    if (!context) {
      context = compositionContext(parts, safeImages);
      // In Native, box text is drawn in its flow graph or circuit, not as question text.
      if (nativeOn())
        for (const block of context.blocks.values())
          if (!nativeRejected(block.native_verdict)) for (const id of boxText(block, context.blocks)) context.hidden.add(id);
    }
    for (const [index, part] of parts.entries()) {
      const section = element("section", "", "question-part");
      const key = `${trail}/${index}`;
      section.dataset.partKey = key;
      if (part.path) {
        const label = (part.label || part.path.split("/").at(-1)).replace(/^\(|\)$/g, "");
        // A printed "Part 1" of a question heads its own labelled parts.
        const division = /(?:^|\/)part-(?:\d+|[a-z])$/.test(part.path);
        section.append(element("span", division ? label : `(${label})`, division ? "part-heading" : "part-label"));
        if (!division) section.classList.add("labelled-part");
      }
      addBlocks(part.blocks, section, image, sequence, context);
      const visibleChoices = part.choices.filter(choice => !choiceIsComposed(choice, context.hidden) && !choiceInTable(choice,
        part.blocks.filter(block => !context.hidden.has(block.id))));
      // Web UI only (not exports or an exam builder): a multiple-completion
      // question prints no choice text; its section's
      // response key is the choice table, drawn where the choices would be.
      const keyed = !context.exam && visibleChoices.length && visibleChoices.every(choice => !choice.blocks.length) &&
        visibleChoices.every(choice => sectionKey.some(([label]) => label === choice.label.trim()));
      if (keyed) {
        section.append(keyTable(sectionKey.filter(([label]) => visibleChoices.some(choice => choice.label.trim() === label))));
      } else if (visibleChoices.length) {
        const choices = element("ul", "", "choice-list");
        for (const choice of visibleChoices) {
          const item = element("li");
          const content = element("div");
          // Remove separate printed markers before text-flow joins source rows.
          // Geometry may sort the marker after its answer rather than before it.
          const blocks = choice.blocks.filter(block => !(choice.blocks.length > 1 &&
            block.kind === "text" && block.runs.every(run => !run.latex) &&
            block.runs.map(run => run.text || "").join("").trim() === choice.label.trim()));
          addBlocks(blocks, content, image, sequence, context);
          item.append(element("strong", choice.label, "choice-label"), content);
          choices.append(item);
        }
        section.append(choices);
      }
      renderParts(part.parts, section, image, sequence, context, key);
      if (part.marks != null) appendPartMarks(section, part.marks);
      parent.append(section);
    }
  }

  let showExamParts;
  let requestedItem;
  function renderPartControls(parts) {
    const nav = $("question-parts");
    nav.replaceChildren();
    const controls = [];
    const pick = $("exam-pick");
    const paths = new Map();
    let keys = [];
    const related = (a, b) => a === b || a.startsWith(b + "/") || b.startsWith(a + "/");
    const selection = values => partSelection(parts, values.map(key => paths.get(key)).filter(Boolean));
    const selectParts = values => {
      keys = [...paths.keys()].filter(key => values.includes(key));
      focusedPart = keys.length === 1 ? keys[0] : "";
      for (const [control, value] of controls) control.setAttribute("aria-pressed", String(keys.length ? keys.includes(value) : !paths.has(value)));
      for (const group of nav.querySelectorAll(".part-control-group")) {
        const value = group.dataset.partKey;
        group.dataset.associated = String(keys.some(key => related(key, value)));
        group.dataset.selected = String(keys.includes(value));
      }
      for (const section of $("question-content").querySelectorAll("[data-part-key]")) {
        const value = section.dataset.partKey;
        section.hidden = keys.length > 0 && !keys.some(key => related(key, value));
        section.toggleAttribute("data-context-only", keys.some(key => key.startsWith(value + "/")));
      }
      host.exam.choose(selection(keys));
    };
    const addControl = (label, key, parent, title) => {
      const control = button(label, event => {
        if (!paths.has(key)) return selectParts([]);
        if (pick.getAttribute("aria-pressed") !== "true" && !event.ctrlKey && !event.metaKey) return selectParts([key]);
        const next = keys.filter(other => !related(other, key));
        if (!keys.includes(key)) next.push(key);
        selectParts(next);
      });
      control.draggable = true;
      control.ondragstart = event => host.exam.drag(event, selection(keys.includes(key) ? keys : [key]));
      control.setAttribute("aria-label", title);
      control.setAttribute("aria-controls", "question-content");
      controls.push([control, key]);
      parent.append(control);
    };
    const title = $("question-title");
    const titleText = title.textContent;
    const titleControl = button(titleText, () => selectParts([]));
    titleControl.className = "question-title-control";
    titleControl.setAttribute("aria-controls", "question-content");
    titleControl.setAttribute("aria-label", `${titleText}: show whole question`);
    title.replaceChildren(titleControl);
    const addParts = (items, parent, trail = "", nested = false) => {
      for (const [index, part] of items.entries()) {
        const key = `${trail}/${index}`;
        if (!part.path && !part.label) { addParts(part.parts, parent, key, nested); continue; }
        const group = element("span", "", "part-control-group");
        const partLabel = partPathName(part.path || part.label);
        const localLabel = partLabel.split("/").at(-1);
        group.dataset.partKey = key;
        if (part.path) paths.set(key, part.path);
        addControl(nested ? partLabel : localLabel, key, group, `Focus part ${partLabel}`);
        addParts(part.parts, group, key, true);
        parent.append(group);
      }
    };
    addParts(parts, nav);
    nav.hidden = controls.length === 1;
    pick.hidden = paths.size < 2;
    pick.setAttribute("aria-pressed", "false");
    pick.onclick = () => pick.setAttribute("aria-pressed", String(pick.getAttribute("aria-pressed") !== "true"));
    showExamParts = item => {
      const values = [...paths.keys()].filter(key => item.paths.includes(paths.get(key)));
      pick.setAttribute("aria-pressed", String(values.length > 1));
      selectParts(values);
      $("question-preview").scrollTop = 0;
      if (values.length !== item.paths.length) $("exam-selection").textContent = "Selected parts unavailable in this reading.";
    };
    if (requestedItem?.question.key === host.selected) showExamParts(requestedItem);
    else selectParts([focusedPart]);
    requestedItem = null;
  }

  // The previewed question's section response key: [letter, statement] rows.
  let sectionKey = [];

  // A response key drawn as the paper prints it: letters over their statements.
  function keyTable(rows) {
    const table = element("table", "", "section-key"), head = table.insertRow(), body = table.insertRow();
    for (const [label, value] of rows) {
      head.append(element("th", label));
      body.insertCell().textContent = value;
    }
    return table;
  }

  // A section instruction; a run of "A<tab>statement" lines is the printed
  // response key.
  function sectionInstruction(target, text) {
    target.replaceChildren();
    sectionKey = [];
    const rows = [];
    const flush = () => {
      if (!rows.length) return;
      target.append(keyTable(rows));
      sectionKey = [...sectionKey, ...rows];
      rows.length = 0;
    };
    for (const line of text.split("\n")) {
      const key = line.match(/^\s*([A-Z])\t(.+)$/);
      if (key) { rows.push([key[1], key[2].trim()]); continue; }
      flush();
      if (line.trim()) target.append(element("p", line.trim()));
    }
    flush();
  }

  // `number`: the question's place in the exam, which its figures are named after.
  async function renderExamItem(item, target, scheme, signal, number) {
    const bank = host.saved;
    const question = { ...item.question, revision: await bank.examRevision(item) };
    if (question?.revision == null) throw new Error("Question unavailable in this library.");
    const versions = await bank.interpretations(question.revision).catch(() => []);
    if (signal.aborted) return;
    const pinned = item.revision != null && item.revision === question.revision;
    const choices = item.revision == null ? versions : versions.filter(version => version.revision === question.revision);
    const chosen = choices.find(version => version.kind === item.reading) ?? choices[0];
    const { detail } = await readReading(bank, question, chosen);
    if (signal.aborted) return;
    if (item.revision != null && !pinned) target.append(element("p",
      "This question has been updated since the exam was saved. Showing the current version.", "muted"));
    // Before the unselected parts go: their positions bound the answer spaces.
    measureSpace(detail.parts);
    detail.parts = examParts(detail.parts, item.paths);
    if (item.paths.length) detail.answers = (detail.answers ?? []).filter(answer =>
      item.paths.some(path => answer.part === path || answer.part?.startsWith(path + "/")));
    const renumber = () => {
      const left = renumberFigures(target, figureNumbers(detail.parts, number));
      if (left.length) target.dataset.figures = left.join(", ");
    };
    if (scheme) {
      appendAnswers(detail, target);
      renumber();
      if (!detail.answers?.length) target.append(element("p", "No extracted answer is linked to this question.", "muted"));
      return;
    }
    if (!detail.parts.length) throw new Error("No question content is recorded for this revision.");
    if (question.section?.instruction) {
      target.append(element("p", question.section.instruction, "question-section-instruction"));
    }
    const content = element("div", "", "question-content");
    target.append(content);
    const context = compositionContext(detail.parts, safeImages);
    context.exam = true;
    renderParts(detail.parts, content, async ({ path, media_type }) => {
      const file = await bank.files.repositoryFile(path);
      if (!file || signal.aborted) return null;
      const url = URL.createObjectURL(new Blob([file], { type: media_type }));
      signal.addEventListener("abort", () => URL.revokeObjectURL(url), { once: true });
      return url;
    }, null, context);
    (function mark(parts, trail) {
      for (const [index, part] of parts.entries()) {
        if (part.space) content.querySelector(`[data-part-key="${trail}/${index}"]`).dataset.space = JSON.stringify(part.space);
        mark(part.parts, `${trail}/${index}`);
      }
    })(detail.parts, "");
    renumber();
    groupCodeParagraphs(content);
    setPreviewFont(content, host.previewFontSelection);
    if (detail.second?.laid.size) {
      const checks = await bank.questionChecks(savedQuestionId(question)).catch(() => []);
      markSecondReadings(content, checks.some(check => check.revision === (chosen?.revision ?? question.revision)));
    }
  }

  function appendAnswers(detail, panel) {
    const answers = detail.answers ?? [];
    // One column for the mark codes of all the parts, as wide as the longest.
    const letters = Math.min(8, Math.max(3, ...answers.flatMap(({ points = [] }) => points.map(point => point.allocation_text.length))));
    for (const answer of answers) {
      const section = element("section", "", "answer-entry");
      section.style.setProperty("--code", letters);
      if (answer.part) section.append(element("h3", partPathName(answer.part)));
      if (answer.points) appendPoints(answer, section);
      else for (const side of ["text", "guidance"]) {
        if (!answer[side]) continue;
        const paragraph = element("p");
        paragraph.append(textWithSymbols(answer[side], answer.symbols?.[side === "text" ? "answer" : side]));
        section.append(paragraph);
      }
      if (answer.marks != null) section.append(element("p", `${answer.marks} ${answer.marks === 1 ? "mark" : "marks"}`, "muted"));
      if (answer.review === "proposed") section.append(element("p", "Proposed answer link", "muted"));
      panel.append(section);
    }
  }

  // Each printed mark with the answer that earns it, formulas typeset, and the examiner's guidance under it.
  function appendPoints({ points, alternatives, marks }, section) {
    // No column without codes, nor for one mark that is the whole of the answer's: it is said below.
    const coded = points.some(point => point.allocation_text) && !(points.length === 1 && points[0].allocation_text.replace(/[[\]()]/g, "") === String(marks));
    for (const [at, point] of points.entries()) {
      for (const heading of alternatives.slice(points[at - 1]?.alternative ?? 0, point.alternative ?? 0)) section.append(element("h4", heading));
      const host = coded ? element("div", "", "question-part labelled-part answer-point") : section;
      if (coded) { host.append(element("span", point.allocation_text, "part-label")); section.append(host); }
      const cell = (runs, className = "") => {
        const paragraph = element("p", "", className);
        appendBlockRuns(paragraph, { runs });
        if (runs.length) host.append(paragraph);
      };
      if (point.answer_shared) host.append(element("p", "Same answer", "muted")); else cell(point.answer_runs);
      cell(point.guidance_runs, "answer-guidance");
    }
  }

  return {
    renderParts, renderPartControls, renderViewSwitch, renderExamItem, appendAnswers,
    sectionInstruction, humanSummary, nativeOn,
    get nativeView() { return nativeView; },
    get focusedPart() { return focusedPart; },
    set focusedPart(value) { focusedPart = value; },
    get showExamParts() { return showExamParts; },
    set showExamParts(value) { showExamParts = value; },
    get requestedItem() { return requestedItem; },
    set requestedItem(value) { requestedItem = value; },
    set humanNotes(value) { humanNotes = value; },
    clearRedraws() { nativeRedraws = []; },
  };
}
