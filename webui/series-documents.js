// Examiner reports and Grade thresholds workspaces: the library's documents of
// one kind that serve a whole series, listed by syllabus, newest series first.
import { element, sessionLabel } from "./ui.js";

const order = { m: 0, s: 1, w: 2 };
const limit = 2000;

export function createSeriesDocuments({ kind, prefix, getDocuments, sourceControl }) {
  const $ = (id) => document.getElementById(`${prefix}-${id}`);
  $("search").oninput = () => render();

  // One row per series the document serves (a shared sheet serves each printed syllabus).
  function rowsFor(source) {
    const subject = source.origins?.find(origin => origin.identification?.syllabus_reference?.subject)?.identification.syllabus_reference.subject ?? "";
    const series = source.placements.filter(p => p[0] && p[1] && p[2] != null && p[3]);
    return series.map(([board, code, year, session]) => ({ source, board, code, year: Number(year), session, subject }));
  }

  function render() {
    const query = $("search").value.trim().toLowerCase();
    const all = getDocuments().filter(source => source.kind === kind).flatMap(rowsFor);
    const shown = all.filter(row => !query || [row.code, row.subject, row.year, sessionLabel(row.board, row.session), row.source.name]
      .some(value => String(value).toLowerCase().includes(query)))
      .sort((a, b) => a.code.localeCompare(b.code) || b.year - a.year || (order[b.session] ?? 9) - (order[a.session] ?? 9));
    $("count").textContent = !all.length ? "" : `${shown.length.toLocaleString()} of ${all.length.toLocaleString()}`
      + (shown.length > limit ? ` · showing the first ${limit.toLocaleString()}; search to narrow` : "");
    $("empty").hidden = Boolean(shown.length);
    $("empty").textContent = all.length ? "Nothing matches this search." : $("empty").dataset.none;
    $("table").hidden = !shown.length;
    const body = $("list");
    body.replaceChildren(...shown.slice(0, limit).map(row => {
      const tr = document.createElement("tr");
      const open = element("td");
      open.append(sourceControl(row.source));
      tr.append(element("td", row.subject ? `${row.code} ${row.subject}` : row.code), element("td", String(row.year)),
        element("td", sessionLabel(row.board, row.session)), element("td", row.source.name), open);
      return tr;
    }));
  }

  return { render };
}
