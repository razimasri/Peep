import { getDocument, GlobalWorkerOptions } from "./vendor/pdfjs-6.5.438/pdf.min.mjs";

GlobalWorkerOptions.workerSrc = new URL("./vendor/pdfjs-6.5.438/pdf.worker.min.mjs", import.meta.url).href;

const sessions = { m: /FEBRUARY|MARCH/, s: /MAY|JUNE/, w: /OCTOBER|NOVEMBER/ };

export async function sha256(bytes) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function withPdf(bytes, read) {
  const loading = getDocument({
    data: new Uint8Array(bytes).slice(),
    disableFontFace: true,
    enableXfa: false,
    useWasm: false,
  });
  try {
    return await read(await loading.promise);
  } finally {
    await loading.destroy();
  }
}

async function readPage(pdf, number) {
  const page = await pdf.getPage(number);
  const { width, height, rotation } = page.getViewport({ scale: 1 });
  const { items } = await page.getTextContent();
  const text = items.filter(({ str }) => str?.trim()).map(({ str, transform, width, height }) => ({
    text: str.trim(), x: transform[4], y: transform[5],
    width, height,
  }));
  return { width, height, rotation, text };
}

function textRows(items) {
  const rows = [];
  for (const item of [...items].sort((a, b) => b.y - a.y)) {
    if (!rows.length || rows.at(-1)[0].y - item.y > 2) rows.push([]);
    rows.at(-1).push(item);
  }
  return rows.map((row) => row.sort((a, b) => a.x - b.x).map(({ text }) => text).join(" "));
}

function coverIdentity(cover, code, session, year, role, component) {
  const text = textRows(cover.text).join(" ").toUpperCase();
  const kind = role === "qp" ? /QUESTION PAPER|READ THESE INSTRUCTIONS FIRST/ : /MARK SCHEME/;
  if (!new RegExp(`\\b${code}\\s*/\\s*${component}\\b`).test(text)
      || !new RegExp(`\\b20${year}\\b`).test(text) || !sessions[session].test(text) || !kind.test(text)) {
    throw new Error("the cover does not match the filename");
  }
  if (role === "qp" && !/MULTIPLE\s+CHOICE/.test(text)) {
    throw new Error("only multiple-choice question papers are supported");
  }
  const maximum = /MAXIMUM\s+MARK\s*:\s*(\d+)/.exec(text);
  return maximum ? Number(maximum[1]) : null;
}

export async function scanPapers(files, progress) {
  const groups = new Map();
  const notes = [];
  for (const [index, file] of files.entries()) {
    progress(index + 1, files.length);
    const identity = /^(\d{4})_([msw])(\d{2})_(qp|ms)_(\d{2})\.pdf$/i.exec(file.name);
    if (!identity) {
      notes.push(`${file.name}: filename does not identify a supported Cambridge paper.`);
      continue;
    }
    const [, code, session, year, role, component] = identity.map((part) => part.toLowerCase());
    try {
      const bytes = await file.arrayBuffer();
      const maximum = await withPdf(bytes, async (pdf) =>
        coverIdentity(await readPage(pdf, 1), code, session, year, role, component));
      const hash = await sha256(bytes);
      const key = `${code} ${session}${year} ${component}`;
      if (!groups.has(key)) groups.set(key, { key, code, year: 2000 + Number(year), session, component, qp: new Map(), ms: new Map() });
      groups.get(key)[role].set(hash, { file, hash, maximum });
    } catch (error) {
      notes.push(`${file.name}: ${error.message}.`);
    }
  }

  const pairs = [];
  for (const group of groups.values()) {
    if (group.qp.size === 1 && group.ms.size === 1) {
      pairs.push({ ...group, qp: group.qp.values().next().value, ms: group.ms.values().next().value });
    } else {
      notes.push(`${group.key}: Peep needs one matching question paper and mark scheme.`);
    }
  }
  return { pairs, notes };
}

function questionsOnPage(page, pageIndex) {
  const items = page.text.filter(({ text, y }) => y > 32 && y < page.height - 42
    && !/^(?:©|\[Turn over|BLANK PAGE)/i.test(text));
  const markers = items.filter(({ text, x }) => /^\d{1,2}$/.test(text) && x >= 36 && x <= 65)
    .sort((a, b) => b.y - a.y);
  return markers.map((marker, i) => {
    const bottom = markers[i + 1]?.y ?? 32;
    const rows = textRows(items.filter((item) => item !== marker && item.y <= marker.y + 2 && item.y > bottom + 2));
    const choices = {};
    const stem = [];
    let current = stem;
    for (const row of rows) {
      const match = /^([A-D])(?:\s+(.*))?$/.exec(row);
      if (match && !(match[1] in choices)) {
        current = choices[match[1]] = [match[2] ?? ""];
      } else {
        current.push(row);
      }
    }
    return { number: Number(marker.text), stem: stem.join("\n"), choices, pageIndex, marker, bottom };
  });
}

async function readDocument(source, extract) {
  const bytes = await source.file.arrayBuffer();
  if (await sha256(bytes) !== source.hash) throw new Error("a source PDF changed after the scan");
  const result = await withPdf(bytes, async (pdf) => {
    const pages = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await readPage(pdf, number);
      if (page.rotation) throw new Error("rotated pages need manual review");
      pages.push(page);
    }
    return extract(pages);
  });
  return { bytes, ...result };
}

export async function extractPaper(pair) {
  const qp = await readDocument(pair.qp, (pages) => ({
    pages, questions: pages.slice(1).flatMap((page, i) => questionsOnPage(page, i + 1)),
  }));
  const ms = await readDocument(pair.ms, (pages) => ({
    pages, answers: pages.flatMap((page) => textRows(page.text).flatMap((row) => {
      const match = /^(\d{1,2})\s+([A-D])(?:\s+1)?$/.exec(row);
      return match ? [[Number(match[1]), match[2]]] : [];
    })),
  }));
  const total = pair.ms.maximum ?? pair.qp.maximum;
  const answers = new Map(ms.answers);
  if (!total || qp.questions.length !== total || answers.size !== total || ms.answers.length !== total
      || qp.questions.some((question, i) => question.number !== i + 1 || !answers.has(question.number))) {
    throw new Error("Peep could not verify a complete set of questions and answers");
  }
  if (qp.questions.some(({ stem, choices }) => !stem || [..."ABCD"].some((label) => !choices[label]?.join(" ").trim()))) {
    throw new Error("the question layout needs manual review");
  }
  return { qp, ms, answers };
}
