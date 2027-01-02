// Hosted only. Speculate on the PDF, never on database pages. The scheduler
// still chooses exactly one job from the live plan under the document lock.
import { ExtractionClient } from "./extraction-client.js";
import { updateKey, whileReading } from "./hosted-aside.js";
import { prepareSchemeAhead } from "./library-storage.js";

// Without them nothing is read ahead, and every update is read and saved alone.
const readGlyphs = bank => bank.glyphAssignments().catch(error => { console.warn("Updates are not read ahead: " + error.message); return null; });

export function maintenancePool(width, onSaved) {
  const clients = Array.from({ length: width }, () => new ExtractionClient(undefined, { keepAlive: true }));
  const ahead = new Map();
  let current;

  function discard(slot) {
    ahead.delete(slot.candidate.document_id);
    slot.client.cancel();
  }

  function releaseIdle() {
    for (const slot of ahead.values()) discard(slot);
    for (const client of clients) if (client !== current?.client && client.worker) client.cancel();
  }

  function reserve(candidate) {
    const used = new Set([...ahead.values()].map(slot => slot.client));
    const client = clients.find(client => client !== current?.client && !used.has(client));
    return { client, candidate, generation: client.generation, warm: Boolean(client.worker) };
  }

  async function prepare(bank, slot, glyphs) {
    const { candidate, client, generation } = slot;
    const started = performance.now();
    try {
      const file = await bank.files.repositoryFile(candidate.path);
      if (!file || file.size !== candidate.size || bank.closed || generation !== client.generation) return;
      const assignments = await glyphs;
      if (!assignments || generation !== client.generation) return;
      if (candidate.kind === "mark_scheme") {
        await prepareSchemeAhead(file, slot, assignments);
      } else {
        await client.preExtractRevision(file, candidate.name, candidate.options, assignments);
      }
      slot.prepared = generation === client.generation;
    } catch (error) {
      // Speculation isn't an attempt. Retry once on the verified original
      // when the scheduler actually selects this document. One stopped by the
      // time limit would only take as long again: it fails then.
      if (error.name === "TimeLimit") slot.timedOut = error;
      if (generation === client.generation) client.cancel();
    } finally {
      slot.prepMs = Math.round(performance.now() - started);
    }
  }

  function take(bank, candidate, upcoming) {
    const wanted = new Map([candidate, ...upcoming].map(item => [item.document_id, item]));
    for (const slot of ahead.values()) {
      const old = slot.candidate, next = wanted.get(old.document_id);
      if (!next || next.signature !== old.signature || next.name !== old.name || next.path !== old.path)
        discard(slot);
    }
    current = ahead.get(candidate.document_id) ?? reserve(candidate);
    ahead.delete(candidate.document_id);
    let glyphs;
    for (const item of upcoming) {
      if (ahead.has(item.document_id)) continue;
      glyphs ??= readGlyphs(bank);
      readAhead(bank, item, glyphs);
    }
    return current;
  }

  // The next document already read that can share the save being made, or
  // undefined. It leaves the queue; a refused one is read again on its turn.
  function join(kind) {
    const slot = [...ahead.values()].find(slot => slot.prepared && slot.candidate.kind === kind);
    if (slot) ahead.delete(slot.candidate.document_id);
    return slot;
  }

  // Its worker is free once a joined document is prepared for the save.
  function readAhead(bank, candidate, glyphs = readGlyphs(bank)) {
    const slot = reserve(candidate);
    ahead.set(candidate.document_id, slot);
    slot.ready = whileReading(updateKey(candidate.sha256), candidate.name, () => prepare(bank, slot, glyphs))
      .catch(error => {
        // Speculation is optional. Registration failure leaves the document
        // for a normal read when the scheduler selects it.
        if (error.name !== "LibraryBusy") throw error;
        slot.prepMs = 0;
      });
  }

  return {
    clients, take, releaseIdle, join, readAhead, saved: onSaved,
    // Don't keep a whole library-update window resident during a long import.
    yieldToIntake() {
      if (ahead.size > 1) releaseIdle();
    },
    finish(completed) {
      if (completed) onSaved();
      else current?.client.cancel();
      current = undefined;
    },
    get queue() {
      return [...ahead.values()].map(({ candidate, prepared, prepMs }) => ({
        key: "update:" + candidate.document_id, name: candidate.name,
        note: prepared ? "Update ready to save" : prepMs == null ? "Preparing update" : "Waiting for update",
        prepared: Boolean(prepared)
      }));
    },
  };
}
