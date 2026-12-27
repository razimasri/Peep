// A radical sign drawn as strokes (a hook, a steep rising stroke, then the
// overbar) over printed characters is text: "√" before the radicand, whose
// characters are marked `radical`. Its strokes leave the artwork; other
// strokes sharing a path with it (a fraction bar) stay.

// Stroked paths of straight lines, as page-space subpaths.
function polylines(path) {
  if (path.paint !== "stroke" || !path.segments?.length) return null;
  const [a, b, c, d, e, f] = path.matrix ?? [1, 0, 0, 1, 0, 0],
    point = (x, y) => [a * x + c * y + e, b * x + d * y + f],
    subpaths = [];
  for (const [op, ...values] of path.segments) {
    if (op === "M") subpaths.push({ path, start: subpaths.length, points: [point(values[0], values[1])], segments: [] });
    else if (op === "L" && subpaths.length) subpaths.at(-1).points.push(point(values[0], values[1]));
    else return null;
    subpaths.at(-1).segments.push([op, ...values]);
  }
  return subpaths;
}

const near = (p, q, tolerance = 1) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= tolerance;

// The radicand of a radical: ink under the overbar, above the foot, on one
// baseline (MuPDF may give "2" and "πα" of 2πα separate lines; see
// joinExpression). Returns
// [key of the line holding its first glyph, characters] or null.
function radicandOf(raw, foot, top, end, paths = []) {
  const bar = { x1: end[0], y: top[1] }, height = foot[1] - top[1];
  const found = [];
  for (const [line, chars] of Object.entries(raw)) {
    const under = chars.filter((char) => {
      const middle = (char.bbox[0] + char.bbox[2]) / 2;
      // Below the overbar by its middle: symbol fonts' boxes reach above it.
      // A font's whole box (ascender to descender) may reach past a sign
      // drawn just over its digits (√2): then its baseline is at the foot.
      return char.c.trim() && foot[0] < middle && middle <= bar.x1 &&
        (char.bbox[1] + char.bbox[3]) / 2 > bar.y && (((char.bbox[1] >= bar.y - height * 0.25 ||
        // (A numerator set close under the overbar, the a of √(a/g): its
        // font box reaches half its size over the bar at most, its
        // baseline 0.45 of its size or more under it.)
        (char.bbox[1] >= bar.y - 0.5 * char.size && char.origin[1] - bar.y >= 0.45 * char.size)) &&
        char.bbox[3] <= foot[1] + height * 0.3) || (Math.abs(char.origin[1] - foot[1]) <= 0.1 * char.size && char.size <= 1.5 * height));
    });
    if (under.length) found.push([line, under]);
  }
  if (!found.length) return null;
  const all = found.flatMap(([, under]) => under).sort((p, q) => p.origin[0] - q.origin[0]),
    size = Math.max(...all.map((char) => char.size)),
    // Scripts sit off the baseline (the ² of √(x² − 2x + 5) as a line of its
    // own): only full-size characters show a radicand set on two rows.
    full = all.filter((char) => char.size >= size * 0.8);
  // A sign is no more than six times as tall as what it covers (a tall
  // nested fraction): a graph's rising line and plateau over two axis
  // numbers is no radical ("0√15" on a speed–time graph).
  if (height > 6 * size) return null;
  if (found.length > 1 && full.some((char) => Math.abs(char.origin[1] - full[0].origin[1]) > size * 0.25)) {
    // A fraction under the radical (√(gx sin θ / 2)): a bar within the
    // overbar's span with every character above or below it. Its key is null.
    // (A font's whole box may reach across the bar: then by its baseline,
    // on or over the bar, or 0.6 em and more under it.)
    const above = (char, box) => char.bbox[3] <= box[1] + 1 || char.origin[1] <= box[1] + 0.5,
      below = (char, box) => char.bbox[1] >= box[3] - 1 || char.origin[1] - box[3] >= 0.6 * char.size;
    const bars = paths.filter(({ bbox: box }) => box && box[3] - box[1] <= 1.2 && box[2] - box[0] >= 2 &&
      box[0] >= foot[0] - 1 && box[2] <= bar.x1 + 1 && box[1] > bar.y + 1 &&
      all.some((char) => above(char, box)) && all.some((char) => below(char, box)));
    const fraction = bars.some((box) => all.every((char) => above(char, box.bbox) || below(char, box.bbox)));
    // Fractions in a row (√(s₁²/n₁ + s₂²/n₂)): bars on one level, every
    // character over or under one of them, or beside them across that level
    // (the "+" between them, tall brackets around them).
    const level = bars[0] && (bars[0].bbox[1] + bars[0].bbox[3]) / 2,
      within = (char) => bars.some(({ bbox: box }) => (char.bbox[0] + char.bbox[2]) / 2 >= box[0] && (char.bbox[0] + char.bbox[2]) / 2 <= box[2]);
    // One fraction among terms on its level (√(x² + d²/4)) is such a row
    // too; a term's script there stands off the level.
    const row = bars.length >= 1 && bars.every(({ bbox: box }) => Math.abs((box[1] + box[3]) / 2 - level) <= 1) &&
      all.every((char) => within(char)
        ? bars.some(({ bbox: box }) => above(char, box) || below(char, box))
        : (char.bbox[1] < level && char.bbox[3] > level) || (bars.length === 1 && char.size < size * 0.8));
    return fraction || row ? [null, all] : null;
  }
  return [found.find(([, under]) => under.includes(all[0]))[0], all];
}

