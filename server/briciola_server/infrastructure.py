"""SQLite store and scrypt password hashing."""
import base64
import hashlib
import hmac
import json
import os
import sqlite3
import threading

SCHEMA = """
create table if not exists users (id integer primary key, username text unique not null, password text not null,
  invite text, created real not null default (unixepoch()));
create table if not exists invites (code text primary key, note text, used integer not null default 0,
  created real not null default (unixepoch()));
create table if not exists sessions (token text primary key, user_id integer not null references users(id) on delete cascade,
  expires real not null);
create table if not exists items (user_id integer not null references users(id) on delete cascade, store text not null,
  key text not null, data text, rev integer not null, updated real not null, primary key (user_id, store, key));
create index if not exists items_rev on items(user_id, rev);
create table if not exists meta (name text primary key, value integer not null);
insert or ignore into meta values ('rev', 0);
"""


class SqliteStore:
    def __init__(self, path: str):
        self.conn = sqlite3.connect(path, check_same_thread=False, isolation_level=None)
        self.conn.row_factory = sqlite3.Row
        self.lock = threading.Lock()
        with self.lock:
            self.conn.execute("pragma journal_mode=wal")
            self.conn.execute("pragma foreign_keys=on")
            self.conn.executescript(SCHEMA)
            self._migrate()

    def _migrate(self):
        # v2 invites: id + expiry + revoke + who used it (dash admin)
        have = {r[1] for r in self.conn.execute("pragma table_info(invites)")}
        for col, decl in (("id", "text"), ("expires", "real"), ("revoked", "integer not null default 0"),
                          ("used_by", "text"), ("used_at", "real")):
            if col not in have:
                self.conn.execute(f"alter table invites add column {col} {decl}")
        for (code,) in self.conn.execute("select code from invites where id is null").fetchall():
            self.conn.execute("update invites set id = ? where code = ?", (os.urandom(5).hex(), code))

    def _one(self, sql, args=()):
        with self.lock:
            row = self.conn.execute(sql, args).fetchone()
        return dict(row) if row else None

    def _run(self, sql, args=()):
        with self.lock:
            return self.conn.execute(sql, args)

    def user(self, username):
        return self._one("select id, username, password from users where username = ?", (username,))

    def add_user(self, username, password_hash, invite):
        return self._run("insert into users (username, password, invite) values (?, ?, ?)", (username, password_hash, invite)).lastrowid

    def set_password(self, user_id, password_hash):
        self._run("update users set password = ? where id = ?", (password_hash, user_id))

    def users(self):
        with self.lock:
            rows = self.conn.execute("select u.id, u.username, u.created, (select count(*) from items i where i.user_id = u.id and i.data is not null) as items "
                                     "from users u order by u.username").fetchall()
        return [dict(r) for r in rows]

    def add_invite(self, invite_id, code, note, expires):
        self._run("insert into invites (id, code, note, expires) values (?, ?, ?, ?)", (invite_id, code, note, expires))

    def take_invite(self, code, username, now):
        return self._run("update invites set used = 1, used_by = ?, used_at = ? where code = ? and used = 0 and revoked = 0 "
                         "and (expires is null or expires > ?)", (username, now, code, now)).rowcount == 1

    def invites(self):
        with self.lock:
            rows = self.conn.execute("select id, note, created, expires, used, used_by, used_at, revoked from invites "
                                     "order by created desc limit 200").fetchall()
        return [dict(r) for r in rows]

    def revoke_invite(self, invite_id, now):
        return self._run("update invites set revoked = 1 where id = ? and used = 0 and revoked = 0 "
                         "and (expires is null or expires > ?)", (invite_id, now)).rowcount == 1

    def add_session(self, token_hash, user_id, expires):
        self._run("insert into sessions values (?, ?, ?)", (token_hash, user_id, expires))

    def session_user(self, token_hash, now):
        self._run("delete from sessions where expires < ?", (now,))
        return self._one("select u.id, u.username from sessions s join users u on u.id = s.user_id where s.token = ?", (token_hash,))

    def drop_session(self, token_hash):
        self._run("delete from sessions where token = ?", (token_hash,))

    def drop_sessions(self, user_id):
        self._run("delete from sessions where user_id = ?", (user_id,))

    def apply(self, user_id, changes, now):
        with self.lock:
            c = self.conn
            c.execute("begin immediate")
            try:
                rev = c.execute("select value from meta where name = 'rev'").fetchone()[0]
                for store, key, data in changes:
                    rev += 1
                    c.execute("insert into items values (?, ?, ?, ?, ?, ?) on conflict (user_id, store, key) do update set "
                              "data = excluded.data, rev = excluded.rev, updated = excluded.updated", (user_id, store, key, data, rev, now))
                c.execute("update meta set value = ? where name = 'rev'", (rev,))
                c.execute("commit")
            except BaseException:
                c.execute("rollback")
                raise
        return rev

    def changes_since(self, user_id, rev):
        with self.lock:
            top = self.conn.execute("select value from meta where name = 'rev'").fetchone()[0]
            rows = self.conn.execute("select store, key, data, rev from items where user_id = ? and rev > ? order by rev", (user_id, rev)).fetchall()
        return top, [{"store": r["store"], "key": r["key"], "data": None if r["data"] is None else json.loads(r["data"])} for r in rows]


class ScryptHasher:
    """scrypt n=2^15 r=8 p=1 (32 MiB), 16-byte salt ; stored `scrypt$n$r$p$salt$hash`"""
    N, R, P = 2**15, 8, 1

    def hash(self, password):
        salt = os.urandom(16)
        digest = hashlib.scrypt(password.encode(), salt=salt, n=self.N, r=self.R, p=self.P, maxmem=64 * 1024 * 1024, dklen=32)
        enc = lambda b: base64.b64encode(b).decode()
        return f"scrypt${self.N}${self.R}${self.P}${enc(salt)}${enc(digest)}"

    def verify(self, password, stored):
        try:
            _, n, r, p, salt, digest = stored.split("$")
            got = hashlib.scrypt(password.encode(), salt=base64.b64decode(salt), n=int(n), r=int(r), p=int(p),
                                 maxmem=64 * 1024 * 1024, dklen=32)
            return hmac.compare_digest(got, base64.b64decode(digest))
        except (ValueError, TypeError):
            return False
