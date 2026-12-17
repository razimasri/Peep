// Reports a module that fails to load as an ordinary extraction error.
const pending = [];
let failure;
const report = (request) =>
  postMessage({
    api_version: 1,
    id: request.id,
    type: "error",
    error_name: failure.name,
    message: failure.message,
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
