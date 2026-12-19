import { isLocalUrl, normalizeBaseUrl } from "./llm-endpoints.js";

// Speaks the OpenAI-compatible protocol, which Ollama, OpenAI, OpenRouter and most
// other providers accept. `kind` lets the UI tell connection problems from API errors.
export class LlmError extends Error {
  constructor(message, kind) {
    super(message);
    this.name = "LlmError";
    this.kind = kind;
  }
}

const DEFAULT_TIMEOUT_MS = 60000;

function describeUnreachable(endpoint) {
  const base = normalizeBaseUrl(endpoint.baseUrl);
  if (location.protocol === "https:" && base.startsWith("http:") && !isLocalUrl(base)) {
    return "This page is served over HTTPS, so the browser blocks plain http:// endpoints. Use an https:// address.";
  }
  if (isLocalUrl(base)) {
    return `Could not reach ${base}. Check that the server is running and that it allows requests from ${location.origin}. For Ollama, set OLLAMA_ORIGINS to include that address and restart it.`;
  }
  return `Could not reach ${base}. The server may be offline, or it may not allow requests from this site.`;
}

async function request(endpoint, path, { method = "GET", body, signal, timeoutMs = DEFAULT_TIMEOUT_MS, stream = false } = {}) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  const forward = () => controller.abort();
  signal?.addEventListener("abort", forward, { once: true });
  const headers = { Accept: stream ? "text/event-stream" : "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (endpoint.apiKey) headers.Authorization = `Bearer ${endpoint.apiKey}`;
  try {
    const response = await fetch(normalizeBaseUrl(endpoint.baseUrl) + path, {
      method, headers, signal: controller.signal,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) throw await apiError(response);
    // A stream may legitimately run for minutes; only its start is time-limited.
    if (stream) clearTimeout(timer);
    return { response, release: () => { clearTimeout(timer); signal?.removeEventListener("abort", forward); } };
  } catch (error) {
    clearTimeout(timer);
    signal?.removeEventListener("abort", forward);
    if (error instanceof LlmError) throw error;
    if (signal?.aborted) throw new LlmError("The request was cancelled.", "cancelled");
    if (timedOut) {
      const lan = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(new URL(endpoint.baseUrl).hostname);
      const hint = lan ? " If the browser asked to allow access to devices on your local network, choose Allow. Otherwise check that the server is listening on the network (for Ollama, OLLAMA_HOST=0.0.0.0) and that a firewall allows its port." : "";
      throw new LlmError(`No response within ${Math.round(timeoutMs / 1000)} seconds.${hint}`, "timeout");
    }
    throw new LlmError(describeUnreachable(endpoint), "unreachable");
  }
}

async function apiError(response) {
  let detail = "";
  try {
    const data = await response.json();
    detail = data?.error?.message ?? (typeof data?.error === "string" ? data.error : "");
  } catch {}
  const suffix = detail ? ` ${detail}` : "";
  if (response.status === 401 || response.status === 403) return new LlmError(`The server rejected the API key (${response.status}).${suffix}`, "auth");
  if (response.status === 404) return new LlmError(`Not found (404). Check the address ends at the API root, such as /v1, and that the model exists.${suffix}`, "not-found");
  if (response.status === 429) return new LlmError(`Rate limit or quota reached (429).${suffix}`, "rate-limit");
  return new LlmError(`The server returned ${response.status}.${suffix}`, "server");
}

export async function listModels(endpoint, options = {}) {
  const { response, release } = await request(endpoint, "/models", { ...options, timeoutMs: options.timeoutMs ?? 15000 });
  try {
    const data = await response.json();
    const models = (data?.data ?? data?.models ?? []).map((model) => model.id ?? model.name).filter(Boolean);
    return [...new Set(models)].sort((a, b) => a.localeCompare(b));
  } catch {
    throw new LlmError("The server answered, but not with an OpenAI-compatible model list.", "protocol");
  } finally { release(); }
}

export async function testConnection(endpoint, options = {}) {
  const models = await listModels(endpoint, options);
  const model = endpoint.model?.trim();
  return { models, modelAvailable: !model || models.includes(model) };
}

// Returns the complete reply text. With `onToken`, the reply streams as it is generated;
// `onThinking` fires while a reasoning model is still working before its answer, and
// `onStats` reports each generated chunk (about one token) and the server's exact
// token counts once it sends them.
export async function chat(endpoint, { messages, model = endpoint.model, onToken, onThinking, onStats, responseFormat, temperature, maxTokens, reasoningEffort, signal, timeoutMs } = {}) {
  if (!model) throw new LlmError("Choose a model for this endpoint first.", "config");
  const payload = { model, messages, stream: Boolean(onToken) };
  if (onToken) payload.stream_options = { include_usage: true };
  if (responseFormat) payload.response_format = responseFormat;
  if (temperature !== undefined) payload.temperature = temperature;
  if (maxTokens) payload.max_tokens = maxTokens;
  if (reasoningEffort) payload.reasoning_effort = reasoningEffort;
  const { response, release } = await request(endpoint, "/chat/completions", {
    method: "POST", body: payload, signal, timeoutMs: timeoutMs ?? 300000, stream: Boolean(onToken),
  });
  try {
    if (!onToken) {
      const data = await response.json();
      return data?.choices?.[0]?.message?.content ?? "";
    }
    return await readStream(response, onToken, onThinking, onStats);
  } catch (error) {
    if (error instanceof LlmError) throw error;
    if (signal?.aborted) throw new LlmError("The request was cancelled.", "cancelled");
    throw new LlmError("The connection ended before the reply was complete.", "interrupted");
  } finally { release(); }
}

async function readStream(response, onToken, onThinking, onStats) {
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  let text = "";
  let chunks = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += value;
    const lines = buffer.split("\n");
    buffer = lines.pop();
    for (const line of lines) {
      const data = line.startsWith("data:") ? line.slice(5).trim() : "";
      if (!data || data === "[DONE]") continue;
      let event;
      try { event = JSON.parse(data); } catch { continue; }
      if (event.usage) onStats?.({ chunks, promptTokens: event.usage.prompt_tokens, completionTokens: event.usage.completion_tokens });
      const delta = event.choices?.[0]?.delta ?? {};
      if (event.choices?.[0]?.finish_reason) onStats?.({ chunks, finish: event.choices[0].finish_reason });
      const thinking = delta.reasoning || delta.reasoning_content;
      if (thinking) { chunks++; onThinking?.(); onStats?.({ chunks }); }
      if (delta.content) { chunks++; text += delta.content; onToken(delta.content, text); onStats?.({ chunks }); }
    }
  }
  return text;
}
