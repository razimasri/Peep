// SQLite over a library that is read in pieces, never loaded whole. Changes stay
// in memory as whole pages until the host writes them to the saved file. Runs in
// workers and Node; file access arrives as a source of bytes.
import { t as initialize } from "./vendor/sqlite-wasm-3.55.0/sqlite3.mjs";

const BLOCK = 65536;
// Sequential reads fetch up to this many blocks at once.
const AHEAD = 64;
// A shorter stretch, for reads that land near one another (PagedFile.block).
const NEAR = 16;
// The page at 1 GiB, which SQLite never uses.
const LOCK_PAGE = 0x40000000;

// Every read of a library file by this worker so far, for budgets.js.
export const fileReads = { reads: 0, bytes: 0 };

class PagedFile {
  // overlay: the changes() of an earlier database opened on the same source,
  // not yet saved. This one starts from the source with those pages, and its
  // own changes() carry them too: several papers prepared one on another
  // become one save.
  constructor({ size, read, nativeCommit, overlay }, cacheBytes) {
    this.nativeCommit = nativeCommit;
    this.readSource = read;
    this.sourceSize = this.baseSize = this.size = size;
    this.limit = Math.max(AHEAD * 2, Math.ceil(cacheBytes / BLOCK));
    this.blocks = new Map();
    this.pages = new Map();
    this.pageSize = 0;
    this.ahead = 1;
    this.next = -1;
    if (overlay) {
      const step = overlay.pageSize;
      if (!step || overlay.size % step) throw new Error("Unexpected earlier changes.");
      for (const { offset, bytes } of overlay.ranges) {
        if (offset % step || bytes.length % step) throw new Error("Unexpected earlier changes.");
        for (let at = 0; at < bytes.length; at += step) this.pages.set(offset + at, bytes.slice(at, at + step));
      }
      this.pageSize = step;
      this.baseSize = Math.min(size, overlay.size);
      this.size = overlay.size;
    }
  }
  block(index) {
    let block = this.blocks.get(index);
    if (block) {
      this.blocks.delete(index);
      this.blocks.set(index, block);
      return block;
    }
    const wanted = index;
    if (this.whole) {
      index -= index % AHEAD;
      this.ahead = AHEAD;
    } else if (index === this.next) {
      this.ahead = Math.min(this.ahead * 2, AHEAD);
      this.next = index + this.ahead;
    } else {
      // While one long record is read (Database.near): once a quarter of a
      // stretch is held, fetch all of it, which reads at most four times what
      // was wanted there.
      const held = (from, count) => {
        let found = 0;
        for (let i = from; i < from + count; i++) if (this.blocks.has(i)) found++;
        return found * 4 >= count;
      };
      const span = this.near ? [AHEAD, NEAR].find(count => held(index - index % count, count)) : undefined;
      if (span) index -= index % span;
      this.ahead = span ?? 1;
      this.next = span ? -1 : index + 1;
    }
    const start = index * BLOCK;
    const length = Math.min(this.ahead * BLOCK, this.sourceSize - start);
    const bytes = this.readSource(start, length);
    fileReads.reads++;
    fileReads.bytes += bytes.length;
    if (bytes.length !== length) throw new Error("The library file could not be read completely.");
    for (let i = 0; i * BLOCK < length; i++)
      if (!this.blocks.has(index + i)) this.blocks.set(index + i,
        // A view would keep its whole chunk alive; during a scan all of it is wanted.
        this.whole ? bytes.subarray(i * BLOCK, (i + 1) * BLOCK) : bytes.slice(i * BLOCK, (i + 1) * BLOCK));
    block = this.blocks.get(wanted);
    const limit = this.whole ? Math.max(this.limit, AHEAD * 8) : this.limit;
    for (const key of this.blocks.keys()) {
      if (this.blocks.size <= limit) break;
      if (key !== wanted) this.blocks.delete(key);
    }
    return block;
  }
  // Fills target; returns false when the request passes the end of the file.
  read(target, offset) {
    let done = 0;
    while (done < target.length) {
      const at = offset + done;
      const start = this.pageSize ? at - at % this.pageSize : -1;
      const page = this.pageSize ? this.pages.get(start) : undefined;
      let part;
      if (page) part = page.subarray(at - start);
      else if (at < this.baseSize) {
        const index = Math.floor(at / BLOCK);
        const end = Math.min((index + 1) * BLOCK, this.baseSize, this.pageSize ? start + this.pageSize : Infinity);
        part = this.block(index).subarray(at - index * BLOCK, end - index * BLOCK);
      } else if (at < this.size) part = new Uint8Array(Math.min(this.size - at, target.length - done));
      else { target.fill(0, done); return false; }
      part = part.subarray(0, target.length - done);
      target.set(part, done);
      done += part.length;
    }
    return true;
  }
  write(bytes, offset) {
    this.pageSize ||= bytes.length;
    if (bytes.length !== this.pageSize || offset % this.pageSize) throw new Error("Unexpected partial page write.");
    this.pages.set(offset, bytes.slice());
    this.size = Math.max(this.size, offset + bytes.length);
  }
  truncate(size) {
    for (const offset of this.pages.keys()) if (offset >= size) this.pages.delete(offset);
    this.baseSize = Math.min(this.baseSize, size);
    this.size = size;
  }
  // Several private commits (e.g. extraction, activation and listing) become
  // ONE native commit. SQLite advances the original disk counter exactly once.
  nextCounter() {
    const first = this.block(0);
    return (new DataView(first.buffer, first.byteOffset).getUint32(24) + 1) >>> 0;
  }
  // Changed ranges in file order, with neighbouring pages joined.
  changes() {
    // A page added at the end and freed again in the same save is never written
    // by SQLite, but the file does grow by it. Hosted's writer wants every added
    // page, except the one SQLite reserves for its lock: send these empty.
    if (this.nativeCommit) for (let at = this.sourceSize; at < this.size; at += this.pageSize)
      if (at !== LOCK_PAGE && !this.pages.has(at)) this.pages.set(at, new Uint8Array(this.pageSize));
    const offsets = [...this.pages.keys()].sort((a, b) => a - b);
    const ranges = [];
    for (let i = 0; i < offsets.length;) {
      let end = i + 1;
      while (end < offsets.length && offsets[end] === offsets[end - 1] + this.pageSize && end - i < 2048) end++;
      const bytes = new Uint8Array((end - i) * this.pageSize);
      for (let j = i; j < end; j++) bytes.set(this.pages.get(offsets[j]), (j - i) * this.pageSize);
      ranges.push({ offset: offsets[i], bytes });
      i = end;
    }
    if (this.nativeCommit && ranges.length) {
      if (ranges[0].offset !== 0) throw new Error("Missing database header in prepared changes.");
      const header = new DataView(ranges[0].bytes.buffer);
      const next = this.nextCounter();
      header.setUint32(24, next);
      header.setUint32(92, next);
    }
    return { size: this.size, ranges, pageSize: this.pageSize };
  }
}

