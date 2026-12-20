// Validity of native-format values (schema/native-formats.md §3, §7.3): computed
// on demand, never stored, never part of extraction. A validator says "valid",
// "invalid" with findings, or "unchecked" when the value is outside what it
// understands. A false "invalid" is worse than "unchecked", so every parsing gap
// is unchecked.
import { validators } from "../whiskers/versions.js";

const ELEMENTS = new Set((
  "H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr " +
  "Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu " +
  "Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr D T"
).split(" "));

const result = (id, status, findings = []) => ({
  validator: id + "@" + validators[id].version, status, findings,
});

// The content of \ce{…} / \pu{…}, or the value itself when unwrapped.
const inner = (value, marker) => {
  const text = String(value ?? "").trim();
  return text.startsWith(marker) && text.endsWith("}") ? text.slice(marker.length, -1).trim() : text;
};

// ---------- mhchem ----------
class Unknown extends Error {}
const bad = () => { throw new Unknown(); };

// Atom counts of a formula body (no coefficient, charge or state), multiplied.
function parseGroup(text) {
  const counts = new Map();
  let i = 0;
  const add = (map, factor) => { for (const [k, n] of map) counts.set(k, (counts.get(k) ?? 0) + n * factor); };
  const number = () => {
    const m = /^\d+/.exec(text.slice(i));
    if (!m) return 1;
    i += m[0].length;
    return Number(m[0]);
  };
  while (i < text.length) {
    const c = text[i];
    if (c === "(" || c === "[") {
      const close = c === "(" ? ")" : "]";
      let depth = 0, j = i;
      for (; j < text.length; j++) {
        if (text[j] === c) depth++;
        else if (text[j] === close && --depth === 0) break;
      }
      if (j >= text.length) bad();
      const sub = parseGroup(text.slice(i + 1, j));
      i = j + 1;
      add(sub, number());
    } else if (/[A-Z]/.test(c)) {
      let symbol = c;
      if (/[a-z]/.test(text[i + 1] ?? "") && ELEMENTS.has(c + text[i + 1])) symbol += text[i + 1];
      else if (!ELEMENTS.has(c)) bad();
      i += symbol.length;
      add(new Map([[symbol, 1]]), number());
    } else bad();
  }
  if (!counts.size) bad();
  return counts;
}

// One species such as "2 Cu^2+", "CuSO4.5H2O", "H2SO4(aq)", "e-": its atoms,
// charge and coefficient.
function parseSpecies(raw) {
  let text = raw.trim(), coefficient = 1;
  const lead = /^(\d+(?:\.\d+)?(?:\/\d+)?)\s*(?=\S)/.exec(text);
  if (lead) {
    const [a, b] = lead[1].split("/");
    coefficient = b ? Number(a) / Number(b) : Number(a);
    text = text.slice(lead[0].length);
  }
  if (!text) bad();
  text = text.replace(/\((?:s|l|g|aq)\)$/, "");
  let charge = 0;
  if (/^e(?:\^?\{?-\}?)?$/.test(text) && /-$|-\}$/.test(text)) return { atoms: new Map(), charge: -1, coefficient, electron: true };
  const ch = /\^\{?(\d*)([+-])\}?$/.exec(text) ?? /(?<=[A-Za-z)\]\d])(\d*)([+-])$/.exec(text);
  if (ch) {
    // "Na+" or "Cu^2+"; a bare trailing digit with sign without ^ ("SO42-") is ambiguous.
    if (!text.includes("^") && ch[1]) bad();
    charge = (ch[1] ? Number(ch[1]) : 1) * (ch[2] === "+" ? 1 : -1);
    text = text.slice(0, ch.index);
  }
  if (/[^A-Za-z0-9()[\].·*]/.test(text) || /[a-z]{3}/.test(text.replace(/\((?:aq)\)/g, ""))) bad();
  const atoms = new Map();
  // Hydrate parts are separated by . · * at the top level.
  const parts = []; let depth = 0, cur = "";
  for (const c of text) {
    if ("([".includes(c)) depth++;
    else if (")]".includes(c)) depth--;
    if (depth === 0 && /[.·*]/.test(c)) { parts.push(cur); cur = ""; } else cur += c;
  }
  parts.push(cur);
  for (const part of parts) {
    const m = /^(\d+)?(.*)$/.exec(part);
    const factor = m[1] && parts.length > 1 ? Number(m[1]) : 1;
    const body = parts.length > 1 ? m[2] : part;
    for (const [k, n] of parseGroup(body)) atoms.set(k, (atoms.get(k) ?? 0) + n * factor);
  }
  return { atoms, charge, coefficient };
}

