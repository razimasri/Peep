// Fully matched PDF table ancestry from pdf_structure.py at 1ba451e.
// No nearest-cell or missing-tag inference is performed here.
import { contentLines } from "./written-layout.js";
export function answerTableRows(data) {
  const nodes = data.pdf_structure?.nodes ?? {},
    lines = contentLines(data.lines),
    rows = new Map(),
    headers = new Map(),
    result = [];
  for (const [key, line] of Object.entries(lines)) {
    const owners = line.spans
      .filter((span) => span.text.trim())
      .map((span) => {
        const path =
          [...(span.pdf_tags ?? [])]
            .reverse()
            .find((tag) => tag.ancestors?.length)?.ancestors ?? [];
        const roles = Object.fromEntries(
          path.filter((id) => nodes[id]).map((id) => [nodes[id].role, id]),
        );
        return [roles.Table, roles.TR, roles.TD ?? roles.TH];
      });
    if (
      !owners.length ||
      owners.some(
        (owner) =>
          !owner.every(Boolean) ||
          owner.some((id, index) => id !== owners[0][index]),
      )
    )
      continue;
    const [table, row, cell] = owners[0],
      id = JSON.stringify([table, row]);
    if (!rows.has(id)) rows.set(id, { table, row, cells: new Map() });
    const cells = rows.get(id).cells;
    if (!cells.has(cell)) cells.set(cell, []);
    cells.get(cell).push(key);
  }
  for (const row of [...rows.values()].sort(
    (a, b) => nodes[a.row].order - nodes[b.row].order,
  )) {
    const cells = [...row.cells.keys()]
      .sort((a, b) => nodes[a].order - nodes[b].order)
      .map((id) => row.cells.get(id));
    const values = cells.map((cell) =>
      cell
        .map((key) => lines[key].text)
        .join("\n")
        .trim(),
    );
    const names = values
      .map((value) => value.toLowerCase())
      .map((name) =>
        name === "mark"
          ? "marks"
          : ["partial marks", "additional guidance"].includes(name)
            ? "guidance"
            : name,
      );
    if (
      new Set(names).size === names.length &&
      ["question", "answer", "marks"].every((name) => names.includes(name))
    ) {
      headers.set(row.table, names);
      continue;
    }
    const columns = headers.get(row.table);
    if (!columns || columns.length !== values.length) continue;
    result.push({
      values: Object.fromEntries(
        columns.map((name, index) => [name, values[index]]),
      ),
      line_ids: cells.flat(),
      cells: Object.fromEntries(
        columns.map((name, index) => [name, cells[index]]),
      ),
      row: row.row,
      table: row.table,
    });
  }
  return result;
}