// A new database written straight to temporary storage (an export), so its size
// is not bounded by memory. storage: { read(target, offset) -> bytes read,
// write(bytes, offset), truncate(size), size() }, all synchronous.
class StoredFile {
  constructor(storage) { this.storage = storage; }
  get size() { return this.storage.size(); }
  read(target, offset) {
    const count = this.storage.read(target, offset);
    if (count < target.length) target.fill(0, count);
    return count === target.length;
  }
  write(bytes, offset) { this.storage.write(bytes, offset); }
  truncate(size) { this.storage.truncate(size); }
}

// Databases use in-memory journals, so this VFS only ever opens library files.
function installPagedVfs({ capi, wasm, vfs }) {
  const named = new Map();
  const opened = new Map();
  const io = new capi.sqlite3_io_methods();
  io.$iVersion = 1;
  const methods = new capi.sqlite3_vfs();
  const standard = new capi.sqlite3_vfs(capi.sqlite3_vfs_find(null));
  methods.$iVersion = 2;
  methods.$szOsFile = capi.sqlite3_file.structInfo.sizeof;
  methods.$mxPathname = 512;
  methods.$xRandomness = standard.$xRandomness;
  methods.$xSleep = standard.$xSleep;
  const guard = (code, operation) => (pointer, ...args) => {
    const file = opened.get(pointer);
    try { return operation(file, ...args) ?? 0; }
    catch (error) { file.error = error; return code; }
  };
  const view = (pointer, length) => wasm.heap8u().subarray(Number(pointer), Number(pointer) + length);
  vfs.installVfs({
    io: { struct: io, methods: {
      xClose: pointer => { opened.delete(pointer); return 0; },
      xRead: guard(capi.SQLITE_IOERR_READ, (file, target, length, offset) =>
        file.read(view(target, length), Number(offset)) ? 0 : capi.SQLITE_IOERR_SHORT_READ),
      xWrite: guard(capi.SQLITE_IOERR_WRITE, (file, source, length, offset) => file.write(view(source, length), Number(offset))),
      xTruncate: guard(capi.SQLITE_IOERR_TRUNCATE, (file, size) => file.truncate(Number(size))),
      xSync: () => 0,
      xFileSize: guard(capi.SQLITE_IOERR_FSTAT, (file, out) => { wasm.poke64(out, BigInt(file.size)); }),
      xLock: () => 0,
      xUnlock: () => 0,
      xCheckReservedLock: (pointer, out) => { wasm.poke32(out, 0); return 0; },
      xFileControl: () => capi.SQLITE_NOTFOUND,
      xSectorSize: () => 4096,
      xDeviceCharacteristics: () => 0,
    } },
    vfs: { struct: methods, name: "peep-paged", methods: {
      xOpen(_, name, pointer, flags, outFlags) {
        const file = name && named.get(wasm.cstrToJs(name));
        if (!file) return capi.SQLITE_CANTOPEN;
        const handle = new capi.sqlite3_file(pointer);
        handle.$pMethods = io.pointer;
        handle.dispose();
        opened.set(pointer, file);
        if (outFlags) wasm.poke32(outFlags, flags);
        return 0;
      },
      xDelete: () => 0,
      xAccess(_, name, flags, out) { wasm.poke32(out, named.has(wasm.cstrToJs(name)) ? 1 : 0); return 0; },
      xFullPathname(_, name, size, out) { return wasm.cstrncpy(out, name, size) < size ? 0 : capi.SQLITE_CANTOPEN; },
      xGetLastError: () => 0,
    } },
  });
  return named;
}

