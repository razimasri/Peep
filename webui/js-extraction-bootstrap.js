// Reports a module that fails to load as a worker-load fault on every request.
const pending = [];
let failure;
const report = (request) =>
  postMessage({
    api_version: 1,
    id: request.id,
    type: "error",
    // Every request fails the same way: a host fault, not a document verdict.
    error_name: "WorkerLoadError",
    message: "Extraction worker failed to load. " + failure.name + ": " + failure.message,
  });
self.onmessage = (event) => {
  if (failure) report(event.data);
  else pending.push(event);
};
import(new URL("./js-extraction-worker.js", self.location.href).href)
  .then(() => {
    for (const event of pending.splice(0)) self.onmessage(event);
  })
  .catch((error) => {
    failure = error;
    for (const event of pending.splice(0)) report(event.data);
  });
