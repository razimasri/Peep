// What the Examiner reports and Grade thresholds workspaces share: the chosen
// syllabus, the teacher's own list of them, and the series documents of one.
import { button, element, sessionLabel } from "./ui.js";
import { versions } from "./whiskers/versions.js";

const qualifications = { AS_A_LEVEL: "AS & A Level", O_LEVEL: "O Level", LOWER_SECONDARY: "Lower Secondary", PRIMARY: "Primary" };
const chosenKey = "peep:series-subject", mineKey = "peep:series-subjects";
const stored = (key, otherwise) => { try { return JSON.parse(localStorage.getItem(key)) ?? otherwise; } catch { return otherwise; } };
const store = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* the choice lasts for this page */ } };
let chosen = stored(chosenKey, ""), mine = stored(mineKey, []);

export const remembered = stored, remember = store;
export const seriesName = ({ board = "Cambridge", series, year }) => `${sessionLabel(board, series)} ${year}`;

// A syllabus chooser in `host`, with a row of the teacher's own syllabuses.
// kind: "thresholds" or "reports", the count that lists a syllabus here.
export function syllabusChooser(host, kind, changed) {
  let subjects = [];
  const idOf = ({ board, code }) => board + " " + code;
  const nameOf = ({ code, subject, qualification }) => [code, subject, qualification && `(${qualifications[qualification] ?? qualification})`].filter(Boolean).join(" ");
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
      const node = button([subject.code, subject.subject].filter(Boolean).join(" "), () => choose(idOf(subject)));
      node.setAttribute("aria-pressed", idOf(subject) === chosen);
      return node;
    }));
  }

  return {
    get current() { return subjects.find(subject => idOf(subject) === chosen); },
    load(list) {
      subjects = list.filter(subject => subject[kind]);
      host.hidden = !subjects.length;
      if (subjects.length && !subjects.some(subject => idOf(subject) === chosen))
        chosen = subjects.map(idOf).find(id => mine.includes(id)) ?? idOf(subjects[0]);
      render();
    },
  };
}

// Reads documents of a syllabus from their originals, one at a time, keeping
// each reading for this page. A sheet saved with a current reading needs none.
const readings = new Map();
export async function readDocument(client, bank, document) {
  if (document.thresholds?.version === versions().components.threshold_layout) return document.thresholds;
  if (!readings.has(document.sha256)) {
    const reading = (async () => {
      const file = await bank.files.repositoryFile(document.path);
      // A sheet's saved reading, though from an older reader, still shows.
      if (!file && document.thresholds) return document.thresholds;
      if (!file) throw new Error("The original isn’t included in this library.");
      return client.readSeries(file, document.kind);
    })();
    readings.set(document.sha256, reading);
    reading.catch(() => readings.delete(document.sha256));
  }
  return readings.get(document.sha256);
}
