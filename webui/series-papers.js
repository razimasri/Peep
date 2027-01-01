// Which papers a printed threshold row or a report's comments are on, and which
// report stands for a session that has several. Cambridge names a paper by the
// first digit of its component ("42" is Paper 4). IB names one by level and
// number ("HP1"); what is set at both levels counts under each, and a report on
// one level ("Mathematics HL") gives its level to papers printed without one.
const levels = { H: "Higher level", S: "Standard level" };

// row: a table's row or a report's paper. → [{ key, name }]
export function placesOf(row, { part = "", partName = "" } = {}) {
  if (row.paper == null) return row.label.split("+").map((label) => ({ key: label[0], name: "Paper " + label[0] }));
  if (!row.paper) return [{ key: "session", name: row.name }];
  const overall = row.paper.startsWith("overall");
  const [, own, rest] = overall ? [null, row.paper.slice(7), "overall"] : /^([BHS]?)(P\d.*|IA|-.+)$/.exec(row.paper) ?? [null, "", row.paper];
  const level = own || (levels[part] ? part : ""), base = overall ? "Overall grade" : row.name.replace(/^(?:Higher and standard|Higher|Standard) level /, "");
  // An essay's report is on one subject, whose boundaries are its own.
  const subject = part && !levels[part] ? part : "";
  return (level === "B" ? ["H", "S"] : [level]).map((each) => {
    const name = !each ? base : overall ? `${base}, ${levels[each].toLowerCase()}` : `${levels[each]} ${base[0].toLowerCase()}${base.slice(1)}`;
    return { key: each + rest + (subject && ":" + subject), name: name[0].toUpperCase() + name.slice(1) + (subject && ` (${partName || subject})`) };
  });
}

// IB publishes a session's report in several languages: each in the language asked
// for, then English, then whichever there is. One in a further language is added only
// for a time zone not covered yet; without a printed zone it repeats the others.
export function oneLanguage(documents, language = "") {
  const rank = (document) => document.language === language ? 0 : document.language ? 2 : 1, chosen = new Set();
  const sessions = Map.groupBy(documents.filter(({ board }) => board === "IB"), ({ year, series, part }) => [year, series, part].join("|"));
  for (const session of sessions.values()) {
    const taken = [];
    for (const document of [...session].sort((a, b) => rank(a) - rank(b)))
      if (!taken.some((each) => each.zone === document.zone || (rank(each) < rank(document) && (!each.zone || !document.zone)))) taken.push(document);
    for (const document of taken) chosen.add(document);
  }
  return documents.filter((document) => document.board !== "IB" || chosen.has(document));
}

// The documents whose grade tables stand for a syllabus: threshold sheets, and
// IB reports, which print theirs.
export const thresholdSources = (documents) => oneLanguage(documents.filter(({ kind, board, thresholds }) => kind === "grade_threshold" || (board === "IB" && thresholds?.tables?.length)));
