"""HTTP JSON API on the standard library server. Behind Apache (/api proxied), plain http on 127.0.0.1."""
import json
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from . import domain
from .application import SESSION_DAYS, Accounts, Denied, Sync

COOKIE = "briciola"
MAX_BODY = 8 * 1024 * 1024


def make_handler(accounts: Accounts, sync: Sync, secure_cookie: bool = True, static_dir: str | None = None):
    class Handler(BaseHTTPRequestHandler):
        server_version = "briciola"
        sys_version = ""

        def log_message(self, fmt, *args):  # no request log (usernames in bodies never logged anyway)
            pass

        # ---- helpers ----
        def _send(self, status, body=None, cookie=None):
            data = json.dumps(body if body is not None else {}, ensure_ascii=False).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            if cookie is not None:
                self.send_header("Set-Cookie", cookie)
            self.end_headers()
            self.wfile.write(data)

        def _cookie(self, token, max_age):
            flags = "; Secure" if secure_cookie else ""
            return f"{COOKIE}={token}; Path=/api; HttpOnly; SameSite=Strict; Max-Age={max_age}{flags}"

        def _token(self):
            jar = SimpleCookie(self.headers.get("Cookie", ""))
            return jar[COOKIE].value if COOKIE in jar else None

        def _client(self):
            return self.headers.get("CF-Connecting-IP") or self.client_address[0]

        def _json(self):
            # csrf: own header + json only (a form from another site can send neither)
            if self.headers.get("X-Briciola") != "1" or not (self.headers.get("Content-Type") or "").startswith("application/json"):
                raise domain.Invalid("bad request")
            n = int(self.headers.get("Content-Length") or 0)
            if n > MAX_BODY:
                raise domain.Invalid("Troppi dati in una volta.")
            try:
                body = json.loads(self.rfile.read(n) or b"{}")
            except ValueError:
                raise domain.Invalid("bad json")
            if not isinstance(body, dict):
                raise domain.Invalid("bad json")
            return body

        def _route(self, method):
            path = self.path.split("?")[0]
            try:
                if method == "GET" and path == "/api/me":
                    return self._send(200, {"username": accounts.who(self._token())["username"]})
                if method != "POST":
                    return self._send(404, {"error": "not found"})
                body = self._json()
                if path == "/api/signup":
                    token = accounts.sign_up(body.get("invite", ""), body.get("username", ""), body.get("password", ""))
                    return self._logged_in(token)
                if path == "/api/login":
                    return self._logged_in(accounts.log_in(body.get("username", ""), body.get("password", ""), self._client()))
                if path == "/api/logout":
                    accounts.log_out(self._token())
                    return self._send(200, {}, self._cookie("", 0))
                user = accounts.who(self._token())
                if path == "/api/password":
                    token = accounts.change_password(user, body.get("old", ""), body.get("new", ""))
                    return self._send(200, {}, self._cookie(token, SESSION_DAYS * 86400))
                if path == "/api/sync":
                    return self._send(200, sync.exchange(user, body.get("since", 0), body.get("changes", [])))
                return self._send(404, {"error": "not found"})
            except Denied as e:
                return self._send(401, {"error": str(e)})
            except domain.Invalid as e:
                return self._send(400, {"error": str(e)})
            except Exception:  # noqa: BLE001 - never leak a trace to the client
                return self._send(500, {"error": "Errore del server."})

        def _logged_in(self, token):
            user = accounts.who(token)
            return self._send(200, {"username": user["username"]}, self._cookie(token, SESSION_DAYS * 86400))

        def do_GET(self):
            if static_dir and not self.path.startswith("/api/"):
                return self._static()
            self._route("GET")

        def _static(self):
            # dev only (--static): production static files = apache
            import mimetypes
            import pathlib
            root = pathlib.Path(static_dir).resolve()
            rel = self.path.split("?")[0].lstrip("/") or "index.html"
            f = (root / rel).resolve()
            if root not in f.parents and f != root or not f.is_file():
                return self._send(404, {"error": "not found"})
            data = f.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", mimetypes.guess_type(f.name)[0] or "application/octet-stream")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_POST(self):
            self._route("POST")

    return Handler


def serve(accounts, sync, host="127.0.0.1", port=8091, secure_cookie=True, static_dir=None):
    server = ThreadingHTTPServer((host, port), make_handler(accounts, sync, secure_cookie, static_dir))
    server.daemon_threads = True
    server.serve_forever()


def make_admin_handler(accounts: Accounts, token: str):
    """invite admin api (same shape as quire-server /v1/admin/invites) ; lan only, bearer token ; for dash.quezka.uk"""
    import hmac
    import re

    want = ("Bearer " + token).encode()
    one = re.compile(r"^/v1/admin/invites/([0-9a-f]{10})$")

    class Admin(BaseHTTPRequestHandler):
        server_version = "briciola-admin"
        sys_version = ""

        def log_message(self, fmt, *args):
            pass

        def _send(self, status, body):
            data = json.dumps(body, ensure_ascii=False).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)

        def _ok(self):
            if hmac.compare_digest(self.headers.get("Authorization", "").encode(), want):
                return True
            self._send(401, {"error": "unauthorized"})
            return False

        def do_GET(self):
            if not self._ok():
                return
            if self.path == "/v1/admin/invites":
                return self._send(200, {"invites": accounts.invites()})
            self._send(404, {"error": "not found"})

        def do_POST(self):
            if not self._ok():
                return
            if self.path != "/v1/admin/invites":
                return self._send(404, {"error": "not found"})
            try:
                n = int(self.headers.get("Content-Length") or 0)
                body = json.loads(self.rfile.read(min(n, 4096)) or b"{}")
                note, days = body.get("note", ""), body.get("days", 7)
                if not isinstance(note, str) or len(note) > 80 or not isinstance(days, int) or isinstance(days, bool) or not 1 <= days <= 90:
                    raise ValueError
            except (ValueError, AttributeError):
                return self._send(400, {"error": "bad request"})
            self._send(200, accounts.invite(note.strip(), days))

        def do_DELETE(self):
            if not self._ok():
                return
            m = one.match(self.path)
            if m and accounts.revoke(m.group(1)):
                return self._send(200, {"ok": True})
            self._send(404, {"error": "not found"})

    return Admin


def serve_admin(accounts, token, host, port):
    import threading
    server = ThreadingHTTPServer((host, port), make_admin_handler(accounts, token))
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
