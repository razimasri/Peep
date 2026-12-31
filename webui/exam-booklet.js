// Physical pages are separate from the numbered question flow. Never infer
// which appendix a class needs from a syllabus code or a filename.
import { recutPages } from "./asset-recut.js";
import { button, digest, element } from "./ui.js";

const positions = { front: "Front cover", end: "Reference pages", back: "Back cover" };
const eligible = source => source.media_type === "application/pdf" &&
  (["question_paper", "pre_release_material"].includes(source.kind) ||
    (source.kind === "resource" && source.identification?.type === "in"));

export function readInserts(value = []) {
  const seen = new Set();
  if (!Array.isArray(value)) throw new Error("Invalid exam inserts.");
  return value.map(({ sha256, name, page, place }) => {
    if (typeof sha256 !== "string" || !/^[a-f0-9]{64}$/.test(sha256) ||
        !Number.isSafeInteger(page) || page < 1 || !Object.hasOwn(positions, place) || typeof name !== "string")
      throw new Error("Invalid exam insert.");
    const key = sha256 + ":" + page;
    if (seen.has(key) || (place !== "end" && seen.has(place))) throw new Error("Duplicate insert or cover.");
    seen.add(key);
    seen.add(place);
    return { sha256, name, page, place };
  });
}

async function original(bank, source) {
  const file = bank.matches.get(source.sha256) ?? await bank.files.repositoryFile(source.path);
  const bytes = await file?.arrayBuffer();
  if (!bytes || await digest(bytes) !== source.sha256) throw new Error(`Missing or changed original: ${source.name}`);
  const engine = await import("./vendor/mupdf-1.28.6/dist/mupdf.js");
  const pdf = engine.Document.openDocument(new Uint8Array(bytes), "application/pdf");
  if (pdf.needsPassword() || !pdf.countPages()) {
    pdf.destroy();
    throw new Error("Choose an unlocked PDF with readable pages.");
  }
  return { engine, pdf };
}

export function editInserts(bank, exam, save) {
  const dialog = element("dialog", "", "exam-inserts");
  dialog.setAttribute("aria-label", "Cover and reference pages");
  const list = element("ol"), source = element("select"), place = element("select"), pages = element("input");
  const status = element("p", "", "muted");
  status.setAttribute("role", "status");
  const used = new Set(exam.items.map(item => item.question?.original));
  const sources = [...new Map([...bank.examSources ?? [], ...bank.documents ?? []].map(doc => [doc.sha256, doc])).values()].filter(eligible);
  const find = element("input");
  find.type = "search";
  find.placeholder = "Filename or source hash";
  const more = button("Show more PDFs", () => { limit += 50; listSources(); });
  let limit = 50;
  function listSources() {
    const term = find.value.trim().toLocaleLowerCase();
    const matches = sources.filter(doc => !term || doc.name.toLocaleLowerCase().includes(term) || doc.sha256.includes(term));
    const first = matches.filter(doc => used.has(doc.sha256));
    const shown = first.concat(matches.filter(doc => !used.has(doc.sha256))).slice(0, limit);
    const previous = source.value;
    source.replaceChildren(new Option(matches.length ? "Choose an imported PDF" : "No matching PDFs", ""),
      ...shown.map(doc => new Option((used.has(doc.sha256) ? "In exam · " : "") + doc.name + " · " + doc.sha256.slice(0, 8), doc.sha256)));
    if (shown.some(doc => doc.sha256 === previous)) source.value = previous;
    more.hidden = matches.length <= limit;
  }
  find.oninput = () => { limit = 50; listSources(); };
  listSources();
  const entries = [...(exam.settings.inserts ?? [])];
  function draw() {
    list.replaceChildren(...entries.map((entry, i) => {
      const row = element("li", `${positions[entry.place]} · ${entry.name} · p. ${entry.page} `);
      row.append(button("Remove", () => { entries.splice(i, 1); draw(); }));
      return row;
    }));
  }
  draw();
  for (const [key, label] of Object.entries(positions)) place.add(new Option(label, key));
  place.value = "end";
  pages.placeholder = "e.g. 18–19, 21";
  const add = button("Add pages", async () => {
    const doc = sources.find(item => item.sha256 === source.value);
    if (!doc) { status.textContent = "Choose a source PDF first."; return; }
    const position = place.value, range = pages.value;
    if (!range.trim()) { status.textContent = "Enter at least one page number."; return; }
    add.disabled = apply.disabled = true;
    status.textContent = "Checking original…";
    let opened;
    try {
      opened = await original(bank, doc);
      const chosen = recutPages(range, opened.pdf.countPages());
      const additions = chosen.map(index => ({ sha256: doc.sha256, name: doc.name, page: index + 1, place: position }));
      readInserts([...entries, ...additions]);
      entries.push(...additions);
      draw();
      pages.value = "";
      status.textContent = "Added. Check the pages in preview before printing.";
    } catch (error) { status.textContent = error.message; }
    finally { opened?.pdf.destroy(); add.disabled = apply.disabled = false; }
  });
  const apply = button("Apply", () => { dialog.close(); save(entries); });
  const actions = element("div", "", "actions");
  actions.append(add, apply, button("Cancel", () => dialog.close()));
  dialog.append(element("h2", "Cover and reference pages"),
    element("p", "Use physical PDF page numbers. Choose one page per cover. References print after the questions, in the order added. Check that each page is suitable for candidates."),
    list);
  for (const [label, control] of [["Find in open syllabuses", find], ["Source PDF", source], ["Position", place], ["Pages", pages]]) {
    const field = element("label", label);
    field.append(control);
    dialog.append(field);
    if (control === source) dialog.append(more);
  }
  dialog.append(status, actions);
  document.body.append(dialog);
  dialog.onclose = () => dialog.remove();
  dialog.showModal();
  return dialog;
}