// A radical over a fraction is a line of its own, the sign alone: the
// fraction is read from its parts and notation puts it under the sign. The
// sign keeps the box its overbar covers, from the top of its rise to the
// bar's end and down to its foot, as `radicand`.
function placeRoot(evidence, radicand, left, top, foot, end) {
  const { raw, lines } = evidence.pageText,
    size = Math.max(...radicand.map((char) => char.size)),
    bbox = [left, top[1], foot[0], foot[1]],
    origin = [left, foot[1]],
    key = String(Math.max(0, ...Object.keys(lines).map(Number).filter(Number.isFinite)) + 1);
  // (Its index stands in the upper half of the sign: the 3 of ∛(x/y).)
  const sign = rootIndex(evidence, null, size, left, top, (digit) => digit.origin[1] > top[1] && digit.origin[1] <= (top[1] + foot[1]) / 2 + size * 0.1) ?? "√";
  raw[key] = [{ c: sign, origin, bbox, font: "drawn outline", size, radicand: [top[0], top[1], end[0], foot[1]], extent: end[0] }];
  lines[key] = {
    text: sign,
    bbox,
    direction: [1, 0],
    spans: [{ text: sign, font: "drawn outline", font_id: "drawn", flags: 0, size, origin, bbox, drawn: true }],
  };
}

// A root's index: a small 3 or 4 alone on its line, set in the sign's crook
// (its middle from 0.2 of the size left of the sign to just past the top of
// the rise) at the height `level` accepts. Its line leaves the page text;
// returns the sign with its index, ∛ or ∜, or null.
function rootIndex(evidence, key, size, left, top, level) {
  const index = Object.entries(evidence.pageText.raw).find(([id, list]) => {
    const ink = id !== String(key) && list.filter((char) => char.c.trim()), digit = ink && ink.length === 1 ? ink[0] : null;
    return digit && /^[34]$/.test(digit.c) && digit.bbox && digit.size < size * 0.85 &&
      (digit.bbox[0] + digit.bbox[2]) / 2 >= left - size * 0.2 && (digit.bbox[0] + digit.bbox[2]) / 2 <= top[0] + size * 0.1 && level(digit);
  });
  if (!index) return key === null ? null : ownIndex(evidence.pageText, key, size, left, top, level);
  delete evidence.pageText.raw[index[0]];
  delete evidence.pageText.lines[index[0]];
  return index[1].find((char) => char.c.trim()).c === "3" ? "∛" : "∜";
}

// An index with no sign of its own (the 6 of ⁶√x, the n of ⁿ√x), alone on
// its line in the crook of the sign: the raised character, or null when a
// character set tight before the sign would take it for its power.
function otherIndex(evidence, key, size, left, top, main) {
  const { raw, lines } = evidence.pageText;
  const found = Object.entries(raw).find(([id, list]) => {
    const ink = id !== String(key) && list.filter((char) => char.c.trim()), mark = ink && ink.length === 1 ? ink[0] : null, rise = mark && main.origin[1] - mark.origin[1];
    return mark && /^[5-9n]$/.test(mark.c) && mark.bbox && mark.size < size * 0.85 && rise >= size * 0.2 && rise <= size * 0.8 &&
      (mark.bbox[0] + mark.bbox[2]) / 2 >= left - size * 0.2 && (mark.bbox[0] + mark.bbox[2]) / 2 <= top[0] + size * 0.1;
  });
  if (!found) return null;
  const mark = found[1].find((char) => char.c.trim());
  if (Object.entries(raw).some(([id, list]) => id !== found[0] && list.some((char) => char.c.trim() && Math.abs(char.origin[1] - main.origin[1]) <= size * 0.5 &&
      char.bbox[0] < left && left - char.bbox[2] < size * 0.15))) return null;
  delete raw[found[0]];
  delete lines[found[0]];
  return { c: "⁵⁶⁷⁸⁹ⁿ"["56789n".indexOf(mark.c)], origin: [left - 0.02, main.origin[1]], bbox: [left - 0.02, top[1], left - 0.01, main.origin[1]], font: "drawn outline", size, rootIndex: true };
}

