"""Serves 3D Twin from this computer and opens it in the browser. Needs Python 3.9 or newer and nothing else.

serve.py                                  on this computer only, http://localhost:8790
serve.py --host 192.168.1.5 --port 8791   also for a phone on the same Wi-Fi
serve.py --rollback                       go back to the version before the last update
serve.py --staging                        run the test copy in the folder "staging", http://localhost:8890
serve.py --promote                        make the tested version from "staging" the real one
serve.py --errors                         show what went wrong lately, in the server and in the page
"""
import argparse
import collections
import email.utils
import gzip
import hashlib
import io
import ipaddress
import json
import logging
import logging.handlers
import os
import pathlib
import posixpath
import re
import shutil
import signal
import sys
import threading
import time
import urllib.parse
import webbrowser
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = pathlib.Path(__file__).resolve().parent
TYPES = {
    ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8", ".json": "application/json", ".md": "text/plain; charset=utf-8", ".wasm": "application/wasm",
    ".webp": "image/webp", ".bin": "application/octet-stream", ".task": "application/octet-stream", ".tflite": "application/octet-stream",
}
FOLDERS = {"assets", "thumbs", "vendor"}  # the only folders that are ever served
SHRINKS = {".html", ".js", ".mjs", ".css", ".json", ".md", ".wasm", ".bin"}
HEADERS = {
    "Content-Security-Policy": "frame-ancestors 'none'",  # index.html holds the rest of the policy, so it also counts on other hosts
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(self), microphone=(), geolocation=(), payment=(), usb=()",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Cache-Control": "no-cache",  # the browser keeps a copy, and asks each time whether it is still the newest
}
CHUNK = 1 << 18
REPORT = 4096  # bytes, the largest report of an error that is read
REPORTS = 30  # a minute, from everybody together
FACTS = {"kind": re.compile(r"error|promise|handled"), "name": re.compile(r"\w{1,40}"), "at": re.compile(r"[\w.-]{1,60}:\d{1,7}")}
NEEDED = ("index.html", "app.js", "assets/body.bin", "assets/clothes.bin", "thumbs/pack.bin")
VISITORS = 64  # connections at the same time; a browser opens up to six
GOODBYE = 10  # seconds that running answers get when the server stops
KEEP = 48 << 20  # bytes of compressed copies kept in memory
log = logging.getLogger("3d-twin")


def event(what, /, level=logging.INFO, **facts):
    log.log(level, what, extra={"facts": facts})


class JsonLines(logging.Formatter):
    def format(self, record):
        line = {"time": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(record.created)), "level": record.levelname.lower(), "event": record.getMessage()}
        line.update(getattr(record, "facts", {}))
        if record.exc_info:
            line["error"] = record.exc_info[0].__name__  # the message itself could hold something private
            trace = record.exc_info[2]
            while trace and trace.tb_next:
                trace = trace.tb_next
            if trace:
                line["at"] = f"{pathlib.Path(trace.tb_frame.f_code.co_filename).name}:{trace.tb_lineno}"
        return json.dumps(line)


def start_log(folder):
    """One JSON object a line, at most 4 MB in all. Never holds addresses of visitors, query strings, headers or anything a person typed."""
    log.setLevel(logging.INFO)
    log.propagate = False
    try:
        folder.mkdir(exist_ok=True)
        handler = logging.handlers.RotatingFileHandler(folder / "server.log", maxBytes=1 << 20, backupCount=3, encoding="utf-8", delay=True)
    except OSError:
        handler = logging.NullHandler()  # a folder that cannot be written to must not stop the app
    handler.setFormatter(JsonLines())
    log.addHandler(handler)


class Numbers:
    """How the server is doing: shown at /healthz, kept in memory only."""

    def __init__(self):
        self.lock, self.began = threading.Lock(), time.monotonic()
        self.requests = self.errors = self.page_errors = self.turned_away = 0
        self.reports = collections.deque(maxlen=REPORTS)
        self.times = collections.deque(maxlen=2000)

    def note(self, status, ms):
        with self.lock:
            self.requests += 1
            self.errors += status >= 500
            self.times.append(ms)

    def may_report(self):
        with self.lock:
            now = time.monotonic()
            if len(self.reports) == REPORTS and now - self.reports[0] < 60:
                return False
            self.reports.append(now)
            self.page_errors += 1
            return True

    def report(self, version):
        with self.lock:
            times = sorted(self.times)
            at = lambda q: round(times[min(len(times) - 1, int(len(times) * q))], 1) if times else None
            return {"status": "ok", "version": version, "uptime_s": round(time.monotonic() - self.began), "requests": self.requests,
                    "server_errors": self.errors, "page_errors": self.page_errors, "turned_away": self.turned_away, "first_byte_ms": {"p50": at(0.5), "p95": at(0.95)}}


