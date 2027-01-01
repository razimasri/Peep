// Approving held library updates: many at once by file name, or one after
// comparing it with what is saved. Which updates are held, and saving them one
// after another, belong to whiskers.js.
import { activity } from "./activity.js";
import { element } from "./ui.js";

const $ = (id) => document.getElementById(id);
const plural = (count) => `${count.toLocaleString()} held ${count === 1 ? "update" : "updates"}`;

// approve: sends the keys of the chosen updates; an empty list withdraws those waiting.
export function installHeldUpdates(approve) {
  const dialog = $("held-dialog"), names = $("held-names"), status = $("held-status"), send = $("held-approve");
  // A list may be pasted whole: only the file names in it count.
  function choice() {
    const held = new Map();
    for (const update of activity.heldUpdates()) {
      const name = update.file.toLowerCase();
      held.set(name, [...held.get(name) ?? [], update.key]);
    }
    const wanted = [...new Set([...names.value.matchAll(/[^\s/\\]+\.pdf\b/gi)].map(([name]) => name))];
    // Two held papers with one name cannot be told apart here.
    const chosen = wanted.filter((name) => held.get(name.toLowerCase())?.length === 1);
    return { keys: chosen.map((name) => held.get(name.toLowerCase())[0]), others: wanted.filter((name) => !chosen.includes(name)), held: held.size };
  }
  function paint() {
    const { keys, others, held } = choice();
    send.disabled = !keys.length;
    send.textContent = keys.length ? `Approve ${plural(keys.length)}` : "Approve";
    status.textContent = [`${keys.length.toLocaleString()} of ${plural(held)} named.`,
      others.length ? `Not held, so left out: ${others.slice(0, 5).join(", ")}${others.length > 5 ? ` and ${(others.length - 5).toLocaleString()} more` : ""}.` : ""].filter(Boolean).join(" ");
    $("held-withdraw").hidden = !activity.approvedWaiting();
  }
  async function act(keys) {
    send.disabled = true;
    try {
      await approve(keys);
      names.value = "";
      dialog.close();
    } catch (error) {
      paint();
      status.textContent = "Not sent. " + error.message;
    }
  }
  $("approve-held").onclick = () => { paint(); dialog.showModal(); };
  names.oninput = paint;
  send.onclick = () => act(choice().keys);
  $("held-withdraw").onclick = () => act([]);
}

const count = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
const sameText = (a, b) => a.replace(/\s+/g, " ").trim() === b.replace(/\s+/g, " ").trim();

// What differs between a saved question and the update's: [] when nothing does.
function differences(saved, fresh) {
  const found = [];
  if (saved.label !== fresh.label) found.push("number");
  if (saved.marks !== fresh.marks) found.push("marks");
  if (JSON.stringify(saved.parts.map(p => [p.path, p.label])) !== JSON.stringify(fresh.parts.map(p => [p.path, p.label]))) found.push("parts");
  else if (JSON.stringify(saved.parts.map(p => p.marks)) !== JSON.stringify(fresh.parts.map(p => p.marks))) found.push("part marks");
  if (saved.choices.join() !== fresh.choices.join()) found.push("options");
  if (!sameText(saved.text.join(" "), fresh.text.join(" "))) found.push("text");
  return found;
}

function work({ tags, peepTags, flags, checks }) {
  return [tags && count(tags, "tag") + " by a person", peepTags && count(peepTags, "tag") + " Peep proposed",
    flags && count(flags, "flag"), checks && count(checks, "check")].filter(Boolean).join(", ");
}

// One side of a question: parts with marks, options, then its text; lines the
// other side lacks are marked.
function side(title, question, other) {
  const column = element("div", "", "compare-side");
  column.append(element("h4", title));
  if (!question) { column.append(element("p", "Not in this reading.", "muted")); return column; }
  const marks = question.marks == null ? "marks not read" : count(question.marks, "mark");
  const parts = question.parts.length > 1 ? question.parts.map(p => p.label + (p.marks == null ? "" : ` [${p.marks}]`)).join(" · ") : "";
  column.append(element("p", [marks, parts].filter(Boolean).join(" — "), "muted"));
  if (question.choices.length) column.append(element("p", "Options: " + question.choices.join(", "), "muted"));
  const theirs = new Set((other?.text ?? []).map(line => line.replace(/\s+/g, " ").trim()));
  const list = element("ol", "", "compare-text");
  for (const line of question.text) list.append(element("li", line, theirs.has(line.replace(/\s+/g, " ").trim()) ? "" : "compare-only"));
  column.append(list);
  return column;
}