// The same index in the sign's own line (the 3 of "−0.2 + ∛0.729"): a span of
// its own, its middle inside the sign (an exponent before a root ends where
// the sign begins). The span and its glyphs leave the line.
function ownIndex({ raw, lines }, key, size, left, top, level) {
  const line = lines[key], lengths = line?.spans.map((span) => Array.from(span.text).length) ?? [];
  if (!line || lengths.reduce((sum, length) => sum + length, 0) !== raw[key].length) return null;
  let at = 0;
  for (const [n, span] of line.spans.entries()) {
    const list = raw[key].slice(at, at + lengths[n]), ink = list.filter((char) => char.c.trim()), digit = ink.length === 1 ? ink[0] : null;
    if (digit && /^[34]$/.test(digit.c) && digit.size < size * 0.85 && (digit.bbox[0] + digit.bbox[2]) / 2 >= left &&
        (digit.bbox[0] + digit.bbox[2]) / 2 <= top[0] + size * 0.1 && level(digit)) {
      raw[key].splice(at, lengths[n]);
      line.spans.splice(n, 1);
      line.text = line.spans.map((s) => s.text).join("").trim();
      return digit.c === "3" ? "∛" : "∜";
    }
    at += lengths[n];
  }
  return null;
}

// "√" before the radicand, in its line's glyphs and spans.
function placeSign(evidence, key, radicand, left, top, foot, end) {
  if (key === null) return placeRoot(evidence, radicand, left, top, foot, end);
  // (Brackets enlarged around a fraction, twice the size of the text they
  // hold and lower, set neither the sign's size nor its baseline: the root
  // of √(1 − p²/l²) stands on the row its brackets are centred on.)
  const chars = evidence.pageText.raw[key],
    inside = radicand.filter((char) => char.c.trim() && !/^[()[\]]$/.test(char.c)),
    body = Math.max(0, ...inside.map((char) => char.size)), large = body && radicand.find((char) => /^[()[\]]$/.test(char.c) && char.size > 1.25 * body),
    size = large ? body : Math.max(...radicand.map((char) => char.size)),
    axis = large && (large.bbox[1] + large.bbox[3]) / 2 + 0.3 * size,
    main = large ? inside.filter((char) => char.size >= 0.85 * size).reduce((p, q) => (Math.abs(q.origin[1] - axis) < Math.abs(p.origin[1] - axis) ? q : p))
      : radicand.reduce((p, q) => (q.size > p.size ? q : p)),
    // The sign's box runs to the top of its rise, as a font's √ does.
    bbox = [left, top[1], top[0], foot[1]],
    // `extent` is where its overbar ends: what it covers lies left of that.
    sign = { c: "√", origin: [left, main.origin[1]], bbox, font: "drawn outline", size, extent: end[0] };
  // A root's index: a small 3 or 4 alone on its line, set in the sign's
  // crook above the baseline (the 3 of ∛343). The sign is then ∛ or ∜.
  sign.c = rootIndex(evidence, key, size, left, top, (digit) => main.origin[1] - digit.origin[1] >= size * 0.2 && main.origin[1] - digit.origin[1] <= size * 0.8) ?? sign.c;
  for (const char of radicand) char.radical = true;
  chars.splice(chars.indexOf(radicand[0]), 0, sign);
  // Any other index has no sign with it in one character: it stands before
  // the sign as a raised character of its own, marked `rootIndex` (⁶√x, ⁿ√x).
  const index = sign.c === "√" ? otherIndex(evidence, key, size, left, top, main) : null;
  if (index) chars.splice(chars.indexOf(sign), 0, index);
  const line = evidence.pageText.lines[key];
  if (line) {
    // The sign goes before the span holding the radicand's first glyph, which
    // is cut there when that glyph is not its first (" α", "2πα").
    const first = radicand[0],
      drawn = { text: sign.c, font: "drawn outline", font_id: "drawn", flags: 0, size, origin: sign.origin, bbox, drawn: true },
      // A glyph starts left of its span's end (the next span starts there).
      inside = (char, span) => char.font === span.font &&
        char.origin[0] >= span.bbox[0] - 0.1 && char.origin[0] < span.bbox[2] - 0.5,
      at = line.spans.findIndex((span) => inside(first, span));
    const host = line.spans[at],
      own = host ? chars.filter((char) => char !== sign && inside(char, host)) : [],
      cut = own.indexOf(first),
      length = (value) => Array.from(value ?? "").length;
    if (at < 0) line.spans = [...line.spans, drawn].sort((p, q) => p.bbox[0] - q.bbox[0]);
    else if (cut > 0 && length(host.text) === own.length && (host.decoded_text == null || length(host.decoded_text) === own.length)) {
      const piece = (from, to) => ({
        ...host,
        text: Array.from(host.text).slice(from, to).join(""),
        ...(host.decoded_text != null ? { decoded_text: Array.from(host.decoded_text).slice(from, to).join("") } : {}),
        origin: own[from].origin,
        bbox: [own[from].bbox[0], host.bbox[1], own[to - 1].bbox[2], host.bbox[3]],
      });
      line.spans.splice(at, 1, piece(0, cut), drawn, piece(cut, own.length));
    } else line.spans.splice(at, 0, drawn);
    if (index) line.spans.splice(line.spans.indexOf(drawn), 0, { ...drawn, text: index.c, origin: index.origin, bbox: index.bbox });
    line.text = line.spans.map((span) => span.text).join("").trim();
    line.bbox = [Math.min(line.bbox[0], left), Math.min(line.bbox[1], top[1]), line.bbox[2], line.bbox[3]];
    joinExpression(evidence, key, radicand);
  }
}

