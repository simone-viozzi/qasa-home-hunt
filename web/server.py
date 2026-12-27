#!/usr/bin/env python3
"""The local web page for looking through the homes. Start it with `homes start` (tools/homes).

Only this computer can reach it, and only its own page can change anything: move a home, say why, undo, say which room a photo shows, name a home, write notes, edit or approve
a message Claude drafted (Claude sends it, not this page). All writes go
through tools/listings, under the same lock. It has no way to contact landlords or to open the internet.
"""
import fcntl
import gzip
import importlib.machinery
import json
import os
import re
import subprocess
import sys
import threading
import traceback
import unicodedata
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
PORT = int(os.environ.get("HOMES_PORT", 8420))
HOST = f"127.0.0.1:{PORT}"
FILES = {"/": ("index.html", "text/html"), "/app.js": ("app.js", "text/javascript"), "/style.css": ("style.css", "text/css"),
         "/vendor/nouislider.min.js": ("vendor/nouislider.min.js", "text/javascript"),
         "/vendor/nouislider.min.css": ("vendor/nouislider.min.css", "text/css")}
SECURITY = {
    "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; "
                               "frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    "Cross-Origin-Resource-Policy": "same-origin", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
}


class Code:
    """A Python file, loaded again when it changes, so the page never works with older rules than the commands."""

    def __init__(self, path, also=()):
        self.path, self.also, self.stamp, self.module = path, also, None, None
        self.lock = threading.Lock()

    def get(self):
        with self.lock:
            stamp = [p.stat().st_mtime_ns if p.exists() else 0 for p in (self.path, *self.also)]
            if stamp != self.stamp:
                try:
                    sys.modules.pop("settings", None)
                    self.module = importlib.machinery.SourceFileLoader(f"code_{self.path.stem}", str(self.path)).load_module()
                    self.stamp = stamp
                except Exception:       # caught halfway through an edit: keep the last one that worked
                    if not self.module:
                        raise
                    traceback.print_exc()
            return self.module


listings = Code(ROOT / "tools" / "listings", also=[ROOT / "config.json", ROOT / "templates" / "config.json", ROOT / "tools" / "settings.py"])
view = Code(HERE / "view.py")
DATA = [ROOT / "listings.json", ROOT / "candidates.json", ROOT / "config.json", ROOT / "templates" / "config.json"]   # some may not exist yet
_cache, _cache_lock = (None, None), threading.Lock()


def version():
    labels = max((p.stat().st_mtime_ns for p in (ROOT / "data" / "inventory").glob("*.json")), default=0)
    return "-".join([*(str(p.stat().st_mtime_ns if p.exists() else 0) for p in (*DATA, listings.path, view.path)), str(labels)])


def state():
    global _cache
    with _cache_lock:
        v = version()
        if _cache[0] != v:
            _cache = (v, {"version": v, **view.get().state(listings.get())})
        return _cache[1]