let pending;
// wasm: the engine's bytes, for hosts that cannot fetch it beside this module.
export function openSqlite({ wasm } = {}) {
  return pending ??= load(wasm).catch(error => { pending = undefined; throw error; });
}

async function load(wasm) {
  const sqlite = await initialize({ print() {}, printErr() {}, ...(wasm && {
    instantiateWasm: (imports, done) => {
      WebAssembly.instantiate(wasm, imports).then(({ instance }) => done(instance));
      return {};
    },
  }) });
  const files = installPagedVfs(sqlite);
  let sequence = 0;
  // The last schema applied to an empty private database, as that database's
  // image: every extraction starts from the same empty tables.
  let prepared;
  // source: nothing for an empty private database, bytes, { size, read }, or
  // { storage } for a new database kept outside memory (StoredFile).
  class Database {
    constructor(source, { cacheBytes = 16 << 20 } = {}) {
      if (source instanceof Uint8Array) {
        const bytes = source;
        source = { size: bytes.length, read: (offset, length) => bytes.subarray(offset, offset + length) };
      }
      if (source) {
        this.name = "/library-" + ++sequence;
        this.file = source.storage ? new StoredFile(source.storage) : new PagedFile(source, cacheBytes);
        files.set(this.name, this.file);
      }
      try {
        this.db = new sqlite.oo1.DB({ filename: this.name ?? ":memory:", flags: "c", vfs: this.name ? "peep-paged" : undefined });
        this.run("PRAGMA journal_mode=MEMORY; PRAGMA temp_store=MEMORY");
      } catch (error) {
        // Opening reads the header, so the file can change under it as well.
        const failure = this.failure(error);
        this.close();
        throw failure;
      }
    }
    // SQLite reports only a disk error; a failed read of the file is a changed library.
    failure(error) {
      const cause = this.file?.error;
      if (!cause || error.name === "LibraryChanged") return error;
      return Object.assign(new Error("The library file changed or could not be read. Try again.", { cause }), { name: "LibraryChanged" });
    }
    execute(options) {
      if (this.file) this.file.error = undefined;
      try { this.db.exec(options); }
      catch (error) { throw this.failure(error); }
    }
    run(sql, params) {
      this.execute({ sql, bind: params?.length ? params : undefined });
      return this;
    }
    // Give a new, empty database its schema. A private in-memory database
    // takes the image kept from the last time the same schema was run, which
    // costs a copy; running a hundred CREATE statements costs far more.
    applySchema(schema) {
      if (this.file || prepared?.schema !== schema) {
        this.run(schema);
        if (!this.file) prepared = { schema, image: this.export() };
        return this;
      }
      const { image } = prepared, { capi, wasm } = sqlite;
      // SQLite owns and frees the copy, also when loading it fails.
      this.db.checkRc(capi.sqlite3_deserialize(this.db.pointer, "main", wasm.allocFromTypedArray(image), image.length,
        image.length, capi.SQLITE_DESERIALIZE_FREEONCLOSE | capi.SQLITE_DESERIALIZE_RESIZEABLE));
      return this;
    }
    // One row in, its rowid out. The statement is compiled once for each
    // distinct text and kept until the database closes: a document is written
    // as thousands of rows of a few dozen shapes.
    insert(sql, params) {
      if (this.file) this.file.error = undefined;
      try {
        let statement = (this.statements ??= new Map()).get(sql);
        if (!statement) this.statements.set(sql, statement = this.db.prepare(sql));
        try {
          if (params?.length) statement.bind(params);
          statement.step();
        } finally { statement.reset(true); }
        return Number(sqlite.capi.sqlite3_last_insert_rowid(this.db));
      } catch (error) { throw this.failure(error); }
    }
    // One entry per query that returned rows, as the shared readers expect.
    exec(sql, params) {
      const columns = [], values = [];
      this.execute({ sql, bind: params?.length ? params : undefined, rowMode: "array", resultRows: values, columnNames: columns });
      return values.length ? [{ columns, values }] : [];
    }
    // For checks that visit every page, though not in file order: many small
    // reads are slow in a browser, so fetch large pieces while they run.
    scan(operation) {
      if (!this.file) return operation();
      this.file.whole = true;
      try { return operation(); }
      finally {
        this.file.whole = false;
        this.file.blocks.clear();
      }
    }
    // For reading one long record. Its pages are often the free ones of a few
    // stretches of the file, taken out of order: each read lands near earlier
    // ones without following any, and would fetch one small piece. Not for
    // ordinary queries, whose reads it only makes larger.
    near(operation) {
      if (!this.file) return operation();
      this.file.near = true;
      try { return operation(); }
      finally { this.file.near = false; }
    }
    getRowsModified() { return this.db.changes(); }
    // The file's change counter (header bytes 24 to 27), which SQLite advances
    // once for every committed change, whoever makes it. Undefined without a file.
    changeCounter() {
      if (!this.file) return undefined;
      const bytes = new Uint8Array(4);
      this.file.read(bytes, 24);
      return new DataView(bytes.buffer).getUint32(0);
    }
    nextChangeCounter() {
      return this.file?.nativeCommit ? this.file.nextCounter() : (this.changeCounter() + 1) >>> 0;
    }
    changes() { return this.file.changes(); }
    // Bytes of changed pages held in memory so far.
    changedBytes() { return this.file.pages.size * this.file.pageSize; }
    export() {
      if (!this.file) return sqlite.capi.sqlite3_js_db_export(this.db);
      const image = new Uint8Array(this.file.size);
      this.file.read(image, 0);
      return image;
    }
    close() {
      for (const statement of this.statements?.values() ?? []) statement.finalize();
      this.statements = undefined;
      this.db?.close();
      this.db = undefined;
      files.delete(this.name);
    }
  }
  return { Database };
}

