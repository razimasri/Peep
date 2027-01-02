// Written hierarchy and text/response blocks ported from written_layout.py,
// layout_common.py and pdf_structure.content_lines at 1ba451e.
import { readingText } from "./cover-text.js";
import { edgeBand } from "./glyph-review.js";
import { centre, union, within } from "./geometry.js";
import { fractionLatex, overlapsBar } from "./fractions.js";
import { isRootSign, rootLatex, rootOpening } from "./roots.js";
import { displayRows } from "./written-display.js";
import { answerUnit } from "./quantities.js";
import { functionLatex, mathFunctions } from "./scripts.js";
import { isItalic } from "./text-styles.js";
import { choiceText } from "./choice-layout.js";
const questionPattern = /^([1-9]\d?)(?=\s|\(|$)/;
// A heading that names the question in words, alone on its line:
// "Question 1" (General Paper) or "もんだい　1" (Japanese).
// Left edge of the standard text block, where question numbers stand.
const textEdge = 49.6;
const labelledQuestionPattern = /^(?:Question|もんだい)\s*([1-9]\d?)$/u;
// The same in a second reading (`named`): "Pregunta 1" (0502), "Task 1" (9626
// practicals), and a number with its part, "Question 1(a)" (0500 from 2027).
const namedQuestionPattern = /^(?:Question|Pregunta|Task)\s*([1-9]\d?)(?=$|\s*\([a-z]\)$)/u;
const spanishInstruction = /^(?:responda|conteste|escriba|elija)\b/i;
const spanishSection = /^(sección\s+[A-Z])\s*[:.\u2013\u2014-]\s*(\p{L}.*)$/iu;
// A question labelled by its section's letter: "A1." under "SECTION A" or
// "Option A — …", numbered afresh in each section (IB to 2015). Read only for a
// board that asks for it (letteredQuestions).
const letteredQuestionPattern = /^([A-Z])([1-9]\d?)\.(?=\s|$)/;
// The end of a wrapped range at the margin ("… read through questions" / "16 to 18.")
// names questions; it opens none.
const wrappedRange = /^[1-9]\d?\s*(?:to|and|[\u2013-])\s*[1-9]\d?\s*[.:]?$/;
// One letter, a Roman numeral or a number: "(bpm)" or "(cm)" beside a graph is not a part,
// nor is the start of a range of parts: "(a)～(e)のことばは…", "(a)–(e) refer to…".
const partPattern = /^\s*\(([a-z]|[ivx]{2,4}|\d{1,2})\)(?!\s*[~～〜\u2013\u2014-]\s*\()\s*/;
const joinedReference = /^\s*\([a-z]\)\s*(?:,|and|or)\s*\([a-z]\)/;
const roman = new Set([
  "i",
  "ii",
  "iii",
  "iv",
  "v",
  "vi",
  "vii",
  "viii",
  "ix",
  "x",
]);
// A centred "Section A" heading, with or without a title: "Section B: Roman Epic".
// Older papers number them in words: "SECTION ONE: ALEXANDER THE GREAT".
const sectionPattern = /^section\s+(one|two|three|four|five|six|[A-Z1-9])\b\s*[:.\u2013\u2014-]?\s*(.*)$/i;
// Other names Cambridge gives a section, always with its title after a colon
// or dash: "Depth Study 2: The History of the USA, 1945–1990".
const studyPattern = /^((?:depth study|option|topic|theme)\s+(?:[A-Z]|[1-9]\d?))\s*[:\u2013\u2014]\s*(\p{L}.*)$/iu;
// A line at the number edge naming the questions that follow: "Questions 1–4",
// "Exercise 2  Questions 6–10", "Questions 5 and 6".
const groupPattern = /^(\p{Lu}[^.?!]{0,40}?[\s,:\u2013-]+)?Questions?\s+([1-9]\d?)(?:\s*(?:and|to|&|[\u2013\u2014-])\s*([1-9]\d?))?\s*[.:]?$/u;
const sectionInstruction = /^(?:answer|attempt|choose|you (?:must|should)|candidates)\b/i;
// EITHER/OR in the question margin join optional questions; they are not content.
const connectorPattern = /^(EITHER|OR)(?=\s|$)\s*/;
// The two alternatives of one question (0606, 9231: "Answer only one of the
// following two alternatives."), each headed by a word alone on its line, are
// its divisions. The mark schemes label them 11E(i) and 11O(i).
const alternatives = { EITHER: { number: 1, path: "part-e" }, OR: { number: 2, path: "part-o" } };
// "[Total: 8]", "[Total: 25 marks]", Swahili "[Jumla: 8]", Japanese "[合計点: 5]", Chinese "[总分：5]" (its space may be
// unmapped: "[总分:�20]"), "[总 5 分]" or with the content and language marks
// that make it up: "[总分：15 + 5 = 20]".
const markPattern = /\[\s*(?:((?:Total|Jumla|合計点|[总總]分)\s*[:：]|[总總](?=\s*\d{1,2}\s*分))[\s\ufffd]*(?:\d{1,2}(?:\s*\+\s*\d{1,2})+\s*=\s*)?)?(\d{1,2})\s*(?:(?<=[总總]\s*\d{1,2}\s*)分|(?<=Total\s*:\s*\d{1,2}\s*)marks?)?\s*\]\s*$/i;
// The same at the start of a line on a right-to-left page: "[1] ......", "[المجموع: 5]".
const leadingMarkPattern = /^\s*\[\s*(?:(Total|المجموع)\s*[:：]\s*)?(\d{1,2})\s*\]/i;
const drawnTotalPattern = /^\s*\[\s*(\d{1,2})\s*[:：][^\]\d]*\]/;
// A Latin part label set in a right-to-left run keeps its logical brackets in
// mirrored places: ")a(" is part (a).
const mirroredLabel = /^(\s*)\)([a-z]|[ivx]{2,4}|\d{1,2})\(/;
// A bold label whose brackets are runs apart from its letter: "(a (" is part (a).
const splitLabel = /^(\s*)\(([a-z]|[ivx]{2,4})(?:\s*\(|\s+\))\s*/;
const readLabel = (text) => text.replace(mirroredLabel, "$1($2)").replace(splitLabel, "$1($2) ");
// Right-to-left papers without question numbers (0508 Paper 2: one composition
// from each section's lettered choices): the section heading, and the "or"
// between two choices, each alone on its line.
const mirroredSection = /^(القسم\s+[1-9])$/;
const mirroredConnector = /^أو\s*:?$/;
const dotsPattern = /(?:[.\u2026]\s*){5,}/g;
const examiner = /\bFor\s+Examiner['’′]s\s+Use\b\s*:?/i;
const copyright =
  /^(?:Copyright\s+Acknowledg(?:e)?ments\s*:?$|Permission to reproduce items\b|To avoid the issue of disclosure\b|Every reasonable effort has been made (?:to trace|by the publisher)\b|(?:University of )?Cambridge International Examinations is part of\b)/i;
const pageLimit = 788;
const compact = (text) => text.replace(/\s+/g, "");
const normalize = (line) => readingText(line).trim();

export function contentLines(lines) {
  return Object.fromEntries(
    Object.entries(lines).flatMap(([key, line]) => {
      const spans = line.spans.filter((span) => !span.pagination);
      if (!spans.some((span) => span.text.trim())) return [];
      return [
        [
          key,
          spans.length === line.spans.length
            ? line
            : {
                ...line,
                spans,
                text: spans
                  .map((span) => span.text)
                  .join("")
                  .trim(),
                bbox: union(spans.map((span) => span.bbox)),
              },
        ],
      ];
    }),
  );
}
// A stacked fraction: a short numerator and denominator centred over each other
// beside a text row whose baseline runs between them. Replace the pair with one
// line on that row, so it reads in place and belongs to the row's part.
const subscriptDigits = "₀₁₂₃₄₅₆₇₈₉";
const mainSpan = (line) => line.spans.reduce((a, b) => (b.size > a.size ? b : a));
// An upright function name in a part is its operator, as in display rows
// (\sin ^{6}x, \cos x); an italic one is letters.
const functionWord = new RegExp("(?<![A-Za-z])(?:" + mathFunctions.join("|") + ")(?![A-Za-z])", "g");
// A radical sign with no drawn bar (radicals.js draws the others) covers only
// the digits set right after it at full size: 7√3 is 7\sqrt{3}.
// A drawn radical covers the glyphs it marks (radicals.js): the 5 of 6√5,
// the d of √d. Its root is \sqrt{…} over them; one whose radicand cannot be
// told from the spans leaves the part unread.
function fractionPiece(line, glyphs = []) {
  const base = mainSpan(line), ink = glyphs.filter((g) => g.c.trim());
  const signs = ink.flatMap((g, i) => {
    if (!isRootSign(g.c) || !ink[i + 1]?.radical) return [];
    let end = i + 1;
    while (ink[end]?.radical) end++;
    return [end - i - 1];
  });
  // (An index standing before its sign, ⁶√x, is read by the row alone.)
  if (ink.some((g) => g.rootIndex)) return ["", ""];
  let text = "", latex = "", sign = null, under = 0;
  for (const span of line.spans) {
    const value = (span.decoded_text ?? span.text).trim();
    let tex = value.replace(/[−–]/g, "-");
    if (!value) continue;
    if (span.drawn && isRootSign(value)) {
      if (under || !signs.length) return ["", ""];
      under = signs.shift();
      text += value;
      latex += rootOpening(value);
      continue;
    }
    if (under) {
      const chars = Array.from(tex.replace(/\s/g, ""));
      const plain = span.size >= base.size * 0.85 && Math.abs(span.origin[1] - base.origin[1]) < 0.12 * base.size;
      if (chars.length > under && !plain) return ["", ""];
      if (chars.length >= under && plain) {
        text += value;
        latex += chars.slice(0, under).join("") + "}" + chars.slice(under).join("");
        under = 0;
        continue;
      }
      under -= chars.length;
    }
    const drop = (span.origin[1] - base.origin[1]) / base.size, full = span.size >= base.size * 0.85 && Math.abs(drop) < 0.12;
    if (full && !span.drawn) tex = tex.replace(/√(\d+)(?![.\d])/g, rootLatex("$1"));
    const digits = /^\d+(?![.\d])/.exec(tex);
    if (sign && full && digits && value === (span.decoded_text ?? span.text) && (span.bbox[0] - sign.bbox[2]) / base.size <= 0.12) {
      latex = latex.slice(0, -1) + rootLatex(digits[0]);
      tex = tex.slice(digits[0].length);
    }
    sign = full && !span.drawn && value.endsWith("√") ? span : null;
    if (span.size < base.size * 0.85 && Math.abs(drop) >= 0.12) {
      text += drop > 0 && /^\d+$/.test(value)
        ? Array.from(value, (d) => subscriptDigits[d]).join("") : value;
      // A script set in several spans (the 2, n and + 1 of S₂ₙ₊₁) is one.
      const open = drop > 0 ? "_{" : "^{";
      latex = latex.endsWith("}") && latex.lastIndexOf(open) > latex.lastIndexOf("}", latex.length - 2)
        ? latex.slice(0, -1) + tex + "}" : latex + open + tex + "}";
    } else {
      text += value;
      // An upright d before its italic variable (dy, or the d² of d²y) is a
      // differential's (written-display.js differentialD).
      const after = line.spans.slice(line.spans.indexOf(span) + 1).find((next) => !/^[\s\d]*$/.test(next.decoded_text ?? next.text)),
        differential = !isItalic(span) && /(?:^|[^A-Za-z])d$/.test(tex) && after && isItalic(after) && /^\s*[A-Za-z\u03b1-\u03c9]/u.test(after.decoded_text ?? after.text);
      latex += isItalic(span) ? tex : tex.replace(functionWord, functionLatex).replace(/d$/, differential ? "\\mathrm{d}" : "$&");
    }
  }
  return under ? ["", ""] : [text, latex];
}
export function stackFractions(lines, bars = [], raw = {}) {
  const entries = Object.entries(lines),
    short = entries.filter(
      ([, line]) =>
        line.bbox[2] - line.bbox[0] <= 40 &&
        readingText(line).trim().length <= 8 &&
        !/[.…]{3}/.test(readingText(line)),
    );
  const used = new Set();
  for (const [topKey, top] of short) {
    if (used.has(topKey)) continue;
    const size = mainSpan(top).size,
      topBase = mainSpan(top).origin[1],
      cx = (top.bbox[0] + top.bbox[2]) / 2;
    const below = short.find(
      ([key, line]) =>
        key !== topKey &&
        !used.has(key) &&
        Math.abs((line.bbox[0] + line.bbox[2]) / 2 - cx) <= 3 &&
        mainSpan(line).origin[1] - topBase >= size * 0.9 &&
        mainSpan(line).origin[1] - topBase <= size * 2,
    );
    if (!below) continue;
    const [bottomKey, bottom] = below,
      bottomBase = mainSpan(bottom).origin[1],
      pieces = union([top.bbox, bottom.bbox]);
    // The drawn bar between them is what makes it a fraction.
    const bar = bars.find((rule) => {
      const y = (rule[1] + rule[3]) / 2;
      return (
        y > topBase && y < bottomBase - size * 0.5 &&
        rule[0] <= cx && cx <= rule[2] &&
        rule[2] - rule[0] <= (pieces[2] - pieces[0]) * 2 + 6
      );
    });
    if (!bar) continue;
    const box = union([pieces, bar]);
    // Full-size pieces that fill the bar on their own: no superscript taken
    // as a denominator, and no numerator or denominator split into pieces.
    const rowSize = (line) => mainSpan(line).size;
    if (
      bar[0] > pieces[0] + 3 && bar[2] < pieces[2] - 3 ||
      Math.min(top.bbox[2] - top.bbox[0], bottom.bbox[2] - bottom.bbox[0]) <
        (bar[2] - bar[0]) * 0.25 - 2 ||
      entries.some(
        ([key, line]) =>
          key !== topKey && key !== bottomKey &&
          overlapsBar(bar, line.bbox) &&
          // The row's own line may touch the bar's end ("f =" before uv/D,
          // the full stop after it): its baseline runs between the parts.
          // A bar starting at a radical sign is that sign's.
          !(!/√/.test(line.spans.map((span) => span.decoded_text ?? span.text).join("")) &&
            mainSpan(line).origin[1] > topBase + size * 0.2 && mainSpan(line).origin[1] < bottomBase - size * 0.2 &&
            (line.bbox[0] >= bar[2] - 1 || line.bbox[2] <= bar[0] + 1)) &&
          line.bbox[1] < box[3] && line.bbox[3] > box[1] &&
          (line.bbox[2] - line.bbox[0]) < (bar[2] - bar[0]) + 4,
      )
    )
      continue;
    const sizes = [rowSize(top), rowSize(bottom)];
    const row = entries.find(([key, line]) => {
      if (key === topKey || key === bottomKey) return false;
      const baseline = mainSpan(line).origin[1],
        gap = Math.max(box[0] - line.bbox[2], line.bbox[0] - box[2]);
      return baseline > topBase && baseline < bottomBase && gap >= -1 && gap <= 8;
    });
    if (!row || sizes.some((value) => value < rowSize(row[1]) * 0.9)) continue;
    const [numerator, numeratorLatex] = fractionPiece(top, raw[topKey]),
      [denominator, denominatorLatex] = fractionPiece(bottom, raw[bottomKey]);
    if (!numeratorLatex || !denominatorLatex) continue;
    // A word over a bar over a unit is a heading, "quantity / unit" (an
    // IGCSE axis or column label), not a fraction.
    const heading = /^\p{L}{2,}(?: \p{L}+)*$/u.test(numerator.trim()) && answerUnit(denominator) && denominator !== "%";
    const text = heading ? numerator.trim() + " / " + denominator.trim() : numerator + "/" + denominator,
      rowBox = row[1].bbox,
      span = mainSpan(top);
    lines[topKey] = {
      ...top,
      text,
      bar,
      bbox: [box[0], rowBox[1], box[2], rowBox[3]],
      spans: [{ ...span, text, decoded_text: text,
        origin: [box[0], mainSpan(row[1]).origin[1]], bbox: box }],
      ...(heading ? {} : { fraction: {
        latex: fractionLatex(numeratorLatex, denominatorLatex),
        box,
        font_family: span.font,
        font_size: span.size,
      } }),
    };
    delete lines[bottomKey];
    used.add(topKey).add(bottomKey);
  }
  return lines;
}
// Text printed on a dotted answer line is a filled-in example, not a space to
// answer: read the row (prompt, value, unit) as one sentence.
function filledAnswers(blocks, text) {
  for (const space of blocks.filter(
    (block) => block.kind === "response_space" && block.response_shape !== "box",
  )) {
    const [x0, y0, x1, y1] = space.box,
      height = y1 - y0;
    const value = blocks.find(
      (block) =>
        block.kind === "text" &&
        !block.lines.some((line) => space.lines.includes(line)) &&
        (text.get(block) ?? "").trim().length <= 16 &&
        block.box[0] >= x0 - 2 && block.box[2] <= x1 + 2 &&
        Math.min(block.box[3], y1) - Math.max(block.box[1], y0) >= height * 0.3,
    );
    if (!value) continue;
    const row = (block) =>
      block.kind === "text" && block !== value &&
      Math.abs((block.box[1] + block.box[3]) / 2 - (y0 + y1) / 2) <= height / 2;
    const prompt = blocks.find((block) => row(block) && Math.abs(x0 - block.box[2]) <= 8),
      unit = blocks.find((block) => row(block) && Math.abs(block.box[0] - x1) <= 8);
    const pieces = [prompt, value, unit].filter(Boolean),
      kept = pieces[0];
    text.set(kept, pieces.map((block) => (text.get(block) ?? "").trim()).join(" "));
    kept.box = union([...pieces.map((block) => block.box), space.box]);
    kept.lines = [...new Set(pieces.flatMap((block) => block.lines))];
    for (const block of [space, ...pieces.slice(1)]) blocks.splice(blocks.indexOf(block), 1);
  }
}
export function referencePage(data) {
  const lines = Object.values(data.lines);
  for (const line of lines) {
    const title = normalize(line);
    if (
      /^(?:the )?periodic table(?: of (?:the )?elements)?$/i.test(title) &&
      lines.length > 100
    )
      return ["periodic_table", title];
    // (Not a question that says where they are: "… for this question are printed on page 16.")
    if (/^notes for use in qualitative analysis\b(?!.*\b(?:are|is|on page)\b)/i.test(title))
      return ["qualitative_analysis", title];
    // The same notes under their older heading; covers only mention them in a sentence.
    if (/^chemistry practical notes$/i.test(title)) return ["qualitative_analysis", title];
  }
  return null;
}
function fullExaminer(text) {
  const match = text.match(examiner);
  return match?.index === 0 && match[0].length === text.length;
}
// Barcodes are set in fonts with no Unicode mapping. Drop a wholly unreadable
// line only in the page's edge bands; elsewhere it is missing evidence to keep.
function edgeBarcode(line, height) {
  return edgeBand(line.bbox, height) && /^(?:\ufffd\s*){5,}$/.test(normalize(line));
}
// Answer-line dots drawn in an unmapped font arrive as control characters; the
// mark (and any unit) printed after them still counts.
const topicTitle = /^(?=.*[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])[^。、「」『』？?！!：:,.()（）\d]{1,12}$/u;
// Elsewhere (9716 essays: "La santé et la forme") a title is a short
// capitalised phrase at the number edge.
const latinTitle = /^(?=\p{Lu})[^.?!:;,()\[\]\d]{3,40}$/u;
const leadIn = /^(?=\p{Lu})[^.?!:;\[\]\d]{3,60}\.$/u;
const unreadableLeader = /[\x00-\x08\x0b\x0c\x0e-\x1f\ufffd\s]{5,}(?=[^\x00-\x1f\ufffd\[]{0,12}\[\s*\d{1,2}\s*\]\s*$)/;
// Unmapped glyphs arrive as control characters. A line of them (answer dots in
// an unmapped font) is not text; one stray glyph in a sentence is, and is
// stripped later: "(a)\t \x07島のみかんは…" in 8281 papers.
const controls = /[\x00-\x08\x0b\x0c\x0e-\x1f]/g;
const unreadable = (text) => {
  const count = text.match(controls)?.length ?? 0,
    readable = text.replace(controls, "").replace(/\s/g, "").length;
  // One stray glyph is unreadable only alone: "1\t \t \x07「祖" (8281 2023).
  return count > 0 && count * 4 > readable && (count > 1 || !readable);
};
export function bodyLine(line) {
  const text = normalize(line),
    box = line.bbox;
  return (
    Boolean(text) &&
    (!unreadable(text) || unreadableLeader.test(text)) &&
    48 <= box[1] &&
    box[1] < pageLimit &&
    box[2] > 44 &&
    box[0] < 553 &&
    !fullExaminer(text) &&
    !/^(?:BLANK PAGE$|©|UCLES|Permission to reproduce|\[Turn over|(?:Please )?turn over for Question \d+\.?$|Question \d+ starts on page \d+\.?$|\[?Questions? \d[\d\s(),a-z]{0,30} (?:is|are) printed on the next page\.?\]?$|\[?Questions? \d[\d\s(),a-z]{0,30} continues? on (?:the (?:next|following) page|page \d+)\.?\]?$|END OF QUESTION \d+$|\d{4}\/\d{2}\/[A-Z]\/|[#*]\s*\d{4,})/i.test(
      text,
    )
  );
}
// The page's own number, printed over the middle of its text. Most papers set
// it above the text block; those of June 2024 set it just inside (48.4 pt).
const pageNumber = (line, number, width) =>
  normalize(line) === String(number) && line.bbox[1] < 52 && Math.abs(centre(line.bbox)[0] - width / 2) <= 3;
const rowOrder = ([, a], [, b]) =>
  Math.round(a.bbox[1] / 3) - Math.round(b.bbox[1] / 3) ||
  a.bbox[0] - b.bbox[0];
// A right-to-left page reads each row from its right edge.
const rightToLeftRowOrder = ([, a], [, b]) =>
  Math.round(a.bbox[1] / 3) - Math.round(b.bbox[1] / 3) ||
  b.bbox[2] - a.bbox[2];
// Distance from the margin a line starts at: the left edge, or the right edge
// of a right-to-left page of this width.
const inset = (line, width = null) => (width ? width - line.bbox[2] : line.bbox[0]);
// A raised character makes its line's box start higher. A question or part
// marker still comes before the text after it on the same baseline.
const isMarker = (line, width = null) => {
  if (line.choice) return true;
  const text = width ? readLabel(normalize(line)) : normalize(line);
  return inset(line, width) < 105 &&
    (partPattern.test(text) || (inset(line, width) <= 53 && questionPattern.test(text)));
};
// The first part label or question number at the margin below a line.
const firstMarker = (entries, top, width) => entries
  .filter(([, line]) => line.bbox[1] > top + 2 && isMarker(line, width))
  .map(([, line]) => readLabel(normalize(line)).trim().match(/^\(?([a-z]+|\d+)/)?.[1])[0] ?? null;
function markersFirst(entries, width = null) {
  for (let index = 1; index < entries.length; index++) {
    const line = entries[index][1];
    if (!isMarker(line, width)) continue;
    const { origin, size } = mainSpan(line);
    // A smaller piece raised on the row (the exponent of "(a) Show that
    // 2x² + …" beside the question's number) lies between the marker and
    // the row's lines sorted before it: the search goes on past it.
    let at = index;
    for (let probe = index; probe > 0; probe--) {
      const before = entries[probe - 1][1];
      if (inset(before, width) <= inset(line, width)) break;
      // Right-to-left scripts sit on their own baseline beside a Latin "(c)":
      // the marker shares the row when it lies within the line's height.
      const same = width
        ? Math.min(before.bbox[3], line.bbox[3]) - Math.max(before.bbox[1], line.bbox[1]) >=
          0.6 * Math.min(before.bbox[3] - before.bbox[1], line.bbox[3] - line.bbox[1])
        : Math.abs(mainSpan(before).origin[1] - origin[1]) <= size * 0.15;
      const lift = origin[1] - mainSpan(before).origin[1];
      if (same) at = probe - 1;
      else if (width || mainSpan(before).size >= size * 0.85 || lift <= 0 || lift > size * 0.9) break;
    }
    if (at < index) entries.splice(at, 0, ...entries.splice(index, 1));
  }
  return width ? entries : hangingPieces(entries);
}
// A numerator, exponent or over-arrow on a marker's row starts above the
// marker, and a tall glyph stretches a row line's box upward, so they sort
// before it by their top edge and were filed under the previous part. A line
// to the right of the marker belongs to its row when its baseline lies on or
// below the marker's, or less than 0.9 em above it (prose leading is at
// least 1.08 em) and nearer the marker's baseline than the nearest full-size
// row above. A smaller piece (a limit over an integral, a case fraction, an
// exponent on a numerator) may stand up to 2 em higher when it touches the
// row and passes the same nearness test. Such lines follow the row's last
// marker ("3 (a)" may be two lines).
const baseline = (line) => mainSpan(line).origin[1];
function hangingPieces(entries) {
  for (let index = 1; index < entries.length; index++) {
    const marker = entries[index][1];
    if (!isMarker(marker)) continue;
    const base = baseline(marker), { size } = mainSpan(marker),
      drop = (line) => (base - baseline(line)) / size,
      full = (line) => mainSpan(line).size >= size * 0.85;
    let last = index;
    while (last + 1 < entries.length && isMarker(entries[last + 1][1]) &&
      Math.abs(drop(entries[last + 1][1])) <= 0.15) last++;
    const group = entries.slice(index, last + 1).map(([, line]) => line);
    // Full-size rows above the marker's row, whose pieces cannot hang from it.
    const above = entries.map(([, line]) => line)
      .filter((line) => !group.includes(line) && drop(line) > 0.9 && full(line)).map(baseline);
    const nearer = (line) => {
      const own = baseline(line), row = Math.max(-Infinity, ...above.filter((value) => value < own - size * 0.15));
      return own - row > base - own;
    };
    const claimed = new Set(), small = [];
    for (let at = index - 1; at >= 0; at--) {
      const line = entries[at][1], lift = drop(line);
      if (line.bbox[1] < base - size * 3 || isMarker(line)) break;
      if (inset(line) <= inset(marker) || lift < -1 || lift > 2) continue;
      if (lift <= 0.15 || (lift <= 0.9 && nearer(line))) claimed.add(line);
      else if (!full(line) && nearer(line)) small.push(line);
    }
    // A smaller piece joins when it touches the row: within 0.3 em across, its
    // box overlapping the box of a piece of the row.
    const row = entries.slice(last + 1).map(([, line]) => line)
      .filter((line) => inset(line) > inset(marker) && drop(line) >= -1 && drop(line) <= 0.9);
    const touches = (line, other) =>
      Math.max(line.bbox[0] - other.bbox[2], other.bbox[0] - line.bbox[2]) <= size * 0.3 &&
      line.bbox[1] < other.bbox[3] && other.bbox[1] < line.bbox[3];
    for (let grown = true; grown;) {
      grown = false;
      for (const line of small)
        if (!claimed.has(line) && [...claimed, ...row].some((other) => touches(line, other))) {
          claimed.add(line);
          grown = true;
        }
    }
    // A column vector in the row's sentence ("then Ax = (−1; 0; φ) has no
    // solution."): a pair of tall brackets set as lines of their own, their
    // origins up to 2.2 em above the row, with a piece of the row between
    // them. The brackets and the entries above the row between them are
    // the row's.
    const before = entries.slice(0, index).map(([, line]) => line)
      .filter((line) => line.bbox[1] >= base - size * 3 && inset(line) > inset(marker) && drop(line) > 0.15 && drop(line) <= 2.2);
    for (const open of before.filter((line) => normalize(line) === "(")) {
      const close = before.filter((line) => normalize(line) === ")" && line.bbox[0] > open.bbox[2] && Math.abs(drop(line) - drop(open)) < 0.1)
        .sort((a, b) => a.bbox[0] - b.bbox[0])[0];
      if (!close || ![...claimed, ...row].some((line) => Math.abs(drop(line)) <= 0.15 && line.bbox[0] >= open.bbox[2] - 1 && line.bbox[2] <= close.bbox[0] + 1)) continue;
      for (const line of before)
        if (line === open || line === close || (line.bbox[0] >= open.bbox[2] - 1 && line.bbox[2] <= close.bbox[0] + 1)) claimed.add(line);
    }
    if (!claimed.size) continue;
    const moved = entries.filter(([, line]) => claimed.has(line));
    for (let at = index - 1; at >= 0; at--) if (claimed.has(entries[at][1])) entries.splice(at, 1);
    last -= moved.length;
    entries.splice(last + 1, 0, ...moved);
    index = last + moved.length;
  }
  return entries;
}
function splitExaminerHeading(data) {
  const corner = Object.entries(data.lines)
    .filter(
      ([, line]) =>
        line.bbox[0] >= data.width * 0.8 && line.bbox[1] <= data.height * 0.2,
    )
    .sort(rowOrder);
  for (let start = 0; start < corner.length; start++) {
    for (const length of [2, 3]) {
      const group = corner.slice(start, start + length);
      if (
        group.length === length &&
        group.at(-1)[1].bbox[1] - group[0][1].bbox[1] <= 45 &&
        fullExaminer(group.map(([, line]) => normalize(line)).join(" "))
      )
        return new Set(group.map(([key]) => key));
    }
  }
  return new Set();
}
function positionedText(line, candidates) {
  const source = candidates.map((g) => g.c).join("");
  if (line.spans.some((span) => span.decoded_text !== undefined)) {
    const decoded = compact(normalize(line));
    if (
      Array.from(decoded).length === Array.from(source).length &&
      source === compact(line.text)
    )
      return decoded;
  }
  return source;
}
function glyphFragment(line, characters, text) {
  const token = compact(text);
  if (!characters?.length || !token) return line.bbox;
  const candidates = characters.filter((g) => g.c.trim());
  // A label cut from the line's start leaves its end (the "(" of "(ii) (").
  const value = positionedText(line, candidates),
    at = value.endsWith(token) ? value.length - token.length : value.indexOf(token);
  if (at < 0) return line.bbox;
  const start = Array.from(value.slice(0, at)).length;
  return union(
    candidates
      .slice(start, start + Array.from(token).length)
      .map((g) => g.bbox),
  );
}
function lineBlocks(number, line, text, characters, dotsSource) {
  const block = (kind, box) => ({
    kind,
    box,
    lines: [number],
    choice: null,
    owner: null,
  });
  if (!dotsSource)
    return text
      ? [[block("text", glyphFragment(line, characters, text)), text]]
      : [];
  const candidates = (characters ?? []).filter((g) => g.c.trim());
  const glyphText = positionedText(line, candidates);
  let glyphCursor = 0;
  function fragmentBox(fragment) {
    const token = compact(fragment),
      start = glyphText.indexOf(token, glyphCursor);
    if (start < 0 || !token) return null;
    glyphCursor = start + token.length;
    const first = Array.from(glyphText.slice(0, start)).length;
    return union(
      candidates
        .slice(first, first + Array.from(token).length)
        .map((g) => g.bbox),
    );
  }
  const content = [];
  let cursor = 0;
  for (const dots of text.matchAll(dotsPattern)) {
    const before = text.slice(cursor, dots.index).trim();
    if (before) content.push([block("text", fragmentBox(before)), before]);
    let end = dots.index + dots[0].length;
    const detached = dots[0].match(/(?<=\.)\s+\.(?=\s|$)/);
    if (detached && /^\.{5,}$/.test(dots[0].slice(0, detached.index)))
      end = dots.index + detached.index;
    content.push([
      block("response_space", fragmentBox(text.slice(dots.index, end).trim())),
      "",
    ]);
    cursor = end;
  }
  const remainder = text.slice(cursor).trim();
  if (remainder)
    content.push([block("text", fragmentBox(remainder)), remainder]);
  // A fragment whose glyphs cannot be found (dots with no Unicode mapping,
  // rewritten by a board module) spans the line between the fragments found
  // beside it, so it never covers a unit or prompt printed next to it.
  content.forEach(([item], index) => {
    if (item.box) return;
    const found = (step) => {
      for (let i = index + step; i >= 0 && i < content.length; i += step)
        if (content[i][0].box) return content[i][0].box;
      return null;
    };
    const left = found(-1), right = found(1);
    item.box = [left ? left[2] : line.bbox[0], line.bbox[1], right ? right[0] : line.bbox[2], line.bbox[3]];
    if (item.box[2] <= item.box[0]) item.box = line.bbox;
  });
  // "w = ........ cm": the short text before an answer space ending in = or :
  // is its prompt, and a unit printed after it is its unit. The text blocks
  // stay as printed; these record what they mean for the space.
  content.forEach(([space], index) => {
    if (space.kind !== "response_space") return;
    const before = content[index - 1]?.[1] ?? "",
      after = content[index + 1]?.[1] ?? "";
    // Later stages copy blocks, so records.js finds these text blocks again
    // beside the space on its line rather than by reference.
    if (isPromptText(before)) space.prompt = before;
    const unit = answerUnit(after);
    if (unit) space.unit = unit;
  });
  return content;
}
// The short text before an answer space that names what to write: "w =".
export const isPromptText = (text) => text.length <= 30 && /[=:]$/.test(text);
export class WrittenLayout {
  // partMargin: part labels stand left of it, measured as `left` below (a board
  // module may nest its labels deeper than Cambridge's 105 pt).
  // markEdge: where a mark's right edge must reach; by default 86% of the page
  // width. A board whose marks end on its text edge sets it nearer.
  // joinedReferences: a line opening "(a) and (b)" or "(a), (b)" refers to
  // parts rather than labelling one (a board option; Cambridge is unchanged).
  // unnumbered: the paper prints no question number or part label (a first
  // reading found none, see `numbered`); its body is one question, opened at
  // the first line read.
  // groups: text naming the questions after it, or standing between a closed
  // question and the next number, is a section of those questions (Cambridge).
  // resumed, headless: questions that go on after a printed total, and
  // questions opened by their group heading (see `unclaimed`).
  // sourceText: pages of text before the first question are its sources, kept
  // as a section (IB Psychology P3, Global politics P1); a section's own text
  // may run on to the next page (Anthropology P1); and a title stands over a
  // question only when that question's number is still to come.
  constructor({ partMargin = 105, markEdge = null, joinedReferences = false, letteredQuestions = false, unnumbered = false, sourceText = false, groups = false, named = false, resumed = [], headless = [] } = {}) {
    this.groups = groups;
    // A second reading for a paper whose numbers the first did not find
    // (choice-layout.js namedLines).
    this.named = named;
    this.tasks = false;
    this.resumed = new Set(resumed);
    this.headless = new Set(headless);
    // What a first reading finds for a second: questions whose total was
    // followed by marked text no question claimed, and questions only their
    // heading names ("Exercise 2  Question 16").
    this.unclaimed = new Set();
    this.unnumberedHeads = new Set();
    this.keepsSources = sourceText;
    // Lines of earlier pages no question has claimed: { text, page, box }.
    this.sources = [];
    this.partMargin = partMargin;
    this.markEdge = markEdge;
    this.joinedReferences = joinedReferences;
    this.letteredQuestions = letteredQuestions;
    this.unnumbered = unnumbered;
    // A question opened or a part label stood at the part margin. Passage
    // line numbers at the question margin (5, 10, 15) open nothing.
    this.numbered = false;
    // The open question was opened by a heading a board numbered (textNumber).
    this.headed = false;
    this.parts = new Map();
    this.question = null;
    this.path = "";
    // The open question's printed part ("Part 1"), which holds the labels under
    // it: { number, path }. `path` above is relative to it (see within()).
    this.division = null;
    this.lastQuestion = 0;
    // Offset of the text block from the standard 49.6 pt edge (see page()).
    this.indent = 0;
    this.rightToLeft = false;
    // Right-to-left sections of lettered choices are being read (their heading
    // or the "or" between two choices says so: parts of one question have
    // neither), and how far from the margin their labels stand.
    this.choiceSections = false;
    this.choiceEdge = null;
    // Horizontal offset of a text block centred on a page wider than A4 (a
    // board sets it per page); the body's right bound moves with it.
    this.shift = 0;
    this.issues = [];
    // Printed sections, each with its heading, instruction and questions.
    this.sections = [];
    this.section = null;
    // The section whose title and instruction are still being read.
    this.heading = null;
    // An EITHER was seen, so a margin OR joins optional questions too.
    this.optional = false;
    // Where the first printing of each part's label stands.
    this.labelEdges = new Map();
    // Lines after EITHER/OR introduce the next question, if one follows.
    this.preface = false;
    // A page a board gives to the next page's question (line.holdsPage).
    this.heldPage = [];
    // A mark printed on a section's instruction, for the question after it.
    this.heldMark = null;
    // The first question after the last total or section heading.
    this.groupStart = 1;
    // Parts opened by a printed "Either" or "Or" (choice-layout.js), each an
    // answer of its own: "Either 1(a)", "Or 1(b)".
    this.alternatives = new Map();
    // Text printed after a part's mark, outside its indent: it introduces the
    // next part. Kept as a part of its own until a label claims it (see `introduce`).
    this.lead = null;
    this.boundaries = [];
  }
  // Among lettered choices (choiceSections), what lies across two or more of
  // their labels on a page is the page's (a white frame behind the text, a
  // picture of other lines laid over it), never one choice's.
  acrossChoices(number) {
    if (!this.choiceSections) return () => false;
    const labels = [...this.parts.values()].filter((part) => part.path && !part.path.includes("/"))
      .flatMap((part) => part.printed_at.filter(([page]) => page === number).map(([, box]) => box));
    return (box) => Boolean(box) && labels.filter((label) => within(box, label)).length > 1;
  }
  addText(number, key, line, text, characters, rawText) {
    for (const [block, value] of lineBlocks(
      key,
      line,
      text,
      characters,
      /(?:[.\u2026]\s*){5,}/.test(
        // Unmapped leaders are readable only after decoding.
        rawText.includes("\ufffd") ? text : rawText,
      ),
    )) {
      const part = this.current();
      if (!part.blocks.has(number)) part.blocks.set(number, []);
      part.blocks.get(number).push(block);
      part.text_overrides.set(block, value);
      if (line.display) {
        const { ids, textBox: box, text: whole } = line.display;
        // The loop may have cut a label or a mark from the display's text.
        const at = Math.max(0, whole.indexOf(value)), shift = Array.from(whole.slice(0, at)).length,
          length = Array.from(value).length;
        const formulas = line.display.formulas
          .map((formula) => ({ ...formula, start: formula.start - shift, end: formula.end - shift }))
          .filter((formula) => formula.start >= 0 && formula.end <= length);
        block.lines = ids;
        block.box = box;
        if (formulas.length === 1 && !formulas[0].start && formulas[0].end === length) block.kind = "equation";
        part.formulas.set(block, formulas);
      } else if (line.fraction && value === line.text) {
        block.box = line.fraction.box;
        part.formulas.set(block, [{
          start: 0,
          end: value.length,
          latex: line.fraction.latex,
          box: line.fraction.box,
          font_family: line.fraction.font_family,
          font_size: line.fraction.font_size,
          bounds_evidence: "line_boxes",
        }]);
      }
    }
  }
  part(path) {
    const key = JSON.stringify([this.question, path]);
    if (!this.parts.has(key))
      this.parts.set(key, {
        question: this.question,
        path,
        marks: null,
        printed_at: [],
        blocks: new Map(),
        text_overrides: new Map(),
        formulas: new Map(),
        choices: [],
      });
    return this.parts.get(key);
  }
  // The path of a label within the printed part, if any: "part-2/a/i".
  // A label the open question has printed already, now further in than there:
  // the text refers to it.
  refersBack(label, left) {
    if (this.romanParts) return false;
    const parent = this.path.split("/")[0];
    const edge = this.labelEdges.get(JSON.stringify([this.question, this.within(roman.has(label) && parent ? parent + "/" + label : label)]));
    return edge !== undefined && left > edge + 10;
  }
  within(path) {
    return [this.division?.path, path].filter(Boolean).join("/");
  }
  current() {
    const part = this.parts.get(JSON.stringify([this.question, this.within(this.path)]));
    if (this.lead && this.lead.from !== part) this.introduce(this.lead.from);
    return this.lead?.part ?? part;
  }
  // The held introduction goes to the part that opens next, before its own text;
  // without one (another mark, a total, a new question) it stays where it was.
  introduce(part) {
    const { lead } = this;
    if (!lead) return;
    this.lead = null;
    for (const [number, blocks] of lead.part.blocks) part.blocks.set(number, [...(part.blocks.get(number) ?? []), ...blocks]);
    for (const [block, text] of lead.part.text_overrides) part.text_overrides.set(block, text);
    for (const [block, formulas] of lead.part.formulas) part.formulas.set(block, formulas);
    for (const boundary of this.boundaries) if (boundary[1] === lead.part) boundary[1] = part;
  }
  page(number, source, margin = null) {
    const data = { ...source, lines: contentLines(source.lines) };
    const boundaries = this.boundaries = [[48, this.current() ?? null]];
    // The "© UCLES" imprint stands on the text block's left edge, as do the
    // question numbers: 49.6 pt on most papers, 58 or 64 pt on some (8685 2020,
    // 9274 2011). Margins are measured from it; a page without one keeps the last.
    const imprint = Object.values(source.lines).find(
      (line) => line.bbox[1] >= data.height * 0.85 && /^©\s*UCLES\b/.test(normalize(line)),
    );
    const shift = imprint && imprint.bbox[0] - textEdge;
    if (shift !== undefined && -8 <= shift && shift <= 24) this.indent = shift;
    const heading = margin === null ? splitExaminerHeading(data) : new Set();
    const footer = Math.min(
      pageLimit + this.shift,
      ...Object.values(data.lines)
        .filter(
          (line) =>
            line.bbox[1] >= data.height * 0.65 &&
            copyright.test(normalize(line)),
        )
        .map((line) => line.bbox[1]),
    );
    // Furigana: small kana set just above the kanji they read; the base line
    // carries the text; the readings are not separate lines.
    // Sizes are of the glyphs: readings are often padded with full-size spaces.
    const all = Object.values(data.lines);
    const size = (line) => Math.max(0, ...line.spans.filter((span) => span.text.trim()).map((span) => span.size ?? 0));
    const ruby = (line) => {
      const [x0, y0, x1, y1] = line.bbox;
      // Pinyin over Chinese (Mandarin ab initio M25: "xuǎn" over 选) likewise.
      return /^(?:[\p{Script=Hiragana}\p{Script=Katakana}ー\s]+|[a-zü\u00e0-\u00fc\u0101-\u01dc\s]+)$/u.test(normalize(line)) &&
        all.some((base) => {
          const { bbox: b, text } = base;
          // The base's spans keep their sizes when a board rewrites its text.
          return b[1] > y0 && b[1] <= y1 + 4 && size(line) <= Math.max(0, ...base.spans.map((span) => span.size ?? 0)) * 0.6 &&
            b[0] < x1 && x0 < b[2] && /\p{Script=Han}/u.test(text);
        });
    };
    const body = Object.entries(data.lines).filter(
      ([key, line]) =>
        !heading.has(key) &&
        !ruby(line) &&
        line.bbox[1] < footer &&
        (margin === null || line.bbox[0] < margin) &&
        !edgeBarcode(line, data.height) &&
        !pageNumber(line, number, data.width) &&
        bodyLine(this.shift ? { ...line, bbox: line.bbox.map((value) => value - this.shift) } : line),
    );
    // A spare page for answers that ran over ("Additional Page" over "If you
    // use the following lined page to complete the answer(s) to any
    // question(s), …") belongs to no question: none of its text is read.
    const top = body.reduce((a, b) => (!a || b[1].bbox[1] < a[1].bbox[1] ? b : a), null);
    if (top && /^Additional pages?$/i.test(normalize(top[1])) && body.some(([, line]) => /^If you use the following\b/.test(normalize(line))) ||
        this.named && top && /^Hojas adicionales$/.test(normalize(top[1])))
      body.length = 0;
    // Assemble displays before a short fraction or a part boundary can take
    // individual pieces. Collapse only the ordering view, never the evidence.
    // A marker line's number and label stay out of the formula and lead the
    // display's text, where the loop below reads them as usual.
    const labelOf = (line) => {
      if (!isMarker(line)) return "";
      let text = normalize(line), label = "", marker;
      const number = inset(line) <= 53 && text.match(questionPattern);
      if (number) {
        label = number[0];
        text = text.slice(number[0].length);
      }
      while ((marker = text.match(partPattern))) {
        label += marker[0];
        text = text.slice(marker[0].length);
      }
      return label;
    };
    const displays = displayRows(body, source.raw, source.paths, source.tables, labelOf, source.images);
    const claimed = new Set(displays.flatMap((display) => display.ids));
    const lines = stackFractions(Object.fromEntries(body.filter(([id]) => !claimed.has(id))), source.bars, source.raw);
    const entries = Object.entries(lines), displayPaints = new Set();
    // A bar painted as an image is read with its fraction, not drawn
    // (the kernel passes an image bar as the image's own box).
    const imageBars = new Map((source.images ?? []).map((image) => [image.visibleBox ?? image.bbox, image.seqno]));
    for (const display of displays) {
      const { ids, base, text, box } = display;
      for (const id of ids) lines[id] = data.lines[id];
      entries.push([ids[0], {
        text, display, spans: [{ ...base, text, decoded_text: text }],
        bbox: [box[0], base.bbox[1], box[2], base.bbox[3]],
      }]);
    }
    // A page mostly in right-to-left script is laid out as a mirror image:
    // numbers and part labels at the right margin, marks at the left.
    const letters = (pattern) =>
      body.reduce((total, [, line]) => total + (readingText(line).match(pattern)?.length ?? 0), 0);
    // A page with no letters (Hebrew B listening: only gap labels) keeps the
    // direction of the page before it.
    const rightToLeft = letters(/[\p{Script=Arabic}\p{Script=Hebrew}]/gu), latin = letters(/\p{Script=Latin}/gu);
    if (rightToLeft || latin) this.rightToLeft = rightToLeft > latin;
    const mirror = this.rightToLeft ? data.width : null;
    // Lines after EITHER/OR on this page, kept for the question they introduce.
    const pending = [], orphans = [];
    // The top of the last line read among lettered choices.
    let choiceTop = -Infinity;
    // The top of the last heading that introduces a question (line.introduces).
    let introduced = null, holds = Infinity;
    // A topic title stands alone on its row (in touching fragments where a
    // kanji has furigana), directly above a question number; a Latin title
    // starts at the number's edge.
    const titles = new Set(), leads = new Set();
    for (const [, line] of mirror ? [] : entries) {
      const row = entries.filter(([, other]) => Math.abs(other.bbox[1] - line.bbox[1]) < 4)
        .sort(([, a], [, b]) => a.bbox[0] - b.bbox[0]);
      if (row[0][1] !== line || row.some(([, other], index) => index && other.bbox[0] > row[index - 1][1].bbox[2] + 6)) continue;
      const x0 = line.bbox[0], y1 = Math.max(...row.map(([, other]) => other.bbox[3]));
      const title = row.map(([, other]) => readingText(other).replace(controls, "").trim()).join("");
      const cjk = topicTitle.test(title);
      // An instruction set clear of the text above it (English B listening:
      // "Choose the correct answer." over 11–15) leads the questions after it.
      const clear = !entries.some(([, other]) => other.bbox[1] < line.bbox[1] - 2 && other.bbox[3] > line.bbox[1] - 10 && normalize(other));
      if (!cjk && !latinTitle.test(title) && !(clear && leadIn.test(title))) continue;
      const below = entries.filter(([, other]) => other.bbox[1] >= y1 - 2 && normalize(other));
      const nextRow = Math.min(...below.map(([, other]) => other.bbox[1]));
      const next = below.filter(([, other]) => other.bbox[1] < nextRow + 4).sort(([, a], [, b]) => a.bbox[0] - b.bbox[0])[0]?.[1];
      // A number already passed is a table's ("Año" over 1, 2, 3: Business
      // management P1 N19) or an answer line's ("State two harmful effects." over
      // "1 ….", "2 …."), not the next question's.
      const passed = next && Number(normalize(next).match(questionPattern)?.[1]) <= this.lastQuestion;
      if (next && !passed && questionPattern.test(normalize(next)) && next.bbox[0] <= x0 + 3 && (cjk || next.bbox[0] >= x0 - 3))
        for (const [key] of row) {
          titles.add(key);
          if (!cjk && !latinTitle.test(title)) leads.add(key);
        }
    }
    // Japanese essay papers (8281, 2013–2020) set the whole text block, numbers
    // included, 17 pt left of the imprint. Read from that edge when it, and not
    // the standard one, holds the next question with its text. A page framed
    // or set 5–14 pt in (0262 P1 notes in a ruled box, 8681 P2 Q5 over its
    // character grid) is read from its own edge likewise.
    let indent = this.indent;
    const next = (line) => {
      const text = normalize(line), number = String(this.lastQuestion + 1);
      if (text.match(/^([1-9]\d?)\s+\S/)?.[1] === number) return true;
      // The number alone, its text beginning on the same row just after it.
      return text === number && body.some(([, other]) => other !== line && normalize(other) &&
        Math.abs(other.bbox[1] - line.bbox[1]) < 4 && other.bbox[0] > line.bbox[2] && other.bbox[0] < line.bbox[2] + 30);
    };
    if (!mirror && !body.some(([, line]) => next(line) && Math.abs(line.bbox[0] - this.indent - 50.5) <= 2.5)) {
      // Set in, a number alone is bold: a passage's line number ("5") is not.
      const joined = (line) => /^[1-9]\d?\s+\S/.test(normalize(line));
      const bold = (line) => line.spans.some((span) => span.text.trim() && (span.flags & 16 || /bold/i.test(span.font ?? "")));
      const moved = body.find(([, line]) => {
        const offset = line.bbox[0] - this.indent - textEdge;
        // Further in only where the whole page is: the bold number opens it and
        // nothing stands left of it (0420 November 2009 Q9, 18 pt).
        const opensPage = () => bold(line) && body.every(([, other]) => other === line || !normalize(other) ||
          (other.bbox[0] >= line.bbox[0] - 2 && other.bbox[1] >= line.bbox[1] - 4));
        // Further out: a number with its text on one line (8281 essays, 17 pt),
        // or a bold one with its text on its row or opening the page, where the
        // imprint stands in from the numbers (9231 June 2021: 70 pt on even pages).
        return offset < -9.6 ? ((joined(line) || bold(line)) && next(line)) || (normalize(line) === String(this.lastQuestion + 1) && opensPage())
          : 5 <= offset && offset <= 14 ? (joined(line) || bold(line)) && next(line)
          : 14 < offset && offset <= 24 && next(line) && opensPage();
      });
      if (moved) indent = moved[1].bbox[0] - textEdge;
    }
    // The lines of a group's heading: the one that names its questions and any
    // titles directly above it ("Scenario 4" over "Questions 5 and 6").
    const groupHeads = new Map();
    for (const [key, line] of this.groups && !mirror ? entries : []) {
      const atEdge = ({ bbox }) => bbox[0] - indent >= 48 && bbox[0] - indent <= 53;
      const match = atEdge(line) && normalize(line).match(groupPattern);
      if (!match) continue;
      const { size } = mainSpan(line), head = [[key, line]];
      for (let above; (above = entries.find(([, other]) => atEdge(other) && normalize(other) && normalize(other).length <= 40 &&
        !/[.?!\u2026]$|^\(|^\d/.test(normalize(other)) && other.bbox[1] < head[0][1].bbox[1] - 2 &&
        head[0][1].bbox[1] - other.bbox[3] < size * 0.6));) head.unshift(above);
      // "Question 3" alone opens the question itself.
      if (!match[1] && !match[3] && head.length === 1) continue;
      const group = { first: Number(match[2]), last: Number(match[3] ?? match[2]),
        text: [...new Set(head.map(([, item]) => normalize(item)))].join(" ") };
      for (const [id] of head) groupHeads.set(id, group);
    }
    const ordered = entries.sort(mirror ? rightToLeftRowOrder : rowOrder);
    for (const [key, line] of markersFirst(ordered, mirror)) {
      const rawText = readingText(line),
        box = line.bbox,
        // Horizontal rules below are for a text block at the standard edge.
        left = mirror ? inset(line, mirror) : line.edge ?? box[0] - indent,
        top = box[1];
      let text = normalize(line)
        .replace(unreadableLeader, " .......... ")
        .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "");
      if (mirror) text = readLabel(text);
      // Such a section holds one question, opened at its part (a) below.
      const choices = mirror && (this.lastQuestion === 0 || this.choiceSections) && left < this.partMargin
        ? text.trim().match(mirroredSection) : null;
      if (choices && firstMarker(ordered, top, mirror) === "a") {
        if (this.question !== null) boundaries.push([top, null]);
        this.choiceSections = true;
        this.section = this.heading = { label: choices[1], title: "", instruction: [], page: number, box: [...box], questions: [] };
        this.sections.push(this.section);
        this.question = null;
        this.path = "";
        this.preface = false;
        orphans.length = pending.length = 0;
        continue;
      }
      if (mirror && this.choiceEdge !== null && this.question !== null) {
        if (mirroredConnector.test(text.trim())) {
          this.choiceSections = true;
          choiceTop = top;
          continue;
        }
        // A line at the labels' own edge, set clear of the last choice, follows
        // the choices ("Write here the letter you choose").
        if (this.choiceSections && this.path && !partPattern.test(text) && Math.abs(left - this.choiceEdge) <= 3 && text.trim() &&
          top - choiceTop > mainSpan(line).size * 2.2) this.path = "";
        choiceTop = top;
      }
      const centred =
        left >= 105 && Math.abs(centre(box)[0] - data.width / 2) < data.width * 0.1;
      // A board may mark a heading itself (IB listening: "Texte B"). It opens a
      // section before the first question or after another such section;
      // elsewhere ("Stimulus A" after a question) it is the question's text.
      // The first is the first letter: "Text A", "Текст А", "पाठांश क", "النص «أ»".
      const marked = line.textHeading && (this.section?.marked ||
        (this.lastQuestion === 0 && (/(?:[AАक]|«أ»|א['’])$/u.test(line.textHeading) ||
          // Lettered questions name their section, which may be any option
          // ("Option D — Evolution" opens Biology HL Paper 3 to 2015).
          (this.letteredQuestions && /^\S+\s+\p{Lu}$/u.test(line.textHeading)))));
      let section = marked ? [text, null, text.slice(line.textHeading.length).replace(/^\s*—\s*/, "")] : centred && !line.textNumber ? text.match(sectionPattern) : null;
      const study = !marked && !section && this.groups && centred && !line.textNumber ? text.match(studyPattern) : null;
      if (study) section = [text, study[1], study[2]];
      const spanish = this.named && !section && centred ? text.match(spanishSection) : null;
      if (spanish) section = [text, spanish[1], spanish[2]];
      // A title may hold its years ("Section B: The USA, 1944–92").
      const titled = study || (section && !marked && this.groups && /^\S+\s+\S+?\s*[:\u2013\u2014]\s*\p{L}/u.test(text) && !/\b(?:questions?|pages?)\b/i.test(text));
      // "Section 1" is read where groups are; elsewhere a board marks its own.
      if (!marked && !this.groups && /^\d$/.test(section?.[1] ?? "")) section = null;
      // The section's marks are not its title: "SECTION A [16 marks]" (0410 P1).
      if (section && !marked) section[2] = section[2].replace(/\s*\[\s*\d{1,3}\s*marks?\s*\]\s*$/i, "");
      if (section) this.closeGroup();
      if (section && (titled || !/\d|\b(?:starts?|begins?|continue[sd]?)\b/i.test(section[2]))) {
        const label = marked ? line.textHeading : study ? study[1] : spanish ? spanish[1] : "Section " + section[1].toUpperCase();
        // A repeated heading on a continuation page is a running header.
        if (this.section?.label === label || (study && this.section?.study === label)) continue;
        orphans.length = 0;
        // Depth studies printed inside a section keep its name and instruction.
        const outer = study ? (this.section?.study ? this.section.parent : this.section) : null;
        if (this.question !== null) boundaries.push([top, null]);
        this.section = this.heading = {
          label, title: section[2].trim(), instruction: [], page: number, box: [...box], questions: [],
          ...(marked ? { marked: true } : {}),
          ...(study ? { study: label, parent: outer } : {}),
          ...(outer ? { label: outer.label, title: [outer.title, text].filter(Boolean).join(" \u2013 "), instruction: [...outer.instruction] } : {}),
        };
        this.sections.push(this.section);
        this.heldMark = null;
        this.question = null;
        this.path = "";
        this.preface = false;
        this.groupStart = this.lastQuestion + 1;
        pending.length = 0;
        continue;
      }
      // The set text over "Either" (choice-layout.js) heads the questions after it.
      if (line.textGroup) {
        if (this.heading?.group === line.textGroup) this.heading.box = union([this.heading.box, box]);
        else {
          if (this.question !== null) boundaries.push([top, null]);
          this.openGroup(line.textGroup, number, box);
          this.section.instruction.push(...orphans.splice(0).map(({ text: [, , value] }) => value));
        }
        continue;
      }
      if (line.choice) {
        if (line.choice.drop) continue;
        const { word, number: numbered, part, label } = line.choice;
        // The words are read as the choice they offer, not as content.
        if (this.section?.group && word) this.section.instruction.push(word + " " + label);
        text = line.choice.strip ? text.slice(line.choice.strip) : choiceText(text);
        if (numbered === this.question) text = text.replace(/^\s*[1-9]\d?\s*(?=\()/, "");
        if (part) {
          if (!this.alternatives.has(numbered)) this.alternatives.set(numbered, new Set());
          this.alternatives.get(numbered).add(part);
        }
      }
      const group = groupHeads.get(key), headless = group?.first === this.lastQuestion + 1 && this.headless.has(group.first);
      if (group && !headless && (group.first === this.lastQuestion + 1 || this.heading?.group === group)) {
        if (this.heading?.group === group) this.heading.box = union([this.heading.box, box]);
        else {
          this.claimOrphans(orphans, false);
          this.closeGroup();
          if (this.question !== null) boundaries.push([top, null]);
          this.openGroup(group, number, box);
          this.preface = false;
          pending.length = 0;
        }
        continue;
      }
      // "Question 1(b)" goes on with the open question at its part.
      const numbered = this.named && left <= 53 && text.match(namedQuestionPattern);
      if (numbered && numbered[1] === this.question && numbered[0].length < text.length) text = text.slice(numbered[0].length).trimStart();
      // "Part (a): This question tests your knowledge."
      if (this.named) text = text.replace(/^Part\s+(\([a-z]\))\s*:\s*/, "$1 ");
      const connector = left <= 60 ? text.match(connectorPattern) ?? (this.named ? text.match(/^(Ó)$/) : null) : null;
      if (connector && (["EITHER", "Ó"].includes(connector[1]) || this.optional)) {
        this.optional = true;
        this.heading = null;
        text = text.slice(connector[0].length);
        this.preface = true;
        if (!text) continue;
      }
      // A number between the next one above it and the one before below it, evenly spaced
      // and ending level, is on a graph's scale at the margin: it opens no question.
      const onScale = ({ text: printed, bbox: [, y0, x1] }) => {
        if (!/^\d+$/.test(printed.trim())) return false;
        const [over, under] = [1, -1].map((step) => body.map(([, other]) => other).filter((other) => normalize(other) === String(Number(printed) + step) &&
          Math.abs(other.bbox[2] - x1) <= 1.5 && step * (y0 - other.bbox[1]) > 0).map((other) => step * (y0 - other.bbox[1])));
        return over.some((gap) => gap <= 80 && under.some((other) => Math.abs(other - gap) <= 1.5));
      };
      const root =
        (48 <= left && left <= 53) || connector || line.choice
          ? line.choice?.prefix ? [line.choice.prefix, line.choice.number] : line.bare || wrappedRange.test(text.trim()) || onScale(line) ? null : text.match(questionPattern) ?? text.trim().match(this.named ? namedQuestionPattern : labelledQuestionPattern)
          : null;
      const characters = source.raw?.[key];
      // A board may number a question by its heading (IB Language A: "Teks 1"
      // over the text, no "1."). It opens the next question when every
      // question before it opened so; the heading stays the question's text.
      const headed = line.textNumber === this.lastQuestion + 1 && (!this.lastQuestion || this.headed) ? line.textLabel ?? String(line.textNumber)
        : headless ? String(group.first) : null;
      const lettered = !headed && !root && this.letteredQuestions && this.section && 48 <= left && left <= 53
        ? text.trim().match(letteredQuestionPattern) : null;
      // A lettered question may follow a gap: an archive copy can lose a whole
      // question to "Content removed for copyright reasons." (F1, Biology HL P3 M12).
      const opens = headed ? true : root ? Number(root[1]) === this.lastQuestion + 1 ||
        // Beside "Either" or "Or" the number is sure: an archive copy can lose the pages before it.
        (Boolean(line.choice) && Number(root[1]) > this.lastQuestion && Number(root[1]) <= this.lastQuestion + 12)
        : Boolean(lettered) && lettered[1] === this.section.label.slice(-1) &&
          Number(lettered[2]) > Number(String(this.section.questions.at(-1) ?? "0").replace(/^\D+/, ""));
      if (opens || (left < this.partMargin && partPattern.test(text))) this.numbered = true;
      if (opens) {
        const [printed, label] = headed ? ["", headed] : root ?? [lettered[0], lettered[1] + lettered[2]];
        this.lastQuestion = line.choice && root ? Number(root[1]) : this.lastQuestion + 1;
        this.choiceSections = false;
        this.choiceEdge = null;
        this.question = label;
        this.headed = Boolean(headed);
        this.tasks ||= this.named && /^Task\b/.test(printed);
        this.path = "";
        this.division = null;
        this.romanParts = false;
        this.heading = null;
        this.preface = false;
        if (this.lastQuestion === 1) this.openSources(number, orphans);
        // (Small ink set just over the opening line, right of its number, is
        // that line's: the numerator of a raised fraction, (9 − 3x)^½.)
        const tall = line.bbox[3] - line.bbox[1], raisedInk = orphans.filter(({ text: [, above] }) => above.bbox[0] > line.bbox[0] &&
          above.bbox[3] - above.bbox[1] < 0.75 * tall && above.bbox[3] > line.bbox[1] - 0.5 * tall && above.bbox[3] < line.bbox[3]);
        for (const item of raisedInk) orphans.splice(orphans.indexOf(item), 1);
        const opening = [...(this.claimOrphans(orphans, true, number) ?? []), ...raisedInk];
        if (this.section?.last < this.lastQuestion) this.section = this.section.parent;
        this.section?.questions.push(label);
        if (!headed) text = text.trimStart().slice(printed.length).trimStart();
        this.part("").printed_at.push([
          number,
          glyphFragment(line, characters, headed ? text : printed),
        ]);
        if (this.heldMark) {
          this.part("").held = this.heldMark;
          this.heldMark = null;
        }
        boundaries.push([opening[0]?.top ?? pending[0]?.top ?? top, this.current()]);
        for (const item of opening) this.addText(number, ...item.text);
        for (const item of this.heldPage.splice(0)) this.addText(item.page, ...item.text);
        for (const item of pending.splice(0)) {
          // The mark on an introducing heading's row is this question's.
          if (item.mark) {
            this.part("").marks = item.mark.marks;
            this.part("").printed_at.push(item.mark.printed);
          } else this.addText(number, ...item.text);
        }
      } else if (root && this.question === null) continue;
      // A topic title (8281 essays: 世代の違い) introduces the next question,
      // not the one before it.
      if (!opens && !root && titles.has(key) && (this.question !== null || !leads.has(key))) this.preface = true;
      // A paper of one unnumbered question (IB Philosophy P3: a passage, then
      // (a) and (b)) opens question 1 at its first part; the page's lines
      // before it are the question's text. A paper with neither numbers nor
      // parts (unnumbered) opens it at its first line.
      // Each section of lettered choices (choiceSections) opens the next one so.
      const chosen = mirror && this.question === null && left < this.partMargin && /^\s*\(a\)/.test(text) &&
        (this.lastQuestion === 0 || this.choiceSections);
      if (chosen) {
        this.choiceEdge = left;
        if (this.choiceSections) this.heading = null;
      }
      if (this.question === null && (this.lastQuestion === 0 || chosen) && (!this.heading || this.heading.continued) &&
          (this.unnumbered || (left < this.partMargin && /^\s*\(a\)/.test(text)))) {
        this.lastQuestion++;
        this.question = String(this.lastQuestion);
        this.path = "";
        this.division = null;
        this.openSources(number, []);
        this.section?.questions.push(this.question);
        this.part("");
        this.preface = false;
        const held = [...orphans.splice(0), ...pending.splice(0)].sort((a, b) => a.top - b.top);
        boundaries.push([held[0]?.top ?? top, this.current()]);
        for (const item of held) this.addText(number, ...item.text);
      }
      // A board may mark a heading over the passage a question is about (IB
      // Latin P2: "Extract 1"): it and the passage introduce that question.
      if (!opens && line.introduces) {
        this.preface = true;
        this.heading = null;
        introduced = top;
        if (line.holdsPage) {
          holds = top;
          boundaries.push([top, null]);
        }
      }
      if (!opens && this.preface) {
        // A part marker shows the lines belonged to the open question after all.
        if (this.question !== null && left < this.partMargin && partPattern.test(text)) {
          for (const item of pending.splice(0)) this.addText(number, ...item.text);
          this.preface = false;
        } else {
          const own = introduced !== null && Math.abs(top - introduced) < 4 && box[2] >= (this.markEdge ?? data.width * 0.86) &&
            /^\s*\[(\d{1,2})\]\s*$/.exec(text);
          pending.push({ top, text: [key, line, text, characters, rawText],
            ...(own ? { mark: { marks: Number(own[1]), printed: [number, glyphFragment(line, characters, own[0].trim())] } } : {}) });
          continue;
        }
      }
      if (this.question === null) {
        if (this.heading) {
          const heading = this.heading;
          // The mark of the question it introduces (Spanish B: "Elige las
          // cuatro frases verdaderas. [4]" over question 1).
          const held = !mirror && text.match(markPattern);
          if (held && !held[1] && box[2] >= (this.markEdge ?? data.width * 0.86)) {
            this.heldMark = { marks: Number(held[2]), printed: [number, glyphFragment(line, characters, held[0])] };
            text = text.slice(0, held.index).trimEnd();
            if (!text) continue;
          }
          if (!heading.group && !heading.instruction.length && centred && !sectionInstruction.test(text) && !(this.named && spanishInstruction.test(text)))
            heading.title = [heading.title, text].filter(Boolean).join(" ");
          else if (!heading.group || (!heading.group.text.includes(text) && !/^\p{L}$/u.test(text))) heading.instruction.push(text);
          // The total of a question only its heading names.
          if (heading.group && markPattern.exec(text)?.[1]) this.closeGroup();
          if (heading.page === number) heading.box = union([heading.box, box]);
          else if (heading.group) {
            const more = heading.more ??= [];
            if (more.at(-1)?.page === number) more.at(-1).box = union([more.at(-1).box, box]);
            else more.push({ page: number, box: [...box] });
          }
        } else orphans.push({ top, text: [key, line, text, characters, rawText] });
        continue;
      }
      // A board may mark the heading of a question's printed part (IB Physics
      // P2 to 2015: "Part 1", "Part 2"), under which the labels may start again
      // at (a). The first comes before any label; the others follow in order.
      const alternative = this.question !== null && alternatives[text.trim()];
      const division = line.division ?? (alternative && (this.division?.path === "part-e") === (alternative.number === 2) ? { ...alternative, label: text.trim() } : null);
      if (division && !opens && division.number === (this.division?.number ?? 0) + 1 && (this.division || !this.path)) {
        this.division = { number: division.number, path: division.path ?? "part-" + division.number };
        this.path = "";
        this.romanParts = false;
        const part = this.part(this.within(""));
        part.label = division.label;
        part.printed_at.push([number, glyphFragment(line, characters, division.label)]);
        boundaries.push([top, part]);
        text = line.division ? text.replace(/^\s*\S+\s*(?:\d|[A-D]$)/, "").trimStart() : "";
      }
      if (left < this.partMargin) {
        let marker, follows = false;
        // A wrapped line can begin with a label the text refers to ("… of the
        // liquid from / (a).", "… the procedure in / (a)(i) to (a)(ii).").
        const first = text.match(partPattern);
        const reference = first && this.refersBack(first[1], left);
        while (!reference && (marker = text.match(partPattern)) && !(this.joinedReferences && joinedReference.test(text))) {
          const label = marker[1],
            parent = this.path.split("/")[0];
          // "(i)" is the letter only when it follows "(h)" at the part margin.
          const letterI =
            label === "i" &&
            parent === "h" &&
            left < 85 &&
            text.length === normalize(line).length;
          if (roman.has(label) && !letterI) {
            // Numerals that open a question are its parts: 1 (i), (ii), (iii).
            if (!parent || this.romanParts) {
              this.path = label;
              this.romanParts = true;
              this.romanEdge = left;
              follows = true;
            } else this.path = parent + "/" + label;
          } else if (/^\d+$/.test(label) && this.path) {
            this.path =
              this.path.split("/").length >= 3
                ? this.path.slice(0, this.path.lastIndexOf("/")) + "/" + label
                : this.path + "/" + label;
          } else if (this.romanParts && (follows || left > this.romanEdge + 10)) {
            // A letter printed beside or further in than the numeral is a part
            // of it: 10 (i) (a), (b), then (ii).
            this.path = parent + "/" + label;
          } else {
            this.path = label;
            this.romanParts = false;
          }
          const at = glyphFragment(line, characters, "(" + label + ")"), edge = JSON.stringify([this.question, this.within(this.path)]);
          const opened = this.part(this.within(this.path));
          opened.printed_at.push([number, at]);
          this.introduce(opened);
          if (at && !mirror && !this.labelEdges.has(edge)) this.labelEdges.set(edge, at[0] - (box[0] - left));
          boundaries.push([top, this.current()]);
          text = text.slice(marker[0].length).trimStart();
        }
      }
      // A right-to-left page prints marks at the left, before the answer line.
      let mark = mirror ? text.match(leadingMarkPattern) : text.match(markPattern);
      // A total whose word is unmapped stays in drawn order: "[5 :�]".
      const drawnTotal = mirror && !mark && text.match(drawnTotalPattern);
      if (drawnTotal) mark = Object.assign([drawnTotal[0], "Total", drawnTotal[1]], { index: drawnTotal.index });
      // A mark ending an answer line's dots, or alone on a page read from a
      // frame's edge, is a mark also when the frame stops short of the mark
      // edge (0262 P1: 510.9 pt). Elsewhere a lone "[21]" may be an array index.
      const before = text.slice(0, mark?.index ?? 0);
      const answered = mark && !mirror && box[2] >= data.width * 0.8 &&
        (/[.\u2026]\s*$/.test(before) || (!before.trim() && indent !== this.indent));
      if (mark && (mirror ? box[0] <= data.width * 0.14 : answered || box[2] >= (this.markEdge ?? data.width * 0.86))) {
        this.introduce(this.lead?.from);
        if (mark[1]) {
          // A total after several marked questions that is exactly their sum
          // is the exercise's (0262 P1 "[Jumla: 8]" after questions 1–6; 0409
          // P2 "[Total: 45]" after a depth study's five questions). One that
          // prints its make-up ("15 + 5 = 20") is the question's.
          const sum = (question) => [...this.parts.values()]
            .filter((part) => part.question === String(question))
            .reduce((total, part) => total + (part.marks ?? 0), 0);
          let group = 0;
          for (let question = this.groupStart; question <= Number(this.question); question++) group += sum(question);
          if (this.resumed.has(Number(this.question))) {
            const root = this.part("");
            root.total = root.marks = (root.total ?? 0) + Number(mark[2]);
            root.printed_at.push([number, glyphFragment(line, characters, mark[0])]);
            this.path = "";
            continue;
          }
          const own = sum(this.question), first = this.groupStart;
          this.groupStart = this.lastQuestion + 1;
          if (!(own && own < Number(mark[2]) && Number(this.question) > first && group === Number(mark[2]) && !mark[0].includes("+"))) {
            this.part("").marks = Number(mark[2]);
            this.part("").printed_at.push([
              number,
              glyphFragment(line, characters, mark[0]),
            ]);
          }
          boundaries.push([top, null]);
          this.question = null;
          this.path = "";
          continue;
        }
        this.current().marks = (this.current().marks ?? 0) + Number(mark[2]);
        this.current().printed_at.push([
          number,
          glyphFragment(line, characters, mark[0]),
        ]);
        text = mirror
          ? text.slice(mark.index + mark[0].length).trimStart()
          : text.slice(0, mark.index).trimEnd();
      }
      const from = this.groups && !mark && !mirror && !this.lead && this.path && this.current();
      if (from && from.marks !== null && /^\p{Lu}\S*(?:\s+\S+){3}/u.test(text) &&
          left <= this.labelEdges.get(JSON.stringify([this.question, from.path])) + 6 &&
          // (Not a cell of the table the part's answer goes in, printed under its mark.)
          !source.tables?.some((table) => within(table.bbox, box))) {
        this.lead = { from, part: { question: from.question, path: from.path, marks: null, printed_at: [], blocks: new Map(), text_overrides: new Map(), formulas: new Map(), choices: [] } };
        boundaries.push([top, this.lead.part]);
      }
      if (line.display)
        for (const path of line.display.formulas.flatMap((formula) => formula.source_paths)) displayPaints.add(path.seqno);
      if (imageBars.has(line.bar)) displayPaints.add(imageBars.get(line.bar));
      this.addText(number, key, line, text, characters, rawText);
    }
    // The board's heading keeps its page for the question that opens the next.
    const held = pending.findIndex((item) => item.top >= holds);
    if (held >= 0) this.heldPage.push(...pending.splice(held).map(({ text }) => ({ page: number, text })));
    // A preface no question claimed on this page stays with the open question.
    if (this.question !== null)
      for (const item of pending) this.addText(number, ...item.text);
    // Text under a section heading may run on to the next page; text before the
    // first question with no heading is held until that question opens.
    if (this.keepsSources && this.question === null && this.heading && !this.heading.questions.length)
      this.heading.continued = true;
    else if (!this.heading?.group) this.heading = null;
    this.claimOrphans(orphans, false);
    if (this.keepsSources && !this.lastQuestion && !this.section)
      this.sources.push(...[...orphans, ...pending].sort((a, b) => a.top - b.top)
        .map(({ text: [, line, value] }) => ({ text: value, page: number, box: line.bbox })));
    this.current(); // An introduction no part claimed before its question closed goes back.
    for (const part of this.parts.values())
      if (part.blocks.has(number)) filledAnswers(part.blocks.get(number), part.text_overrides);
    return { boundaries, lines, displayPaints };
  }
  // Text before the next questions, under its heading and any open section's.
  openGroup(group, page, box) {
    const parent = this.section?.group ? this.section.parent : this.section;
    this.section = this.heading = {
      group, parent, last: group.last, page, box: [...box], questions: [],
      label: parent ? parent.label : group.text,
      title: parent ? [parent.title, group.text].filter(Boolean).join(" \u2013 ") : "",
      instruction: parent ? [...parent.instruction] : [],
    };
    this.sections.push(this.section);
    this.question = null;
    this.path = "";
    this.groupStart = this.lastQuestion + 1;
  }
  // A group that named one question ends and its number was not printed: the
  // heading is the question's (see `headless`).
  closeGroup() {
    const { group, questions } = this.section ?? {};
    if (!group || questions.length || group.first !== group.last || group.first !== this.lastQuestion + 1) return;
    this.unnumberedHeads.add(++this.lastQuestion);
    this.section = this.section.parent;
    this.heading = null;
  }
  // Lines no question or section holds. Marked, they go on with the question a
  // total closed; sentences directly above a question that opens are its
  // section's. A page with neither (a list of formulae) is not a question's.
  // Sentences with maths among them (worked lines with "=", displays), which
  // a section's plain text cannot hold, are returned to open the question.
  claimOrphans(orphans, opened, page) {
    if (!this.groups) return;
    const held = orphans.splice(0);
    const lines = held.map(({ text: [, line, value] }) => ({ value: value.trim(), line })).filter(({ value }) => value);
    if (!lines.length) return;
    const closed = this.lastQuestion - (opened ? 1 : 0);
    if (closed && lines.some(({ value, line }) => {
      const mark = value.match(markPattern);
      return mark && !mark[1] && line.bbox[2] >= (this.markEdge ?? 511);
    })) this.unclaimed.add(closed);
    else if (opened) {
      const text = lines.map(({ value }) => value).join(" ");
      if ((text.match(/\p{L}/gu)?.length ?? 0) < 40 || !/[.:\u3002\uff1a]/.test(text) || /^(?:Answer|Attempt)\b[^.]*\.$/.test(text)) return;
      if (/=/.test(text) || lines.some(({ line }) => line.display))
        return lines.filter(({ value }) => /\p{L}{3,}.*\.$/u.test(value)).length >= 2 ? held.sort((a, b) => a.top - b.top) : undefined;
      const named = lines[0].value.length <= 40 && !/[.:,;]$/.test(lines[0].value) && lines.length > 1;
      const question = this.question, path = this.path;
      this.openGroup({ text: named ? lines[0].value : "Instructions", last: Infinity }, page, union(lines.map(({ line }) => line.bbox)));
      this.section.instruction.push(...lines.slice(named ? 1 : 0).map(({ value }) => value));
      this.heading = null;
      this.question = question;
      this.path = path;
    }
  }
  // The first question opens: a page or more of text before it (at least 200
  // letters; less is the paper's instructions) becomes the section it is in,
  // with this page's lines above the question.
  openSources(number, above) {
    const held = this.sources.splice(0), last = this.section;
    // The last source may have been read as a heading: "Source D" alone over
    // "Removed for copyright reasons" (Global politics P1 M25).
    const source = last?.marked && /^(?:Source|Fuente)\s/.test(last.label);
    if ((last && !source) || held.reduce((total, { text }) => total + (text.match(/\p{L}/gu)?.length ?? 0), 0) < 200) return;
    const { page } = held[0];
    if (source) {
      this.sections.splice(this.sections.indexOf(last), 1);
      held.push(...[last.label, last.title, ...last.instruction].map((text) => ({ text, page: last.page })));
    }
    const lines = [...held, ...above.map(({ text: [, , value] }) => ({ text: value, page: number }))];
    this.section = {
      label: "Source material", title: "", instruction: lines.map(({ text }) => text.trim()).filter(Boolean), page,
      box: union(held.filter((line) => line.page === page && line.box).map(({ box }) => box)), questions: [], sources: true,
    };
    this.sections.push(this.section);
  }
  snapshot() {
    this.introduce(this.lead?.from);
    return [...this.parts.values()].map((part) => {
      const copies = new Map(
        [...part.blocks.values()].flat().map((block) => [
          block,
          {
            ...block,
            owner: null,
            text: part.text_overrides.get(block) ?? "",
            formulas: part.formulas.get(block) ?? [],
          },
        ]),
      );
      for (const [block, copy] of copies) {
        for (const reading of ["chart", "flow", "circuit", "logic", "venn", "tree", "molecule", "electrons", "pedigree", "optics", "geometry", "forces", "field", "wave", "pie", "panel", "particles", "stem_leaf"])
          if (block[reading])
            copy[reading] = {
              ...block[reading],
              links: block[reading].links
                .filter((link) => copies.has(link.block))
                .map((link) => ({ ...link, block: copies.get(link.block) })),
            };
        // A figure's several charts (pyramids): the first is `chart`.
        if (block.charts)
          copy.charts = block.charts.map((chart) => (chart === block.chart ? copy.chart : {
            ...chart,
            links: chart.links.filter((link) => copies.has(link.block)).map((link) => ({ ...link, block: copies.get(link.block) })),
          }));
        if (block.owner) {
          if (!copies.has(block.owner))
            throw new Error("Written figure owner is outside its part.");
          copy.owner = copies.get(block.owner);
        }
      }
      // A mark held from a section's instruction is the question's when it
      // offers at least that many options to choose ("Elige las cuatro… [4]"
      // over A–H), not when it heads a group of statements (Hindi B: [5] over 6–10).
      const options = [...part.blocks.values()].flat()
        .filter((block) => /^(?:\p{Lu}|[\u0915-\u0939])\.(?:\s|$)/u.test(part.text_overrides.get(block) ?? "")).length;
      const held = part.held && part.marks === null && options >= part.held.marks ? part.held : null;
      return {
        question: part.question,
        path: part.path,
        ...(part.label ? { label: part.label } : {}),
        marks: held ? held.marks : part.marks,
        printed_at: held ? [...part.printed_at, held.printed] : part.printed_at,
        pages: Object.fromEntries(
          [...part.blocks].map(([number, blocks]) => [
            number,
            blocks.map((block) => copies.get(block)),
          ]),
        ),
      };
    });
  }
}
export function responseKind(part, descendants) {
  if (descendants) return null;
  const blocks = [...part.blocks.values()].flat();
  const text = blocks
    .map((block) => part.text_overrides.get(block) ?? "")
    .join(" ");
  if (/\b(?:draw (?:one )?lines? from each|match each)\b/i.test(text))
    return "matching";
  if (/\b(?:circle|tick)\s+(?:two|three|all)\b/i.test(text))
    return "multiple_choice";
  if (/\b(?:circle|tick|choose your answer from)\b/i.test(text))
    return "single_choice";
  if (/\bshow your working on the graph\b/i.test(text)) return "mixed";
  if (
    /\b(?:write|mark|draw|label)\b.{0,55}\bon (?:a part of )?the graph\b/i.test(
      text,
    )
  )
    return "graph";
  if (
    blocks.some((b) => b.kind === "graph") &&
    /\b(?:plot|draw|complete|on the graph)\b/i.test(text)
  )
    return "graph";
  if (
    blocks.some((b) => b.kind === "table") &&
    /\b(?:complete|record in)\b/i.test(text)
  )
    return "table";
  if (
    /\b(?:draw|sketch)\b|\bcomplete (?:the )?(?:(?:dot-and-cross|circuit) )?(?:diagrams?|fig)\b/i.test(
      text,
    )
  )
    return "drawing";
  if (
    /\b(?:calculate|estimate|read and record|record .*? to the nearest|measure .*? and record|state the (?:approximate )?(?:number|range)|state which student)\b/i.test(
      text,
    ) ||
    blocks.some(
      (b) =>
        b.kind === "text" && (part.text_overrides.get(b) ?? "").endsWith("="),
    )
  )
    return "numeric";
  return part.marks !== null || blocks.some((b) => b.kind === "response_space")
    ? "written"
    : null;
}
