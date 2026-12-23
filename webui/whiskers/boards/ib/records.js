// IB Diploma details of the relational projection (records.js): the board's
// syllabus, assessment format and printed maximum mark.
import { subjects } from "../../ib-identification.js";
// An option, region or time zone, as the paper's key has it.
export { paperVariant as variant } from "../../ib-identification.js";

// "sports, exercise and health science" → "Sports, Exercise and Health Science".
const titles = Object.fromEntries(Object.entries(subjects).map(([name, code]) =>
  [code, name.replace(/\p{L}+/gu, (word) => word === "and" ? word : word[0].toUpperCase() + word.slice(1))]));

// A subject outside the list keeps the name its cover printed.
export const syllabus = (code, name = null) => ({
  awarding_body: "IB",
  code,
  qualification: "IBDP",
  title: titles[code] ?? name ?? code,
});

export const format = (pipeline) => pipeline === "written"
  ? { key: "ib-written", description: "IB written paper", tier: null }
  : { key: "ib-mcq", description: "IB multiple choice", tier: null };

// "The maximum mark for this examination paper is [40 marks]." From 2025:
// "The maximum mark for paper 1A is [40 marks]." (and a combined 1A and 1B total).
// Translations (M25): "Die Höchstpunktzahl für diese Prüfungsklausur ist [110 Punkte]",
// "Die maximal erreichbare Punktzahl für Klausur 1A ist [40 Punkte]", "Le nombre
// maximum de points pour cette épreuve d’examen est de [80 points]", "La puntuación
// máxima para la prueba 1A es [40 puntos]".
export function maximumMarks(cover) {
  const match = cover.replace(/\s+/g, " ")
    .match(/maximum mark for (?:this examination paper|paper \w+) is \[?(\d+)|(?:Höchstpunktzahl|maximal erreichbare Punktzahl) für (?:diese (?:Prüfungs)?klausur|Klausur \w+) ist \[?(\d+)|nombre maximum de points pour (?:cette épreuve(?: d’examen)?|l’épreuve \w+) est(?: de)? \[?(\d+)|puntuación máxima para (?:esta prueba(?: de examen)?|la prueba \w+) es \[?(\d+)/i);
  return match ? Number(match.slice(1).find(Boolean)) : null;
}
