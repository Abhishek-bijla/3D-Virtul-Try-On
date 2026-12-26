"""Tests of serve.py: what it serves, what it refuses, updates and going back. Run: python -m unittest discover tests"""
import contextlib
import gzip
import hashlib
import http.client
import io
import json
import logging
import pathlib
import socket
import sys
import tempfile
import threading
import time
import unittest
import zipfile

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
import serve  # noqa: E402

serve.log.addHandler(logging.NullHandler())
serve.log.propagate = False

FILES = {"index.html": b"<!doctype html><title>x</title>", "app.js": b"export const a = 1;\n" * 400, "version.json": b'{"version":"1.0.0"}', "assets/body.bin": bytes(range(256)) * 40, "thumbs/a.webp": b"RIFF"}


def write(folder, files):
    for name, data in files.items():
        (folder / name).parent.mkdir(parents=True, exist_ok=True)
        (folder / name).write_bytes(data)


class Served(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = pathlib.Path(self.tmp.name).resolve()
        self.folder = self.root / "app"
        write(self.folder, FILES)
        write(self.folder, {".git/config": b"private", "serve.py": b"code", "tests/x.js": b"no", "logs/server.log": b"no", "assets/.hidden.json": b"no", "assets/notes.txt": b"no"})
        write(self.root, {"outside.js": b"secret"})
        self.server = serve.Server(("127.0.0.1", 0), self.folder)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.tmp.cleanup()

    def ask(self, path, method="GET", **headers):
        c = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=5)
        try:
            c.request(method, path, headers={k.replace("_", "-"): v for k, v in headers.items()})
            r = c.getresponse()
            return r.status, r.headers, r.read()
        finally:
            c.close()

    def test_too_many_visitors_are_asked_to_come_back(self):
        held = [socket.create_connection(("127.0.0.1", self.server.server_port), timeout=5) for _ in range(serve.VISITORS)]
        try:
            for c in held:  # every place is really taken
                c.sendall(b"GET /version.json HTTP/1.1\r\nHost: localhost\r\n\r\n")
                self.assertIn(b"200", c.recv(100))
            status, headers, _ = self.ask("/app.js")
            self.assertEqual((status, headers["Retry-After"]), (503, "1"))
        finally:
            for c in held:
                c.close()
        for _ in range(100):  # the places are given back
            if self.ask("/app.js")[0] == 200:
                break
            time.sleep(0.02)
        self.assertEqual(self.ask("/app.js")[0], 200)
        self.assertGreaterEqual(json.loads(self.ask("/healthz")[2])["turned_away"], 1)

    def test_running_answers_finish_when_the_server_stops(self):
        big = b"x" * 60_000_000
        write(self.folder, {"assets/big.bin": big})
        c = socket.create_connection(("127.0.0.1", self.server.server_port), timeout=10)
        c.sendall(b"GET /assets/big.bin HTTP/1.1\r\nHost: localhost\r\n\r\n")
        got = len(c.recv(1000))
        cut = []
        stop = threading.Thread(target=lambda: cut.append(self.server.finish()))
        stop.start()
        self.assertEqual(self.ask("/app.js")[0], 503)  # nobody new
        while data := c.recv(1 << 20):
            got += len(data)
        stop.join()
        c.close()
        self.assertEqual(cut, [0])
        self.assertGreater(got, len(big))

    def test_files_and_types(self):
        for path, name, kind in [("/", "index.html", "text/html"), ("/app.js?x=1", "app.js", "text/javascript"), ("/assets/body.bin", "assets/body.bin", "application/octet-stream"), ("/thumbs/a.webp", "thumbs/a.webp", "image/webp")]:
            status, headers, body = self.ask(path)
            self.assertEqual((status, body), (200, FILES[name]), path)
            self.assertTrue(headers["Content-Type"].startswith(kind))
        self.assertEqual(self.ask("/app.js", "HEAD")[2], b"")

    def test_nothing_else_is_served(self):
        for path in ["/.git/config", "/serve.py", "/tests/x.js", "/logs/server.log", "/assets/.hidden.json", "/assets/notes.txt", "/assets", "/assets/", "/../outside.js", "/assets/../../outside.js",
                     "/%2e%2e/outside.js", "/assets/%2e%2e%2f%2e%2e%2foutside.js", "/..%5coutside.js", "/assets/%00.js", "/%ff.js", "/C:/x.js", "//outside.js", "/missing.js"]:
            status, _, body = self.ask(path)
            self.assertEqual(status, 404, path)
            self.assertNotIn(b"secret", body)

    def test_links_out_of_the_folder_are_refused(self):
        try:
            (self.folder / "assets" / "link.js").symlink_to(self.root / "outside.js")
        except OSError:
            self.skipTest("this computer does not allow links")
        self.assertEqual(self.ask("/assets/link.js")[0], 404)

    def test_other_names_for_this_computer_are_refused(self):
        self.assertEqual(self.ask("/", Host="evil.example")[0], 421)
        self.assertEqual(self.ask("/", Host="localhost:8790")[0], 200)

    def test_only_reading_is_possible(self):
        self.assertEqual(self.ask("/", "POST")[0], 405)
        for method in ["PUT", "DELETE", "OPTIONS"]:
            self.assertEqual(self.ask("/", method)[0], 501)

    def report(self, data, **headers):
        c = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=5)
        home = f"127.0.0.1:{self.server.server_port}"
        try:
            c.request("POST", "/report", data, {"Origin": f"http://{home}", "Content-Type": "application/json", **headers})
            return c.getresponse().status
        finally:
            c.close()

    def test_page_errors_are_written_down(self):
        with self.assertLogs("3d-twin", "ERROR") as seen:
            self.assertEqual(self.report(json.dumps({"kind": "error", "name": "TypeError", "at": "app.js:12", "message": "x is\nnull", "photo": "secret", "other": 5})), 200)
        self.assertEqual(seen.records[0].facts, {"version": "1.0.0", "message": "x isnull", "kind": "error", "name": "TypeError", "at": "app.js:12"})
        self.assertEqual(json.loads(self.ask("/healthz")[2])["page_errors"], 1)

    def test_reports_from_elsewhere_or_of_another_shape_are_refused(self):
        good = json.dumps({"name": "Error"})
        self.assertEqual(self.report(good, Origin="http://evil.example"), 403)
        self.assertEqual(self.report(good, **{"Content-Type": "text/plain"}), 403)
        self.assertEqual(self.report("x" * 5000), 413)
        self.assertEqual([self.report(x) for x in ("{", "[]", "5")], [400, 400, 400])
        statuses = [self.report(good) for _ in range(serve.REPORTS + 3)]
        self.assertEqual((statuses[0], statuses[-1]), (200, 429))
        self.assertEqual(self.ask("/")[0], 200)

    def test_ready_only_when_every_file_is_there(self):
        write(self.folder, {"files.json": json.dumps({n: "" for n in FILES}).encode()})
        self.assertEqual(self.ask("/readyz")[0], 200)
        (self.folder / "assets/body.bin").unlink()
        status, _, body = self.ask("/readyz")
        self.assertEqual((status, json.loads(body)["missing"]), (503, ["assets/body.bin"]))

    def test_the_test_copy_says_so(self):
        write(self.folder, {"flags.json": b'{"backups": false}'})
        self.assertEqual(json.loads(self.ask("/flags.json")[2]), {"backups": False})
        self.server.staging = True
        self.assertEqual(json.loads(self.ask("/flags.json")[2]), {"backups": False, "staging": True})

    def test_security_headers_on_every_answer(self):
        for path in ["/", "/missing.js", "/healthz"]:
            headers = self.ask(path)[1]
            for name, value in serve.HEADERS.items():
                self.assertEqual(headers[name], value, (path, name))

    def test_unchanged_files_are_not_sent_again(self):
        tag = self.ask("/app.js")[1]["ETag"]
        self.assertEqual(self.ask("/app.js", If_None_Match=tag)[::2], (304, b""))
        (self.folder / "app.js").write_bytes(b"new")
        self.assertEqual(self.ask("/app.js", If_None_Match=tag)[::2], (200, b"new"))

    def test_ready_made_copies(self):
        write(self.folder, {"app.js.br": b"brotli", "app.js.gz": gzip.compress(FILES["app.js"])})
        _, headers, body = self.ask("/app.js", Accept_Encoding="gzip, br")
        self.assertEqual((headers["Content-Encoding"], body), ("br", b"brotli"))
        self.assertEqual(self.ask("/app.js", Accept_Encoding="gzip, br;q=0")[1]["Content-Encoding"], "gzip")
        self.assertIsNone(self.ask("/app.js")[1]["Content-Encoding"])
        self.assertEqual(self.ask("/app.js.br")[0], 404)

    def test_wifi_visitors_get_small_files(self):
        near, serve.Handler.near = serve.Handler.near, lambda self: False
        try:
            _, headers, body = self.ask("/app.js", Accept_Encoding="gzip")
            self.assertEqual(headers["Content-Encoding"], "gzip")
            self.assertEqual(gzip.decompress(body), FILES["app.js"])
            self.assertLess(len(body), len(FILES["app.js"]) / 10)
            self.assertIsNone(self.ask("/thumbs/a.webp", Accept_Encoding="gzip")[1]["Content-Encoding"])
        finally:
            serve.Handler.near = near

    def test_health(self):
        self.ask("/")
        report = json.loads(self.ask("/healthz")[2])
        self.assertEqual((report["status"], report["version"]), ("ok", "1.0.0"))
        self.assertGreaterEqual(report["first_byte_ms"]["p95"], 0)

    def test_one_connection_serves_many_files(self):
        c = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=5)
        c.connect()
        port = c.sock.getsockname()[1]
        for path in ["/", "/missing.js", "/app.js"]:
            c.request("GET", path)
            c.getresponse().read()
            self.assertEqual(c.sock.getsockname()[1], port)
        c.close()

    def test_a_broken_request_does_not_stop_the_server(self):
        with socket.create_connection(("127.0.0.1", self.server.server_port), timeout=5) as s:
            s.sendall(b"\x16\x03\x01 nonsense\r\n\r\n")
            s.recv(1000)
        self.assertEqual(self.ask("/")[0], 200)

    def test_log_holds_nothing_private(self):
        out = io.StringIO()
        handler = logging.StreamHandler(out)
        handler.setFormatter(serve.JsonLines())
        serve.log.addHandler(handler)
        serve.log.setLevel(logging.INFO)
        try:
            self.ask("/missing.js?name=somebody", Cookie="secret=1")
        finally:
            serve.log.removeHandler(handler)
        line = json.loads(out.getvalue().splitlines()[-1])
        self.assertEqual((line["event"], line["path"], line["status"]), ("request", "/missing.js", 404))
        for word in ["somebody", "secret", "127.0.0.1"]:
            self.assertNotIn(word, out.getvalue())


