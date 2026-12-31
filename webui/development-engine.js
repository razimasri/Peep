// This alpha is a testing environment: show the debugger unless explicitly disabled.
// Guests of Peep Shared never see it.
export const developerMode = !globalThis.PEEP_SHARED && new URLSearchParams(globalThis.location?.search ?? "").get("developer") !== "0";
