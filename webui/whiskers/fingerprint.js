// One short code for a reading's whole output, so that a later reading by newer
// versions can be told to be the same without reading the stored one
// (roadmap/growth.md, Part E). Output is what E7 compares
// (tools/regression-worker.mjs): the snapshot without times, versions and facts.
// Increment FINGERPRINT when the same output would get another code: the stored
// codes then match nothing, and each paper is compared in full once.
const FINGERPRINT = 1;
const coordinate = /^(?:[xy][0-9]?|left|right|top|bottom|width|height|bbox|box|boxes|cell_boxes|bounds|points|vertices|rect|origin|plot)$/;

function canonical(value, geometry = false) {
  if (typeof value === "number" && geometry) return Math.round(value * 100) / 100;
  if (Array.isArray(value)) return value.map((item) => canonical(item, geometry));
  if (!value || typeof value !== "object") return value;
  const result = Object.create(null);
  for (const key of Object.keys(value).sort()) {
    let field = value[key];
    if (typeof field === "string" && (key.endsWith("_json") || (key === "value" && value.format))) {
      try { field = JSON.parse(field); } catch { /* Some native values are plain text. */ }
    }
    result[key] = canonical(field, coordinate.test(key));
  }
  return result;
}
async function sha256(text) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// The snapshot is not changed. Pictures count by their own hashes, which their
// file rows carry.
export async function outputFingerprint(snapshot) {
  const { timings, record_times, assets, provenance, questions, publication, features, ...output } = snapshot;
  const records = { ...output.records };
  for (const [name, list] of Object.entries(records)) if (!list?.length) delete records[name];
  records.extraction_run = records.extraction_run?.map(({ components_json, started_at, finished_at, ...run }) => {
    const { facts, ...stored } = JSON.parse(run.configuration_json ?? "{}");
    return { ...run, configuration_json: stored };
  });
  records.question_revision = records.question_revision?.map(({ created_at, ...revision }) => revision);
  const { facts, ...configuration } = output.configuration ?? {};
  return FINGERPRINT + ":" + await sha256(JSON.stringify(canonical({ ...output, configuration, records,
    runs: output.runs?.map(({ components, ...run }) => run) })));
}
