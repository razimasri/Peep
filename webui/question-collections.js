// A collection is a set of whole questions, not a frozen exam. Resolve the
// original and printed label against this library when opening or adding it.
import { button, element } from "./ui.js";

const favourite = "favourites";
const same = (a, b) => a.original === b.original && a.label === b.label;
const describe = origin => `Q${origin.label} · ${origin.source || origin.original.slice(0, 12)}`;

export function openCollections({ store, selected, lookup, inspect, append }) {
  const dialog = element("dialog", "", "question-collections");
  dialog.setAttribute("aria-label", "Question collections");
  const header = element("header", "", "panel-header"), body = element("div", "", "dialog-body");
  header.append(element("h2", "Question collections"), button("Close", () => dialog.close()));
  const picker = element("select"), manage = element("div", "", "actions"), list = element("ol");
  picker.setAttribute("aria-label", "Collection");
  const status = element("p", "", "muted");
  status.setAttribute("role", "status");
  let active = favourite, busy = false;
  const groups = () => store.schemes.collections;
  const favourites = () => ({ id: favourite, name: "Favourites", refs: [] });
  const current = () => groups().find(group => group.id === active) ?? favourites();
  const action = (label, run) => button(label, async () => {
    if (busy) return;
    busy = true;
    picker.disabled = true;
    status.textContent = "Working…";
    try { await run(); }
    catch (error) { status.textContent = error.message; }
    finally { picker.disabled = busy = false; }
  });
  async function change(edit) {
    store.change(({ collections }) => {
      let group = collections.find(group => group.id === active);
      if (!group && active === favourite) { group = favourites(); collections.unshift(group); }
      if (!group) throw new Error("This collection has changed. Reopen Collections.");
      edit(group, collections);
    });
    draw();
    await store.flush();
    status.textContent = store.note || store.location;
  }
  const rename = action("Rename", () => nameGroup(true)), create = action("New collection", () => nameGroup(false));
  function nameGroup(rename) {
    const name = prompt(rename ? "Rename collection" : "New collection name", rename ? current().name : "")?.trim();
    if (!name) { status.textContent = ""; return; }
    if (name.length > 100) throw new Error("Use up to 100 characters.");
    return change((group, collections) => {
      if (collections.some(other => (!rename || other !== group) && other.name.toLocaleLowerCase() === name.toLocaleLowerCase()))
        throw new Error("That collection name is already taken.");
      if (rename) group.name = name;
      else { active = crypto.randomUUID(); collections.push({ id: active, name, refs: [] }); }
    });
  }
  const remove = action("Delete", () => {
    if (!confirm(`Delete “${current().name}”? The questions and exams stay in the library.`)) { status.textContent = ""; return; }
    return change((group, collections) => { collections.splice(collections.indexOf(group), 1); active = favourite; });
  });
  const collect = action("Add selected question", async () => {
    const [question] = await lookup([{ key: selected }]);
    if (!dialog.open) return;
    if (!question?.original) throw new Error("The original could not be identified. Choose a question with an available source.");
    const origin = { original: question.original, label: String(question.label), source: question.name };
    await change(group => {
      if (group.refs.some(ref => same(ref.origin, origin))) throw new Error("This question is already in the collection.");
      group.refs.push({ origin });
    });
  });
  collect.disabled = !selected;
  async function use(refs, open = false) {
    const questions = (await lookup(refs)).filter(Boolean);
    if (!dialog.open) return;
    if (!questions.length) throw new Error("The questions could not be matched uniquely in this library.");
    if (open) { dialog.close(); inspect(questions[0]); return; }
    const added = append(questions), missing = refs.length - questions.length;
    status.textContent = `Added to the exam: ${added}. Already included: ${questions.length - added}.` +
      (missing ? ` Unavailable: ${missing}.` : "");
  }
  const all = action("Add all to exam", () => use(current().refs));
  function draw() {
    const selected = current();
    const options = [groups().find(g => g.id === favourite) ?? favourites(), ...groups().filter(g => g.id !== favourite)];
    picker.replaceChildren(...options.map(g => new Option(`${g.name} (${g.refs.length})`, g.id)));
    picker.value = active;
    rename.disabled = remove.disabled = active === favourite;
    all.disabled = !selected.refs.length;
    list.replaceChildren(...selected.refs.map(ref => {
      const li = element("li"), controls = element("div", "", "actions");
      controls.append(action("Open", () => use([ref], true)), action("Add to exam", () => use([ref])),
        action("Remove", () => change(group => { group.refs = group.refs.filter(other => !same(other.origin, ref.origin)); })));
      li.append(element("span", describe(ref.origin)), controls);
      return li;
    }));
    if (!selected.refs.length) list.append(element("p", "No questions in this collection yet.", "muted"));
  }
  picker.onchange = () => { active = picker.value; status.textContent = ""; draw(); };
  manage.append(picker, create, rename, remove);
  const actions = element("div", "", "actions");
  actions.append(collect, all);
  body.append(manage, element("p", "Collections keep whole questions and use their current reading. Adding them to the exam does not remove them here.", "muted"), actions, status, list);
  dialog.append(header, body);
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  status.textContent = store.note || store.location;
  draw();
  dialog.showModal();
  return dialog;
}
