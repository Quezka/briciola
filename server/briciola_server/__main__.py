"""python3 -m briciola_server serve | invite [note] | users | reset-password <name>   (--db path)"""
import argparse
import getpass
import os

from .application import Accounts, Sync
from .infrastructure import ScryptHasher, SqliteStore


def main():
    p = argparse.ArgumentParser(prog="briciola_server")
    p.add_argument("--db", default=os.environ.get("BRICIOLA_DB", "/var/lib/briciola/briciola.db"))
    sub = p.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("serve")
    s.add_argument("--host", default="127.0.0.1")
    s.add_argument("--port", type=int, default=8091)
    s.add_argument("--insecure-cookie", action="store_true", help="local http testing only")
    s.add_argument("--static", help="also serve the app from this folder (local testing only)")
    s.add_argument("--admin", help="host:port for the invite admin api (needs BRICIOLA_ADMIN_TOKEN), e.g. 0.0.0.0:8092")
    i = sub.add_parser("invite")
    i.add_argument("note", nargs="?", default="")
    i.add_argument("--days", type=int, help="expires after this many days (default: never)")
    sub.add_parser("users")
    r = sub.add_parser("reset-password")
    r.add_argument("username")
    a = p.parse_args()

    store = SqliteStore(a.db)
    accounts = Accounts(store, ScryptHasher())
    if a.cmd == "serve":
        from .web import serve, serve_admin
        if a.admin:
            token = os.environ.get("BRICIOLA_ADMIN_TOKEN", "")
            if len(token) < 32:
                raise SystemExit("--admin needs BRICIOLA_ADMIN_TOKEN (>= 32 chars)")
            host, _, port = a.admin.rpartition(":")
            serve_admin(accounts, token, host or "127.0.0.1", int(port))
        serve(accounts, Sync(store), a.host, a.port, not a.insecure_cookie, a.static)
    elif a.cmd == "invite":
        print(accounts.invite(a.note, a.days)["code"])
    elif a.cmd == "users":
        for u in store.users():
            print(f"{u['username']}\t{u['items']} items")
    elif a.cmd == "reset-password":
        new = getpass.getpass("New password: ")
        accounts.reset_password(a.username, new)
        print("ok")


main()
