# Extraction development conventions

Read [the extraction architecture and maintenance contract](schema/extraction-versioning.md)
and [the review workflow](benchmark/DEVELOPMENT.md) before changing extraction.

- Components in `importers/extraction_versions.py` have independent positive integer
  behaviour revisions. Increment affected components for meaningful output changes;
  pure refactoring does not require a bump. Follow dependency invalidation.
- Register new executable components, dependencies and applicable pipelines. Keep
  detection/reconstruction together where the implementation cannot separate them.
- Persist component versions and input versions on every new deterministic extraction
  run. Preserve provenance during copying, exports, migration and reconciliation.
  Missing provenance is unknown; never stamp legacy content with current versions.
- The browser uses Python extraction through the local tool. Do not add parallel
  browser heuristics. Rendering changes do not invalidate semantic extraction.
- Maintenance is a future worker. Do not start background extraction, sweep the
  catalogue, or replace existing content as part of ordinary versioning changes.
- Keep local PDFs, banks, generated reviews and user work out of commits.
