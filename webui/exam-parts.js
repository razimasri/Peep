import { questionMarks } from "./question-summary.js";

// Paths, not onscreen indices, identify the selected branches across reads.
// Keep each shared stem once, without its whole-question mark allocation.
export function examParts(parts, paths) {
  if (!paths.length) return parts;
  const found = new Set();
  function prune(nodes) {
    return nodes.flatMap(part => {
      if (paths.includes(part.path)) {
        found.add(part.path);
        return [part];
      }
      const children = prune(part.parts);
      return children.length ? [{ ...part, marks: null, parts: children }] : [];
    });
  }
  const result = prune(parts);
  if (found.size !== paths.length) throw new Error("Selected parts unavailable.");
  return result;
}

export function partSelection(parts, paths) {
  const selected = examParts(parts, paths);
  return { paths, marks: questionMarks(selected) };
}

export const partNames = paths => paths.map(path => path.split("/").map(label => `(${label})`).join("")).join(", ");
