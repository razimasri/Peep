import { extractPaper, sha256 } from "./extract-papers.js";

function rows(database, sql, values = []) {
  return database.exec(sql, values)[0]?.values ?? [];
}

function insert(database, table, fields) {
  const columns = Object.keys(fields);
  database.run(
    `INSERT INTO ${table} (${columns.join(",")}) VALUES (${columns.map(() => "?").join(",")})`,
    Object.values(fields),
  );
  return rows(database, "SELECT last_insert_rowid()")[0][0];
}

async function fileAt(folder, path, create = false) {
  const parts = path.split("/");
  const name = parts.pop();
  for (const part of parts) folder = await folder.getDirectoryHandle(part, { create });
  return folder.getFileHandle(name, { create });
}

async function optionalFile(folder, path) {
  try {
    return await (await fileAt(folder, path)).getFile();
  } catch (error) {
    if (error.name !== "NotFoundError") throw error;
    return null;
  }
}

async function checkDatabaseIsIdle(folder, path) {
  for (const suffix of ["-wal", "-journal"]) {
    if (await optionalFile(folder, path + suffix)) {
      throw new Error("Close the Peep database in other apps before extracting papers.");
    }
  }
}

function sourcePath(pair, role) {
  const name = `${pair.code}_${pair.session}${String(pair.year).slice(-2)}_${role}_${pair.component}.pdf`;
  return `Cambridge/IGCSE/${pair.code}/${pair.year}/${name}`;
}

async function sourceCopy(folder, path, hash, bytes) {
  const handle = await fileAt(folder, `repository/${path}`, true);
  const file = await handle.getFile();
  if (file.size && await sha256(await file.arrayBuffer()) !== hash) {
    throw new Error("a saved PDF copy has different contents");
  }
  if (!file.size) {
    const writer = await handle.createWritable({ mode: "exclusive" });
    try {
      await writer.write(bytes);
      await writer.close();
    } catch (error) {
      await writer.abort().catch(() => {});
      throw error;
    }
  }
  if (await sha256(await (await handle.getFile()).arrayBuffer()) !== hash) {
    throw new Error("Repository PDF verification failed.");
  }
  return path;
}

async function repositorySource(folder, database, pair, role, source, bytes) {
  const existing = rows(database, "SELECT relative_path FROM local_file WHERE sha256=?", [source.hash])[0]?.[0];
  if (existing) return sourceCopy(folder, existing, source.hash, bytes);
  const base = sourcePath(pair, role);
  let number = 1;
  while (true) {
    const path = number === 1 ? base : base.replace(/\.pdf$/, `-${number}.pdf`);
    const occupied = rows(database, "SELECT 1 FROM local_file WHERE relative_path=?", [path]).length;
    const file = await optionalFile(folder, `repository/${path}`);
    if (!occupied && (!file || await sha256(await file.arrayBuffer()) === source.hash)) {
      return sourceCopy(folder, path, source.hash, bytes);
    }
    number++;
  }
}

async function finishIntake(folder, database, directory = null) {
  if (!directory) {
    try {
      directory = await folder.getDirectoryHandle("import");
    } catch (error) {
      if (error.name === "NotFoundError") return;
      throw error;
    }
  }
  for await (const entry of directory.values()) {
    if (entry.kind === "directory") {
      await finishIntake(folder, database, entry);
    } else if (/\.pdf$/i.test(entry.name)) {
      const hash = await sha256(await (await entry.getFile()).arrayBuffer());
      const stored = rows(database, `SELECT f.relative_path FROM local_file f
        JOIN document d ON d.file_id=f.id WHERE f.sha256=?`, [hash])[0]?.[0];
      if (!stored) continue;
      if (stored.split("/").some((part) => !part || part === "." || part === ".." || /[\\:]/.test(part))) {
        throw new Error("Invalid repository source path.");
      }
      const copy = await optionalFile(folder, `repository/${stored}`);
      if (!copy || await sha256(await copy.arrayBuffer()) !== hash) {
        throw new Error(`Repository verification failed for ${entry.name}.`);
      }
      if (await sha256(await (await entry.getFile()).arrayBuffer()) !== hash) {
        throw new Error(`Intake PDF changed during import: ${entry.name}.`);
      }
      await directory.removeEntry(entry.name);
    }
  }
}

