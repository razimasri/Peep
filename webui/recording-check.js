// The dialog for confirming recordings: the sound, what the filename claims and what
// Hosted heard (tools/hosted/listener.mjs), beside the printed transcript and question paper.
import { sourcePath } from "./whiskers/catalogue.js";
import { button, element } from "./ui.js";

const $ = (id) => document.getElementById(id);
const documents = [["Transcript", "qr"], ["Question paper", "qp"]];

// audio(item) and original(path) resolve to a file or null. confirm([item]) sends the decision.
export function recordingCheck({ audio, original, confirm }) {
  const dialog = $("recording-dialog"), sound = $("recording-audio"), frame = $("recording-document");
  const choice = $("recording-choice"), status = $("recording-status"), confirming = $("recording-confirm");
  const sent = new Set(), key = (item) => item.path + "\n" + item.sha256;
  let items = [], current, showing = "qr", turn = 0, ready = true;
  const urls = new Map();
  const tabs = documents.map(([label, type]) => {
    const tab = button(label, () => { showing = type; void showDocument(); });
    tab.dataset.type = type;
    return tab;
  });
  $("recording-documents").append(...tabs);

  function release(node) {
    if (urls.has(node)) URL.revokeObjectURL(urls.get(node));
    urls.delete(node);
    node.removeAttribute("src");
    // Removing src alone leaves a playing recording playing; load() empties the element.
    if (node instanceof HTMLMediaElement) node.load();
  }
  function place(node, file, type) {
    release(node);
    urls.set(node, URL.createObjectURL(new Blob([file], { type })));
    node.src = urls.get(node);
  }
  // A hosted file is not a Blob until it is read.
  const bytes = async (file) => file && (file instanceof Blob ? file : file.arrayBuffer());

  async function showDocument() {
    const item = current, type = showing, note = $("recording-document-note");
    for (const tab of tabs) tab.setAttribute("aria-pressed", String(tab.dataset.type === type));
    release(frame);
    frame.hidden = true;
    note.textContent = "Opening…";
    const [label] = documents.find(([, value]) => value === type);
    let file, problem = `${label} is not in this library.`;
    try { file = await bytes(await original(sourcePath({ ...item.metadata, type }, item.qualification))); }
    catch (error) { problem = `Could not open it: ${error.message}`; }
    if (item !== current || type !== showing || !dialog.open) return;
    note.textContent = file ? "" : problem;
    if (!file) return;
    place(frame, file, "application/pdf");
    frame.title = label;
    frame.hidden = false;
  }

  function describe({ heard, message }) {
    const list = $("recording-facts"), row = (label, text) => text && list.append(element("dt", label), element("dd", text));
    list.replaceChildren();
    row("Claim", message);
    row("Announcement heard", heard?.announcement);
    row("Opening heard", heard?.opening);
    if (heard?.score != null) row("Shared with its transcript", `${Math.round(heard.score * 100)}%` +
      (heard.next ? `; ${Math.round(heard.next_score * 100)}% with the next closest, ${heard.next}` : ""));
  }

  async function show(item) {
    current = item;
    const mine = ++turn;
    release(sound);
    status.textContent = "";
    refresh();
    if (!item) { dialog.close(); return; }
    describe(item);
    void showDocument();
    try {
      status.textContent = "Loading the recording…";
      const file = await bytes(await audio(item));
      if (mine !== turn || !dialog.open) return;
      if (!file) throw new Error("it is no longer in the import folder.");
      place(sound, file, "audio/mpeg");
      status.textContent = "";
    } catch (error) { if (mine === turn) status.textContent = `Could not load the recording: ${error.message}`; }
  }

  function refresh() {
    choice.replaceChildren(...items.map((item) => new Option(item.path.split("/").at(-1), key(item))));
    const at = items.indexOf(current);
    choice.selectedIndex = at;
    $("recording-position").textContent = at < 0 ? "" : `${at + 1} of ${items.length}`;
    $("recording-previous").disabled = at <= 0;
    $("recording-next").disabled = at < 0 || at === items.length - 1;
    confirming.disabled = !ready || at < 0;
  }

  choice.onchange = () => void show(items[choice.selectedIndex]);
  $("recording-previous").onclick = () => void show(items[items.indexOf(current) - 1]);
  $("recording-next").onclick = () => void show(items[items.indexOf(current) + 1]);
  confirming.onclick = () => {
    const item = current, at = items.indexOf(item);
    sent.add(key(item));
    items = items.filter((other) => other !== item);
    void confirm([item]);
    void show(items[Math.min(at, items.length - 1)]);
  };
  dialog.addEventListener("close", () => { turn++; current = undefined; release(sound); release(frame); });

  return {
    // The recordings now waiting. The one being checked stays open and keeps playing.
    update(list, canConfirm = true) {
      ready = canConfirm;
      items = list.filter((item) => !sent.has(key(item)));
      if (!dialog.open || !current) return;
      const same = items.find((item) => key(item) === key(current));
      if (!same) { void show(items[0]); return; }
      const changed = JSON.stringify(same) !== JSON.stringify(current);
      current = same;
      if (changed) describe(same);
      refresh();
    },
    open(path) {
      const item = items.find((other) => other.path === path) ?? items[0];
      if (!item) return;
      if (!dialog.open) dialog.showModal();
      void show(item);
    },
  };
}
