import { button, element } from "./ui.js";
import { isLocalUrl, listEndpoints, presets, removeEndpoint, saveEndpoint, setDefaultEndpoint, thinkingFor, validateEndpoint } from "./llm-endpoints.js";
import { listModels, testConnection } from "./llm-client.js";

const $ = (id) => document.getElementById(id);
const presetName = (key) => presets[key].label.replace(/ \(.*\)$/, "");

export function installLlmSettings() {
  const dialog = $("llm-dialog");
  const status = $("llm-status");
  let editingId = "";
  let editingIsDefault = false;
  let probe = 0;

  for (const [value, preset] of Object.entries(presets)) {
    const option = element("option", preset.label);
    option.value = value;
    $("llm-type").append(option);
  }

  function readForm() {
    return { id: editingId, type: $("llm-type").value, name: $("llm-name").value, baseUrl: $("llm-url").value,
      apiKey: $("llm-key").value, model: $("llm-model").value, thinking: $("llm-thinking").value };
  }

  function say(message) {
    status.textContent = message;
  }

  function updateNotice() {
    const remote = !isLocalUrl($("llm-url").value);
    $("llm-notice").textContent = remote
      ? "Document content you choose to process is sent to this server. The API key is kept unencrypted in this browser profile; use a key with a spending limit."
      : "This address is on this computer. Document content stays on it unless the server forwards requests elsewhere.";
  }

  function applyPreset() {
    $("llm-key").required = presets[$("llm-type").value].keyRequired;
    $("llm-models").replaceChildren();
    updateNotice();
  }

  function openDialog(endpoint) {
    editingId = endpoint?.id ?? "";
    editingIsDefault = Boolean(endpoint?.isDefault);
    $("llm-dialog-title").textContent = endpoint ? "Edit AI endpoint" : "Add AI endpoint";
    $("llm-type").value = endpoint?.type ?? "ollama";
    $("llm-name").value = endpoint?.name ?? presetName("ollama");
    $("llm-url").value = endpoint?.baseUrl ?? presets.ollama.baseUrl;
    $("llm-key").value = endpoint?.apiKey ?? "";
    $("llm-model").value = endpoint?.model ?? "";
    $("llm-thinking").value = endpoint ? thinkingFor(endpoint) : thinkingFor({ type: "ollama" });
    $("llm-delete").hidden = !endpoint;
    say("");
    applyPreset();
    dialog.showModal();
    $("llm-name").focus();
  }

  async function check(fetchOnly) {
    const endpoint = readForm();
    const problem = validateEndpoint(endpoint);
    if (problem) { say(problem); return; }
    const run = ++probe;
    say(fetchOnly ? "Fetching models…" : "Testing connection…");
    try {
      if (fetchOnly) {
        const models = await listModels(endpoint);
        if (run !== probe) return;
        $("llm-models").replaceChildren(...models.map((id) => Object.assign(element("option"), { value: id })));
        say(models.length ? `${models.length} model${models.length === 1 ? "" : "s"} available.` : "Connected, but the server lists no models.");
      } else {
        const result = await testConnection(endpoint);
        if (run !== probe) return;
        $("llm-models").replaceChildren(...result.models.map((id) => Object.assign(element("option"), { value: id })));
        say(result.modelAvailable ? "Connected." : `Connected, but this server does not list “${endpoint.model.trim()}”.`);
      }
    } catch (error) {
      if (run === probe) say(error.message);
    }
  }

  function render() {
    const endpoints = listEndpoints();
    $("llm-empty").hidden = endpoints.length > 0;
    $("llm-endpoint-list").replaceChildren(...endpoints.map((endpoint) => {
      const row = element("li", "", "actions");
      const detail = `${endpoint.baseUrl}${endpoint.model ? ` · ${endpoint.model}` : " · no model chosen"}`;
      const label = element("span");
      label.append(element("strong", endpoint.name), element("br"), element("small", detail, "muted"));
      row.append(label);
      if (endpoint.isDefault) row.append(element("small", "Default", "muted"));
      else row.append(button("Make default", () => { setDefaultEndpoint(endpoint.id); render(); }));
      row.append(button("Edit", () => openDialog(endpoint)));
      return row;
    }));
  }

  $("add-llm-endpoint").onclick = () => openDialog();
  $("llm-type").onchange = () => {
    // Replace the address and name only while they still hold another preset's defaults.
    const next = $("llm-type").value;
    const url = $("llm-url").value.trim();
    if (!url || Object.values(presets).some((preset) => preset.baseUrl === url)) $("llm-url").value = presets[next].baseUrl;
    const name = $("llm-name").value.trim();
    if (!name || Object.keys(presets).some((key) => presetName(key) === name)) $("llm-name").value = presetName(next);
    // Follow the provider's sensible default unless a thinking level was chosen on purpose.
    if (["", "none"].includes($("llm-thinking").value)) $("llm-thinking").value = thinkingFor({ type: next });
    applyPreset();
  };
  $("llm-url").oninput = updateNotice;
  $("llm-test").onclick = () => check(false);
  $("llm-fetch-models").onclick = () => check(true);
  $("llm-delete").onclick = () => {
    if (!confirm("Delete this endpoint and its stored API key?")) return;
    removeEndpoint(editingId);
    dialog.close();
  };
  $("llm-form").onsubmit = (event) => {
    event.preventDefault();
    const endpoint = readForm();
    const problem = validateEndpoint(endpoint);
    if (problem) { say(problem); return; }
    try { saveEndpoint(endpoint, editingIsDefault); } catch { say("This browser would not save the endpoint. Check that site storage is allowed."); return; }
    dialog.close();
  };
  dialog.addEventListener("close", () => { probe++; render(); });
  render();
}
