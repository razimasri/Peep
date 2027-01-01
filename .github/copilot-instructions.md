# Peep development policy

Read [AGENTS.md](../AGENTS.md) and follow it as the repository-wide policy.

- Peep is a recursive acronym: PEEP = Pedantic Exam Examining PEEP. Use this exact expansion wherever the name is explained.
- Peep is under active development; prioritize velocity, maintainability and economical use of AI quota.
- User instructions about low or critically low quota, stopping or wrapping up take precedence over normal workflows. Stop expanding the task; preserve coherent work and report remaining work concisely. At 5% or less, make no nonessential tool calls, tests or final review.
- Verification must be proportionate to scope and risk.
- Do not create or modify tests, fixtures, harnesses or verification scripts unless explicitly requested or necessary to reflect intentional behavior changes.
- E7 exception: agents may build and maintain the regression runner and start only its bounded smoke set (at most 200 papers, two workers, short counts only) on owner-designated local originals. The owner runs larger sets and decides whether changes are acceptable. No new fixtures, synthetic papers, AI review of bulk outputs or disclosure of blind differences.
- Prefer code inspection and existing narrowly targeted tests. Do not run full suites, parity checks, archive-wide extraction, bulk regression testing or AI-based visual verification without explicit permission.
- Do not repeatedly run tests after sufficient evidence, investigate unrelated failures or weaken existing tests.
- Avoid scope expansion, opportunistic refactoring and unnecessary abstractions. Reuse existing architecture and stop once the requested outcome is achieved.
- Essential exceptions for database integrity, data loss, security or safe migrations must be explained briefly.
- Cost follows the work, not the library: follow the Scaling section of AGENTS.md, and state the budget of a new library operation in `webui/budgets.js`.
- Every version bump in `webui/whiskers/versions.js` must declare its scope in `webui/whiskers/scopes.js`, or say there why it affects every paper. Follow [the scope rules](../schema/extraction-versioning.md#update-scopes); when in doubt, declare `"all"`.
