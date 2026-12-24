// Live pedigrees (schema/native-formats.md D11 level 3): the Native drawing of
// a `complete` pedigree (pedigree.js) with people to select. A person marks
// their parents, partners and children and reads out who they are; what a
// symbol means is said only in the words of the printed key. Host code.
import { enlivenDrawing, pointList, shape } from "./live-flow-graph.js";
import { pedigreeObject } from "./pedigree.js";

export const livePedigreeObject = pedigreeObject;

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];
const and = words => words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;

// The family in words. textOf(block_id) gives a linked block's text.
export function pedigreeWords(object, textOf) {
  const { individuals, unions } = object.value, names = new Map(), marked = new Map(), places = new Map();
  for (const { key, generation } of individuals) {
    places.set(generation, (places.get(generation) ?? 0) + 1);
    const printed = (object.links ?? []).filter(link => link.role === "label" && link.element_key === key)
      .map(link => String(textOf(link.block_id) ?? "").replace(/\s+/g, " ").trim()).filter(Boolean);
    // A number names a person; a letter printed with it (a blood group) is theirs.
    const number = printed.find(text => /^\d+$/.test(text));
    if (number) marked.set(key, printed.filter(text => text !== number).join(", "));
    names.set(key, (number ?? printed.join(" ")) || `${ROMAN[generation - 1] ?? generation}-${places.get(generation)}`);
  }
  // Two people can print the same letter (a blood group): say the place too.
  const seen = [...names.values()], place = new Map();
  for (const { generation } of individuals) place.set(generation, 0);
  for (const { key, generation } of individuals) {
    place.set(generation, place.get(generation) + 1);
    if (seen.filter(name => name === names.get(key)).length > 1) names.set(key, `${ROMAN[generation - 1] ?? generation}-${place.get(generation)} (${names.get(key)})`);
  }
  const list = keys => and(keys.map(key => names.get(key)));
  const kin = key => {
    const from = unions.filter(({ children }) => children.includes(key)), own = unions.filter(({ parents }) => parents.includes(key));
    return { parents: from.flatMap(({ parents }) => parents), siblings: from.flatMap(({ children }) => children).filter(other => other !== key),
      own, partners: own.flatMap(({ parents }) => parents).filter(other => other !== key), children: own.flatMap(({ children }) => children) };
  };
  const say = key => {
    const { shape: form, shaded, meaning } = individuals.find(one => one.key === key), { parents, siblings, own } = kin(key);
    const said = [parents.length ? `child of ${list(parents)}` : siblings.length ? `brother or sister of ${list(siblings)}` : "",
      ...own.map(union => {
        const partner = union.parents.filter(other => other !== key);
        return [partner.length ? `partner ${list(partner)}` : "", union.children.length ? `children ${list(union.children)}` : "no children drawn"].filter(Boolean).join(", ");
      })].filter(Boolean);
    return `${names.get(key)}, ${meaning ?? `${shaded ? "shaded" : "open"} ${form}`}${marked.get(key) ? `, marked ${marked.get(key)}` : ""}: ${said.join("; ") || "no lines"}.`;
  };
  return { names, say, kin };
}

// Makes a composited Native pedigree selectable, in place. box is the figure's
// source region in page points.
export function enlivenPedigree(figure, object, box, textOf) {
  const { individuals, layout } = object.value, words = pedigreeWords(object, textOf);
  const ring = way => key => {
    const [x0, y0, x1, y1] = layout.individuals[key];
    return shape("polyline", { class: `live-flow-${way}`, points: pointList([[x0 - 2, y0 - 2], [x1 + 2, y0 - 2], [x1 + 2, y1 + 2], [x0 - 2, y1 + 2], [x0 - 2, y0 - 2]]) });
  };
  return enlivenDrawing(figure, box, {
    targets: individuals.map(({ key }) => ({ key, box: layout.individuals[key], label: words.names.get(key) })),
    about: key => {
      const { parents, partners, children } = words.kin(key);
      return { text: words.say(key), marks: [...parents.map(ring("in")), ...[...partners, ...children].map(ring("out"))] };
    },
    hint: "Select a person to see their parents, partner and children.",
    legend: `Dashed: parents. Solid: partner and children.${[...words.names.values()].some(name => /^[IVX]+-\d/.test(name)) ? " II-3 is the third person in the second row." : ""}`,
    summary: "Show people", items: individuals.map(({ key }) => words.say(key)),
  });
}