// A File read on demand. Workers only: pages cannot read files synchronously.
export function fileSource(file) {
  const nativeCommit = file.name === "bank.sqlite" && new URLSearchParams(globalThis.location?.search).has("nativeCommit");
  // A Hosted library database (server-files.js RemoteFile, cloned as plain data):
  // read only the requested range of the version it was taken from.
  const remote = file.peepRemote;
  if (remote) return { size: file.size, nativeCommit, read: (offset, length) => {
    const start = remote.start + offset, end = Math.min(remote.end, start + length);
    if (end <= start) return new Uint8Array();
    const xhr = new XMLHttpRequest();
    xhr.open("GET", "/api/file?path=" + encodeURIComponent(remote.path), false);
    xhr.responseType = "arraybuffer";
    for (const [name, value] of Object.entries({ "X-Peep-Client": remote.client, "X-Peep-Namespace": remote.namespace ?? "",
      "X-Peep-Version": remote.version, "X-Peep-Range": `${start}-${end}` })) xhr.setRequestHeader(name, value);
    xhr.send();
    if (xhr.status !== 200) throw new DOMException("The library changed while it was being read. Reopen it.", "NotReadableError");
    return new Uint8Array(xhr.response);
  } };
  const reader = new FileReaderSync();
  return { size: file.size, nativeCommit,
    read: (offset, length) => new Uint8Array(reader.readAsArrayBuffer(file.slice(offset, offset + length))) };
}
