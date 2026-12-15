# Whiskers performance implementation prompt

Make a manual re-extraction responsive on a large writable Peep bank.
Read AGENTS.md, the Web UI guide, the extraction contract and error register
first. Trace the actual browser worker, planner, importer and publisher.

1. Keep the Whiskers Python worker warm for the writable library session.
   Preserve source updates, explicit cancellation and library switching.
2. Give manual work priority at document boundaries without cancelling a
   running extraction. Preserve dependency ordering, import serialization,
   cross-tab exclusion and background year/access/revision ordering. Show
   the actual preparation stages in Activity.
3. Plan and revalidate manual jobs using only the selected documents and
   required papers. Avoid redundant sweeps, transfers and database opens.
4. Reuse a transactional SQLite working copy in the worker. Detect external
   changes by content, maintain durable checkpoints, and publish through
   the existing verified, exclusive folder writer. Never let a cached or
   uncommitted image become authoritative. Reduce unchanged page writes
   where the filesystem supports this safely.
5. Keep the hosted site usable without installation. Offer an explicitly
   enabled loopback native Python extraction backend using the same versioned
   API, kernel and publication path. Keep PDFs local. Explain the remaining
   browser requirements and how to switch modes.

Use existing narrowly targeted checks only where the requested implementation
needs verification. Do not add tests, fixtures or verification scripts unless
they are explicitly requested. Do not run broad parity, archive-wide extraction,
or full test suites without explicit permission. Record limitations and any
remaining full-image work. Keep PDFs, banks, credentials and generated output
out of commits. Do not publish or change a user's bank as part of development.
