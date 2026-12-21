// The native type Peep assigned to a figure, table or graph, as short tags
// for developer mode: one per chart, else one for the block, or [] for a
// block that is not a figure, table or graph.
const partial = object => object.completeness === "partial" ? " · partial" : "";
const count = (n, noun) => `${n} ${noun}${n === 1 ? "" : "s"}`;

function chartTag(object) {
  const value = object.value ?? {};
  const kind = value.kind ? value.kind.replace(/_/g, " ") : "scaled graph";
  const series = [...new Set((value.series ?? []).map(s => s.kind + (s.marker ? ` (${s.marker})` : "")))];
  return `${kind} · ${series.length ? series.join(", ") : "no series"}${partial(object)}`;
}

export function nativeTypeTags(block) {
  const native = block?.native ?? [];
  const charts = native.filter(item => item.format === "chart");
  if (charts.length === 1) return [`Chart · ${chartTag(charts[0])}`];
  if (charts.length) return charts.map((object, i) => `Chart ${i + 1} of ${charts.length} · ${chartTag(object)}`);
  const find = format => native.find(item => item.format === format);
  const flow = find("flow_graph");
  if (flow) {
    const value = flow.value ?? {};
    return [`Flow graph${value.kind ? ` · ${value.kind.replace(/_/g, " ")}` : ""}` +
      ` · ${count(value.nodes?.length ?? 0, "node")}, ${count(value.edges?.length ?? 0, "arrow")}${partial(flow)}`];
  }
  const table = find("table");
  if (table) return [`Table${partial(table)}`];
  if (find("labelled_figure")) return ["Labelled figure"];
  // Other formats are named only on figures; text and answer spaces carry their own.
  if (!block?.table && !block?.asset && !["figure", "graph", "table"].includes(block?.kind)) return [];
  if (native.length) return [[...new Set(native.map(item => item.format))].join(", ")];
  return [block.table ? "Table" : "Picture"];
}
