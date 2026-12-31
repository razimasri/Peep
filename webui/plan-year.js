// The year of a scheme of work, by week: the school's own periods (terms,
// semesters, halves), units and tests laid over them wherever they fall, and
// markers such as data drops and reports. It shows the plan and orders nothing:
// the order of teaching stays the order of the units (teaching-plan.js).
//
// calendar { periods: [{ id, name, weeks }], events: [{ id, name, week }] }
// step     start (its first week, from 1) and weeks (how long), or neither: then
//          it is shown after the one before it, as not yet placed.
import { button, element } from "./ui.js";

const id = () => Math.random().toString(36).slice(2, 10);
const whole = (value, least, most) => Number.isFinite(value) ? Math.min(most, Math.max(least, Math.round(value))) : null;
const text = value => typeof value === "string" ? value.slice(0, 80) : "";

export const YEARS = {
  "3 terms": [["Term 1", 14], ["Term 2", 12], ["Term 3", 12]],
  "2 semesters": [["Semester 1", 19], ["Semester 2", 19]],
  "4 quarters": [["Quarter 1", 10], ["Quarter 2", 9], ["Quarter 3", 10], ["Quarter 4", 9]],
  "My own periods": [["Period 1", 12]],
};
export const MARKERS = ["Data drop", "Report", "Parents' evening", "Mock exams", "Holiday", "Coursework due"];
export const makeCalendar = name => ({ periods: YEARS[name].map(([name, weeks]) => ({ id: id(), name, weeks })), events: [] });

export function cleanCalendar(calendar) {
  if (!Array.isArray(calendar?.periods)) return null;
  const periods = calendar.periods.map(period => ({ id: text(period?.id) || id(), name: text(period?.name), weeks: whole(period?.weeks, 1, 60) ?? 1 })).slice(0, 24);
  if (!periods.length) return null;
  const events = (Array.isArray(calendar.events) ? calendar.events : []).map(event => ({ id: text(event?.id) || id(), name: text(event?.name), week: whole(event?.week, 1, 400) ?? 1 })).slice(0, 80);
  return { periods, events };
}
export const cleanWeeks = step => ({ ...(whole(step?.start, 1, 400) ? { start: whole(step.start, 1, 400) } : {}), ...(whole(step?.weeks, 1, 100) ? { weeks: whole(step.weeks, 1, 100) } : {}) });

// Where each step falls: [{ step, start, weeks, set }], set: whether it was placed.
export function placed(plan) {
  let next = 1;
  return plan.steps.map(step => {
    const test = step.kind === "test", start = step.start ?? next, weeks = test ? 1 : step.weeks ?? 4;
    if (!test || step.start) next = Math.max(next, start + weeks);
    return { step, start, weeks, set: Boolean(step.start) };
  });
}

