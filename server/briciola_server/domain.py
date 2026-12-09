"""Rules with no I/O: names, passwords, invites, what can be synced."""
import re
import secrets

STORES = {"foods", "diary", "recipes", "weights", "kv"}
MAX_KEY = 100
MAX_ITEM = 1_500_000  # bytes of JSON per item (a recipe photo fits)
MAX_CHANGES = 2000

USERNAME = re.compile(r"^[a-z0-9][a-z0-9._-]{2,31}$")


class Invalid(ValueError):
    """Bad input: the message is shown to the user (Italian key, translated by the app)."""


def clean_username(name: str) -> str:
    name = (name or "").strip().lower()
    if not USERNAME.match(name):
        raise Invalid("Nome utente: 3-32 caratteri, lettere minuscole, numeri, punto, trattino.")
    return name


def check_password(password: str, username: str = "") -> str:
    if not isinstance(password, str) or len(password) < 10:
        raise Invalid("La password deve avere almeno 10 caratteri.")
    if len(password) > 200:
        raise Invalid("Password troppo lunga.")
    if username and username in password.lower():
        raise Invalid("La password non deve contenere il nome utente.")
    return password


def new_invite_id() -> str:
    return secrets.token_hex(5)


def new_invite() -> str:
    # 4 groups of 4, no look-alike letters
    alphabet = "abcdefghjkmnpqrstuvwxyz23456789"
    return "-".join("".join(secrets.choice(alphabet) for _ in range(4)) for _ in range(4))


def check_change(change) -> tuple[str, str, object]:
    """(store, key, data | None for deleted)"""
    if not isinstance(change, dict):
        raise Invalid("bad change")
    store, key = change.get("store"), change.get("key")
    if store not in STORES:
        raise Invalid("bad store")
    if not isinstance(key, str) or not key or len(key) > MAX_KEY:
        raise Invalid("bad key")
    data = change.get("data")
    if data is not None and not isinstance(data, dict):
        raise Invalid("bad data")
    return store, key, data