def change(path, body):
    L = listings.get()
    texts = lambda v: isinstance(v, list) and 0 < len(v) <= 200 and all(isinstance(i, str) for i in v)
    if path not in ("/api/undo", "/api/room", "/api/ours", "/api/draft", "/api/call") and not texts(body.get("ids")):
        raise L.Refused("which home?")
    why = body.get("why")
    if why is not None and not (isinstance(why, str) and len(why) <= 2000):
        raise L.Refused("that reason is too long")
    with L.locked():
        db, at = L.load(), body.get("at")
        if path == "/api/move":
            at = L.move_homes(db, body["ids"], body.get("to"), "us", why, body.get("expect"))
        elif path == "/api/room":
            L.set_room(db, str(body.get("id")), str(body.get("sha")), str(body.get("room")))
        elif path == "/api/ours":
            text = lambda k: body[k] if isinstance(body.get(k), str) else None
            L.set_ours(db, str(body.get("id")), text("name"), text("note"))
        elif path == "/api/call":
            L.set_call(db, str(body.get("id")), str(body.get("key")), body.get("field"),
                       body["text"] if isinstance(body.get("text"), str) else None, body["done"] if isinstance(body.get("done"), bool) else None)
        elif path == "/api/draft":
            L.set_draft(db, str(body.get("id")), body["text"] if isinstance(body.get("text"), str) else None,
                        body["ok"] if isinstance(body.get("ok"), bool) else None,
                        str(body.get("kind", "draft")), body.get("sent") is True,
                        body["no"] if isinstance(body.get("no"), bool) else None)
        elif path == "/api/why":
            L.set_why(db, body["ids"], at, (why or "").strip())
        else:
            L.undo(db, at)
        L.save(db)
    return {"at": at, "state": state()}


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    timeout = 60

    def send(self, code, body=b"", kind="application/json", cache="no-store", extra=None):
        if not isinstance(body, bytes):
            body = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(code)
        if len(body) > 2000 and not kind.startswith("image") and "gzip" in self.headers.get("Accept-Encoding", ""):
            body = gzip.compress(body, 3)
            self.send_header("Content-Encoding", "gzip")
        for k, v in {**SECURITY, "Content-Type": kind + ("" if kind.startswith("image") else "; charset=utf-8"),
                     "Cache-Control": cache, **(extra or {})}.items():
            self.send_header(k, v)
        if code != 204:
            self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if code != 204:
            self.wfile.write(body)

    def refuse(self, code, text):
        self.close_connection = True
        self.log_message("refused %s %s: %s", self.command, self.path, text)
        self.send(code, {"error": text}, extra={"Connection": "close"})

    def do_GET(self):
        path, _, query = self.path.partition("?")
        host = self.headers.get("Host")
        if host == f"localhost:{PORT}" and path == "/":
            return self.send(302, extra={"Location": f"http://{HOST}/"})
        if host != HOST:        # another site's name pointed at this computer
            return self.refuse(403, "wrong address")
        try:
            if path in FILES:
                name, kind = FILES[path]
                return self.send(200, (HERE / name).read_bytes(), kind)
            if path == "/api/state":
                if query == "v=" + version():
                    return self.send(204)
                return self.send(200, state())
            if m := re.fullmatch(r"/photos/([0-9]+)/([0-9]{2})\.jpg", path):
                f = ROOT / "data" / "photos" / m[1] / f"{m[2]}.jpg"
                if f.is_file():
                    return self.send(200, f.read_bytes(), "image/jpeg", "private, max-age=31536000, immutable")
            if m := re.fullmatch(r"/contact/([0-9]+)\.(vcf|svg)", path):
                L, V = listings.get(), view.get()
                x = L.find(L.load(), m[1])
                if c := x and V.contact(x):
                    card = V.vcard(c).encode()
                    if m[2] == "vcf":
                        return self.send(200, card, "text/vcard", extra={"Content-Disposition": f'attachment; filename="contact-{m[1]}.vcf"'})
                    # plain letters in the code: scanners guess the alphabet, and some get å ä ö wrong
                    card = unicodedata.normalize("NFKD", card.decode()).encode("ascii", "ignore")
                    qr = subprocess.run(["qrencode", "-8", "-l", "L", "-t", "SVG", "-m", "2", "-o", "-"], input=card, capture_output=True, check=True, timeout=10)
                    return self.send(200, qr.stdout, "image/svg+xml")
        except Exception as e:
            traceback.print_exc()
            return self.refuse(500, f"{type(e).__name__}: {e}")
        self.refuse(404, "not here")

    def do_POST(self):
        if self.headers.get("Host") != HOST or self.headers.get("Origin") != f"http://{HOST}":
            return self.refuse(403, "only the page itself can change things")
        if self.headers.get_content_type() != "application/json":
            return self.refuse(415, "JSON only")
        if self.path not in ("/api/move", "/api/why", "/api/undo", "/api/room", "/api/ours", "/api/draft", "/api/call"):
            return self.refuse(404, "not here")
        try:
            size = int(self.headers.get("Content-Length", ""))
            if not 0 < size <= 100_000:
                raise ValueError
            body = json.loads(self.rfile.read(size))
            if not isinstance(body, dict):
                raise ValueError
        except ValueError:
            return self.refuse(400, "can't read that")
        try:
            out = change(self.path, body)
        except Exception as e:
            if type(e).__name__ == "Refused":
                return self.send(409, {"error": str(e), "state": state()})
            traceback.print_exc()
            return self.refuse(500, f"{type(e).__name__}: {e}")
        self.log_message("%s %s", self.path, json.dumps({k: v for k, v in body.items() if k != "expect"}, ensure_ascii=False))
        self.send(200, out)

    def log_request(self, *a):
        pass        # the page asks for news every second; only changes and problems are logged

    def log_error(self, *a):
        pass        # idle connections timing out; refusals are logged by refuse()


def main():
    # one at a time: whoever holds this file is the server, and Linux lets go of it when the process ends
    me = open(ROOT / "data" / ".web.lock", "a+")
    try:
        fcntl.flock(me, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        print("already running", flush=True)
        return
    listings.get(), view.get()
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    server.daemon_threads = True
    me.truncate(0)
    me.write(f"{os.getpid()} {PORT}\n")
    me.flush()
    print(f"serving http://{HOST}/ (process {os.getpid()})", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
