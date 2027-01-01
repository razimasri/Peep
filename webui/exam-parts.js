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

// A link may cover a whole branch. Otherwise check marked children too:
// an answer to (a) must not hide a missing answer to (b).
export function missingAnswers(parts, paths, links) {
  if (!links.length && !paths.length) return [""];
  const missing = [];
  function visit({ path, marks, parts }) {
    if (links.some(link => link.part === path)) return;
    if (path && (marks > 0 || paths.includes(path)) && !links.some(link => link.part?.startsWith(path + "/"))) {
      missing.push(path);
      return;
    }
    parts.forEach(visit);
  }
  parts.forEach(visit);
  return missing;
}

// "part-2/a/i" is (a)(i) of a question's printed Part 2.
export const partPathName = path => path.replace(/^part-(\d+|[a-z])(?:\/|$)/, (_, part) => `Part ${part.toUpperCase()} `).trim();

export const partNames = paths => paths.map(path => path.split("/").map(label =>
  label.startsWith("part-") ? `Part ${label.slice(5).toUpperCase()} ` : `(${label})`).join("").trim()).join(", ");
