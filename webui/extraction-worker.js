/* Dedicated Python execution boundary; never add extraction rules here. */
let runtime;
const base = new URL("./runtime/", self.location.href);
const progress = (id, phase) => postMessage({ api_version: 1, id, type: "progress", phase });

async function initialize(id) {
  if (!runtime) runtime = (async () => {
    progress(id, "loading_runtime");
    try { importScripts(new URL("pyodide.js", base).href); }
    catch { throw new Error("Browser Python runtime is missing or blocked. For a local copy, run tools/build_browser.py --dependencies."); }
    const python = await loadPyodide({ indexURL: base.href });
    const response = await fetch(new URL("dependencies.json", base));
    if (!response.ok) throw new Error("Missing browser dependencies. Run tools/build_browser.py --dependencies.");
    const lock = await response.json();
    progress(id, "loading_dependencies");
    await python.loadPackage(lock.packages);
    for (const wheel of lock.pure_wheels) {
      // Pure packages are installed without optional PDFium rendering support.
      python.globals.set("_wheel_url", new URL(wheel, base).href);
      try { await python.runPythonAsync("import micropip; await micropip.install(_wheel_url, deps=False)"); }
      finally { python.globals.delete("_wheel_url"); }
    }
    let expectedHash = new URL(self.location.href).searchParams.get("source");
    if (!expectedHash) {
      const response = await fetch(new URL("source-manifest.json", base), { cache: "no-cache" });
      if (!response.ok) throw new Error("Missing Python source manifest. Rebuild browser assets.");
      expectedHash = (await response.json()).sha256;
    }
    const sourceURL = new URL("peep-source.zip", base);
    sourceURL.searchParams.set("sha256", expectedHash);
    const source = await fetch(sourceURL);
    if (!source.ok) throw new Error("Missing canonical Python bundle. Run tools/build_browser.py.");
    const archive = await source.arrayBuffer();
    const sha256 = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", archive)),
      (value) => value.toString(16).padStart(2, "0")).join("");
    if (sha256 !== expectedHash) throw new Error("Python source bundle integrity check failed. Reload after rebuilding.");
    python.unpackArchive(archive, "zip", { extractDir: "/peep" });
    python.runPython("import sys; sys.path.insert(0, '/peep')");
    // Import/API probes fail visibly; no substitute extractor is used.
    python.runPython(`from importers.browser_api import extract_document, inspect_document, expand_archive, versions, LibrarySession
import json
_library = LibrarySession()
`);
    progress(id, "ready");
    return python;
  })().catch((error) => { runtime = null; throw error; });
  return runtime;
}

