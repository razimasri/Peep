// Fixed for this page, including bank switches and catalogue refreshes.
export const jsImport = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname) &&
  new URLSearchParams(location.search).get("devImport") === "javascript";
export const browserEngine = jsImport ? "javascript" : "python";
