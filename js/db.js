// indexeddb per account (`briciola-u-<name>`) = offline copy ; every write also goes to `outbox` -> sync.js sends it
const VERSION = 1;
const STORES = { foods: "id", diary: "id", recipes: "id", weights: "day", kv: "key" };
export const SYNCED = Object.keys(STORES);

let name = null;
let opened = null;
let onWrite = () => {};

export function useAccount(username) {
  name = "briciola-u-" + username;
  opened = null;
}

export function whenWritten(fn) {
  onWrite = fn;
}

export function keyOf(store, row) {
  return String(row[STORES[store]]);
}

function open() {
  if (opened) return opened;
  if (!name) throw new Error("no account");
  opened = new Promise((resolve, reject) => {
    const req = indexedDB.open(name, VERSION);
    req.onupgradeneeded = () => {
      const conn = req.result;
      for (const [store, keyPath] of Object.entries(STORES)) {
        const s = conn.createObjectStore(store, { keyPath });
        if (store === "diary") s.createIndex("day", "day");
      }
      conn.createObjectStore("outbox", { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return opened;
}

function done(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function finished(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function store(s, mode = "readonly") {
  return (await open()).transaction(s, mode).objectStore(s);
}

// local change + outbox entry, one transaction
async function write(s, key, row) {
  const tx = (await open()).transaction([s, "outbox"], "readwrite");
  if (row) tx.objectStore(s).put(row);
  else tx.objectStore(s).delete(key);
  tx.objectStore("outbox").put({ id: s + "\u0000" + key, store: s, key, data: row || null, at: Date.now() });
  await finished(tx);
  onWrite();
}

export const db = {
  async all(s) {
    return done((await store(s)).getAll());
  },
  async get(s, key) {
    return done((await store(s)).get(key));
  },
  async put(s, value) {
    return write(s, keyOf(s, value), value);
  },
  async del(s, key) {
    return write(s, String(key), null);
  },
  async diaryOn(day) {
    return done((await store("diary")).index("day").getAll(day));
  },
  async kv(key, fallback = null) {
    const row = await this.get("kv", key);
    return row ? row.value : fallback;
  },
  async setKv(key, value) {
    return this.put("kv", { key, value });
  },
  async dump() {
    const out = { app: "briciola", version: VERSION, saved: new Date().toISOString() };
    for (const s of SYNCED) out[s] = await this.all(s);
    return out;
  },
  // backup in: every old row out, every backup row in (both synced)
  async restore(data) {
    if (!data || data.app !== "briciola") throw new Error("not a backup");
    for (const s of SYNCED) {
      const keep = new Set((data[s] || []).map((r) => keyOf(s, r)));
      for (const row of await this.all(s)) if (!keep.has(keyOf(s, row))) await this.del(s, keyOf(s, row));
      for (const row of data[s] || []) await this.put(s, row);
    }
  },
  async wipe() {
    return this.restore({ app: "briciola" });
  },

  // ---- sync side (no outbox) ----
  async pending() {
    return done((await store("outbox")).getAll());
  },
  // sent ok: drop entries unless written again meanwhile
  async sent(entries) {
    const tx = (await open()).transaction("outbox", "readwrite");
    const box = tx.objectStore("outbox");
    for (const e of entries) {
      const now = await done(box.get(e.id));
      if (now && now.at === e.at) box.delete(e.id);
    }
    await finished(tx);
  },
  // server rows in ; a key still waiting in the outbox keeps the local version
  async receive(changes) {
    const conn = await open();
    const tx = conn.transaction([...SYNCED, "outbox"], "readwrite");
    const box = tx.objectStore("outbox");
    for (const c of changes) {
      if (!SYNCED.includes(c.store)) continue;
      if (await done(box.get(c.store + "\u0000" + c.key))) continue;
      if (c.data) tx.objectStore(c.store).put(c.data);
      else tx.objectStore(c.store).delete(c.key);
    }
    await finished(tx);
  },
  async forget() {
    if (opened) (await opened).close();
    opened = null;
    if (name) await done(indexedDB.deleteDatabase(name)).catch(() => {});
  },
};

export function uid() {
  return crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2);
}
