import ast
import json
import pathlib
import tempfile
import threading
import unittest
import urllib.error
import urllib.request

from briciola_server import domain
from briciola_server.application import Accounts, Denied, Sync
from briciola_server.infrastructure import ScryptHasher, SqliteStore
from briciola_server.web import make_handler
from http.server import ThreadingHTTPServer

PKG = pathlib.Path(__file__).resolve().parent.parent / "briciola_server"


class FastHasher(ScryptHasher):
    N = 2**10


class Clock:
    now = 1_000_000.0

    def __call__(self):
        return self.now


def setup():
    tmp = tempfile.mkdtemp()
    store = SqliteStore(tmp + "/t.db")
    clock = Clock()
    return store, Accounts(store, FastHasher(), clock), Sync(store, clock), clock


class ArchitectureTest(unittest.TestCase):
    """domain <- application <- infrastructure | web ; inner layers import no outer one"""

    def imports(self, name):
        tree = ast.parse((PKG / f"{name}.py").read_text())
        found = set()
        for node in ast.walk(tree):
            if isinstance(node, ast.ImportFrom):
                found.update(a.name for a in node.names) if node.module is None else found.add(node.module)
            elif isinstance(node, ast.Import):
                found.update(a.name for a in node.names)
        return found

    def test_layers(self):
        self.assertFalse({"application", "infrastructure", "web", "sqlite3", "http"} & self.imports("domain"))
        app = self.imports("application")
        self.assertFalse({"infrastructure", "web", "sqlite3", "http.server"} & app)
        self.assertNotIn("web", self.imports("infrastructure"))


class AccountsTest(unittest.TestCase):
    def test_invite_signup_login(self):
        store, acc, _, _ = setup()
        code = acc.invite("luky")["code"]
        with self.assertRaises(domain.Invalid):
            acc.sign_up("nope", "luky", "una password lunga")
        token = acc.sign_up(code.upper(), "Luky", "una password lunga")
        self.assertEqual(acc.who(token)["username"], "luky")
        with self.assertRaises(domain.Invalid):  # used once
            acc.sign_up(code, "altro", "una password lunga")
        with self.assertRaises(Denied):
            acc.log_in("luky", "sbagliata!!")
        self.assertTrue(acc.log_in("LUKY ", "una password lunga"))

    def test_rules(self):
        with self.assertRaises(domain.Invalid):
            domain.clean_username("a")
        with self.assertRaises(domain.Invalid):
            domain.check_password("corta")
        with self.assertRaises(domain.Invalid):
            domain.check_password("luky1234567", "luky")

    def test_throttle_and_expiry(self):
        _, acc, _, clock = setup()
        token = acc.sign_up(acc.invite()["code"], "luky", "una password lunga")
        for _ in range(5):
            with self.assertRaises(Denied):
                acc.log_in("luky", "sbagliata!!")
        with self.assertRaises(Denied):  # right password, still blocked
            acc.log_in("luky", "una password lunga")
        clock.now += 601
        acc.log_in("luky", "una password lunga")
        clock.now += 91 * 86400
        with self.assertRaises(Denied):
            acc.who(token)

    def test_password_change_drops_other_sessions(self):
        _, acc, _, _ = setup()
        other = acc.sign_up(acc.invite()["code"], "luky", "una password lunga")
        user = acc.who(other)
        fresh = acc.change_password(user, "una password lunga", "un'altra password")
        with self.assertRaises(Denied):
            acc.who(other)
        self.assertEqual(acc.who(fresh)["username"], "luky")


class SyncTest(unittest.TestCase):
    def test_two_devices_and_users(self):
        _, acc, sync, _ = setup()
        luky = acc.who(acc.sign_up(acc.invite()["code"], "luky", "una password lunga"))
        you = acc.who(acc.sign_up(acc.invite()["code"], "quezka", "una password lunga"))
        a = sync.exchange(luky, 0, [{"store": "diary", "key": "1", "data": {"id": "1", "kcal": 300}}])
        self.assertEqual(len(a["changes"]), 1)
        b = sync.exchange(luky, 0, [])  # second phone
        self.assertEqual(b["changes"][0]["data"]["kcal"], 300)
        c = sync.exchange(luky, b["rev"], [{"store": "diary", "key": "1", "data": None}])
        self.assertEqual(c["changes"], [{"store": "diary", "key": "1", "data": None}])
        self.assertEqual(sync.exchange(luky, c["rev"], [])["changes"], [])
        self.assertEqual(sync.exchange(you, 0, [])["changes"], [])  # never another user's data
        with self.assertRaises(domain.Invalid):
            sync.exchange(luky, 0, [{"store": "users", "key": "x", "data": {}}])