// Keep only the requested page images, shared across layout changes. Never
// persist the PDF or its rasterisation in a draft.
export async function insertImages(bank, inserts, cache, signal) {
  const missing = new Map();
  for (const entry of inserts) {
    if (cache.has(entry.sha256 + ":" + entry.page)) continue;
    if (!missing.has(entry.sha256)) missing.set(entry.sha256, []);
    missing.get(entry.sha256).push(entry);
  }
  if (missing.size) {
    const { documents } = await bank.lookupSources([...missing.keys()].map(sha256 => ({ sha256 })));
    for (const [hash, entries] of missing) {
      signal.throwIfAborted();
      const source = documents.find(doc => doc.sha256 === hash && eligible(doc));
      if (!source) throw new Error(`Insert unavailable: ${entries[0].name}`);
      const { pdf, engine } = await original(bank, source);
      try {
        for (const { page } of entries) {
          signal.throwIfAborted();
          if (page > pdf.countPages()) throw new Error(`Page ${page} is not in ${source.name}.`);
          const leaf = pdf.loadPage(page - 1);
          let bitmap;
          try {
            const [x, y, right, bottom] = leaf.getBounds();
            const scale = Math.min(3, 3000 / Math.max(right - x, bottom - y));
            bitmap = leaf.toPixmap(engine.Matrix.scale(scale, scale), engine.ColorSpace.DeviceRGB);
            const url = URL.createObjectURL(new Blob([bitmap.asPNG()], { type: "image/png" }));
            signal.addEventListener("abort", () => URL.revokeObjectURL(url), { once: true });
            const image = new Image();
            image.alt = `${source.name}, page ${page}`;
            image.src = url;
            await image.decode();
            cache.set(hash + ":" + page, image);
          } finally { bitmap?.destroy(); leaf.destroy(); }
        }
      } finally { pdf.destroy(); }
    }
  }
  return inserts.map(entry => ({ place: entry.place, image: cache.get(entry.sha256 + ":" + entry.page) }));
}

// Clip only the sections intersecting each sheet. Keep the measured screen
// gap inside these clips, including when printing a multi-page question.
function leavesOf(paper) {
  const children = [...paper.children].filter(node => !node.matches(".exam-sheet, .page-spacer"))
    .map(node => ({ node, rect: node.getBoundingClientRect() }));
  return [...paper.querySelectorAll(":scope > .exam-sheet")].reverse().map(sheet => {
    const bounds = sheet.getBoundingClientRect();
    const leaf = paper.cloneNode(false);
    leaf.classList.add("exam-leaf");
    leaf.style.height = "var(--sheet-height)";
    const background = sheet.cloneNode(true);
    background.style.top = "0";
    leaf.append(background);
    for (const { node, rect } of children) {
      if (rect.bottom <= bounds.top || rect.top >= bounds.bottom) continue;
      const copy = node.cloneNode(true);
      Object.assign(copy.style, { position: "absolute", top: rect.top - bounds.top + "px", left: rect.left - bounds.left + "px",
        width: rect.width + "px", boxSizing: "border-box", margin: "0" });
      leaf.append(copy);
    }
    return leaf;
  });
}

export function printLayout(paper, images, [width, height], booklet) {
  const output = element("div", "", "exam-imposed");
  const pages = leavesOf(paper);
  const insert = ({ image }) => {
    const leaf = element("div", "", "exam-leaf exam-insert");
    const copy = image.cloneNode();
    // Landscape tables use the long edge of the leaf rather than shrinking
    // into a narrow horizontal strip across the middle of the page.
    if (image.naturalWidth > image.naturalHeight) {
      Object.assign(copy.style, { width: height - 10 + "mm", height: width - 10 + "mm", transform: "rotate(90deg)", maxWidth: "none" });
    }
    leaf.append(copy);
    return leaf;
  };
  const at = place => images.filter(entry => entry.place === place).map(insert);
  const front = at("front"), back = at("back"), refs = at("end");
  const blanks = booklet ? (4 - (pages.length + images.length) % 4) % 4 : 0;
  const leaves = [...front, ...pages, ...refs, ...Array(blanks).fill(null), ...back];
  const scale = booklet ? Math.min(height / (2 * width), width / height) : 1;
  const w = booklet ? height : width, h = booklet ? width : height;
  output.style.width = w + "mm";
  function side(...pair) {
    const sheet = element("div", "", "exam-side");
    sheet.style.height = h + "mm";
    const sideIndex = output.childElementCount;
    if (booklet) sheet.dataset.side = `Sheet ${Math.floor(sideIndex / 2) + 1} · ${sideIndex % 2 ? "Back" : "Front"}`;
    for (const leaf of pair) {
      const slot = element("div", "", "exam-slot");
      if (leaf) {
        Object.assign(leaf.style, { width: width + "mm", height: height + "mm", transform: `scale(${scale})` });
        slot.append(leaf);
      } else slot.setAttribute("aria-label", "Blank page");
      sheet.append(slot);
    }
    output.append(sheet);
  }
  if (booklet) {
    for (let first = 0, last = leaves.length - 1; first < last; first += 2, last -= 2) {
      side(leaves[last], leaves[first]);
      side(leaves[first + 1], leaves[last - 1]);
    }
  } else for (const leaf of leaves) side(leaf);
  const note = booklet ? `${leaves.length / 4} folded sheet${leaves.length === 4 ? "" : "s"} · ${blanks} blank page${blanks === 1 ? "" : "s"} · Print double-sided, flip on short edge, one landscape side per page at 100%. Do not select booklet again.`
    : `${leaves.length} pages including inserts`;
  return { output, note, width: w, height: h };
}
