// The local host reads only public Cambridge pages; never a general URL proxy.
const host = "www.cambridgeinternational.org";
const base = "https://" + host;
export function allowedSource(value) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.hostname !== host || url.port || url.username || url.password)
    throw new Error("Only public Cambridge International HTTPS resources are supported.");
  return url;
}
async function read(url, signal) {
  let target = allowedSource(url);
  for (let redirects = 0; redirects < 4; redirects++) {
    const response = await fetch(target, { redirect: "manual", signal,
      headers: { "User-Agent": "Peep source discovery", Accept: "text/html,application/pdf" } });
    if ([301,302,303,307,308].includes(response.status)) {
      await response.body?.cancel();
      target = allowedSource(new URL(response.headers.get("location"), target));
      continue;
    }
    if (!response.ok) throw new Error("Source returned HTTP " + response.status);
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > 30 * 1024 * 1024) throw new Error("Source exceeds the 30 MB download limit.");
      chunks.push(chunk);
    }
    return { bytes: Buffer.concat(chunks), url: target.href };
  }
  throw new Error("Too many source redirects.");
}
function links(html, url) {
  return [...html.matchAll(/href\s*=\s*["']([^"'<>]+)["']/gi)].flatMap(match => {
    try { return [allowedSource(new URL(match[1].replaceAll("&amp;", "&"), url)).href]; } catch { return []; }
  });
}
export async function searchSources(code, signal) {
  if (!/^\d{4}$/.test(code)) throw new Error("Choose a Cambridge syllabus with a four-digit code.");
  const qualifications = ["cambridge-upper-secondary/cambridge-igcse", "cambridge-advanced/cambridge-international-as-and-a-level", "cambridge-upper-secondary/cambridge-o-level"];
  const programmes = new Set(), failures = [];
  for (const qualification of qualifications) {
    const url = base + "/programmes-and-qualifications/" + qualification + "/subjects/";
    try {
      const result = await read(url, signal);
      for (const href of links(result.bytes.toString(), result.url))
        if (new RegExp("-" + code + "/?$").test(href)) programmes.add(href.replace(/\/$/, "") + "/");
    } catch (error) { if (signal.aborted) throw error; failures.push(error.message); }
  }
  const candidates = new Map();
  for (const programme of [...programmes].slice(0, 3)) {
    for (const page of [programme, programme + "past-papers/"]) {
      try {
        const result = await read(page, signal);
        for (const href of links(result.bytes.toString(), result.url).filter(link => /\.pdf(?:\?|$)/i.test(link))) {
          candidates.set(href, { url: href, name: decodeURIComponent(new URL(href).pathname.split("/").at(-1)), page });
        }
      } catch (error) { if (signal.aborted) throw error; failures.push(error.message); }
    }
  }
  return { candidates: [...candidates.values()].slice(0, 60), failures,
    note: "Official public resources only. Historical or restricted papers may not be available." };
}
export async function sourceApi(request, response, url) {
  if (!url.pathname.startsWith("/api/sources/")) return false;
  const origin = request.headers.origin;
  if (request.method !== "GET" || (origin && origin !== "http://" + request.headers.host) ||
      request.headers["sec-fetch-site"] === "cross-site") {
    response.writeHead(403).end("Same-origin GET required."); return true;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);
  response.on("close", () => controller.abort());
  try {
    if (url.pathname === "/api/sources/search") {
      const result = await searchSources(url.searchParams.get("code") ?? "", controller.signal);
      response.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify(result));
    } else if (url.pathname === "/api/sources/pdf") {
      const target = allowedSource(url.searchParams.get("url"));
      if (!/\.pdf$/i.test(target.pathname)) throw new Error("Choose a PDF resource.");
      const result = await read(target, controller.signal);
      if (!result.bytes.subarray(0, 1024).includes(Buffer.from("%PDF-"))) throw new Error("Source did not return a PDF.");
      response.writeHead(200, { "Content-Type": "application/pdf", "Cache-Control": "no-store" }).end(result.bytes);
    } else response.writeHead(404).end("Unknown source operation.");
  } catch (error) {
    if (!response.destroyed) response.writeHead(502, { "Content-Type": "application/json" }).end(JSON.stringify({ error: error.message }));
  } finally { clearTimeout(timer); }
  return true;
}