class Updates(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.here = pathlib.Path(self.tmp.name)
        self.clock = 1_700_000_000

    def tearDown(self):
        self.tmp.cleanup()

    def release(self, version, damage=False):
        files = {**FILES, "version.json": json.dumps({"version": version}).encode()}
        listed = {n: hashlib.sha256(d).hexdigest() for n, d in files.items()}
        if damage:
            files["app.js"] = b"broken"
        files["files.json"] = json.dumps(listed).encode()
        names = sorted(files)
        for i, part in enumerate((names[::2], names[1::2]), 1):
            with zipfile.ZipFile(self.here / f"app{i}.zip", "w") as z:
                for n in part:
                    z.writestr(n, files[n])
        ready = self.here / "app" / "unpacked"
        if ready.exists():  # the zip files are newer than what is in place
            import os
            os.utime(ready, (self.clock, self.clock))

    def start(self):
        with contextlib.redirect_stdout(io.StringIO()):
            return serve.version_of(serve.folder_of(self.here))

    def test_first_start_update_and_rollback(self):
        self.release("1.0.0")
        self.assertEqual(self.start(), "1.0.0")
        self.release("2.0.0")
        self.assertEqual(self.start(), "2.0.0")
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertTrue(serve.rollback(self.here))
        self.assertEqual(self.start(), "1.0.0")  # and it stays there
        self.assertEqual(self.start(), "1.0.0")
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertTrue(serve.rollback(self.here))
        self.assertEqual(self.start(), "2.0.0")

    def test_damaged_update_keeps_the_old_version(self):
        self.release("1.0.0")
        self.start()
        self.release("2.0.0", damage=True)
        self.assertEqual(self.start(), "1.0.0")
        (self.here / "app2.zip").write_bytes(b"cut off")
        self.assertEqual(self.start(), "1.0.0")
        self.assertFalse((self.here / "app.new").exists())

    def test_damaged_first_download_says_so(self):
        self.release("1.0.0", damage=True)
        with self.assertRaises(SystemExit):
            self.start()

    def test_nothing_to_go_back_to(self):
        self.release("1.0.0")
        self.start()
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertFalse(serve.rollback(self.here))

    def test_a_tested_version_becomes_the_real_one(self):
        self.release("1.0.0")
        self.start()
        live, self.here = self.here, self.here / "staging"
        self.here.mkdir()
        self.release("2.0.0")
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertFalse(serve.promote(live))  # it was never started, so nobody tried it
        self.assertEqual(self.start(), "2.0.0")
        self.here = live
        self.assertEqual(self.start(), "1.0.0")  # the test copy changes nothing here
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertTrue(serve.promote(live))
            self.assertEqual(self.start(), "2.0.0")
            self.assertTrue(serve.rollback(live))
        self.assertEqual(self.start(), "1.0.0")

    def test_errors_are_counted(self):
        (self.here / "logs").mkdir()
        lines = [{"time": "t1", "level": "error", "event": "page_error", "name": "TypeError", "at": "app.js:1"}, {"time": "t2", "level": "error", "event": "page_error", "name": "TypeError", "at": "app.js:1"}, {"level": "info", "event": "started"}]
        (self.here / "logs" / "server.log").write_text("\n".join(json.dumps(x) for x in lines) + "\nnot json\n")
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            serve.main(["--errors"], self.here)
        self.assertEqual(out.getvalue().strip(), "2 times, last t2: page_error TypeError app.js:1")

    def test_open_addresses_are_refused(self):
        for host in ["0.0.0.0", "8.8.8.8", "::", "somewhere"]:
            with self.assertRaises(SystemExit), contextlib.redirect_stderr(io.StringIO()):
                serve.main(["--host", host, "--no-browser"], self.here)


if __name__ == "__main__":
    unittest.main()
