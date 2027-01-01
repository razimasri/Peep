// Native chart axes (schema/native-formats.md §5): the axes, numeric ticks,
// captions and printed grid of a written graph, from its labels and strokes,
// or the single axis of a number line.
// Pure: geometry in, a "chart" value out. Any rule that fails gives null; a
// plotted line or points make the reading partial, never a guess.
import { rowsOf } from "./near.js";
import { unitOnly } from "./quantities.js";
import { quantityRows, symbolLatex, unitFits } from "./quantity-names.js";
import { lineSegments } from "./written-tables.js";
import { transformPoint } from "./geometry.js";
import { isItalic } from "./text-styles.js";
import { paleInk } from "./drawing-geometry.js";

// A leading "+" (signed scales: "−2 … 0 … +2") is the number itself; it must
// touch the digits, so a separate "+" set apart from a number is no sign. A
// minus may be set a space apart ("– 4", Cambridge mathematics).
const NUMBER = /^(?:([−–-])\s?|\+)?(\d+)(?:\.(\d+))?$/;
// Digit groups of three after the first ("10 000", "25 000 000"): read as one
// number only for a label whose spaces are narrow (input label.grouped, from
// groupedDigits), never for a run of tick labels set as one label ("0 1 2 3").
const GROUPED = /^[−–+-]?\d{1,3}(?: \d{3})+(?:\.\d+)?$/;
// A class interval or bound printed in place of a category name ("20.0–20.9",
// "≥ 30", "40+"): numbers joined by a dash, or one number with a sign of
// comparison before or a plus after it.
const INTERVAL = /^(?:[<>≤≥⩽⩾]\s*[−–-]?\d[\d.,]*|[−–-]?\d[\d.,]*(?:\s*[–—-]\s*[−–-]?\d[\d.,]*|\s*\+))$/u;
const round = (value, places = 3) => Math.round(value * 10 ** places) / 10 ** places;
const union = (boxes) => [
  Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])),
  Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3])),
];
// A minus may be a dash with one (thin) space after it ("– 8": Cambridge
// mathematics graphs).
const number = (text, grouped = false) => {
  // Degrees on a trigonometric axis ("180°").
  text = String(text ?? "").replace(/(?<=\d)\s?°$/, "");
  // A year with the star of a footnote ("2021*").
  text = text.replace(/^\s*((?:19|20)\d\d)\s?\*\s*$/, "$1");
  const value = String(text).trim().replace(/^([−–-])\s(?=\d)/, "$1");
  const match = NUMBER.exec(grouped && GROUPED.test(value) ? value.replace(/ /g, "") : value);
  if (!match || match[2].length + (match[3]?.length ?? 0) > 12) return null;
  const places = match[3]?.length ?? 0;
  return { int: Number(match[2] + (match[3] ?? "")) * (match[1] ? -1 : 1), places };
};
// The canonical decimal string of an integer scaled by 10^places.
function decimal(int, places) {
  const digits = String(Math.abs(int)).padStart(places + 1, "0");
  const text = places ? digits.slice(0, -places) + "." + digits.slice(-places) : digits;
  return (int < 0 ? "-" : "") + (text.includes(".") ? text.replace(/\.?0+$/, "") : text);
}
// A caption's unit: an SI unit as \pu{…}, a percentage as \%, and, where the
// caption's form says it is the unit (after "quantity /", in brackets after
// the quantity, or under a fraction bar), up to three words ("arbitrary
// units", "counts / min", "seconds") as \text{…}.
const captionUnit = (text, words) => {
  const value = text.trim();
  if (value === "%") return "\\%";
  // A percentage of a named whole ("% of total"), where words may be the unit.
  const share = words && /^%\s+of\s+(\p{L}+(?:\s+\p{L}+)?)$/u.exec(value);
  if (share) return "\\%\\text{ of " + share[1] + "}";
  // An amount of money ("$", "US$ million").
  if (/^\p{Lu}{0,3}[$£€¥](?:\s*(?:thousand|million|billion|trillion|bn|mn?))?$/u.test(value)) return "\\text{" + value.replace("$", "\\$") + "}";
  // A multiple of a unit, its multiplier kept as printed: a power of ten
  // ("× 10⁻³ mol") or, where words may be the unit, a number word ("thousand km²").
  const many = /^((?:×\s*)?10[⁻⁺]?[⁰¹²³⁴⁵⁶⁷⁸⁹]+\s*)(\S.*)$/u.exec(value) ??
    (words ? /^((?:hundred|thousand|million|billion|trillion)\s+)(\S.*)$/u.exec(value) : null), of = many && unitOnly(many[2]);
  if (of) return "\\text{" + many[1] + "}" + of;
  return unitOnly(value) ?? (words && /^\p{L}+(?:\s*\/\s*\p{L}+|\s+\p{L}+){0,2}$/u.test(value)
    ? "\\text{" + value.replace(/\s*\/\s*/g, "/") + "}" : null);
};
// An axis title: quantity words, an optional symbol, then the unit
// (schema/native-formats.md §5). The quantity table (quantity-names.js) says
// whether a last letter is the quantity's symbol ("mass m / kg") or starts its
// unit ("speed m / s" is speed in m/s): first a symbol of the named quantity
// with a fitting unit, then a fitting unit that takes the letter in; else the
// only reading that forms (a letter and a unit, or a longer unit); else an
// italic letter is a symbol; else the printed title is kept whole. A lone
// letter before a unit ("t / s") is a symbol.
// quantity, unitText: the printed parts; joined: the unit the last word would
// start ("m / s"), or null where the form cannot join them (brackets, "in",
// stacked lines); words: whether a unit may be words ("minutes").
const LETTER = /^\p{L}$/u;
function splitTitle(quantity, unitText, { joined = null, words = true, italic, printed }) {
  const unit = captionUnit(unitText, words), tokens = quantity.trim().split(/\s+/),
    last = tokens.at(-1), rest = tokens.slice(0, -1).join(" ");
  const symbol = (latex) => ({ ...(rest ? { quantity: rest } : {}), symbol: symbolLatex(latex), unit });
  if (tokens.length === 1) return !unit ? null : LETTER.test(last) ? symbol(last) : { quantity: last, unit };
  // A letter after "of" names a thing ("price of X"), not the quantity.
  const lettered = LETTER.test(last) && /\p{L}/u.test(rest) && !/\bof$/i.test(rest), longer = joined && unitOnly(joined);
  if (!lettered && !longer) return unit ? { quantity: quantity.trim(), unit } : null;
  const rows = quantityRows(rest), symbolRows = rows.filter((row) => row.symbols.includes(last));
  if (lettered && unit && unitFits(symbolRows, unitText)) return symbol(last);
  if (longer && unitFits(rows, joined)) return { quantity: rest, unit: longer };
  const asSymbol = lettered && Boolean(unit);
  if (asSymbol !== Boolean(longer)) return asSymbol ? symbol(last) : { quantity: rest, unit: longer };
  if (asSymbol && italic?.has(last)) return symbol(last);
  return asSymbol ? { title: printed } : null;
}
const parseCaption = (text, italic) => {
  const value = text.trim(), whole = captionUnit(value, false);
  if (whole) return { unit: whole };
  const slash = /^(.*?\p{L}.*?)\s+\/\s+(.+)$/u.exec(value) ?? /^(.*?\p{L}.*?)\s*\/\s*(.+)$/u.exec(value);
  const sliced = slash && splitTitle(slash[1], slash[2],
    { joined: slash[1].trim().split(/\s+/).at(-1) + " / " + slash[2], italic, printed: value });
  if (sliced) return sliced;
  const bracket = /^(.*?\p{L}.*?)\s*[(\[]\s*([^()\[\]]+?)\s*[)\]]$/u.exec(value);
  // A lone letter in brackets that is no unit is a symbol: kept as printed ("Mark (x)").
  if (bracket && LETTER.test(bracket[2]) && !unitOnly(bracket[2])) return { title: value };
  const
    found = bracket && splitTitle(bracket[1], bracket[2], { italic, printed: value });
  if (found) return { ...found, form: "bracket" };
  const bare = /^[(\[]\s*([^()\[\]]+?)\s*[)\]]$/.exec(value),
    inner = bare && unitOnly(bare[1]);
  if (inner) return { unit: inner };
  // An amount of money may follow its quantity with nothing between ("earnings $").
  const paid = /^([\p{L} ]*\p{L})\s+([$£€¥])$/u.exec(value);
  if (paid) return { quantity: paid[1], unit: captionUnit(paid[2], false) };
  // "temperature in °C": only a unit that measures the named quantity, as
  // "in" is also plain English ("number of people in group A").
  const within = /^(.*\p{L}.*?)\s+in\s+(\S.*)$/u.exec(value),
    read = within && splitTitle(within[1], within[2], { italic, printed: value });
  return read?.unit && unitFits(quantityRows(read.quantity), within[2]) ? { ...read, form: "in" } : null;
};
// Words over a unit with nothing else: one to eight words, no slash; up to
// twelve in a title set over several lines.
// A time of day as a tick label ("14 30", "09:00"): minutes after midnight.
const CLOCK = /^([01]\d|2[0-3])[ :.]([0-5]\d)$/;
const QUANTITY_WORDS = /^(?=.*\p{L})[\p{L}\p{N}-]+(?:\s+[\p{L}\p{N}-]+){0,7}$/u;
const STACKED_WORDS = /^(?=.*\p{L})[\p{L}\p{N}-]+(?:\s+[\p{L}\p{N}-]+){0,11}$/u;
// The lines of a title as one text; a hyphen at a line's end stays, with no space.
const joinLines = (texts) => texts.reduce((all, text) => all + (/\p{L}-$/u.test(all) ? "" : " ") + text).trim();
// Names of places on an axis, one or several set as one label ("Q₂ Q₃", "80 100").
const PLACES = /^(?:(?:\p{Lu}(?:\p{Lu}{0,3}[\d₀-₉])?|\d+(?:\.\d+)?)(?:\s|$))+$/u;
// Text that may be an axis title, by its form: words or a quantity with its
// unit, never a sentence, a question, a figure's number ("Fig. 2.4"), a part
// label, marks or a number.
export const titleLike = (value) => value.length <= 76 && /\p{L}/u.test(value) && !/[.?:;,/]$/.test(value) && value.split(/\s+/).length <= 12 &&
  !/^(?:Fig(?:ure)?|Table)\.?\s*\d|^Sources?\s*:/i.test(value) && !/^[(\[](?:\d+|\p{Ll}|[ivx]+)[)\]]/u.test(value) && !/^key$|^[*†]/i.test(value);
// What names an axis at its end: a letter, or a function or power of one ("ln y", "x²").
const END_SYMBOL = /^(?:(ln|lg|log)\s*)?(\p{L})([²³])?$/u;
const endLatex = (text) => {
  const [, name, letter, power] = END_SYMBOL.exec(text);
  return (name ? "\\" + name + " " : "") + symbolLatex(letter) + (power ? "^" + (power === "²" ? 2 : 3) : "");
};

// Fit the labelled values (scaled integers) to positions along one axis. Four
// or more values may skip whole steps of the progression (no "0" where the
// other axis crosses): their positions then confirm the scale.
function fit(candidates, tolerance) {
  const sorted = [...candidates].sort((a, b) => a.int - b.int);
  if (sorted.length < 3 || sorted.some((c, i) => i && c.int === sorted[i - 1].int)) return null;
  let scale = "linear";
  const steps = sorted.slice(1).map((c, i) => c.int - sorted[i].int), diff = Math.min(...steps);
  if (steps.some((step) => step !== diff)) {
    if (sorted.every((c, i) => c.int > 0 && (!i || i === sorted.length - 1 ||
      sorted[i + 1].int * sorted[i - 1].int === c.int ** 2))) scale = "log";
    else if (sorted.length < 4 || steps.some((step) => step % diff)) return null;
  }
  const u = (c) => (scale === "log" ? Math.log10(c.int) : c.int),
    first = sorted[0], last = sorted.at(-1),
    slope = (last.pos - first.pos) / (u(last) - u(first));
  const error = Math.max(...sorted.map((c) => Math.abs(c.pos - (first.pos + slope * (u(c) - u(first))))));
  return error <= tolerance ? { sorted, scale, u, first, slope, step: diff, error } : null;
}

// A few numbers printed where the paper needs them ("-4", "0", "3" at the ends
// of a graph to sketch; "0", "49" on a speed-time graph): the 0 stands where the
// other axis crosses and every other number at a mark or a guide of its own
// (marks: their positions along the axis); three or more must lie in proportion.
function sparseFit(candidates, across, marks, tolerance) {
  const placed = candidates.map((c) => {
    if (c.int === 0) return Math.abs(c.pos - across) <= Math.max(1.5, c.label.height) ? { ...c, pos: across } : null;
    const at = c.digits ?? c.pos, reach = c.label.height / 2;
    const near = marks.filter((m) => Math.abs(m - at) <= reach || Math.abs(m - c.pos) <= reach).sort((a, b) => Math.abs(a - at) - Math.abs(b - at))[0];
    return near === undefined || Math.abs(near - across) <= 1 ? null : { ...c, pos: near };
  });
  if (placed.length < 2 || placed.includes(null)) return null;
  const sorted = placed.sort((a, b) => a.int - b.int), first = sorted[0], last = sorted.at(-1), u = (c) => c.int;
  if (sorted.some((c, i) => i && c.int === sorted[i - 1].int)) return null;
  const slope = (last.pos - first.pos) / (last.int - first.int);
  // Where no 0 is printed (an "O" stands there), the others put it on the other axis.
  if (!placed.some((c) => c.int === 0) && Math.abs(first.pos - slope * first.int - across) > tolerance) return null;
  const error = Math.max(...sorted.map((c) => Math.abs(c.pos - (first.pos + slope * (c.int - first.int)))));
  const step = sorted[1].int - first.int, even = sorted.length >= 3 && sorted.every((c, i) => !i || c.int - sorted[i - 1].int === step);
  return error <= tolerance ? { sorted, scale: "linear", u, first, slope, step: even ? step : null, error } : null;
}

// Category labels along one axis of a bar chart: under the x axis (lines set
// one under another, touching, join), or left of the y axis; two or more,
// evenly spaced (within a third of the smallest step), none numeric or a lone
// lower-case letter (an axis variable); words, or class intervals or bounds
// ("20.0–20.9", "≥ 30"). Labels may be set at a slant. Null when they are not.
// Names one under another beside the y axis at plain line spacing are a title
// set over several lines ("rate of an / enzyme-controlled / reaction") unless
// a bar or a tick mark stands on that axis (marked).
function categories(labels, name, hx, vy, marked) {
  // A slanted label's box is no measure of its line height: its font size is.
  const height = (label) => (label.direction && label.size ? label.size : label.height);
  const placed = labels.filter((label) => {
    const [x0, y0, x1, y1] = label.lineBox, h = height(label);
    return (label.name || !number(label.text) && (/\p{L}/u.test(label.text) || INTERVAL.test(label.text))) && !/^\p{Ll}$/u.test(label.text) && (name === "x"
      ? y0 >= hx.at - 1 && y0 - hx.at <= 2 * h && hx.lo - 1.5 <= (x0 + x1) / 2 && (x0 + x1) / 2 <= hx.hi + 1.5
      : x1 <= vy.at + 1.5 && vy.at - x1 <= 3 * h && vy.lo - 1.5 <= (y0 + y1) / 2 && (y0 + y1) / 2 <= vy.hi + 1.5);
  }).sort((a, b) => a.lineBox[1] - b.lineBox[1]);
  // The x categories hang from the line nearest the axis; the y categories
  // end at one right edge. A caption further off is not one of them.
  const top = Math.min(...placed.map((l) => l.lineBox[1])), right = Math.max(...placed.map((l) => l.lineBox[2]));
  const starts = placed.filter((l) => (name === "x" ? l.lineBox[1] - top <= 0.3 * height(l) : right - l.lineBox[2] <= height(l)));
  const run = name === "x" ? shortRun(starts) : null;
  if (run) return run;
  const groups = [];
  for (const label of placed) {
    const group = groups.find(({ labels: list }) => {
      const last = list.at(-1).lineBox;
      return label.lineBox[1] - last[3] <= 0.05 * height(label) && label.lineBox[1] > (last[1] + last[3]) / 2 &&
        Math.min(label.lineBox[2], last[2]) > Math.max(label.lineBox[0], last[0]);
    });
    if (group) group.labels.push(label);
    else if (starts.includes(label)) groups.push({ labels: [label] });
  }
  // Names of two lines set wider ("United" over "States") among names much further apart.
  if (name === "y" && groups.length > 2) {
    const ordered = [...groups].sort((p, q) => p.labels[0].lineBox[1] - q.labels[0].lineBox[1]), top = (g) => g.labels[0].lineBox[1], close = (i) => top(ordered[i + 1]) - top(ordered[i]) <= 1.9 * height(ordered[i].labels[0]);
    const gaps = ordered.slice(1).map((_, i) => close(i));
    if (gaps.includes(true) && !gaps.some((v, i) => v && gaps[i + 1]) && ordered.slice(1).every((g, i) => gaps[i] || top(g) - top(ordered[i]) >= 2.5 * height(g.labels[0])))
      for (let i = gaps.length - 1; i >= 0; i--) if (gaps[i]) { ordered[i].labels.push(...ordered[i + 1].labels); groups.splice(groups.indexOf(ordered[i + 1]), 1); }
  }
  if (groups.length < 2) return null;
  // A name may run on over more lines, each centred right under the last
  // ("construction, / agriculture / and / unpaved / roads").
  if (name === "x") for (const label of labels.filter((l) => !placed.includes(l) && /\p{L}/u.test(l.text)).sort((a, b) => a.lineBox[1] - b.lineBox[1])) {
    const [a0, b0, a1] = label.lineBox;
    groups.find(({ labels: list }) => {
      const [c0, , c1, d1] = list.at(-1).lineBox;
      return list.length > 1 && Math.abs(b0 - d1) <= 0.3 * height(label) && b0 - d1 <= 0.05 * height(label) && Math.abs(a0 + a1 - c0 - c1) <= 6;
    })?.labels.push(label);
  }
  // Second words side by side under two or more of the names, each centred under
  // its own, are theirs, however the lines stand apart (written_chart 34).
  if (name === "x") {
    const under = labels.filter((label) => !groups.some((group) => group.labels.includes(label)) && /\p{L}|^(?:19|20)\d\d$/u.test(label.text)).flatMap((label) => {
      const [a0, b0, a1] = label.lineBox, group = groups.find(({ labels: list }) => {
        const [c0, , c1, d1] = list.at(-1).lineBox;
        return list.length === 1 && Math.abs(b0 - d1) <= (/\p{L}/u.test(label.text) ? 0.5 : 1.2) * height(label) && Math.abs(a0 + a1 - c0 - c1) <= 6;
      });
      return group ? [{ label, group }] : [];
    });
    // A lone one right under its name, well off the middle where the axis's title would stand, is too.
    const [only] = under, off = only && union(only.group.labels.map((l) => l.lineBox)), mid = (b) => (b[0] + b[2]) / 2;
    if (under.length === 1 && Math.abs(mid(off) - mid(only.label.lineBox)) <= 1 && only.label.lineBox[1] - off[3] <= 0.3 * height(only.label) && Math.abs(mid(off) - (hx.lo + hx.hi) / 2) > 0.1 * (hx.hi - hx.lo)) only.group.labels.push(only.label);
    if (under.length > 1 && under.every(({ label }) => Math.abs(label.lineBox[1] - under[0].label.lineBox[1]) <= 1) && new Set(under.map(({ group }) => group)).size === under.length)
      for (const { label, group } of under) group.labels.push(label);
  }
  // Names printed over two lines, the second a number ("bottom / 20%"): one
  // number centred just under every name.
  const seconds = name !== "x" ? [] : groups.map(({ labels: list }) => labels.filter((label) => {
    const above = list.at(-1).lineBox, [x0, y0, x1] = label.lineBox;
    return list.length === 1 && !placed.includes(label) && /%$|^(?:19|20)\d\d$/.test(label.text) && Math.abs(x0 + x1 - above[0] - above[2]) <= 6 && y0 > (above[1] + above[3]) / 2 && y0 - above[3] <= 0.5 * height(label);
  }));
  if (seconds.length && seconds.every((found) => found.length === 1)) groups.forEach((group, i) => group.labels.push(seconds[i][0]));
  for (const group of groups) {
    const box = union(group.labels.map((l) => l.lineBox));
    group.text = group.labels.map((l) => l.text).join(" ");
    group.pos = name === "x" ? (box[0] + box[2]) / 2 : (box[1] + box[3]) / 2;
  }
  // Names of unlike lengths at one slant each end (or begin) at their place, so
  // their middles are not even: the end by the axis is (written_chart 43).
  if (name === "x" && groups.length > 2 && groups.every(({ labels: [label, ...more] }) => !more.length && label.direction && Math.min(...label.direction.map(Math.abs)) > 0.3 && label.direction.every((v, i) => Math.abs(v - groups[0].labels[0].direction[i]) <= 0.02))) {
    const [, rise] = groups[0].labels[0].direction, ends = groups.map(({ labels: [label] }) => (rise < 0 ? label.lineBox[2] - (height(label) * -rise) / 2 : label.lineBox[0] + (height(label) * rise) / 2));
    const even = (at) => { const by = [...at].sort((p, q) => p - q), gaps = by.slice(1).map((v, i) => v - by[i]); return Math.max(...gaps) <= 1.1 * Math.min(...gaps); };
    if (even(ends) && !even(groups.map((group) => group.pos))) groups.forEach((group, i) => { group.pos = ends[i]; });
  }
  groups.sort((a, b) => a.pos - b.pos);
  const steps = groups.slice(1).map((g, i) => Math.abs(g.pos - groups[i].pos));
  const least = Math.min(...steps), runs = [[groups[0]]];
  steps.forEach((step, i) => (step > (4 / 3) * least ? runs.push([groups[i + 1]]) : runs.at(-1).push(groups[i + 1])));
  // Names up the page may stand in sets with whole places left out between them;
  // a level title centred under each set names it (written_chart 36).
  // So do names that begin again, evenly ("Q1" to "Q4" of every year).
  const again = name === "x" && runs.length === 1 && groups.length > 3 && groups.every((g) => g.labels.length === 1 && !g.labels[0].direction) && new Set(groups.map((g) => g.text)).size < groups.length;
  if (again) runs.splice(0, 1, ...groups.reduce((out, g) => (out.at(-1)?.some((o) => o.text === g.text) || !out.length ? out.push([g]) : out.at(-1).push(g), out), []));
  const sets = again || name === "x" && runs.length > 1 && runs.every((run) => run.length > 1) && groups.every((g) => g.labels.every((l) => l.direction)) &&
    steps.every((step) => Math.abs(step / least - Math.round(step / least)) <= 0.05);
  if (least < height(groups[0].labels[0]) || (runs.length > 1 && !sets) ||
    (sets ? runs : [groups]).some((run) => new Set(run.map((g) => g.text)).size !== run.length)) return null;
  if (sets) {
    const foot = Math.max(...groups.map((g) => union(g.labels.map((l) => l.lineBox))[3]));
    const titles = runs.map((run) => labels.filter((l) => !l.direction && (again ? /^(?:19|20)\d\d$|\p{L}{3}/u : /\p{L}{3}/u).test(l.text) && l.lineBox[1] >= foot - 1 && l.lineBox[1] - foot <= 40 && (Math.abs(l.lineBox[0] + l.lineBox[2] - run[0].pos - run.at(-1).pos) <= 8 ||
      (again && run.length > 1 && (l.lineBox[0] + l.lineBox[2]) / 2 >= run[0].pos - 4 && (l.lineBox[0] + l.lineBox[2]) / 2 <= run.at(-1).pos + 4))));
    const titled = titles.every((found) => found.length === 1) && new Set(titles.flat()).size === runs.length;
    if (again && !titled) return null;
    if (titled)
      groups.sets = runs.map((run, i) => ({ label: titles[i][0], from: groups.indexOf(run[0]), to: groups.indexOf(run.at(-1)) }));
  }
  if (name === "y" && !marked && Math.max(...steps) <= 1.6 * height(groups[0].labels[0])) return null;
  return groups;
}

// Short names printed evenly along one row that the layout set several to a line
// ("Jan Feb Mar", "Apr May Jun"): each word is a category, at its even place.
function shortRun(row) {
  if (!row.some((label) => /\s/.test(label.text.trim())) || !row.every((label) => !label.direction && label.text.trim().split(/\s+/).every((word) => /^\p{L}{1,4}$/u.test(word)))) return null;
  const words = row.flatMap((label) => {
    const [x0, , x1] = label.lineBox, text = label.text.trim();
    return [...text.matchAll(/\S+/g)].map((found) => ({ labels: [label], text: found[0], pos: x0 + ((x1 - x0) * (found.index + found[0].length / 2)) / text.length }));
  }).sort((p, q) => p.pos - q.pos);
  if (words.length < 6 || new Set(words.map(({ text }) => text)).size !== words.length) return null;
  const n = words.length, mid = (n - 1) / 2, mean = words.reduce((sum, { pos }) => sum + pos, 0) / n;
  const step = words.reduce((sum, { pos }, i) => sum + (i - mid) * (pos - mean), 0) / words.reduce((sum, _, i) => sum + (i - mid) ** 2, 0);
  if (words.some(({ pos }, i) => Math.abs(pos - mean - (i - mid) * step) > 0.15 * step)) return null;
  words.forEach((word, i) => { word.pos = mean + (i - mid) * step; });
  return words;
}

// The items whose place may be within 1 of a value, in their own order.
function beside(items, place) {
  const at = new Map(), found = new Map();
  items.forEach((item, index) => { const key = Math.round(place(item)); if (at.has(key)) at.get(key).push([index, item]); else at.set(key, [[index, item]]); });
  return (value) => {
    const key = Math.round(value);
    if (!found.has(key)) found.set(key, [-2, -1, 0, 1, 2].flatMap((d) => at.get(key + d) ?? []).sort(([p], [q]) => p - q).map(([, item]) => item));
    return found.get(key);
  };
}

// Box plots among straight strokes {a, b}: a box, the median across it, and a whisker from the middle of
// each end, with or without an end stroke. `at` are its five places along it, `lo` and `hi` its sides.
export function boxPlots(strokes, k = 0) {
  const along = [], across = [], out = [], used = new Set(), near = (p, q) => Math.abs(p - q) <= 1;
  for (const s of strokes) {
    if (Math.abs(s.a[1 - k] - s.b[1 - k]) <= 0.3) along.push({ s, at: (s.a[1 - k] + s.b[1 - k]) / 2, lo: Math.min(s.a[k], s.b[k]), hi: Math.max(s.a[k], s.b[k]) });
    else if (Math.abs(s.a[k] - s.b[k]) <= 0.3) across.push({ s, at: (s.a[k] + s.b[k]) / 2, lo: Math.min(s.a[1 - k], s.b[1 - k]), hi: Math.max(s.a[1 - k], s.b[1 - k]) });
  }
  // The two sides begin level with each other and have a stroke across at that end (a map has thousands of strokes).
  const starts = new Set(across.filter((s) => s.hi - s.lo > 4).map((s) => Math.round(s.at))), sides = along.filter((s) => s.hi - s.lo >= 4 && [-1, 0, 1].some((d) => starts.has(Math.round(s.lo) + d) && [-1, 0, 1].some((e) => starts.has(Math.round(s.hi) + e))));
  const level = new Map();
  for (const s of sides) for (const d of [-1, 0, 1]) {
    const at = Math.round(s.lo) + d;
    if (level.has(at)) level.get(at).push(s); else level.set(at, [s]);
  }
  const ending = beside(along, (s) => s.hi), starting = beside(along, (s) => s.lo), reaching = beside(across, (s) => s.lo);
  for (const first of sides) for (const last of level.get(Math.round(first.lo)) ?? []) {
    if (!(last.at - first.at > 4) || !near(first.lo, last.lo) || !near(first.hi, last.hi) || used.has(first.s) || used.has(last.s)) continue;
    const centre = (first.at + last.at) / 2;
    if (!ending(first.lo).some((s) => Math.abs(s.at - centre) <= 1.5 && near(s.hi, first.lo))) continue;
    const inner = reaching(first.at).filter((s) => near(s.lo, first.at) && near(s.hi, last.at) && first.lo - 1 <= s.at && s.at <= first.hi + 1);
    const at = [...new Set(inner.map((s) => Math.round(s.at * 5) / 5))].sort((p, q) => p - q).filter((v, i, list) => !i || v - list[i - 1] > 0.5), middle = centre;
    const arms = [ending(first.lo).filter((s) => Math.abs(s.at - middle) <= 1.5 && near(s.hi, first.lo)), starting(first.hi).filter((s) => Math.abs(s.at - middle) <= 1.5 && near(s.lo, first.hi))];
    if (at.length !== 3 || !near(at[0], first.lo) || !near(at[2], first.hi) || arms.some((list) => list.length !== 1)) continue;
    const ends = [arms[0][0].lo, arms[1][0].hi], caps = ends.map((x) => across.filter((s) => near(s.at, x) && s.lo < middle && middle < s.hi));
    const parts = [first, last, ...inner, ...arms.flat(), ...caps.flat()].map(({ s }) => s);
    parts.forEach((s) => used.add(s));
    out.push({ at: [ends[0], ...at, ends[1]], lo: first.at, hi: last.at, cap: caps.every((list) => list.length === 1) ? Math.max(...caps.flat().map((s) => s.hi - s.lo)) : 0, parts });
  }
  return out;
}

