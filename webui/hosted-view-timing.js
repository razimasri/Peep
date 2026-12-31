// Browser-side elapsed times only. Callers pass fixed stage names and counts,
// never library paths, question content or search text.
export function hostedViewTiming(operation) {
  if (!globalThis.PEEP_SERVER || globalThis.PEEP_WORKER) return;
  const start = performance.now(), stages = {};
  let previous = start;
  return {
    mark(stage) {
      const now = performance.now();
      stages[stage] = (stages[stage] ?? 0) + now - previous;
      previous = now;
    },
    finish(outcome, detail = {}) {
      const timings = Object.entries(stages).map(([stage, ms]) => `${stage}=${Math.round(ms)}`).join(" ");
      const facts = Object.entries(detail).filter(([, value]) => value != null)
        .map(([key, value]) => `${key}=${value}`).join(" ");
      console.info(`[Peep timing] ${operation} · ${outcome} | ms: total=${Math.round(performance.now() - start)} ${timings}${facts ? " | " + facts : ""}`);
    }
  };
}
