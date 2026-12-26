// Live electron diagrams (schema/native-formats.md D11 level 3): the Native
// drawing of a `complete` electron_diagram (electrons.js) with atoms to select.
// An atom marks its electrons and reads out how many are drawn on each shell or
// beside its symbol, and what it shares. Counts are the drawing's, right or
// wrong; nothing is worked out for the student. Host code.
import { enlivenDrawing, shape } from "./live-flow-graph.js";
import { electronObject } from "./electrons.js";

export const liveElectronObject = electronObject;

const NAMES = { H: "hydrogen", He: "helium", Li: "lithium", Be: "beryllium", B: "boron", C: "carbon", N: "nitrogen", O: "oxygen", F: "fluorine", Ne: "neon", Na: "sodium", Mg: "magnesium",
  Al: "aluminium", Si: "silicon", P: "phosphorus", S: "sulfur", Cl: "chlorine", Ar: "argon", K: "potassium", Ca: "calcium", Br: "bromine", I: "iodine" };
const MARKS = { dot: ["dot", "dots"], cross: ["cross", "crosses"], circle: ["open circle", "open circles"] };
const SHELLS = ["first", "second", "third", "fourth", "fifth", "sixth"];
const and = words => words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
const total = list => list.reduce((sum, { count }) => sum + count, 0);
const drawn = list => and(list.map(({ mark, count }) => `${count} ${MARKS[mark][count === 1 ? 0 : 1]}`));

// The diagram in words. textOf(block_id) gives a linked block's text.
export function electronWords(object, textOf) {
  const { atoms, bonds } = object.value, symbols = new Map(atoms.map(({ key, symbol }) => [key, symbol]));
  const what = key => NAMES[symbols.get(key)] ?? symbols.get(key) ?? "atom";
  const bondsOf = key => bonds.filter(({ between }) => between.includes(key));
  const name = key => (object.links ?? []).filter(link => link.role === "label" && link.element_key === key)
    .map(link => String(textOf(link.block_id) ?? "").replace(/\s+/g, " ").trim()).filter(Boolean).join(" ");
  const say = key => {
    const atom = atoms.find(item => item.key === key), shared = bondsOf(key), said = [];
    if (atom.shells) atom.shells.forEach((shell, i) => {
      const outer = i === atom.shells.length - 1, which = atom.shells.length > 1 ? `${SHELLS[i] ?? `${i + 1}th`} shell` : "shell drawn";
      // An outer shell with nothing but shared electrons is not empty.
      if (shell.length || !outer || !shared.some(bond => bond.shared.length)) said.push(`${which}: ${shell.length ? drawn(shell) : "empty"}`);
    });
    else {
      const lone = new Map();
      for (const { mark, count } of atom.lone ?? []) lone.set(mark, (lone.get(mark) ?? 0) + count);
      said.push(lone.size ? `${drawn([...lone].map(([mark, count]) => ({ mark, count })))} not shared` : "none unshared");
    }
    if (atom.holds) said.unshift(`nucleus: ${atom.holds}`);
    if (atom.particles) said.unshift(`nucleus: ${and(atom.particles.map(({ sign, count }) => `${count} ${sign === "none" ? "empty" : `“${sign.replace("-", "−")}”`} circle${count === 1 ? "" : "s"}`))}`);
    // The same sharing with several atoms is said once.
    const sharing = new Map();
    for (const bond of shared) {
      const phrase = `${bond.shared.length ? `${drawn(bond.shared)} shared` : "nothing drawn in the overlap"} with |${what(bond.between.find(other => other !== key))}`;
      sharing.set(phrase, (sharing.get(phrase) ?? 0) + 1);
    }
    for (const [phrase, times] of sharing) said.push(phrase.replace("|", times > 1 ? `each of ${times} atoms of ` : ""));
    const around = total(atom.shells ? atom.shells.at(-1) ?? [] : atom.lone ?? []) + shared.reduce((sum, bond) => sum + total(bond.shared), 0);
    if (shared.some(bond => bond.shared.length)) said.push(`${around} in its outer shell with the shared ones`);
    const ion = [atom.brackets ? "in brackets" : "", atom.charge ? `charge ${atom.charge.replace("-", "−")}` : ""].filter(Boolean);
    const title = name(key) || what(key);
    return `${title[0].toUpperCase()}${title.slice(1)}${ion.length ? ` (${ion.join(", ")})` : ""}: ${said.join("; ")}.`;
  };
  return { say, what, bondsOf };
}

// Makes a composited Native electron diagram selectable, in place. box is the
// figure's source region in page points.
export function enlivenElectrons(figure, object, box, textOf) {
  const { atoms, layout } = object.value, words = electronWords(object, textOf);
  return enlivenDrawing(figure, box, {
    targets: atoms.filter(({ key }) => layout.atoms[key].box).map(({ key }) => ({ key, box: layout.atoms[key].box, label: words.what(key) })),
    about: key => {
      const own = new Set([key, ...words.bondsOf(key).map(bond => bond.key)]);
      return { text: words.say(key), marks: (layout.marks ?? []).filter(({ on }) => own.has(on))
        .map(({ at: [cx, cy], size, on }) => shape("circle", { class: on === key ? "live-flow-out" : "live-flow-in", cx, cy, r: size / 2 + 2 })) };
    },
    hint: "Select an atom to count its electrons.",
    legend: "Counts are of the electrons drawn. Shared ones are ringed with dashes.",
    summary: "Show electrons", items: atoms.map(({ key }) => words.say(key)),
  });
}