const ARROW = /\s*(<=>>?|<<=>|<->|<-->|<--|-->|->|<-|=)\s*/;

function validateMhchem(value) {
  const body = inner(value, "\\ce{");
  const id = "mhchem";
  if (!body || /[\\{}$]/.test(body.replace(/\^\{[^{}]*\}/g, "")) || /->\s*[[{]/.test(body)) return result(id, "unchecked");
  try {
    const sides = body.split(ARROW).filter((_, index) => index % 2 === 0);
    if (sides.length > 2) return result(id, "unchecked");
    const parsed = sides.map(side => side.split(/\s+\+\s+/).map(parseSpecies));
    if (parsed.length === 1) return result(id, "valid");
    const total = side => {
      const atoms = new Map(); let charge = 0;
      for (const sp of side) {
        for (const [k, n] of sp.atoms) atoms.set(k, (atoms.get(k) ?? 0) + n * sp.coefficient);
        charge += sp.charge * sp.coefficient;
      }
      return { atoms, charge };
    };
    const [l, r] = parsed.map(total);
    const diffs = [];
    for (const k of [...new Set([...l.atoms.keys(), ...r.atoms.keys()])]) {
      const a = l.atoms.get(k) ?? 0, b = r.atoms.get(k) ?? 0;
      if (Math.abs(a - b) > 1e-9) diffs.push(k + " " + a + "→" + b);
    }
    if (Math.abs(l.charge - r.charge) > 1e-9) diffs.push("charge " + l.charge + "→" + r.charge);
    return diffs.length ? result(id, "invalid", [diffs.join(", ") + ": unbalanced"]) : result(id, "valid");
  } catch (error) {
    if (error instanceof Unknown) return result(id, "unchecked");
    throw error;
  }
}

// ---------- quantity ----------
const PREFIXES = ["da", "Y", "Z", "E", "P", "T", "G", "M", "k", "h", "d", "c", "m", "µ", "μ", "u", "n", "p", "f"];
const BASES = new Set([
  "m", "g", "s", "A", "K", "mol", "cd", "Hz", "N", "Pa", "J", "W", "C", "V", "F", "Ω", "S", "Wb", "T", "H",
  "eV", "L", "l", "cal", "t", "Bq", "Gy", "Sv", "lm", "lx", "°C", "°", "u", "Da", "rad", "bar", "M",
]);
// Whole units that take no prefix.
const FIXED = new Set(["min", "h", "d", "yr", "atm", "mmHg", "ppm", "rpm", "%", "K", "°C", "°", "min", "kWh", "dB", "AU", "ly", "pc"]);

function knownUnit(name) {
  if (FIXED.has(name) || BASES.has(name)) return true;
  return PREFIXES.some(p => name.startsWith(p) && BASES.has(name.slice(p.length)) && name.length > p.length);
}

function validateQuantity(value) {
  const id = "quantity";
  let body = inner(value, "\\pu{").replace(/\\mu\s?/g, "µ");
  if (!body || /[\\{}$]/.test(body.replace(/\^\{-?\d+\}/g, "")) || /\s-\s|\s–\s/.test(body)) return result(id, "unchecked");
  const NUM = /^(?:[+\-−–]?(?:\d{1,3}(?:[ \u2009\u202f]\d{3})+|\d+)(?:\.\d+)?|10\^-?\d+)(?:[eE][+\-−–]?\d+|\s*(?:[x×]|\\times)\s*10\^-?\d+)?/;
  const hasNumber = /^[+\-−–]?\d/.test(body);
  if (hasNumber) {
    const m = NUM.exec(body);
    if (!m) return result(id, "unchecked");
    body = body.slice(m[0].length).trim();
  }
  if (!body) return hasNumber ? result(id, "valid") : result(id, "unchecked");
  const findings = [];
  for (const token of body.split(/[\s/]+/).filter(Boolean)) {
    const m = /^([^\^]+?)(?:\^-?\d+|\^\{-?\d+\}|[⁻]?[¹²³⁴⁰-⁹]+)?$/.exec(token);
    if (!m || /[^\p{L}°%Ωµμ]/u.test(m[1])) return result(id, "unchecked");
    if (!knownUnit(m[1])) findings.push("unknown unit \"" + m[1] + "\"");
  }
  return findings.length ? result(id, "invalid", findings) : result(id, "valid");
}

const VALIDATORS = { mhchem: validateMhchem, quantity: validateQuantity };

// The validity object of a value in a format, or null if the format has no validator.
export function validate(format, value) {
  return VALIDATORS[format]?.(value) ?? null;
}
