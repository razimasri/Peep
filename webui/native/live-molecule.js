// Live displayed formulae (schema/native-formats.md D11 level 3): the Native
// drawing of a `complete` molecule (molecule.js) with atoms to select. An atom
// marks its bonds and reads out what it is bonded to; the list under the drawing
// gives each molecule's formula, counted from the atoms drawn. Host code.
import { enlivenDrawing, pointList, shape } from "./live-flow-graph.js";
import { moleculeObject } from "./molecule.js";

export const liveMoleculeObject = moleculeObject;

const NAMES = { H: "hydrogen", C: "carbon", N: "nitrogen", O: "oxygen", F: "fluorine", Cl: "chlorine", Br: "bromine", I: "iodine", S: "sulfur", P: "phosphorus", Si: "silicon", B: "boron" };
const SUBSCRIPTS = "₀₁₂₃₄₅₆₇₈₉";
const small = count => count > 1 ? String(count).replace(/\d/g, digit => SUBSCRIPTS[digit]) : "";
const and = words => words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
const KINDS = ["", "single", "double", "triple"];

// The structure in words. textOf(block_id) gives a linked block's text.
export function moleculeWords(object, textOf) {
  const { atoms, bonds, molecules } = object.value, symbols = new Map(atoms.map(({ key, symbol }) => [key, symbol]));
  const what = symbol => symbol === "*" ? "the rest of the chain" : NAMES[symbol] ?? symbol.replace(/\d+/g, small);
  const bondsOf = key => bonds.filter(({ between }) => between.includes(key));
  const about = key => {
    const own = bondsOf(key), groups = new Map();
    for (const { between, order } of own) {
      const name = `${KINDS[order]}|${what(symbols.get(between[0] === key ? between[1] : between[0]))}`;
      groups.set(name, (groups.get(name) ?? 0) + 1);
    }
    const said = [...groups].sort(([a], [b]) => a < b ? 1 : -1).map(([name, count]) => {
      const [kind, other] = name.split("|");
      return `${count > 1 ? `${count} ${kind} bonds` : `a ${kind} bond`} to ${other}`;
    });
    const name = what(symbols.get(key));
    return `${name[0].toUpperCase()}${name.slice(1)}: ${and(said)}.`;
  };
  // As formulae are written: carbon, hydrogen, then the rest by letter; without
  // carbon NH₃, H₂O, HCl.
  const formula = ({ atoms: keys }) => {
    const counts = new Map();
    for (const key of keys) if (symbols.get(key) !== "*")
      for (const [, element, count] of symbols.get(key).matchAll(/([A-Z][a-z]?)(\d*)/g)) counts.set(element, (counts.get(element) ?? 0) + (Number(count) || 1));
    const rank = element => counts.has("C") ? { C: "0", H: "1" }[element] ?? element : String.fromCharCode(65 + ["Si", "B", "P", "N", "H", "S", "O", "F", "Cl", "Br", "I"].indexOf(element));
    return [...counts].sort(([a], [b]) => rank(a) < rank(b) ? -1 : 1).map(([element, count]) => element + small(count)).join("");
  };
  const name = key => (object.links ?? []).filter(link => link.role === "label" && link.element_key === key)
    .map(link => String(textOf(link.block_id) ?? "").replace(/\s+/g, " ").trim()).filter(Boolean).join(" ");
  const say = molecule => {
    const open = molecule.atoms.some(key => symbols.get(key) === "*"), keys = new Set(molecule.atoms);
    const several = [2, 3].map(order => [order, bonds.filter(bond => bond.order === order && keys.has(bond.between[0])).length]).filter(([, count]) => count);
    return `${name(molecule.key) ? `${name(molecule.key)}: ` : ""}${molecule.repeat ? "repeat unit " : open ? "part of a chain, " : ""}${formula(molecule)}` +
      `${several.length ? `; ${and(several.map(([order, count]) => `${count} ${KINDS[order]} ${count > 1 ? "bonds" : "bond"}`))} drawn` : ""}.`;
  };
  return { about, formula, say, bondsOf, what: key => what(symbols.get(key)) };
}

// Makes a composited Native structure selectable, in place. box is the
// figure's source region in page points.
export function enlivenMolecule(figure, object, box, textOf) {
  const { atoms, molecules, species, layout } = object.value, words = moleculeWords(object, textOf);
  // An equation's structures by side, each with its number.
  const listed = species?.map(({ side, count, formula, molecules: keys }) => `${side === "reactant" ? "Reactant" : "Product"}: ${count > 1 ? `${count} × ` : ""}${formula ?? words.say(molecules.find(({ key }) => key === keys[0]))}`);
  return enlivenDrawing(figure, box, {
    targets: atoms.filter(({ key, symbol }) => symbol !== "*" && layout.atoms[key]).map(({ key }) => ({ key, box: layout.atoms[key], label: words.what(key) })),
    about: key => ({ text: words.about(key), marks: words.bondsOf(key).flatMap(bond => layout.bonds[bond.key].map(l => shape("polyline", { class: "live-flow-out", points: pointList(l) }))) }),
    hint: "Select an atom to see its bonds.",
    legend: "Formulae count the atoms drawn.",
    summary: molecules.length > 1 ? "Show formulae" : "Show formula", items: listed ?? molecules.map(words.say),
  });
}