// approve(keys): as installHeldUpdates. read(update, name): the comparison,
// { saved, fresh }, from the extraction worker (whiskers/held-compare.js).
export function installHeldCompare(approve, read) {
  const dialog = $("compare-dialog"), status = $("compare-status"), summary = $("compare-summary"),
    list = $("compare-list"), send = $("compare-approve"), all = $("compare-unchanged");
  let shown, asked = 0;
  function paint() {
    for (const row of list.children) row.hidden = !all.checked && row.dataset.change === "same";
  }
  all.onchange = paint;
  send.onclick = async () => {
    send.disabled = true;
    try {
      await approve([shown.key]);
      dialog.close();
    } catch (error) {
      status.textContent = "Not approved. " + error.message;
      send.disabled = false;
    }
  };
  activity.compareHeld = async (update, name) => {
    const ask = ++asked;
    shown = update;
    $("compare-title").textContent = "Compare: " + name;
    send.disabled = true;
    summary.replaceChildren();
    list.replaceChildren();
    status.textContent = "Reading the paper again… Nothing is saved.";
    if (!dialog.open) dialog.showModal();
    let result;
    try { result = await read(update, name); }
    catch (error) {
      if (ask === asked) status.textContent = "Could not compare. " + error.message;
      return;
    }
    if (ask !== asked) return;
    const { saved, fresh } = result;
    const before = new Map(saved.questions.map(q => [q.key, q])), after = new Map(fresh.questions.map(q => [q.key, q]));
    const keys = [...new Set([...before.keys(), ...after.keys()])];
    const tally = { added: 0, removed: 0, changed: 0, same: 0 };
    let lost = false;
    for (const key of keys) {
      const a = before.get(key), b = after.get(key);
      const found = a && b ? differences(a, b) : [];
      const change = !a ? "added" : !b ? "removed" : found.length ? "changed" : "same";
      tally[change]++;
      const label = (b ?? a).label || key;
      const kept = a ? work(a.work) : "";
      if (change === "removed" && kept) lost = true;
      const row = element("details", "", "compare-question");
      row.dataset.change = change;
      const head = element("summary");
      head.append(element("strong", "Question " + label), element("span",
        [{ added: "Only in the update", removed: "Only in what is saved: removed if approved", same: "Unchanged" }[change] ??
          "Changed: " + found.join(", "), kept && "Saved with " + kept].filter(Boolean).join(" · "), "muted"));
      const body = element("div", "", "compare-sides");
      body.append(side("Saved", a, b), side("Update", b, a));
      row.append(head, body);
      row.open = change !== "same" && keys.length <= 12;
      list.append(row);
    }
    const sum = q => q.questions.reduce((total, x) => total + (x.marks ?? NaN), 0);
    const marks = (q, word) => `${word} ${Number.isNaN(sum(q)) ? "marks not read" : count(sum(q), "mark")}`;
    summary.textContent = [`Saved: ${count(saved.questions.length, "question")}. Update: ${count(fresh.questions.length, "question")}.`,
      `${tally.added} added, ${tally.removed} removed, ${tally.changed} changed, ${tally.same} unchanged.`,
      `${marks(saved, "Saved")}, ${marks(fresh, "update")}; the paper is out of ${saved.total ?? "an unknown total"}.`].join(" ");
    status.textContent = fresh.status !== "succeeded" ? "The update did not read cleanly, so it cannot be approved."
      : lost ? "A question that would be removed has tags, flags or checks, so approving keeps the paper as it is."
      : "Approving reads the paper again and replaces what is saved. Tags, flags and checks stay with their questions; tags Peep proposed may be proposed again.";
    send.disabled = fresh.status !== "succeeded" || lost || !activity.heldUpdates().some(h => h.key === update.key);
    all.checked = false;
    paint();
  };
}
