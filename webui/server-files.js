import { detail } from "./hosted-performance.js";

// File System Access-compatible handles; semantic extraction stays in Whiskers.
let client, namespace, heartbeat;
if (globalThis.PEEP_SERVER) {
  client = sessionStorage.getItem("peep-server-client") || crypto.randomUUID();
  sessionStorage.setItem("peep-server-client", client);
  namespace = (await (await request("config")).json()).namespace;
  window.showDirectoryPicker = chooseServerFolder;
  if (!globalThis.PEEP_WORKER) window.addEventListener("pagehide", () => {
    clearInterval(heartbeat);
    heartbeat = undefined;
    void fetch("/api/release", { method:"POST", keepalive:true,
      headers:{ "X-Peep-Client":client, "X-Peep-Namespace":namespace } }).catch(() => {});
  });
}
export const serverFiles = !!globalThis.PEEP_SERVER;
// A ranged URL for a media original (server.mjs media): <audio> sends no Peep
// headers, so this browser session's client and namespace travel in the query.
export function serverMediaURL(library, relativePath) {
  const path = (library.path ? library.path + "/" : "") + "repository/" + relativePath;
  return `/api/media?${new URLSearchParams({ path, client, namespace })}`;
}
// The covers already read again (library-storage.js refileMaterial), for Hosted's
// importer, whose browser is new at every start: kept with the files it has
// checked (tools/hosted/checked-files.mjs), as the one row without a path,
// which openIntake passes over.
export const keptCovers = globalThis.PEEP_WORKER && {
  read: async () => (await (await request("checked")).text()).split("\n").filter(Boolean).map(line => JSON.parse(line)).find(row => row.path === "")?.covers,
  write: covers => send("checked", "", { method:"POST", body:JSON.stringify({ rows:[{ path:"", covers }], removed:[] }) }),
};
// The finished export's download, for a link (server.mjs exportFile).
export const serverExportURL = id => `/api/export/file?${new URLSearchParams({ id, client, namespace })}`;
export async function request(operation, path = '', options = {}) {
  const response = await fetch(`/api/${operation}?path=${encodeURIComponent(path)}`, { ...options, headers:{ 'X-Peep-Client':client, 'X-Peep-Namespace':namespace ?? '', ...options.headers } });
  if (!response.ok) {
    const error = await response.json().catch(() => ({ message:'Server unavailable.', name:'NetworkError' }));
    throw Object.assign(new Error(error.message), { name:error.name });
  }
  if (operation !== "config" && !heartbeat) heartbeat = setInterval(() => send("heartbeat", "", { method:"POST" }).catch(() => {}), 30000);
  return response;
}
// A request whose reply body is not read. Chromium keeps an unread fetch body's
// 2 MiB shared-memory buffer open until the page closes, even after garbage
// collection: the Hosted importer ran out of file descriptors this way.
async function send(operation, path = '', options = {}) {
  const response = await request(operation, path, options);
  await response.body?.cancel();
  return response;
}
// Settings: update the server checkout and restart, then reload once the new server answers.
export function installHostedUpdate() {
  if (!hostedViewer || sharedViewer) return;
  const $ = id => document.getElementById(id);
  const button = $("hosted-update-start"), status = $("hosted-update-status");
  $("hosted-update").hidden = false;
  const state = async () => (await request("update")).json();
  button.onclick = async () => {
    button.disabled = true;
    status.textContent = "Starting the update…";
    try {
      const { started } = await state();
      await send("update", "", { method:"POST" });
      for (;;) {
        await new Promise(resolve => setTimeout(resolve, 2000));
        let current;
        try { current = await state(); } catch { status.textContent = "Restarting the server…"; continue; }
        const line = current.log.trim().split("\n").at(-1);
        if (current.active) { status.textContent = line || "Updating…"; continue; }
        if (current.started !== started) { location.reload(); return; }
        const reason = current.log.split("\n").findLast(text => /^(?:\w*Error:|fatal:|error:|Could not merge)/i.test(text));
        throw new Error("Update failed before restart. " + (reason || line || "Check the Hosted update log."));
      }
    } catch (error) {
      status.textContent = error.message;
      button.disabled = false;
    }
  };
}
const childPath = (parent, name) => {
  if (!name || name.includes('/') || name.includes('\\') || name === '.' || name === '..') throw new TypeError('Invalid entry name.');
  return [parent, name].filter(Boolean).join('/');
};
export function encodeServerHandles(value) {
  return JSON.parse(JSON.stringify(value, (_key,v) => v instanceof ServerHandle ? { peepServerHandle:true, path:v.path, kind:v.kind, namespace:v.namespace, name:v.name } : v));
}
export function decodeServerHandles(value) {
  if (value === undefined) return value;
  return JSON.parse(JSON.stringify(value), (_key,v) => v?.peepServerHandle ? new ServerHandle(v.path,v.kind,v.namespace,v.name) : v);
}
export const hostedViewer = serverFiles && !globalThis.PEEP_WORKER;
// Peep Shared (tools/hosted/shared.mjs): one library, read only, for guests.
export const sharedViewer = !!globalThis.PEEP_SHARED;
export const sharedFolder = () => new ServerHandle('', 'directory', namespace, globalThis.PEEP_SHARED.name);
// The Ubuntu importer has a separate Web Locks manager. Wait for its
// acknowledged idle boundary before reading the baseline for a manual edit.
const HOSTED_TURN_WAIT_MS = 10_000;
export async function withHostedWriter(bank, operation) {
  if (!hostedViewer) return operation();
  const waiting = new AbortController();
  const deadline = performance.now() + HOSTED_TURN_WAIT_MS;
  const timeout = Object.assign(new Error(
    "Hosted is still busy. Nothing has changed. Try again, or watch progress in Activity."
  ), { name: "HostedTurnTimeout" });
  let timer;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => {
      waiting.abort(timeout);
      reject(timeout);
    }, HOSTED_TURN_WAIT_MS);
  });
  function checkTurn() {
    if (waiting.signal.aborted || performance.now() >= deadline) throw timeout;
    if (bank.closed) throw new Error("The library closed before the edit could start.");
  }
  function startEdit() {
    checkTurn();
    clearTimeout(timer);
    return operation();
  }
  const turn = navigator.locks.request("peep-hosted-writer", { signal: waiting.signal }, async () => {
    checkTurn();
    const path = bank.handle.path;
    const jobs = async paused => (await request("jobs", path, paused === undefined ? { signal: waiting.signal } : {
      method:"POST", body:JSON.stringify({action:"pause", paused}), keepalive:true
    })).json();
    let state = await jobs();
    checkTurn();
    if (state.inactive) return startEdit();
    if (state.error) throw new Error(state.error);
    const resume = !state.requestedPause;
    let released = false, pauseRequest;
    async function release() {
      if (!resume || released) return;
      released = true;
      await pauseRequest?.catch(() => {});
      try { await jobs(false); }
      catch { document.getElementById("import-status").textContent = "Could not resume Hosted imports. Check Activity and select Resume."; }
    }
    if (resume) window.addEventListener("pagehide", release, {capture:true, once:true});
    try {
      // Do not abort this POST: if the timeout wins, wait for the pause
      // response before releasing it, so a late pause cannot follow a resume.
      if (resume) {
        pauseRequest = jobs(true);
        state = await pauseRequest;
      }
      while (!state.paused || state.busy || state.starting) {
        checkTurn();
        if (state.error || state.inactive || !state.requestedPause || released)
          throw new Error(state.error || "Hosted activity changed before the edit could start.");
        await new Promise(resolve => setTimeout(resolve, 1000));
        state = await jobs();
      }
      if (state.error || state.inactive || !state.requestedPause || released)
        throw new Error(state.error || "Hosted activity changed before the edit could start.");
      return await startEdit();
    } finally {
      window.removeEventListener("pagehide", release, true);
      await release();
    }
  });
  // Report the cutoff even if a pause request is still in flight. The lock
  // stays held until that request is unwound; a timed-out edit cannot run.
  try { return await Promise.race([turn, limit]); }
  finally { clearTimeout(timer); }
}

