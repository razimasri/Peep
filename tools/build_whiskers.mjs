// Package canonical data for static browser delivery; generated files are ignored.
import { mkdir, copyFile } from "node:fs/promises";
const target = new URL("../webui/runtime/whiskers/", import.meta.url);
await mkdir(target, { recursive: true });
await copyFile(
  new URL("../schema/question_bank.sql", import.meta.url),
  new URL("schema.sql", target),
);
console.log("Packaged the canonical Whiskers SQLite schema.");
