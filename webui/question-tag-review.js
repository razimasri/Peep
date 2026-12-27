// The syllabus tags of the question shown, under it in the Preview: each part's
// points with the tagger's reason, and a person's Accept or Reject. A rejected
// tag leaves search and the By syllabus tree; a proposal counts until then.
import { button, element } from "./ui.js";

const RELATIONS = { primary: "Main point", supporting: "Also needed", alternative: "One accepted answer", combination: "Needed together" };
const ORIGINS = { ai: "AI", rule: "Rule", manual: "Person", import: "Imported", crosswalk: "From a linked syllabus" };
const STATES = { approved: "Accepted", rejected: "Rejected" };

// target: the <details> for it. tags: syllabus-tags.js questionTags. review:
// async ([{ id, state }]) saves verdicts, or null where the library is read only.
// add: opens the point picker for a tag of the person's own, or null where
// the library holds no points of the question's syllabus. outside: the parts on
// content a syllabus does not have (syllabus-tags.js outsideMarks).
export function showQuestionTags(target, tags, { review, add, partName, outside = [] }) {
  target.hidden = !tags.length && !outside.length && !(review && add);
  if (target.hidden) return target.replaceChildren();
  const count = (state) => tags.filter((tag) => tag.state === state).length;
  const parts = [count("approved") && `${count("approved")} accepted`, count("rejected") && `${count("rejected")} rejected`,
    count("proposed") && `${count("proposed")} to review`].filter(Boolean);
  const status = element("p", "", "muted");
  status.setAttribute("role", "status");
  const act = (control, verdicts) => async () => {
    for (const each of target.querySelectorAll("button")) each.disabled = true;
    status.textContent = "Saving…";
    try { await review(verdicts); } catch (error) {
      status.textContent = "Could not save. " + error.message;
      for (const each of target.querySelectorAll("button")) each.disabled = false;
    }
  };
  const body = [];
  const proposed = tags.filter((tag) => tag.state === "proposed");
  if (review && proposed.length > 1) {
    const all = button(`Accept all ${proposed.length} to review`, null);
    all.onclick = act(all, proposed.map(({ id }) => ({ id, state: "approved" })));
    body.push(all);
  }
  if (review && add) {
    const own = button("Add a tag…", add);
    own.title = "Tag a part of this question with a syllabus point yourself";
    body.push(own);
  }
  if (outside.length) {
    body.push(element("h3", "Not in the syllabus now"));
    for (const { part, board, code, first, topic, partly } of outside) {
      const row = element("div", "", "tag-row"), words = element("div", "", "tag-words");
      words.append(element("strong", `${part ? partName(part) : "Whole question"}: ${topic}`),
        element("span", `${partly ? "Partly outside" : "Outside"} ${board} ${code} for exams from ${first} · AI`, "muted"));
      row.append(words);
      if (!partly) row.title = "Tag this part with a point of the syllabus to take this mark away";
      body.push(row);
    }
  }
  let part;
  for (const tag of tags) {
    if (tag.part !== part) {
      part = tag.part;
      body.push(element("h3", part ? partName(part) : "Whole question"));
    }
    const row = element("div", "", "tag-row");
    row.dataset.state = tag.state;
    const words = element("div", "", "tag-words");
    const name = element("strong", tag.label);
    name.title = [tag.syllabus, ...tag.above, tag.text].filter(Boolean).join(" › ");
    const kind = tag.kind.replace(/_/g, " ");
    const facts = [tag.above.join(" › ") || kind[0].toUpperCase() + kind.slice(1), RELATIONS[tag.relation], ORIGINS[tag.origin] + (tag.confidence == null ? "" : ` ${Math.round(tag.confidence * 100)}%`)];
    words.append(name, element("span", facts.filter(Boolean).join(" · "), "muted"));
    if (tag.rationale) words.append(element("span", tag.rationale, "tag-reason"));
    row.append(words);
    const tools = element("div", "", "tag-tools");
    if (STATES[tag.state]) tools.append(element("span", STATES[tag.state], "tag-state"));
    if (review) {
      const verdict = (label, state, title) => {
        const control = button(label, null);
        control.title = title;
        control.onclick = act(control, [{ id: tag.id, state }]);
        tools.append(control);
      };
      if (tag.state === "proposed") {
        verdict("Accept", "approved", "This part is about this point");
        verdict("Reject", "rejected", "This part is not about this point: leave it out of search and By syllabus");
      } else verdict("Undo", "proposed", "Take this verdict back");
    }
    row.append(tools);
    body.push(row);
  }
  const summary = element("summary", `Syllabus · ${[...parts, outside.length && "not all in the syllabus now"].filter(Boolean).join(", ") || "no tags"}`);
  target.replaceChildren(summary, ...body, status);
}

