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