class WebTest(unittest.TestCase):
    def setUp(self):
        _, self.acc, sync, _ = setup()
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(self.acc, sync, secure_cookie=False))
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.base = f"http://127.0.0.1:{self.server.server_port}"

    def tearDown(self):
        self.server.shutdown()

    def call(self, path, body=None, cookie=None, header=True):
        req = urllib.request.Request(self.base + path, data=None if body is None else json.dumps(body).encode(), method="GET" if body is None else "POST")
        req.add_header("Content-Type", "application/json")
        if header:
            req.add_header("X-Briciola", "1")
        if cookie:
            req.add_header("Cookie", cookie)
        try:
            with urllib.request.urlopen(req) as r:
                return r.status, json.loads(r.read()), r.headers.get("Set-Cookie")
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read()), None

    def test_flow(self):
        code = self.acc.invite()["code"]
        self.assertEqual(self.call("/api/me")[0], 401)
        status, body, cookie = self.call("/api/signup", {"invite": code, "username": "luky", "password": "una password lunga"})
        self.assertEqual((status, body["username"]), (200, "luky"))
        self.assertIn("HttpOnly", cookie)
        jar = cookie.split(";")[0]
        self.assertEqual(self.call("/api/me", cookie=jar)[1]["username"], "luky")
        status, body, _ = self.call("/api/sync", {"since": 0, "changes": [{"store": "kv", "key": "goal", "data": {"key": "goal", "value": 1800}}]}, jar)
        self.assertEqual(body["changes"][0]["data"]["value"], 1800)
        self.assertEqual(self.call("/api/sync", {"since": 0}, jar, header=False)[0], 400)  # csrf header missing
        self.call("/api/logout", {}, jar)
        self.assertEqual(self.call("/api/me", cookie=jar)[0], 401)


if __name__ == "__main__":
    unittest.main()


class AdminTest(unittest.TestCase):
    def setUp(self):
        import threading
        from http.server import ThreadingHTTPServer
        from briciola_server.web import make_admin_handler
        self.dir = tempfile.TemporaryDirectory()
        self.now = [1_000_000.0]
        self.acc = Accounts(SqliteStore(self.dir.name + "/t.db"), FastHasher(), clock=lambda: self.now[0])
        self.srv = ThreadingHTTPServer(("127.0.0.1", 0), make_admin_handler(self.acc, "t" * 40))
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.base = "http://127.0.0.1:%d" % self.srv.server_port

    def tearDown(self):
        self.srv.shutdown()
        self.srv.server_close()
        self.dir.cleanup()

    def call(self, method, path, body=None, token="t" * 40):
        import urllib.error
        import urllib.request
        req = urllib.request.Request(self.base + path, method=method, data=json.dumps(body).encode() if body is not None else None,
                                     headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())

    def test_invites(self):
        self.assertEqual(self.call("GET", "/v1/admin/invites", token="wrong")[0], 401)
        status, made = self.call("POST", "/v1/admin/invites", {"note": "Luky", "days": 7})
        self.assertEqual(status, 200)
        self.assertEqual(self.call("POST", "/v1/admin/invites", {"note": "x", "days": 900})[0], 400)
        _, gone = self.call("POST", "/v1/admin/invites", {"note": "gone", "days": 1})
        self.assertEqual(self.call("DELETE", "/v1/admin/invites/" + gone["id"])[0], 200)
        self.assertEqual(self.call("DELETE", "/v1/admin/invites/" + gone["id"])[0], 404)
        with self.assertRaises(Exception):
            self.acc.sign_up(gone["code"], "nope", "una password lunga")
        self.acc.sign_up(made["code"], "luky", "una password lunga")
        _, late = self.call("POST", "/v1/admin/invites", {"note": "late", "days": 1})
        self.now[0] += 2 * 86400
        with self.assertRaises(Exception):
            self.acc.sign_up(late["code"], "late", "una password lunga")
        rows = {i["note"]: i for i in self.call("GET", "/v1/admin/invites")[1]["invites"]}
        self.assertEqual({k: v["status"] for k, v in rows.items()}, {"Luky": "used", "gone": "revoked", "late": "expired"})
        self.assertEqual(rows["Luky"]["used_by"], "luky")
        self.assertNotIn("code", rows["Luky"])