const $ = (id) => document.getElementById(id);
const named = (printed, title) => !printed || title.startsWith(printed) ? title : `${printed} ${title}`;

// The dialog for a tag of the person's own: the part, the syllabus edition, a
// point found by its words or by what it sits under, and the relation.
// parts: the question's part paths ("" is the whole question). choices:
// syllabus-tags.js pointChoices. save: async ({ part, node, relation }).
export function openTagPicker({ parts, choices, partName, save }) {
  const dialog = $("tag-dialog"), list = $("tag-points"), search = $("tag-search"), submit = $("tag-submit"), status = $("tag-status");
  const points = new Map(choices.points.map(([id, edition, parent, kind, printed, title]) => [id, { id, edition, parent, label: named(printed, title) }]));
  for (const point of points.values()) {
    const above = points.get(point.parent);
    point.depth = above ? above.depth + 1 : 0;
    point.path = above ? [...above.path, above.label] : [];
    point.words = [...point.path, point.label].join(" ").toLocaleLowerCase();
  }
  $("tag-part").replaceChildren(...parts.map((path) => new Option(path ? partName(path) : "Whole question", path)));
  $("tag-edition").replaceChildren(...choices.editions.map(([id, first, last]) => new Option(last && last !== first ? `${first}–${last}` : String(first), id)));
  $("tag-edition").closest("label").hidden = choices.editions.length < 2;
  search.value = status.textContent = "";
  let chosen = null;
  function draw() {
    const edition = Number($("tag-edition").value), terms = search.value.toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const found = [...points.values()].filter((point) => point.edition === edition && terms.every((term) => point.words.includes(term)));
    list.replaceChildren(...found.slice(0, 400).map((point) => {
      const row = element("div", "", "tag-point");
      row.setAttribute("role", "option");
      row.setAttribute("aria-selected", String(point.id === chosen));
      // In full the points are nested as printed; found ones say where they sit.
      if (terms.length) row.append(element("span", point.label), element("span", point.path.join(" › "), "muted"));
      else { row.style.setProperty("--depth", point.depth); row.append(element("span", point.label)); }
      row.title = [...point.path, point.label].join(" › ");
      row.onclick = () => { chosen = point.id; submit.disabled = false; draw(); };
      return row;
    }));
    if (found.length > 400) list.append(element("p", `${(found.length - 400).toLocaleString()} more: type to narrow the list.`, "muted"));
    if (!found.length) list.append(element("p", "No point of this syllabus has these words.", "muted"));
    if (!found.some((point) => point.id === chosen)) { chosen = null; submit.disabled = true; }
  }
  search.oninput = $("tag-edition").onchange = draw;
  $("tag-form").onsubmit = async (event) => {
    event.preventDefault();
    if (chosen == null) return;
    submit.disabled = true;
    status.textContent = "Saving…";
    try {
      await save({ part: $("tag-part").value, node: chosen, relation: $("tag-relation").value });
      dialog.close();
    } catch (error) {
      status.textContent = "Could not save the tag. " + error.message;
      submit.disabled = false;
    }
  };
  draw();
  dialog.showModal();
  search.focus();
}
