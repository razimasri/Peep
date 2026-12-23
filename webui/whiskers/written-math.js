// Numeric notation rules ported from written_notation.py at 1ba451e.
// This is an executable subset, not a claim that page_notation is complete.
import { centre, gridRuleTest, union, transformPoint } from "./geometry.js";
import { superscripts as raised, subscripts as lowered, runLatex, mathFunctions } from "./scripts.js";
import { greekLatex } from "./greek.js";
import { isItalic } from "./text-styles.js";
const normalize = (line) =>
  line.spans
    .map((span) => span.decoded_text ?? span.text)
    .join("")
    .trim();
const numeric = /^[+−-]?\s*\d(?:\s*\d)*$/;
const digitsOnly = /^\d(?:\s*\d)*$/;
const formulaText = /^[+\-−]?\d+(?:[+\-−×÷]\d+)*$/;
const latexOperators = (text) =>
  text
    .replaceAll("−", "-")
    .replaceAll("×", " \\times ")
    .replaceAll("÷", " \\div ");

// Painted marks a formula replaces. The expression owns them, so nothing else
// should draw or claim them.
const ownedRule = ({ seqno, box }) => ({ seqno, role: "rule", box });
function recordMath(
  part,
  page,
  box,
  ids,
  text,
  latex,
  font = "Arial",
  size = 11,
  source_paths = [],
) {
  const block = {
    kind: "equation",
    box,
    lines: [...new Set(ids)],
    choice: null,
    owner: null,
  };
  part.blocks.get(page).push(block);
  part.text_overrides.set(block, text);
  part.formulas.set(block, [
    {
      start: 0,
      end: Array.from(text).length,
      latex,
      box,
      font_family: font,
      font_size: size,
      source_paths,
    },
  ]);
  return block;
}
function removeBlocks(part, blocks, consumed) {
  const removed = new Set(consumed);
  blocks.splice(
    0,
    blocks.length,
    ...blocks.filter((block) => !removed.has(block)),
  );
  for (const block of consumed) {
    part.text_overrides.delete(block);
    part.formulas.delete(block);
  }
}
// Painted extent of a straight stroke. Detection uses the centreline box; a
// region that consumes the rule must cover its ink as well.
function strokeInk([[x1, y1], [x2, y2]], path) {
  const [a, b, c, d] = path.matrix,
    half = (path.lineWidth * Math.sqrt(Math.abs(a * d - b * c))) / 2,
    length = Math.hypot(x2 - x1, y2 - y1) || 1,
    along = path.lineCap === "butt" ? 0 : half,
    ux = Math.abs(x2 - x1) / length,
    uy = Math.abs(y2 - y1) / length,
    dx = half * uy + along * ux,
    dy = half * ux + along * uy;
  return [
    Math.min(x1, x2) - dx,
    Math.min(y1, y2) - dy,
    Math.max(x1, x2) + dx,
    Math.max(y1, y2) + dy,
  ];
}
// A thin filled rectangle is a rule too; its box is the centreline, as for a stroke.
function filledRule(path) {
  const corners = path.segments.filter((segment) => segment[0] !== "Z");
  if (
    path.paint !== "fill" ||
    corners.length !== 4 ||
    corners[0][0] !== "M" ||
    corners.slice(1).some((segment) => segment[0] !== "L")
  )
    return [];
  const points = corners.map((segment) =>
    transformPoint(segment.slice(1), path.matrix),
  );
  const xs = new Set(points.map(([x]) => Math.round(x * 100))),
    ys = new Set(points.map(([, y]) => Math.round(y * 100)));
  if (xs.size !== 2 || ys.size !== 2) return [];
  const ink = union(points.map(([x, y]) => [x, y, x, y])),
    middle = (ink[1] + ink[3]) / 2;
  if (ink[3] - ink[1] > 1.5 || ink[2] - ink[0] < 6 * (ink[3] - ink[1]))
    return [];
  return [{ seqno: path.seqno, box: [ink[0], middle, ink[2], middle], ink }];
}
// A one-pixel image mask set as a rule (the fraction bars of some formula
// editors are images): shaped as a filled rule, in the form rules() gives.
export function imageRules(images = []) {
  return images.flatMap((image) => {
    const ink = image.kind !== "clipImageMask" && (image.visibleBox ?? image.bbox);
    if (!ink || ink[3] - ink[1] > 1.5 || ink[2] - ink[0] < 4 || ink[2] - ink[0] < 6 * (ink[3] - ink[1])) return [];
    const middle = (ink[1] + ink[3]) / 2;
    return [{ seqno: image.seqno, box: [ink[0], middle, ink[2], middle], ink }];
  });
}
// A stroke of one straight segment is a rule; so is each piece of a stroke
// drawn as a few level segments in one path (the bars of 5/w = 3/(w + 1)).
export function rules(paths) {
  return paths.flatMap((path) => {
    if (path.paint === "fill") return filledRule(path);
    const pairs = path.paint === "stroke" && path.segments.length % 2 === 0 ? path.segments.length / 2 : 0;
    if (
      !pairs ||
      pairs > 6 ||
      path.segments.some((segment, index) => segment[0] !== (index % 2 ? "L" : "M"))
    )
      return [];
    const pieces = Array.from({ length: pairs }, (_, k) =>
      path.segments.slice(2 * k, 2 * k + 2).map((segment) => transformPoint(segment.slice(1), path.matrix)),
    );
    if (pairs > 1 && pieces.some(([[, y1], [, y2]]) => Math.abs(y1 - y2) > 0.5)) return [];
    return pieces.map((points) => ({
      seqno: path.seqno,
      box: union(points.map(([x, y]) => [x, y, x, y])),
      ink: strokeInk(points, path),
    }));
  });
}
// A sign may be printed as its own text, in another size, left of its operand.
function detachedSign(part, blocks, lines, lower, digits, size) {
  const signs = blocks.filter((block) => {
    if (
      block.kind !== "text" ||
      block.owner ||
      block.lines.length !== 1 ||
      !/^[+−-]$/.test((part.text_overrides.get(block) ?? "").trim())
    )
      return false;
    const gap = digits[0] - block.box[2],
      baseline = lines[block.lines[0]].spans[0].origin[1];
    return (
      gap >= 0 &&
      gap <= size * 2 &&
      Math.abs(baseline - lower.origin[1]) <= size * 0.35
    );
  });
  return signs.length === 1 ? signs[0] : null;
}
export function columnArithmetic(page, lines, parts, paths, raw) {
  const excluded = new Set(),
    strokes = rules(paths);
  for (const part of parts) {
    const blocks = part.blocks.get(page) ?? [];
    const candidates = blocks.filter(
      (block) =>
        block.kind === "text" &&
        !block.owner &&
        block.lines.length === 1 &&
        numeric.test((part.text_overrides.get(block) ?? "").trim()),
    );
    for (const lower of candidates) {
      if (!blocks.includes(lower)) continue;
      let value = part.text_overrides.get(lower).trim();
      const line = lines[lower.lines[0]],
        size = Math.max(...line.spans.map((span) => span.size));
      const lowerDigits = (raw[lower.lines[0]] ?? []).filter((glyph) =>
        /^\d$/.test(glyph.c),
      );
      if (!lowerDigits.length) continue;
      const digitBox = union(lowerDigits.map((glyph) => glyph.bbox)),
        baseline = lowerDigits[0].origin[1];
      const sign = /^[+−-]/.test(value)
        ? null
        : detachedSign(part, blocks, lines, lowerDigits[0], digitBox, size);
      if (sign) value = part.text_overrides.get(sign).trim() + value;
      if (!/^[+−-]/.test(value)) continue;
      const uppers = candidates.filter((upper) => {
        if (
          upper === lower ||
          !blocks.includes(upper) ||
          !digitsOnly.test(part.text_overrides.get(upper).trim()) ||
          lower.box[1] - upper.box[3] < 0 ||
          lower.box[1] - upper.box[3] > size
        )
          return false;
        const digits = (raw[upper.lines[0]] ?? []).filter((glyph) =>
          /^\d$/.test(glyph.c),
        );
        if (!digits.length) return false;
        const count = Math.min(digits.length, lowerDigits.length);
        return digits
          .slice(-count)
          .every(
            (glyph, index) =>
              Math.abs(
                glyph.origin[0] - lowerDigits.slice(-count)[index].origin[0],
              ) <=
              size * 0.2,
          );
      });
      if (uppers.length !== 1) continue;
      const upper = uppers[0],
        operands = sign ? [upper, sign, lower] : [upper, lower],
        box = union(operands.map((block) => block.box));
      const bars = strokes.filter(
        (path) =>
          Math.abs(path.box[3] - path.box[1]) <= 1 &&
          // Logical glyph boxes can overhang the rule, so start at the baseline.
          path.box[1] > baseline &&
          path.box[1] - lower.box[3] <= size &&
          // The rule may run under the digits alone or under the sign as well.
          path.box[0] >= box[0] - size &&
          path.box[0] <= digitBox[0] + size * 0.5 &&
          Math.abs(path.box[2] - box[2]) <= size,
      );
      if (
        bars.length !== 1 ||
        blocks.some(
          (block) =>
            !operands.includes(block) &&
            ["text", "equation"].includes(block.kind) &&
            box[0] < centre(block.box)[0] &&
            centre(block.box)[0] < box[2] &&
            box[1] < centre(block.box)[1] &&
            centre(block.box)[1] < box[3],
        )
      )
        continue;
      const top = part.text_overrides.get(upper).replace(/\s+/g, "");
      const bottom = value.replace(/\s+/g, "").replaceAll("−", "-");
      const columns = Math.max(top.length, bottom.length - 1);
      const topRow = ["", ...Array(columns - top.length).fill(""), ...top].join(
        " & ",
      );
      const bottomRow = [
        bottom[0],
        ...Array(columns - bottom.length + 1).fill(""),
        ...bottom.slice(1),
      ].join(" & ");
      const latex =
        "\\begin{array}{r" +
        "c".repeat(columns) +
        "}" +
        topRow +
        "\\\\" +
        bottomRow +
        "\\\\\\hline\\end{array}";
      const ids = operands.flatMap((block) => block.lines);
      removeBlocks(part, blocks, operands);
      recordMath(
        part,
        page,
        union([box, bars[0].ink]),
        ids,
        top + "\n" + bottom,
        latex,
        line.spans[0].font,
        size,
        [ownedRule(bars[0])],
      );
      excluded.add(bars[0].seqno);
    }
  }
  return excluded;
}
// A fraction set in prose: the numerator merges into the line after it and the
// denominator into the line before it. The two halves may lie in different
// parts when the numerator line starts above the question's first line.
function proseFraction(parts, page, lines, path) {
  const bar = path.box;
  const above = [],
    below = [];
  for (const part of parts) {
    const blocks = part.blocks.get(page) ?? [];
    for (const block of blocks) {
      if (
        block.kind !== "text" ||
        block.owner ||
        block.lines.length !== 1 ||
        part.formulas.has(block) ||
        block.box[1] > bar[1] ||
        block.box[3] < bar[1]
      )
        continue;
      const spans = lines[block.lines[0]].spans;
      if (spans.length < 2) continue;
      const value = (part.text_overrides.get(block) ?? "").trim();
      for (const [number, neighbour] of [
        [spans[0], spans[1]],
        [spans.at(-1), spans.at(-2)],
      ]) {
        const digits = number.text.trim(),
          box = number.bbox;
        if (
          !/^\d+$/.test(digits) ||
          // Smaller digits, or full-size digits raised or lowered off the line.
          (number.size >= 0.85 * neighbour.size &&
            Math.abs(number.origin[1] - neighbour.origin[1]) <
              number.size * 0.3) ||
          box[0] < bar[0] - 1 ||
          box[0] >= box[2] ||
          box[2] > bar[2] + 1 ||
          Math.abs(centre(box)[0] - centre(bar)[0]) >= number.size * 0.25
        )
          continue;
        const y = number.origin[1];
        if (
          bar[1] - number.size < y &&
          y < bar[1] &&
          number === spans[0] &&
          value.startsWith(digits) &&
          /^(\s*[.,;:!?]|\s+\S.*)$/su.test(value.slice(digits.length))
        ) {
          const rest = value.slice(digits.length);
          above.push({
            part,
            blocks,
            block,
            number,
            digits,
            rest: /^\s*[.,;:!?]$/.test(rest) ? rest.trim() : rest,
          });
        }
        if (
          bar[3] < y &&
          y < bar[3] + number.size * 1.5 &&
          number === spans.at(-1) &&
          value.endsWith(digits) &&
          /\p{L}\s+$/u.test(value.slice(0, -digits.length))
        )
          below.push({
            part,
            block,
            number,
            digits,
            prefix: value.slice(0, -digits.length),
          });
      }
    }
  }
  if (above.length !== 1 || below.length !== 1) return false;
  const { part: tailPart, blocks: tailBlocks, block: tail, number: top } =
      above[0],
    { part, block: base, number: bottom, prefix } = below[0];
  const numerator = above[0].digits,
    denominator = below[0].digits,
    punctuation = above[0].rest;
  const fraction = numerator + "/" + denominator,
    area = union([top.bbox, bottom.bbox, bar]);
  base.box = union([base.box, tail.box]);
  base.lines.push(...tail.lines);
  removeBlocks(tailPart, tailBlocks, [tail]);
  part.text_overrides.set(base, prefix + fraction + punctuation);
  part.formulas.set(base, [
    {
      start: Array.from(prefix).length,
      end: Array.from(prefix + fraction).length,
      latex: "\\frac{" + numerator + "}{" + denominator + "}",
      box: area,
      font_family: top.font,
      font_size: top.size,
      source_paths: [ownedRule(path)],
    },
  ]);
  return true;
}
// Terms over and under a bar: decimals, powers and the four operators.
const superscripts = "⁰¹²³⁴⁵⁶⁷⁸⁹",
  fractionTerm =
    /^[+\-−]?\d+(?:\.\d+)?[⁰¹²³⁴-⁹]*(?:[+\-−×÷]\d+(?:\.\d+)?[⁰¹²³⁴-⁹]*)*$/u;