function register(database, paperId, kind, source, pages, path) {
  const fileId = rows(database, "SELECT id FROM local_file WHERE sha256 = ?", [source.hash])[0]?.[0]
    ?? insert(database, "local_file", {
      sha256: source.hash, relative_path: path, media_type: "application/pdf", byte_count: source.file.size,
    });
  const documentId = insert(database, "document", {
    file_id: fileId, kind, original_filename: source.file.name,
  });
  insert(database, "paper_document", { paper_id: paperId, document_id: documentId });
  pages.forEach((page, index) => insert(database, "document_page", {
    document_id: documentId, page_index: index, width_pt: page.width, height_pt: page.height, rotation: 0,
  }));
  const runId = insert(database, "extraction_run", {
    document_id: documentId, importer_name: "Cambridge browser MCQ", importer_version: "1",
    profile_key: "text-mcq", profile_version: "1", state: "needs_review",
    diagnostics_json: JSON.stringify([{ reason: "Review against the original PDF, especially diagrams and formatting." }]),
  });
  return [documentId, runId];
}

function existingPaper(database, pair) {
  const documents = rows(database, `
    SELECT f.sha256, d.kind, pd.paper_id FROM document AS d
    JOIN local_file AS f ON f.id = d.file_id
    LEFT JOIN paper_document AS pd ON pd.document_id = d.id
    WHERE f.sha256 IN (?, ?)`, [pair.qp.hash, pair.ms.hash]);
  if (documents.length) {
    const qp = documents.find(([hash, kind]) => hash === pair.qp.hash && kind === "question_paper");
    const ms = documents.find(([hash, kind]) => hash === pair.ms.hash && kind === "mark_scheme");
    return qp?.[2] != null && qp[2] === ms?.[2]
      ? "already extracted." : "a source is already in the database. Existing records were kept.";
  }
  if (rows(database, `
    SELECT 1 FROM paper_entry AS p JOIN syllabus_edition AS e ON e.id = p.edition_id
    JOIN syllabus AS s ON s.id = e.syllabus_id
    WHERE s.awarding_body = 'Cambridge' AND s.code = ? AND p.exam_year = ?
      AND p.series_code = ? AND p.component_code = ? AND p.variant_code = ?`,
  [pair.code, pair.year, pair.session, ...pair.component]).length) {
    return "this paper already exists with different PDFs.";
  }
  return null;
}

function writePaper(database, pair, parsed, paths) {
  const syllabus = rows(database, "SELECT id FROM syllabus WHERE awarding_body = 'Cambridge' AND code = ?", [pair.code])[0]?.[0]
    ?? insert(database, "syllabus", {
      awarding_body: "Cambridge", code: pair.code, qualification: "Unverified", title: `Cambridge ${pair.code}`,
    });
  const editions = rows(database, `
    SELECT id FROM syllabus_edition WHERE syllabus_id = ? AND ? BETWEEN first_exam_year AND last_exam_year
    ORDER BY publication_version = 'unverified', id`, [syllabus, pair.year]);
  const edition = editions[0]?.[0] ?? insert(database, "syllabus_edition", {
    syllabus_id: syllabus, first_exam_year: pair.year, last_exam_year: pair.year, publication_version: "unverified",
  });
  const format = rows(database, `
    SELECT id FROM assessment_format WHERE format_key = 'cambridge-mcq' AND format_revision = '1'`)[0]?.[0]
    ?? insert(database, "assessment_format", {
      format_key: "cambridge-mcq", format_revision: "1", description: "Cambridge multiple choice",
    });
  const paper = insert(database, "paper", {
    exam_year: pair.year, series_code: pair.session, maximum_marks: parsed.answers.size,
  });
  insert(database, "paper_entry", {
    paper_id: paper, edition_id: edition, exam_year: pair.year, series_code: pair.session,
    component_code: pair.component[0], variant_code: pair.component[1], assessment_format_id: format,
  });
  const [document, qpRun] = register(database, paper, "question_paper", pair.qp, parsed.qp.pages, paths[0]);
  const [, msRun] = register(database, paper, "mark_scheme", pair.ms, parsed.ms.pages, paths[1]);
  const scheme = insert(database, "mark_scheme", { extraction_run_id: msRun });

  for (const { number, stem, choices, pageIndex, marker, bottom } of parsed.qp.questions) {
    const label = String(number);
    const question = insert(database, "question", { origin: "paper", paper_id: paper, source_key: label, printed_label: label });
    const revision = insert(database, "question_revision", { question_id: question, revision_number: 1, extraction_run_id: qpRun });
    const part = insert(database, "question_part", {
      revision_id: revision, part_path: "", printed_label: label, position: 0, response_kind: "single_choice", maximum_marks: 1,
    });
    const page = parsed.qp.pages[pageIndex];
    const region = insert(database, "source_region", {
      document_id: document, page_index: pageIndex, x0: Math.max(0, marker.x - 4), x1: page.width,
      y0: Math.max(0, page.height - marker.y - Math.max(12, marker.height)), y1: page.height - bottom,
    });
    insert(database, "part_source", { part_id: part, position: 0, region_id: region });
    insert(database, "content_block", { part_id: part, position: 0, kind: "text", plain_text: stem });
    for (const [position, label] of [..."ABCD"].entries()) {
      const choice = insert(database, "question_choice", { part_id: part, position, label });
      insert(database, "content_block", {
        part_id: part, choice_id: choice, position: 0, kind: "text", plain_text: choices[label].join("\n").trim(),
      });
    }
    const answer = parsed.answers.get(number);
    const entry = insert(database, "mark_entry", {
      scheme_id: scheme, position: number - 1, printed_label: label, maximum_marks: 1,
      answer_text: answer, rules_json: JSON.stringify({ correct_choice: answer }),
    });
    insert(database, "part_mark_entry", { part_id: part, entry_id: entry, review_state: "proposed" });
  }
}

