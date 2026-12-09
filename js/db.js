// indexeddb: everything stays on this device ; export/import json for backup
const NAME = "briciola";
const VERSION = 1;
const STORES = { foods: "id", diary: "id", recipes: "id", weights: "day", kv: "key" };

let opened;

function open() {
  if (opened) return opened;
  opened = new Promise((resolve, reject) => {
    const req = indexedDB.open(NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const [store, keyPath] of Object.entries(STORES)) {
        if (!db.objectStoreNames.contains(store)) {
          const s = db.createObjectStore(store, { keyPath });
          if (store === "diary") s.createIndex("day", "day");
        }
      }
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

async function store(name, mode = "readonly") {
  return (await open()).transaction(name, mode).objectStore(name);
}

export const db = {
  async all(name) {
    return done((await store(name)).getAll());
  },
  async get(name, key) {
    return done((await store(name)).get(key));
  },
  async put(name, value) {
    return done((await store(name, "readwrite")).put(value));
  },
  async del(name, key) {
    return done((await store(name, "readwrite")).delete(key));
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
    for (const name of Object.keys(STORES)) out[name] = await this.all(name);
    return out;
  },
  async restore(data) {
    if (!data || data.app !== "briciola") throw new Error("not a backup");
    const conn = await open();
    const names = Object.keys(STORES);
    const tx = conn.transaction(names, "readwrite");
    for (const name of names) {
      const s = tx.objectStore(name);
      s.clear();
      for (const row of data[name] || []) s.put(row);
    }
    return new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  },
  async wipe() {
    return this.restore({ app: "briciola" });
  },
};

export function uid() {
  return crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2);
}
