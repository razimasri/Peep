// Physical quantities by name, with their usual symbols and units, for reading
// axis titles such as "mass m / kg" (schema/native-formats.md §5 chart). Named
// per-language data (§11 item 6), keyed by language like intent_cues: rows of
// quantity words, the letters usually printed for them and the units they are
// measured in. Coverage: quantities graphed in Cambridge IGCSE sciences and
// mathematics; it need not be exhaustive.
//
// The table only decides how a title splits; it never rewrites what is stored.
// The quantity keeps the paper's own words, the symbol its printed letter and
// the unit its printed form: a unit printed as a symbol becomes \pu{…}, and a
// unit printed as a word stays as printed (\text{minutes}), never a symbol
// (\pu{min}). Word units are listed only so they count as compatible ("time /
// minutes" is a valid title); papers for younger children may spell units out
// on purpose (owner decision, 2026-12-20).
//
// Units are written in symbols with no prefix where any SI prefix may stand
// ("m/s" also matches "cm/s" and "km/s"; "m/h" matches "km/h"); a quotient may
// equally be printed with negative powers ("m s⁻¹").
export const QUANTITY_NAMES = Object.freeze({
  en: Object.freeze([
    { names: ["time", "time taken", "period", "half-life", "age"], symbols: ["t", "T"], units: ["s", "min", "h"],
      words: ["seconds", "second", "minutes", "minute", "hours", "hour", "days", "day", "weeks", "months", "years", "year", "million years", "billion years"] },
    { names: ["distance", "displacement"], symbols: ["d", "s", "x"], units: ["m"],
      words: ["metres", "centimetres", "millimetres", "kilometres", "miles"] },
    { names: ["length", "width", "thickness", "depth"], symbols: ["l", "L", "w", "x"], units: ["m"],
      words: ["metres", "centimetres", "millimetres", "kilometres"] },
    { names: ["height"], symbols: ["h", "H"], units: ["m"], words: ["metres", "centimetres", "millimetres"] },
    { names: ["extension", "compression"], symbols: ["x", "e"], units: ["m"], words: ["metres", "centimetres", "millimetres"] },
    { names: ["radius"], symbols: ["r"], units: ["m"], words: ["metres", "centimetres"] },
    { names: ["diameter"], symbols: ["d", "D"], units: ["m"], words: ["metres", "centimetres", "millimetres"] },
    { names: ["focal length"], symbols: ["f"], units: ["m"], words: ["centimetres"] },
    { names: ["wavelength"], symbols: ["λ"], units: ["m"], words: ["metres"] },
    { names: ["area", "surface area"], symbols: ["A"], units: ["m²"], words: ["square metres"] },
    { names: ["volume"], symbols: ["V"], units: ["m³", "l", "L"], words: ["litres", "millilitres"] },
    { names: ["speed", "velocity"], symbols: ["v", "u"], units: ["m/s", "m/h", "m/min"],
      words: ["metres per second", "kilometres per hour", "miles per hour"] },
    { names: ["acceleration"], symbols: ["a"], units: ["m/s²"], words: [] },
    { names: ["mass"], symbols: ["m", "M"], units: ["g"], words: ["grams", "kilograms"] },
    { names: ["force", "load", "weight", "resultant force", "friction"], symbols: ["F", "W", "L"], units: ["N"], words: ["newtons"] },
    { names: ["gravitational field strength"], symbols: ["g"], units: ["N/g", "m/s²"], words: [] },
    { names: ["momentum"], symbols: ["p"], units: ["g m/s", "N s"], words: [] },
    { names: ["energy", "work", "work done", "heat"], symbols: ["E", "W", "Q"], units: ["J", "eV"], words: ["joules"] },
    { names: ["power"], symbols: ["P"], units: ["W", "J/s"], words: ["watts"] },
    { names: ["pressure"], symbols: ["p", "P"], units: ["Pa", "N/m²"], words: ["pascals"] },
    { names: ["density"], symbols: ["ρ", "d"], units: ["g/m³", "g/l", "g/L"], words: [] },
    { names: ["temperature"], symbols: ["T", "θ"], units: ["°C", "K"], words: ["degrees Celsius", "kelvin"] },
    { names: ["specific heat capacity"], symbols: ["c"], units: ["J/(g °C)", "J/(g K)"], words: [] },
    { names: ["current"], symbols: ["I"], units: ["A"], words: ["amps", "amperes"] },
    { names: ["voltage", "potential difference", "p.d.", "e.m.f.", "electromotive force"], symbols: ["V", "E"], units: ["V"], words: ["volts"] },
    { names: ["resistance"], symbols: ["R"], units: ["Ω"], words: ["ohms"] },
    { names: ["charge"], symbols: ["Q", "q"], units: ["C"], words: ["coulombs"] },
    { names: ["frequency"], symbols: ["f"], units: ["Hz", "s⁻¹"], words: ["hertz"] },
    { names: ["magnetic field strength", "magnetic flux density"], symbols: ["B"], units: ["T"], words: [] },
    { names: ["concentration"], symbols: ["c"], units: ["mol/m³", "g/m³", "mol/l", "mol/L", "g/l", "g/L"], words: [] },
    { names: ["count rate", "activity"], symbols: ["A", "C", "R"], units: ["Bq"],
      words: ["counts/min", "counts/s", "counts per minute", "counts per second", "becquerels"] },
    { names: ["angle", "angle of incidence", "angle of refraction", "angle of reflection"], symbols: ["θ", "i", "r"], units: ["°"], words: ["degrees"] },
  ]),
});