export function workerFolder() {
  const path = globalThis.PEEP_WORKER.path;
  return new ServerHandle(path, 'directory', namespace, path.split('/').pop() || 'Hosted');
}
// A found file whose bytes are fetched only when read. Import discovery keeps
// every file it finds; downloading each would hold the whole import folder in
// memory (one shared-memory handle per file). Like a browser File, it stops
// being readable once the file changes.
class LazyServerFile {
  #handle;
  constructor(handle, size, modified) {
    this.#handle = handle; this.name = handle.name; this.size = size; this.lastModified = modified;
    this.type = /\.pdf$/i.test(handle.name) ? 'application/pdf' : '';
  }
  async arrayBuffer() {
    const file = await this.#handle.getFile();
    if (file.size !== this.size || file.lastModified !== this.lastModified) throw new DOMException('The file changed after it was found.', 'NotReadableError');
    return file.arrayBuffer();
  }
  async text() { return new TextDecoder().decode(await this.arrayBuffer()); }
}
// The native helper accepts only a length-delimited page stream, not SQL.
// Big-endian u64 size + u32 range count, then (u64 offset, u32 length, bytes).
export function databasePatch(native, size, ranges, chunks) {
  if (native) {
    function frame(value, count) {
      const view = new DataView(new ArrayBuffer(12));
      view.setBigUint64(0, BigInt(value));
      view.setUint32(8, count);
      return view;
    }
    return new Blob([frame(size, ranges.length), ...ranges.flatMap(([offset, length], i) =>
      [frame(offset, length), chunks[i]])]);
  }
  const metadata = new TextEncoder().encode(JSON.stringify({ ranges, size }));
  const prefix = new DataView(new ArrayBuffer(4));
  prefix.setUint32(0, metadata.length);
  return new Blob([prefix, metadata, ...chunks]);
}

