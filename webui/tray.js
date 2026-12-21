// The tray: minimised boxes and popups as tabs at the bottom right of the
// window. A tab restores what it stands for; owners add and remove their own.
import { icon } from "./icons.js";

const element = Object.assign(document.createElement("nav"), { className: "tray" });
element.setAttribute("aria-label", "Minimised");
element.hidden = true;
document.body.append(element);
const tabs = new Map();

// options: { label, title?, icon? (a registry name or an element to clone), restore }.
// Setting an id again updates its tab in place.
export function trayAdd(id, { label, title = `Restore ${label}`, icon: mark, restore }) {
  let tab = tabs.get(id);
  if (!tab) {
    tab = Object.assign(document.createElement("button"), { type: "button", className: "tray-tab" });
    tab.dataset.tray = id;
    tabs.set(id, tab);
    element.append(tab);
  }
  const glyph = typeof mark === "string" ? icon(mark) : mark?.cloneNode(true);
  tab.replaceChildren(...[glyph, Object.assign(document.createElement("span"), { textContent: label })].filter(Boolean));
  tab.title = title;
  tab.setAttribute("aria-label", title);
  tab.onclick = () => { trayRemove(id); restore(); };
  element.hidden = false;
}

export function trayRemove(id) {
  const tab = tabs.get(id);
  if (!tab) return;
  // Focus left on a removed tab falls to the page: keep it in the tray if it can stay.
  const next = document.activeElement === tab ? tab.nextElementSibling ?? tab.previousElementSibling : null;
  tab.remove();
  tabs.delete(id);
  element.hidden = !tabs.size;
  next?.focus();
}

export const trayHas = (id) => tabs.has(id);
