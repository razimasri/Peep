// This alpha is a testing environment: show the debugger unless explicitly disabled.
export const developerMode = new URLSearchParams(globalThis.location?.search ?? "").get("developer") !== "0";