// The library database, read in pieces from the server instead of downloaded
// whole. Like a browser File, it is a snapshot: once the database changes, reads
// fail with NotReadableError and the caller takes a new one. It travels to
// workers as plain data; sqlite.js reads it there with synchronous requests.
class RemoteFile {
  constructor(path, version, modified, name, start, end) {
    this.peepRemote = { path, version, client, namespace, start, end };
    this.name = name; this.size = end - start; this.lastModified = modified; this.type = '';
  }
  slice(start = 0, end = this.size) {
    const clamp = n => Math.max(0, Math.min(this.size, n < 0 ? this.size + n : n));
    const { path, version, start: base } = this.peepRemote, from = clamp(start), to = Math.max(from, clamp(end));
    return new RemoteFile(path, version, this.lastModified, this.name, base + from, base + to);
  }
  async arrayBuffer() {
    const { path, version, start, end } = this.peepRemote;
    if (start === end) return new ArrayBuffer(0);
    const chunks = [];
    for (let at = start; at < end; at += 64 * 1024 * 1024) {
      const response = await request('file', path, { headers:{ 'X-Peep-Version':version, 'X-Peep-Range':`${at}-${Math.min(end, at + 64 * 1024 * 1024)}` } });
      chunks.push(await response.arrayBuffer());
    }
    return chunks.length === 1 ? chunks[0] : new Blob(chunks).arrayBuffer();
  }
  async text() { return new TextDecoder().decode(await this.arrayBuffer()); }
}
class ServerHandle {
  constructor(path, kind, namespace, name, meta) { this.path=path; this.kind=kind; this.namespace=namespace; this.name=name ?? path.split('/').pop(); this.meta=meta; }
  async queryPermission() { return this.namespace === namespace ? 'granted' : 'denied'; }
  check() { if (this.namespace !== namespace) throw new DOMException('The server library root changed. Choose a folder again.', 'NotFoundError'); }
  async requestPermission() { this.check(); return 'granted'; }
  async isSameEntry(other) { return other?.namespace===this.namespace && other?.kind===this.kind && other?.path===this.path; }
  async resolve(other) {
    if (other?.namespace !== this.namespace) return null;
    if (other.path === this.path) return [];
    const prefix = this.path ? this.path+'/' : '';
    return other.path.startsWith(prefix) ? other.path.slice(prefix.length).split('/') : null;
  }
  async getDirectoryHandle(name, options={}) { return this.child(name,'directory',options); }
  async getFileHandle(name, options={}) { return this.child(name,'file',options); }
  async child(name,kind,options) {
    this.check();
    const path=childPath(this.path,name);
    await send('handle',path,{ method:'POST', body:JSON.stringify({ kind, create:!!options.create }) });
    return new ServerHandle(path,kind,this.namespace);
  }
  async *entries() {
    this.check();
    const entries=await (await request('entries',this.path)).json();
    for (const entry of entries) yield [entry.name,new ServerHandle(childPath(this.path,entry.name),entry.kind,this.namespace,entry.name,
      entry.size === undefined ? undefined : { size:entry.size, modified:entry.modified })];
  }
  async *values() { for await (const [,handle] of this.entries()) yield handle; }
  [Symbol.asyncIterator]() { return this.entries(); }
  async removeEntry(name) { this.check(); await send('entry',childPath(this.path,name),{ method:'DELETE' }); }
  async snapshot() {
    this.check();
    const database = this.name === 'bank.sqlite';
    const response=await request('file',this.path,{ headers:{ ...(this.cached ? {'X-Peep-Cached':this.cached.version} : {}), ...(database ? {'X-Peep-Stat':'1'} : {}) } });
    if (response.status === 204) return this.cached;
    if (database) {
      await response.body?.cancel();
      const version = response.headers.get('X-Peep-Version');
      // Two callers may ask at once. One version is one File: a save compares
      // them by identity, and a second would read as a changed library.
      if (this.cached?.version === version) return this.cached;
      this.cached = { file:new RemoteFile(this.path, version, Number(response.headers.get('X-Peep-Modified')), this.name, 0, Number(response.headers.get('X-Peep-Size'))), version };
      return this.cached;
    }
    const result = { file:new File([await response.blob()],this.name,{ type:/\.pdf$/i.test(this.name) ? 'application/pdf' : '', lastModified:Number(response.headers.get('X-Peep-Modified')) }), version:response.headers.get('X-Peep-Version') };
    if (this.name === 'bank.sqlite') this.cached = result;
    return result;
  }
  async getFile() { return (await this.snapshot()).file; }
  // Discovery only: a listed file without its bytes (falls back to reading it).
  async lazyFile() { this.check(); return this.meta ? new LazyServerFile(this, this.meta.size, this.meta.modified) : this.getFile(); }
  async createWritable({ keepExistingData=false, baseline }={}) {
    const handle=this;
    const snapshot=await this.snapshot();
    if (baseline && this.name === "bank.sqlite" && snapshot.file !== baseline)
      throw new DOMException("The library changed before publication.", "LibraryChanged");
    if (keepExistingData) {
      const ranges = [], chunks = [];
      let size = snapshot.file.size, closed = false;
      return {
        async write({ type, position, data }) {
          if (closed || type !== 'write') throw new Error('Expected a positioned database write.');
          const chunk = new Blob([data]);
          ranges.push([position,chunk.size]); chunks.push(chunk);
        },
        async truncate(length) { size = length; },
        async close() {
          if (closed) throw new Error('Writer closed.');
          closed = true;
          const native = globalThis.PEEP_NATIVE_SQLITE && handle.name === "bank.sqlite" && ranges.length > 0;
          const response = await send('file',handle.path,{method:'PUT',
            headers:{'X-Peep-Version':snapshot.version,'X-Peep-Patch':native ? 'sqlite-v1' : '1'},
            body:databasePatch(native, size, ranges, chunks)});
          handle.cached = null;
          const timing = response.headers.get("Server-Timing");
          if (timing) detail({ server: timing.replaceAll(";dur=", "=") });
        },
        async abort() { closed = true; chunks.length = 0; }
      };
    }
    let data=new Uint8Array();
    let position=0,closed=false;
    function active() { if (closed) throw new DOMException('Writer is closed.','InvalidStateError'); }
    return {
      async write(value) {
        active();
        if (value?.type==='seek') { position=value.position; return; }
        if (value?.type==='truncate') { await this.truncate(value.size); return; }
        if (value?.type==='write') { position=value.position ?? position; value=value.data; }
        const bytes=new Uint8Array(value instanceof LazyServerFile ? await value.arrayBuffer() : await new Blob([value]).arrayBuffer());
        if (position+bytes.length>data.length) { const expanded=new Uint8Array(position+bytes.length); expanded.set(data); data=expanded; }
        data.set(bytes,position); position+=bytes.length;
      },
      async seek(offset) { active(); position=offset; },
      async truncate(size) { active(); const resized=new Uint8Array(size); resized.set(data.subarray(0,size)); data=resized; position=Math.min(position,size); },
      async close() { active(); await send('file',handle.path,{ method:'PUT',headers:{ 'X-Peep-Version':snapshot.version },body:data }); closed=true; data=null; },
      async abort() { closed=true; data=null; }
    };
  }
}
async function chooseServerFolder(options={}) {
  const config=await (await request('config')).json();
  let path=options.startIn instanceof ServerHandle && options.startIn.namespace===config.namespace ? options.startIn.path : '';
  const dialog=document.createElement('dialog');
  const title=document.createElement('h2'); title.textContent='Choose a server folder';
  const location=document.createElement('p');
  const list=document.createElement('div'); list.style.cssText='display:grid;gap:.4rem;max-height:45vh;overflow:auto;min-width:20rem';
  const status=document.createElement('p'); status.setAttribute('role','status');
  const actions=document.createElement('div'); actions.style.cssText='display:flex;gap:.5rem;margin-top:1rem';
  const button=(label,run) => { const b=document.createElement('button'); b.type='button'; b.textContent=label; b.onclick=()=>Promise.resolve().then(run).catch(e=>{status.textContent=e.message;}); return b; };
  let accept,reject;
  const result=new Promise((yes,no)=>{accept=yes;reject=no;});
  const finish=()=>{dialog.close();dialog.remove();};
  const cancel=()=>{finish();reject(new DOMException('Folder selection cancelled.','AbortError'));};
  const choose=button('Use this folder',()=>{
    clearInterval(heartbeat);
    heartbeat=setInterval(()=>send('heartbeat','',{method:'POST'}).catch(()=>{}),30000);
    finish(); accept(new ServerHandle(path,'directory',config.namespace,path.split('/').pop()||config.name));
  });
  async function show() {
    choose.disabled=true; status.textContent='Loading folders…';
    location.textContent=[config.name,path].filter(Boolean).join(' / ');
    const entries=await (await request('entries',path)).json();
    list.replaceChildren();
    if (path) list.append(button('← Parent folder',async()=>{path=path.split('/').slice(0,-1).join('/');await show();}));
    for (const entry of entries.filter(e=>e.kind==='directory').sort((a,b)=>a.name.localeCompare(b.name))) list.append(button('📁 '+entry.name,async()=>{path=childPath(path,entry.name);await show();}));
    status.textContent=entries.some(e=>e.name==='database'&&e.kind==='directory') ? 'This folder may contain a Peep library.' : 'Browse folders, or create an empty folder for a new library.';
    choose.disabled=false;
  }
  const name=document.createElement('input'); name.placeholder='New folder name'; name.setAttribute('aria-label','New folder name');
  const create=button('Create folder',async()=>{const child=childPath(path,name.value.trim());await send('handle',child,{method:'POST',body:JSON.stringify({kind:'directory',create:true})});path=child;name.value='';await show();});
  actions.append(button('Cancel',cancel),choose);
  dialog.append(title,location,list,status,name,create,actions);
  dialog.addEventListener('cancel',event=>{event.preventDefault();cancel();});
  document.body.append(dialog); dialog.showModal();
  void show().catch(e=>{status.textContent=e.message;});
  return result;
}
