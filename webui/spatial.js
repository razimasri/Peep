// Spatial decisions use one validated coordinate system. Multiple or missing
// regions remain in normal reading order until their relationship is known.
export function singleRegion(block) {
  if (block?.regions?.length !== 1) return null;
  const region = block.regions[0], box = region?.box;
  return box?.length === 4 && box.every(Number.isFinite) && box[2] > box[0] && box[3] > box[1]
    ? region : null;
}

export function samePage(a, b) {
  return Boolean(a && b && a.document != null && a.page != null &&
    a.document === b.document && a.page === b.page);
}

export function sameLine(a, b) {
  return samePage(a, b) && Math.min(a.box[3], b.box[3]) - Math.max(a.box[1], b.box[1]) >=
    Math.min(a.box[3] - a.box[1], b.box[3] - b.box[1]) * .5 &&
    (a.box[2] <= b.box[0] || b.box[2] <= a.box[0]);
}

// How far a label's text is printed turned, in degrees clockwise (0 level, -90
// reading upwards), from its spans' text matrices (y up). Records without them
// still show a quarter turn: a line of text in a box over twice as tall as its
// size, too narrow to hold it level. It is taken to read upwards, as axis
// titles do. Columns of Chinese or Japanese are not turned.
export function textTurn(spans) {
  const text = (Array.isArray(spans) ? spans : []).filter(span => /\S/.test(span.text ?? ""));
  const turns = text.map(({text_matrix: m}) => Array.isArray(m) && m.length === 4 && m.every(Number.isFinite) && (m[0] || m[1])
    ? -Math.atan2(m[1], m[0]) * 180 / Math.PI : null);
  if (turns.some(turn => turn != null)) return turns.every(turn => turn != null && Math.abs(turn - turns[0]) < 1) ? turns[0] : 0;
  const sized = text.filter(({size, bbox}) => size > 0 && bbox?.length === 4);
  const upright = ({text: t, size, bbox: b}) => b[3] - b[1] > 2 * size && b[2] - b[0] < Math.min(2, t.trim().length * .33) * size &&
    !/[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/.test(t);
  return sized.some(upright) && sized.every(({size, bbox: b}) => b[2] - b[0] < 2 * size) ? -90 : 0;
}
