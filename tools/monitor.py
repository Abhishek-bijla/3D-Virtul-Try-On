"""Watches a running 3D Twin and tells you when it stops working and when it works again.

python tools/monitor.py http://localhost:8790                      asks every minute, and prints changes
python tools/monitor.py https://your.address --run "C:\\alert.bat"   also runs a program, with the message as its last argument
python tools/monitor.py https://your.address --once                 asks up to three times and ends with 1 if it is down (for schedulers)

Works for serve.py (/readyz) and for a plain web host (the page itself and one large file of it).
"""
import argparse
import json
import random
import re
import shlex
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request


def ask(url, method="GET"):
    request = urllib.request.Request(url, method=method, headers={"User-Agent": "3d-twin-monitor"})
    with urllib.request.urlopen(request, timeout=15) as r:
        return r.read(1 << 20).decode("utf-8", "replace")


def problem(base):
    """None if everything works, or what is wrong in one line."""
    try:
        try:
            state = json.loads(ask(base + "/readyz"))
            return None if state["status"] == "ready" else f"files are missing: {', '.join(state['missing'][:3])}"
        except urllib.error.HTTPError as e:
            if e.code == 503:
                return f"not ready: {e.read(500).decode('utf-8', 'replace')}"
            if e.code != 404:
                raise
        except ValueError:
            pass  # a web host that answers every address with a page
        page = ask(base + "/")
        if "<title>3D Twin</title>" not in page:
            return "the page is not 3D Twin"
        home = re.search(r'<base href="([^"]+)">', page)
        ask(urllib.parse.urljoin(base + "/", (home[1] if home else "") + "assets/body.bin"), "HEAD")
        return None
    except (OSError, ValueError, KeyError) as e:
        return f"{type(e).__name__}: {e}"


def tell(text, run):
    print(time.strftime("%Y-%m-%d %H:%M:%S"), text, flush=True)
    if run:
        subprocess.run([*run, text], timeout=60, check=False)


def main():
    o = argparse.ArgumentParser(description="Watches a running 3D Twin.")
    o.add_argument("url")
    o.add_argument("--every", type=float, default=60, help="seconds between two questions")
    o.add_argument("--after", type=int, default=3, help="failures in a row before the alarm")
    o.add_argument("--run", type=lambda x: shlex.split(x, posix=sys.platform != "win32"), help="program to start with each message")
    o.add_argument("--once", action="store_true")
    o = o.parse_args()
    base = o.url.rstrip("/")
    if not base.startswith(("http://", "https://")):
        raise SystemExit("The address has to start with http:// or https://")
    failed, down = 0, False
    while True:
        wrong = problem(base)
        failed = failed + 1 if wrong else 0
        if failed >= o.after and not down:
            down = True
            tell(f"3D Twin is DOWN ({wrong})", o.run)
        elif not wrong and down:
            down = False
            tell("3D Twin works again", o.run)
        if o.once and (not wrong or down):
            if not wrong:
                print("3D Twin works")
            raise SystemExit(1 if down else 0)
        time.sleep(min(o.every, 5 if o.once else o.every) * random.uniform(0.9, 1.1))


if __name__ == "__main__":
    main()