export async function savePapers({ SQL, folder, path, sourceFile, schema, pairs, progress }) {
  if (folder) await checkDatabaseIsIdle(folder, path);
  const source = folder ? await optionalFile(folder, path) : sourceFile;
  const bytes = source ? await source.arrayBuffer() : null;
  const originalHash = bytes ? await sha256(bytes) : null;
  const database = new SQL.Database(bytes ? new Uint8Array(bytes) : undefined);
  try {
    if (!bytes) database.run(await schema());
    database.run("PRAGMA foreign_keys = ON; PRAGMA trusted_schema = OFF;");
    const results = [];
    let imported = 0;
    for (const [index, pair] of pairs.entries()) {
      progress(index + 1, pairs.length);
      try {
        const existing = existingPaper(database, pair);
        if (existing) {
          results.push(`${pair.key}: ${existing}`);
          continue;
        }
        const parsed = await extractPaper(pair);
        const qpPath = folder
          ? await repositorySource(folder, database, pair, "qp", pair.qp, parsed.qp.bytes)
          : `sources/${pair.qp.hash}.pdf`;
        const msPath = folder
          ? await repositorySource(folder, database, pair, "ms", pair.ms, parsed.ms.bytes)
          : `sources/${pair.ms.hash}.pdf`;
        database.run("BEGIN");
        try {
          writePaper(database, pair, parsed, [qpPath, msPath]);
          database.run("COMMIT");
        } catch (error) {
          database.run("ROLLBACK");
          throw error;
        }
        imported++;
        results.push(`${pair.key}: extracted ${parsed.answers.size} questions for review.`);
      } catch (error) {
        results.push(`${pair.key}: ${error.message}.`);
      }
    }
    if (!imported) {
      if (folder) {
        try {
          if (await sha256(await (await optionalFile(folder, path)).arrayBuffer()) !== originalHash) {
            throw new Error("Database changed during import.");
          }
          await finishIntake(folder, database);
        }
        catch (error) { results.push(`Intake cleanup pending: ${error.message}`); }
      }
      return { imported, results };
    }

    if (rows(database, "PRAGMA integrity_check")[0]?.[0] !== "ok" || rows(database, "PRAGMA foreign_key_check").length) {
      throw new Error("Database checks failed. The existing database was kept.");
    }
    if (!folder) return { imported, results, download: database.export() };
    await checkDatabaseIsIdle(folder, path);
    const handle = await fileAt(folder, path, true);
    const writer = await handle.createWritable({ mode: "exclusive" });
    const exported = database.export();
    try {
      const current = await (await handle.getFile()).arrayBuffer();
      const currentHash = current.byteLength ? await sha256(current) : null;
      if (currentHash !== originalHash) throw new Error("The database changed during extraction. Open the folder again and retry.");
      await checkDatabaseIsIdle(folder, path);
      await writer.write(exported);
      await writer.close();
    } catch (error) {
      await writer.abort().catch(() => {});
      throw error;
    }
    try {
      if (await sha256(await (await handle.getFile()).arrayBuffer()) !== await sha256(exported)) {
        throw new Error("Saved database verification failed.");
      }
      await finishIntake(folder, database);
    } catch (error) {
      results.push(`Import saved. Intake cleanup pending: ${error.message}`);
    }
    return { imported, results };
  } finally {
    database.close();
  }
}