// The glyphs of lines being joined, left to right, with their spans cut to
// follow them: {chars, spans}, or null when a line's glyphs are not its
// spans' characters one for one.
function glyphOrder(members) {
  const placed = [];
  for (const [line, chars] of members) {
    const texts = line.spans.map((span) => Array.from(span.text));
    if (texts.reduce((sum, text) => sum + text.length, 0) !== chars.length ||
        line.spans.some((span, k) => span.decoded_text != null && Array.from(span.decoded_text).length !== texts[k].length)) return null;
    let at = 0;
    line.spans.forEach((span, n) => texts[n].forEach((_, k) => placed.push({ char: chars[at++], span, k })));
  }
  // A space another span's glyph is drawn over is no space (the space
  // under the "−" of "ms⁻¹").
  const covered = (space) => placed.some(({ char, span }) => span !== space.span && char.c.trim() &&
    Math.abs(char.origin[1] - space.char.origin[1]) <= space.char.size &&
    Math.min(char.bbox[2], space.char.bbox[2]) - Math.max(char.bbox[0], space.char.bbox[0]) > 0.5 * (space.char.bbox[2] - space.char.bbox[0]));
  for (let i = placed.length - 1; i >= 0; i--) if (!placed[i].char.c.trim() && covered(placed[i])) placed.splice(i, 1);
  placed.sort((p, q) => p.char.origin[0] - q.char.origin[0]);
  const spans = [];
  for (let i = 0; i < placed.length;) {
    let j = i + 1;
    while (j < placed.length && placed[j].span === placed[i].span && placed[j].k === placed[j - 1].k + 1) j++;
    const { span, k } = placed[i], length = Array.from(span.text).length;
    spans.push(j - i === length ? span : {
      ...span,
      text: Array.from(span.text).slice(k, k + j - i).join(""),
      ...(span.decoded_text != null ? { decoded_text: Array.from(span.decoded_text).slice(k, k + j - i).join("") } : {}),
      origin: placed[i].char.origin,
      bbox: [placed[i].char.bbox[0], span.bbox[1], placed[j - 1].char.bbox[2], span.bbox[3]],
    });
    i = j;
  }
  return { chars: placed.map(({ char }) => char), spans };
}

// MuPDF may give the runs of one expression separate lines ("2", "I", "√2"
// and "πα" of 2I√(2πα)). Lines on the radical's baseline that hold its
// radicand or touch the expression (a gap under 0.3 em) join the sign's line.
function joinExpression(evidence, key, radicand) {
  const { raw, lines } = evidence.pageText,
    size = Math.max(...radicand.map((char) => char.size)),
    baseline = radicand.reduce((p, q) => (q.size > p.size ? q : p)).origin[1],
    ink = (chars) => {
      const printed = chars.filter((char) => char.c.trim());
      return printed.length ? [Math.min(...printed.map((char) => char.bbox[0])), Math.max(...printed.map((char) => char.bbox[2]))] : null;
    },
    level = (chars) => {
      const full = chars.filter((char) => char.c.trim() && char.size >= size * 0.8);
      return full.length > 0 && full.every((char) => char.size <= size * 1.25 && Math.abs(char.origin[1] - baseline) <= size * 0.15);
    };
  let extent = ink(raw[key]);
  for (let added = true; added && extent; ) {
    added = false;
    for (const other of Object.keys(raw)) {
      if (other === key || !lines[other] || !level(raw[other])) continue;
      const span = ink(raw[other]);
      const holds = radicand.some((char) => raw[other].includes(char));
      if (!span || !(holds || (span[0] <= extent[1] + size * 0.3 && span[1] >= extent[0] - size * 0.3))) continue;
      const line = lines[key], joined = lines[other],
        union = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
      // The joined line's spans follow its glyphs left to right: a span is
      // cut where a glyph of the other line stands inside it (the "−" set
      // on the space of " 1" in "ms⁻¹" read "ms 1−" span by span).
      const ordered = glyphOrder([[line, raw[key]], [joined, raw[other]]]);
      line.spans = ordered?.spans ?? [...line.spans, ...joined.spans].sort((p, q) => p.bbox[0] - q.bbox[0]);
      line.text = line.spans.map((span) => span.text).join("").trim();
      line.bbox = union(line.bbox, joined.bbox);
      if (line.content_box) line.content_box = union(line.content_box, joined.content_box ?? joined.bbox);
      raw[key] = ordered?.chars ?? [...raw[key], ...raw[other]].sort((p, q) => p.origin[0] - q.origin[0]);
      delete lines[other];
      delete raw[other];
      extent = [Math.min(extent[0], span[0]), Math.max(extent[1], span[1])];
      added = true;
    }
  }
}

