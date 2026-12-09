// account api + sync with the server (/api) ; works offline, catches up when back online
import { db } from "./db.js?v=4";

const USER = "briciola.user";

async function call(path, body) {
  const res = await fetch("/api/" + path, body === undefined ? { credentials: "same-origin" } : {
    method: "POST", credentials: "same-origin",
    headers: { "Content-Type": "application/json", "X-Briciola": "1" }, body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(data.error || "Errore del server.");
    e.status = res.status;
    throw e;
  }
  return data;
}

export const account = {
  // last account on this device (works offline)
  remembered() {
    return localStorage.getItem(USER);
  },
  async check() {
    try {
      const me = await call("me");
      localStorage.setItem(USER, me.username);
      return me.username;
    } catch (e) {
      if (e.status === 401) {
        localStorage.removeItem(USER);
        return null;
      }
      return this.remembered(); // offline: keep going on the local copy
    }
  },
  async logIn(username, password) {
    const me = await call("login", { username, password });
    localStorage.setItem(USER, me.username);
    return me.username;
  },
  async signUp(invite, username, password) {
    const me = await call("signup", { invite, username, password });
    localStorage.setItem(USER, me.username);
    return me.username;
  },
  async changePassword(old, fresh) {
    await call("password", { old, new: fresh });
  },
  async logOut() {
    await call("logout", {}).catch(() => {});
    localStorage.removeItem(USER);
  },
};

let running = null;
let again = false;
let timer = null;
let onChange = () => {};
let onState = () => {};

export function syncEvents(changed, state) {
  onChange = changed;
  onState = state;
}

function revKey() {
  return "briciola.rev." + account.remembered();
}

// one at a time ; a call while running = one more round after
export function syncNow() {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      do {
        again = false;
        const out = await db.pending();
        const since = Number(localStorage.getItem(revKey()) || 0);
        const res = await call("sync", { since, changes: out.map((e) => ({ store: e.store, key: e.key, data: e.data })) });
        await db.sent(out);
        const theirs = res.changes;
        await db.receive(theirs);
        localStorage.setItem(revKey(), String(res.rev));
        onState("ok");
        const mine = new Set(out.map((e) => e.id));
        if (theirs.some((c) => !mine.has(c.store + "\u0000" + c.key))) onChange();
      } while (again);
    } catch (e) {
      onState(e.status === 401 ? "login" : "offline");
    } finally {
      running = null;
    }
  })();
  return running;
}

// after a write: wait a moment (typing), then send
export function syncSoon() {
  clearTimeout(timer);
  timer = setTimeout(syncNow, 1500);
}

export function startSync() {
  syncNow();
  addEventListener("online", syncNow);
  document.addEventListener("visibilitychange", () => !document.hidden && syncNow());
  setInterval(() => !document.hidden && syncNow(), 60000);
}

export function forgetRev() {
  localStorage.removeItem(revKey());
}
