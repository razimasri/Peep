// Fixed for this page, including bank switches and catalogue refreshes.
export const jsImport = true;
export const browserEngine = "javascript";
// This alpha is a testing environment: show the debugger unless explicitly disabled.
export const developerMode = new URLSearchParams(location.search).get("developer") !== "0";