const latexPowers = (text) =>
  latexOperators(text).replace(
    /[⁰¹²³⁴-⁹]+/gu,
    (power) =>
      "^{" + Array.from(power, (digit) => superscripts.indexOf(digit)).join("") + "}",
  );
// A decimal point may be its own glyph, printed in the gap of a spaced number
// ("8 2" with "." above the space). Put it in the nearest gap, then drop spaces.
// A smaller digit block raised above the row's baseline is a power.
function rowValue(part, row, lines) {
  const span = (block) => lines[block.lines[0]].spans[0],
    size = Math.max(...row.map((block) => span(block).size)),
    baseline = Math.max(...row.map((block) => span(block).origin[1]));
  const texts = new Map(
    row.map((block) => {
      const text = part.text_overrides.get(block).trim(),
        { size: own, origin } = span(block);
      return [
        block,
        /^\d+$/.test(text) &&
        own < 0.85 * size &&
        origin[1] < baseline - own * 0.25
          ? Array.from(text, (digit) => superscripts[digit]).join("")
          : text,
      ];
    }),
  );
  const kept = [];
  for (const block of row) {
    const [x] = centre(block.box),
      host =
        texts.get(block) === "." &&
        row.find(
          (other) =>
            other !== block &&
            /\d\s+\d/.test(texts.get(other)) &&
            other.box[0] < x &&
            x < other.box[2],
        );
    if (!host) {
      kept.push(block);
      continue;
    }
    const text = Array.from(texts.get(host)),
      width = (host.box[2] - host.box[0]) / text.length;
    let best = -1;
    text.forEach((character, index) => {
      if (
        character === " " &&
        /\d/.test(text[index - 1] ?? "") &&
        /\d/.test(text[index + 1] ?? "") &&
        (best < 0 ||
          Math.abs(host.box[0] + (index + 0.5) * width - x) <
            Math.abs(host.box[0] + (best + 0.5) * width - x))
      )
        best = index;
    });
    if (best < 0) {
      kept.push(block);
      continue;
    }
    text[best] = ".";
    texts.set(host, text.join(""));
  }
  return kept
    .map((block) => texts.get(block))
    .join("")
    .replace(/\s+/g, "");
}
// A radical sign: "√", or an unread glyph of a maths extension font (where
// the in-house fonts keep their sized radicals) until glyph identity reads it.
const radicalSign = (glyph) => glyph.c === "√" || (glyph.c === "\uFFFD" && /extn/i.test(glyph.font ?? ""));
export function stackedNumericFractions(page, lines, parts, paths, raw = {}) {
  const excluded = new Set();
  // Straight stroked or filled rules; curved bars need the full drawing adapter.
  // A rule of a ruled grid (a table's row rule) is never a bar.
  const gridRule = gridRuleTest(paths.filter((path) => path.paint !== "endPath" && path.bbox).map((path) => path.bbox));
  const signs = Object.values(raw).flat().filter((glyph) => glyph?.bbox && radicalSign(glyph)),
    drawn = paths.filter((path) => path.bbox && (path.paint === "stroke" || path.paint === "fill"));
  for (const path of rules(paths)) {
    const box = path.box;
    if (gridRule(box)) continue;
    const width = box[2] - box[0],
      height = box[3] - box[1];
    if (width < 4 || height > 1.5 || width < 6 * Math.max(height, 0.1))
      continue;
    // A rule starting at a radical sign's top is its vinculum (the √3 of
    // (2 − √3)/(1 − 2√3)), not a fraction bar.
    if (signs.some((sign) => Math.abs(sign.bbox[2] - box[0]) <= 1.5 && sign.bbox[1] - 1 <= box[1] && box[1] <= sign.bbox[3] + 1))
      continue;
    if (proseFraction(parts, page, lines, path)) {
      excluded.add(path.seqno);
      continue;
    }
    for (const part of parts) {
      const blocks = part.blocks.get(page) ?? [];
      const rows = [[], []];
      // A letter over or under the bar (the d and y of d²y/dx², the x of
      // 27/x²) makes it no numeric fraction: reading only its digits would
      // print another value.
      let letters = false;
      for (const block of blocks) {
        if (block.kind !== "text" || block.owner || block.lines.length !== 1)
          continue;
        const value = (part.text_overrides.get(block) ?? "").trim();
        const span = lines[block.lines[0]].spans[0],
          baseline = span.origin[1],
          size = span.size,
          row =
            box[1] - size * 1.5 <= baseline && baseline < box[1]
              ? 0
              : box[3] < baseline && baseline <= box[3] + size * 1.5
                ? 1
                : -1;
        if (row < 0) continue;
        // Only text centred over the bar's span counts: the prose row beside
        // a fraction shares the denominator's band, and a letter beside a
        // fractional exponent (x^{2/3}) is not over it.
        if (
          centre(block.box)[0] < box[0] - 1 ||
          centre(block.box)[0] > box[2] + 1
        )
          continue;
        if (!/^[\d+\-−×÷().\s⁰¹²³⁴-⁹]+$/u.test(value)) {
          if (value && block.box[2] - block.box[0] <= box[2] - box[0] + size) letters = true;
          continue;
        }
        rows[row].push(block);
      }
      if (letters) continue;
      // Drawn ink among the parts (a radical drawn as strokes, another
      // radical's vinculum, a bracket) is structure no numeric fraction holds:
      // (5 + 6√5)/(6 + √5) read 5+65 over 6+5.
      const em = Math.max(11, ...rows.flat().map((block) => lines[block.lines[0]].spans[0].size));
      if (
        rows.flat().length &&
        drawn.some(
          ({ seqno, bbox }) =>
            seqno !== path.seqno &&
            bbox[0] >= box[0] - em * 0.3 &&
            bbox[2] <= box[2] + em * 0.3 &&
            bbox[1] >= box[1] - em * 1.5 &&
            bbox[3] <= box[3] + em * 1.5,
        )
      )
        continue;
      for (const row of rows) row.sort((a, b) => a.box[0] - b.box[0]);
      const values = rows.map((row) => rowValue(part, row, lines));
      if (!values.every((value) => /\d/.test(value) && fractionTerm.test(value)))
        continue;
      const consumed = rows.flat(),
        ids = consumed.flatMap((block) => block.lines);
      const size = Math.max(...ids.map((id) => lines[id].spans[0].size));
      const bounds = union([box, ...consumed.map((block) => block.box)]);
      removeBlocks(part, blocks, consumed);
      recordMath(
        part,
        page,
        bounds,
        ids,
        values.join("/"),
        "\\frac{" +
          latexPowers(values[0]) +
          "}{" +
          latexPowers(values[1]) +
          "}",
        "Arial",
        size,
        [ownedRule(path)],
      );
      excluded.add(path.seqno);
      break;
    }
  }
  return excluded;
}
// A case fraction (⅙π, ⅔u, ⁵⁄₂a): a small numerator over a short bar and a
// small denominator under it, set inside a prose row. The bar is a thin rule,
// painted as a path or as a one-pixel image mask; stacked digits without one
// (the mass and atomic numbers of ¹₁p) are no fraction. MuPDF ends one line at
// the numerator and starts the next at the denominator (or the reverse), so
// the row arrives as two blocks, and each half was read as a script or a
// digit of the prose ("t = 1" for t = ⅙π). Join the blocks with the fraction
// between them. A letter printed against the fraction is what it multiplies
// (\frac{1}{6}π); a formula that ended on the numerator continues through the
// fraction. Runs after inline notation, which cannot place a "/" with no glyph.
// Returns the bars it consumed.
const scriptDigit = (char) => {
  const index = Math.max(raised.indexOf(char), lowered.indexOf(char));
  return index < 0 ? char : "0123456789+-"[index];
};
const inkOf = (glyphs) => (glyphs ?? []).filter((glyph) => glyph.c.trim());
// Where line k of a block starts in its text, matching the text's characters
// to the lines' glyphs (spacing ignored, Unicode scripts read as digits); -1
// when they do not match.
function lineStart(value, block, raw, k) {
  const plain = (char) => scriptDigit(char).replace(/[–−]/, "-"),
    chars = (ids) => ids.flatMap((id) => inkOf(raw[id]).flatMap((glyph) => Array.from(glyph.c))),
    places = Array.from(value)
      .map((char, index) => [plain(char), index])
      .filter(([char]) => char.trim());
  if (places.map(([char]) => char).join("") !== chars(block.lines).map(plain).join("")) return -1;
  return places[chars(block.lines.slice(0, k)).length]?.[1] ?? -1;
}
const italicGlyph = (glyph) => isItalic(glyph) || /slant/i.test(glyph.font ?? "");
export function caseFractions(page, lines, parts, raw, paths, images, excluded) {
  const consumed = [];
  const bars = [
    ...rules(paths).map((rule) => ({ seqno: rule.seqno, box: rule.ink })),
    ...images
      .filter((image) => image.kind !== "clipImageMask" && image.bbox)
      .map((image) => ({ seqno: image.seqno, box: image.visibleBox ?? image.bbox })),
  ]
    .filter(
      ({ seqno, box }) =>
        !excluded.has(seqno) &&
        box[3] - box[1] <= 1.5 &&
        box[2] - box[0] >= 2 &&
        box[2] - box[0] <= 30,
    )
    .sort((a, b) => a.box[1] - b.box[1] || a.box[0] - b.box[0]);
  const textLines = (part) =>
    (part.blocks.get(page) ?? []).filter((block) => block.kind === "text" && !block.owner).flatMap((block) => block.lines);
  for (const bar of bars) {
    const [x0, top, x1, bottom] = bar.box,
      found = [[], []];
    let other = false;
    // The row's text size, for digits set as lines of their own.
    const across = (top + bottom) / 2,
      rowMain = Math.max(
        0,
        ...parts.flatMap(textLines).flatMap((id) => {
          const line = lines[id];
          if (!line || line.bbox[1] > across || line.bbox[3] < across) return [];
          const size = Math.max(...line.spans.map((span) => span.size));
          return line.bbox[2] >= x0 - size * 2 && line.bbox[0] <= x1 + size * 2 ? [size] : [];
        }),
      );
    for (const part of parts)
      for (const block of part.blocks.get(page) ?? []) {
        if (block.kind !== "text" || block.owner) continue;
        for (const id of block.lines) {
          const line = lines[id];
          if (!line) continue;
          const main = Math.max(rowMain, ...line.spans.map((span) => span.size));
          for (const glyph of inkOf(raw[id])) {
            const size = glyph.size,
              x = (glyph.bbox[0] + glyph.bbox[2]) / 2,
              y = glyph.origin[1];
            if (x < x0 - size * 0.15 || x > x1 + size * 0.15) continue;
            // The numerator stands on the bar; the denominator hangs below it.
            const zone =
              top - size * 0.7 <= y && y <= top + size * 0.1
                ? 0
                : bottom + size * 0.3 <= y && y <= bottom + size * 1.2
                  ? 1
                  : -1;
            if (zone < 0) continue;
            if (/^\d$/.test(glyph.c) && size < main * 0.85) found[zone].push({ part, block, id, glyph });
            // Other ink over the bar's own span (not a comma beside it) is not a case fraction.
            else if (x >= x0 && x <= x1) other = true;
          }
        }
      }
    if (other || !found[0].length || !found[1].length) continue;
    // Each half is one run of consecutive glyphs in one line.
    const halves = found.map((items) => {
      const { id } = items[0],
        ink = inkOf(raw[id]),
        indices = items.map((item) => ink.indexOf(item.glyph)).sort((a, b) => a - b);
      if (items.some((item) => item.id !== id) || indices.some((index, k) => index !== indices[0] + k))
        return null;
      const glyphs = indices.map((index) => ink[index]);
      return {
        ...items[0],
        ink,
        glyphs,
        first: indices[0],
        last: indices.at(-1),
        digits: glyphs.map((glyph) => glyph.c).join(""),
        centre: (glyphs[0].bbox[0] + glyphs.at(-1).bbox[2]) / 2,
        width: glyphs.at(-1).bbox[2] - glyphs[0].bbox[0],
      };
    });
    const [over, under] = halves;
    if (!over || !under || over.block === under.block) continue;
    const em = over.glyphs[0].size;
    if (
      Math.abs(over.centre - under.centre) > em * 0.3 ||
      Math.abs(over.centre - (x0 + x1) / 2) > em * 0.3 ||
      x1 - x0 > Math.max(over.width, under.width) + em * 0.6
    )
      continue;
    // The row reads left block, fraction, right block: one half ends its
    // block's text and the other starts the next block's.
    const ends = (half) => half.block.lines.at(-1) === half.id && half.last === half.ink.length - 1,
      starts = (half) => half.block.lines[0] === half.id && half.first === 0,
      alone = (half) => half.block.lines.length === 1 && ends(half) && starts(half),
      // A raised sign may lead a numerator set alone (e^{−½x}).
      signed = (half) =>
        half.block.lines.length === 1 && ends(half) && half.first === 1 &&
        /^[−–+-]$/.test(half.ink[0].c) && half.ink[0].size < rowMain * 0.85;
    if (alone(under) || (over.part !== under.part && !alone(over) && !signed(over))) continue;
    const { part } = under,
      text = part.text_overrides,
      blocks = part.blocks.get(page);
    // A numerator set as a line of its own, even one placed in the part
    // before (y = 4e^{½t}, x^{5/2}), is an exponent: it joins the line that
    // ends, in a full-size letter, just before the bar and below it. The
    // denominator starts the next block, or the next line of that line's block.
    let lone = null,
      split = -1,
      left,
      right;
    if (alone(over) || signed(over)) {
      const bases = [],
        from = Math.min(x0, over.ink[0].bbox[0]);
      for (const block of blocks) {
        if (block === over.block || block.kind !== "text" || block.owner) continue;
        block.lines.forEach((id, k) => {
          const glyph = inkOf(raw[id]).at(-1),
            size = glyph?.size ?? 0;
          if (
            !glyph ||
            !/^\p{L}$/u.test(glyph.c) ||
            size < rowMain * 0.85 ||
            from - glyph.bbox[2] < -size * 0.1 ||
            from - glyph.bbox[2] > size * 0.3 ||
            glyph.origin[1] - across < size * 0.4 ||
            glyph.origin[1] - across > size * 1.0
          )
            return;
          if (k === block.lines.length - 1 && block !== under.block && starts(under)) bases.push({ block, id });
          else if (block === under.block && block.lines[k + 1] === under.id && under.first === 0)
            bases.push({ block, id, inside: k + 1 });
        });
      }
      const loneText = (over.part.text_overrides.get(over.block) ?? "").trim();
      if (bases.length !== 1 || Array.from(loneText).length !== over.digits.length + over.first) continue;
      const [{ block, id, inside }] = bases;
      if (inside) {
        split = lineStart(text.get(block) ?? "", block, raw, inside);
        if (split < 0) continue;
      }
      lone = over.block;
      const ink = [...inkOf(raw[id]), ...over.ink];
      left = { ...over, block, id, ink, first: ink.length - over.glyphs.length, last: ink.length - 1 };
      right = under;
    } else if (ends(over) && starts(under)) [left, right] = [over, under];
    else if (ends(under) && starts(over)) [left, right] = [under, over];
    else continue;
    const overLeft = left.glyphs === over.glyphs,
      whole = Array.from(text.get(left.block) ?? ""),
      leftText =
        (split < 0 ? whole.join("") : whole.slice(0, split).join("")) +
        (lone ? (over.part.text_overrides.get(lone) ?? "").trim() : ""),
      rightText = split < 0 ? (text.get(right.block) ?? "") : whole.slice(split).join("");
    // The formulas of each side; a split block's are divided at the split.
    let leftSpans = part.formulas.get(left.block) ?? [],
      rightSpans = part.formulas.get(right.block) ?? [];
    if (split >= 0) {
      if (leftSpans.some((span) => span.start < split && span.end > split)) continue;
      rightSpans = leftSpans
        .filter((span) => span.start >= split)
        .map((span) => ({ ...span, start: span.start - split, end: span.end - split }));
      leftSpans = leftSpans.filter((span) => span.end <= split);
    }
    const trailing = Array.from(leftText.trimEnd()),
      leading = Array.from(rightText.trimStart()),
      lead = Array.from(rightText).length - leading.length;
    if (
      trailing.slice(-left.digits.length).map(scriptDigit).join("") !== left.digits ||
      leading.slice(0, right.digits.length).map(scriptDigit).join("") !== right.digits
    )
      continue;
    let prefix = trailing.slice(0, -left.digits.length).join("");
    const cut = trailing.length - left.digits.length;
    // A fraction in a script's place, wholly above the row's baseline
    // (y = x^{−2/3}), is the exponent of the letter before it, past a raised
    // sign. Otherwise it is read on the row.
    const rowSize = Math.max(...left.ink.map((glyph) => glyph.size)),
      row = left.ink.filter((glyph) => glyph.size >= rowSize * 0.85).map((glyph) => glyph.origin[1]).sort((a, b) => a - b),
      baseline = row[Math.floor(row.length / 2)];
    let power = null;
    if (overLeft && row.length && under.glyphs[0].origin[1] < baseline - rowSize * 0.15) {
      const chars = Array.from(prefix),
        signGlyph = left.ink[left.first - 1],
        sign = signGlyph && signGlyph.size < rowSize * 0.85 && /^[−–+-]$/.test(signGlyph.c) ? (signGlyph.c === "+" ? "+" : "-") : "",
        base = left.ink[left.first - 1 - (sign ? 1 : 0)],
        word = left.ink[left.first - 2 - (sign ? 1 : 0)],
        at = chars.length - 1 - (sign ? 1 : 0);
      if (
        base &&
        /^\p{L}$/u.test(base.c) &&
        base.size >= rowSize * 0.85 &&
        chars[at] === base.c &&
        (!sign || /^[⁻⁺−–+-]$/.test(chars.at(-1))) &&
        !(word && /^\p{L}$/u.test(word.c) && base.bbox[0] - word.bbox[2] < rowSize * 0.15) &&
        !leftSpans.some((span) => span.end > at && span.start < cut)
      )
        power = {
          start: at,
          latex: (/[A-Za-z]/.test(base.c) && !italicGlyph(base) ? "\\mathrm{" + base.c + "}" : base.c) + "^{" + sign,
          box: base.bbox,
          raised: true,
        };
    }
    // A fraction hanging from the baseline against a letter that starts a
    // word is its subscript: a quantity's symbol (the half-life t½), italic
    // whatever its font's name says.
    if (overLeft && !lone && !power && row.length && top >= baseline - rowSize * 0.1) {
      const base = left.ink[left.first - 1],
        word = left.ink[left.first - 2],
        at = Array.from(prefix).length - 1;
      if (
        base &&
        /^\p{L}$/u.test(base.c) &&
        base.size >= rowSize * 0.85 &&
        over.glyphs[0].bbox[0] - base.bbox[2] < rowSize * 0.25 &&
        Array.from(prefix)[at] === base.c &&
        !(word && /^\p{L}$/u.test(word.c) && base.bbox[0] - word.bbox[2] < rowSize * 0.15) &&
        !leftSpans.some((span) => span.end > at && span.start < cut)
      )
        power = { start: at, latex: base.c + "_{", box: base.bbox };
    }
    if (lone && !power?.raised) continue;
    // A word gap before the fraction that the text lost ("is" then the
    // denominator); a sign or relation keeps the text's own spacing.
    const before = left.ink[left.first - 1],
      start = Math.min(x0, over.glyphs[0].bbox[0], under.glyphs[0].bbox[0]),
      end = Math.max(x1, over.glyphs.at(-1).bbox[2], under.glyphs.at(-1).bbox[2]);
    if (!power && before && /[\p{L}\p{N}]$/u.test(prefix) && start - before.bbox[2] > before.size * 0.15) prefix += " ";
    // A letter against the fraction, and not starting a word, is its variable.
    const next = right.ink[right.last + 1],
      after = right.ink[right.last + 2],
      letter =
        !power &&
        next &&
        Array.from(next.c).length === 1 &&
        /\p{L}/u.test(next.c) &&
        // Full size, not another script.
        next.size >= em * 1.1 &&
        next.bbox[0] - end <= em * 0.35 &&
        leading[right.digits.length] === next.c &&
        (!after || !/\p{L}/u.test(after.c) || after.bbox[0] - next.bbox[2] > next.size * 0.12) &&
        // A letter carrying a script, in its line or set as a line of its
        // own (⅜x^{5/2}), is not split from it.
        !Object.values(raw).some((glyphs) =>
          (glyphs ?? []).some(
            (glyph) =>
              glyph.c.trim() &&
              glyph.size < next.size * 0.85 &&
              glyph.bbox[0] - next.bbox[2] > -next.size * 0.1 &&
              glyph.bbox[0] - next.bbox[2] < next.size * 0.25 &&
              Math.abs(glyph.origin[1] - next.origin[1]) >= next.size * 0.15 &&
              Math.abs(glyph.origin[1] - next.origin[1]) <= next.size * 0.75,
          ),
        )
          ? next.c
          : "";
    // An exponent goes on past the denominator in raised small glyphs
    // (e^{½t}); a smaller glyph set lower against the last is its subscript
    // (e^{−½x_n}).
    const more = [];
    if (power?.raised)
      for (let k = right.last + 1; k < right.ink.length; k++) {
        const glyph = right.ink[k],
          previous = right.ink[k - 1],
          char = leading[right.digits.length + more.length] ?? "",
          lower =
            more.length > 0 &&
            glyph.size < previous.size * 0.85 &&
            glyph.origin[1] - previous.origin[1] >= previous.size * 0.15;
        if (
          glyph.size >= rowSize * 0.85 ||
          baseline - glyph.origin[1] < rowSize * 0.15 ||
          glyph.bbox[0] - previous.bbox[2] > glyph.size * 0.25 ||
          !/^[\p{L}\d]$/u.test(glyph.c) ||
          (scriptDigit(char) !== glyph.c && char.normalize("NFKC") !== glyph.c)
        )
          break;
        more.push({ glyph, lower });
      }
    const moreLatex = more
        .map(({ glyph, lower }, k) =>
          (lower && !more[k - 1]?.lower ? "_{" : "") + runLatex([glyph]) + (lower && !more[k + 1]?.lower ? "}" : ""))
        .join(""),
      bound = letter || leading.slice(right.digits.length, right.digits.length + more.length).join(""),
      // A space the text has and the page has not, before punctuation.
      tight =
        !bound &&
        /^\s/.test(leading.slice(right.digits.length).join("")) &&
        next &&
        /^[^\p{L}\p{N}]$/u.test(next.c) &&
        next.bbox[0] - end < next.size * 0.15
          ? leading.slice(right.digits.length).join("").match(/^\s+/)[0].length
          : 0;
    const kept = leading.slice(right.digits.length + bound.length + tight).join(""),
      restFrom = lead + right.digits.length + bound.length + tight,
      // The word gap after a bound letter, when the text lost it ("πis").
      gap =
        letter && after && /^\S/.test(kept) && /\p{L}/u.test(after.c) && after.bbox[0] - next.bbox[2] > next.size * 0.15
          ? " "
          : "",
      rest = gap + kept;
    const fraction = over.digits + "/" + under.digits,
      frac = "\\frac{" + over.digits + "}{" + under.digits + "}",
      latex = power
        ? power.latex + frac + moreLatex + "}"
        : frac + (letter && /[A-Za-z]/.test(letter) && !italicGlyph(next) ? "\\mathrm{" + letter + "}" : letter),
      head = power ? power.start : Array.from(prefix).length,
      tail = Array.from(prefix + fraction + bound).length,
      // Where the right block's remaining text, and its formulas, move to.
      shift = Array.from(prefix + fraction + bound + gap).length - restFrom,
      area = union([bar.box, ...over.glyphs.map((glyph) => glyph.bbox), ...under.glyphs.map((glyph) => glyph.bbox),
        ...(letter ? [next.bbox] : []), ...(power ? [power.box] : []), ...more.map(({ glyph }) => glyph.bbox)]);
    const formulas = [];
    let carried = null;
    for (const span of leftSpans) {
      if (span.end <= cut) formulas.push(span);
      else if (!power && span.start < cut && span.end === trailing.length && span.latex.endsWith(left.digits) && overLeft && !lone)
        carried = span;
    }
    const own = { seqno: bar.seqno, role: "rule", box: bar.box };
    formulas.push(
      carried
        ? {
            ...carried,
            end: tail,
            latex: greekLatex(carried.latex.slice(0, -left.digits.length) + latex),
            box: union([carried.box, area]),
            source_paths: [...(carried.source_paths ?? []), own],
          }
        : {
            start: head,
            end: tail,
            latex: greekLatex(latex),
            box: area,
            font_family: over.glyphs[0].font,
            font_size: em,
            bounds_evidence: "glyph_boxes",
            source_paths: [own],
          },
    );
    for (const span of rightSpans)
      if (span.start >= restFrom) formulas.push({ ...span, start: span.start + shift, end: span.end + shift });
    text.set(left.block, prefix + fraction + bound + rest);
    part.formulas.set(left.block, formulas.sort((a, b) => a.start - b.start));
    const at = left.block.lines.indexOf(left.id) + 1;
    left.block.lines =
      split < 0
        ? [...left.block.lines, ...(lone ? lone.lines : []), ...right.block.lines]
        : [...left.block.lines.slice(0, at), ...lone.lines, ...left.block.lines.slice(at)];
    left.block.box = union([left.block.box, right.block.box, bar.box, ...(lone ? [lone.box] : [])]);
    const removed = [...(split < 0 ? [[part, right.block]] : []), ...(lone ? [[over.part, lone]] : [])];
    for (const [owner, block] of removed) {
      const list = owner.blocks.get(page);
      list.splice(list.indexOf(block), 1);
      owner.text_overrides.delete(block);
      owner.formulas.delete(block);
    }
    excluded.add(bar.seqno);
    consumed.push(bar.seqno);
  }
  return consumed;
}
export function splitArithmetic(page, lines, parts, raw) {
  for (const part of parts) {
    const blocks = part.blocks.get(page) ?? [],
      rows = new Map();
    for (const block of blocks) {
      if (block.kind !== "text" || block.owner || block.lines.length !== 1)
        continue;
      const line = lines[block.lines[0]],
        value = (part.text_overrides.get(block) ?? "").trim();
      if (value !== normalize(line) || !/^[\d+\-−×÷\s]+$/.test(value)) continue;
      const baseline = Math.round(line.spans[0].origin[1] * 10) / 10;
      if (
        !line.spans.every(
          (span) => Math.round(span.origin[1] * 10) / 10 === baseline,
        )
      )
        continue;
      if (!rows.has(baseline)) rows.set(baseline, []);
      rows.get(baseline).push(block);
    }
    for (const row of rows.values()) {
      if (row.length < 3) continue;
      const bounds = union(row.map((block) => block.box));
      if (
        blocks.some(
          (block) =>
            ["text", "equation"].includes(block.kind) &&
            !row.includes(block) &&
            bounds[0] < centre(block.box)[0] &&
            centre(block.box)[0] < bounds[2] &&
            bounds[1] < centre(block.box)[1] &&
            centre(block.box)[1] < bounds[3],
        )
      )
        continue;
      const spans = row
        .flatMap((block) => {
          const line = lines[block.lines[0]],
            anchors = raw[block.lines[0]];
          return anchors?.length
            ? anchors
                .filter((g) => g.c.trim())
                .map((g) => ({
                  text: g.c,
                  decoded_text: g.c,
                  bbox: g.bbox,
                  origin: g.origin,
                  font: line.spans[0].font,
                  size: line.spans[0].size,
                }))
            : line.spans.filter((span) => span.text.trim());
        })
        .sort((a, b) => a.origin[0] - b.origin[0]);
      const size = Math.max(...spans.map((span) => span.size));
      if (
        spans
          .slice(1)
          .some(
            (span, index) => span.bbox[0] - spans[index].bbox[2] > size * 0.6,
          )
      )
        continue;
      const text = spans
        .map((span) => normalize({ spans: [span] }))
        .join("")
        .replaceAll("-", "−");
      if (!/^[+−]?\d+(?:[+−×÷][+−]?\d+)+$/.test(text) || !/[×÷]/.test(text))
        continue;
      const ids = row.map((block) => block.lines[0]);
      removeBlocks(part, blocks, row);
      recordMath(
        part,
        page,
        bounds,
        ids,
        text,
        latexOperators(text),
        spans[0].font,
        size,
      );
    }
  }
}

