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
    if (!Number.isInteger(number) || number < 1 || number > provider.pageCount) {
      throw new RangeError("Invalid evidence page: " + number);
    }
    if (!pages.has(number)) {
      const pending = provider.readPage(number).then(evidence => {
        let inputs;
        return {
          evidence,
          tables(settings = {}) {
            inputs ??= tableInputs(evidence);
            const result = findTables(inputs, settings);
            result.whiskers = result.tables.map(({ bbox, values, cell_boxes }) => ({
              bbox, cells: values, cell_boxes,
            }));
            return result;
          },
        };
      }).catch(error => {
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
    release(number) { pages.delete(number); },
    close() {
      closing ??= Promise.allSettled(pages.values()).then(() => {
        pages.clear();
        return provider.close();
      });
      return closing;
    },
  };
}
