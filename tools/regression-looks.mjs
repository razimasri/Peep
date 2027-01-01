// How often each function of the engine looks at something while it reads one
// paper, for each piece the paper prints. V8 counts every block of code, so a
// reader needs no counter of its own and older commits can be counted too.
// A measure, never a limit.
import { readFileSync, writeFileSync } from "node:fs";
import { Session } from "node:inspector/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";

// A function without a name belongs to the nearest named one around it. What
// counts is its busiest block.
function busiest(scripts, base) {
  const looks = {};
  for (const { url, functions } of scripts) {
    if (!url.startsWith(base) || url.includes("/vendor/")) continue;
    const file = url.slice(base.length), around = [];
    let source;
    const spans = functions.map(({ functionName: name, ranges }) => ({ name, ranges, start: ranges[0].startOffset, end: ranges[0].endOffset }))
      .sort((a, b) => a.start - b.start || b.end - a.end);
    for (const span of spans) {
      while (around.length && around.at(-1).end < span.end) around.pop();
      span.name ||= around.at(-1)?.name ?? "";
      around.push(span);
      const top = span.ranges.reduce((a, b) => (b.count > a.count ? b : a)), key = file + " " + (span.name || "(module)");
      if (top.count < 10000 || top.count <= (looks[key]?.[0] ?? 0)) continue;
      source ??= readFileSync(fileURLToPath(url), "utf8");
      looks[key] = [top.count, source.slice(0, top.startOffset).split("\n").length];
    }
  }
  return looks;
}

// The watcher is a thread of its own: it can count a reading that never ends.
if (!isMainThread && workerData?.looks) {
  const { looks: target, base, pieces, limit } = workerData, session = new Session();
  const write = async (stopped) => {
    const { result } = await session.post("Profiler.takePreciseCoverage");
    writeFileSync(target, JSON.stringify({ pieces: pieces[0], stopped, looks: busiest(result, base) }), { mode: 0o600 });
  };
  const timer = setTimeout(async () => { await write(true); process.kill(process.pid, "SIGKILL"); }, limit);
  parentPort.once("message", async () => { await write(false); clearTimeout(timer); parentPort.postMessage("written"); });
  // (A session alone does not keep the thread running; the timer and the port do.)
  session.connectToMainThread();
  await session.post("Profiler.enable");
  await session.post("Profiler.startPreciseCoverage", { callCount: true, detailed: true });
  parentPort.postMessage("ready");
}

// Runs read(seen) and writes the counts to target. `seen` is told of every page.
export async function countLooks(root, target, limit, read) {
  const pieces = new Int32Array(new SharedArrayBuffer(4)), pages = new Set();
  const watcher = new Worker(new URL(import.meta.url), { workerData: { looks: target, base: pathToFileURL(root).href + "/webui/", pieces, limit } });
  const next = () => new Promise((resolve, reject) => { watcher.once("message", resolve); watcher.once("error", reject); });
  await next();
  await read(({ number, paths, textRuns, pageText }) => {
    if (pages.has(number)) return;
    pages.add(number);
    // Printed pieces: the points of every line and outline, and the characters.
    pieces[0] += paths.reduce((sum, path) => sum + (path.segments?.length ?? 1), 0) +
      textRuns.reduce((sum, run) => sum + (run.glyphs?.length ?? 1), 0);
  });
  const written = next();
  watcher.postMessage("done");
  await written;
  await watcher.terminate();
}