// The heaviest stroke weight that forms a single pair of meeting axes, then the
// next lighter: a plotted line can be heavier than the axes it is drawn on.
// Failing that, a number line; failing that, the axes again with bar outlines
// set aside: bars drawn at the axes' weight stand on them as extra strokes;
// failing that, the lines the numbers stand beside (input.numbered); failing
// that, axes printing only a few numbers besides their 0 (input.sparse).
// With input.sketch, failing all of these, unscaled axes (a sketch graph).
const widthsOf = (segments) => [...new Set(segments.filter((s) =>
  Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) >= 30).map((s) => Math.round(s.width * 20) / 20))]
  .sort((a, b) => b - a);
export function chartAxes(input) {
  const found = scaledAxes(input);
  if (found || !input.sketch) return found;
  for (const width of widthsOf(input.segments).slice(0, 3)) {
    const sketch = readChart({ ...input, unscaled: true }, width);
    if (sketch) return sketch;
  }
  return null;
}
function scaledAxes(input) {
  for (const width of widthsOf(input.segments).slice(0, 3)) {
    const found = readChart(input, width);
    if (found) return found;
  }
  const line = readNumberLine(input);
  if (line) return line;
  if (input.segments.some((s) => s.bar)) for (const width of widthsOf(input.segments.filter((s) => !s.bar)).slice(0, 3)) {
    const found = readChart({ ...input, skipBars: true }, width);
    if (found) return found;
  }
  for (const width of widthsOf(input.segments).slice(0, 3)) {
    const found = readChart({ ...input, numbered: true }, width);
    if (found) return found;
  }
  for (const width of widthsOf(input.segments).slice(0, 3)) {
    const found = readChart({ ...input, sparse: true }, width);
    if (found) return found;
  }
  return null;
}

// A schematic number line: two numeric labels (an inequality's end values,
// increasing left to right), each under the only two ticks on the line, and a
// circle (open or filled) set above each tick. No scale is implied; the
// ticks' values come from their labels. Null otherwise.
function schematic(line, candidates, marks, foreign) {
  const [a, b] = [...candidates].sort((p, q) => p.pos - q.pos);
  if (marks.length !== 2 || !(b.int > a.int)) return null;
  const ticks = [a, b].map((c) => {
    const [x0, , x1] = c.label.lineBox, under = marks.filter((s) => x0 - 1.5 <= s.at && s.at <= x1 + 1.5);
    return under.length === 1 ? { c, mark: under[0] } : null;
  });
  if (ticks.some((t) => !t) || ticks[0].mark === ticks[1].mark) return null;
  const circled = ticks.every(({ mark }) => foreign.some(([x0, y0, x1, y1]) => {
    const size = Math.max(x1 - x0, y1 - y0);
    return size >= 4 && size <= 16 && Math.abs(x1 - x0 - (y1 - y0)) <= 0.25 * size &&
      Math.abs((x0 + x1) / 2 - mark.at) <= 1.5 && y1 <= line.at && line.at - y1 <= 40;
  }));
  if (!circled) return null;
  return { ticks, slope: (ticks[1].mark.at - ticks[0].mark.at) / (b.int - a.int), error: 0, minors: [], minor: null, schematic: true };
}

// A number line (kind number_line, one axis): a horizontal line with evenly
// spaced ticks standing on it, three or more numeric labels under them in an
// arithmetic progression, and an arrowhead at one end or both. A long vertical
// stroke meeting it (a graph whose y axis was not read) or a parallel line of
// the same extent (a ruler's other edge) gives null, as does more than one
// such line. Marks on it are chart-series.js's.
// With `scales` (MCQ figures), a printed scale without arrowheads is read too:
// a ruler's or meter's edge with ticks standing on it (up to 30 pt long), its
// labels each beside the longest tick near it at one shared offset (a ruler
// prints its numbers just right of the ticks); its other edge and the end
// strokes closing the frame are allowed. Precision over recall: null when a
// numeric label in the row is not one of the scale's (a run like "90 100" set
// as one label), so a scale is never stored with a value it could not confirm.
function readNumberLine({ box, page, labels, segments, foreign = [], scales = false }) {
  const horizontal = [], vertical = [];
  segments.forEach((s, index) => {
    const [dx, dy] = [s.b[0] - s.a[0], s.b[1] - s.a[1]];
    if (Math.abs(dy) <= 0.3 && Math.abs(dx) >= 0.5)
      horizontal.push({ index, at: (s.a[1] + s.b[1]) / 2, lo: Math.min(s.a[0], s.b[0]), hi: Math.max(s.a[0], s.b[0]), width: s.width, dashed: s.dashed && !s.joined });
    else if (Math.abs(dx) <= 0.3 && Math.abs(dy) >= 1)
      vertical.push({ index, at: (s.a[0] + s.b[0]) / 2, lo: Math.min(s.a[1], s.b[1]), hi: Math.max(s.a[1], s.b[1]), width: s.width });
  });
  // Collinear pieces of one weight join across dash gaps.
  const lines = [], rows = rowsOf();
  for (const s of [...horizontal].sort((a, b) => a.lo - b.lo)) {
    const line = rows.first(s.at, 0.3, (l) => Math.abs(l.width - s.width) <= 0.05 && s.lo <= l.hi + 6);
    if (line) {
      line.dashed ||= s.dashed || s.lo > line.hi + 1;
      line.hi = Math.max(line.hi, s.hi);
      line.indices.push(s.index);
    } else { lines.push({ ...s, indices: [s.index] }); rows.add(s.at, lines.at(-1)); }
  }
  const sized = labels.map((label) => {
    const lineBox = union(label.lines), height = lineBox[3] - lineBox[1];
    return { ...label, lineBox, height, text: String(label.text ?? "").trim() };
  }).filter((label) => label.height > 0);
  const found = lines.filter((l) => l.hi - l.lo >= 60).flatMap((line) => {
    const length = line.hi - line.lo, tolerance = Math.max(0.75, 0.01 * length);
    const edge = scales && lines.some((l) => l !== line && Math.abs(l.lo - line.lo) <= 3 && Math.abs(l.hi - line.hi) <= 3);
    // A grid ruled over the line (for a box plot): uprights of one height, all the way along, and level lines across them.
    const tall = scales ? [] : vertical.filter((s) => s.hi - s.lo >= 30 && s.lo < line.at - 6 && line.at <= s.hi + 2 && line.lo - 2 <= s.at && s.at <= line.hi + 2),
      reach_ = [Math.min(...tall.map((s) => s.at)), Math.max(...tall.map((s) => s.at))],
      level = tall.length < 5 ? [] : horizontal.filter((s) => Math.abs(s.lo - reach_[0]) <= 1.5 && Math.abs(s.hi - reach_[1]) <= 1.5 && !line.indices.includes(s.index));
    const grid = level.length >= 3 && tall.every((s) => Math.abs(s.lo - tall[0].lo) <= 1 && Math.abs(s.hi - tall[0].hi) <= 1) && level.every((s) => s.width <= line.width && s.at >= tall[0].lo - 1 && s.at <= tall[0].hi + 1)
      ? { x: tall, y: level } : null;
    if (!grid && vertical.some((s) => s.hi - s.lo >= 30 && s.lo - 2 <= line.at && line.at <= s.hi + 2 &&
      line.lo - 2 <= s.at && s.at <= line.hi + 2 && !(edge && Math.min(Math.abs(s.at - line.lo), Math.abs(s.at - line.hi)) <= 2))) return [];
    if (!scales && !grid && lines.some((l) => l !== line && Math.abs(l.lo - line.lo) <= 3 && Math.abs(l.hi - line.hi) <= 3)) return [];
    // An arrowhead: a small filled shape centred on the line at an end.
    const arrows = ["min", "max"].filter((end) => {
      const x = end === "min" ? line.lo : line.hi;
      return foreign.some((b) => Math.max(b[2] - b[0], b[3] - b[1]) <= 12 &&
        Math.abs((b[1] + b[3]) / 2 - line.at) <= 2 && b[0] - 4 <= x && x <= b[2] + 4);
    });
    if (!arrows.length && !scales && !grid) return [];
    // Labels under the line; a minus may be an en dash with a space after it.
    const candidates = sized.flatMap((label) => {
      const [x0, y0, x1] = label.lineBox, cx = (x0 + x1) / 2,
        value = number(label.text, label.grouped);
      return value && y0 >= line.at - 0.3 * label.height && y0 - line.at <= 2 * label.height &&
        line.lo - 1.5 <= cx && cx <= line.hi + 1.5 ? [{ ...value, printed: label.text, pos: cx, label }] : [];
    });
    const places = Math.max(0, ...candidates.map((c) => c.places));
    let marks = vertical.filter((s) => s.hi - s.lo <= 12 && s.lo - 1 <= line.at && line.at <= s.hi + 1 &&
      line.lo - 1 <= s.at && s.at <= line.hi + 1);
    // The last dashes of a grid's uprights are no marks; with no marks printed, the uprights themselves are.
    if (grid) {
      marks = marks.filter((s) => s.hi - s.lo > 1.5);
      if (!marks.length) marks = candidates.flatMap((c) => tall.filter((s) => Math.abs(s.at - c.pos) <= 2).slice(0, 1)).map((s) => ({ ...s, lo: line.at, hi: line.at }));
    }
    const scale = scales && !arrows.length;
    if (scale) {
      // Ticks hang from the edge on the labels' side (an object's edge standing
      // on the ruler is not one); one mark per position (a guide line drawn
      // down to a tick is not another tick).
      marks = vertical.filter((s) => s.hi - s.lo <= 30 && line.at - 1 <= s.lo && s.lo <= line.at + 1 &&
        line.lo - 1 <= s.at && s.at <= line.hi + 1).sort((p, q) => (q.hi - q.lo) - (p.hi - p.lo))
        .filter((s, i, all) => !all.slice(0, i).some((o) => Math.abs(o.at - s.at) <= 0.3));
      // Every numeric label in the row must be one of the scale's.
      const height = Math.max(0, ...candidates.map((c) => c.label.height));
      if (candidates.length < 3 || sized.some((label) => /\d/.test(label.text) && !candidates.some((c) => c.label === label) &&
        label.lineBox[1] >= line.at - 0.3 * height && label.lineBox[1] - line.at <= 2 * height &&
        label.lineBox[2] >= line.lo && label.lineBox[0] <= line.hi)) return [];
    }
    if (candidates.length === 2 && !scale) {
      const plain = schematic(line, candidates.map((c) => ({ ...c, int: c.int * 10 ** (places - c.places) })), marks, foreign);
      return plain ? [{ line, arrows, places, ...plain }] : [];
    }
    const fitted = fit(candidates.map((c) => ({ ...c, int: c.int * 10 ** (places - c.places) })), tolerance);
    if (!fitted || fitted.scale !== "linear") return [];
    // A tick stands on the line at every label; the rest fall on a finer lattice.
    // Label centres stray from their ticks (a wide minus), so snap within a tenth of a step.
    const predicted = (c) => fitted.first.pos + fitted.slope * (c.int - fitted.first.int),
      snap = Math.max(1, 0.1 * Math.abs(fitted.slope * fitted.step));
    const ticks = scale
      // A scale's label sits beside the longest tick within its height, at one offset for all.
      ? fitted.sorted.map((c) => ({ c, mark: marks.filter((s) => Math.abs(s.at - predicted(c)) <= c.label.height)
        .sort((a, b) => (b.hi - b.lo) - (a.hi - a.lo) || Math.abs(a.at - predicted(c)) - Math.abs(b.at - predicted(c)))[0] }))
      : fitted.sorted.map((c) => ({ c, mark: marks.filter((s) => Math.abs(s.at - predicted(c)) <= snap)
        .sort((a, b) => Math.abs(a.at - predicted(c)) - Math.abs(b.at - predicted(c)))[0] }));
    if (ticks.some((t) => !t.mark)) return [];
    if (scale) {
      const offsets = ticks.map((t) => t.mark.at - t.c.pos);
      if (Math.max(...offsets) - Math.min(...offsets) > 1 || new Set(ticks.map((t) => t.mark)).size !== ticks.length) return [];
    }
    const [a, b] = [ticks[0], ticks.at(-1)];
    const slope = (b.mark.at - a.mark.at) / (b.c.int - a.c.int), major = Math.abs(slope * fitted.step);
    const error = Math.max(...ticks.map((t) => Math.abs(t.mark.at - (a.mark.at + slope * (t.c.int - a.c.int)))));
    if (error > tolerance || major < 4 || slope <= 0) return [];
    const majors = new Set(ticks.map((t) => t.mark));
    const minors = marks.filter((s) => !majors.has(s)).sort((p, q) => p.at - q.at);
    let minor = null;
    if (minors.length) {
      const all = [...marks].sort((p, q) => p.at - q.at),
        gap = Math.min(...all.slice(1).map((s, i) => s.at - all[i].at)),
        k = Math.round(major / gap);
      if (k < 2 || k > 10) return [];
      minor = major / k;
      if (!minors.every((s) => {
        const steps_ = (s.at - a.mark.at) / minor;
        return Math.abs(steps_ - Math.round(steps_)) * minor <= Math.max(0.5, 0.1 * minor);
      })) return [];
    }
    return [{ line, arrows, fitted, places, ticks, slope, error, minors, minor, major, scale, grid }];
  });
  if (found.length !== 1) return null;
  const { line, arrows, fitted, places, ticks, slope, error, minors, minor: marked_, schematic: plain, scale, grid } = found[0];
  // The uprights of a grid, evenly spaced, are the finest step.
  const uprights = [...new Set((grid?.x ?? []).map((s) => Math.round(s.at * 10) / 10))].sort((p, q) => p - q), gap = grid && (uprights.at(-1) - uprights[0]) / (uprights.length - 1);
  const minor = marked_ ?? (grid && uprights.every((at, i) => Math.abs(at - uprights[0] - i * gap) <= 0.5) && slope * fitted.step >= 1.5 * gap ? gap : null);
  const used = new Set([...line.indices, ...ticks.map((t) => t.mark.index), ...minors.map((s) => s.index), ...(grid ? [...grid.x, ...grid.y].map((s) => s.index) : [])]);
  // Short collinear pieces of another weight at the ends belong to the line.
  for (const s of horizontal)
    if (Math.abs(s.at - line.at) <= 0.3 && s.hi - s.lo <= 4 && (s.lo >= line.hi - 4 || s.hi <= line.lo + 4))
      used.add(s.index);
  const first = ticks[0];
  const at = (pos) => (first.c.int + (pos - first.mark.at) / slope) / 10 ** places;
  const claimed = new Set(ticks.map((t) => t.c.label));
  // The variable: one letter just past the right end, level with the line.
  const end = Math.max(line.hi, ...foreign.filter((b) => Math.max(b[2] - b[0], b[3] - b[1]) <= 12 &&
    Math.abs((b[1] + b[3]) / 2 - line.at) <= 2 && b[0] - 4 <= line.hi && line.hi <= b[2] + 4).map((b) => b[2]));
  const letters = sized.filter((label) => !claimed.has(label) && /^\p{L}$/u.test(label.text) &&
    label.lineBox[0] >= line.hi - 2 && label.lineBox[0] - end <= 2 * label.height &&
    label.lineBox[1] - label.height / 2 <= line.at && line.at <= label.lineBox[3] + label.height / 2);
  const variable = letters.length === 1 ? letters[0] : null;
  if (variable) claimed.add(variable);
  // With a grid, the words under the line at its right end, or its middle, are its title.
  const under = !grid || variable ? [] : sized.filter((label) => !claimed.has(label) && !/\d/.test(label.text) && label.lineBox[1] >= line.at && label.lineBox[1] - line.at <= 4 * label.height && label.lineBox[0] >= line.lo && label.lineBox[2] <= line.hi + 10)
    .sort((p, q) => p.lineBox[1] - q.lineBox[1] || p.lineBox[0] - q.lineBox[0]);
  under.forEach((label) => claimed.add(label));
  // A map's numbered grid has no finer lines between its numbers, and more than level and upright strokes on it.
  if (grid && (!minor || sized.filter((label) => !claimed.has(label)).length > 3 || segments.some((s, i) => !used.has(i) && Math.abs(s.a[0] - s.b[0]) > 0.3 && Math.abs(s.a[1] - s.b[1]) > 0.3) ||
    foreign.some((b) => Math.max(b[2] - b[0], b[3] - b[1]) > 12 && !sized.some(({ lineBox: [x0, y0, x1, y1] }) => b[0] <= (x0 + x1) / 2 && (x0 + x1) / 2 <= b[2] && b[1] <= (y0 + y1) / 2 && (y0 + y1) / 2 <= b[3] && b[3] - b[1] <= 2 * (y1 - y0))))) return null;
  const rules = (list) => [...new Map(list.map((s) => [Math.round(s.at * 5), s])).values()].map((s) => [s.at, s.lo, s.hi, s.width].map((v) => round(v, 2)));
  const weights = grid ? [...new Set([...grid.x, ...grid.y].map((s) => round(s.width, 2)))].sort((p, q) => p - q) : [];
  const decimalPlaces = places + 3, fine = plain ? null : (minor ? minor / Math.abs(slope) : fitted.step) / 10 ** places;
  const extent = (pos) => round(Math.round(at(pos) / (fine / 10)) * (fine / 10), decimalPlaces);
  const top = grid ? grid.x[0].lo : Math.min(box[1], line.at - 6), plot = [line.lo, top, line.hi, line.at];
  const tickKey = (c) => "tick:x:" + decimal(c.int, places);
  // Tick lengths above and below the line, as printed.
  const reach = (list) => [line.at - Math.min(...list.map((s) => s.lo)), Math.max(...list.map((s) => s.hi)) - line.at].map((v) => round(Math.max(0, v)));
  const axis = {
    key: "axis:x",
    orientation: "x",
    ...(variable ? { variable: variable.text } : {}),
    ...(under.length ? { title: under.map((label) => label.text).join(" ") } : {}),
    // A schematic line has no scale: only its two labelled ticks have values.
    ...(plain ? { schematic: true } : {
      scale: "linear",
      min: extent(line.lo),
      max: extent(line.hi),
      major: Number(decimal(fitted.step, places)),
      ...(minor ? { minor: round(minor / Math.abs(slope) / 10 ** places, decimalPlaces) } : {}),
    }),
    ticks: ticks.map(({ c }) => ({ key: tickKey(c), label: c.printed, value: Number(decimal(c.int, places)) })),
  };
  const links = [
    ...ticks.map(({ c }) => ({ role: "tick_label", block: c.label.block, key: tickKey(c) })),
    ...[...(variable ? [variable] : []), ...under].map((label) => ({ role: "axis_caption", block: label.block, key: "axis:x" })),
    ...sized.filter((label) => !claimed.has(label)).map((label) => ({ role: "label", block: label.block, key: "" })),
  ];
  // Any other ink in the figure is marks for chart-series.js to read.
  const marked = segments.some((s, index) => !used.has(index)) || foreign.some((b) =>
    !(Math.max(b[2] - b[0], b[3] - b[1]) <= 12 && Math.abs((b[1] + b[3]) / 2 - line.at) <= 2 &&
      arrows.some((e) => { const x = e === "min" ? line.lo : line.hi; return b[0] - 4 <= x && x <= b[2] + 4; })));
  const layout = {
    page,
    plot: plot.map((v) => round(v)),
    axes: { "axis:x": {
      line: [[round(line.lo), round(line.at)], [round(line.hi), round(line.at)]],
      ticks: ticks.map((t) => round(t.mark.at)),
      tick_pt: reach(ticks.map((t) => t.mark)),
      ...(minors.length ? { minor_ticks: minors.map((s) => round(s.at)), minor_tick_pt: reach(minors) } : {}),
      arrows,
      ...(line.dashed ? { dashed: true } : {}),
      width: round(line.width),
      ...(under.length ? { title_box: union(under.map((label) => label.lineBox)).map((v) => round(v)), title_lines: under.reduce((out, label) => { if (out.length && label.lineBox[1] < out.at(-1).foot) out.at(-1).text += " " + label.text; else out.push({ text: label.text, foot: (label.lineBox[1] + label.lineBox[3]) / 2 }); return out; }, []).flatMap(({ text }) => text.split("\n")) } : {}),
    } },
    ...(grid ? { grid: { extent: [uprights[0], grid.x[0].lo, uprights.at(-1), grid.x[0].hi].map((v) => round(v, 2)), lines: { x: rules(grid.x), y: rules(grid.y) },
      widths: Object.fromEntries(weights.slice(-3).map((width, i, list) => [["minor", "medium", "major"][list.length === 2 && i ? 2 : list.length === 1 ? 0 : i], width])) } } : {}),
    aspect: round((plot[2] - plot[0]) / (plot[3] - plot[1])),
  };
  return {
    // A printed scale (a ruler's, a meter's) is read, not drawn on: what
    // stands on it gets no series, so its ink is recorded as unread here.
    value: { v: 1, kind: "number_line", ...(scale ? { scale: true } : {}), axes: [axis], ...(grid ? { grid: { key: "grid", printed: true } } : {}),
      ...(scale && marked ? { unrepresented: [{ key: "series", reasons: ["unread_marks"] }] } : {}), layout },
    completeness: !marked && sized.every((label) => claimed.has(label)) ? "complete" : "partial",
    links,
    paints: [...new Set([...used].map((i) => segments[i].paint).filter((p) => p !== undefined))],
    fit_pt: { "axis:x": round(error) },
    used,
  };
}

// A rule [x0, y, x1] between two stacked lines (a fraction bar): between
// their middles and across at least half of each.
function barBetween([r0, y, r1], upper, lower) {
  const middle = (b) => (b[1] + b[3]) / 2;
  return middle(upper) < y && y < middle(lower) &&
    [upper, lower].every(([x0, , x1]) => Math.min(x1, r1) - Math.max(x0, r0) >= 0.5 * (x1 - x0));
}

