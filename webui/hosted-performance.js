// Only the headless importer records these. The document lock gives one
// serial timeline; concurrent PDF work and nested timings are separate.
import { newlyOver } from "./budgets.js";

let job;
let sequence = 0;
export const timingReports = [];

export function beginJob(operation, name, context, planning = 0) {
  if (!globalThis.PEEP_WORKER) return;
  const now = performance.now();
  job = { operation, name, start: now - planning, since: now, stage: "setup",
    times: planning ? { plan: planning } : {}, detail: context };
}

export function stage(label) {
  if (!job) return;
  const now = performance.now();
  job.times[job.stage] = (job.times[job.stage] ?? 0) + now - job.since;
  job.since = now;
  job.stage = label;
}

// Prefer the measured stage to a broader job label in Activity.
const labels = {
  original: "Checking original PDF", waitPDF: "Waiting for PDF preparation",
  candidate: "Preparing question revisions", link: "Linking and validating answers",
  download: "Reading back saved database", verify: "Verifying changed pages",
  reload: "Reloading affected documents", cleanup: "Finishing saved document",
};
export function measuredStage() { return labels[job?.stage]; }

export function detail(values) {
  if (job && values) Object.assign(job.detail, values);
}

export function endJob(outcome) {
  if (!job) return;
  stage("end");
  const { operation, name, start, since, times, detail } = job;
  job = undefined;
  const ms = values => Object.entries(values).map(([key, value]) =>
    key + "=" + (typeof value === "number" ? Math.round(value) : value)).join(" ");
  const line = `[Peep timing] ${operation} ${name} · ${outcome} | ms: total=${Math.round(since - start)} ${ms(times)} | detail: ${ms(detail)}`;
  report(line);
}
function report(line) {
  timingReports.push({ id: ++sequence, line });
  if (timingReports.length > 12) timingReports.shift();
}

// An operation that read or handed over more than budgets.js allows it. The
// importer's reach the server's log as its timings do.
export function noteBudget(line) {
  if (!newlyOver(line)) return;
  console.warn(line);
  if (globalThis.PEEP_WORKER) report(line);
}

// Polls can overlap and repeat. Preserve a short tail so a viewer that
// connects mid-job can see recent completions without accessing Docker.
let lastSession, lastSeen = 0;
export function showTimings({ timingSession, timings }) {
  if (!timings) return;
  if (lastSession !== timingSession) { lastSession = timingSession; lastSeen = 0; }
  for (const { id, line } of timings) {
    if (id <= lastSeen) continue;
    console.info(line);
    lastSeen = id;
  }
}
