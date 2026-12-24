// Live Venn diagrams (schema/native-formats.md D11 level 3): the Native drawing
// of a `complete` venn (venn.js) with regions and sets to select. A region
// reads as set notation, in words and with what is printed there; a set name
// marks the whole set. Host code. Nothing is counted or worked out, since a
// printed number can be a member or a number of members.
import { enlivenDrawing, shape } from "./live-flow-graph.js";
import { regionPath, vennObject } from "./venn.js";

export const liveVennObject = vennObject;

const and = (words, last = "and") => words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} ${last} ${words.at(-1)}`;

// The diagram in words. textOf(block_id) gives a linked block's text.
export function vennWords(object, textOf) {
  const { sets, regions } = object.value;
  const text = (key, role) => (object.links ?? []).filter(link => link.role === role && link.element_key === key)
    // A letter the PDF does not name (U+FFFD) is no name.
    .map(link => String(textOf(link.block_id) ?? "").replace(/\s+/g, " ").trim()).filter(words => words && !words.includes("\uFFFD"));
  const names = new Map(sets.map(({ key }, i) => [key, text(key, "label").join(" ") || `set ${i + 1}`]));
  const notation = ({ in: within }) => {
    const all = sets.map(({ key }) => names.get(key));
    if (!within.length) return all.length > 1 ? `(${all.join(" ∪ ")})′` : `${all[0]}′`;
    return sets.map(({ key }) => names.get(key) + (within.includes(key) ? "" : "′")).join(" ∩ ");
  };
  const words = ({ in: within }) => {
    const out = sets.filter(({ key }) => !within.includes(key)).map(({ key }) => names.get(key)), inside = within.map(key => names.get(key));
    if (!inside.length) return out.length > 1 ? `outside ${and(out)}` : `outside ${out[0]}`;
    return `in ${and(inside)}${out.length ? `, not in ${and(out, "or")}` : ""}`;
  };
  const held = region => {
    const printed = text(region.key, "content"), blank = (object.links ?? []).some(link => link.role === "response" && link.element_key === region.key);
    return [printed.length ? `printed there: ${printed.join(", ")}` : "", blank ? "left to fill in" : "", region.shaded ? "shaded" : ""].filter(Boolean);
  };
  const say = region => `${notation(region)}: ${[words(region), ...held(region)].join("; ")}.`;
  const aboutSet = key => {
    const own = regions.filter(region => region.in.includes(key));
    const printed = own.flatMap(region => text(region.key, "content"));
    return `Set ${names.get(key)}: ${and(own.map(notation))}${printed.length ? `; printed there: ${printed.join(", ")}` : ""}.`;
  };
  return { names, notation, say, aboutSet };
}

// Makes a composited Native Venn diagram selectable, in place. box is the
// figure's source region in page points.
export function enlivenVenn(figure, object, box, textOf) {
  const { sets, regions, layout } = object.value, words = vennWords(object, textOf);
  const mark = region => shape("path", { class: "live-venn-region", "fill-rule": "evenodd", d: regionPath(region, layout) });
  return enlivenDrawing(figure, box, {
    targets: [
      ...regions.map(region => ({ key: region.key, path: regionPath(region, layout), label: words.notation(region) })),
      ...sets.filter(({ key }) => layout.sets[key].name).map(({ key }) => ({ key, box: layout.sets[key].name, label: `Set ${words.names.get(key)}` })),
    ],
    about: key => {
      const region = regions.find(item => item.key === key);
      return region ? { text: words.say(region), marks: [mark(region)] }
        : { text: words.aboutSet(key), marks: regions.filter(item => item.in.includes(key)).map(mark) };
    },
    hint: "Select a region, or a set's name.",
    legend: "′ means not in the set, ∩ in both, ∪ in either.",
    summary: "Show regions", items: regions.map(words.say),
  });
}
