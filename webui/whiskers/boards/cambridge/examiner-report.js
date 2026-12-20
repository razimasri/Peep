// Cambridge Principal Examiner Reports for Teachers: one report per series,
// a section per component ("Paper 9701/23"), each with key messages, general
// comments and comments on specific questions down to their parts. Registered
// as the examiner_report_layout component (capture only: not stored yet).
import { componentSnapshot } from "../../versions.js";

const sections = { "key messages": "key_messages", "general comments": "general_comments",
  "comments on specific questions": "questions" };
const bold = (line) => line.spans.some((span) => span.text.trim() && span.flags & 16);
// "(a) (i)", "(b)", "(iii)": a letter part, a roman sub-part, or both.
const partLabel = /^\(([a-z]+)\)(?:\s*\(([ivx]+)\))?$/;
const roman = /^(?:i{1,3}|iv|v|vi{1,3}|ix|x)$/;
// Rows: lines whose tops lie within 3 pt read left to right.
function rows(lines) {
  const sorted = [...lines].sort((a, b) => a.bbox[1] - b.bbox[1]), result = [];
  for (const line of sorted) {
    const row = result.at(-1);
    if (row && line.bbox[1] - row[0].bbox[1] < 3) row.push(line);
    else result.push([line]);
  }
  return result.flatMap((row) => row.sort((a, b) => a.bbox[0] - b.bbox[0]));
}

// pages: [{ pageText }] in page order.
export function readExaminerReport(pages) {
  const components = [], issues = [];
  let component = null, section = null, question = null, part = null, target = null, last = null;
  const append = (text, line, page) => {
    if (!target) return;
    const gap = last && last.page === page ? line.bbox[1] - last.bottom : 0;
    const height = line.bbox[3] - line.bbox[1];
    const bullet = text === "•";
    if (bullet) { target.text += (target.text ? "\n" : "") + "• "; }
    else if (target.text && !target.text.endsWith("• "))
      target.text += gap > height * 0.8 && !target.pending ? "\n\n" : " ";
    if (!bullet) target.text += text;
    target.pending = bullet;
    target.pages.add(page);
    last = { page, bottom: line.bbox[3] };
  };
  const newTarget = (fields) => ({ ...fields, text: "", pages: new Set() });
  pages.forEach(({ pageText }, index) => {
    const page = index + 1, height = pageText.height;
    const lines = rows(Object.values(pageText.lines)
      .filter((line) => line.text.trim() && line.bbox[1] > 48 && line.bbox[1] < height - 40 && !/^©\s*\d{4}$/.test(line.text.trim())));
    let titleBottom = null;
    for (const line of lines) {
      const text = line.text.trim().replace(/\s+/g, " ");
      const heading = text.match(/^Paper (\d{4})\/(\d{2})$/);
      if (heading) {
        component = { syllabus: heading[1], component: heading[2], title: null, page,
          key_messages: newTarget({}), general_comments: newTarget({}), questions: [] };
        components.push(component);
        section = question = part = target = null;
        continue;
      }
      if (!component) continue;
      // The paper title, on one or two bold lines under the heading.
      if (!section && bold(line) && !sections[text.toLowerCase()] &&
          (component.title === null || (titleBottom !== null && line.bbox[1] - titleBottom < 6))) {
        component.title = component.title === null ? text : component.title + " " + text;
        titleBottom = line.bbox[3];
        continue;
      }
      titleBottom = null;
      if (sections[text.toLowerCase()] && bold(line)) {
        section = sections[text.toLowerCase()];
        question = part = null;
        target = section === "questions" ? null : component[section];
        last = null;
        continue;
      }
      // Some reports go from general comments straight to "Question 2".
      const numbered = section && bold(line) && text.match(/^Questions? (\d+(?:\s*(?:,|and|&|–|-|to)\s*\d+)*)$/i);
      if (numbered) section = "questions";
      if (section === "questions") {
        if (numbered) {
          question = { label: numbered[1].replace(/\s+/g, " "), page, parts: [] };
          component.questions.push(question);
          part = { letter: null, roman: null };
          target = newTarget({ path: "" });
          question.parts.push(target);
          last = null;
          continue;
        }
        const label = question && bold(line) && line.bbox[0] < 95 ? text.match(partLabel) : null;
        if (label) {
          // A lone "(v)" is a sub-part when sub-parts are running or it is
          // indented as one (roman labels sit right of letter labels).
          const sub = !label[2] && roman.test(label[1]) && part.letter &&
            (part.roman || line.bbox[0] > 63);
          if (sub) part = { ...part, roman: label[1] };
          else part = { letter: label[1], roman: label[2] ?? null };
          const path = [part.letter, part.roman].filter(Boolean).join("/");
          target = question.parts.find((item) => item.path === path) ?? newTarget({ path });
          if (!question.parts.includes(target)) question.parts.push(target);
          last = null;
          continue;
        }
      }
      if (!section) continue;
      append(text, line, page);
    }
  });
  const finish = (item) => ({ ...(item.path !== undefined ? { path: item.path } : {}), text: item.text.trim(), pages: [...item.pages] });
  const result = components.map((item) => ({
    syllabus: item.syllabus, component: item.component, title: item.title, page: item.page,
    key_messages: finish(item.key_messages), general_comments: finish(item.general_comments),
    questions: item.questions.map((q) => ({ label: q.label, page: q.page,
      parts: q.parts.map(finish).filter((p) => p.text || p.path) })),
  }));
  if (!result.length) issues.push({ reason: "No component sections (\"Paper 0000/00\") found" });
  return { schema_version: 1, components: componentSnapshot("report"), report: result, issues };
}