// An equation editor draws a radical as one filled outline: hook, steep rise
// and overbar traced as a thin closed shape of straight edges. Its deepest
// point is the foot, the left end of its thin top band the start of the
// overbar, its right edge the bar's end; the hook stays below mid-height,
// left of the foot. Returns { foot, top, end, left } in page space, or null.
function filledRadical(path) {
  if (!["fill", "eoFill"].includes(path.paint) || !path.segments?.length || !path.bbox) return null;
  if (path.segments.some(([op]) => !"MLZ".includes(op))) return null;
  const [a, b, c, d, e, f] = path.matrix ?? [1, 0, 0, 1, 0, 0], subpaths = [];
  for (const [op, x, y] of path.segments) {
    if (op === "M") subpaths.push([]);
    if (op !== "Z") subpaths.at(-1)?.push([a * x + c * y + e, b * x + d * y + f]);
  }
  // The overbar may be traced apart from the hook and rise, as one or more
  // thin rectangles running on from the top of the rise at its height.
  const points = subpaths[0] ?? [], top = Math.min(...points.map(([, y]) => y));
  if (points.length < 7 || points.length > 16) return null;
  const rise = Math.max(...points.map(([x]) => x));
  for (const bar of subpaths.slice(1)) {
    const bx = bar.map(([x]) => x), by = bar.map(([, y]) => y), edge = Math.max(...points.map(([x]) => x));
    // (The bar's end may be traced as a sliver of five points: by its box.)
    if (bar.length < 4 || bar.length > 6 || Math.abs(Math.min(...by) - top) > 0.3 || Math.max(...by) - Math.min(...by) > 1.2 ||
        Math.min(...bx) > edge + 0.5) return null;
    // (A piece traced again inside the bar already drawn adds nothing: the
    // short rectangles over the overbar of √6, 0606 s10 Paper 22.)
    if (Math.max(...bx) <= edge) {
      if (Math.min(...bx) < rise - 0.5) return null;
      continue;
    }
    points.push(...(bar.length === 4 ? bar : [[Math.min(...bx), Math.min(...by)], [Math.max(...bx), Math.min(...by)], [Math.max(...bx), Math.max(...by)], [Math.min(...bx), Math.max(...by)]]));
  }
  const xs = points.map(([x]) => x), ys = points.map(([, y]) => y),
    [x0, y0, x1, y1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
    height = y1 - y0, band = Math.max(1.2, height * 0.12);
  if (height < 4 || x1 - x0 < height * 0.5) return null;
  const right = points.filter(([x]) => x >= x1 - 0.05);
  if (right.length !== 2 || right.some(([, y]) => y > y0 + band)) return null;
  const start = Math.min(...points.filter(([, y]) => y <= y0 + band).map(([x]) => x)),
    foot = points.reduce((p, q) => (q[1] > p[1] ? q : p));
  if (!(foot[0] < start && x1 - start >= 2 && y1 - y0 >= 2 * (start - foot[0]))) return null;
  if (points.some(([x, y]) => x < foot[0] - 0.5 && y < y0 + height * 0.4)) return null;
  return { foot, top: [start, y0], end: [x1, y0], left: x0 };
}

// A sign drawn under another sign's overbar (the inner roots of
// √(k + √(k + √k))) is part of that radicand: it is marked `radical` like
// the characters there, whichever of the two was read first.
function nestSigns(raw) {
  const signs = Object.values(raw).flat().filter((char) => char.font === "drawn outline" && char.extent != null && /^[√∛∜]$/.test(char.c));
  for (const inner of signs) {
    const middle = (inner.bbox[0] + inner.bbox[2]) / 2;
    if (signs.some((outer) => outer !== inner && outer.bbox[2] - 0.5 <= inner.bbox[0] && middle < outer.extent &&
        inner.extent <= outer.extent + 0.5 && inner.bbox[1] >= outer.bbox[1] - 0.5 && inner.bbox[3] <= outer.bbox[3] + 0.3 * outer.size))
      inner.radical = true;
  }
}

// A printed radical sign whose font draws no overbar (an in-house maths
// font's surd, its origin at its top) has the bar drawn as a thin rule
// running on from the top of the sign. The characters under the rule, on
// one baseline with their scripts, are its radicand: marked `radical`, the
// sign told where the bar ends (`extent`), as for a drawn sign. A radicand
// on two rows (a fraction) is left to the display rules.
function printedSigns(evidence) {
  const raw = evidence.pageText.raw, all = Object.values(raw).flat();
  const thin = evidence.paths.filter((path) => path.paint !== "endPath" && path.bbox && path.bbox[3] - path.bbox[1] < 1 && path.bbox[2] - path.bbox[0] >= 2);
  // A tall sign from an extension font (its origin at its top), whether it
  // maps to a character or not, alone on its line with a thin rule running
  // right from its top (the sign of −√(5/(2 − a))), is read as a drawn one:
  // by what stands under the rule.
  for (const [id, chars] of Object.entries(raw)) {
    const ink = chars.filter((char) => char.c.trim()), tall = ink.length && /^[\ufffd√]$/.test(ink[0].c) && ink[0].font !== "drawn outline" && ink[0].bbox ? ink[0] : null,
      sign = tall && (ink.length === 1 || (ink.length === 2 && ink[1].c === "(" && ink[1].font === tall.font)) ? tall : null;
    if (!sign) continue;
    const em = sign.size;
    let bar = ink.length > 1 ? null : thin.filter(({ bbox: [x0, y0, x1] }) => Math.abs(x0 - sign.bbox[2]) < 0.2 * em && x1 > sign.bbox[2] + 0.5 * em &&
      Math.abs(y0 - sign.origin[1]) < 0.1 * em).sort((p, q) => q.bbox[2] - p.bbox[2])[0];
    // The older papers print no overbar: the tall sign stands before tall
    // brackets of its own font, set from the same height (√(2g/5a) around a
    // fraction). What the brackets hold is the radicand, and they go with
    // the sign, as an overbar would.
    let fence = null;
    if (!bar && sign.c === "√") {
      // (The newer font sets its brackets from the sign's own height, the
      // older one up to an em and a half lower.)
      const level = (char, from) => char !== sign && char.font === sign.font && char.bbox && char.origin[1] - from > -0.1 * em && char.origin[1] - from < 0.1 * em,
        open = all.find((char) => (level(char, sign.origin[1]) || (char.origin[1] > sign.origin[1] && level(char, char.origin[1]) && char.origin[1] - sign.origin[1] < 1.6 * em)) &&
          char.c === "(" && char.bbox[0] - sign.bbox[2] > -0.2 * em && char.bbox[0] - sign.bbox[2] < 0.5 * em),
        close = open && all.filter((char) => level(char, open.origin[1]) && /^[()]$/.test(char.c) && char.bbox[0] > open.bbox[2]).sort((p, q) => p.bbox[0] - q.bbox[0])[0];
      if (close?.c === ")" && close.bbox[0] - open.bbox[2] < 15 * em) {
        fence = [open, close];
        bar = { bbox: [open.bbox[2], sign.origin[1], close.bbox[0], sign.origin[1]] };
      }
    }
    if (!bar) continue;
    const [x0, y, x1] = bar.bbox;
    let under = all.filter((char) => char !== sign && char.c.trim() && (char.bbox[0] + char.bbox[2]) / 2 > x0 - 0.5 &&
      (char.bbox[0] + char.bbox[2]) / 2 < x1 + 0.5 && char.origin[1] > y + 0.3 * char.size && char.origin[1] < y + 3.5 * em);
    // (Brackets end where no rule does: the rows between them stand within
    // an em and a half of each other, the next line of text further down.)
    if (fence) {
      const rows = under.filter((char) => char.size >= 0.8 * em).map((char) => char.origin[1]).sort((p, q) => p - q),
        gap = rows.findIndex((row, k) => k && row - rows[k - 1] > 1.5 * em);
      if (gap > 0) under = under.filter((char) => char.origin[1] < rows[gap] - 0.5 * em);
    }
    if (!under.length) continue;
    // (A mapped sign over a single row is read below, on that row, and one
    // over a case fraction by the display rules.)
    const full = under.filter((char) => char.size >= 0.9 * em);
    if (!fence && sign.c === "√" && full.every((char) => Math.abs(char.origin[1] - full[0].origin[1]) <= 0.25 * em)) continue;
    const foot = [(sign.bbox[0] + sign.bbox[2]) / 2, Math.max(...under.map((char) => char.origin[1] + 0.25 * char.size))], top = [x0, y], end = [x1, y];
    // (A fraction bar under it may be an image one pixel tall.)
    const masks = (evidence.images ?? []).map((image) => ({ bbox: image.visibleBox ?? image.bbox })).filter(({ bbox }) => bbox && bbox[3] - bbox[1] <= 1.2);
    const found = radicandOf(raw, foot, top, end, [...evidence.paths, ...masks]);
    if (!found) continue;
    if (fence) {
      // Brackets around one row (∫ √(4 + x²) dx) stay, in their row's line:
      // the sign, alone on a line of its own height, stands before them.
      if (found[0] !== null) {
        const row = raw[found[0]];
        if (ink.length !== 1 || row.indexOf(fence[0]) < 0 || row.indexOf(fence[1]) < row.indexOf(fence[0])) continue;
        delete raw[id];
        delete evidence.pageText.lines[id];
        // (Everything the line holds between them: a sign whose font box
        // is taller than the row's, a script.)
        placeSign(evidence, found[0], row.slice(row.indexOf(fence[0]), row.indexOf(fence[1]) + 1), sign.bbox[0], [fence[0].bbox[0], y], foot, [fence[1].bbox[2], y]);
        continue;
      }
      // Around a fraction the sign and its brackets leave their lines,
      // which must be their spans' characters one for one.
      const gone = [sign, ...fence], holders = Object.keys(raw).filter((key) => raw[key].some((char) => gone.includes(char)));
      if (holders.some((key) => {
        const line = evidence.pageText.lines[key];
        return !line || line.spans.reduce((sum, span) => sum + Array.from(span.text).length, 0) !== raw[key].length ||
          line.spans.some((span) => span.decoded_text != null && Array.from(span.decoded_text).length !== Array.from(span.text).length);
      })) continue;
      for (const key of holders) {
        const line = evidence.pageText.lines[key];
        let at = 0;
        line.spans = line.spans.flatMap((span) => {
          const own = raw[key].slice(at, at += Array.from(span.text).length), keep = (text) => Array.from(text).filter((_, k) => !gone.includes(own[k])).join("");
          const text = keep(span.text);
          return text.length ? [{ ...span, text, ...(span.decoded_text != null ? { decoded_text: keep(span.decoded_text) } : {}) }] : [];
        });
        raw[key] = raw[key].filter((char) => !gone.includes(char));
        if (!raw[key].some((char) => char.c.trim())) {
          delete raw[key];
          delete evidence.pageText.lines[key];
        } else line.text = line.spans.map((span) => span.text).join("").trim();
      }
      placeSign(evidence, null, found[1], sign.bbox[0], top, foot, end);
      continue;
    }
    delete raw[id];
    delete evidence.pageText.lines[id];
    placeSign(evidence, found[0], found[1], sign.bbox[0], top, foot, end);
  }
  for (const sign of all) {
    if (sign.c !== "√" || sign.font === "drawn outline" || sign.extent != null || !sign.bbox) continue;
    const em = sign.size;
    const bar = thin.filter(({ bbox: [x0, y0, x1] }) => Math.abs(x0 - sign.bbox[2]) < 0.2 * em && x1 > sign.bbox[2] + 0.2 * em &&
      (Math.abs(y0 - sign.bbox[1]) < 0.25 * em || Math.abs(y0 - sign.origin[1]) < 0.1 * em))
      .sort((p, q) => q.bbox[2] - p.bbox[2])[0];
    if (!bar) continue;
    const [x0, y, x1] = bar.bbox;
    const under = all.filter((char) => {
      const middle = (char.bbox[0] + char.bbox[2]) / 2;
      return char !== sign && char.c.trim() && middle > x0 - 0.5 && middle < x1 + 0.5 && char.origin[1] > y + 0.3 * char.size &&
        char.origin[1] < y + 1.3 * em && char.size <= 1.25 * em;
    });
    const full = under.filter((char) => char.size >= 0.8 * em);
    if (!full.length || full.some((char) => Math.abs(char.origin[1] - full[0].origin[1]) > 0.25 * em)) continue;
    // (Scripts stand on the row's glyphs: within 0.9 em of its baseline.)
    const radicand = under.filter((char) => Math.abs(char.origin[1] - full[0].origin[1]) <= 0.9 * em);
    for (const char of radicand) char.radical = true;
    sign.extent = x1;
    // The sign stands on its radicand's baseline, as a drawn one does (a
    // sign alone on its line is then a run of the radicand's row).
    // Its line then joins the line that opens with the radicand ("√" and
    // "3, find the speed …"), the joined line keeping that line's height.
    const baseline = full[0].origin[1], id = Object.keys(raw).find((key) => raw[key].includes(sign)), line = evidence.pageText.lines[id];
    // A small 3 or 4 in the sign's own line, over its crook, is its index
    // (the 3 of ∛(2 + 18 ln 3 − q)): the sign is ∛ or ∜ and the digit leaves.
    const index = line && raw[id].find((char) => char !== sign && /^[34]$/.test(char.c) && char.size < 0.7 * em &&
      char.bbox[0] >= sign.bbox[0] - 0.3 * em && char.bbox[2] <= sign.bbox[2] + 0.1 * em && char.origin[1] < baseline - 0.2 * em);
    if (index && raw[id].every((char) => char === sign || char === index || !char.c.trim())) {
      const texts = line.spans.map((span) => Array.from(span.text));
      if (texts.reduce((sum, text) => sum + text.length, 0) === raw[id].length &&
          line.spans.every((span, n) => span.decoded_text == null || Array.from(span.decoded_text).length === texts[n].length)) {
        let at = 0;
        const root = index.c === "3" ? "∛" : "∜";
        line.spans = line.spans.flatMap((span, n) => {
          const chars = raw[id].slice(at, at += texts[n].length), edit = (list) => list.map((c, k) => (chars[k] === sign ? root : c)).filter((_, k) => chars[k] !== index).join("");
          const text = edit(texts[n]);
          return text.length ? [{ ...span, text, ...(span.decoded_text != null ? { decoded_text: edit(Array.from(span.decoded_text)) } : {}) }] : [];
        });
        raw[id] = raw[id].filter((char) => char !== index);
        sign.c = root;
        line.text = line.spans.map((span) => span.text).join("").trim();
      }
    }
    if (!line || !raw[id].every((char) => char === sign || !char.c.trim())) continue;
    for (const span of line.spans) if (Math.abs(span.origin[1] - sign.origin[1]) < 0.01) span.origin = [span.origin[0], baseline];
    sign.origin = [sign.origin[0], baseline];
    const first = radicand.reduce((p, q) => (q.bbox[0] < p.bbox[0] ? q : p)),
      key = Object.keys(raw).find((other) => raw[other].find((char) => char.c.trim()) === first), host = evidence.pageText.lines[key];
    if (!host || key === id) continue;
    const ordered = glyphOrder([[line, raw[id]], [host, raw[key]]]);
    if (!ordered) continue;
    host.spans = ordered.spans;
    host.text = host.spans.map((span) => span.text).join("").trim();
    host.bbox = [Math.min(host.bbox[0], sign.bbox[0]), host.bbox[1], host.bbox[2], host.bbox[3]];
    raw[key] = ordered.chars;
    delete evidence.pageText.lines[id];
    delete raw[id];
  }
}

export function readRadicals(evidence) {
  const raw = evidence.pageText?.raw;
  if (!raw) return;
  let pieces = evidence.paths.flatMap((path) => polylines(path) ?? []);
  const read = new Set(),
    filled = new Set();
  for (const path of evidence.paths) {
    const shape = filledRadical(path);
    const found = shape && radicandOf(raw, shape.foot, shape.top, shape.end, evidence.paths);
    if (!found) continue;
    placeSign(evidence, found[0], found[1], shape.left, shape.top, shape.foot, shape.end);
    filled.add(path);
  }
  // (The same outline stroked as well as filled is the same sign.)
  // (So are its strokes drawn one by one, each along the outline's edges.)
  const outlines = new Map([...filled].map((sign) => {
    const [a, b, c, d, e, f] = sign.matrix ?? [1, 0, 0, 1, 0, 0];
    return [sign, sign.segments.filter(([op]) => op !== "Z").map(([, x, y]) => [a * x + c * y + e, b * x + d * y + f])];
  }));
  const onEdge = ([x, y], points) => points.some((p, k) => {
    const q = points[(k + 1) % points.length], dx = q[0] - p[0], dy = q[1] - p[1],
      t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - p[0] - t * dx, y - p[1] - t * dy) <= 0.8;
  });
  const stroke = (path, sign) => {
    const parts = polylines(path);
    return Boolean(parts?.length) && path.bbox.every((v, k) => (k < 2 ? v >= sign.bbox[k] - 0.8 : v <= sign.bbox[k] + 0.8)) &&
      parts.every((part) => part.points.every((point) => onEdge(point, outlines.get(sign))));
  };
  const copy = (path) => path.bbox && [...filled].some((sign) => (sign.bbox.every((v, k) => Math.abs(v - path.bbox[k]) <= 0.3) &&
    Math.abs(sign.segments.length - (path.segments?.length ?? 0)) <= 3) || stroke(path, sign));
  // (Those strokes are no second sign.)
  if (filled.size) {
    evidence.paths = evidence.paths.filter((path) => !filled.has(path) && !copy(path));
    const kept = new Set(evidence.paths);
    pieces = pieces.filter((piece) => kept.has(piece.path));
  }
  for (const piece of pieces) {
    const points = piece.points;
    if (points.length < 3 || read.has(piece)) continue;
    const [foot, top, end] = points.slice(-3),
      rise = [top[0] - foot[0], foot[1] - top[1]];
    // Steep rising stroke, then the overbar running right.
    if (!(rise[0] > 0 && rise[1] >= rise[0] * 2 && Math.abs(end[1] - top[1]) <= 0.2 && end[0] - top[0] >= 2)) continue;
    const found = radicandOf(raw, foot, top, end, evidence.paths);
    if (!found) continue;
    // The hook: up to two strokes chained back from the foot.
    const hook = [];
    let joint = foot;
    for (let step = 0; step < 2; step++) {
      const next = pieces.find((other) =>
        other !== piece && !hook.includes(other) && !read.has(other) &&
        near(other.points.at(-1), joint) && other.points.every(([x, y]) => x <= foot[0] + 0.5 && y >= top[1]));
      if (!next) break;
      hook.push(next);
      joint = next.points[0];
    }
    for (const part of [piece, ...hook]) read.add(part);
    const left = Math.min(foot[0], ...hook.flatMap((part) => part.points.map(([x]) => x)));
    placeSign(evidence, found[0], found[1], left, top, foot, end);
  }
  nestSigns(raw);
  printedSigns(evidence);
  if (!read.size) return;
  // Drop read strokes; a path keeps any strokes that were not read.
  const byPath = new Map();
  for (const piece of pieces) {
    if (!byPath.has(piece.path)) byPath.set(piece.path, []);
    byPath.get(piece.path).push(piece);
  }
  evidence.paths = evidence.paths.flatMap((path) => {
    const parts = byPath.get(path);
    if (!parts?.some((part) => read.has(part))) return [path];
    const kept = parts.filter((part) => !read.has(part));
    if (!kept.length) return [];
    const xs = kept.flatMap((part) => part.points.map(([x]) => x)),
      ys = kept.flatMap((part) => part.points.map(([, y]) => y));
    const bbox = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
      clip = path.visibleBox;
    return [{
      ...path,
      segments: kept.flatMap((part) => part.segments),
      bbox,
      // What stays visible is the kept strokes within the old clip.
      ...(clip ? { visibleBox: [Math.max(bbox[0], clip[0]), Math.max(bbox[1], clip[1]), Math.min(bbox[2], clip[2]), Math.min(bbox[3], clip[3])] } : {}),
    }];
  });
}