// An equation editor sets each run of an inline formula as a text object of
// its own ("2", "tan", "x", "=", "( )x"), so the text route holds one block
// per run. Blocks of one row (one baseline and size) that touch, under half
// an em apart and none overlapping another, are one line of text when one of
// them is maths alone (no word of three letters but a function name). Their
// formulas move with their text. A run whose glyphs interleave, "( )" drawn
// round the x of f(x), is set in glyph order after its variables are read
// (inlineRowOrder), since they are matched to the text in source order.
const proseRun = (text) => /[A-Za-z]{3}/.test(text.replace(new RegExp(mathFunctions.join("|"), "g"), ""));
const pendingOrder = new WeakMap();
function rowOf(block, lines) {
  const spans = block.lines.flatMap((id) => lines[id]?.spans ?? []).filter((span) => (span.decoded_text ?? span.text).trim());
  if (!spans.length) return null;
  const main = spans.reduce((a, b) => (a.size >= b.size ? a : b)), size = main.size, baseline = main.origin[1];
  // Every run on that row: full-size runs on its baseline, scripts beside them.
  if (spans.some((span) => span.origin[1] < baseline - 0.9 * size || span.origin[1] > baseline + 0.5 * size)) return null;
  return { size, baseline };
}
// The source text of interleaved runs (blocks whose spans overlap, or a
// block whose glyphs step back) and the same in glyph order, with where each
// source character goes and its glyph. The ink of each block's lines, in
// turn, is its text, character for character (a script digit written in
// Unicode stands for its glyph), in Latin or Greek letters, digits and signs.
// Only full-size glyphs side by side change places (an x drawn after the ")"
// it sits before); small scripts stacked over each other (a nuclide's) and
// glyphs drawn over each other keep their order.
const plainChar = (c) => {
  const index = Math.max(raised.indexOf(c), lowered.indexOf(c));
  return index < 0 ? c.replace(/[–−]/, "-") : "0123456789+-"[index];
};
function glyphOrder(members, raw, text) {
  const ink = [], chars = [];
  for (const block of members) {
    const value = text.get(block).trim(), glyphs = block.lines.flatMap((id) => (raw[id] ?? []).filter((g) => g.c.trim()));
    const visible = Array.from(value).filter((c) => c.trim());
    if (glyphs.length !== visible.length ||
        glyphs.some((g, k) => Array.from(g.c).length !== 1 || plainChar(g.c) !== plainChar(visible[k]) ||
          !/^[\p{Script=Latin}\p{Script=Greek}\p{N}\p{P}\p{S}]$/u.test(g.c))) return null;
    if (chars.length) chars.push([" ", null]);
    let k = 0;
    for (const c of Array.from(value)) chars.push([c, c.trim() ? glyphs[k++] : null]);
    ink.push(...glyphs);
  }
  const order = [...ink].sort((a, b) => a.origin[0] - b.origin[0]);
  if (order.every((g, i) => g === ink[i])) return null;
  const em = Math.max(...ink.map((g) => g.size)), at = new Map(), shown = new Map(chars.filter(([, g]) => g).map(([c, g]) => [g, c]));
  const rank = new Map(order.map((g, i) => [g, i])), width = (g) => g.bbox[2] - g.bbox[0];
  for (const [i, a] of ink.entries())
    for (const b of ink.slice(i + 1))
      if (rank.get(a) > rank.get(b) && (Math.min(a.size, b.size) < 0.85 * em ||
          Math.min(a.bbox[2], b.bbox[2]) - Math.max(a.bbox[0], b.bbox[0]) > 0.5 * Math.min(width(a), width(b)))) return null;
  let target = "";
  for (const [i, g] of order.entries()) {
    const gap = i ? g.bbox[0] - order[i - 1].bbox[2] : 0;
    if (i && gap >= 0.1 * em && !/[([]/.test(order[i - 1].c) && !/[)\],.′]/.test(g.c) && g.size >= 0.85 * em &&
        !(g.c === "(" && /\p{L}/u.test(order[i - 1].c) && gap < 0.25 * em)) target += " ";
    at.set(g, Array.from(target).length);
    target += shown.get(g);
  }
  return {
    source: chars.map(([c]) => c).join(""),
    text: target,
    map: chars.map(([, g]) => (g ? at.get(g) : -1)),
    glyphs: chars.map(([, g]) => g),
  };
}
export function inlineRows(page, lines, parts, raw) {
  for (const part of parts) {
    const blocks = part.blocks.get(page) ?? [], text = part.text_overrides;
    const rows = new Map();
    for (const block of blocks) {
      if (block.kind !== "text" || block.owner || !text.get(block)?.trim()) continue;
      const row = rowOf(block, lines);
      if (row) rows.set(block, row);
    }
    const same = (a, b) => a.choice === b.choice && Math.abs(rows.get(a).baseline - rows.get(b).baseline) <= 0.15 * rows.get(a).size &&
      Math.min(rows.get(a).size, rows.get(b).size) >= 0.85 * Math.max(rows.get(a).size, rows.get(b).size);
    // Groups: blocks of one row whose spans overlap, read as one run.
    const groups = [];
    for (const block of [...rows.keys()].sort((a, b) => a.box[0] - b.box[0])) {
      const em = rows.get(block).size;
      const group = groups.find((g) => g.members.some((m) => same(m, block) &&
        m.box[0] < block.box[2] - 0.05 * em && block.box[0] < m.box[2] - 0.05 * em));
      if (group) {
        group.members.push(block);
        group.box = union([group.box, block.box]);
      } else groups.push({ members: [block], box: block.box, row: rows.get(block) });
    }
    const consumed = new Set(), used = new Set();
    const textOf = (g) => g.members.map((m) => text.get(m).trim()).join(" ");
    const maths = (g) => !proseRun(textOf(g)) && Array.from(textOf(g)).length <= 6;
    for (const first of [...groups].sort((a, b) => a.box[0] - b.box[0])) {
      if (used.has(first)) continue;
      const { size, baseline } = first.row, chain = [first];
      const sameRow = (g) => same(g.members[0], first.members[0]);
      // A smaller run raised or lowered in the gap (the ⁻¹ of f⁻¹(x)) is a
      // script there, kept when it can be written in Unicode.
      // Digits stacked over each other (a case fraction's, x^{3/2}) are not.
      const script = (g, edge, next) => g.members.length === 1 && !used.has(g) && !chain.includes(g) &&
        g.row.size < 0.85 * size && g.row.size >= 0.55 * size &&
        Math.abs(g.row.baseline - baseline) >= 0.12 * size && Math.abs(g.row.baseline - baseline) <= 0.9 * size &&
        g.box[0] >= edge - 0.15 * size && g.box[0] - edge < 0.25 * size && g.box[2] <= next.box[0] + 0.15 * size &&
        /^[0-9+\-−–]+$/.test(textOf(g)) &&
        !groups.some((h) => h !== g && h.row.size < 0.85 * size && h.box[0] < g.box[2] && g.box[0] < h.box[2] &&
          Math.abs(h.row.baseline - g.row.baseline) > 0.2 * size);
      for (let last = first; ; ) {
        const next = groups.filter((g) => !used.has(g) && !chain.includes(g) && sameRow(g) && g.box[0] >= last.box[2] - 0.05 * size)
          .sort((a, b) => a.box[0] - b.box[0])[0];
        const between = [];
        let edge = last.box[2];
        for (let found; next && (found = groups.find((g) => !between.includes(g) && script(g, edge, next))); edge = found.box[2])
          between.push(found);
        if (!next || next.box[0] - edge >= 0.5 * size) break;
        chain.push(...between, next);
        last = next;
      }
      const whole = chain.map(textOf).join(" ");
      // Labels side by side (C, B) are no formula: it holds an operator, a
      // bracket or prose.
      // A block alone whose glyphs step back round a bracket (")x²⁰" of
      // (1 + 2x)²⁰, the x drawn after its bracket) is still set in order.
      const orders = chain.map((g) => g.row.size < 0.85 * size ||
        (g.members.length > 1 && g.members.some((m) => (part.formulas.get(m) ?? []).length)) ? null : glyphOrder(g.members, raw, text));
      if (chain.length < 2 ? !orders[0] || !/[()]/.test(whole)
        : !chain.some(maths) || !(/[=+\-−–×÷<>≤≥⩽⩾()]/.test(whole) || proseRun(whole))) continue;
      // A group read out of order whose runs cannot be put in order stops it.
      if (chain.some((g, i) => g.members.length > 1 && !orders[i])) continue;
      let joined = "";
      const formulas = [], pending = [];
      for (const [i, group] of chain.entries()) {
        if (group.row.size < 0.85 * size) {
          const set = group.row.baseline < baseline ? raised : lowered;
          joined += Array.from(textOf(group).replace(/[–−]/g, "-"), (c) => set["0123456789+-".indexOf(c)]).join("");
          continue;
        }
        const [block] = group.members, own = group.members.length === 1 ? part.formulas.get(block) ?? [] : [];
        const stored = text.get(block), value = orders[i]?.source ?? stored.trim();
        const lead = Array.from(stored).length - Array.from(stored.trimStart()).length, previous = chain[i - 1];
        // A word gap, but none inside brackets or before a function's
        // argument (f(x), f⁻¹(x), not "f (x)").
        if (i && group.box[0] - previous.box[2] >= 0.1 * size && !/[([]$/.test(joined) && !/^[)\],.′]/.test(value) &&
            !(value.startsWith("(") && (previous.row.size < 0.85 * size || (maths(previous) && /[\p{L}\d)′]$/u.test(joined))))) joined += " ";
        const offset = Array.from(joined).length;
        for (const span of own) formulas.push({ ...span, start: span.start - lead + offset, end: span.end - lead + offset });
        if (orders[i]) pending.push({ start: offset, length: Array.from(value).length, ...orders[i] });
        joined += value;
      }
      const head = chain[0].members[0], all = chain.flatMap((g) => g.members);
      text.set(head, joined);
      if (formulas.length) part.formulas.set(head, formulas);
      if (pending.length) pendingOrder.set(head, pending);
      head.lines = all.flatMap((b) => b.lines);
      head.box = union(all.map((b) => b.box));
      for (const block of all.slice(1)) consumed.add(block);
      for (const g of chain) used.add(g);
    }
    if (consumed.size) removeBlocks(part, blocks, [...consumed]);
  }
}
// After inline variables: interleaved runs of joined rows in glyph order,
// with the spans inside them; a span across a run's edge keeps it as it was.
// A span the order splits (x^{20} read from ")x²⁰", whose script is the
// bracket's) is dropped; a lone italic letter in it stays a variable.
export function inlineRowOrder(page, parts) {
  for (const part of parts)
    for (const block of part.blocks.get(page) ?? []) {
      const orders = pendingOrder.get(block);
      if (!orders) continue;
      pendingOrder.delete(block);
      let chars = Array.from(part.text_overrides.get(block) ?? ""), spans = [...(part.formulas.get(block) ?? [])];
      for (const { start, length, text, map, glyphs } of [...orders].sort((a, b) => b.start - a.start)) {
        const end = start + length, target = Array.from(text);
        if (spans.some((span) => span.start < end && span.end > start && (span.start < start || span.end > end))) continue;
        const grown = target.length - length;
        spans = spans.flatMap((span) => {
          if (span.start >= end) return [{ ...span, start: span.start + grown, end: span.end + grown }];
          if (span.end <= start) return [span];
          const inside = new Set(map.slice(span.start - start, span.end - start).filter((at) => at >= 0));
          const from = Math.min(...inside), to = Math.max(...inside);
          if (target.slice(from, to + 1).every((c, k) => inside.has(from + k) || !c.trim()))
            return [{ ...span, start: start + from, end: start + to + 1 }];
          return glyphs.slice(span.start - start, span.end - start).flatMap((g, k) => {
            const at = map[span.start - start + k];
            return g && /^[A-Za-z]$/.test(g.c) && isItalic(g) && !/\p{L}/u.test(target[at - 1] ?? "") && !/\p{L}/u.test(target[at + 1] ?? "")
              ? [{ start: start + at, end: start + at + 1, latex: g.c, box: g.bbox, font_family: g.font, font_size: g.size, bounds_evidence: "glyph_boxes" }]
              : [];
          });
        });
        chars = [...chars.slice(0, start), ...target, ...chars.slice(end)];
      }
      part.text_overrides.set(block, chars.join(""));
      if (spans.length) part.formulas.set(block, spans.sort((a, b) => a.start - b.start));
      else part.formulas.delete(block);
    }
}
