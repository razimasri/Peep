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
  // Papers read ahead whose reading gives the stored output: their notes wait for
  // one save of them all, and their workers read on through what is planned
  // (whiskers/reading-same.js). planned: what the last plan named, in its order.
  const noted = new Map();
  let planned = new Map(), reach = 0;

  function discard(slot) {
    ahead.delete(slot.candidate.document_id);
    slot.client.cancel();
  }

  function releaseIdle() {
    noted.clear();
    planned = new Map();
    for (const slot of ahead.values()) discard(slot);
    for (const client of clients) if (client !== current?.client && client.worker) client.cancel();
  }

  // lent: readers preparing a document that joined the save being made. One given
  // a new paper meanwhile would lose it to that preparation.
  const lent = new Set();
  function reserve(candidate) {
    const used = new Set([...ahead.values()].map(slot => slot.client));
    const client = clients.find(client => client !== current?.client && !used.has(client) && !lent.has(client));
    return { client, candidate, generation: client?.generation, warm: Boolean(client?.worker) };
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
      slot.done = true;
      slot.prepMs = Math.round(performance.now() - started);
    }
  }

  // Free workers go on with the next documents planned, one left for the document chosen.
  let filling = false, glyphsKept;
  // Asked of the library at most every ten seconds: a save compares them again.
  const glyphsNow = bank => (glyphsKept?.bank === bank && performance.now() - glyphsKept.at < 10000 ? glyphsKept
    : glyphsKept = { bank, at: performance.now(), value: readGlyphs(bank) }).value;
  async function refill(bank, glyphs) {
    if (filling) return;
    filling = true;
    try {
      for (const item of planned.values()) {
        if (ahead.size >= reach || bank.closed) break;
        if (ahead.has(item.document_id) || noted.has(item.document_id) || item.document_id === current?.candidate.document_id) continue;
        if (!await bank.files.hasOriginal(item.path)) { planned.delete(item.document_id); continue; }
        if (ahead.size >= reach || ahead.has(item.document_id) || planned.get(item.document_id) !== item) continue;
        readAhead(bank, item, glyphs ??= glyphsNow(bank));
      }
    } finally { filling = false; }
  }
  // items: the automatic updates of a new plan, in order. most: how many may be read at once.
  function feed(bank, items, most) {
    planned = new Map(items.map(item => [item.document_id, item]));
    reach = Math.min(most, clients.length - 1);
    // What the plan no longer names gives its worker back.
    for (const slot of [...ahead.values()]) {
      const next = planned.get(slot.candidate.document_id);
      if (!next || next.signature !== slot.candidate.signature || next.path !== slot.candidate.path) discard(slot);
    }
    for (const [id, { candidate }] of noted) {
      const next = planned.get(id);
      if (!next || next.signature !== candidate.signature || next.path !== candidate.path) noted.delete(id);
    }
    return refill(bank).catch(error => console.warn("Updates are not read ahead: " + error.message));
  }
  // Until a document being read ahead is read.
  const settle = id => ahead.get(id)?.ready;
  // Until all being read ahead are read, or the time is up: one turn then notes them together.
  const settleAll = ms => Promise.race([Promise.allSettled([...ahead.values()].map(slot => slot.ready)), new Promise(resolve => setTimeout(resolve, ms))]);
  // Workers, a waiter and a saver. Each reader asks, as soon as it has read a paper,
  // whether the reading gives the stored output, hands the note to the waiting
  // list (noted) and reads on; the saver takes the list when its turn comes. A
  // save changes the library under such a question: the server then refuses the
  // old version's pages (server-files.js RemoteFile) and the question is asked
  // again of the new one. The note save lets the questions being asked end before
  // it commits (quiet). Each note is looked at again when saved (recordSame).
  // Not for what a person approved or what was held before: those get their own look.
  const compared = { same: 0, differs: 0, failed: 0, again: 0, error: "" };
  const comparable = candidate => candidate.kind !== "mark_scheme" && candidate.automatic && !candidate.approved && !candidate.heldBefore;
  const asking = new Set();
  let closed = null;
  // What says which library was read: a save makes another.
  const edition = file => file.peepRemote?.version ?? `${file.size}:${file.lastModified}`;
  function check(bank, slot) {
    if (slot.checked) return;
    return slot.checking ??= (async () => {
      const { candidate, client, generation } = slot;
      const held = () => generation === client.generation && ahead.get(candidate.document_id) === slot && !bank.closed;
      for (let attempt = 0; ; attempt++) {
        while (closed) await closed;
        if (!held()) return;
        let read;
        const ask = (async () => {
          const [library, file] = await Promise.all([bank.dbHandle.getFile(), bank.files.repositoryFile(candidate.path)]);
          read = edition(library);
          return client.checkPrivateRevision(library, file, candidate.options, candidate.name);
        })();
        asking.add(ask);
        try {
          const found = await ask;
          slot.checked = true;
          if (!found.same) return void compared.differs++;
          if (!held()) return;
          ahead.delete(candidate.document_id);
          noted.set(candidate.document_id, { candidate, note: found.note });
          compared.same++;
          return;
        } catch (error) {
          if (generation !== client.generation) return;
          // Whatever it failed with, under a library that a save replaced meanwhile it is no verdict.
          const overtaken = read === undefined || await bank.dbHandle.getFile().then(now => edition(now) !== read, () => true);
          if (generation !== client.generation) return;
          // Eight times over it is a fault of its own.
          if (overtaken && (slot.again = (slot.again ?? 0) + 1) <= 8) {
            compared.again++;
            if (attempt < 3) continue;
            // Saves keep overtaking it: the saver's turn, when none can, asks again (compare).
            return;
          }
          // It is compared again when it is saved, which says why.
          slot.checked = true;
          compared.failed++;
          compared.error = `${error.name}: ${error.message}`.slice(0, 120);
          return;
        } finally { asking.delete(ask); }
      }
    })().finally(() => { slot.checking = undefined; });
  }
  // Before a commit: no new question starts, and those being asked end (or five
  // seconds pass: the rest are asked again). Returns what reopens the asking.
  async function quiet() {
    let open;
    const mine = closed = new Promise(resolve => { open = resolve; });
    await Promise.race([Promise.allSettled([...asking]), new Promise(resolve => setTimeout(resolve, 5000))]);
    return () => { if (closed === mine) closed = null; open(); };
  }
  // Until every paper read ahead has its answer.
  async function compare(bank) {
    const waiting = [...ahead.values()].filter(({ prepared, checked, candidate }) => prepared && !checked && comparable(candidate));
    if (!waiting.length) return;
    await Promise.all(waiting.map(slot => check(bank, slot)));
    refill(bank).catch(() => {});
  }
  // Until so many notes wait, nothing more is being read or asked, or the time is up.
  async function gather(most, ms) {
    const until = performance.now() + ms;
    const busy = () => [...ahead.values()].some(slot => !slot.done || slot.checking);
    while (noted.size < most && busy() && performance.now() < until) await new Promise(resolve => setTimeout(resolve, 100));
  }
  // The notes ready for a save; they leave the pool.
  function takeNotes() {
    const found = [...noted.values()];
    // Out of the plan too: a further round in the same turn must not read them again.
    for (const id of noted.keys()) planned.delete(id);
    noted.clear();
    return found;
  }

  function take(bank, candidate, upcoming) {
    const wanted = new Map([...planned.values(), candidate, ...upcoming].map(item => [item.document_id, item]));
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
    const slot = [...ahead.values()].find(slot => slot.prepared && !slot.checking && slot.candidate.kind === kind);
    if (slot) { ahead.delete(slot.candidate.document_id); lent.add(slot.client); }
    return slot;
  }

  // Its worker is free once a joined document is prepared for the save.
  function readAhead(bank, candidate, glyphs = readGlyphs(bank)) {
    // One worker stays free for the document chosen.
    if (ahead.size >= clients.length - 1) return;
    const slot = reserve(candidate);
    if (!slot.client) return;
    ahead.set(candidate.document_id, slot);
    slot.ready = whileReading(updateKey(candidate.sha256), candidate.name, () => prepare(bank, slot, glyphs))
      .catch(error => {
        // Speculation is optional. Registration failure leaves the document
        // for a normal read when the scheduler selects it.
        if (error.name !== "LibraryBusy") throw error;
        slot.prepMs = 0;
      })
      // Read: it asks at once whether that is the stored output, and its reader goes on.
      .then(() => slot.prepared && comparable(candidate) && ahead.get(candidate.document_id) === slot
        ? Promise.resolve(check(bank, slot)).then(() => { refill(bank).catch(() => {}); }) : undefined);
  }

  return {
    clients, take, releaseIdle, join, readAhead, feed, settle, settleAll, compare, compared, takeNotes, quiet, gather, saved: onSaved,
    // A joined document is prepared for its save: its reader may read again.
    returned(slot) { lent.delete(slot.client); },
    isNoted: id => noted.has(id),
    // For the log: how many of the documents being read ahead are read, of how many.
    get read() { return `${[...ahead.values()].filter(slot => slot.done).length}/${ahead.size}`; },
    get notes() { return noted.size; },
    // Papers read whose question every save overtook: the turn asks again.
    get left() { return [...ahead.values()].filter(slot => slot.prepared && !slot.checked && !slot.checking && comparable(slot.candidate)).length; },
    // Papers read ahead that differ, or could not be compared: each holds its worker until it is saved.
    // So does one whose reading ahead failed: its save reads it again and says why.
    // And one that is not compared ahead (a mark scheme, a paper held before): only a save takes it.
    get differing() { return [...ahead.values()].filter(slot => slot.prepared ? slot.checked || !comparable(slot.candidate) : slot.done).map(slot => slot.candidate.document_id); },
    // Don't keep a whole library-update window resident during a long import.
    yieldToIntake() {
      if (ahead.size >= clients.length) releaseIdle();
    },
    finish(completed) {
      if (completed) onSaved();
      else current?.client.cancel();
      current = undefined;
      lent.clear();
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
