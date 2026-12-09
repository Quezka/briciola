"""Use cases: sign up with an invite, log in, sessions, sync. Talks to ports only (no sqlite, no http here)."""
import hashlib
import json
import secrets
import datetime
import time
from typing import Protocol

from . import domain

SESSION_DAYS = 90


class Store(Protocol):
    def user(self, username: str) -> dict | None: ...
    def add_user(self, username: str, password_hash: str, invite: str) -> int: ...
    def set_password(self, user_id: int, password_hash: str) -> None: ...
    def users(self) -> list[dict]: ...
    def add_invite(self, invite_id: str, code: str, note: str, expires: float | None) -> None: ...
    def take_invite(self, code: str, username: str, now: float) -> bool: ...
    def invites(self) -> list[dict]: ...
    def revoke_invite(self, invite_id: str, now: float) -> bool: ...
    def add_session(self, token_hash: str, user_id: int, expires: float) -> None: ...
    def session_user(self, token_hash: str, now: float) -> dict | None: ...
    def drop_session(self, token_hash: str) -> None: ...
    def drop_sessions(self, user_id: int) -> None: ...
    def apply(self, user_id: int, changes: list[tuple[str, str, str | None]], now: float) -> int: ...
    def changes_since(self, user_id: int, rev: int) -> tuple[int, list[dict]]: ...


class Hasher(Protocol):
    def hash(self, password: str) -> str: ...
    def verify(self, password: str, stored: str) -> bool: ...


class Denied(Exception):
    """Wrong name/password, expired session, too many tries."""


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _iso(ts):
    if ts is None:
        return None
    return datetime.datetime.fromtimestamp(ts, datetime.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


class Accounts:
    def __init__(self, store: Store, hasher: Hasher, clock=time.time):
        self.store, self.hasher, self.clock = store, hasher, clock
        self._fails: dict[str, list[float]] = {}

    def invite(self, note: str = "", days: int | None = None) -> dict:
        code, invite_id = domain.new_invite(), domain.new_invite_id()
        expires = self.clock() + days * 86400 if days else None
        self.store.add_invite(invite_id, code, note, expires)
        return {"id": invite_id, "code": code, "note": note, "expires_at": _iso(expires)}

    def invites(self) -> list[dict]:
        now, out = self.clock(), []
        for r in self.store.invites():
            status = ("used" if r["used"] else "revoked" if r["revoked"]
                      else "expired" if r["expires"] and r["expires"] <= now else "pending")
            out.append({"id": r["id"], "note": r["note"] or "", "status": status, "created_at": _iso(r["created"]),
                        "expires_at": _iso(r["expires"]), "used_by": r["used_by"], "used_at": _iso(r["used_at"])})
        return out

    def revoke(self, invite_id: str) -> bool:
        return self.store.revoke_invite(invite_id, self.clock())

    def sign_up(self, invite: str, username: str, password: str) -> str:
        name = domain.clean_username(username)
        domain.check_password(password, name)
        if self.store.user(name):
            raise domain.Invalid("Nome utente già preso.")
        if not self.store.take_invite((invite or "").strip().lower(), name, self.clock()):
            raise domain.Invalid("Codice invito non valido o già usato.")
        user_id = self.store.add_user(name, self.hasher.hash(password), invite.strip().lower())
        return self._session(user_id)

    def log_in(self, username: str, password: str, client: str = "") -> str:
        name = (username or "").strip().lower()
        self._throttle(name, client)
        user = self.store.user(name)
        # same work for unknown names (no timing hint which names exist)
        ok = self.hasher.verify(password or "", user["password"] if user else self.hasher.hash("x" * 12))
        if not user or not ok:
            self._fail(name, client)
            raise Denied("Nome utente o password sbagliati.")
        self._fails.pop(name, None)
        return self._session(user["id"])

    def who(self, token: str | None) -> dict:
        user = self.store.session_user(token_hash(token), self.clock()) if token else None
        if not user:
            raise Denied("Accedi di nuovo.")
        return user

    def log_out(self, token: str | None) -> None:
        if token:
            self.store.drop_session(token_hash(token))

    def change_password(self, user: dict, old: str, new: str) -> str:
        full = self.store.user(user["username"])
        if not full or not self.hasher.verify(old or "", full["password"]):
            raise Denied("Password attuale sbagliata.")
        domain.check_password(new, user["username"])
        self.store.set_password(user["id"], self.hasher.hash(new))
        self.store.drop_sessions(user["id"])  # other devices log in again
        return self._session(user["id"])

    def reset_password(self, username: str, new: str) -> None:
        """admin (server shell) only"""
        user = self.store.user(domain.clean_username(username))
        if not user:
            raise domain.Invalid("utente sconosciuto")
        domain.check_password(new, user["username"])
        self.store.set_password(user["id"], self.hasher.hash(new))
        self.store.drop_sessions(user["id"])

    def _session(self, user_id: int) -> str:
        token = secrets.token_urlsafe(32)
        self.store.add_session(token_hash(token), user_id, self.clock() + SESSION_DAYS * 86400)
        return token

    # 5 failed tries per name or per client in 10 minutes -> wait
    def _recent(self, key: str) -> list[float]:
        now = self.clock()
        tries = [t for t in self._fails.get(key, []) if now - t < 600]
        self._fails[key] = tries
        return tries

    def _throttle(self, name: str, client: str) -> None:
        if len(self._recent("u:" + name)) >= 5 or (client and len(self._recent("c:" + client)) >= 20):
            raise Denied("Troppi tentativi. Riprova tra qualche minuto.")

    def _fail(self, name: str, client: str) -> None:
        for key in ("u:" + name, "c:" + client):
            self._recent(key).append(self.clock())


class Sync:
    def __init__(self, store: Store, clock=time.time):
        self.store, self.clock = store, clock

    def exchange(self, user: dict, since: int, changes: list) -> dict:
        """client's changes in (last write wins), then everything newer than `since` out"""
        if not isinstance(changes, list) or len(changes) > domain.MAX_CHANGES:
            raise domain.Invalid("too many changes")
        rows = []
        for change in changes:
            store, key, data = domain.check_change(change)
            text = None if data is None else json.dumps(data, ensure_ascii=False, separators=(",", ":"))
            if text is not None and len(text.encode()) > domain.MAX_ITEM:
                raise domain.Invalid("Elemento troppo grande (foto?).")
            rows.append((store, key, text))
        if rows:
            self.store.apply(user["id"], rows, self.clock())
        rev, out = self.store.changes_since(user["id"], max(0, int(since or 0)))
        return {"rev": rev, "changes": out}
