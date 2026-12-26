// The syllabus tags of the question shown, under it in the Preview: each part's
// points with the tagger's reason, and a person's Accept or Reject. A rejected
// tag leaves search and the By syllabus tree; a proposal counts until then.
import { button, element } from "./ui.js";

const RELATIONS = { primary: "Main point", supporting: "Also needed", alternative: "One accepted answer", combination: "Needed together" };
const ORIGINS = { ai: "AI", rule: "Rule", manual: "Person", import: "Imported", crosswalk: "From a linked syllabus" };
const STATES = { approved: "Accepted", rejected: "Rejected" };

// target: the <details> for it. tags: syllabus-tags.js questionTags. review:
// async ([{ id, state }]) saves verdicts, or null where the library is read only.
export function showQuestionTags(target, tags, { review, partName }) {
  target.hidden = !tags.length;
  if (!tags.length) return target.replaceChildren();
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
  const summary = element("summary", `Syllabus · ${parts.join(", ")}`);
  target.replaceChildren(summary, ...body, status);
}
