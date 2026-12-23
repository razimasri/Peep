// AI endpoint settings live in this browser profile only, never in a library folder.
const STORAGE_KEY = "peep.llm.endpoints";

// How hard a reasoning model thinks before answering ("none" turns thinking off). Empty means
// the model's own default, which for Qwen-style models is to think at length.
export const THINKING = ["none", "low", "medium", "high"];

// An Ollama endpoint with nothing chosen thinks off: a long hidden chain of thought is
// very slow on modest hardware. Ollama is recognised by its preset or its default port 11434.
// Returns "" when no setting should be sent.
export const isOllama = (endpoint) => endpoint.type === "ollama" || /:11434(\/|$)/.test(endpoint.baseUrl ?? "");
export const thinkingFor = (endpoint) => endpoint.thinking || (isOllama(endpoint) ? "none" : "");

export const presets = {
  ollama: { label: "Ollama (local)", baseUrl: "http://localhost:11434/v1", local: true, keyRequired: false },
  openai: { label: "OpenAI", baseUrl: "https://api.openai.com/v1", local: false, keyRequired: true },
  openrouter: { label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", local: false, keyRequired: true },
  custom: { label: "Other OpenAI-compatible", baseUrl: "", local: false, keyRequired: false },
};

export function normalizeBaseUrl(value) {
  return String(value ?? "").trim().replace(/\/+$/, "");
}

export function isLocalUrl(value) {
  try {
    const host = new URL(value).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host.endsWith(".localhost");
  } catch { return false; }
}

export function validateEndpoint(endpoint) {
  const url = normalizeBaseUrl(endpoint.baseUrl);
  let parsed;
  try { parsed = new URL(url); } catch { return "Enter a full address such as http://localhost:11434/v1."; }
  if (!/^https?:$/.test(parsed.protocol)) return "The address must start with http:// or https://.";
  if (!String(endpoint.name ?? "").trim()) return "Enter a name for this endpoint.";
  if (presets[endpoint.type]?.keyRequired && !String(endpoint.apiKey ?? "").trim()) return "This provider needs an API key.";
  return "";
}

function read() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (stored && Array.isArray(stored.endpoints)) return { endpoints: stored.endpoints, defaultId: stored.defaultId ?? "" };
  } catch {}
  return { endpoints: [], defaultId: "" };
}

function write(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, ...state }));
}

export function listEndpoints() {
  const { endpoints, defaultId } = read();
  return endpoints.map((endpoint) => ({ ...endpoint, isDefault: endpoint.id === defaultId }));
}

export function defaultEndpoint() {
  const endpoints = listEndpoints();
  return endpoints.find((endpoint) => endpoint.isDefault) ?? endpoints[0];
}

export function saveEndpoint(endpoint, makeDefault = false) {
  const state = read();
  const saved = {
    id: endpoint.id || crypto.randomUUID(),
    name: endpoint.name.trim(),
    type: endpoint.type in presets ? endpoint.type : "custom",
    baseUrl: normalizeBaseUrl(endpoint.baseUrl),
    apiKey: String(endpoint.apiKey ?? "").trim(),
    model: String(endpoint.model ?? "").trim(),
    thinking: THINKING.includes(endpoint.thinking) ? endpoint.thinking : "",
  };
  const index = state.endpoints.findIndex((item) => item.id === saved.id);
  if (index < 0) state.endpoints.push(saved);
  else state.endpoints[index] = saved;
  if (makeDefault || !state.defaultId || !state.endpoints.some((item) => item.id === state.defaultId)) state.defaultId = saved.id;
  write(state);
  return saved;
}

export function removeEndpoint(id) {
  const state = read();
  state.endpoints = state.endpoints.filter((item) => item.id !== id);
  if (state.defaultId === id) state.defaultId = state.endpoints[0]?.id ?? "";
  write(state);
}

export function setDefaultEndpoint(id) {
  const state = read();
  if (state.endpoints.some((item) => item.id === id)) write({ ...state, defaultId: id });
}
