// The page flow shared by the Word and OpenDocument files: the exam document as
// paragraphs and tables with their measures in points. Numbers and part labels
// hang to the left of the first line they belong to, as on the printed page.
//
//   p      { runs, indent, hanging, tabs: [{ at, align, dots }], align, exact, before, after, keep, page, size, bold }
//   table  { indent, widths, borders, rows: [[{ flow, colspan, rowspan, header }]], before }
// Runs gain: tab.
import { papers } from "./exam-style.js";

export const PT = 72 / 96;
const MM = 72 / 25.4;
const long = 500;

export function examFlow(exam) {
  const [paperWidth, paperHeight] = papers[exam.paper].map(size => size * MM), margin = exam.margin * MM, width = paperWidth - 2 * margin;
  const step = exam.text * 2.2, easy = exam.reading === "easy", gap = exam.text * (easy ? .7 : .45);
  const text = (value, style = {}) => ({ kind: "text", text: value, ...style });
  const tab = { kind: "tab" };

  // right: where the lines of this column end, from its own left edge.
  function flowOf(blocks, indent, right, ib, waiting = []) {
    const flow = [];
    const labels = () => { const own = waiting; waiting = []; return own; };
    const start = (own, at) => ({ indent: at, hanging: own.length ? at - own[0].at : 0,
      tabs: own.slice(1).map(label => ({ at: label.at, align: "left" })).concat(own.length ? [{ at, align: "left" }] : []),
      lead: own.flatMap(label => [text(label.text, { bold: label.bold }), tab]) });
    const labelled = () => { if (waiting.length) { const { lead, ...rest } = start(labels(), indent); flow.push({ type: "p", ...rest, runs: lead.slice(0, -1), after: gap, keep: true }); } };
    blocks.forEach((block, index) => {
      const next = blocks[index + 1], before = index && block.type === "part" ? gap : 0;
      if (block.type === "part") {
        const inner = flowOf(block.blocks, indent + (block.room ? block.room * PT : step), right, ib, [...labels(), { at: indent, text: block.label, bold: !ib }]);
        if (inner[0]) inner[0].before = Math.max(inner[0].before ?? 0, before);
        flow.push(...inner);
      } else if (block.type === "para") {
        const { lead, tabs, ...rest } = start(labels(), indent + Math.min(block.indent * PT, right / 3));
        const runs = block.bold ? block.runs.map(run => ({ ...run, bold: true })) : block.runs;
        const letters = block.runs.reduce((sum, run) => sum + (run.text?.length ?? 5), 0);
        flow.push({ type: "p", ...rest, before: flow.at(-1)?.exact ? gap : 0, align: block.marks ? "left" : block.align, tabs: block.marks ? [...tabs, { at: right, align: "right" }] : tabs,
          runs: [...lead, ...runs, ...block.marks ? [tab, text(block.marks, { bold: !ib })] : []], after: gap, keep: Boolean(next) && (block.bold || next.type !== "part") && letters < long });
      } else if (block.type === "choices") {
        labelled();
        block.items.forEach((item, at) => {
          const inner = flowOf(item.blocks, indent + step, right, ib, [{ at: indent, text: item.label, bold: !ib && item.label !== "•" }]);
          for (const each of inner) if (at < block.items.length - 1) each.keep = true;
          flow.push(...inner);
        });
      } else if (block.type === "figure") {
        labelled();
        if (block.image) flow.push({ type: "p", indent, align: block.align, runs: [{ kind: "image", image: block.image, max: right - indent }], after: gap, keep: Boolean(next) });
      } else if (block.type === "columns") {
        labelled();
        const inside = right - indent, widths = block.widths.map(share => share * inside);
        flow.push({ type: "table", indent, widths, borders: false, rows: [block.cells.map((cell, at) => ({ flow: flowOf(cell, 0, widths[at] - 6, ib) }))] });
      } else if (block.type === "table") {
        labelled();
        const inside = Math.min(right - indent, block.width * PT), columns = Math.max(1, ...block.rows.map(row => row.reduce((sum, cell) => sum + cell.colspan, 0)));
        const widths = block.widths?.length === columns ? block.widths.map(share => share * inside) : Array(columns).fill(inside / columns);
        flow.push({ type: "table", indent, widths, borders: true, rows: block.rows.map(row => row.map(cell => ({ ...cell, flow: flowOf(cell.blocks, 0, inside / columns - 8, ib) }))) });
      } else if (block.type === "line") {
        labelled();
        const height = (ib ? 7.6 : 8.5) * MM, end = [{ at: right, align: "right", dots: !block.blank }];
        flow.push({ type: "p", indent, exact: height, tabs: end, keep: next?.type === "line" && Boolean(next.marks) || next?.type === "answer",
          runs: block.marks ? [tab, text(` ${block.marks}`, { bold: !ib })] : block.blank ? [] : [tab] });
      } else if (block.type === "answer") {
        labelled();
        const at = Math.min(indent + block.start * PT, right * .75);
        flow.push({ type: "p", indent: at, before: gap * 2, after: gap, tabs: [{ at: right, align: "right", dots: true }],
          runs: [...block.before, text(" "), tab, ...block.after.length ? [text(" "), ...block.after] : [], ...block.marks ? [text(` ${block.marks}`, { bold: !ib })] : []] });
      } else if (block.type === "box") {
        labelled();
        flow.push({ type: "table", indent: 0, widths: [right], borders: true, rows: [[{ flow: flowOf(block.blocks, 4, right - 14, ib) }]] });
      }
    });
    labelled();
    return flow;
  }

  const cover = [], line = (runs, extra = {}) => cover.push({ type: "p", indent: 0, align: "left", runs, after: gap, ...extra });
  if (exam.school) line([text(exam.school, { bold: true })], { size: exam.text * 1.15 });
  line([text(exam.title, { bold: true })], { size: exam.text * 1.5, heading: true });
  for (const each of exam.lines) line([text(each)]);
  const narrow = exam.student.filter(field => !field.wide);
  for (const field of exam.student.filter(field => field.wide)) line([text(field.label + " "), tab, text(field.after)], { before: gap, tabs: [{ at: width, align: "right", dots: true }] });
  if (narrow.length) line(narrow.flatMap((field, at) => [...at ? [tab] : [], text(field.label + " "), tab, text(field.after)]), { before: gap,
    tabs: narrow.flatMap((field, at) => [...at ? [{ at: width * at / narrow.length + 6, align: "left" }] : [], { at: width * (at + 1) / narrow.length - 6, align: "right", dots: true }]) });
  for (const each of exam.instructions) line([text("•"), tab, text(each)], { indent: step * .7, hanging: step * .7, tabs: [{ at: step * .7, align: "left" }], after: gap / 2 });

  const body = exam.questions.flatMap((question, index) => {
    const flow = flowOf(question.blocks, step, width, question.ib, [{ at: 0, text: question.number, bold: true }]);
    if (flow[0]) { flow[0].before = Math.max(flow[0].before ?? 0, exam.text * 1.8); flow[0].page = !question.heading && index > 0 && question.newPage; }
    return question.heading ? [{ type: "p", indent: 0, align: "left", runs: [text(question.heading, { bold: true })], size: exam.text * 1.2, before: exam.text * 2, after: gap, keep: true, page: index > 0 && question.newPage }, ...flow] : flow;
  });
  return { flow: [...cover, ...flowOf(exam.key, 0, width, false), ...body], page: { width: paperWidth, height: paperHeight, margin }, text: exam.text, font: exam.serif ? "Times New Roman" : "Arial",
    easy, leading: easy ? 1.5 : 1.15, title: exam.title };
}

// A formula's text runs take the words' weight, not their slope.
export const asText = run => run.kind === "math" && run.text ? run.text : null;
export const dots = (run, size) => ".".repeat(Math.max(6, Math.round(run.width * PT / (size * .278))));
export const imageSize = ({ image, max }) => {
  const width = image.width * PT, height = image.height * PT, scale = Math.min(1, (max ?? 460) / width);
  return [width * scale, height * scale];
};
