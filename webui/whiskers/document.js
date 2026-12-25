import { findTables, tableInputs } from "./tables.js";

/**
 * One owner per open source, shared by all consumers of that extraction.
 * Release only after the last consumer of a page; never retain a failed read.
 * @template {import("./evidence.js").PageEvidence} Page
 * @param {import("./evidence.js").EvidenceProvider<Page>} provider
 */
export function evidenceDocument(provider) {
  const pages = new Map();
  let closing;

  function page(number) {
    if (closing) throw new Error("Evidence document closed");
    if (
      !Number.isInteger(number) ||
      number < 1 ||
      number > provider.pageCount
    ) {
      throw new RangeError("Invalid evidence page: " + number);
    }
    if (!pages.has(number)) {
      const pending = provider
        .readPage(number)
        .then((evidence) => {
          let inputs;
          return {
            evidence,
            tables(settings = {}) {
              inputs ??= tableInputs(evidence);
              const result = findTables(inputs, settings);
              result.whiskers = result.tables.map(
                ({ bbox, values, cell_boxes }) => ({
                  bbox,
                  cells: values,
                  cell_boxes,
                }),
              );
              return result;
            },
          };
        })
        .catch((error) => {
          if (pages.get(number) === pending) pages.delete(number);
          throw error;
        });
      pages.set(number, pending);
    }
    return pages.get(number);
  }

  return {
    pageCount: provider.pageCount,
    page,
    // The shapes of symbols read as internal characters (unread-symbols.js).
    symbols: () => provider.symbols?.() ?? null,
    async capturePage(number, box, options) {
      if (!provider.capturePage)
        throw new Error(
          "This evidence provider does not support vector capture.",
        );
      if (
        !Array.isArray(box) ||
        box.length !== 4 ||
        !box.every(Number.isFinite) ||
        box[2] <= box[0] ||
        box[3] <= box[1]
      ) {
        throw new Error("Invalid vector capture region.");
      }
      await page(number);
      return provider.capturePage(number, box, options);
    },
    // A grey picture { width, height, data, box } of a page region.
    async renderRegion(number, box, scale = 4) {
      if (!provider.renderRegion)
        throw new Error("This evidence provider does not draw page regions.");
      if (pages.has(number)) await pages.get(number);
      return provider.renderRegion(number, box, scale);
    },
    release(number) {
      pages.delete(number);
      provider.release?.(number);
    },
    close() {
      closing ??= Promise.allSettled(pages.values()).then(() => {
        pages.clear();
        return provider.close();
      });
      return closing;
    },
  };
}
