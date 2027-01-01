// What of a page stands near a place. A page can print tens of thousands of
// shapes (a map, graph paper drawn as dots), so a reader asks this for the few
// near one rather than comparing each shape with every other. It answers with
// every item whose box meets the box asked about, perhaps more than a reader
// wants and never fewer, in the order the items were given: a reader that
// applies its own test to the answer finds what a search of them all would.
// Pure: boxes [x0, y0, x1, y1] in page points.
const CELL = 12, EDGE = 2000, WIDE = 400;
const cellOf = (v) => Math.max(-EDGE, Math.min(EDGE, Math.floor(v / CELL)));
const meets = (p, q) => p[0] <= q[2] && q[0] <= p[2] && p[1] <= q[3] && q[1] <= p[3];

// nearby(items, boxOf)(box, pad): the items whose box comes within pad of box.
// An item without a box is near nothing.
export function nearby(list, boxOf = (item) => item.bbox) {
  // (A copy: the reader may take from its own list as it goes.)
  const items = [...list], boxes = items.map(boxOf), cells = new Map(), wide = [], asked = new Uint32Array(items.length);
  const key = (x, y) => (x + EDGE) * (2 * EDGE + 1) + y + EDGE;
  let turn = 0;
  boxes.forEach((box, index) => {
    if (!box) return;
    const [x0, y0, x1, y1] = box.map(cellOf);
    // One over much of the page is asked about every time.
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > WIDE) { wide.push(index); return; }
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const at = key(x, y);
      if (cells.has(at)) cells.get(at).push(index); else cells.set(at, [index]);
    }
  });
  return ([a, b, c, d], pad = 0) => {
    const box = [a - pad, b - pad, c + pad, d + pad], [x0, y0, x1, y1] = box.map(cellOf);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > items.length) return items.filter((_, index) => boxes[index] && meets(boxes[index], box));
    const found = [];
    turn++;
    const add = (index) => {
      if (asked[index] === turn) return;
      asked[index] = turn;
      if (meets(boxes[index], box)) found.push(index);
    };
    wide.forEach(add);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) cells.get(key(x, y))?.forEach(add);
    return found.sort((p, q) => p - q).map((index) => items[index]);
  };
}

// Things kept by their place along one direction (the height of a level line),
// for a reader that adds to them as it goes. first(at, within, test): the first
// added within less than 1 of a place that passes the test, or undefined;
// all(at): every one that may be within 1, in the order added.
export function rowsOf(items = [], place) {
  const rows = new Map();
  let count = 0;
  const add = (at, item) => { const key = Math.round(at), entry = { at, item, order: count++ }; if (rows.has(key)) rows.get(key).push(entry); else rows.set(key, [entry]); };
  const around = (at) => { const key = Math.round(at); return [key - 1, key, key + 1].map((near) => rows.get(near) ?? []); };
  for (const item of items) add(place(item), item);
  return {
    add,
    first(at, within, test = () => true) {
      let best;
      for (const row of around(at)) {
        const found = row.find((entry) => Math.abs(entry.at - at) <= within && test(entry.item));
        if (found && !(best?.order < found.order)) best = found;
      }
      return best?.item;
    },
    all: (at) => around(at).flat().sort((a, b) => a.order - b.order).map(({ item }) => item),
  };
}

// Places kept as a reader goes, to tell whether a new one is there already.
// add(at, item): keeps an item at a place, or moves one kept before, which
// stays in its turn; near(at): every item that may lie within `reach`, in the
// order first added, for the reader's own test.
export function placesOf(reach) {
  const cells = new Map(), kept = new Map(), cell = (v) => Math.floor(v / reach);
  return {
    add(at, item) {
      const key = cell(at[0]) + "," + cell(at[1]), entry = kept.get(item) ?? { item, order: kept.size };
      if (entry.key === key) return;
      if (entry.key) cells.set(entry.key, cells.get(entry.key).filter((one) => one !== entry));
      entry.key = key;
      kept.set(item, entry);
      if (cells.has(key)) cells.get(key).push(entry); else cells.set(key, [entry]);
    },
    near([x, y]) {
      const found = [], [cx, cy] = [cell(x), cell(y)];
      for (let i = cx - 1; i <= cx + 1; i++) for (let j = cy - 1; j <= cy + 1; j++) for (const entry of cells.get(i + "," + j) ?? []) found.push(entry);
      return found.sort((p, q) => p.order - q.order).map(({ item }) => item);
    },
  };
}
