"""Serves this folder on your own computer only, and opens it in the browser."""
import functools
import pathlib
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class Handler(SimpleHTTPRequestHandler):
    # Windows can report .js files as plain text, which browsers refuse to run.
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
        ".json": "application/json", ".wasm": "application/wasm", ".webp": "image/webp", ".md": "text/plain; charset=utf-8",
    }

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *args):
        pass


class Server(ThreadingHTTPServer):
    # On Windows, reuse would let two programs share a port. Fail instead, and try the next one.
    allow_reuse_address = False


folder = pathlib.Path(__file__).resolve().parent
handler = functools.partial(Handler, directory=str(folder))
for port in range(8790, 8810):
    try:
        server = Server(("127.0.0.1", port), handler)
        break
    except OSError:
        continue
else:
    raise SystemExit("No free port was found. Restart the computer and try again.")

url = f"http://localhost:{port}"
print(f"3D Twin is running at {url}. Close this window to stop it.", flush=True)
webbrowser.open(url)
server.serve_forever()
