// One PDF holding several papers, each behind its own printed cover: both
// variants of a 2008-09 paper after the "Location Entry Codes" notice, or a
// session's mark schemes to 2004 after a cover for them all. Each part is the
// paper its own cover says it is, and imports as that paper's own file would.
import { identifyDocument } from "./identification.js";

// A paper's cover states its marks, its length or its instructions; the heading
// repeated on a mark scheme's pages ("Page 2 Mark Scheme Syllabus Paper") does not.
const coverWords = /\bmaximum\s+(?:raw\s+)?mark|READ\s+THESE\s+INSTRUCTIONS|\bThis\s+document\s+consists\s+of/i;
const keyOf = ({ syllabus, paper, timezone }) => [[...syllabus].sort().join("+"), paper, timezone ?? ""].join(" ");

// texts: every page's text. Returns [{ from, to, identity }] (pages from 0, `to`
// not included), or null unless the covers are of two or more different papers
// of one syllabus, session and kind. Two covers printing one code (both variants
// of 2007) do not say which is which: null.
export function bundledPapers(texts) {
  const parts = [];
  for (const [page, text] of texts.entries()) {
    // The session's threshold sheet, before or after the papers, belongs to none of them.
    if (/^\s*Grade\s+thresholds\s+taken\s+for\s+Syllabus/i.test(text)) {
      if (parts.at(-1)?.to === texts.length) parts.at(-1).to = page;
      continue;
    }
    if (!coverWords.test(text)) continue;
    const identity = identifyDocument("cover.pdf", text), m = identity.metadata;
    if (!["qp", "ms"].includes(m.type) || !m.paper) continue;
    if (identity.validation.state !== "verified") return null;
    parts.push({ from: page, to: texts.length, identity });
    if (parts.at(-2)?.to === texts.length) parts.at(-2).to = page;
  }
  const [first] = parts.map(({ identity }) => identity.metadata);
  const alike = ({ identity: { metadata: m } }) => m.session === first.session && m.year === first.year && m.type === first.type &&
    m.syllabus.some((code) => first.syllabus.includes(code));
  return parts.length > 1 && parts.every(alike) && new Set(parts.map(({ identity }) => keyOf(identity.metadata))).size === parts.length ? parts : null;
}

// The file's papers as files of their own, in the shape openArchive gives.
// openPages(data): { texts, cut(from, to), close() } (a PDF adapter).
export async function openBundle(data, filename, { openPages, inspect, digest }) {
  const pages = await openPages(data);
  try {
    const parts = bundledPapers(pages.texts), documents = [];
    if (!parts) return { documents, left: [filename] };
    for (const { from, to, identity: { metadata: m } } of parts) {
      // Named by the syllabus the file is named by, where a part prints two.
      const code = m.syllabus.find((each) => filename.startsWith(each)) ?? m.syllabus[0];
      const path = `${code}_${m.session}${m.year}_${m.type}_${m.paper}${m.timezone ?? ""}.pdf`;
      const cut = pages.cut(from, to), classification = await inspect(cut, path);
      if (classification.validation?.state !== "verified" || !classification.paper || classification.bundle) return { documents: [], left: [filename] };
      documents.push({ path, sha256: await digest(cut), classification, data: cut.buffer });
    }
    return { documents, left: [] };
  } finally { pages.close(); }
}
