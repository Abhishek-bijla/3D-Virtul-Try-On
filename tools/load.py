"""Load, stress and concurrency test of serve.py on this computer: python tools/load.py [seconds per step]

Starts its own server on a free port, so nothing that is in use is touched. Each visitor asks for the files of the start page again and again.
"""
import collections
import http.client
import pathlib
import random
import re
import subprocess
import sys
import threading
import time

ROOT = pathlib.Path(__file__).resolve().parent.parent
FILES = ["/", "/app.js", "/style.css", "/net.js", "/human.js", "/assets/body.json", "/version.json", "/thumbs/pack.bin", "/assets/body.bin"]


def visitor(port, until, out, fresh):
    c = None
    while time.monotonic() < until:
        began, path = time.perf_counter(), random.choice(FILES[:-2] if random.random() < 0.95 else FILES)
        try:
            c = c or http.client.HTTPConnection("127.0.0.1", port, timeout=20)
            c.request("GET", path)
            r = c.getresponse()
            size = len(r.read())
            out.append((r.status, (time.perf_counter() - began) * 1000, size))
            if r.status == 503:
                c.close(); c = None
                time.sleep(random.uniform(0.5, 1))  # as the page does
            elif fresh:
                c.close(); c = None
        except (OSError, http.client.HTTPException) as e:
            out.append((type(e).__name__, 0, 0))
            c = None
    if c:
        c.close()


def step(port, people, seconds, fresh=False):
    out, until = collections.deque(), time.monotonic() + seconds
    all_ = [threading.Thread(target=visitor, args=(port, until, out, fresh)) for _ in range(people)]
    for t in all_: t.start()
    for t in all_: t.join()
    good = sorted(ms for s, ms, _ in out if s == 200)
    kinds = collections.Counter(s for s, _, _ in out)
    at = lambda q: f"{good[min(len(good) - 1, int(len(good) * q))]:.1f}" if good else "-"
    print(f"{people:4} at once{' (new connection each time)' if fresh else '':28} {len(good) / seconds:7.0f} answers/s {sum(n for _, _, n in out) / seconds / 1e6:7.0f} MB/s   p50 {at(.5)} ms  p95 {at(.95)} ms  p99 {at(.99)} ms   {dict(kinds)}", flush=True)
    return kinds


def main(seconds):
    s = subprocess.Popen([sys.executable, str(ROOT / "serve.py"), "--no-browser", "--port", "0"], stdout=subprocess.PIPE, text=True)
    try:
        port = int(re.search(r":(\d+)", next(line for line in s.stdout if "running at" in line).split("localhost")[1])[1])
        bad = collections.Counter()
        for people in (1, 8, 32, 64):
            bad += step(port, people, seconds)
        step(port, 32, seconds, fresh=True)
        print("More visitors than places: the rest is asked to come back, and nobody fails.")
        bad += step(port, 200, seconds)
        after = step(port, 1, seconds)
        failed = {k: n for k, n in bad.items() if k not in (200, 503)}
        memory = pathlib.Path(f"/proc/{s.pid}/status")
        if memory.exists():
            print(re.search(r"VmHWM:\s*(.+)", memory.read_text())[0])
        print("FAILED" if failed or set(after) != {200} else "Passed", failed or "")
        return bool(failed)
    finally:
        s.terminate()
        s.wait(15)


if __name__ == "__main__":
    raise SystemExit(main(float(sys.argv[1]) if len(sys.argv) > 1 else 4))
