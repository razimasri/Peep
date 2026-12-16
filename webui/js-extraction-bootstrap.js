// Classic-worker bootstrap permits lazy loading of the existing UMD sql.js
// runtime while the actual engine remains shared native ESM.
let sqlite;
self.loadWhiskersSqlite = () => {
  sqlite ??= Promise.resolve()
    .then(() => {
      if (!self.initSqlJs)
        importScripts(
          new URL("./vendor/sql.js/sql-wasm.js", self.location.href).href,
        );
      return self.initSqlJs({
        locateFile: (name) =>
          new URL("./vendor/sql.js/" + name, self.location.href).href,
      });
    })
    .catch((error) => {
      sqlite = null;
      throw error;
    });
  return sqlite;
};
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
