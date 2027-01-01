// What the Examiner reports and Grade thresholds workspaces share: the chosen
// syllabus, the teacher's own list of them, and the series documents of one.
import { button, element, languageName, sessionLabel, syllabusLabel } from "./ui.js";
import { versions } from "./whiskers/versions.js";

const qualifications = { AS_A_LEVEL: "AS & A Level", O_LEVEL: "O Level", LOWER_SECONDARY: "Lower Secondary", PRIMARY: "Primary", IBDP: "IB Diploma", IB_DP: "IB Diploma" };
const chosenKey = "peep:series-subject", mineKey = "peep:series-subjects";
const stored = (key, otherwise) => { try { return JSON.parse(localStorage.getItem(key)) ?? otherwise; } catch { return otherwise; } };
const store = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* the choice lasts for this page */ } };
let chosen = stored(chosenKey, ""), mine = stored(mineKey, []);

export const remembered = stored, remember = store;
export const seriesName = ({ board = "Cambridge", series, year }) => `${sessionLabel(board, series)} ${year}`;

// What tells one of a session's reports from another: its level or subject, time
// zone and language.
export const documentName = (document) => [seriesName(document), { H: "Higher level", S: "Standard level" }[document.part] ?? (document.partName || document.part),
  document.zone?.replace(/^TZ/, "Time zone "), document.language && languageName(document.language)].filter(Boolean).join(" · ");
export const subjectName = ({ board, code, subject }) => board === "IB" ? syllabusLabel(board, code, subject) : [code, subject].filter(Boolean).join(" ");

// A syllabus chooser in `host`, with a row of the teacher's own syllabuses.
// kind: "thresholds" or "reports", the count that lists a syllabus here.
export function syllabusChooser(host, kind, changed) {
  let subjects = [];
  const idOf = ({ board, code }) => board + " " + code;
  const nameOf = ({ qualification, ...subject }) => [subjectName(subject), qualification && `(${qualifications[qualification] ?? qualification})`].filter(Boolean).join(" ");
  const select = element("select");
  const label = element("label", "Syllabus", "syllabus-field");
  label.append(select);
  const star = button("", () => {
    mine = mine.includes(chosen) ? mine.filter(id => id !== chosen) : [...mine, chosen];
    store(mineKey, mine);
    render();
  });
  const row = element("div", "", "my-syllabuses");
  row.setAttribute("role", "group");
  row.setAttribute("aria-label", "My syllabuses");
  host.replaceChildren(label, star, row);
  const choose = (id) => { chosen = id; store(chosenKey, id); render(); changed(); };
  select.onchange = () => choose(select.value);

  function render() {
    const option = (subject) => new Option(nameOf(subject), idOf(subject));
    const own = subjects.filter(subject => mine.includes(idOf(subject)));
    const group = (name, list) => { const node = element("optgroup"); node.label = name; node.append(...list.map(option)); return node; };
    const rest = subjects.filter(subject => !own.includes(subject));
    select.replaceChildren(...(own.length ? [group("My syllabuses", own), group("All syllabuses", rest)] : rest.map(option)));
    select.value = chosen;
    star.textContent = mine.includes(chosen) ? "Remove from my syllabuses" : "Add to my syllabuses";
    row.hidden = !own.length;
    row.replaceChildren(...own.map(subject => {
      const node = button(subjectName(subject), () => choose(idOf(subject)));
      node.setAttribute("aria-pressed", idOf(subject) === chosen);
      return node;
    }));
  }

  return {
    get current() { return subjects.find(subject => idOf(subject) === chosen); },
    load(list) {
      subjects = list.filter(subject => subject[kind]);
      // Boards in turn; IB, whose codes are not shown, by name.
      subjects.sort((a, b) => a.board.localeCompare(b.board) || (a.board === "IB" ? subjectName(a).localeCompare(subjectName(b)) : 0));
      host.hidden = !subjects.length;
      if (subjects.length && !subjects.some(subject => idOf(subject) === chosen))
        chosen = subjects.map(idOf).find(id => mine.includes(id)) ?? idOf(subjects[0]);
      render();
    },
  };
}

// Reads documents of a syllabus from their originals, one at a time, keeping
// each reading for this page. A sheet saved with a current reading needs none.
// what: "thresholds" or "comments"; an IB report holds both.
const readings = new Map();
export async function readDocument(client, bank, document, what) {
  const ib = document.board === "IB", thresholds = what === "thresholds" && document.thresholds;
  if (thresholds && thresholds.version === versions().components[ib ? "ib_report_layout" : "threshold_layout"]) return thresholds;
  const key = what + document.sha256;
  if (!readings.has(key)) {
    const reading = (async () => {
      const file = await bank.files.repositoryFile(document.path);
      // A sheet's saved reading, though from an older reader, still shows.
      if (!file && thresholds) return thresholds;
      if (!file) throw new Error("The original isn’t included in this library.");
      return client.readSeries(file, !ib ? document.kind : what === "thresholds" ? "ib_boundaries" : "ib_report");
    })();
    readings.set(key, reading);
    reading.catch(() => readings.delete(key));
  }
  return readings.get(key);
}