// With input.unscaled (a sketch graph, schema/native-formats.md §5): neither
// axis prints a scale, at most "0" at the origin. Both axes need a title, and
// arrowheads at both far ends or a printed origin; the chart is never complete.
function readChart({ box, page, labels, segments, foreign = [], heads = [], bars = [], barBoxes = [], skipBars = false, corner = false, unscaled = false, numbered = false, sparse = false, shared = null }, axisWidth) {
  // A round fill (a dot) has no sharp corner and is no arrowhead.
  heads = heads.filter((head) => head.sharp.length);
  // 1. Axes: the heaviest long axis-aligned strokes, merged where collinear.
  // A caption's fraction bar ("count rate" over "counts/min") is never an
  // axis: a rule within a line of a label above and one below, no longer
  // than the wider of them by more than a line.
  const lineBoxes = labels.map((label) => union(label.lines)).filter((b) => b[3] > b[1]);
  const stacked = new Map(), stacksAt = (at) => {
    if (!stacked.has(at)) stacked.set(at, lineBoxes.filter((upper) => upper[3] - upper[1] >= at - upper[3] && (upper[1] + upper[3]) / 2 < at).flatMap((upper) =>
      lineBoxes.filter((lower) => lower !== upper && lower[3] - lower[1] >= lower[1] - at && at < (lower[1] + lower[3]) / 2).map((lower) => [upper, lower])));
    return stacked.get(at);
  };
  const captionBar = (lo, at, hi) => stacksAt(at).some(([upper, lower]) =>
      hi - lo <= Math.max(upper[2] - upper[0], lower[2] - lower[0]) + Math.max(upper[3] - upper[1], lower[3] - lower[1]) &&
      barBetween([lo, at, hi], upper, lower));
  const strokes = segments.flatMap((s, index) => {
    if (s.curve || s.plotted) return [];
    if (skipBars && s.bar) return [];
    if (Math.abs(s.a[1] - s.b[1]) <= 0.3 && captionBar(Math.min(s.a[0], s.b[0]), (s.a[1] + s.b[1]) / 2, Math.max(s.a[0], s.b[0])))
      return [];
    const [dx, dy] = [s.b[0] - s.a[0], s.b[1] - s.a[1]];
    if (Math.abs(dx) <= 0.3 && Math.abs(dy) >= 1)
      return [{ index, vertical: true, at: (s.a[0] + s.b[0]) / 2, lo: Math.min(s.a[1], s.b[1]), hi: Math.max(s.a[1], s.b[1]), width: s.width, dashed: Boolean(s.dashed) && !s.joined, dash: s.dash }];
    if (Math.abs(dy) <= 0.3 && Math.abs(dx) >= 1)
      return [{ index, vertical: false, at: (s.a[1] + s.b[1]) / 2, lo: Math.min(s.a[0], s.b[0]), hi: Math.max(s.a[0], s.b[0]), width: s.width, dashed: Boolean(s.dashed) && !s.joined, dash: s.dash }];
    return [];
  });
  const drawn = Map.groupBy(segments, (s) => s.paint), single = ({ index }) => drawn.get(segments[index].paint).length <= 2;
  const merge = (list) => {
    const out = [];
    for (const s of [...list].sort((a, b) => a.at - b.at || a.lo - b.lo)) {
      const last = out.at(-1);
      if (last && Math.abs(last.at - s.at) <= 0.3 && s.lo <= last.hi + 1) {
        // Pieces of one line may be a hair apart, and so not in their order along it
        // (each a stroke of its own: the sides of outlined shapes are no line).
        if (s.hi >= last.lo - 1 && single(s) && single(last)) last.lo = Math.min(last.lo, s.lo);
        last.hi = Math.max(last.hi, s.hi);
        last.indices.push(s.index);
      } else out.push({ ...s, indices: [s.index] });
    }
    return out;
  };
  const long = strokes.filter((s) => s.hi - s.lo >= 30);
  const heaviest = axisWidth;
  const heavy = long.filter((s) => Math.abs(s.width - axisWidth) <= 0.05);
  let vertical = merge(heavy.filter((s) => s.vertical)), horizontal = merge(heavy.filter((s) => !s.vertical));
  // On graph paper ruled in grey as heavily as the axes, the one upright and the
  // one level line in black are the axes.
  let greyGrid = null;
  const grey = heavy.filter((s) => segments[s.index].pale);
  if (grey.length >= 6) {
    const [[v, ...uprights], [h, ...levels]] = [true, false].map((upright) => merge(heavy.filter((s) => s.vertical === upright && !segments[s.index].pale)));
    if (v && h && !uprights.length && !levels.length) { [vertical, horizontal] = [[v], [h]]; greyGrid = new Set(grey.map((s) => s.index)); }
  }
  // A short last piece of the axis' own path carries it on.
  const ownEnds = [false, true].map((upright) => rowsOf(strokes.filter((s) => s.vertical === upright && s.hi - s.lo < 30 && !s.dashed && single(s)), (s) => s.at));
  for (const line of [...vertical, ...horizontal]) for (const s of ownEnds[Number(line.vertical)].all(line.at)) {
    if (Math.abs(s.at - line.at) > 0.3 || !line.indices.some((i) => segments[i].paint === segments[s.index].paint) || (Math.abs(s.lo - line.hi) > 0.3 && Math.abs(s.hi - line.lo) > 0.3)) continue;
    [line.lo, line.hi] = [Math.min(line.lo, s.lo), Math.max(line.hi, s.hi)];
    line.indices.push(s.index);
  }
  // With input.corner, level or upright runs of a line plotted at the axes'
  // weight leave several candidates: the axes are then the one pair meeting
  // at the plot's lower left corner.
  // Otherwise further candidates are allowed only as gridlines as heavy as the
  // axes: the one meeting pair at the lower left corner are the axes when every
  // other candidate runs parallel to one of them, from the other axis across
  // the plot, as long as that axis (within a tenth). Gridlines are never
  // required to be lighter; bars of differing heights are not gridlines.
  const pairs = () => vertical.flatMap((v) => horizontal.filter((h) => Math.abs(h.lo - v.at) <= 2 && Math.abs(v.hi - h.at) <= 2).map((h) => [v, h]));
  // A y axis whose last step down to the x axis is a short piece of its own runs on to it.
  if (corner && !pairs().length) for (const v of vertical) {
    const end = strokes.find((s) => s.vertical && !s.dashed && Math.abs(s.at - v.at) <= 0.3 && Math.abs(s.lo - v.hi) <= 0.3 && Math.abs(s.width - v.width) <= 0.05 &&
      horizontal.some((h) => Math.abs(h.at - s.hi) <= 0.3 && Math.abs(h.lo - v.at) <= 2));
    if (end) Object.assign(v, { hi: end.hi, indices: [...v.indices, end.index] });
  }
  // An x axis crossing the plot at mid-height (negative values below it):
  // the y axis is the one upright candidate every level candidate starts
  // from, and the x axis the one level candidate through a "0" printed beside
  // it, between its ends. Every other candidate must be a gridline: level ones
  // from the y axis as long as the x axis (within a tenth), upright ones
  // across the x axis within the y axis, each set of one span. Anything else
  // is ambiguous: null.
  const midHeight = () => {
    const from = vertical.filter((v) => horizontal.every((h) => Math.abs(h.lo - v.at) <= 2));
    const v = from.length === 1 ? from[0] : null;
    // Through the "0": its middle within half its height, or, when a fine
    // grid as heavy as the axes leaves several so, within a quarter.
    const through = (share) => v ? [...new Set(labels.flatMap((label) => {
      const [, y0, x1, y1] = union(label.lines), height = y1 - y0, value = number(String(label.text ?? ""));
      if (!(height > 0) || value?.int !== 0 || x1 > v.at + 1.5 || v.at - x1 > 3 * height) return [];
      return horizontal.filter((h) => Math.abs(h.at - (y0 + y1) / 2) <= share * height);
    }))] : [];
    let level = through(0.5);
    if (level.length > 1) level = through(0.25);
    const h = level.length === 1 && v.lo + 2 < level[0].at && level[0].at < v.hi - 2 ? level[0] : null;
    if (!h) return null;
    const rest = [...vertical, ...horizontal].filter((s) => s !== v && s !== h);
    const oneSpan = (list) => list.every((s) => Math.abs(s.lo - list[0].lo) <= 2 && Math.abs(s.hi - list[0].hi) <= 2);
    const gridline = (s) => s.vertical
      ? h.lo + 2 < s.at && s.at <= h.hi + 2 && s.lo < h.at - 2 && h.at + 2 < s.hi && v.lo - 2 <= s.lo && s.hi <= v.hi + 2
      : Math.abs(s.lo - v.at) <= 2 && Math.abs((s.hi - s.lo) - (h.hi - h.lo)) <= 0.1 * (h.hi - h.lo) && v.lo - 2 <= s.at && s.at <= v.hi + 2;
    return rest.every(gridline) && oneSpan(rest.filter((s) => s.vertical)) && oneSpan(rest.filter((s) => !s.vertical))
      ? { v, h, rest } : null;
  };
  // Numeric labels set just under a level line, within its ends.
  const under = (s) => labels.filter((label) => {
    const [x0, y0, x1, y1] = union(label.lines), height = y1 - y0, cx = (x0 + x1) / 2;
    return height > 0 && number(String(label.text ?? "").trim()) && y0 >= s.at - 1 && y0 - s.at <= 2 * height &&
      s.lo - 1.5 <= cx && cx <= s.hi + 1.5;
  }).length;
  // A plot framed by a closed box (a rule on all four sides) has its frame's
  // lower left as the one meeting pair. That pair stays the axes unless a
  // level line through a "0" beside the frame's left side crosses the plot
  // (an x axis at mid-height), numeric labels stand just under it and none
  // under the frame's bottom: then that line is the x axis.
  const pair = pairs().length === 1 ? pairs()[0] : null;
  // A full grid ruled as heavy as the frame (three or more upright rules
  // across the plot besides the y axis) stands in for an open right side.
  const across = (s) => Math.abs(s.lo - pair[0].lo) <= 2 && Math.abs(s.hi - pair[1].at) <= 2;
  const framed = pair && horizontal.some((s) => Math.abs(s.at - pair[0].lo) <= 2 && Math.abs(s.lo - pair[0].at) <= 2 && Math.abs(s.hi - pair[1].hi) <= 2) &&
    (vertical.some((s) => Math.abs(s.at - pair[1].hi) <= 2 && across(s)) ||
      vertical.filter((s) => s !== pair[0] && across(s)).length >= 3);
  const mid = (vertical.length > 1 || horizontal.length > 1) && (!pairs().length || framed) ? midHeight() : null;
  let heavyGrid = greyGrid ?? new Set();
  if (mid && (!framed || (under(mid.h) && !under(pair[1])))) {
    heavyGrid = new Set(mid.rest.flatMap((s) => s.indices));
    [vertical, horizontal] = [[mid.v], [mid.h]];
  }
  else if (corner && (vertical.length > 1 || horizontal.length > 1)) {
    const found = pairs();
    if (found.length === 1) [vertical, horizontal] = [[found[0][0]], [found[0][1]]];
  } else if (vertical.length > 1 || horizontal.length > 1) {
    const found = pairs();
    if (found.length === 1) {
      const [v, h] = found[0];
      const spans = (s, axis) => Math.abs((s.hi - s.lo) - (axis.hi - axis.lo)) <= 0.1 * (axis.hi - axis.lo);
      const gridline = (s) => s.vertical
        ? Math.abs(s.hi - h.at) <= 2 && spans(s, v) && h.lo + 2 < s.at && s.at <= h.hi + 2
        : Math.abs(s.lo - v.at) <= 2 && spans(s, h) && v.lo - 2 <= s.at && s.at < v.hi - 2;
      const rest = [...vertical, ...horizontal].filter((s) => s !== v && s !== h);
      if (rest.every(gridline)) {
        heavyGrid = new Set(rest.flatMap((s) => s.indices));
        [vertical, horizontal] = [[v], [h]];
      }
    }
  }
  // With input.numbered (a shape or an event line drawn at the axes' weight, a
  // grid the axes run past), the numbers say which lines are the axes: the
  // upright line with the most numbers just left of it and the level line with
  // the most just under it, three or more each (of several so, the line nearest
  // them), when the two meet or cross. Three or more others of one span are
  // gridlines; the rest is plotted. Every number then needs a printed mark (below).
  if (numbered && (vertical.length > 1 || horizontal.length > 1)) {
    const most = (list) => list.map((s) => {
      const gaps = labels.flatMap((label) => {
        const [x0, y0, x1, y1] = union(label.lines), height = y1 - y0, [along, gap] = s.vertical ? [(y0 + y1) / 2, s.at - x1] : [(x0 + x1) / 2, y0 - s.at];
        return height > 0 && (number(String(label.text ?? "").trim()) || CLOCK.test(String(label.text ?? "").trim())) && gap >= -1.5 && gap <= (s.vertical ? 3 : 2) * height &&
          s.lo - 1.5 <= along && along <= s.hi + 1.5 ? [gap] : [];
      });
      return { s, count: gaps.length, gap: Math.min(...gaps) };
    }).filter(({ count }) => count >= 3).sort((a, b) => b.count - a.count || a.gap - b.gap)[0]?.s;
    const v = most(vertical), h = most(horizontal);
    if (v && h && h.lo - 2 <= v.at && v.at <= h.hi + 2 && v.lo - 2 <= h.at && h.at <= v.hi + 2) {
      const span = (s, list) => list.filter((t) => t !== v && t !== h && Math.abs(t.lo - s.lo) <= 1 && Math.abs(t.hi - s.hi) <= 1).length >= 3;
      heavyGrid = new Set([vertical, horizontal].flatMap((list) => list.filter((s) => s !== v && s !== h && span(s, list))).flatMap((s) => s.indices));
      [vertical, horizontal] = [[v], [h]];
    }
  }
  // On a sketch, or a graph printing a few numbers, a guide or a plotted line
  // may be as heavy as the axes: the axes are the one upright and the one level
  // line that end in an arrowhead.
  if ((unscaled || sparse) && (vertical.length > 1 || horizontal.length > 1)) {
    const headed = (s) => heads.some(({ points }) => {
      const [x, y] = [0, 1].map((k) => points.reduce((sum, p) => sum + p[k], 0) / points.length);
      return s.vertical ? Math.abs(x - s.at) <= 1.5 && Math.abs(y - s.lo) <= 8 : Math.abs(y - s.at) <= 1.5 && Math.abs(x - s.hi) <= 8;
    });
    const [v, h] = [vertical, horizontal].map((list) => list.filter(headed));
    if (v.length === 1 && h.length === 1) [vertical, horizontal] = [v, h];
  }
  // A plot whose frame has the axes' weight along its top only stands on the lighter
  // line from the y axis's foot, as long as that top.
  if (sparse && vertical.length === 1 && horizontal.length === 1 && Math.abs(horizontal[0].at - vertical[0].lo) <= 1 && Math.abs(horizontal[0].lo - vertical[0].at) <= 1) {
    const foot = merge(long.filter((s) => !s.vertical && !s.dashed && !segments[s.index].bar && Math.abs(s.at - vertical[0].hi) <= 0.5)).filter((s) => Math.abs(s.lo - horizontal[0].lo) <= 1 && Math.abs(s.hi - horizontal[0].hi) <= 1);
    if (foot.length === 1) horizontal = foot;
  }
  if (vertical.length !== 1 || horizontal.length !== 1) return null;
  const [vy, hx] = [vertical[0], horizontal[0]];
  if (!(hx.lo - 2 <= vy.at && vy.at <= hx.hi + 2 && vy.lo - 2 <= hx.at && hx.at <= vy.hi + 2)) return null;
  const plot = [hx.lo, vy.lo, hx.hi, vy.hi],
    lengths = { x: hx.hi - hx.lo, y: vy.hi - vy.lo };

  // 2. Ticks from numeric labels beside each axis.
  const sized = labels.map((label) => {
    const lineBox = union(label.lines), height = lineBox[3] - lineBox[1];
    return { ...label, lineBox, height, text: String(label.text ?? "").trim() };
  }).filter((label) => label.height > 0);
  // Ranges set over three lines under the x axis ("10.1 / to / 20", "more / than /
  // 80"), three or more side by side, are names, not numbers (written_chart 34).
  const ranges = unscaled ? [] : sized.filter((label) => /^(?:to|than)$/i.test(label.text) && label.lineBox[1] >= hx.at).flatMap((label) => {
    const [a, b, c, d] = label.lineBox, by = (test) => sized.filter((other) => Math.abs(other.lineBox[0] + other.lineBox[2] - a - c) <= 6 && test(other.lineBox));
    const over = by((o) => o[3] - b <= 4 && b - o[3] <= 4), under = by((o) => o[1] - d <= 4 && d - o[1] <= 4);
    return over.length === 1 && under.length === 1 && number(under[0].text) && over[0].lineBox[1] - hx.at <= 2 * label.height && over[0].lineBox[1] >= hx.at - 1 ? [[over[0], label, under[0]]] : [];
  });
  const ranged = ranges.length >= 3 && ranges.every(([top]) => Math.abs(top.lineBox[1] - ranges[0][0].lineBox[1]) <= 1) ? ranges : [], inRange = new Set(ranged.flat());
  // A signed x label may be set with its digits, not its whole width, centred
  // on the tick ("– 4", Cambridge mathematics): `digits` is that middle, by the
  // width of a digit in the figure's unsigned numbers.
  const figures = (text) => text.replace(/\D/g, "").length + (text.includes(".") ? 0.5 : 0);
  const digit = sized.filter((label) => /^\d+(?:\.\d+)?$/.test(label.text))
    .map((label) => (label.lineBox[2] - label.lineBox[0]) / figures(label.text)).sort((a, b) => a - b).at(0) ?? 0;
  const candidates = { x: [], y: [] }, claimed = new Set(), links = [], rows = [], lastLabels = [], between = [], crossing = [];
  const claimedTwice = (label) => candidates.x.some((c) => c.label === label) && candidates.y.some((c) => c.label === label);
  const origin = (label, ints) => {
    candidates.x.push({ ...ints.x, pos: vy.at, label });
    candidates.y.push({ ...ints.y, pos: hx.at, label });
    claimed.add(label);
  };
  // Three or more times of day in one row under the x axis are its scale.
  const clocks = sized.filter((label) => CLOCK.test(label.text) && label.lineBox[1] >= hx.at - 1 && label.lineBox[1] - hx.at <= 2 * label.height);
  const clock = clocks.length >= 3 && clocks.every((label) => Math.abs(label.lineBox[1] - clocks[0].lineBox[1]) <= 1);
  if (clock) for (const label of clocks) {
    const [, hours, minutes] = CLOCK.exec(label.text);
    candidates.x.push({ int: 60 * Number(hours) + Number(minutes), places: 0, printed: label.text, pos: (label.lineBox[0] + label.lineBox[2]) / 2, label });
    claimed.add(label);
  }
  // The top number of a scale of money may carry its sign and its thousands ("£60bn").
  const money = (label) => {
    const amount = /^[$£€¥](\d+(?:\.\d+)?)\s?(?:bn|billion|mn?|million|k|thousand)?$/u.exec(label.text), value = amount && number(amount[1]);
    return value && sized.filter((other) => /^\d/.test(other.text) && number(other.text) && Math.abs(other.lineBox[2] - label.lineBox[2]) <= 2 && other.lineBox[1] > label.lineBox[1]).length >= 2 ? value : null;
  };
  // A lone year at the end of a row of intervals ("1965 – 1974", …, "2015") is a name too.
  const spans = sized.filter((label) => INTERVAL.test(label.text) && !number(label.text) && label.lineBox[1] >= hx.at - 1 && label.lineBox[1] - hx.at <= 2 * label.height);
  const alone = spans.length >= 3 ? sized.filter((label) => number(label.text) && Math.abs(label.lineBox[1] - spans[0].lineBox[1]) <= 1 && label.lineBox[0] > vy.at) : [];
  if (alone.length === 1) alone[0].name = true;
  // Three or more shares up the y axis ("20%", "40%") are its numbers.
  const share = (label) => /^\d+(?:\.\d+)?\s?%$/.test(label.text) && label.lineBox[2] <= vy.at + 1.5;
  const shares = sized.filter(share).length >= 3;
  // With bars below zero the names may stand under the plot, not at the axis across it.
  const wordy = sized.filter((label) => /^\p{L}[\p{L}\d]/u.test(label.text)), below = wordy.filter((label) => vy.hi - hx.at > 2 * label.height && label.lineBox[1] >= vy.hi - 1 && label.lineBox[1] - vy.hi <= 3 * label.height && label.lineBox[0] >= hx.lo - 6 && label.lineBox[2] <= hx.hi + 6);
  const foot = barBoxes.length > 2 && below.length >= 3 && below.every((label) => Math.abs(label.lineBox[1] - below[0].lineBox[1]) <= 1) && !wordy.some((label) => label.lineBox[0] > vy.at && label.lineBox[1] > hx.at && label.lineBox[1] < below[0].lineBox[1] - 1) ? { ...hx, at: below[0].lineBox[1] - 1 } : hx;
  // Years set one under each of two or more names below the x axis ("Jul" over
  // "2020") are part of the names.
  const dated = sized.filter((label) => /^(?:19|20)\d\d$/.test(label.text) && label.lineBox[1] > hx.at).filter((label, i, list) => {
    const [a, b, c] = label.lineBox;
    return list.filter((other) => Math.abs(other.lineBox[1] - b) <= 1).length > 1 && sized.some((name) => /^\p{L}{3,}\.?$/u.test(name.text) && name.lineBox[1] >= foot.at - 1 && name.lineBox[1] - foot.at <= 2 * name.height &&
      Math.abs(name.lineBox[0] + name.lineBox[2] - a - c) <= 6 && b > (name.lineBox[1] + name.lineBox[3]) / 2 && b - name.lineBox[3] <= 1.2 * label.height);
  });
  // One year alone under a row of names ("Jan" … "Jul" over "2019") is their title.
  const words = sized.filter((label) => /^\p{L}{3,}\.?$/u.test(label.text) && label.lineBox[1] >= hx.at - 1 && label.lineBox[1] - hx.at <= 2 * label.height);
  let yearTitle = null;
  const lone = sized.filter((label) => /^(?:19|20)\d\d$/.test(label.text) && label.lineBox[1] > hx.at);
  if (words.length >= 3 && lone.length === 1 && words.every((label) => label.lineBox[3] <= lone[0].lineBox[1] + 1) && Math.abs(lone[0].lineBox[0] + lone[0].lineBox[2] - hx.lo - hx.hi) <= 0.2 * lengths.x) dated.push(yearTitle = lone[0]);
  for (const label of sized) {
    if (claimed.has(label) || inRange.has(label) || dated.includes(label) || label.name) continue;
    const [x0, y0, right, y1] = label.lineBox, x1 = /^\d{4}\*$/.test(label.text) ? x0 + 0.85 * (right - x0) : right, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, h = label.height;
    const single = number(label.text, label.grouped) ?? money(label) ?? (shares && share(label) ? number(label.text.replace(/\s?%$/, "")) : null),
      pair = !single && /^(\S+)\s+(\S+)$/.exec(label.text),
      both = pair && number(pair[1]) && number(pair[2]) && number(pair[1]).int === number(pair[2]).int &&
        number(pair[1]).places === number(pair[2]).places ? number(pair[1]) : null,
      found = both ?? single,
      value = found && { ...found, printed: both ? pair[1] : label.text };
    const lettered = !value && /^(\S+)\s+(\p{L})$/u.exec(label.text), last = lettered && number(lettered[1]);
    if (last && y0 >= hx.at - 0.5 * h && y0 - hx.at <= 2 * h && hx.hi - 3 * h <= cx && x0 <= hx.hi + 1.5) {
      // The last x label run together with the variable past the arrow ("300 v").
      lastLabels.push({ ...last, printed: lettered[1], label, letter: lettered[2] });
      continue;
    }
    if (!value) {
      // Several numbers in one label under the x axis: a run of tick labels.
      if (/\s/.test(label.text) && label.text.split(/\s+/).every(number) && y0 >= hx.at - 1 &&
        y0 - hx.at <= 2 * h && hx.lo - 1.5 <= cx && cx <= hx.hi + 1.5) rows.push(label);
      continue;
    }
    const corner = cx < vy.at - 0.1 * h && cy > hx.at + 0.1 * h &&
      vy.at - cx <= 3 * h && cy - hx.at <= 2 * h && (both || value.int === 0);
    if (corner) {
      origin(label, { x: value, y: value });
      continue;
    }
    if (both) continue;
    const digits = digit && /^[−–-]/.test(label.text) ? x1 - (digit * figures(label.text)) / 2 : cx;
    const below = y0 >= hx.at - Math.max(1, 0.15 * h) && y0 - hx.at <= 2 * h && [cx, digits].some((x) => hx.lo - (value.int < 0 ? 0.3 * h : 1.5) <= x && x <= hx.hi + 1.5),
      beside = x1 <= vy.at + 1.5 && vy.at - x1 <= 3 * h && vy.lo - 2.5 <= cy && cy <= vy.hi + 1.5;
    // A number set at a slant stands at the end by the axis.
    const lean = label.direction && Math.min(...label.direction.map(Math.abs)) > 0.3 ? ((label.size || h) / 2) * Math.abs(label.direction[1]) : null, end = lean !== null && (label.direction[1] < 0 ? x1 - lean : x0 + lean);
    if (lean !== null && y0 >= hx.at - 1 && y0 - hx.at <= 2 * h && hx.lo - 6 <= end && end <= hx.hi + 6) {
      candidates.x.push({ ...value, pos: end, label, slanted: true });
      claimed.add(label);
      continue;
    }
    if (below && beside) {
      between.push({ value, label, cx, cy });
      crossing.push({ ...value, x: cx, y: cy, digits, label });
    }
    if (below === beside) continue;
    candidates[below ? "x" : "y"].push({ ...value, pos: below ? cx : cy, ...(below ? { digits } : {}), label });
    claimed.add(label);
  }
  // A label near where the axes cross may stand both below the one and beside
  // the other ("– 1" on either axis): it is on the x axis when level with its
  // other labels, on the y axis when it ends at the edge theirs do, and
  // neither when both or neither hold (written_chart 17).
  const settled = { x: candidates.x.filter((c) => !claimedTwice(c.label)), y: candidates.y.filter((c) => !claimedTwice(c.label)) };
  for (const { value, label, cx, cy } of between) {
    const level = settled.x.some((c) => Math.abs(c.label.lineBox[3] - label.lineBox[3]) <= 0.15 * label.height),
      edge = settled.y.some((c) => Math.abs(c.label.lineBox[2] - label.lineBox[2]) <= 0.15 * label.height);
    if (level === edge) continue;
    candidates[level ? "x" : "y"].push({ ...value, pos: level ? cx : cy, ...(level ? { digits: digit ? label.lineBox[2] - (digit * figures(label.text)) / 2 : cx } : {}), label });
    claimed.add(label);
  }
  // With input.corner, a zero at the corner is not the origin of an axis that
  // prints its own zero.
  for (const name of corner ? ["x", "y"] : []) {
    const other = candidates[name === "x" ? "y" : "x"], own = candidates[name].filter((c) => !other.some((d) => d.label === c.label));
    candidates[name] = candidates[name].filter((c) => !(other.some((d) => d.label === c.label) && own.some((d) => d.int === c.int)));
  }
  // Numbers at a slant may all stand a little off their marks, by one amount.
  const leaning = candidates.x.filter((c) => c.slanted), feetAt = strokes.filter((s) => s.vertical && s.hi - s.lo >= 1 && s.hi - s.lo <= 10 && s.lo - 1 <= hx.at && hx.at <= s.hi + 1).map((s) => s.at);
  if (leaning.length >= 3 && feetAt.length) {
    const off = leaning.map((c) => feetAt.reduce((best, x) => (Math.abs(x - c.pos) < Math.abs(best) ? x - c.pos : best), Infinity));
    if (Math.max(...off.map(Math.abs)) <= 6 && Math.max(...off) - Math.min(...off) <= 1) leaning.forEach((c, i) => { c.pos += off[i]; });
  }
  // The same number printed twice in one place is one number.
  for (const name of ["x", "y"]) candidates[name] = candidates[name].filter((c, i, list) => !list.slice(0, i).some((d) => d.int === c.int && d.places === c.places && Math.abs(d.pos - c.pos) <= 1.5));
  // A wide minus carries the middle of every negative x label left of its tick
  // by one amount: where the other labels fix the scale, that amount is taken
  // off (written_chart 17).
  const worth = (c) => c.int / 10 ** c.places, negative = candidates.x.filter((c) => c.int < 0),
    others = candidates.x.filter((c) => c.int >= 0).sort((a, b) => a.int / 10 ** a.places - b.int / 10 ** b.places);
  if (negative.length && others.length >= 2 && worth(others.at(-1)) > worth(others[0])) {
    const slope = (others.at(-1).pos - others[0].pos) / (worth(others.at(-1)) - worth(others[0])),
      off = negative.map((c) => c.pos - others[0].pos - slope * (worth(c) - worth(others[0]))).sort((a, b) => a - b),
      shift = off[Math.floor(off.length / 2)];
    if (shift < 0 && shift >= -0.3 * negative[0].label.height && off.at(-1) - off[0] <= 1) for (const c of negative) c.pos -= shift;
  }
  // A scale counted both ways from a 0 between its ends ("80 60 … 0 … 60 80",
  // distance either side of a place): two or more evenly spaced numbers each
  // side, the same ones, falling to it and rising again. Those left of the 0
  // are below it on the scale; their labels stay as printed (written_chart 38).
  const both = [...candidates.x].sort((a, b) => a.pos - b.pos), centre = (both.length - 1) / 2, apart = both.length > 1 ? (both.at(-1).pos - both[0].pos) / (both.length - 1) : 0;
  const mirrored = both.length >= 5 && Number.isInteger(centre) && both[centre].int === 0 && both.every((c, i) => c.places === both[0].places &&
    c.int === Math.abs(i - centre) * both[centre + 1].int && c.int >= 0 && (i === centre || c.int > 0) && Math.abs(c.pos - both[0].pos - i * apart) <= 0.3 * c.label.height);
  if (mirrored) for (const c of both.slice(0, centre)) c.int = -c.int;
  const axes = {};
  // Unscaled: each axis has at most one number, a zero at the origin (the
  // corner "0", or a "0" beside the origin on that axis), placed there.
  // One axis of a sketch may print a scale instead: three or more numbers
  // beside it, fitted and confirmed by tick marks below like any scale, when
  // the other axis prints at most its origin "0" (never a run of numbers set
  // as one label under the x axis, an unread scale).
  // Numbers beside a sketch's axis that each stand where a dashed guide or a
  // plotted line reaches it, with no tick mark, name those places ("5000",
  // "100" and "120"), as letters do (written_chart 25).
  let scaledSide = null;
  const placeNames = new Set();
  const reaches = (name) => {
    const k = name === "x" ? 0 : 1, along = k ? vy : hx, lines = [], rows = rowsOf();
    // Strokes on one line with gaps of a dash are one line; a short one by itself is a tick mark.
    for (const s of strokes.filter((one) => one.vertical === !k).sort((a, b) => a.lo - b.lo)) {
      const line = rows.first(s.at, 0.3, (one) => s.lo - one.hi <= 4);
      if (line) line.hi = Math.max(line.hi, s.hi);
      else { lines.push({ at: s.at, lo: s.lo, hi: s.hi }); rows.add(s.at, lines.at(-1)); }
    }
    const met = lines.filter(({ lo, hi }) => lo - 4 <= along.at && along.at <= hi + 4), near = (at) => candidates[name].some((c) => Math.abs(c.pos - at) <= 1.5);
    if (met.some(({ at, lo, hi }) => hi - lo <= 10 && near(at))) return [];
    return met.filter(({ lo, hi }) => hi - lo > 10).map(({ at }) => at)
      .concat(segments.filter((s) => Math.abs(s.a[k] - s.b[k]) > 0.3 && Math.abs(s.a[1 - k] - s.b[1 - k]) > 0.3).flatMap((s) => [s.a, s.b]).filter((p) => Math.abs(p[1 - k] - along.at) <= 4).map((p) => p[k]));
  };
  if (unscaled) {
    for (const name of ["x", "y"]) {
      const at = name === "x" ? vy.at : hx.at, own = candidates[name].filter((c) => !(c.int === 0 && Math.abs(c.pos - at) <= Math.max(1.5, c.label.height)));
      // Three or more on one scale are that scale's.
      const scale = [...candidates[name]].sort((p, q) => worth(p) - worth(q)), [first, last] = [scale[0], scale.at(-1)];
      const even = scale.length >= 3 && worth(last) > worth(first) && scale.every((c) =>
        Math.abs(c.pos - first.pos - (last.pos - first.pos) * (worth(c) - worth(first)) / (worth(last) - worth(first))) <= 1.5);
      // Else each may name a corner of the plotted line above it (a journey's times).
      const met = (at) => at.length && own.every((c) => at.some((pos) => Math.abs(pos - c.pos) <= c.label.height / 2));
      const guided = own.length && !even ? reaches(name) : [], k = name === "x" ? 0 : 1;
      const places = !own.length || even || met(guided) ? guided
        : segments.filter((s) => Math.abs(s.a[1 - k] - s.b[1 - k]) > 0.3 || Math.abs(s.a[1 - k] - (k ? vy : hx).at) > 4).flatMap((s) => [s.a[k], s.b[k]]);
      if (own.length && !even && met(places)) {
        for (const c of own) claimed.delete(c.label), placeNames.add(c.label);
        candidates[name] = candidates[name].filter((c) => !own.includes(c));
      }
      const list = candidates[name];
      if (list.length >= 3 && !scaledSide) {
        scaledSide = name;
        continue;
      }
      if (list.length > 1 || list.some((c) => c.int !== 0 || Math.abs(c.pos - at) > Math.max(1.5, c.label.height))) return null;
      axes[name] = { unscaled: true, name, sorted: list };
    }
    // A run of numbers under guides, one each, names them ("950 1050").
    if (rows.length && scaledSide !== "x") {
      const feet = [...new Set(reaches("x").map((at) => Math.round(at)))];
      if (rows.every((row) => row.text.split(/\s+/).length === feet.filter((at) => row.lineBox[0] - 3 <= at && at <= row.lineBox[2] + 3).length))
        rows.splice(0).forEach((row) => placeNames.add(row));
    }
    if (scaledSide && rows.length) return null;
  }
  // One axis may name categories instead (a bar chart): no numbers of its own
  // beyond the origin's, and two or more evenly spaced words.
  // (A number hidden under another in its place, and printed again at its own, is none of the scale.)
  for (const n of ["x", "y"]) candidates[n] = candidates[n].filter((c) => !(candidates[n].some((other) => other !== c && other.int === c.int && other.places === c.places && Math.abs(other.pos - c.pos) > 4) &&
    candidates[n].some((other) => (other.int !== c.int || other.places !== c.places) && Math.abs(other.pos - c.pos) <= 2 && !candidates[n].some((twin) => twin !== other && twin.int === other.int && twin.places === other.places))));
  const origins = new Set(candidates.x.filter((c) => candidates.y.some((d) => d.label === c.label)).map((c) => c.label));
  // Or the numbers beside level bars that stand on the y axis, one at the middle of
  // each, only name them ("site 1" to "4"; written_chart 42).
  const flatBars = barBoxes.filter(([a, b, c, d]) => Math.abs(a - vy.at) <= 1 && c - a > d - b && b >= vy.lo - 1 && d <= vy.hi + 1), rowed = !unscaled && flatBars.length >= 2 && candidates.x.length >= 3 &&
    candidates.y.length > 1 && candidates.y.every((c) => Number.isInteger(worth(c)) && c.int !== 0) && worth([...candidates.y].sort((p, q) => p.pos - q.pos)[0]) === 1 &&
    flatBars.every(([, b, , d]) => candidates.y.filter((c) => Math.abs(c.pos - (b + d) / 2) <= 2).length === 1);
  // Or the numbers under upright bars, one at the middle of each, at uneven steps or
  // two alone, only name them (years: "2004", "2012", "2018").
  const feet = [...new Map(barBoxes.filter(([a, b, c, d]) => c - a >= 4 && Math.abs(d - hx.at) <= 1.5 && a >= hx.lo - 1 && c <= hx.hi + 1 && d > b + 1).map(([a, , c]) => [Math.round((a + c) / 2), (a + c) / 2])).values()];
  const footing = candidates.x.filter((c) => !origins.has(c.label)).sort((p, q) => p.pos - q.pos), stepOf = (i) => (footing[i + 1].pos - footing[i].pos) / (worth(footing[i + 1]) - worth(footing[i]));
  // Or the numbers under the middle of the stretches between tick marks, or, with no
  // mark along the axis, of bars standing on it, name those stretches ("1990", "1995").
  const crossMarks = strokes.filter((s) => s.vertical && s.hi - s.lo >= 1 && s.hi - s.lo <= 10 && s.lo - 1 <= hx.at && hx.at <= s.hi + 1), longest = Math.max(...crossMarks.map((s) => s.hi - s.lo)), longer = crossMarks.filter((s) => s.hi - s.lo >= longest - 0.5);
  // (Of marks of two lengths, the long ones part the stretches.)
  const marksAt = [hx.lo, hx.hi, ...(longer.length >= 3 && longest >= 1.4 * Math.min(...crossMarks.map((s) => s.hi - s.lo)) ? longer : crossMarks).map((s) => s.at)].sort((p, q) => p - q).filter((v, i, list) => !i || v - list[i - 1] > 1);
  const groupsOf = barBoxes.filter(([a, b, c, d]) => c - a >= 4 && Math.abs(d - hx.at) <= 1.5 && a >= hx.lo - 1 && c <= hx.hi + 1 && d > b + 1).sort((p, q) => p[0] - q[0]).reduce((out, [a, , c]) => {
    const last = out.at(-1);
    if (last && a <= last[1] + 1) last[1] = Math.max(last[1], c); else out.push([a, c]);
    return out;
  }, []);
  const mids = marksAt.slice(1).map((v, i) => (v + marksAt[i]) / 2);
  // (The axis may begin a little before the first stretch, and numbers at one slant all stand a little to one side.)
  if (marksAt.length > 3 && marksAt[1] - marksAt[0] < 0.5 * (marksAt[2] - marksAt[1])) mids.shift();
  const aslant = footing.length >= 3 && footing.length === mids.length && footing.every((c) => c.slanted) ? footing.map((c, i) => c.pos - mids[i]) : [], leanBy = aslant.length && Math.max(...aslant) - Math.min(...aslant) <= 1 && Math.abs(aslant[0]) <= 6 && Math.abs(aslant[0]) > 3 ? aslant[0] : 0;
  if (leanBy) for (const c of candidates.x) if (footing.includes(c)) c.pos -= leanBy;
  const celled = !unscaled && !rowed && footing.length >= 3 && candidates.y.length >= 3 && footing.every((c) => Number.isInteger(worth(c)) && !marksAt.some((x) => Math.abs(x - c.pos) <= 2)) &&
    (marksAt.length > 3 ? !leanBy && mids.length === footing.length && footing.every((c, i) => Math.abs(mids[i] - c.pos) <= 3)
      : groupsOf.length >= 3 && groupsOf.every(([a, c]) => footing.some((one) => Math.abs((a + c) / 2 - one.pos) <= 3)));
  const footed = celled || !unscaled && !rowed && footing.length >= 2 && feet.length === footing.length && candidates.y.length >= 3 && footing.every((c) => Number.isInteger(worth(c)) && feet.filter((x) => Math.abs(x - c.pos) <= 3).length === 1) &&
    (footing.length === 2 || footing.slice(2).some((_, i) => Math.abs(stepOf(i + 1) - stepOf(i)) > 0.05 * Math.abs(stepOf(0))));
  const categorical = rowed ? "y" : footed ? "x" : !unscaled && ["x", "y"].find((name) =>
    candidates[name].every((c) => origins.has(c.label)) && candidates[name === "x" ? "y" : "x"].length >= 3);
  if (categorical) {
    const own = sized.filter((label) => !claimed.has(label));
    // A y axis printing no names of its own (nothing left of it above the x
    // axis) may take the rows of the chart beside it (shared, from
    // chartOfBlock options.rows) when the two y axes span the same height;
    // kernel.js keeps the chart only when its bars stand on those rows.
    const marked = barBoxes.some(([x0]) => Math.abs(x0 - vy.at) <= 1.5) || strokes.some((s) => !s.vertical && s.hi - s.lo <= 10 &&
      s.lo - 1 <= vy.at && vy.at <= s.hi + 1 && Math.abs(s.at - hx.at) > 2);
    const groups = (footed ? footing.map((c) => ({ labels: [c.label], text: c.label.text, pos: c.pos })) : rowed ? candidates.y.map((c) => ({ labels: [c.label], text: c.label.text, pos: (c.label.lineBox[1] + c.label.lineBox[3]) / 2 })).sort((p, q) => p.pos - q.pos) : null) ?? (ranged.length && categorical === "x" ? ranged.map((list) => ({ labels: list, text: list.map((label) => label.text).join(" "), pos: (Math.min(...list.map((l) => l.lineBox[0])) + Math.max(...list.map((l) => l.lineBox[2]))) / 2 })).sort((p, q) => p.pos - q.pos) : null) ?? categories(own, categorical, foot, vy, marked) ?? (shared && categorical === "y" &&
      Math.abs(shared.lo - vy.lo) <= 1.5 && Math.abs(shared.hi - vy.hi) <= 1.5 &&
      !own.some((label) => label.lineBox[2] <= vy.at + 1.5 && (label.lineBox[1] + label.lineBox[3]) / 2 < hx.at)
      ? shared.groups.map((group) => ({ ...group, labels: [] })) : null);
    if (!groups) return null;
    // Bars evenly side by side of which only some are named ("Apr", "Jul", "Oct"): the others' names are blank.
    const columns = categorical !== "x" || groups.sets ? [] : [...new Map(barBoxes.filter(([a, b, c, d]) => c - a >= 4 && (Math.abs(d - hx.at) <= 1.5 || Math.abs(b - hx.at) <= 1.5) && a >= hx.lo - 1 && c <= hx.hi + 1).map(([a, , c]) => [Math.round((a + c) / 2), (a + c) / 2])).values()].sort((p, q) => p - q);
    const pitch = (columns.at(-1) - columns[0]) / (columns.length - 1);
    if (columns.length >= 5 && groups.length >= 3 && groups.length < columns.length && columns.every((x, i) => Math.abs(x - columns[0] - i * pitch) <= 1) && groups.every((g) => columns.filter((x) => Math.abs(x - g.pos) <= 3).length === 1))
      groups.splice(0, groups.length, ...columns.map((x) => groups.find((g) => Math.abs(g.pos - x) <= 3) ?? { labels: [], text: "", pos: x }));
    for (const group of groups) group.labels.forEach((label) => claimed.add(label));
    for (const { label } of groups.sets ?? []) claimed.add(label);
    candidates[categorical] = [];
    axes[categorical] = { categorical: true, groups, name: categorical };
  }
  // An x scale printed largely in runs of tick labels set as one label each
  // ("0.5 1", "1.5", "2 2.5 3"): when its separate labels do not fit alone,
  // each number of a run is placed at the one tick mark standing on the axis
  // under its share of the run (within half a line). A number with no such
  // mark, or with two, places none of the runs.
  const runTicks = () => {
    // The dashes of a gridline are no tick marks.
    const dashes = new Set(segments.filter((s) => s.whole && !s.joined).map((s) => s.paint));
    const marks = strokes.filter((s) => s.vertical && !dashes.has(segments[s.index].paint) && s.hi - s.lo <= 12 && s.lo - 1 <= hx.at && hx.at <= s.hi + 1 &&
      (hx.lo + 1 < s.at || (s.at >= hx.lo - 0.5 && s.lo >= hx.at - 0.5 && s.hi > hx.at + 1)) && s.at <= hx.hi + 1);
    const placed = [];
    for (const row of rows) {
      let offset = 0;
      for (const token of row.text.split(/\s+/)) {
        const start = row.text.indexOf(token, offset), share = row.lineBox[0] +
          ((row.lineBox[2] - row.lineBox[0]) * (start + token.length / 2)) / row.text.length;
        offset = start + token.length;
        const under = [...new Set(marks.filter((s) => Math.abs(s.at - share) <= row.height / 2).map((s) => Math.round(s.at * 10)))];
        if (under.length !== 1) return [];
        placed.push({ ...number(token), printed: token, pos: under[0] / 10, label: row });
      }
    }
    return placed;
  };
  // Marks for a few numbers (input.sparse): strokes across the axis, and dashed
  // guides starting on it, a plotted line's end on it, and the far side of the
  // plot's frame ("100" where the box of a Lorenz diagram ends).
  // The frame's sides that tell where a number stands.
  const farSide = (s, name) => {
    const across = name === "x" ? vy : hx;
    return s.vertical === (name === "x") && Math.abs(s.at - (name === "x" ? hx.hi : vy.lo)) <= 1 && Math.abs(s.lo - across.lo) <= 2 && Math.abs(s.hi - across.hi) <= 2;
  };
  const sparseMarks = (name) => {
    const along = name === "x" ? hx : vy;
    return strokes.filter((s) => s.vertical === (name === "x") && s.lo - 1 <= along.at && along.at <= s.hi + 1 && s.hi - s.lo <= 10 ||
      farSide(s, name) ||
      s.vertical === (name === "x") && s.dashed && Math.min(Math.abs(s.lo - along.at), Math.abs(s.hi - along.at)) <= 6).map((s) => s.at)
      .concat(segments.filter((s) => !s.curve && Math.abs(s.a[0] - s.b[0]) > 1 && Math.abs(s.a[1] - s.b[1]) > 1)
        .flatMap((s) => [s.a, s.b]).filter((p) => Math.abs(p[name === "x" ? 1 : 0] - along.at) <= 1).map((p) => p[name === "x" ? 0 : 1]));
  };
  for (const name of ["x", "y"]) {
    if (name === categorical || (unscaled && name !== scaledSide)) continue;
    const tolerance = Math.max(0.75, 0.01 * lengths[name]), read = (list) => {
      const places = Math.max(0, ...list.map((c) => c.places));
      const whole = list.map((c) => ({ ...c, int: c.int * 10 ** (places - c.places) }));
      const found = [whole, whole.map((c) => ({ ...c, pos: c.digits ?? c.pos }))].map((read) => fit(read, tolerance))
        .filter(Boolean).sort((a, b) => a.error - b.error)[0] ?? (sparse || unscaled ? sparseFit(whole, (name === "x" ? vy : hx).at, sparseMarks(name), tolerance) : null);
      return found && { ...found, places, name };
    };
    let found = read(candidates[name]);
    // The corner's 0 is the other axis's alone when this one's own numbers run
    // on without it (years).
    if (!found) {
      const own = candidates[name].filter((c) => !(c.int === 0 && claimedTwice(c.label)));
      if (own.length >= 3 && own.length < candidates[name].length) found = read(own);
    }
    // One number alone at a mark on the x axis runs from the 0 of the y axis, printed
    // where the two meet ("0", "40"; written_chart 49).
    if (!found && sparse && name === "x" && candidates.x.length === 1 && candidates.x[0].int > 0 && candidates.y.length >= 3 && Math.abs(vy.hi - hx.at) <= 1) {
      const nought = candidates.y.find((c) => c.int === 0 && Math.abs(c.pos - hx.at) <= c.label.height / 2);
      if (nought) found = read([{ ...nought, pos: vy.at, digits: undefined }, ...candidates.x]);
    }
    // Two numbers alone, one under each end of the x axis at a tick mark ("2015",
    // "2020"), are its scale where a grid is ruled between them (written_chart 39).
    if (!found && name === "x" && !unscaled && !sparse && candidates.x.length === 2) {
      const [a, b] = [...candidates.x].sort((p, q) => p.pos - q.pos), at = (c, end) => Math.abs((c.digits ?? c.pos) - end) <= c.label.height / 2 && strokes.some((s) => s.vertical && s.hi - s.lo <= 10 && Math.abs(s.at - end) <= 0.5 && s.lo - 1 <= hx.at && hx.at <= s.hi + 1);
      const ruled = new Set(strokes.filter((s) => s.vertical && hx.lo + 1 < s.at && s.at < hx.hi - 1 && s.width < axisWidth - 0.05 && s.hi - s.lo >= 0.9 * lengths.y).map((s) => Math.round(s.at)));
      if (a.places === b.places && a.int < b.int && at(a, hx.lo) && at(b, hx.hi) && ruled.size >= 4)
        found = { sorted: [{ ...a, pos: hx.lo }, { ...b, pos: hx.hi }], scale: "linear", u: (c) => c.int, first: { ...a, pos: hx.lo }, slope: lengths.x / (b.int - a.int), step: b.int - a.int, error: 0, places: a.places, name, ends: true };
    }
    const runs = !found && name === "x" ? runTicks() : [];
    if (runs.length) {
      found = read([...candidates.x, ...runs]);
      if (found) rows.forEach((row) => claimed.add(row));
    }
    if (!found) return null;
    // A number whose place lies past the axis's end is none of its ticks.
    const [lo, hi] = name === "x" ? [hx.lo, hx.hi] : [vy.lo, vy.hi];
    found.sorted = found.sorted.filter((c) => {
      const pos = found.first.pos + found.slope * (found.u(c) - found.u(found.first)), on = lo - 3 <= pos && pos <= hi + 3;
      if (!on) claimed.delete(c.label);
      return on;
    });
    if (found.sorted.length < (found.step === null || found.ends ? 2 : 3)) return null;
    axes[name] = found;
  }
  // A run of tick labels set as one label ("10.0 12.0 14.0") continues the x
  // progression when each value's predicted position lies under its share of
  // the run (within half a line); tick marks then confirm the positions.
  for (const row of axes.x.scale === "linear" ? rows : []) {
    const axis = axes.x, width = row.lineBox[2] - row.lineBox[0], found = [];
    let offset = 0;
    for (const token of row.text.split(/\s+/)) {
      const start = row.text.indexOf(token, offset), value = number(token);
      offset = start + token.length;
      if (value.places > axis.places) break;
      const int = value.int * 10 ** (axis.places - value.places),
        pos = axis.first.pos + axis.slope * (int - axis.first.int),
        share = row.lineBox[0] + (width * (start + token.length / 2)) / row.text.length;
      // The last number may stand at the axis's end, off the steps, at a tick mark of its own.
      const last = offset === row.text.length && Math.abs(pos - hx.hi) <= 1.5 && strokes.some((s) => s.vertical && s.hi - s.lo <= 12 && Math.abs(s.at - pos) <= 1 && s.lo - 1 <= hx.at && hx.at <= s.hi + 1);
      if (!axis.step || ((int - axis.first.int) % axis.step && !last) || axis.sorted.some((c) => c.int === int) ||
        found.some((c) => c.int === int) || Math.abs(pos - share) > row.height / 2) break;
      found.push({ ...value, int, printed: token, pos, label: row });
    }
    if (found.length !== row.text.split(/\s+/).length) continue;
    axis.sorted = [...axis.sorted, ...found].sort((a, b) => a.int - b.int);
    claimed.add(row);
  }
  // Where the axes cross inside the plot, a number near the crossing is both
  // under the x axis and left of the y axis: it is the one axis's on which its
  // value lies at its middle.
  for (const { label, x, y, digits, ...value } of crossing) {
    if (claimed.has(label)) continue;
    const fits = ["x", "y"].flatMap((name) => {
      const axis = axes[name];
      if (axis.scale !== "linear" || value.places > axis.places) return [];
      const int = value.int * 10 ** (axis.places - value.places), pos = axis.first.pos + axis.slope * (int - axis.first.int);
      return !axis.step || (int - axis.first.int) % axis.step || axis.sorted.some((c) => c.int === int) ||
        !(name === "x" ? [x, digits] : [y]).some((at) => Math.abs(at - pos) <= Math.max(0.75, 0.01 * lengths[name])) ? [] : [{ axis, int, pos }];
    });
    if (fits.length !== 1) continue;
    const [{ axis, int, pos }] = fits;
    axis.sorted = [...axis.sorted, { ...value, int, pos, label }].sort((a, b) => a.int - b.int);
    claimed.add(label);
  }
  // The last x label set with the variable ("300 v") continues the progression
  // when its value's position lies under the number.
  let variable = null;
  for (const end of axes.x.scale === "linear" ? lastLabels : []) {
    const axis = axes.x, [x0, , x1] = end.label.lineBox;
    if (end.places > axis.places) continue;
    const int = end.int * 10 ** (axis.places - end.places),
      pos = axis.first.pos + axis.slope * (int - axis.first.int),
      share = x0 + ((x1 - x0) * end.printed.length) / end.label.text.length;
    if (!axis.step || (int - axis.first.int) % axis.step || axis.sorted.some((c) => c.int === int) || pos < x0 || pos > share) continue;
    axis.sorted = [...axis.sorted, { ...end, int, pos }].sort((a, b) => a.int - b.int);
    claimed.add(end.label);
    variable = end.letter;
  }
  const standing = barBoxes.some(([x0, y0, x1, y1]) =>
    (Math.abs(y1 - hx.at) <= 1.5 && hx.lo - 1.5 <= x0 && x1 <= hx.hi + 1.5) ||
    (Math.abs(x0 - vy.at) <= 1.5 && vy.lo - 1.5 <= y0 && y1 <= vy.hi + 1.5));
  // Or a letter alone just past a numeric axis's end, level with it: the x
  // axis's on its right, the y axis's above its top or beside it. It is that
  // axis's symbol (a point label is never so placed).
  const endLetter = (name) => {
    if (name === categorical || (name === "x" && variable)) return null;
    const found = sized.filter((label) => {
      const [x0, y0, x1, y1] = label.lineBox, h = label.height;
      if (claimed.has(label) || !END_SYMBOL.test(label.text)) return false;
      // Level with a dashed guide that starts on the y axis, it names that height ("V").
      if (name === "y" && x1 <= vy.at && strokes.some((l) => l.dashed && !l.vertical && Math.abs(l.lo - vy.at) <= 4 && Math.abs((y0 + y1) / 2 - l.at) <= h / 2)) return false;
      return name === "x"
        ? x0 >= hx.hi - 2 && x0 - hx.hi <= 2 * h && y0 <= hx.at + h && y1 >= hx.at - h
        : (y1 <= vy.lo + 2 && vy.lo - y1 <= 2 * h && x0 <= vy.at + h && x1 >= vy.at - h) ||
          (Math.abs((y0 + y1) / 2 - vy.lo) <= h && ((x1 <= vy.at && vy.at - x1 <= 2 * h) || (x0 >= vy.at && x0 - vy.at <= 2 * h)));
    });
    // Or the one name under a sketch's x axis, in its last third ("V").
    const under = name === "x" && unscaled && !found.length ? sized.filter(({ text, lineBox: [x0, y0, x1, y1], height: h }) =>
      (y0 + y1) / 2 > hx.at && y0 - hx.at <= 2 * h && x0 >= hx.lo + h && x1 <= hx.hi + h) : [];
    if (under.length === 1 && !claimed.has(under[0]) && END_SYMBOL.test(under[0].text) && under[0].lineBox[0] >= hx.lo + (hx.hi - hx.lo) * 2 / 3) return under[0];
    return found.length === 1 ? found[0] : null;
  };
  const endLabels = { x: endLetter("x"), y: endLetter("y") };
  for (const label of Object.values(endLabels)) if (label) claimed.add(label);
  if (endLabels.x) variable = endLatex(endLabels.x.text);
  // Short perpendicular marks at the axis snap predicted tick positions.
  const used = new Set([...vertical[0].indices, ...horizontal[0].indices]);
  let unsnapped = false;
  const frame = [];
  for (const name of ["x", "y"]) {
    if (name === categorical) continue;
    const axis = axes[name], along = name === "x" ? hx : vy, across = name === "x" ? vy : hx;
    if (axis.unscaled) {
      // Short marks across the axis at the origin are its furniture.
      for (const s of strokes) if (s.vertical === (name === "x") && s.hi - s.lo >= 1 && s.hi - s.lo <= 10 &&
        s.lo - 1 <= along.at && along.at <= s.hi + 1 && Math.abs(s.at - across.at) <= 1) used.add(s.index);
      axis.ticks = axis.sorted.map((c) => ({ c, pos: across.at }));
      continue;
    }
    const near = strokes.filter((s) => s.vertical === (name === "x") && s.hi - s.lo >= 1 && s.hi - s.lo <= 10 &&
      s.lo - 1 <= along.at && along.at <= s.hi + 1 && !used.has(s.index));
    const predicted = (c) => axis.first.pos + axis.slope * (axis.u(c) - axis.u(axis.first));
    // The label one step past either end, set off the corner of the plot by its
    // wide minus ("-6" under the left end of the x axis), stands at its own mark.
    if (name === "x" && axis.scale === "linear" && axis.step && axis.sorted.length >= 3) for (const label of sized) {
      const value = claimed.has(label) ? null : number(label.text), first = axis.sorted[0], last = axis.sorted.at(-1);
      if (!value || value.places > axis.places) continue;
      const c = { ...value, int: value.int * 10 ** (axis.places - value.places), printed: label.text, label }, at = predicted(c), [x0, y0, x1, y1] = label.lineBox;
      if ((c.int !== first.int - axis.step && c.int !== last.int + axis.step) || !(near.some((s) => Math.abs(s.at - at) <= 1) || Math.abs(at - along.lo) <= label.height / 2) || at < x0 || at > x1 ||
        Math.abs((y0 + y1 - last.label.lineBox[1] - last.label.lineBox[3]) / 2) > label.height / 4) continue;
      axis.sorted = [...axis.sorted, { ...c, pos: at }].sort((a, b) => a.int - b.int);
      claimed.add(label);
    }
    // With input.corner, a gridline of a full grid crossing or meeting the
    // axis (one of three or more of one span) confirms a label with no mark.
    const spanning = strokes.filter((s) => s.vertical === (name === "x") && s.hi - s.lo >= 30 &&
      s.lo - 1 <= along.at && along.at <= s.hi + 1 && Math.abs(s.at - across.at) > 1);
    const gridMarks = corner ? spanning.filter((s) =>
      spanning.filter((t) => Math.abs(t.lo - s.lo) <= 2 && Math.abs(t.hi - s.hi) <= 2).length >= 3) : [];
    // With input.corner, a mark within the label's own extent along the axis
    // also confirms it (MCQ label boxes sit a little off their ticks).
    const own = (c, s) => {
      const [lo, hi] = name === "x" ? [c.label.lineBox[0], c.label.lineBox[2]] : [c.label.lineBox[1], c.label.lineBox[3]];
      return corner && lo <= s.at && s.at <= hi;
    };
    // Labels printed a little off their marks: when each has one mark within
    // 2 pt and those marks are evenly placed for the values, they are its own.
    // (A 0 at the other axis has that line for its mark.)
    const beside = axis.sorted.map((c) => { const own = near.filter((s) => Math.abs(s.at - predicted(c)) <= 2); return !own.length && c.int === 0 && Math.abs(across.at - predicted(c)) <= 2 ? [across] : own; }), [head, tail] = [axis.sorted[0], axis.sorted.at(-1)];
    const even = axis.sorted.length >= 3 && beside.every((list) => list.length === 1) && beside.every(([s], i) => Math.abs(s.at - beside[0][0].at -
      (beside.at(-1)[0].at - beside[0][0].at) * (axis.u(axis.sorted[i]) - axis.u(head)) / (axis.u(tail) - axis.u(head))) <= 0.3);
    // One mark for every number of the y axis, or with no marks one level line, a little off them all, tells their places.
    const levels = name !== "y" || axis.scale !== "linear" || axis.sorted.length < 4 ? [] : (near.length ? near.map((s) => s.at) : [across.at, ...spanning.map((s) => s.at)]).sort((p, q) => p - q).filter((v, i, list) => !i || v - list[i - 1] > 1).reverse();
    const onLines = levels.length === axis.sorted.length && !even && axis.sorted.some((c, i) => Math.abs(levels[i] - predicted(c)) > 1) && axis.sorted.every((c, i) => Math.abs(levels[i] - predicted(c)) <= 0.25 * c.label.height && Math.abs(levels[i] - levels[0] -
      (levels.at(-1) - levels[0]) * (axis.u(c) - axis.u(head)) / (axis.u(tail) - axis.u(head))) <= 0.5) ? levels : null;
    axis.ticks = axis.sorted.map((c, i) => {
      if (onLines) {
        const own = near.find((s) => s.at === onLines[i]);
        if (own) used.add(own.index);
        return { c, pos: onLines[i], mark: own };
      }
      const close = even ? beside[i] : near.filter((s) => Math.abs(s.at - predicted(c)) <= 1);
      const mark = (close.length ? close : near.filter((s) => own(c, s)))
        .sort((a, b) => Math.abs(a.at - predicted(c)) - Math.abs(b.at - predicted(c)))[0];
      if (mark === across) return { c, pos: across.at };
      if (mark) used.add(mark.index);
      const gridline = !mark && gridMarks.find((s) => Math.abs(s.at - predicted(c)) <= 1);
      if (gridline) return { c, pos: gridline.at };
      if (!mark && Math.abs(predicted(c) - across.at) > 0.3) {
        // With input.corner, the other axis confirms the label printed at its
        // foot (the first x label under the y axis), as a mark would (1 pt).
        if (corner && Math.abs(predicted(c) - across.at) <= 1) return { c, pos: across.at };
        // So does the far side of the plot's frame the label printed at it.
        const side = corner && sparse && strokes.find((s) => farSide(s, name) && Math.abs(s.at - predicted(c)) <= 1);
        if (side) {
          if (!side.dashed) frame.push({ points: name === "x" ? [[side.at, hx.at], [side.at, vy.lo]] : [[vy.at, side.at], [hx.hi, side.at]], width: side.width });
          return { c, pos: side.at };
        }
        unsnapped = true;
      }
      return { c, pos: mark ? mark.at : predicted(c), mark };
    });
    // With no mark or gridline at any label, the labels' middles alone place the
    // scale: a zero just off the other axis stands on it, and the rest move
    // with it (written_chart 17).
    const zero = axis.scale === "linear" && !axis.ticks.some((t) => t.mark) && !spanning.length && axis.ticks.find((t) => t.c.int === 0);
    if (zero && Math.abs(across.at - zero.pos) <= 0.15 * zero.c.label.height) {
      const shift = across.at - zero.pos;
      for (const t of axis.ticks) t.pos += shift;
    }
    // An end label with no mark is placed by the labels that have one, when
    // three or more do (written_chart 17).
    const sure = axis.scale === "linear" ? axis.ticks.filter((t) => t.mark) : [];
    if (sure.length >= 3) {
      const [p, q] = [sure[0], sure.at(-1)], slope = (q.pos - p.pos) / (q.c.int - p.c.int), closed = axis.ticks[0].mark && axis.ticks.at(-1).mark;
      for (const t of axis.ticks) if (!t.mark && !gridMarks.some((s) => s.at === t.pos)) {
        const pos = p.pos + slope * (t.c.int - p.c.int);
        // (Between marks, only the number at the other axis is moved, onto it.)
        if (Math.abs(pos - across.at) <= 0.5) t.pos = across.at;
        else if (!closed) t.pos = pos;
      }
    }
    if (numbered && axis.ticks.some((t) => !t.mark && Math.abs(t.pos - across.at) > 1 && !strokes.some((s) => s.vertical === (name === "x") &&
      Math.abs(s.at - t.pos) <= 1 && s.lo - 1 <= along.at && along.at <= s.hi + 1))) return null;
    const [a, b] = [axis.ticks[0], axis.ticks.at(-1)];
    axis.slope = (b.pos - a.pos) / (axis.u(b.c) - axis.u(a.c));
    axis.origin = [a.pos, axis.u(a.c)];
    axis.at = (pos) => {
      const u = axis.origin[1] + (pos - axis.origin[0]) / axis.slope;
      return (axis.scale === "log" ? 10 ** u : u) / 10 ** axis.places;
    };
    axis.along = along;
    axis.across = across;
    axis.error = Math.max(...axis.ticks.map(({ c, pos }) =>
      Math.abs(pos - (a.pos + axis.slope * (axis.u(c) - axis.u(a.c))))));
    if (axis.error > Math.max(0.75, 0.01 * lengths[name])) return null;
    // A scaled axis also keeps its unlabelled tick marks (minor ticks, as on
    // a number line): strokes across the axis within its extent, of the
    // labelled marks' weight (within 0.05 pt), all on one lattice of 2 to 10
    // steps per labelled step (within a tenth of a step). Either each has both
    // ends within half a point (about a stroke's width) of a labelled mark's,
    // or, the common shorter convention (IB Biology and Chemistry graphs),
    // all are shorter, one length (within half a point), sharing one end with
    // the labelled marks; with a shorter set, marks of the labelled length
    // are left as they were. Anything off the lattice leaves none recorded.
    // They are kept below only on a chart with no printed gridline.
    const labelled = axis.ticks.map((t) => t.mark).filter(Boolean);
    if (axis.scale === "linear" && labelled.length >= 2) {
      const weight = (s) => labelled.some((m) => Math.abs(s.width - m.width) <= 0.05);
      const free = near.filter((s) => !used.has(s.index) && weight(s) && along.lo - 1 <= s.at && s.at <= along.hi + 1);
      const full = free.filter((s) => labelled.some((m) => Math.abs(s.lo - m.lo) <= 0.5 && Math.abs(s.hi - m.hi) <= 0.5));
      const span = Math.min(...labelled.map((m) => m.hi - m.lo));
      const short = free.filter((s) => s.hi - s.lo < span - 0.5 &&
        labelled.some((m) => Math.abs(s.lo - m.lo) <= 0.5 || Math.abs(s.hi - m.hi) <= 0.5));
      const one = short.every((s) => Math.abs(s.lo - short[0].lo) <= 0.5 && Math.abs(s.hi - short[0].hi) <= 0.5);
      const extra = (short.length ? (one ? short : []) : full).sort((p, q) => p.at - q.at);
      const major = Math.abs(axis.slope * axis.step), all = [...labelled, ...extra].sort((p, q) => p.at - q.at),
        gap = Math.min(...all.slice(1).map((s, i) => s.at - all[i].at)), k = Math.round(major / gap), step = major / k;
      if (extra.length && gap > 0.3 && k >= 2 && k <= 10 && extra.every((s) => {
        const n = (s.at - axis.ticks[0].pos) / step;
        return Math.abs(n - Math.round(n)) * step <= Math.max(0.5, 0.1 * step);
      })) {
        axis.minors = extra;
        axis.k = k;
        // Printed reach across the axis (above and below the x axis, left and
        // right of the y axis), labelled and minor, when the minor are shorter.
        if (short.length) {
          const reach = (list) => [along.at - Math.min(...list.map((s) => s.lo)), Math.max(...list.map((s) => s.hi)) - along.at]
            .map((v) => round(Math.max(0, v)));
          axis.reach = { tick_pt: reach(labelled), minor_tick_pt: reach(extra) };
        }
      }
    }
  }

  // 3. Captions: left of the y ticks, below the x ticks. Labels stacked line
  // under line read as one caption: words over a fraction bar (or over a bare
  // unit) are quantity over unit; otherwise a "quantity / unit" wrapped over
  // lines, its slash on the last line.
  // On an unscaled axis a short name ("P1", "Wn") level with a dashed line
  // that starts on the y axis, or centred under one that starts on the x axis,
  // names that guide (mcq-chart.js sketchMarks), never the axis.
  const guided = ({ text, lineBox: [x0, y0, x1, y1], height: h }) => unscaled && /^\p{L}(?:[\p{L}\p{N}′'₀-₉]{0,2}|max|min)$/u.test(text) &&
    strokes.some((s) => s.dashed && (s.vertical
      ? Math.abs(s.hi - hx.at) <= 4 && Math.abs((x0 + x1) / 2 - s.at) <= h / 2 && y0 >= hx.at - 1 && y0 - hx.at <= h
      : Math.abs(s.lo - vy.at) <= 4 && Math.abs((y0 + y1) / 2 - s.at) <= h / 2 && x1 <= vy.at + 1 && vy.at - x1 <= h));
  // What an equation set in two pieces goes on with ("y =" and "f(x)") is no title.
  const follows = ({ lineBox: [x, y0, , y1], height: h }) => sized.some((other) => /\p{L}\s*=$/u.test(other.text) && x >= other.lineBox[2] - 1 && x - other.lineBox[2] <= 0.6 * h && Math.abs(y0 + y1 - other.lineBox[1] - other.lineBox[3]) <= h / 2);
  // A footnote ("* Data for 2021 is estimated") is no title.
  // A name with an arrow from it to the y axis ("Station →") stands for a place on it.
  const pointed = ({ lineBox: [, b, c, d] }) => segments.some((s) => !s.curve && Math.abs(s.a[1] - s.b[1]) <= 0.3 && b < s.a[1] && s.a[1] < d && Math.min(s.a[0], s.b[0]) - c >= -1 && Math.min(s.a[0], s.b[0]) - c <= 6 &&
    Math.abs(s.a[0] - s.b[0]) >= 10 && Math.max(s.a[0], s.b[0]) <= vy.at + 1 && heads.some(({ points }) => points.some(([x, y]) => Math.hypot(x - Math.max(s.a[0], s.b[0]), y - s.a[1]) <= 4)));
  const rest = sized.filter((label) => !label.sample && !pointed(label) && !/^[*†]\s*\p{L}/u.test(label.text) && !claimed.has(label) && !placeNames.has(label) && !guided(label) && !follows(label));
  const tickBox = (name) => union(name === categorical
    ? axes[name].groups.flatMap((g) => g.labels.map((l) => l.lineBox))
    : axes[name].ticks.map(({ c }) => c.label.lineBox));
  // Bar charts and histograms are captioned in words alone ("Frequency
  // density", "Country"): a categorical axis, or bars standing on an axis.
  const unitless = Boolean(categorical) || standing;
  const centreY = (label) => (label.lineBox[1] + label.lineBox[3]) / 2;
  // A rule between two stacked lines (a fraction bar): a horizontal stroke or
  // thin filled bar across both.
  const rules = [
    ...segments.filter((s) => Math.abs(s.a[1] - s.b[1]) <= 0.3)
      .map((s) => [Math.min(s.a[0], s.b[0]), s.a[1], Math.max(s.a[0], s.b[0])]),
    ...bars.map(([x0, y0, x1, y1]) => [x0, (y0 + y1) / 2, x1]),
  ];
  const ruled = (upper, lower) => rules.some((rule) => barBetween(rule, upper.lineBox, lower.lineBox));
  // A single letter or a lone symbol is a point label ("C", "×"), never a
  // caption, whatever unit it spells.
  // Words alone are a unitless title ("Cumulative frequency"), chosen only when
  // no stack reads with a unit; off bar charts it must be centred on its axis.
  const readStack = (stack) => {
    if (yearTitle && stack.length === 1 && stack[0] === yearTitle) return { title: yearTitle.text, labels: stack };
    const words = joinLines(stack.map((label) => label.text));
    if (/^\p{L}$/u.test(words) || !/[\p{L}\p{N}]/u.test(words)) return null;
    const found = readUnits(stack);
    return found ?? ((stack.length > 1 ? STACKED_WORDS : QUANTITY_WORDS).test(words) && !stack.some((label) => number(label.text))
      ? { quantity: words, labels: stack, unitless: true }
      // What the quantity is counted in, in brackets over several lines, is no unit Peep
      // knows: the title as printed ("emissions / (million metric tonnes / of …)").
      : stack.length > 2 && words.length <= 110 && /^\p{L}{3}[^()]*\s\(\p{L}{3}[^()]*\)$/u.test(words) ? { title: words, labels: stack } : null);
  };
  const readUnits = (stack) => {
    const texts = stack.map((label) => label.text), printed = joinLines(texts),
      italic = new Set(stack.flatMap((label) => label.italic ?? []));
    const worded = (found) => found && (!found.quantity || (stack.length > 1 ? STACKED_WORDS : QUANTITY_WORDS).test(found.quantity)) ? { ...found, labels: stack } : null;
    if (stack.length === 1) {
      const found = parseCaption(texts[0], italic);
      return found && { ...found, labels: stack };
    }
    // An index set as a label of its own at the far end of a title that runs up
    // the page ("mmol dm" with a small "–3") is its last unit's power.
    const [index, title] = stack, tall = ({ lineBox: [a, b, c, d] }) => d - b > 3 * (c - a);
    if (stack.length === 2 && tall(title) && /^[-–−]?\d$/.test(index.text.trim()) && /\/.*\p{L}$/u.test(title.text.trim()) && index.lineBox[2] - index.lineBox[0] < 0.75 * (title.lineBox[2] - title.lineBox[0]) &&
      Math.abs(index.lineBox[3] - title.lineBox[1]) <= 2 && index.lineBox[0] < title.lineBox[0]) {
      const found = parseCaption(title.text.trim() + index.text.trim().replace(/^[-–−]/, "⁻").replace(/\d/, (d) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[d]), italic);
      if (found) return { ...found, labels: stack };
    }
    const split = stack.findIndex((label, k) => k && ruled(stack[k - 1], label));
    if (split > 0)
      return worded(splitTitle(joinLines(texts.slice(0, split)), joinLines(texts.slice(split)), { italic, printed }));
    // The one slash of the title may stand before its last line, when the unit
    // runs on over the lines ("/ thousand" over "km²"): only as an SI unit.
    const found = parseCaption(printed, italic), early = texts.slice(0, -1).some((text) => text.includes("/"));
    if (early && printed.split("/").length === 2 && found?.quantity && found.unit?.includes("\\pu{")) return { ...found, labels: stack };
    // "counts / s" under "corrected count rate" is a unit of its own.
    if (/^counts\s*\/\s*\p{L}+$/u.test(texts.at(-1)) && !early) return { quantity: joinLines(texts.slice(0, -1)), unit: captionUnit(texts.at(-1), true), labels: stack };
    if (captionUnit(texts.at(-1), false))
      return worded(splitTitle(joinLines(texts.slice(0, -1)), texts.at(-1), { words: false, italic, printed }));
    // The unit in brackets on a line of its own ("distance / from CBD / (km)").
    if (!early && /^\([^()]+\)$/.test(texts.at(-1)) && found?.quantity && found.unit) return worded(found);
    if (early || !texts.at(-1).includes("/")) return null;
    return found?.quantity || found?.symbol || found?.title ? { ...found, labels: stack } : null;
  };
  const centred = (stack, name) => {
    const [x0, y0, x1, y1] = union(stack.map((label) => label.lineBox));
    return name === "x" ? Math.abs((x0 + x1) / 2 - (hx.lo + hx.hi) / 2) <= 0.25 * lengths.x
      : Math.abs((y0 + y1) / 2 - (vy.lo + vy.hi) / 2) <= 0.25 * lengths.y;
  };
  const caption = (name) => {
    const ticks = (!unscaled || name === scaledSide) && tickBox(name);
    // A row of names between a sketch's x axis and its title sets the title lower.
    const namesUnder = unscaled && name === "x" && sized.some((label) => (placeNames.has(label) || guided(label) || PLACES.test(label.text)) &&
      label.lineBox[1] >= hx.at - 1 && label.lineBox[1] - hx.at <= label.height);
    // The y caption may sit between two tick labels, beside the ticks' column.
    // An unscaled axis's title may also sit level with its origin "0", past
    // the x axis's end level with it, or over the y axis's top.
    // Words at the usual distance leave what stands lower alone.
    const reach = namesUnder ? 5 : unscaled && rest.some(({ text, lineBox: [x0, y0, x1], height: h }) => /\p{L}{3}/u.test(text) && y0 >= hx.at && y0 - hx.at <= 3 * h && hx.lo - 20 <= x0 && x1 <= hx.hi + 20) ? 3 : 3.5;
    let area = rest.filter((label) => {
      const [x0, y0, x1, y1] = label.lineBox, h = label.height;
      if (unscaled && name !== scaledSide) return name === "x"
        ? centreY(label) >= hx.at - 0.5 * h && y0 - hx.at <= reach * h && hx.lo - 20 <= x0 && x0 <= hx.hi + 2 * h &&
          // A word standing on the axis in its left half ("sea") is printed on the graph.
          !(centreY(label) < hx.at && hx.lo < x0 && x1 < (hx.lo + hx.hi) / 2)
        : (x1 <= vy.at - 1 && vy.lo - 20 <= y0 && y1 <= hx.at - 0.5 * h) ||
          (y1 <= vy.lo + 2 && vy.lo - y1 <= 2 * h && x0 <= vy.at + h && x1 >= vy.at - h);
      return name === "x"
        ? centreY(label) >= ticks[3] && hx.lo - 20 <= x0 && x1 <= hx.hi + 30
        : x1 <= vy.at - 1 && vy.lo - 20 <= y0 && y1 <= vy.hi + 20;
    }).sort((a, b) => a.lineBox[1] - b.lineBox[1]);
    // Names of guides or lines just under a sketch's x axis ("Q₂ Q₃") stand over
    // its title's words and are no part of them.
    if (unscaled && name === "x") {
      const first = area.findIndex((label) => /\p{L}{3}/u.test(label.text));
      // "Y" with a low "F" is one where it stands level with another ("M", "N").
      const level = (label) => /^\p{Lu}\p{L}$/u.test(label.text) && sized.some((other) => other !== label && /^\p{Lu}$/u.test(other.text) && Math.abs(centreY(other) - centreY(label)) <= 0.3 * label.height);
      area = area.filter((label, i) => i >= first || !(PLACES.test(label.text) || level(label)));
    }
    // A key under the x axis has its names below its title.
    const keyed = name === "x" && area.find((label) => /^key:?$/i.test(label.text));
    if (keyed) area = area.filter((label) => label.lineBox[1] < keyed.lineBox[1] - 1);
    // Stacks: each line starts below the last one's middle, within half a
    // line of it, and overlaps it across.
    const stacks = [];
    for (const label of area) {
      const stack = stacks.find((list) => {
        const last = list.at(-1);
        return label.lineBox[1] > centreY(last) && label.lineBox[1] - last.lineBox[3] <= (name === "y" || (unscaled && /\p{L}{3}/u.test(last.text)) ? 0.8 : 0.5) * last.height &&
          Math.min(label.lineBox[2], last.lineBox[2]) > Math.max(label.lineBox[0], last.lineBox[0]);
      });
      if (stack) stack.push(label);
      else stacks.push([label]);
    }
    const parsed = stacks.map(readStack).filter(Boolean), titled = parsed.filter((p) => !p.unitless);
    if (titled.length) return titled.length === 1 ? titled[0] : null;
    // A lone currency sign, or "%", beside the scale.
    if (name === "y" && stacks.length === 1 && stacks[0].length === 1 && /^\p{Lu}{0,3}[$£€¥]$/u.test(stacks[0][0].text.trim())) return { unit: captionUnit(stacks[0][0].text.trim(), false), labels: stacks[0] };
    if (stacks.length === 1 && stacks[0].length === 1 && stacks[0][0].text.trim() === "%") return { unit: captionUnit("%", false), labels: stacks[0] };
    const bare = parsed.filter((p) => unitless || unscaled || centred(p.labels, name));
    if (bare.length === 1) return { quantity: bare[0].quantity, labels: bare[0].labels };
    // A few words standing alone beside the scale need not be centred on it
    // ("emissions / per minute" level with the top of the y axis).
    if (stacks.length === 1 && parsed.length === 1 && parsed[0].quantity.split(" ").length <= 6) {
      const at = union(parsed[0].labels.map((label) => label.lineBox)), k = name === "x" ? 0 : 1, [from, to] = [plot[k], plot[k + 2]];
      // An x title may run a little past the axis's end ("Time").
      if (at[k] >= from - 2 && at[k] <= to - 2 && at[k + 2] <= to + (name === "x" ? 3 * parsed[0].labels[0].height : 2) && at[k + 2] - at[k] <= 0.6 * (to - from)) return { quantity: parsed[0].quantity, labels: parsed[0].labels };
    }
    if (unscaled && name !== scaledSide) {
      // Beside point names and guides' names ("O", "Q₁ Q₂") the title is the
      // one text with a word of three letters; it may carry a currency sign or
      // a comma ("price of S$ in X", "cost, revenue").
      let worded = stacks.filter((stack) => stack.some((label) => /\p{L}{3}/u.test(label.text)));
      // The graph's own name may stand below its x title, centred under the plot ("good X").
      if (name === "x" && worded.length === 2) {
        const mid = (stack) => { const [a, , c] = union(stack.map((label) => label.lineBox)); return Math.abs((a + c) / 2 - (hx.lo + hx.hi) / 2); };
        if (worded[1][0].lineBox[1] >= worded[0].at(-1).lineBox[3] && mid(worded[1]) <= 5 && mid(worded[0]) > 5) worded = worded.slice(0, 1);
      }
      // A currency alone ("$").
      const money = worded.length ? [] : area.filter((label) => /^\p{Lu}{0,3}[$£€¥]$/u.test(label.text));
      if (money.length === 1) return { unit: captionUnit(money[0].text, false), labels: money };
      const printed = worded.length === 1 ? joinLines(worded[0].map((label) => label.text)) : "";
      if (!titleLike(printed) || printed.includes("=")) return null;
      const read = readStack(worded[0]);
      return read ? { quantity: read.quantity, labels: worded[0] } : { title: printed, labels: worded[0] };
    }
    // Past the end of a scaled axis, level with the x axis or over the top of
    // the y axis: a quantity with its unit ("t / s", "v / m s⁻¹").
    const ended = rest.filter((label) => {
      const [x0, y0, x1, y1] = label.lineBox, h = label.height;
      return name === "x" ? x0 >= hx.hi - 2 && x0 - hx.hi <= 3 * h && y0 <= hx.at && hx.at <= y1
        : y1 <= vy.lo + 2 && vy.lo - y1 <= 2 * h && x0 <= vy.at + h && x1 >= vy.at - h;
    }).map((label) => {
      // The letter and its unit may stand side by side ("v ms⁻¹", "t s").
      const pair = /^\p{L}\s+(\S+)$/u.exec(label.text.trim());
      return readUnits([label]) ?? (pair && captionUnit(pair[1], false) ? { title: label.text.trim(), labels: [label] } : null);
    }).filter((found) => found?.unit || found?.title);
    if (!parsed.length && ended.length) return ended.length === 1 ? ended[0] : null;
    // Or an amount per another in words over the top of the y axis ("Kwacha per kg").
    const topped = name === "y" && !stacks.length ? rest.filter(({ text, lineBox: [x0, , x1, y1], height: h }) => /^\p{L}[\p{L} ]* per \p{L}[\p{L} ]*$/u.test(text) && text.length <= 30 && y1 <= vy.lo + 2 && vy.lo - y1 <= 2 * h && x0 <= vy.at + 1 && x1 >= vy.at) : [];
    if (topped.length === 1) return { quantity: topped[0].text, labels: topped };
    // Or, past the end of the x axis, its quantity in words ("year").
    // It may also stand level with the numbers, past the last of them.
    const past = name === "x" && !stacks.length ? rest.filter(({ text, lineBox: [x0, y0, x1, y1], height: h }) => /\p{L}{3}/u.test(text) && QUANTITY_WORDS.test(text) &&
      ((x0 >= hx.hi - 2 && x0 - hx.hi <= 3 * h && y0 <= hx.at && hx.at <= y1) ||
        (x0 > ticks[2] && x1 >= hx.hi && x0 - hx.hi <= 3 * h && Math.abs(y1 - ticks[3]) <= 2))) : [];
    if (past.length === 1) return { quantity: past[0].text, labels: past };
    // Under the names or numbers of an x axis and centred on it, the first of
    // several texts is the title when the others all start below it (a key).
    const first = name === "x" && bare.find((p) => centred(p.labels, name) && union(p.labels.map((l) => l.lineBox))[1] - ticks[3] <= 1.5 * p.labels[0].height &&
      stacks.every((stack) => stack === p.labels || stack[0].lineBox[1] >= p.labels.at(-1).lineBox[3] - 1));
    if (first) return { quantity: first.quantity, labels: first.labels };
    // Words no rule splits stay whole as the title, when they stand alone in
    // its place and centred on the axis.
    const printed = stacks.length === 1 ? joinLines(stacks[0].map((label) => label.text)) : "";
    // One set over several lines beside the y axis need not be ("cumulative / % of income").
    const beside = () => {
      const at = union(stacks[0].map((label) => label.lineBox));
      return name === "y" && stacks[0].length > 1 && at[1] >= plot[1] - 2 && at[3] <= plot[3] + 2 && at[3] - at[1] <= 0.6 * (plot[3] - plot[1]);
    };
    // Nor a few words under the numbers, within the x axis's length ("quantity (000s)").
    const under = () => {
      const [a, , c] = union(stacks[0].map((label) => label.lineBox));
      return name === "x" && stacks[0].length <= 2 && printed.split(" ").length <= 6 && a >= hx.lo - 2 && c <= hx.hi + 2 && c - a <= 0.6 * lengths.x;
    };
    return titleLike(printed) && /\p{L}{2}/u.test(printed) && !printed.includes("=") && (centred(stacks[0], name) || beside() || under()) ? { title: printed, labels: stacks[0] } : null;
  };
  const captions = { x: caption("x"), y: caption("y") };
  if (captions.x && captions.y && captions.x.labels.some((l) => captions.y.labels.includes(l))) return null;

  // 4. Grid: lighter long strokes (or gridlines as heavy as the axes, set
  // aside above) spanning the plot, uniformly spaced.
  // The sides of a tall bar between the category axis's ends are no gridlines.
  const side = (s) => categorical && segments[s.index].bar && s.vertical === (categorical === "x") &&
    (s.vertical ? hx.lo + 1 < s.at && s.at < hx.hi - 1 : vy.lo + 1 < s.at && s.at < vy.hi - 1);
  const lighter = long.filter((s) => (s.width < heaviest - 0.05 || heavyGrid.has(s.index)) && !used.has(s.index) && !side(s));
  const lines = (vertical_, span) => {
    const found = [], full = lighter.filter((l) => l.vertical === vertical_ && l.hi - l.lo >= 0.85 * span);
    // Lines a little short of the plot are gridlines when drawn as those right across it, or when none is.
    const enough = (l) => l.hi - l.lo >= 0.85 * span || (!categorical && l.hi - l.lo >= 0.7 * span && (!full.length || full.some((o) => Math.abs(o.width - l.width) <= 0.05)));
    // So are the long pieces of one line that touch end to end across it.
    const pieced = new Set(), short = lighter.filter((l) => l.vertical === vertical_ && !l.dashed && l.hi - l.lo < 0.85 * span && l.hi - l.lo >= 0.2 * span).sort((p, q) => p.lo - q.lo);
    for (const l of short) if (!pieced.has(l)) {
      const run = short.reduce((list, o) => (Math.abs(o.at - l.at) <= 0.1 && Math.abs(o.width - l.width) <= 0.05 && (!list.length || Math.abs(o.lo - list.at(-1).hi) <= 1) ? [...list, o] : list), []);
      if (run.length > 1 && run.at(-1).hi - run[0].lo >= 0.95 * span) for (const o of run) pieced.add(o);
    }
    for (const s of lighter.filter((l) => l.vertical === vertical_ && (enough(l) || pieced.has(l) || heavyGrid.has(l.index)) &&
      (vertical_ ? hx.lo - 1 <= l.at && l.at <= hx.hi + 1 : vy.lo - 1 <= l.at && l.at <= vy.hi + 1))
      .sort((a, b) => a.at - b.at)) {
      // The short pieces of a line drawn dash by dash do not make it solid.
      const last = found.at(-1), whole = s.hi - s.lo >= 0.7 * span;
      if (last && s.at - last.at <= 0.3) {
        last.width = Math.max(last.width, s.width);
        last.dashed = whole === last.whole ? last.dashed && s.dashed : whole ? s.dashed : last.dashed;
        if (whole && !last.whole) last.dash = s.dash;
        last.whole ||= whole;
        last.lo = Math.min(last.lo, s.lo);
        last.hi = Math.max(last.hi, s.hi);
        last.indices.push(s.index);
      } else found.push({ at: s.at, lo: s.lo, hi: s.hi, width: s.width, dashed: s.dashed, dash: s.dash, whole, indices: [s.index] });
    }
    return found;
  };
  const gridLines = { x: lines(true, lengths.y), y: lines(false, lengths.x) };
  // The one solid line drawn over a line of a dashed grid ("fixed costs") is
  // plotted, no gridline (written_chart 41).
  if (!categorical) for (const n of ["x", "y"]) {
    const list = gridLines[n], solid = list.filter((l) => !l.dashed), long = (i) => segments[i], [own] = solid;
    if (list.length < 4 || solid.length !== 1) continue;
    const drawn = own.indices.filter((i) => !long(i).dashed && Math.hypot(long(i).b[0] - long(i).a[0], long(i).b[1] - long(i).a[1]) >= 0.85 * lengths[n === "x" ? "y" : "x"]);
    const under = own.indices.filter((i) => long(i).dashed && !drawn.includes(i));
    if (!drawn.length || !under.length) continue;
    const like = list.find((l) => l !== own);
    Object.assign(own, { indices: own.indices.filter((i) => !drawn.includes(i)), width: Math.max(...under.map((i) => long(i).width)), dashed: true, dash: like.dash });
  }
  // The light lines one way, their pieces joined end to end.
  const wholeLines = (n) => {
    const out = [];
    for (const s of long.filter((l) => l.vertical === (n === "x") && !used.has(l.index) && !side(l) && !segments[l.index].bar && l.width <= (segments[l.index].pale ? 1.5 : 1) * heaviest + 0.05).sort((a, b) => a.at - b.at || a.lo - b.lo)) {
      const last = out.findLast((l) => Math.abs(l.at - s.at) <= 0.3 && Math.abs(l.width - s.width) <= 0.05 && Boolean(l.dashed) === Boolean(s.dashed) && s.lo <= l.hi + 1.5);
      if (last) last.hi = Math.max(last.hi, s.hi), last.indices.push(s.index);
      else out.push({ at: s.at, lo: s.lo, hi: s.hi, width: s.width, dashed: s.dashed, dash: s.dash, whole: true, indices: [s.index] });
    }
    return out;
  };
  const gaps = (list) => list.slice(1).map((l, i) => l.at - list[i].at);
  // The plot's right side, drawn as heavy as the axes on the lattice of thinner
  // lines (a second y axis), is one of them there (written_chart 34).
  const rim = gridLines.x.at(-1), rest_ = Math.max(0, ...gridLines.x.slice(0, -1).concat(gridLines.y).map((l) => l.width));
  if (rim && rest_ && Math.abs(rim.at - hx.hi) <= 1 && rim.width >= heaviest - 0.05 && rest_ < heaviest - 0.05) rim.width = rest_;
  let grid = null;
  // Uniform spacing; along a categorical axis bars may hide some lines, so
  // there every gap is a whole number of the smallest.
  // An axis crossing the plot between gridlines stands in for the gridline
  // there (an x axis at mid-height).
  // Two or three lines, one at each marked number of the axis, are its grid when
  // the other axis has a full one (written_chart 44).
  const few = (n) => {
    const ticks = unscaled || categorical ? [] : axes[n].ticks, other = n === "x" ? "y" : "x", axisAt = n === "x" ? vy.at : hx.at, all = [...gridLines[n].map((l) => l.at), axisAt];
    return ticks.length >= 3 && ticks.length <= 4 && gridLines[other].length >= 4 && ticks.every((t) => t.mark && all.some((at) => Math.abs(at - t.pos) <= 0.5)) &&
      all.every((at) => ticks.some((t) => Math.abs(at - t.pos) <= 0.5)) && axes[n].scale === "linear" ? Math.abs(axes[n].slope * axes[n].step) : null;
  };
  const spacing = (n) => {
    const axisAt = n === "x" ? vy.at : hx.at, gridded = gridLines[n];
    let list = n !== categorical && gridded.length && gridded[0].at < axisAt - 0.3 && axisAt + 0.3 < gridded.at(-1).at &&
      !gridded.some((l) => Math.abs(l.at - axisAt) <= 0.3) ? [...gridded, { at: axisAt }].sort((a, b) => a.at - b.at) : gridded;
    // So does one along the grid's edge, where the grid has too few lines without it.
    if (n !== categorical && list.length === 3 && !list.some((l) => Math.abs(l.at - axisAt) <= 0.3)) {
      list = [...list, { at: axisAt }].sort((a, b) => a.at - b.at);
    }
    if (list.length < 4) return few(n);
    const step = n === categorical ? Math.min(...gaps(list)) : (list.at(-1).at - list[0].at) / (list.length - 1);
    return step > 0 && gaps(list).every((g) => Math.abs(g - step * (n === categorical ? Math.round(g / step) : 1)) <= 0.05 * step) ? step : null;
  };
  // On a sketch too, an axis with no numbers has its lattice from the other axis (written_chart 37).
  // Where one way is uneven, the sides of tall bars standing among its lines are
  // no gridlines, and a line drawn in pieces end to end is one (written_chart 42).
  if (!unscaled) for (const n of ["x", "y"]) if (gridLines[n].length && !spacing(n)) {
    const before = gridLines[n], span = lengths[n === "x" ? "y" : "x"], clean = before.filter((l) => !l.indices.every((i) => segments[i].bar) &&
      !(n === "x" && barBoxes.some(([a, , c]) => (Math.abs(a - l.at) <= 0.75 || Math.abs(c - l.at) <= 0.75) && !before.some((o) => o !== l && Math.abs(o.width - l.width) <= 0.02))));
    if (clean.length >= 4) gridLines[n] = clean;
    if (!spacing(n)) {
      gridLines[n] = before;
      const whole = wholeLines(n).filter((l) => l.hi - l.lo >= 0.85 * span);
      if (whole.length > before.length) gridLines[n] = whole;
    }
  }
  let fits = null;
  if (["x", "y"].some((n) => spacing(n))) {
    const widest = Math.max(...["x", "y"].flatMap((n) => gridLines[n].map((l) => l.width))),
      narrowest = Math.min(...["x", "y"].flatMap((n) => gridLines[n].map((l) => l.width)));
    const step = Object.fromEntries(["x", "y"].map((n) => [n, spacing(n)]));
    const whole = (value, tolerance) => Math.abs(value - Math.round(value)) <= tolerance;
    const heavy = {}, minorAt = {};
    fits = (n) => {
      if (!step[n]) return false;
      const tol = Math.max(0.75, 0.01 * lengths[n]);
      // Gridlines along a categorical axis keep a lattice from the other axis.
      if (n === categorical || axes[n].unscaled) {
        const first = n === "x" ? vy.at : hx.at,
          bold = widest - narrowest < 0.05 ? [] : gridLines[n].filter((l) => l.width >= widest - 0.05);
        // In a grid of two weights, one heavy line this way is a whole step
        // from the axis, and none leaves only the lines the other way heavy.
        heavy[n] = bold.length >= 2 ? { pt: Math.min(...gaps(bold)), at: bold[0].at }
          : widest - narrowest < 0.05 ? { pt: step[n], at: first } : { pt: bold.length ? Math.abs(bold[0].at - first) : 0, at: first };
        return whole((gridLines[n][0].at - first) / step[n], tol / step[n]) &&
          whole(heavy[n].pt / step[n], 0.02 * heavy[n].pt / step[n]);
      }
      // A number with no mark of its own, placed by its text alone, stands on the
      // gridline beside it when every number of the axis has one and they are
      // evenly placed; values are read from there (written_chart 40).
      const axis = axes[n], head = axis.ticks[0], lines = [...gridLines[n].map((l) => l.at), n === "x" ? vy.at : hx.at];
      const own = axis.ticks.map((t) => lines.reduce((best, at) => Math.abs(at - t.pos) < Math.abs(best - t.pos) ? at : best));
      const far = own.map((at, i) => Math.abs(at - axis.ticks[i].pos)), slope = (own.at(-1) - own[0]) / (axis.u(axis.ticks.at(-1).c) - axis.u(head.c));
      if (axis.ticks.some((t, i) => !t.mark && far[i] > 0.3) && far.every((d) => d <= tol) &&
        own.every((at, i) => Math.abs(at - own[0] - slope * (axis.u(axis.ticks[i].c) - axis.u(head.c))) <= 0.3)) {
        axis.ticks.forEach((t, i) => { t.pos = own[i]; });
        axis.slope = slope;
        axis.origin = [own[0], axis.u(head.c)];
      }
      const major = Math.abs(axes[n].slope * axes[n].step),
        first = axes[n].ticks[0].pos;
      // Bars centred on their numbers, with the gridlines of one weight between
      // the numbers: every number stands half a step from one (written_chart 33).
      const between = (t) => gridLines[n].some((l) => Math.abs(Math.abs(l.at - t.pos) - step[n] / 2) <= tol);
      if (n === "x" && barBoxes.length && step[n] / 2 > 2 * tol && axes[n].scale === "linear" && widest - narrowest < 0.05 && whole(major / step[n], 0.02 * major / step[n]) && axes[n].ticks.every(between)) {
        heavy[n] = { pt: step[n], at: gridLines[n][0].at };
        minorAt[n] = gridLines[n][0].at;
        return true;
      }
      if (!(axes[n].scale === "linear" && whole(major / step[n], 0.02 * major / step[n]) &&
        axes[n].ticks.every((t) => gridLines[n].some((l) => Math.abs(l.at - t.pos) <= tol) ||
          Math.abs(t.pos - (n === "x" ? vy.at : hx.at)) <= tol ||
          // Nor has a last number off the steps at the axis's end (chart_series 41).
          (n === "x" && Math.abs(t.pos - hx.hi) <= 1.5 && (t.c.int - axes[n].first.int) % axes[n].step !== 0) ||
          // A label just past the axis's end has no gridline in the plot.
          (n === "x" && t.pos < hx.lo - 1)))) return false;
      // The heaviest gridlines keep their own spacing and place on the minor
      // lattice; they need not fall on the labelled ticks (0654_s23_qp_43 Q4).
      const bold = widest - narrowest < 0.05 ? [] : gridLines[n].filter((l) => l.width >= widest - 0.05);
      // None across this way: only the lines the other way are heavy.
      if (!bold.length && widest - narrowest >= 0.05) {
        heavy[n] = { pt: 0, at: first };
        return true;
      }
      if (bold.length < 2) {
        // One spacing for both sets, the numbers' or the gridlines', whichever
        // stands nearer the printed lines (written_chart 40).
        const k = Math.round(major / step[n]), off = (d) => gridLines[n].reduce((sum, l) => sum + Math.abs((l.at - first) / d - Math.round((l.at - first) / d)) * d, 0);
        if (off(major / k) < off(step[n])) step[n] = major / k;
        heavy[n] = { pt: k * step[n], at: first };
        return bold.every((l) => whole((l.at - first) / major, tol / major));
      }
      const least = Math.min(...gaps(bold)), reach = bold.at(-1).at - bold[0].at, spacing = least > 0 ? reach / Math.round(reach / least) : 0;
      heavy[n] = { pt: spacing, at: bold[0].at };
      return spacing > 0 && whole(spacing / step[n], 0.02 * spacing / step[n]) &&
        gaps(bold).every((g) => whole(g / spacing, tol / spacing)) && whole((bold[0].at - first) / step[n], tol / step[n]);
    };
    if (["x", "y"].every(fits)) grid = { step, widest, narrowest, heavy, minorAt };
    else fits.of = { step, heavy, minorAt };
  }
  // Gridlines one way only (written_chart 17): level rules from a scaled y
  // axis across the plot, and none upright but at most the frame's right side.
  // The other way's spacing is 0. Every labelled tick stands on a rule or the
  // x axis; rules of one weight are all major where each is labelled, else
  // the labelled ones are.
  if (!unscaled && !grid && categorical !== "y" && axes.y.scale === "linear" &&
    gridLines.x.every((l) => Math.abs(l.at - hx.hi) <= 1)) {
    const step = spacing("y"), list = gridLines.y, tol = Math.max(0.75, 0.01 * lengths.y),
      major = Math.abs(axes.y.slope * axes.y.step), first = axes.y.ticks[0].pos, k = step && Math.round(major / step);
    if (k >= 1 && Math.abs(major / step - k) <= 0.02 * k && axes.y.ticks.every((t) =>
      list.some((l) => Math.abs(l.at - t.pos) <= tol) || Math.abs(t.pos - hx.at) <= tol))
      grid = { step: { x: 0, y: step }, widest: Math.max(...list.map((l) => l.width)), narrowest: Math.min(...list.map((l) => l.width)),
        heavy: { x: { pt: 0, at: vy.at }, y: { pt: major, at: first } } };
  }
  // Or only upright ones behind lying bars.
  if (!unscaled && !grid && categorical === "y" && axes.x.scale === "linear" && !gridLines.y.length) {
    const step = spacing("x"), list = gridLines.x, tol = Math.max(0.75, 0.01 * lengths.x),
      major = Math.abs(axes.x.slope * axes.x.step), k = step && Math.round(major / step);
    if (list.length >= 2 && k >= 1 && Math.abs(major / step - k) <= 0.02 * k && axes.x.ticks.every((t) => list.some((l) => Math.abs(l.at - t.pos) <= tol) || Math.abs(t.pos - vy.at) <= tol))
      grid = { step: { x: step, y: 0 }, widest: Math.max(...list.map((l) => l.width)), narrowest: Math.min(...list.map((l) => l.width)),
        heavy: { x: { pt: major, at: axes.x.ticks[0].pos }, y: { pt: 0, at: hx.at } } };
  }
  // Or only upright ones between the names of a categorical x axis.
  // (the sides of bars as high as the plot are none).
  if (!grid && !unscaled && categorical === "x" && !gridLines.y.length) {
    const list = gridLines.x.filter(({ at }) => !barBoxes.some(([a, , c]) => Math.abs(a - at) <= 0.5 || Math.abs(c - at) <= 0.5));
    const step = list.length < 4 ? 0 : (list.at(-1).at - list[0].at) / (list.length - 1), off = (list[0]?.at - vy.at) / step;
    if (step > 0 && gaps(list).every((g) => Math.abs(g - step) <= 0.05 * step) && Math.abs(off - Math.round(off)) * step <= Math.max(0.75, 0.01 * lengths.x))
      grid = { step: { x: step, y: 0 }, widest: Math.max(...list.map((l) => l.width)), narrowest: Math.min(...list.map((l) => l.width)),
        heavy: { x: { pt: step, at: vy.at }, y: { pt: 0, at: hx.at } } };
    if (grid) gridLines.x = list;
  }
  // A grid on no lattice of its numbers (lines at the sides of the bars to come,
  // at the middle of a day) is kept line by line, the way it is uneven
  // (written_chart 42): three or more alike right across the plot.
  if (!grid && !unscaled) {
    const own = {};
    for (const n of ["x", "y"]) {
      const at = n === "x" ? vy.at : hx.at, span = lengths[n === "x" ? "y" : "x"];
      if (fits?.of && fits(n)) continue;
      const found = wholeLines(n).filter((l) => l.hi - l.lo >= 0.85 * span && Math.abs(l.at - at) > 0.3), rim = (l) => Math.abs(l.at - (n === "x" ? hx.hi : vy.lo)) <= 1;
      own[n] = found.filter((l) => found.filter((o) => Boolean(o.dashed) === Boolean(l.dashed)).length >= 3 &&
        // One as heavy as the axes among lighter ones is the plot's frame or a line of the graph.
        (l.width < heaviest - 0.05 || rim(l) || found.filter((o) => Math.abs(o.width - l.width) <= 0.05).length >= 3));
      // The plot's far side, drawn as heavy as the axes, closes the grid.
      const inner = Math.max(0, ...own[n].filter((l) => !rim(l)).map((l) => l.width));
      for (const l of own[n]) if (rim(l) && inner) l.width = Math.min(l.width, inner);
    }
    if (Object.values(own).some((list) => list.length) && Object.entries(own).every(([n, list]) => list.length || !gridLines[n].length)) {
      Object.assign(gridLines, own);
      const all = gridLines.x.concat(gridLines.y).map((l) => l.width), of = fits?.of;
      grid = { lines: own, widest: Math.max(...all), narrowest: Math.min(...all), minorAt: of && !own.x ? of.minorAt : {},
        step: Object.fromEntries(["x", "y"].map((n) => [n, own[n] ? 0 : of.step[n]])), heavy: Object.fromEntries(["x", "y"].map((n) => [n, own[n] ? { pt: 0, at: n === "x" ? vy.at : hx.at } : of.heavy[n]])) };
    }
  }
  if (grid) for (const n of ["x", "y"]) for (const l of gridLines[n]) l.indices.forEach((i) => used.add(i));
  // Unlabelled tick marks are kept only where no gridline is printed (a grid
  // Peep does not read keeps its chart as it was).
  const lined = grid || gridLines.x.length || gridLines.y.length;
  for (const n of ["x", "y"]) if (axes[n].minors) {
    if (lined) delete axes[n].minors;
    else for (const s of axes[n].minors) used.add(s.index);
  }

  // 5. Extents, steps, then completeness.
  const snap = (name, pos) => {
    const anchors = [...axes[name].ticks.map((t) => t.pos), name === "x" ? vy.at : hx.at],
      near = anchors.filter((a) => Math.abs(a - pos) <= 1.5).sort((a, b) => Math.abs(a - pos) - Math.abs(b - pos))[0];
    return near ?? pos;
  };
  const precision = (name) => axes[name].places + 3;
  const out = {}, linksOut = [];
  // The letter past an axis end is its symbol when the title gives none.
  const endSymbol = { x: variable, y: endLabels.y && endLatex(endLabels.y.text) };
  const atEnd = (name) => Boolean(endSymbol[name]) && !captions[name]?.symbol;
  for (const name of ["x", "y"]) {
    const caption_ = captions[name], symbol = caption_?.symbol ?? (endSymbol[name] ? symbolLatex(endSymbol[name]) : null),
      words = {
        key: "axis:" + name,
        orientation: name,
        ...(name === "x" && mirrored && !axes[name].unscaled ? { mirrored: true } : {}),
        ...(caption_?.title ? { title: caption_.title } : {}),
        ...(caption_?.quantity ? { quantity: caption_.quantity } : {}),
        ...(symbol ? { symbol } : {}),
        ...(caption_?.unit ? { unit: caption_.unit } : {}),
      };
    for (const label of caption_?.labels ?? []) claimed.add(label);
    if (axes[name].unscaled) {
      // A sketch's axis: its title and the origin's "0" when printed.
      const ticks = axes[name].ticks.map(({ c }) => ({ key: "tick:" + name + ":0", label: c.printed, value: 0 }));
      out[name] = { ...words, ...(ticks.length ? { ticks } : {}) };
      for (const { c } of axes[name].ticks) linksOut.push({ role: "tick_label", block: c.label.block, key: "tick:" + name + ":0" });
      for (const label of caption_?.labels ?? []) linksOut.push({ role: "axis_caption", block: label.block, key: "axis:" + name });
      if (endLabels[name]) linksOut.push({ role: "axis_caption", block: endLabels[name].block, key: "axis:" + name });
      continue;
    }
    if (name === categorical) {
      // A name printed in two sets has a key in each.
      const same = (group) => axes[name].groups.filter((other) => other.text === group.text).indexOf(group);
      const key = (group) => "category:" + name + ":" + group.text + (same(group) ? ":" + (same(group) + 1) : ""), sets = axes[name].groups.sets;
      out[name] = { ...words, scale: "categorical", categories: axes[name].groups.map((g) => ({ key: key(g), label: g.text })),
        ...(sets ? { sets: sets.map(({ label, from, to }, i) => ({ key: `set:${name}:${i + 1}`, label: label.text, from, to })) } : {}) };
      (sets ?? []).forEach(({ label }, i) => linksOut.push({ role: "tick_label", block: label.block, key: `set:${name}:${i + 1}` }));
      for (const group of axes[name].groups)
        for (const label of group.labels) linksOut.push({ role: "tick_label", block: label.block, key: key(group) });
      for (const label of caption_?.labels ?? []) linksOut.push({ role: "axis_caption", block: label.block, key: "axis:" + name });
      continue;
    }
    const axis = axes[name], ends = name === "x" ? [hx.lo, hx.hi] : [vy.hi, vy.lo];
    const major = axis.scale === "linear" && axis.step ? Number(decimal(axis.step, axis.places)) : undefined;
    // The printed step is major over a whole number of gridlines.
    // (or over the unlabelled tick marks' steps on a sketch's scaled axis).
    const minor = grid?.step[name] && major
      ? round(major / Math.round(major / (grid.step[name] / Math.abs(axis.slope) / 10 ** axis.places)), precision(name))
      : axis.minors && major ? round(major / axis.k, precision(name)) : undefined;
    // An end that lies within a twentieth of a minor step of a multiple is that multiple.
    const [min, max] = ends.map((pos) => {
      const value = axis.at(snap(name, pos));
      const k = minor ? Math.round(value / minor) : 0;
      return round(minor && Math.abs(value - k * minor) <= 0.05 * minor ? k * minor : value, precision(name));
    });
    out[name] = {
      ...words,
      scale: axis.scale,
      ...(clock && name === "x" ? { clock: true } : {}),
      min, max,
      ...(major !== undefined ? { major } : {}),
      ...(minor !== undefined ? { minor } : {}),
      ticks: axis.ticks.map(({ c }) => ({ key: "tick:" + name + ":" + decimal(c.int, axis.places), label: c.printed, value: Number(decimal(c.int, axis.places)) })),
    };
    for (const { c } of axis.ticks) {
      const key = "tick:" + name + ":" + decimal(c.int, axis.places);
      linksOut.push({ role: "tick_label", block: c.label.block, key });
    }
    for (const label of caption_?.labels ?? []) linksOut.push({ role: "axis_caption", block: label.block, key: "axis:" + name });
    if (endLabels[name]) linksOut.push({ role: "axis_caption", block: endLabels[name].block, key: "axis:" + name });
  }
  for (const label of sized) if (!claimed.has(label)) linksOut.push({ role: "label", block: label.block, key: "" });
  // Plotted ink: anything inside the plot that is not an axis, tick, grid or arrowhead.
  const ends = [[hx.lo, hx.at], [hx.hi, hx.at], [vy.at, vy.lo], [vy.at, vy.hi]];
  const arrow = ([x, y]) => ends.some(([ex, ey]) => Math.hypot(ex - x, ey - y) <= 6);
  const inside = ([x, y]) => plot[0] <= x && x <= plot[2] && plot[1] <= y && y <= plot[3];
  const inked = segments.filter((s, index) => !used.has(index) &&
    inside([(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2]) && !(arrow(s.a) && arrow(s.b)));
  const plotted = inked.length > 0 ||
    foreign.some((b) => b[0] < plot[2] && b[2] > plot[0] && b[1] < plot[3] && b[3] > plot[1] && !arrow([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]));
  const complete = !unscaled && !plotted && captions.x && captions.y && sized.every((l) => claimed.has(l));
  const widths = grid ? { minor: round(grid.narrowest), major: round(grid.widest), axis: round(heaviest) } : null;
  // Heavy gridlines off the first tick's lattice record where one lies.
  const anchor = (n) => (n === categorical || axes[n].unscaled ? (n === "x" ? vy.at : hx.at) : axes[n].ticks[0].pos);
  const offset = grid && ["x", "y"].some((n) => {
    if (!grid.heavy[n].pt) return false;
    const k = (grid.heavy[n].at - anchor(n)) / grid.heavy[n].pt;
    return Math.abs(k - Math.round(k)) * grid.heavy[n].pt > Math.max(0.75, 0.01 * lengths[n]);
  });
  // A grid of three weights: the lines between the finest and the heaviest,
  // with the heavier ones on their lattice, by way. A lattice place printed
  // fine means there is none. One line alone is a whole step from the axis.
  const medium = {};
  if (grid && !grid.lines) for (const n of ["x", "y"]) {
    const some = gridLines[n].filter((l) => l.width >= grid.narrowest + 0.05), own = some.filter((l) => l.width <= grid.widest - 0.05);
    if (!own.length || Math.max(...own.map((l) => l.width)) - Math.min(...own.map((l) => l.width)) > 0.1) continue;
    const span = some.length < 2 ? Math.abs(own[0].at - (n === "x" ? vy.at : hx.at)) : some.at(-1).at - some[0].at;
    const pt = some.length < 2 ? span : span / Math.round(span / Math.min(...gaps(some))), tol = Math.max(0.75, 0.01 * lengths[n]);
    if (pt > grid.step[n] + tol && gridLines[n].every((l) => (Math.abs((l.at - own[0].at) / pt - Math.round((l.at - own[0].at) / pt)) * pt <= tol) === some.includes(l)))
      medium[n] = { pt, at: own[0].at, width: Math.max(...own.map((l) => l.width)) };
  }
  const middle = Object.values(medium);
  // Axes that run on past the gridlines (to an arrowhead) leave the grid
  // smaller than the plot: it reaches the lines' ends each way and the
  // outermost lines across them (a dashed line may end on a gap). Where most
  // lines end together, a few running on as tick marks do not carry the grid
  // with them (written_chart 40).
  const extent = [...plot], ending = (ends, far) => {
    const mid = [...ends].sort((a, b) => a - b)[ends.length >> 1];
    return ends.length >= 4 && ends.filter((v) => Math.abs(v - mid) <= 0.5).length > ends.length / 2 && Math.abs(far - mid) > 1 ? mid : far;
  };
  if (grid) for (const [k, along, across] of [[0, gridLines.y, gridLines.x], [1, gridLines.x, gridLines.y]]) if (along.length) {
    extent[k] = Math.max(plot[k], Math.min(ending(along.map((l) => l.lo), Math.min(...along.map((l) => l.lo))), ...across.map((l) => l.at)));
    extent[k + 2] = Math.min(plot[k + 2], Math.max(ending(along.map((l) => l.hi), Math.max(...along.map((l) => l.hi))), ...across.map((l) => l.at)));
  }
  // Or run a little past the end of an axis, whose arrowhead stands there (written_chart 42).
  if (grid) for (const [k, along, sign] of [[2, gridLines.y, 1], [1, gridLines.x, -1]]) {
    const ends = along.map((l) => (k === 2 ? l.hi : l.lo)).sort((a, b) => a - b), far = ends[ends.length >> 1], past = sign * (far - plot[k]);
    if (ends.length >= 4 && past > 1 && past <= 15 && ends.filter((v) => Math.abs(v - far) <= 0.5).length > 0.6 * ends.length) extent[k] = far;
  }
  const short = extent.some((v, i) => Math.abs(v - plot[i]) > 1);
  // Gridlines printed dashed, by class: the heaviest are major and the rest
  // minor (with one weight every line is both). A class is dashed only when
  // all its lines are. (One under the axis itself is not seen, and has no say.)
  const dashed = {}, dash = {};
  if (grid) {
    const all = ["x", "y"].flatMap((n) => gridLines[n].filter((l) => Math.abs(l.at - (n === "x" ? vy.at : hx.at)) > 0.3)), weighted = grid.widest - grid.narrowest >= 0.05;
    const classes = { minor: weighted ? all.filter((l) => l.width < grid.widest - 0.05) : all,
      major: weighted ? all.filter((l) => l.width >= grid.widest - 0.05) : all,
      ...(middle.length ? { medium: all.filter((l) => l.width >= grid.narrowest + 0.05 && l.width <= grid.widest - 0.05) } : {}) };
    // (A line printed dash by dash, printed-ink.js, is solid until here.)
    for (const line of all) {
      const printed = !line.dashed && line.indices?.map((i) => segments[i]?.printed_dash).find(Boolean);
      if (printed) Object.assign(line, { dashed: true, dash: printed });
    }
    for (const [kind, list] of Object.entries(classes)) if (list.length && list.every((l) => l.dashed)) {
      dashed[kind] = true;
      // The printed pattern, where its lines share one.
      if (list[0].dash?.length === 2 && list.every((l) => l.dash?.every((d, i) => Math.abs(d - list[0].dash[i]) <= 0.1))) dash[kind] = list[0].dash.map((d) => round(d));
    }
  }
  // Arrowheads printed at an axis end (min: the left or bottom end, max: the
  // right or top end): a small filled triangle or dart straddling the axis
  // line whose tip, its sharp corner furthest out, lies on the line at the
  // end or up to 12 pt past it. The axis stroke runs about a third into the
  // head, so the tip lies about two thirds of the head's length past the
  // recorded line end (5.7 pt for Cambridge's 9.1 pt head); it is not recorded.
  // An axis may be carried on to its arrowhead by further strokes of its own
  // weight, each starting where it ends (written_chart 33).
  const carried = [];
  const arrowsOf = (name) => ["min", "max"].filter((end) => {
    const k = name === "x" ? 0 : 1, at = name === "x" ? hx.at : vy.at,
      out = (name === "x") === (end === "max") ? 1 : -1,
      first = name === "x" ? (end === "min" ? hx.lo : hx.hi) : (end === "min" ? vy.hi : vy.lo);
    const on = strokes.filter((s) => s.vertical === (name === "y") && !used.has(s.index) && Math.abs(s.at - at) <= 0.5 && Math.abs(s.width - heaviest) <= 0.05 && (out > 0 ? s.lo <= first + 1 && s.hi > first + 2 && s.hi <= first + 25 : s.hi >= first - 1 && s.lo < first - 2 && s.lo >= first - 25));
    const ends = [first, ...on.map((s) => (out > 0 ? s.hi : s.lo))].sort((p, q) => (q - p) * out);
    return ends.slice(0, on.length ? 1 : undefined).some((pos) => heads.some(({ points, sharp }) => {
      const tip = points.reduce((a, b) => ((b[k] - a[k]) * out > 0 ? b : a)), reach = (tip[k] - pos) * out;
      // An open head drawn as an outlined V (a stroke turned into a fill) has
      // a rounded tip, with the V's inner sharp corner just behind it on the line.
      const pointed = sharp.includes(tip) || sharp.some((p) => Math.abs(p[1 - k] - at) <= 1 &&
        (tip[k] - p[k]) * out >= 0 && (tip[k] - p[k]) * out <= 2.5);
      const found = pointed && Math.abs(tip[1 - k] - at) <= 1 && reach >= -1 && reach <= 12 && points.every((p) => (p[k] - pos) * out >= -12) &&
        points.some((p) => p[1 - k] < at - 0.5) && points.some((p) => p[1 - k] > at + 0.5);
      if (found && pos !== first) carried.push({ axis: name === "x" ? hx : vy, side: out > 0 ? "hi" : "lo", pos, on });
      return found;
    }));
  });
  const arrows = { x: arrowsOf("x"), y: arrowsOf("y") };
  for (const { axis, side, pos, on } of carried) {
    axis[side] = pos;
    on.forEach((s) => used.add(s.index));
    // Unscaled axes have no other extent than their lines.
    if (unscaled) axis === hx ? (plot[0] = Math.min(plot[0], hx.lo), plot[2] = Math.max(plot[2], hx.hi)) : (plot[1] = Math.min(plot[1], vy.lo), plot[3] = Math.max(plot[3], vy.hi));
  }
  // A sketch's axis may instead be named by a letter just past its arrowed
  // end (its symbol, never a caption), when both axes end in heads, these are
  // the only arrowheads in the figure and ink is plotted. Such a sketch is
  // `lettered`: the caller keeps it only when a line or curve is read.
  const arrowed = arrows.x.includes("max") && arrows.y.includes("max");
  // Blank axes to sketch on have nothing plotted: a letter at each end and an
  // "O" at the corner, with no other label, name them.
  // (an axis's end may be drawn twice).
  const blank = unscaled && arrowed && foreign.length === heads.length && inked.every((s) => [[0, vy.at], [1, hx.at]].some(([k, at]) =>
    Math.abs(s.a[k] - at) <= 0.5 && Math.abs(s.b[k] - at) <= 0.5)) && sized.filter((l) => !claimed.has(l)).length === 1 && sized.some(({ text, lineBox: [, y0, x1, y1], height: h }) =>
    text === "O" && x1 <= vy.at + 1.5 && vy.at - x1 <= 2 * h && y0 >= hx.at - Math.max(1.5, 0.25 * h) && y1 - hx.at <= 2 * h);
  const letters = arrowed && (plotted || blank) && heads.length === arrows.x.length + arrows.y.length;
  const named = (n) => captions[n] || (letters && endLabels[n]);
  // With neither arrowheads nor an origin, both titles must be known quantities
  // or carry a unit ("displacement" over "distance"), never any two labels.
  const measured = (n) => Boolean(captions[n] && (captions[n].unit || (captions[n].quantity && quantityRows(captions[n].quantity).length)));
  // An "O" at the corner is an origin as a "0" is.
  const cornered = sized.some(({ text, lineBox: [, y0, x1, y1], height: h }) => text === "O" && x1 <= vy.at + 1.5 && vy.at - x1 <= 2 * h && y0 >= hx.at - 0.5 * h && y1 - hx.at <= 2 * h);
  // Two arrowed axes from an "O" with ink between them are a sketch whatever
  // became of their titles (the caller keeps it only when a line is read).
  const rooted = arrowed && cornered && plotted;
  // Heights along a section: a titled scale one way, a line plotted from it, the other way only places.
  // (Its two ends are named: a grid reference or a letter centred under each.)
  const endNamed = (x) => sized.some(({ text, lineBox: [x0, y0, x1], height: h }) => /^(?:\d{4,8}|\p{Lu}′?)$/u.test(text) && Math.abs((x0 + x1) / 2 - x) <= 3 && y0 >= hx.at - 1 && y0 - hx.at <= 2 * h);
  const section = scaledSide === "y" && named("y") && plotted && axes.y.ticks.length >= 3 && endNamed(hx.lo) && endNamed(hx.hi);
  if (unscaled && !rooted && !section && !(named("x") && named("y") && (arrowed || cornered || axes.x.ticks.length || axes.y.ticks.length || (plotted && measured("x") && measured("y"))))) return null;
  const lettered = unscaled && !blank && !(captions.x && captions.y);
  // Category names printed at one slant: the angle of their writing (degrees,
  // clockwise in page space, so rising text is negative) and how far their
  // centres sit from the axis, for drawing them as printed.
  const slanted = (n, groups = axes[n].groups) => {
    const all = groups.flatMap((g) => g.labels);
    if (!all.length || !all.every((l) => l.direction)) return {};
    const angles = all.map((l) => (Math.atan2(l.direction[1], l.direction[0]) * 180) / Math.PI);
    if (Math.max(...angles) - Math.min(...angles) > 1) return {};
    const offsets = groups.map((g) => {
      const box = union(g.labels.map((l) => l.lineBox));
      return n === "x" ? (box[1] + box[3]) / 2 - hx.at : vy.at - (box[0] + box[2]) / 2;
    });
    return { label_angle: round(angles.reduce((a, b) => a + b) / angles.length, 1),
      label_offset: round(offsets.reduce((a, b) => a + b) / offsets.length),
      // Names of unlike lengths that all start at the axis (written_chart 36).
      ...((starts, long) => (n === "x" && Math.max(...starts) - Math.min(...starts) <= 1.5 && Math.max(...long) - Math.min(...long) > 6 ? { label_start: round(Math.min(...starts)) } : {}))(
        groups.map((g) => union(g.labels.map((l) => l.lineBox))[1] - hx.at), groups.map((g) => union(g.labels.map((l) => l.lineBox))[3])) };
  };
  // Braces printed between the names of each set and its title: their boxes, one in halves joined.
  const bracedSets = (n) => {
    const { groups } = axes[n], found = (n === "x" && groups.sets ? groups.sets : []).map(({ label, from, to }) => {
      const names = union(groups.slice(from, to + 1).flatMap((g) => g.labels.map((l) => l.lineBox))), high = names[3] - names[1];
      const parts = foreign.filter(([a, b, c, d]) => c - a >= 20 && d - b <= 1.5 * high && b >= names[1] + high / 2 && (b + d) / 2 <= label.lineBox[1] + 1 && a >= names[0] - 1.5 * high && c <= names[2] + 1.5 * high);
      return parts.length ? union(parts).map((v) => round(v)) : null;
    });
    return found.length && found.every(Boolean) ? { braces: found } : {};
  };
  // Tick marks standing out from the axis at every name (written_chart 36).
  const markedNames = (n) => {
    const at = n === "x" ? hx.at : vy.at, out = strokes.filter((s) => s.vertical === (n === "x") && s.hi - s.lo >= 1.5 && s.hi - s.lo <= 10 &&
      (n === "x" ? Math.abs(s.lo - at) <= 1 : Math.abs(s.hi - at) <= 1));
    const marks = axes[n].groups.map((g) => out.find((s) => Math.abs(s.at - g.pos) <= 2));
    return marks.every(Boolean) ? { category_ticks: marks.map((s) => round(s.at)) } : {};
  };
  // The "O" of blank axes names their crossing; nothing is left to read.
  const blankOrigin = blank ? sized.find((label) => label.text === "O") : null;
  const layout = {
    page,
    ...(blankOrigin ? { annotations: { "annotation:O": { label: blankOrigin.lineBox.map((v) => round(v)) } } } : {}),
    plot: plot.map((v) => round(v)),
    axes: Object.fromEntries(["x", "y"].map((n) => ["axis:" + n, {
      line: n === "x" ? [[round(hx.lo), round(hx.at)], [round(hx.hi), round(hx.at)]] : [[round(vy.at), round(vy.lo)], [round(vy.at), round(vy.hi)]],
      ...(n === categorical ? { categories: axes[n].groups.map((g) => round(g.pos)), ...(n === "x" && foot !== hx ? { names_top: round(foot.at + 1) } : {}), ...slanted(n), ...markedNames(n), ...(axes[n].groups.sets ? { sets: axes[n].groups.sets.map(({ label }) => label.lineBox.map((v) => round(v))) } : {}), ...bracedSets(n) }
        : axes[n].unscaled && !axes[n].ticks.length ? {} : { ticks: axes[n].ticks.map((t) => round(t.pos)), ...(n === "x" && axes[n].ticks.length && axes[n].ticks.every((t) => t.c?.label) ? slanted(n, axes[n].ticks.map(({ c }) => ({ labels: [c.label] }))) : {}) }),
      ...(axes[n].minors ? { minor_ticks: axes[n].minors.map((s) => round(s.at)), ...axes[n].reach } : {}),
      ...(atEnd(n) ? { symbol_at: "end" } : {}),
      ...(captions[n]?.form ? { title_form: captions[n].form } : {}),
      ...(arrows[n].length ? { arrows: arrows[n] } : {}),
    }])),
    ...(grid ? { grid: {
      minor_pt: [round(grid.step.x), round(grid.step.y)],
      major_pt: [round(grid.heavy.x.pt), round(grid.heavy.y.pt)],
      ...(grid.minorAt?.x ? { minor_at: [round(grid.minorAt.x), round(anchor("y"))] } : {}),
      ...(offset ? { major_at: [round(grid.heavy.x.at), round(grid.heavy.y.at)] } : {}),
      ...(short ? { extent: extent.map((v) => round(v)) } : {}),
      ...(middle.length ? { medium_pt: ["x", "y"].map((n) => round(medium[n]?.pt ?? 0)), medium_at: ["x", "y"].map((n) => round(medium[n]?.at ?? anchor(n))) } : {}),
      ...(grid.lines ? { lines: Object.fromEntries(Object.entries(grid.lines).map(([n, list]) => [n, list.map((l) => [l.at, l.lo, l.hi, l.width].map((v) => round(v, 2)))])) } : {}),
      widths: middle.length ? { minor: widths.minor, medium: round(Math.max(...middle.map((m) => m.width))), major: widths.major, axis: widths.axis } : widths,
      ...(Object.keys(dashed).length ? { dashed } : {}),
      ...(Object.keys(dash).length ? { dash } : {}),
    } } : {}),
    aspect: round((plot[2] - plot[0]) / (plot[3] - plot[1])),
  };
  const paintsOf = (i) => segments[i].paints ?? [segments[i].paint];
  const paints = [...new Set([...used].flatMap(paintsOf).filter((p) => p !== undefined))];
  // The gridlines' paint sequence: chart-series compares it with the bars'.
  const gridPaints = grid ? [...new Set(["x", "y"].flatMap((n) => gridLines[n].flatMap((l) => l.indices))
    .flatMap(paintsOf).filter((p) => p !== undefined))] : [];
  return {
    value: { v: 1, ...(unscaled ? { kind: "sketch" } : {}), axes: [out.x, out.y],
      ...(blankOrigin ? { annotations: [{ key: "annotation:O", label_ref: "O", at: [0, 0], anchor: "sw" }], empty: true } : {}), ...(grid ? { grid: { key: "grid", printed: true } } : {}), layout },
    completeness: complete || blankOrigin ? "complete" : "partial",
    links: linksOut.map((link) => (blankOrigin?.block === link.block ? { ...link, role: "annotation", key: "annotation:O" } : link)),
    paints,
    grid_paints: gridPaints,
    fit_pt: Object.fromEntries(["x", "y"].filter((n) => n !== categorical && (!unscaled || n === scaledSide)).map((n) => ["axis:" + n, round(axes[n].error)])),
    used,
    weight: heaviest,
    ...(frame.length ? { frame } : {}),
    ...(lettered ? { lettered: true } : {}),
    // With input.corner, a labelled tick placed by the fit alone (no mark).
    ...(corner && unsnapped ? { unsnapped: true } : {}),
  };
}

// The y axis a graph leaves out: down the left ends of four or more solid level
// lines of one length, with no upright line of any length among them; null otherwise.
function ruledSide(segments) {
  if (segments.some((s) => !s.bar && Math.abs(s.a[0] - s.b[0]) <= 0.3 && Math.abs(s.a[1] - s.b[1]) >= 30)) return null;
  const level = segments.filter((s) => !s.curve && !s.dashed && !s.bar && Math.abs(s.a[1] - s.b[1]) <= 0.3 && Math.abs(s.a[0] - s.b[0]) >= 100).map((s) => ({ lo: Math.min(s.a[0], s.b[0]), hi: Math.max(s.a[0], s.b[0]), y: s.a[1], width: s.width }));
  if (level.length < 4 || level.some(({ lo, hi }) => Math.abs(lo - level[0].lo) > 1 || Math.abs(hi - level[0].hi) > 1)) return null;
  const foot = level.reduce((p, q) => (q.y > p.y ? q : p)), top = Math.min(...level.map(({ y }) => y));
  return { a: [foot.lo, top], b: [foot.lo, foot.y], width: foot.width, dashed: false };
}

// Two graphs printed in one figure, each with its own axes (N23 P1 TZ2 SL
// Q14: displacement against distance above displacement against time). The
// figure's ink and owned labels, projected across one direction, leave clear
// gaps; a gap splits the figure when each side holds a pair of axes: an
// upright and a level stroke at least 30 pt long that meet or cross. Returns
// the two sides ([{ box, owned }, …], in reading order) when exactly one gap,
// across or down, splits the figure so; null otherwise (one graph, three, or
// a gap that is not the only one between the pairs).
// With `widest`, several gaps that part the pairs alike (a second graph's title and
// numbers standing clear of its axes) count as one, the widest.
export function chartRegions(block, owned, paths, excluded = new Set(), widest = false) {
  const around = [block.box[0] - 3, block.box[1] - 3, block.box[2] + 3, block.box[3] + 3];
  const inside = paths.filter((path) => path.bbox && path.paint !== "endPath" && !excluded.has(path.seqno) &&
    around[0] <= path.bbox[0] && path.bbox[2] <= around[2] && around[1] <= path.bbox[1] && path.bbox[3] <= around[3]);
  if (owned.some((label) => !label.box)) return null;
  const strokes = inside.filter((path) => path.paint === "stroke" && path.segments.every(([op]) => ["M", "L", "Z"].includes(op)))
    .flatMap((path) => lineSegments(path));
  const upright = strokes.filter(([a, b]) => Math.abs(a[0] - b[0]) <= 0.3 && Math.abs(a[1] - b[1]) >= 30)
    .map(([a, b]) => [a[0], Math.min(a[1], b[1]), a[0], Math.max(a[1], b[1])]);
  const level = strokes.filter(([a, b]) => Math.abs(a[1] - b[1]) <= 0.3 && Math.abs(a[0] - b[0]) >= 30)
    .map(([a, b]) => [Math.min(a[0], b[0]), a[1], Math.max(a[0], b[0]), a[1]]);
  const pairs = upright.flatMap((v) => level.filter((h) => h[0] - 2 <= v[0] && v[0] <= h[2] + 2 && v[1] - 2 <= h[1] && h[1] <= v[3] + 2)
    .map((h) => [Math.min(v[0], h[0]), v[1], Math.max(v[0], h[2]), v[3]]));
  if (pairs.length < 2) return null;
  const splits = [], split = (boxes) => { for (const k of [0, 1]) {
    const spans = boxes.map((b) => [b[k], b[k + 2]]).sort((p, q) => p[0] - q[0]);
    let end = spans[0][1];
    for (const [lo, hi] of spans.slice(1)) {
      if (lo > end + 1) {
        const cut = (end + lo) / 2;
        if (pairs.some((p) => p[k + 2] < cut) && pairs.some((p) => p[k] > cut)) splits.push({ k, cut, gap: lo - end });
      }
      end = Math.max(end, hi);
    }
  } };
  split([...inside.map((path) => path.bbox), ...owned.map((label) => label.box)]);
  // The lines of both graphs may be drawn in one path: each run then stands by itself.
  if (!splits.length) {
    split([...inside.flatMap((path) => path.paint === "stroke" ? runBoxes(path) : [path.bbox]), ...owned.map((label) => label.box)]);
    widest = true;
  }
  const sides = ({ k, cut }) => pairs.map((p) => (p[k + 2] < cut ? "a" : p[k] > cut ? "b" : "")).join();
  if (widest && splits.length > 1 && splits.every((split) => split.k === splits[0].k && sides(split) === sides(splits[0]))) splits.sort((p, q) => q.gap - p.gap).splice(1);
  if (splits.length !== 1) return null;
  const [{ k, cut }] = splits;
  return [0, 1].map((side) => {
    const box = [...block.box];
    box[side ? k : k + 2] = cut;
    const centre = (b) => (b[k] + b[k + 2]) / 2;
    return { box, owned: owned.filter((label) => (centre(label.box) > cut) === Boolean(side)) };
  });
}

// The box of each connected run of a stroked path.
function runBoxes(path) {
  const boxes = [];
  let end = null;
  for (const [a, b] of mixedSegments(path)) {
    if (!end || Math.hypot(a[0] - end[0], a[1] - end[1]) > 0.01) boxes.push([a[0], a[1], a[0], a[1]]);
    const box = boxes.at(-1);
    for (const p of [a, b]) box.splice(0, 4, Math.min(box[0], p[0]), Math.min(box[1], p[1]), Math.max(box[2], p[0]), Math.max(box[3], p[1]));
    end = b;
  }
  return boxes;
}

// The numbers of an x axis printed a second time over the plot, and its title with
// them: each stands right over the same one below. Maps each to that one.
function printedTwice(owned, text) {
  const words = (label) => String(text.get(label) ?? "").trim(), middle = ({ box }) => (box[0] + box[2]) / 2, twice = new Map();
  for (const label of owned) {
    const own = owned.filter((other) => other.box[1] > label.box[3] + 60 && words(other) === words(label) && Math.abs(middle(other) - middle(label)) <= 1.5);
    if (own.length === 1) twice.set(label, own[0]);
  }
  const numbers = [...twice].filter(([label]) => /^\d+(?:\.\d+)?$/.test(words(label))), row = (k) => numbers.map((pair) => pair[k].box[1]);
  const all = owned.filter((label) => /^\d/.test(words(label)) && numbers.length && Math.abs(label.box[1] - numbers[0][0].box[1]) <= 1);
  return numbers.length >= 4 && all.length === numbers.length && [0, 1].every((k) => Math.max(...row(k)) - Math.min(...row(k)) <= 1) ? twice : new Map();
}

// The adapter: a written graph or figure block, its owned labels and the page's
// stroked lines inside it, as chartAxes inputs.
// With options.curves, a stroked path that mixes lines and curves (axes and a
// plotted curve drawn as one path) keeps its lines; each curve becomes its
// chord, flagged so it can never be an axis, tick or gridline. The axes are
// then the pair meeting at the corner when a plotted line shares their weight,
// a zero at the corner is not the origin of an axis that prints its own zero,
// `unsnapped` flags a labelled tick with no mark to confirm it, and `residue`
// lists the segments the axes left in the paths they used (a series drawn in
// one path with its axes) for chart-series.js.
// With options.sketch, a figure with no scale may give unscaled axes
// (kind "sketch") when nothing else reads.
// A number of the scale printed on one line with the title's words beside it
// ("/ arbitrary units 20") is a label of its own: it ends where the numbers
// above and below it end, and no number stands level with it.
function tickInTitle(labels) {
  const numbers = labels.filter(({ text, lines }) => lines.length === 1 && /^\d+(?:\.\d+)?$/.test(text.trim())).map(({ lines }) => lines[0]);
  return labels.flatMap((label) => {
    // A slanted number and the level title under it, set in one block ("2017" over "year").
    const two = label.lines.length === 2 && label.direction && /^(\d+)\s+(\p{L}{3}[^\d]*)$/u.exec(label.text.trim());
    if (two) return [{ ...label, text: two[1], lines: [label.lines[0]] }, { ...label, text: two[2], lines: [label.lines[1]], direction: null }];
    const found = label.lines.length === 1 && !label.direction && /^(.*\p{L}.*?)\s+(\d+(?:\.\d+)?)$/u.exec(label.text.trim());
    if (!found) return [label];
    const [x0, y0, x1, y1] = label.lines[0], column = numbers.filter((box) => Math.abs(box[2] - x1) <= 0.5);
    if (column.length < 3 || !column.some((box) => box[3] <= y0 + 1) || !column.some((box) => box[1] >= y1 - 1) || column.some((box) => box[1] < y1 - 1 && box[3] > y0 + 1)) return [label];
    const cut = x1 - found[2].length * 0.56 * (label.size || y1 - y0);
    return [{ ...label, text: found[1], lines: [[x0, y0, cut - 2, y1]] }, { ...label, text: found[2], lines: [[cut, y0, x1, y1]] }];
  });
}

// The arrow from a word beside a y axis to a place on it ("Town D" and an arrow to
// 50): a level shaft that starts at the word, or runs under it, and a head at its
// right end. Null when there is none (written_chart 42).
export function sideArrow([x0, y0, x1, y1], paths) {
  const high = y1 - y0, shafts = high > 20 ? [] : paths.filter((path) => path.paint === "stroke" && path.bbox && path.segments.length === 2 && path.bbox[3] - path.bbox[1] <= 0.3 &&
    path.bbox[2] - path.bbox[0] >= 8 && path.bbox[2] - path.bbox[0] <= 60 && path.bbox[2] > x1 && (path.bbox[1] >= y0 + 0.25 * high && path.bbox[1] <= y1 - 0.25 * high
      ? path.bbox[0] >= x1 - 2 && path.bbox[0] - x1 <= high : path.bbox[1] > y1 - 0.25 * high && path.bbox[1] <= y1 + 4 && path.bbox[0] <= x0 + high && path.bbox[0] >= x0 - high))
    .sort((p, q) => p.bbox[0] - q.bbox[0]);
  for (const shaft of shafts) {
    const [a, b, c] = shaft.bbox, head = paths.find((path) => path.bbox && path.paint !== "stroke" && path.bbox[0] <= c + 1 && path.bbox[2] >= c - 1 && path.bbox[2] - path.bbox[0] <= 15 && Math.abs((path.bbox[1] + path.bbox[3]) / 2 - b) <= 0.5 && arrowShape(path));
    if (head) return { points: [[a, b], [head.bbox[2], b]], head, paths: [...shafts.filter((other) => Math.abs(other.bbox[1] - b) <= 0.3), head], width: shaft.lineWidth };
  }
  return null;
}
// Whether an arrow stands on words under an x axis, pointing up at a place on it ("midday").
function underArrow([x0, y0, x1, y1], paths) {
  const x = (x0 + x1) / 2, high = y1 - y0;
  return high <= 20 && paths.some((path) => path.paint === "stroke" && path.bbox && path.segments.length === 2 && path.bbox[2] - path.bbox[0] <= 0.3 && Math.abs(path.bbox[0] - x) <= 3 &&
    path.bbox[3] - path.bbox[1] >= 4 && path.bbox[3] - path.bbox[1] <= 60 && path.bbox[3] >= y0 - high / 2 && path.bbox[3] <= y0 + 0.35 * high &&
    paths.some((head) => head.bbox && head.paint !== "stroke" && head.bbox[1] < path.bbox[1] && head.bbox[3] >= path.bbox[1] && head.bbox[3] - head.bbox[1] <= 15 && Math.abs((head.bbox[0] + head.bbox[2]) / 2 - path.bbox[0]) <= 0.5 && arrowShape(head)));
}
// A double-headed upright arrow left of a plot, from one word to another ("upstream",
// "downstream"): it says which way the y axis runs (written_chart 42).
export function sideSpan(x0, y0, y1, paths) {
  for (const shaft of paths) {
    if (shaft.paint !== "stroke" || !shaft.bbox || shaft.segments.length !== 2) continue;
    const [a, b, c, d] = shaft.bbox;
    if (c - a > 0.3 || a > x0 || x0 - a > 250 || d - b < 0.3 * (y1 - y0) || b < y0 - 10 || d > y1 + 10) continue;
    const heads = paths.filter((path) => path.bbox && path.paint !== "stroke" && Math.abs((path.bbox[0] + path.bbox[2]) / 2 - a) <= 0.5 && path.bbox[3] - path.bbox[1] <= 15 && [b, d].some((y) => path.bbox[1] - 1 <= y && y <= path.bbox[3] + 1) && arrowShape(path)).sort((p, q) => p.bbox[1] - q.bbox[1]);
    if (heads.length === 2 && heads[1].bbox[1] - heads[0].bbox[3] > 20) return { points: [[a, heads[0].bbox[1]], [a, heads[1].bbox[3]]], width: shaft.lineWidth, paths: [shaft, ...heads], head: heads[0].bbox };
  }
  return null;
}
export const spanWords = ([x0, y0, x1, y1], span) => Boolean(span) && x0 <= span.points[0][0] && span.points[0][0] <= x1 && [span.points[0][1] - y1, y0 - span.points[1][1]].some((gap) => gap >= -2 && gap <= y1 - y0);
const ARROW_WORDS = /^\p{L}[\p{L} ]*→$/u;
export const placeBeside = (words, box, paths) => /\p{L}{2}/u.test(words) && (ARROW_WORDS.test(words.trim()) || Boolean(sideArrow(box, paths)));

// The "0" of the y axis and the first time of the x axis, printed so close that the
// file stores them as one ("0" over "09 00"), are two labels.
function overlaidZero(label) {
  const box = label.lines.length === 1 && label.lines[0], own = /^0\s?(\d\d[ :.]?\d\d)$/.exec(label.text.trim());
  if (!own || !box || !(label.size > 0) || box[3] - box[1] < 1.6 * label.size) return [label];
  const [x0, y0, x1, y1] = box, high = label.size;
  return [{ ...label, text: "0", lines: [[x0 + 0.15 * label.size, y0, x0 + 0.7 * label.size, y0 + high]] }, { ...label, text: own[1], lines: [[x0, y1 - high, x1, y1]] }];
}

// The numbers of a scale stored as one piece of text ("0 1 2 3 4 5", "– 2 – 1 0"),
// each a label of its own: evenly stepping, on one level line. A number's place
// comes from its span: figures and dashes 0.56 of the size wide, and the spaces
// what is left.
function numbersInRow(label, spans) {
  // Times of day in one row, evenly spaced ("08 00 08 05 08 10"), one label each.
  const times = !label.direction && spans.length && spans[0].size > 0 && spans.every((s) => s.bbox) && label.text.trim().match(/^(?:\d\d \d\d(?:\s+|$)){3,}$/) ? label.text.trim().match(/\d\d \d\d/g) : null;
  if (times?.every((time) => CLOCK.test(time))) {
    const minutes = times.map((time) => 60 * Number(time.slice(0, 2)) + Number(time.slice(3))), step = minutes[1] - minutes[0];
    const wide = 2.25 * spans[0].size, [x0, y0, x1, y1] = [0, 1, 2, 3].map((k) => (k < 2 ? Math.min : Math.max)(...spans.map((s) => s.bbox[k]))), pitch = (x1 - x0 - wide) / (times.length - 1);
    if (step > 0 && step % 5 === 0 && y1 - y0 <= 2 * spans[0].size && pitch > wide && minutes.every((v, i) => v === minutes[0] + i * step))
      return times.map((text, i) => ({ ...label, text, lines: [[x0 + i * pitch, y0, x0 + i * pitch + wide, y1]] }));
  }
  if (label.direction || !/^(?:[-–−]?\s?\d+(?:\.\d+)?(?:\s+|$)){2,}$/.test(label.text.trim()) || !spans.length || spans.some((s) => !s.bbox || !(s.size > 0))) return [label];
  const chars = spans.flatMap((span) => {
    const all = [...String(span.decoded_text ?? span.text ?? "")], blanks = all.filter((c) => /\s/.test(c)).length, [x0, , x1] = span.bbox;
    const figure = blanks ? Math.min(0.56 * span.size, (x1 - x0) / all.length * 1.6) : (x1 - x0) / Math.max(1, all.length), wide = (c) => (c === "." ? 0.5 : 1) * figure;
    const blank = blanks ? (x1 - x0 - all.filter((c) => !/\s/.test(c)).reduce((sum, c) => sum + wide(c), 0)) / blanks : 0;
    let x = x0;
    return all.map((c) => ({ c, box: [x, span.bbox[1], x += /\s/.test(c) ? blank : wide(c), span.bbox[3]] }));
  });
  const level = chars.filter(({ c }) => /\d/.test(c)).map(({ box }) => (box[1] + box[3]) / 2);
  if (Math.max(...level) - Math.min(...level) > 3) return [label];
  const found = [];
  for (const { c, box } of chars) {
    const last = found.at(-1), gap = last && box[0] - last.box[2];
    if (/\s/.test(c)) { if (last && /\d$/.test(last.text)) last.closed = true; continue; }
    if (!last || /[-–−]/.test(c) || last.closed || (gap > 2 && /\d$/.test(last.text))) found.push({ text: c, box: [...box] });
    else { last.text += c; last.box[2] = box[2]; }
  }
  // Two numbers set so close that no space is left ("9001000") part where the steps say.
  const values = found.map(({ text }) => Number(text.replace(/[–−]/, "-"))), step = values[1] - values[0];
  for (let i = 2; i < found.length; i++) {
    const { text, box } = found[i], next = values[i - 1] + step, first = String(next);
    if (!(step > 0) || values[i] === next || text !== first + (next + step)) continue;
    const cut = box[0] + (box[2] - box[0]) * first.length / text.length;
    found.splice(i, 1, { text: first, box: [box[0], box[1], cut, box[3]] }, { text: text.slice(first.length), box: [cut, box[1], box[2], box[3]] });
    values.splice(i, 1, next, next + step);
  }
  if (values.length < 2 || (values.length === 2 && !(values[0] < 0)) || !(step > 0) || values.some((v, i) => !Number.isFinite(v) || (i && Math.abs(v - values[i - 1] - step) > 1e-6 * step))) return [label];
  // Of one piece of text only the ends' places are sure: the middles of the
  // numbers between stand evenly too (written_chart 41).
  if (spans.length === 1 && found.length > 2) {
    const middle = ({ box }) => (box[0] + box[2]) / 2, from = middle(found[0]), pitch = (middle(found.at(-1)) - from) / (found.length - 1);
    found.forEach((one, i) => { const off = from + i * pitch - middle(one); one.box[0] += off; one.box[2] += off; });
  }
  return found.map(({ text, box }) => ({ ...label, text, lines: [box] }));
}

export function chartOfBlock(block, number, owned, text, lines, paths, excluded, options = {}) {
  const around = [block.box[0] - 3, block.box[1] - 3, block.box[2] + 3, block.box[3] + 3];
  // A long level line may run on a little past the figure's edge.
  const past = ([x0, y0, x1, y1]) => (y1 - y0 <= 0.3 && x1 - x0 >= 100 ? 6 : 0);
  const inBox = (path) => path.bbox && around[0] <= path.bbox[0] && path.bbox[2] <= around[2] + past(path.bbox) &&
    around[1] <= path.bbox[1] && path.bbox[3] <= around[3];
  const segments = [], foreign = [], heads = [], bars = [], barBoxes = [];
  for (const path of paths) {
    if (excluded.has(path.seqno) || !inBox(path)) continue;
    const [a, b, c, d] = path.matrix, scale = Math.sqrt(Math.abs(a * d - b * c)) || 1;
    const boxes = outlinesOf(path), bar = boxes.length > 0;
    barBoxes.push(...boxes);
    if (path.paint === "stroke" && path.segments.every(([op]) => ["M", "L", "Z"].includes(op))) {
      // A line drawn as dashes also counts whole (the dashes stay, as before).
      const pieces = lineSegments(path), dashes = dashedLine(pieces);
      // A bent line drawn dash by dash is plotted: none of its dashes is a tick
      // or a gridline (written_chart 41).
      if (!dashes && pieces.length >= 20 && Math.min(path.bbox[2] - path.bbox[0], path.bbox[3] - path.bbox[1]) > 10 &&
        pieces.every(([p, q], i) => Math.hypot(q[0] - p[0], q[1] - p[1]) <= 8 && (!i || Math.hypot(p[0] - pieces[i - 1][1][0], p[1] - pieces[i - 1][1][1]) <= 5))) continue;
      for (const [from, to] of dashes ? [...pieces, dashes] : pieces)
        segments.push({ a: from, b: to, width: path.lineWidth * scale, paint: path.seqno, dashed: path.dash?.length > 0, ...(path.printed_dash ? { printed_dash: path.printed_dash } : {}), ...(paleInk(path) ? { pale: true } : {}), ...(path.dash?.length === 2 ? { dash: path.dash.map((d) => d * scale) } : {}), ...(bar ? { bar: true } : {}) });
      // Pieces that touch are a solid line drawn in parts, not printed dashes.
      if (dashes) Object.assign(segments.at(-1), { dashed: true, whole: true, ...(dashes.gapped || path.dash?.length ? {} : { joined: true }) });
    }
    else if (options.curves && path.paint === "stroke" && path.segments.every(([op]) => ["M", "L", "Z", "C", "Q"].includes(op)))
      for (const [from, to, controls] of mixedSegments(path))
        segments.push({ a: from, b: to, width: path.lineWidth * scale, paint: path.seqno, ...(controls ? { curve: true, controls } : {}) });
    else if (path.paint !== "endPath") {
      foreign.push(path.bbox);
      const head = arrowShape(path);
      if (head) heads.push(head);
      if (path.paint === "fill" && path.bbox[3] - path.bbox[1] <= 1.2 && path.bbox[2] - path.bbox[0] >= 4) bars.push(path.bbox);
    }
  }
  // Upright box plots are no axes, marks or bars: they are set aside for chart-series.js.
  const plots = boxPlots(segments.filter((s) => !s.curve && !s.dashed), 1);
  for (const { parts, at, lo, hi } of plots) {
    parts.forEach((s) => { if (segments.includes(s)) segments.splice(segments.indexOf(s), 1); });
    for (let i = barBoxes.length; i--;) if (barBoxes[i][0] >= lo - 1 && barBoxes[i][2] <= hi + 1 && barBoxes[i][1] >= at[0] - 1 && barBoxes[i][3] <= at[4] + 1) barBoxes.splice(i, 1);
  }
  // A rule across a bar (between stacked parts) is part of the bars.
  for (const s of segments) {
    const flat = Math.abs(s.a[1] - s.b[1]) <= 0.3, [lo, hi] = flat ? [s.a[0], s.b[0]].sort((p, q) => p - q) : [s.a[1], s.b[1]].sort((p, q) => p - q),
      at = flat ? s.a[1] : s.a[0];
    if (!s.bar && (flat || Math.abs(s.a[0] - s.b[0]) <= 0.3) && barBoxes.some(([x0, y0, x1, y1]) => flat
      ? Math.abs(lo - x0) <= 0.75 && Math.abs(hi - x1) <= 0.75 && y0 < at && at < y1
      : Math.abs(lo - y0) <= 0.75 && Math.abs(hi - y1) <= 0.75 && x0 < at && at < x1)) s.bar = true;
  }
  if (!segments.length) return null;
  segments.push(...piecedRules(segments, paths));
  // Upright rules hanging side by side from the x axis part its names, as the
  // cells of a table do: no axes (written_chart 34).
  const upright = segments.filter((s) => !s.curve && !s.dashed && Math.abs(s.a[0] - s.b[0]) <= 0.3).map((s) => ({ s, x: s.a[0], top: Math.min(s.a[1], s.b[1]), foot: Math.max(s.a[1], s.b[1]) }));
  // They stand evenly, all of one length, with nothing drawn along their feet: bars
  // below zero, the rows of a table and the marks of a ruler do not.
  const flats = segments.filter((o) => !o.curve && Math.abs(o.a[1] - o.b[1]) <= 0.3).map((o) => [Math.min(o.a[0], o.b[0]), Math.max(o.a[0], o.b[0]), o.a[1]]);
  const hung = upright.filter(({ s, x, top, foot }) => {
    if (s.bar || foot - top < 12 || foot - top > 60 || !flats.some(([p, q, y]) => Math.abs(y - top) <= 0.5 && q - p >= 100 && p - 1 <= x && x <= q + 1)) return false;
    const row = upright.filter((other) => Math.abs(other.top - top) <= 0.5), at = [...new Set(row.map((other) => Math.round(other.x * 10) / 10))].sort((p, q) => p - q), gap = at[1] - at[0];
    return at.length >= 4 && row.every((other) => other.s.width === s.width && Math.abs(other.foot - foot) <= 0.5) && at.slice(1).every((v, k) => Math.abs(v - at[k] - gap) <= 1) &&
      !flats.some(([p, q, y]) => Math.abs(y - foot) <= 1 && q > at[0] && p < at.at(-1));
  });
  // So is a second y axis that reaches only part of the way up (chart_series 40).
  const tall = upright.reduce((most, { top, foot }) => Math.max(most, foot - top), 0), part = block.second === undefined ? [] : upright.filter(({ x, top, foot }) => block.second - 16 <= x && x <= block.second && foot - top < 0.85 * tall && foot - top > 20);
  for (const { s } of [...hung, ...part]) segments.splice(segments.indexOf(s), 1);
  // White rules painted over others of their place hide them (written_chart 33):
  // what shows is what is drawn over the white.
  const blank = segments.filter((s) => s.blank), hidden = new Set();
  if (blank.length) {
    for (const s of segments) {
      const k = Math.abs(s.a[1] - s.b[1]) <= 0.1 ? 0 : Math.abs(s.a[0] - s.b[0]) <= 0.1 ? 1 : -1;
      if (k < 0 || s.blank || s.whole) continue;
      const [lo, hi] = [s.a[k], s.b[k]].sort((p, q) => p - q);
      if (blank.some((b) => (b.a[1] === b.b[1] ? 0 : 1) === k && Math.abs(b.a[1 - k] - s.a[1 - k]) <= 0.2 && b.width >= s.width - 0.15 && s.paint < b.paint && b.a[k] <= lo + 2 && hi - 2 <= b.b[k])) hidden.add(s);
    }
    for (const list of [hidden, blank]) for (const s of list) segments.splice(segments.indexOf(s), 1);
  }
  // A plotted line running along an axis for a while (values of zero) is not
  // the axis: a level or upright piece of a stroke that also slants, on a
  // longer straight stroke of its own weight, is set aside (written_chart 17).
  const flatOf = (s) => (Math.abs(s.a[1] - s.b[1]) <= 0.3 ? 1 : Math.abs(s.a[0] - s.b[0]) <= 0.3 ? 0 : -1);
  const slanting = new Set(segments.filter((s) => !s.curve && !s.whole && flatOf(s) < 0).map((s) => s.paint));
  // The straight strokes by place, so that hatched figures stay quick.
  const solid = new Map(), place = (k, at) => k + ":" + at;
  for (const o of slanting.size ? segments : []) {
    const k = slanting.has(o.paint) || o.curve ? -1 : flatOf(o);
    if (k < 0) continue;
    const key = place(k, Math.round(o.a[k]));
    if (solid.has(key)) solid.get(key).push(o);
    else solid.set(key, [o]);
  }
  for (const s of slanting.size ? segments : []) {
    const k = flatOf(s), span = (o) => [o.a[1 - k], o.b[1 - k]].sort((p, q) => p - q);
    if (k < 0 || s.curve || !slanting.has(s.paint)) continue;
    const [lo, hi] = span(s);
    if ([-1, 0, 1].some((d) => solid.get(place(k, Math.round(s.a[k]) + d))?.some((o) => Math.abs(o.a[k] - s.a[k]) <= 0.3 &&
      Math.abs(o.width - s.width) <= 0.05 && span(o)[0] <= lo + 1 && hi - 1 <= span(o)[1] && span(o)[1] - span(o)[0] > hi - lo))) s.plotted = true;
  }
  // Words with an arrow to a place on an axis are no title of it.
  const span = sideSpan(block.box[0] + 0.4 * (block.box[2] - block.box[0]), block.box[1], block.box[3], paths);
  const beside = owned.filter((label) => label.box && (spanWords(label.box, span) || (label.box[2] <= block.box[0] + 3 && placeBeside(String(text.get(label) ?? ""), label.box, paths)) ||
    (label.box[1] > (block.box[1] + block.box[3]) / 2 && /^\p{L}{3}[\p{L} ]*$/u.test(String(text.get(label) ?? "").trim()) && underArrow(label.box, paths))));
  const again = printedTwice(owned.filter((label) => label.box && !beside.includes(label)), text);
  const input = {
    box: block.box,
    page: number,
    labels: tickInTitle(owned.filter((label) => !beside.includes(label) && !again.has(label)).flatMap((label) => numbersInRow({
      block: label,
      // The name of a sample in a key beside the graph (chart-series.js withKey).
      ...(block.samples?.includes(label) ? { sample: true } : {}),
      text: text.get(label) ?? "",
      grouped: (label.lines ?? []).length === 1 && groupedDigits(lines[label.lines[0]]?.spans ?? []),
      // A line set at a slant (category names turned to fit under their
      // bars): its writing direction, and its font size.
      direction: (label.lines ?? []).map((id) => lines[id]?.direction).find((d) => d && Math.abs(d[1]) > 0.01) ?? null,
      size: Math.max(0, ...(label.lines ?? []).flatMap((id) => (lines[id]?.spans ?? []).map((span) => span.size ?? 0))),
      lines: (label.lines ?? []).map((id) => lines[id]?.bbox).filter(Boolean).length
        ? label.lines.map((id) => lines[id]?.bbox).filter(Boolean)
        : [label.box],
      // Words printed in italic (flagged or named so): a symbol, not a unit.
      italic: (label.lines ?? []).flatMap((id) => (lines[id]?.spans ?? [])
        .filter(isItalic)
        .flatMap((span) => String(span.decoded_text ?? span.text ?? "").trim().split(/\s+/).filter(Boolean))),
    }, (label.lines ?? []).flatMap((id) => lines[id]?.spans ?? []))).flatMap(overlaidZero)),
    segments,
    foreign,
    heads,
    bars,
    barBoxes,
    ...(options.curves ? { corner: true } : {}),
    ...(options.scales ? { scales: true } : {}),
    ...(options.sketch ? { sketch: true } : {}),
    ...(options.rows ? { shared: options.rows } : {}),
  };
  let found = chartAxes(input);
  if (!found) {
    // A graph ruled only with level lines, its numbers beside them, prints no y axis:
    // the scale stands at the lines' left end.
    const side = ruledSide(segments);
    if (side) {
      segments.push(side);
      found = chartAxes(input);
      if (found) found.value.layout.axes["axis:y"].undrawn = true;
    }
  }
  if (!found) return null;
  found.links?.push(...beside.map((label) => ({ role: "label", key: "", block: label })));
  if (again.size) {
    // The same numbers, or title, over the plot have the keys of those under it.
    const named = [...again].map(([label, own]) => [label, found.links?.find((link) => link.block === own && ["tick_label", "axis_caption"].includes(link.role) && link.key)]);
    const top = named.filter(([, link]) => link?.role === "tick_label").map(([label]) => label.box);
    for (const [label, link] of named) found.links?.push(link ? { ...link, block: label } : { role: "label", key: "", block: label });
    const lay = found.value?.layout?.axes?.["axis:x"];
    if (lay && top.length) {
      // Its tick marks stand on the plot's upper edge.
      const [x0, y0, x1] = found.value.layout.plot, marks = paths.filter(({ paint, bbox: b, segments }) => paint === "stroke" && b && segments.length === 2 && b[2] - b[0] <= 0.3 && b[3] - b[1] <= 10 && Math.abs(b[3] - y0) <= 1.5 && x0 - 1 <= b[0] && b[0] <= x1 + 1);
      found.paints?.push(...marks.map((path) => path.seqno));
      if (marks.length) top.marks = Math.round((y0 - Math.min(...marks.map(({ bbox }) => bbox[1]))) * 1000) / 1000;
    }
    if (lay && top.length) lay.repeated = { ...(top.marks ? { ticks: top.marks } : {}), labels: round(top.reduce((sum, b) => sum + (b[1] + b[3]) / 2, 0) / top.length), ...(named.some(([, link]) => link?.role === "axis_caption") ? { title: named.filter(([, link]) => link?.role === "axis_caption").map(([label]) => label.box)[0].map((v) => round(v)) } : {}) };
  }
  const { used, ...chart } = found;
  if (plots.length) {
    chart.box_plots = plots.map(({ parts, ...plot }) => ({ ...plot, paints: [...new Set(parts.map((s) => s.paint))], width: Math.max(...parts.map((s) => s.width)) }));
    chart.paints.push(...chart.box_plots.flatMap(({ paints }) => paints));
  }
  if (hung.length || part.length) chart.paints.push(...new Set([...hung, ...part].map(({ s }) => s.paint)));
  if (hung.length && chart.value.layout.axes["axis:x"]) chart.value.layout.axes["axis:x"].dividers = hung.map(({ x, top, foot }) => [x, top, foot].map((v) => round(v, 2)));
  if (hidden.size) chart.paints.push(...new Set([...hidden].map((s) => s.paint)), ...blank.flatMap((s) => s.paints));
  if (options.curves) chart.residue = segments.filter((s, i) => !used.has(i) && !s.whole && chart.paints.includes(s.paint));
  return chart;
}

// The rows of a horizontal bar chart (its y categories: their labels'
// centres, and the centre of the one bar it read on a row, if any), for a
// chart beside it on the page that prints no names of its own (chartOfBlock
// options.rows). Null for other charts.
const barsOf = (value) => (value?.series ?? []).flatMap((s) => s.kind === "bars"
  ? s.bars.map((bar, i) => ({ category: bar.category, span: value.layout.series?.[s.key]?.bars?.[i] })) : []);
export function chartRows(chart) {
  const value = chart?.value, axis = value?.axes.find((a) => a.orientation === "y" && a.scale === "categorical"),
    layout = value?.layout?.axes?.["axis:y"];
  if (!axis || !layout?.categories) return null;
  const [[, lo], [, hi]] = layout.line, bars = barsOf(value);
  return { lo, hi, groups: axis.categories.map((c, i) => {
    const on = bars.filter((bar) => bar.category === c.label);
    return { text: c.label, pos: layout.categories[i], ...(on.length === 1 && on[0].span ? { bar: (on[0].span[0] + on[0].span[1]) / 2 } : {}) };
  }) };
}

// A chart read on shared rows is kept only when it is bars alone, one bar on
// each row, each centred within 2 pt of its row's label and within 0.5 pt of
// the bar beside it on that row, with at least one such bar beside it.
export function onRows(chart, rows) {
  const value = chart?.value;
  if (value?.kind !== "bar" || !value.series?.length || value.series.some((s) => s.kind !== "bars")) return false;
  const bars = barsOf(value);
  return bars.length === rows.groups.length && rows.groups.some((group) => group.bar !== undefined) && rows.groups.every((group) => {
    const on = bars.filter((bar) => bar.category === group.text), centre = on[0]?.span && (on[0].span[0] + on[0].span[1]) / 2;
    return on.length === 1 && centre !== undefined && Math.abs(centre - group.pos) <= 2 &&
      (group.bar === undefined || Math.abs(centre - group.bar) <= 0.5);
  });
}

// Digit groups set apart by narrow spaces ("10 000", "25 000 000"): each
// space a span of its own, narrower than half a character of the groups
// beside it. A run of tick labels set as one label has wide gaps.
function groupedDigits(spans) {
  const parts = spans.map((span) => ({ text: String(span.decoded_text ?? span.text ?? ""), box: span.bbox }));
  while (parts.length && !parts[0].text.trim()) parts.shift();
  while (parts.length && !parts.at(-1).text.trim()) parts.pop();
  if (!GROUPED.test(parts.map((p) => p.text).join("")) || parts.some((p) => !p.box)) return false;
  const glyph = (p) => (p && p.text.trim() === p.text && p.text ? (p.box[2] - p.box[0]) / p.text.length : 0);
  return parts.every((part, i) => part.text !== " " ? !/\s/.test(part.text)
    : part.box[2] - part.box[0] < 0.5 * Math.min(glyph(parts[i - 1]), glyph(parts[i + 1])));
}

// A small filled arrowhead: one closed path of three to five corners (a
// triangle or a dart, its back straight or curved), or up to twelve for an
// open V outlined as a fill (its caps rounded), 2 to 12 pt across. Its
// sharp corners (both sides straight), where a tip may be, or null.
export function arrowShape(path) {
  if (!["fill", "eoFill"].includes(path.paint) || !path.bbox ||
    path.segments.some(([op]) => !["M", "L", "C", "Z"].includes(op)) || path.segments.filter(([op]) => op === "M").length !== 1) return null;
  const size = Math.max(path.bbox[2] - path.bbox[0], path.bbox[3] - path.bbox[1]);
  if (size < 2 || size > 12) return null;
  // Corners with the kind of side arriving at each; Z closes with a straight side.
  const corners = path.segments.filter(([op]) => op !== "Z").map(([op, ...values]) => ({ op, at: transformPoint(values.slice(-2), path.matrix) }));
  const last = corners.at(-1);
  if (corners.length > 3 && Math.hypot(corners[0].at[0] - last.at[0], corners[0].at[1] - last.at[1]) <= 0.1) corners[0].op = corners.pop().op;
  else corners[0].op = "L";
  // Three to five corners; up to twelve for an outlined open V (round caps).
  if (corners.length < 3 || corners.length > 12) return null;
  const sharp = corners.filter((c, i) => c.op === "L" && corners[(i + 1) % corners.length].op === "L").map((c) => c.at);
  return { points: corners.map((c) => c.at), sharp };
}

// A line drawn as four or more separate dashes, each a straight piece along one
// axis-parallel line with gaps under 3 pt: one segment end to end (gapped
// when the pieces stand apart), or null.
function dashedLine(pieces) {
  if (pieces.length < 4) return null;
  const flat = pieces.every(([a, b]) => Math.abs(a[1] - b[1]) <= 0.3 && Math.abs(a[1] - pieces[0][0][1]) <= 0.3),
    upright = pieces.every(([a, b]) => Math.abs(a[0] - b[0]) <= 0.3 && Math.abs(a[0] - pieces[0][0][0]) <= 0.3);
  if (!flat && !upright) return null;
  const k = flat ? 0 : 1, spans = pieces.map(([a, b]) => [Math.min(a[k], b[k]), Math.max(a[k], b[k])]).sort((p, q) => p[0] - q[0]);
  if (spans.some((span, i) => i && span[0] - spans[i - 1][1] > 3)) return null;
  const [lo, hi] = [spans[0][0], Math.max(...spans.map((span) => span[1]))], at = pieces[0][0][1 - k];
  // gapped: every neighbour stands apart (printed dashes).
  return Object.assign(flat ? [[lo, at], [hi, at]] : [[at, lo], [at, hi]],
    { gapped: spans.every((span, i) => !i || span[0] - spans[i - 1][1] >= 0.2) });
}

// Rules drawn cell by cell, in several strokes or as the sides of a row of
// boxes (written_chart 33): four or more level or upright pieces of one width
// and ink on one line, each starting where the last ends, are also one line.
function piecedRules(segments, paths) {
  const inks = new Map(paths.map((path) => [path.seqno, JSON.stringify(path.color ?? null)])), rows = new Map();
  // A path with a slanting side is a shape, whatever its other sides lie on.
  const whole = new Set(segments.filter((s) => s.whole || (Math.abs(s.a[0] - s.b[0]) > 0.3 && Math.abs(s.a[1] - s.b[1]) > 0.3)).map((s) => s.paint));
  for (const s of segments) {
    if (s.bar || s.curve || whole.has(s.paint)) continue;
    const k = Math.abs(s.a[1] - s.b[1]) <= 0.1 ? 0 : Math.abs(s.a[0] - s.b[0]) <= 0.1 ? 1 : -1, ink = inks.get(s.paint);
    if (k < 0) continue;
    const key = [k, Math.round(s.a[1 - k] * 5), s.width.toFixed(2), ink].join(" ");
    if (!rows.has(key)) rows.set(key, { k, at: s.a[1 - k], width: s.width, blank: /^\[(?:0,0,0,0|1(?:,1,1)?)\]$/.test(ink), pieces: [] });
    rows.get(key).pieces.push({ lo: Math.min(s.a[k], s.b[k]), hi: Math.max(s.a[k], s.b[k]), paint: s.paint, dashed: s.dashed, dash: s.dash });
  }
  const found = [...rows.values()].flatMap(({ k, at, width, blank, pieces }) => {
    pieces.sort((p, q) => p.lo - q.lo);
    // Ticks in line with its ends are not part of it.
    const long = Math.max(...pieces.map((piece) => piece.hi - piece.lo)), tick = (piece) => piece.hi - piece.lo < Math.min(8, long / 2);
    while (tick(pieces[0])) pieces.shift();
    while (tick(pieces.at(-1))) pieces.pop();
    let hi = pieces[0].hi, gapped = false;
    const steps = new Set();
    for (const piece of pieces) {
      if (piece.lo > hi + 1.6) return [];
      if (piece.lo > hi + 0.2) gapped = true;
      if (piece.hi > hi + 5) steps.add(Math.round(piece.hi - hi));
      hi = Math.max(hi, piece.hi);
    }
    const lo = pieces[0].lo, dashed = gapped || pieces.some((piece) => piece.dashed);
    // Or one line with points along it (a tick in line with it is not part of it).
    const single = pieces.length > 1 && !gapped && pieces.every((piece, i) => piece.paint === pieces[0].paint && piece.hi - piece.lo > 8 && (!i || Math.abs(piece.lo - pieces[i - 1].hi) <= 0.1));
    if (single && pieces.length < 4) steps.clear(), steps.add(0);
    if ((pieces.length < 4 && !single) || hi - lo < 60 || Math.max(...steps) - Math.min(...steps) > 2) return [];
    const point = (v) => (k ? [at, v] : [v, at]), dash = pieces.find((piece) => piece.dash)?.dash;
    return [{ a: point(lo), b: point(hi), width, paint: pieces[0].paint, paints: [...new Set(pieces.map((piece) => piece.paint))], whole: true, ...(blank ? { blank } : {}), dashed: true, ...(dashed ? { ...(dash ? { dash } : {}) } : { joined: true }) }];
  });
  // Fewer than three alike are the sides of a stack of boxes, no grid.
  const long = [...found, ...segments.filter((o) => !o.bar && !o.whole && Math.hypot(o.a[0] - o.b[0], o.a[1] - o.b[1]) >= 60)];
  const alike = (s) => long.filter((o) => (o.a[0] === o.b[0]) === (s.a[0] === s.b[0]) && Math.abs(o.width - s.width) <= 0.02).length;
  return found.filter((s) => alike(s) >= 3);
}

// A bar's outline: one straight-sided path through the four corners of its
// box (closed, or open on one side where it stands on an axis), at least 2 pt
// each way. Its page box, or null.
export function barOutline(path, thin = 2) {
  if (!path.bbox || !["stroke", "fill", "eoFill"].includes(path.paint) ||
    path.segments.some(([op]) => !["M", "L", "Z"].includes(op)) || path.segments.filter(([op]) => op === "M").length !== 1) return null;
  const points = path.segments.filter(([op]) => op !== "Z").map(([, ...values]) => transformPoint(values, path.matrix));
  // A closed outline may repeat its first corner.
  if (points.length === 5 && Math.hypot(points[0][0] - points[4][0], points[0][1] - points[4][1]) <= 0.5) points.pop();
  const [x0, y0, x1, y1] = path.bbox;
  if (points.length !== 4 || x1 - x0 < thin || y1 - y0 < thin) return null;
  const corner = ([x, y]) => (Math.abs(x - x0) <= 0.5 || Math.abs(x - x1) <= 0.5) && (Math.abs(y - y0) <= 0.5 || Math.abs(y - y1) <= 0.5);
  const key = ([x, y]) => (Math.abs(x - x0) <= 0.5 ? "l" : "r") + (Math.abs(y - y0) <= 0.5 ? "t" : "b");
  return points.every(corner) && new Set(points.map(key)).size === 4 &&
    points.slice(1).every((p, i) => Math.abs(p[0] - points[i][0]) <= 0.5 || Math.abs(p[1] - points[i][1]) <= 0.5)
    ? [x0, y0, x1, y1] : null;
}

// The bars a path outlines: itself, or several stroked in one path.
function outlinesOf(path) {
  const own = barOutline(path);
  // An x axis drawn in one stroke with its two end marks is no bar.
  if (own && path.paint === "stroke" && path.segments.length === 4 && own[2] - own[0] >= 100 && own[3] - own[1] <= 6) return [];
  if (own || path.paint !== "stroke" || !path.bbox) return own ? [own] : [];
  const parts = [];
  for (const segment of path.segments) segment[0] === "M" ? parts.push([segment]) : parts.at(-1)?.push(segment);
  if (parts.length < 2 || parts.length > 40) return [];
  const boxes = parts.map((segments) => {
    const points = segments.filter(([op]) => op !== "Z").map(([, ...values]) => transformPoint(values.slice(-2), path.matrix)), [xs, ys] = [0, 1].map((k) => points.map((p) => p[k]));
    return barOutline({ ...path, segments, bbox: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] });
  });
  if (!boxes.every(Boolean)) return [];
  // They stand clear side by side on one line; lines of a grid turned at its edges do not.
  const stand = (k) => boxes.every((p) => boxes.every((q) => p === q || p[k + 2] <= q[k] + 0.5 || q[k + 2] <= p[k] + 0.5)) && [boxes[0][1 - k], boxes[0][3 - k]].some((at) => boxes.every((box) => Math.min(Math.abs(box[1 - k] - at), Math.abs(box[3 - k] - at)) <= 1));
  return stand(0) || stand(1) ? boxes : [];
}

// Each drawn segment of a path as [from, to, controls]: a curve's two cubic
// control points in page space (a quadratic raised to a cubic), else null.
export function mixedSegments(path) {
  let current, first;
  const result = [];
  for (const [op, ...values] of path.segments) {
    if (op === "M") current = first = transformPoint(values, path.matrix);
    else if (!current) continue;
    else if (op === "L" || op === "C" || op === "Q") {
      const next = transformPoint(values.slice(-2), path.matrix);
      const at = (k) => transformPoint(values.slice(2 * k, 2 * k + 2), path.matrix);
      const raise = (q, p) => [0, 1].map((i) => p[i] + (2 / 3) * (q[i] - p[i]));
      result.push([current, next, op === "C" ? [at(0), at(1)] : op === "Q" ? [raise(at(0), current), raise(at(0), next)] : null]);
      current = next;
    } else if (op === "Z" && first) {
      result.push([current, first, null]);
      current = first;
    }
  }
  return result;
}