// state: { selected (a step's id), editing } kept by the page between drawings.
// host: { name(step), edit(calendar → void), editStep(id, step → void), drawn(), go(id) }
export function drawYear(plan, state, host) {
  const box = element("section", "", "plan-year");
  if (!plan.calendar) {
    box.append(element("strong", "Year view"), element("span", "Lay the units, tests, data drops and reports out over your year. Start from", "muted"));
    for (const name of Object.keys(YEARS)) box.append(button(name, () => { host.edit(() => makeCalendar(name)); state.editing = name === "My own periods"; host.drawn(); }));
    box.classList.add("plan-year-empty");
    return box;
  }
  const { periods, events } = plan.calendar, places = placed(plan);
  const total = Math.max(periods.reduce((sum, { weeks }) => sum + weeks, 0), ...places.map(({ start, weeks }) => start + weeks - 1), ...events.map(({ week }) => week));
  const grid = element("div", "", "year-grid");
  grid.style.gridTemplateColumns = `repeat(${total}, minmax(1.1rem, 1fr))`;
  const cell = (node, row, start, weeks = 1) => { node.style.gridRow = row; node.style.gridColumn = `${start} / span ${Math.max(1, Math.min(weeks, total - start + 1))}`; grid.append(node); return node; };
  let at = 1;
  for (const period of periods) { cell(element("div", period.name || "Period", "year-period"), 1, at, period.weeks).title = `${period.name}: weeks ${at}–${at + period.weeks - 1}`; at += period.weeks; }
  if (at <= total) cell(element("div", "beyond the periods", "year-period year-over"), 1, at, total - at + 1);
  for (let week = 1; week <= total; week++) cell(element("div", week % 2 || total <= 20 ? String(week) : "", "year-week"), 2, week);
  // Units that overlap go on rows of their own.
  const rows = [];
  let row = 3;
  for (const place of places.filter(({ step }) => step.kind !== "test")) {
    let lane = rows.findIndex(end => end < place.start);
    if (lane < 0) lane = rows.push(0) - 1;
    rows[lane] = place.start + place.weeks - 1;
    const bar = cell(button(host.name(place.step), () => { state.selected = state.selected === place.step.id ? null : place.step.id; host.drawn(); }), row + lane, place.start, place.weeks);
    bar.className = "year-unit" + (place.set ? "" : " year-loose");
    bar.title = `${host.name(place.step)}: ${place.set ? `weeks ${place.start}–${place.start + place.weeks - 1}` : "not placed yet"}`;
    bar.setAttribute("aria-pressed", String(state.selected === place.step.id));
    bar.dataset.focus = "year:" + place.step.id;
  }
  row += Math.max(1, rows.length);
  const tests = places.filter(({ step }) => step.kind === "test");
  for (const place of tests) {
    const mark = cell(button(`◆ ${host.name(place.step)}`, () => { state.selected = state.selected === place.step.id ? null : place.step.id; host.drawn(); }), row, place.start, 1);
    mark.className = "year-test" + (place.set ? "" : " year-loose");
    mark.title = `${host.name(place.step)}: ${place.set ? `week ${place.start}` : "not placed yet"}`;
    mark.setAttribute("aria-pressed", String(state.selected === place.step.id));
    mark.dataset.focus = "year:" + place.step.id;
  }
  if (tests.length) row++;
  for (const event of events) cell(element("div", `⚑ ${event.name || "Marker"}`, "year-event"), row, Math.min(event.week, total), 1).title = `${event.name}: week ${event.week}`;
  const head = element("div", "", "year-head"), edit = button(state.editing ? "Done" : "Edit the year", () => { state.editing = !state.editing; host.drawn(); });
  edit.dataset.focus = "year-edit";
  head.append(element("strong", "Year view"), element("span", `${total} weeks · press a unit or test to place it`, "muted"), edit);
  const scroll = element("div", "", "year-scroll");
  scroll.dataset.scroll = "year";
  scroll.append(grid);
  box.append(head, scroll);

  const number = (value, label, save, focus, most = 400) => {
    const input = element("input", "", "plan-amount");
    input.type = "number"; input.min = 1; input.max = most; input.value = value ?? ""; input.dataset.focus = focus;
    input.setAttribute("aria-label", label);
    input.onchange = () => { save(whole(Number(input.value), 1, most)); host.drawn(); };
    return input;
  };
  const words = (value, label, save, focus, list) => {
    const input = element("input");
    input.type = "text"; input.value = value; input.placeholder = label; input.maxLength = 80; input.dataset.focus = focus;
    input.setAttribute("aria-label", label);
    if (list) input.setAttribute("list", list);
    input.oninput = () => save(input.value);
    input.onchange = () => host.drawn();
    return input;
  };
  const chosen = places.find(({ step }) => step.id === state.selected);
  if (chosen) {
    const line = element("div", "", "year-line"), test = chosen.step.kind === "test";
    line.append(element("strong", host.name(chosen.step)), test ? "is in week" : "starts in week",
      number(chosen.step.start, `First week of ${host.name(chosen.step)}`, value => host.editStep(chosen.step.id, step => { if (value) step.start = value; else delete step.start; }), "year-start"));
    if (!test) line.append("and lasts", number(chosen.step.weeks ?? 4, `Weeks ${host.name(chosen.step)} lasts`, value => host.editStep(chosen.step.id, step => { step.weeks = value ?? 4; step.start ??= chosen.start; }), "year-weeks", 100), "weeks");
    if (!chosen.set) line.append(element("span", "Not placed yet: shown after the one before it.", "muted"));
    line.append(button("Show it below", () => host.go(chosen.step.id)));
    box.append(line);
  }
  if (state.editing) {
    const form = element("div", "", "year-form"), parts = element("div"), marks = element("div"), names = element("datalist");
    names.id = "year-markers";
    for (const name of MARKERS) names.append(new Option(name));
    parts.append(element("h3", "Periods"), element("p", "Terms, semesters, half-terms: name them as your school does. Units need not fit them.", "muted"));
    periods.forEach((period, index) => {
      const line = element("div", "", "year-line");
      line.append(words(period.name, "Name of the period", value => host.edit(calendar => { calendar.periods[index].name = value; }), `period:${period.id}`),
        number(period.weeks, `Weeks in ${period.name || "this period"}`, value => host.edit(calendar => { calendar.periods[index].weeks = value ?? 1; }), `period-weeks:${period.id}`, 60), "weeks");
      if (periods.length > 1) line.append(button("×", () => { host.edit(calendar => { calendar.periods.splice(index, 1); }); host.drawn(); }));
      parts.append(line);
    });
    parts.append(button("Add a period", () => { host.edit(calendar => { calendar.periods.push({ id: id(), name: `Period ${calendar.periods.length + 1}`, weeks: 6 }); }); host.drawn(); }));
    marks.append(element("h3", "Markers"), element("p", "Data drops, reports, parents' evenings, mock exams: anything with a week.", "muted"), names);
    events.forEach((event, index) => {
      const line = element("div", "", "year-line");
      line.append(words(event.name, "What happens, such as Data drop 1", value => host.edit(calendar => { calendar.events[index].name = value; }), `event:${event.id}`, "year-markers"), "in week",
        number(event.week, `Week of ${event.name || "this marker"}`, value => host.edit(calendar => { calendar.events[index].week = value ?? 1; }), `event-week:${event.id}`),
        button("×", () => { host.edit(calendar => { calendar.events.splice(index, 1); }); host.drawn(); }));
      marks.append(line);
    });
    marks.append(button("Add a marker", () => { host.edit(calendar => { calendar.events.push({ id: id(), name: "", week: 1 }); }); host.drawn(); }));
    const drop = button("Remove the year view", () => { if (confirm("Remove the year view? Units and tests keep their weeks.")) { host.edit(() => null); state.editing = false; host.drawn(); } });
    form.append(parts, marks, drop);
    box.append(form);
  }
  return box;
}