// Greek letters print as their LaTeX commands; Latin letters as themselves
// (italic in maths, as symbols are printed).
const GREEK = { α: "\\alpha", β: "\\beta", γ: "\\gamma", δ: "\\delta", Δ: "\\Delta", θ: "\\theta", λ: "\\lambda",
  μ: "\\mu", ρ: "\\rho", σ: "\\sigma", φ: "\\phi", ω: "\\omega" };
export const symbolLatex = (letter) => GREEK[letter] ?? letter;

// A printed unit's prefix-free form: base symbol → power, keyed in order
// ("km h⁻¹" and "m/h" are both "h-1 m1"). Null when it has no symbols.
const PREFIXED = new Set(["mol", "Pa", "Hz", "eV", "Wb", "Bq", "m", "g", "s", "A", "J", "W", "N", "V", "C", "F", "Ω", "l", "L", "T"]);
const POWERS = { "¹": 1, "²": 2, "³": 3, "⁴": 4 };
export function unitKey(text) {
  const parts = String(text ?? "").replace(/μ/g, "µ").replace(/[()]/g, " ").split("/"), powers = new Map();
  for (const [index, part] of parts.entries())
    for (const token of part.trim().split(/[\s·.]+/).filter(Boolean)) {
      const match = /^(.+?)(?:\^?([⁻-])?([¹²³⁴1-4]))?$/u.exec(token);
      if (!match) return null;
      let base = match[1];
      if (!PREFIXED.has(base) && PREFIXED.has(base.slice(1)) && "pnµmcdkMG".includes(base[0])) base = base.slice(1);
      const power = (POWERS[match[3]] ?? Number(match[3] ?? 1)) * (match[2] ? -1 : 1) * (index ? -1 : 1);
      powers.set(base, (powers.get(base) ?? 0) + power);
    }
  const key = [...powers].filter(([, p]) => p).sort(([a], [b]) => (a < b ? -1 : 1)).map(([b, p]) => b + p).join(" ");
  return key || null;
}

const tables = new Map();
const table = (language) => {
  if (!tables.has(language))
    tables.set(language, (QUANTITY_NAMES[language] ?? []).map((row) => ({
      ...row,
      keys: new Set(row.units.map(unitKey)),
      wordSet: new Set(row.words.map((word) => word.toLowerCase())),
      patterns: row.names.map((name) => new RegExp("(?:^|[^\\p{L}.])" + name.replace(/[.]/g, "\\.") + "(?![\\p{L}])", "u")),
    })));
  return tables.get(language);
};

// The rows a quantity phrase names ("length of spring" → length), or [].
export const quantityRows = (phrase, language = "en") => {
  const text = String(phrase ?? "").toLowerCase().trim();
  return text ? table(language).filter((row) => row.patterns.some((pattern) => pattern.test(text))) : [];
};
// Whether a printed unit (symbols or words) measures one of these rows.
export const unitFits = (rows, unit) => {
  const words = String(unit ?? "").trim().toLowerCase().replace(/\s*\/\s*/g, "/"), key = unitKey(unit);
  return rows.some((row) => row.wordSet.has(words) || (key !== null && row.keys.has(key)));
};
// Whether a letter is a usual symbol of one of these rows (of any row when
// rows is omitted).
export const symbolFits = (rows, letter, language = "en") =>
  (rows ?? table(language)).some((row) => row.symbols.includes(letter));
