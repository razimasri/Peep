// Approving many held library updates at once, by file name. Which updates are
// held, and saving them one after another, belong to whiskers.js.
import { activity } from "./activity.js";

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