// Serialise requests so the reusable Python VM and temporary globals cannot race.
let queue = Promise.resolve();
self.onmessage = ({ data: request }) => {
  queue = queue.then(async () => {
    const { id } = request;
    try {
      if (request.api_version !== 1) throw new Error("Unsupported extraction interface version.");
      const python = await initialize(id);
      let result;
      if (request.type === "initialize" || request.type === "versions") {
        result = JSON.parse(python.runPython("__import__('json').dumps(versions())"));
      } else if (["inspect", "expand", "extract"].includes(request.type)) {
        python.globals.set("_pdf", new Uint8Array(request.data));
        python.globals.set("_filename", request.filename);
        python.globals.set("_options", JSON.stringify(request.options ?? {}));
        try {
          if (request.type === "inspect" || request.type === "expand") {
            progress(id, "classifying");
            result = JSON.parse(python.runPython(`
import json
json.dumps(${request.type === "expand" ? "expand_archive" : "inspect_document"}(bytes(_pdf), _filename, **json.loads(_options)))
`));
          } else {
            python.globals.set("_scheme", new Uint8Array(request.schemeData ?? 0));
            python.globals.set("_has_scheme", Boolean(request.schemeData));
            python.globals.set("_scheme_filename", request.schemeFilename ?? null);
            python.globals.set("_report", (phase) => progress(id, phase));
            try {
              result = JSON.parse(python.runPython(`
import json
json.dumps(extract_document(bytes(_pdf), _filename,
    scheme_data=bytes(_scheme) if _has_scheme else None,
    scheme_filename=_scheme_filename if _has_scheme else None, progress=_report,
    **json.loads(_options)))
`));
            } finally {
              for (const name of ["_scheme", "_has_scheme", "_scheme_filename", "_report"]) python.globals.delete(name);
            }
          }
        } finally {
          for (const name of ["_pdf", "_filename", "_options"]) python.globals.delete(name);
        }
      } else if (request.type === "debug_question") {
        const image = request.image;
        const original = await request.original.arrayBuffer();
        python.globals.set("_image", new Uint8Array(image));
        python.globals.set("_pdf", new Uint8Array(original));
        python.globals.set("_document_id", request.documentId);
        python.globals.set("_revision_id", request.revisionId);
        try {
          // This compact input has no library constraints or migrations. It is
          // exclusively for the canonical painter and cannot be published.
          python.runPython("_library.load(bytes(_image)); _library.conn.execute('PRAGMA trusted_schema=OFF'); _library.conn.execute('PRAGMA query_only=ON'); None");
          const overlay = python.runPython("from importers.browser_api import debug_pdf\ndebug_pdf(_library.conn, bytes(_pdf), _document_id, _revision_id)");
          try { result = { pdf: overlay.toJs() }; }
          finally { overlay.destroy(); }
        } finally {
          python.runPython("_library.close()");
          for (const name of ["_image", "_pdf", "_document_id", "_revision_id"]) python.globals.delete(name);
        }
      } else if (request.type === "document_result") {
        python.globals.set("_image", new Uint8Array(request.image));
        python.globals.set("_document_id", request.documentId);
        try {
          result = JSON.parse(python.runPython("import json; from importers.library import document_result; json.dumps(document_result(bytes(_image), _document_id))"));
        } finally { python.globals.delete("_image"); python.globals.delete("_document_id"); }
      } else if (request.type === "catalogue_references") {
        python.globals.set("_placements", JSON.stringify(request.placements));
        try {
          result = JSON.parse(python.runPython("import json; from importers.browser_api import catalogue_references; json.dumps(catalogue_references(json.loads(_placements)))"));
        } finally { python.globals.delete("_placements"); }
      } else if (request.type === "plan_maintenance" || request.type === "prepare_library") {
        const planning = request.type === "plan_maintenance";
        python.globals.set("_image", new Uint8Array(request.image));
        python.globals.set("_baseline", request.baseline ?? "");
        python.globals.set("_payload", JSON.stringify(planning ? [request.accessed ?? {}, request.requested ?? []] : request.publication));
        try {
          python.runPython("import json; _library.load(bytes(_image), _baseline)");
          if (planning) {
            result = JSON.parse(python.runPython("json.dumps(_library.plan(*json.loads(_payload)))"));
          } else {
            python.runPython("_candidate, _paths = _library.prepare(json.loads(_payload))");
            const candidate = python.globals.get("_candidate");
            try {
              result = { image: candidate.toJs(), paths: JSON.parse(python.runPython("json.dumps(_paths)")) };
            } finally { candidate.destroy(); }
          }
        } finally {
          python.runPython("_library.close()");
          for (const name of ["_image", "_baseline", "_payload", "_candidate", "_paths"]) {
            if (python.globals.has(name)) python.globals.delete(name);
          }
        }
      } else throw new Error("Unknown extraction request.");
      const binary = result?.image ?? result?.pdf;
      postMessage({ api_version: 1, id, type: "result", result }, binary ? [binary.buffer] : []);
    } catch (error) {
      postMessage({ api_version: 1, id, type: "error", error_name: error.name,
        message: `Python extraction unavailable: ${error.message}` });
    }
  });
};