class Small:
    """Compressed copies of files, made once and kept while the file stays the same."""

    def __init__(self):
        self.lock, self.kept, self.size = threading.Lock(), collections.OrderedDict(), 0

    def get(self, path, tag):
        with self.lock:
            if (path, tag) in self.kept:
                self.kept.move_to_end((path, tag))
                return self.kept[path, tag]
            data = gzip.compress(path.read_bytes(), 5, mtime=0)
            self.kept[path, tag] = data
            self.size += len(data)
            while self.size > KEEP and len(self.kept) > 1:
                self.size -= len(self.kept.popitem(last=False)[1])
            return data


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"  # one connection for many files
    server_version, sys_version = "3D-Twin", ""
    disable_nagle_algorithm = True  # or each small answer waits 40 ms for the one before
    timeout = 30  # seconds without a byte before a connection is dropped

    def do_GET(self):
        self.answer(True)

    def do_HEAD(self):
        self.answer(False)

    def do_POST(self):
        self.answer(True)

    def answer(self, body):
        self.began, self.sent = time.perf_counter(), None
        self.server.busy.add(self)
        path = urllib.parse.urlsplit(self.path).path
        try:
            if not self.known_host():
                self.plain(421, "Open the app at the address that its window shows.", body)
            elif self.command == "POST":
                self.report() if path == "/report" else self.refuse(405, "This request is not supported.")
            elif path == "/healthz":
                self.plain(200, json.dumps(self.server.numbers.report(self.server.version)), body, "application/json")
            elif path == "/readyz":
                lacks = missing(self.server.folder)
                self.plain(503 if lacks else 200, json.dumps({"status": "not ready" if lacks else "ready", "version": self.server.version, "missing": lacks[:10]}), body, "application/json")
            elif path == "/flags.json" and self.server.staging:
                self.plain(200, json.dumps({**flags_of(self.server.folder), "staging": True}), body, "application/json")
            else:
                file = self.find(path)
                self.plain(404, "Not found.", body) if file is None else self.file(file, body)
        except (ConnectionError, TimeoutError):
            self.close_connection = True  # the visitor left
        except Exception:
            log.exception("request_failed", extra={"facts": {"path": path[:200]}})
            self.close_connection = True
            if self.sent is None:
                self.plain(500, "Something went wrong. Try again.", body)
        if self.sent:
            status, ms = self.sent
            self.server.numbers.note(status, ms)
            if status >= 400 or ms > 1000:
                event("request", logging.WARNING, method=self.command, path=path[:200], status=status, first_byte_ms=round(ms, 1))
        self.server.busy.discard(self)
        if self.server.stopping:
            self.close_connection = True

    # An error in the page (trouble.js). Only the app itself may send one, and only facts of the expected shape are written down.
    def report(self):
        host, origin = self.headers.get("Host", ""), self.headers.get("Origin", "")
        size = self.headers.get("Content-Length", "")
        if origin != f"http://{host}" or self.headers.get_content_type() != "application/json":
            return self.refuse(403, "Only the app itself can report errors.")
        if not size.isdecimal() or int(size) > REPORT:
            return self.refuse(413, "This report is too long.")
        try:
            facts = json.loads(self.rfile.read(int(size)))
            kept = {k: facts[k] for k, shape in FACTS.items() if isinstance(facts.get(k), str) and shape.fullmatch(facts[k])}
            text = re.sub(r"[^\x20-\x7e]", "", str(facts.get("message", "")))[:200]
        except (ValueError, AttributeError):
            return self.refuse(400, "This report cannot be read.")
        if not self.server.numbers.may_report():
            return self.plain(429, "Too many reports.", True)
        event("page_error", logging.ERROR, version=self.server.version, message=text, **kept)
        self.plain(200, "Noted.", True)

    def refuse(self, status, text):
        self.close_connection = True  # what was sent with it has not been read
        self.plain(status, text, True)

    # Another website could point its own name at this computer. Only the names that belong to the app are answered.
    def known_host(self):
        host = self.headers.get("Host", "")
        return host.rsplit(":", 1)[0].strip("[]").lower() in self.server.hosts if host else False

    def find(self, path):
        try:
            path = urllib.parse.unquote(path, errors="strict")
        except UnicodeDecodeError:
            return None
        if "\\" in path or "\0" in path or ":" in path:
            return None
        parts = [p for p in posixpath.normpath(path).split("/") if p]
        parts = parts or ["index.html"]
        if any(p.startswith(".") for p in parts) or (len(parts) > 1 and parts[0] not in FOLDERS):
            return None
        file = self.server.folder.joinpath(*parts)
        if file.suffix.lower() not in TYPES and file.name != "LICENSE":
            return None
        try:
            real = file.resolve(strict=True)
        except (OSError, ValueError):
            return None
        return real if real.is_file() and self.server.folder in real.parents else None

    def file(self, file, body):
        kind, stat, accepts = file.suffix.lower(), file.stat(), self.accepts()
        tag, how, source, size = f"{stat.st_mtime_ns:x}-{stat.st_size:x}", None, file, stat.st_size
        for coding, ending in (("br", ".br"), ("gzip", ".gz")):  # copies made by tools/build.mjs
            ready = file.with_name(file.name + ending)
            if coding in accepts and ready.is_file() and ready.stat().st_mtime_ns >= stat.st_mtime_ns:
                how, source, size = coding, ready, ready.stat().st_size
                break
        # On this computer the network costs nothing, and packing would only cost time.
        if not how and "gzip" in accepts and kind in SHRINKS and size > 1024 and not self.near():
            how = "gzip"
            data = self.server.small.get(file, tag)
            source, size = None, len(data)
        tag = f'"{tag}{"-" + how if how else ""}"'
        same = tag in [t.strip().removeprefix("W/") for t in self.headers.get("If-None-Match", "").split(",")]
        self.begin(304 if same else 200)
        self.send_header("ETag", tag)
        self.send_header("Vary", "Accept-Encoding")
        if same:
            self.finish_headers()
            return
        self.send_header("Content-Type", TYPES.get(kind, "text/plain; charset=utf-8"))
        self.send_header("Content-Length", str(size))
        self.send_header("Last-Modified", email.utils.formatdate(stat.st_mtime, usegmt=True))
        if how:
            self.send_header("Content-Encoding", how)
        self.finish_headers()
        if body:
            with (open(source, "rb") if source else io.BytesIO(data)) as f:
                shutil.copyfileobj(f, self.wfile, CHUNK)

    def accepts(self):
        good = set()
        for part in self.headers.get("Accept-Encoding", "").lower().split(","):
            name, _, rest = part.partition(";")
            if rest.replace(" ", "") not in ("q=0", "q=0.0", "q=0.00", "q=0.000"):
                good.add(name.strip())
        return good

    def near(self):
        return ipaddress.ip_address(self.client_address[0].split("%")[0]).is_loopback

    def plain(self, status, text, body, kind="text/plain; charset=utf-8"):
        data = text.encode()
        self.begin(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.finish_headers()
        if body:
            self.wfile.write(data)

    def begin(self, status):
        self.send_response(status)
        for name, value in HEADERS.items():
            self.send_header(name, value)
        self.sent = (status, 0)

    def finish_headers(self):
        self.end_headers()
        self.sent = (self.sent[0], (time.perf_counter() - self.began) * 1000)

    def send_error(self, code, message=None, explain=None):  # requests that are broken or use another method
        self.close_connection = True
        self.began = time.perf_counter()
        self.command = self.command or "?"
        try:
            self.plain(code, message or "This request is not supported.", self.command != "HEAD")
        except OSError:
            return
        self.server.numbers.note(code, 0)
        event("refused", logging.WARNING, status=int(code))

    def log_message(self, *args):
        pass


class Server(ThreadingHTTPServer):
    # On Windows, reuse would let two programs share a port. Fail instead, and try the next one.
    allow_reuse_address = os.name != "nt"
    daemon_threads = True
    request_queue_size = 64

    def __init__(self, address, folder, staging=False):
        super().__init__(address, Handler)
        self.staging, self.stopping = staging, False
        self.places, self.busy = threading.BoundedSemaphore(VISITORS), set()
        self.folder, self.numbers, self.small, self.version = folder.resolve(), Numbers(), Small(), version_of(folder)
        self.hosts = {"localhost", "127.0.0.1", "::1"} if ipaddress.ip_address(address[0]).is_loopback else {address[0]}

    # With more connections than places, the next one is told to come back instead of slowing everybody down.
    def process_request(self, request, client_address):
        if self.stopping or not self.places.acquire(blocking=False):
            self.numbers.turned_away += 1
            try:
                request.settimeout(1)
                request.sendall(b"HTTP/1.1 503 Service Unavailable\r\nRetry-After: 1\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
            except OSError:
                pass
            self.shutdown_request(request)
            return
        try:
            super().process_request(request, client_address)
        except BaseException:
            self.places.release()
            raise

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.places.release()

    def finish(self, wait=GOODBYE):
        """Lets the answers that are under way finish. Returns how many did not."""
        self.stopping = True
        end = time.monotonic() + wait
        while self.busy and time.monotonic() < end:
            time.sleep(0.02)
        return len(self.busy)

    def handle_error(self, request, client_address):
        if not isinstance(sys.exc_info()[1], (ConnectionError, TimeoutError)):
            log.exception("connection_failed")


def version_of(folder):
    try:
        return json.loads((folder / "version.json").read_text("utf-8"))["version"]
    except (OSError, ValueError, KeyError):
        return "unknown"


def flags_of(folder):
    try:
        flags = json.loads((folder / "flags.json").read_text("utf-8"))
        return flags if isinstance(flags, dict) else {}
    except (OSError, ValueError):
        return {}


def missing(folder):
    """The files that the app cannot do without and that are not there."""
    try:
        names = [n for n in json.loads((folder / "files.json").read_text("utf-8"))]
    except (OSError, ValueError):
        names = NEEDED
    return [n for n in names if not (folder / n).is_file()]


def show_errors(folder):
    """Counts the errors in the log, the most frequent first."""
    found = {}
    for file in sorted(folder.glob("server.log*"), reverse=True):
        for line in file.read_text("utf-8", "replace").splitlines():
            try:
                e = json.loads(line)
            except ValueError:
                continue
            if e.get("level") == "error":
                key = (e.get("event"), e.get("name") or e.get("error", ""), e.get("at", ""), e.get("message", ""), e.get("version", ""))
                times, _ = found.get(key, (0, ""))
                found[key] = (times + 1, e.get("time", ""))
    if not found:
        print("No errors are written down.")
    for (what, name, at, message, version), (times, last) in sorted(found.items(), key=lambda x: -x[1][0]):
        print(f"{times} times, last {last}: {what} {name} {at} {message} {f'(version {version})' if version else ''}".rstrip())


# ---- updates: new zip files are unpacked beside the app, checked, and only then take its place

def move(old, new):
    for wait in (0.2, 0.5, 1, 2, None):  # a virus scanner can hold a new folder for a moment
        try:
            return old.rename(new)
        except PermissionError:
            if wait is None:
                raise
            time.sleep(wait)


def check(folder):
    """Compares every file with the list that was made together with the zip files."""
    wanted = json.loads((folder / "files.json").read_text("utf-8"))
    for name, digest in wanted.items():
        with open(folder / name, "rb") as f:
            made = hashlib.sha256()
            while data := f.read(1 << 20):
                made.update(data)
        if made.hexdigest() != digest:
            raise ValueError(f"{name} is damaged")


def unpack(here, packs):
    """Returns True if the new version is in place. The old one stays as it was if anything is wrong."""
    app, fresh, before = here / "app", here / "app.new", here / "app.previous"
    print("Unpacking 3D Twin. This is needed only once for each version.", flush=True)
    try:
        shutil.rmtree(fresh, ignore_errors=True)
        fresh.mkdir()
        for pack in packs:
            with zipfile.ZipFile(pack) as z:
                z.extractall(fresh)
        check(fresh)
        (fresh / "unpacked").touch()
        if app.exists():
            if before.exists():
                shutil.rmtree(before)
            move(app, before)
        try:
            move(fresh, app)
        except OSError:
            if before.exists():
                move(before, app)
            raise
    except (OSError, ValueError, KeyError, zipfile.BadZipFile) as e:
        shutil.rmtree(fresh, ignore_errors=True)
        event("update_failed", logging.ERROR, error=type(e).__name__, version=version_of(app))
        print("The new version could not be installed, so nothing was changed." if app.exists() else "The app could not be unpacked. Download it again.", flush=True)
        print(f"Reason: {e}", flush=True)
        return False
    event("updated", version=version_of(app), before=version_of(before))
    return True


def promote(here):
    """Takes over the zip files that were tried out in the folder "staging"."""
    packs = sorted((here / "staging").glob("app*.zip"))
    if not packs:
        print('There is no version in the folder "staging".')
        return False
    lacks = missing(here / "staging" / "app")
    if lacks:
        print("The test copy is not complete, so nothing was changed. Start it once with --staging and try it out first.")
        return False
    if not unpack(here, packs):
        return False
    for pack in packs:
        shutil.copyfile(pack, here / f"{pack.name}.new")
    for pack in packs:
        os.replace(here / f"{pack.name}.new", here / pack.name)
    (here / "app" / "unpacked").touch()
    print(f"Version {version_of(here / 'app')} is now the real one. Restart 3D Twin. --rollback goes back.")
    return True


def rollback(here):
    app, before, aside = here / "app", here / "app.previous", here / "app.aside"
    if not (before / "index.html").is_file():
        print("There is no older version to go back to.")
        return False
    if aside.exists():
        shutil.rmtree(aside)
    move(app, aside)
    try:
        move(before, app)
    except OSError:
        move(aside, app)
        raise
    move(aside, before)
    (app / "unpacked").touch()  # or the zip files would be unpacked again
    event("rolled_back", version=version_of(app), before=version_of(before))
    print(f"3D Twin is back at version {version_of(app)}. Run this again to undo it.")
    return True


def folder_of(here):
    packs = sorted(here.glob("app*.zip"))
    if not packs:
        return here  # the plain files, as on GitHub
    app, ready = here / "app", here / "app" / "unpacked"
    if not ready.exists() or max(p.stat().st_mtime for p in packs) > ready.stat().st_mtime:
        unpack(here, packs)
    if not (app / "index.html").is_file():
        raise SystemExit("3D Twin is not complete. Download it again.")
    return app


def main(argv=None, here=HERE):
    options = argparse.ArgumentParser(description="Serves 3D Twin from this computer.")
    options.add_argument("--host", default="127.0.0.1", help="the address to answer at; the Wi-Fi address of this computer lets a phone in")
    options.add_argument("--port", type=int, help="the port; without it the first free one from 8790 is used")
    options.add_argument("--no-browser", action="store_true", help="do not open the browser")
    options.add_argument("--staging", action="store_true", help='run the test copy in the folder "staging", with its own saved twins')
    options.add_argument("--promote", action="store_true", help="make the tested version the real one, and stop")
    options.add_argument("--errors", action="store_true", help="show what went wrong lately, and stop")
    options.add_argument("--rollback", action="store_true", help="go back to the version before the last update, and stop")
    o = options.parse_args(argv)
    try:
        address = ipaddress.ip_address(o.host)
    except ValueError:
        options.error("--host needs an address such as 127.0.0.1")
    if address.is_unspecified or not (address.is_loopback or address.is_private):
        options.error("--host must be an address of this computer in your own network. To put the app on the internet, see docs/DEPLOY.md")
    if o.staging:
        here = here / "staging"
        if not here.is_dir():
            raise SystemExit(f"Make the folder {here} and put the app*.zip files of the new version into it.")
    if o.errors:
        return show_errors(here / "logs")
    start_log(here / "logs")
    if o.promote:
        raise SystemExit(0 if promote(here) else 1)
    if o.rollback:
        raise SystemExit(0 if rollback(here) else 1)
    folder = folder_of(here)
    for port in [o.port] if o.port is not None else range(8890, 8910) if o.staging else range(8790, 8810):
        try:
            server = Server((o.host, port), folder, o.staging)
            break
        except OSError:
            continue
    else:
        raise SystemExit("No free port was found. Close other 3D Twin windows and try again.")
    shown = "localhost" if address.is_loopback else o.host
    url = f"http://{shown}:{server.server_port}"
    event("started", version=server.version, port=server.server_port, wifi=not address.is_loopback)
    print(f"3D Twin{' (test copy)' if o.staging else ''} is running at {url}. Close this window to stop it.", flush=True)
    if not o.no_browser:
        webbrowser.open(url)
    def leave(*_):
        raise KeyboardInterrupt

    for name in ("SIGTERM", "SIGBREAK"):  # a stop by the system or by closing the window counts like Ctrl+C
        if hasattr(signal, name) and threading.current_thread() is threading.main_thread():
            signal.signal(getattr(signal, name), leave)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.socket.close()  # nobody new
        cut = server.finish()
        server.server_close()
        event("stopped", cut_off=cut, **{k: v for k, v in server.numbers.report(server.version).items() if k not in ("status", "version")})


if __name__ == "__main__":
    main()
