# Running 3D Twin

3D Twin is a set of files that runs in the visitor's browser. There is no database, no account and no secret, so there is nothing to configure before the first start.

## On a computer

`python serve.py` starts it at http://localhost:8790. It needs Python 3.9 or newer and no packages.

| Command | What it does |
|---|---|
| `serve.py --host 192.168.1.5 --port 8791 --no-browser` | lets phones on the same Wi-Fi in. Addresses outside a private network are refused |
| `serve.py --staging` | runs the zip files in the folder `staging` at port 8890, with its own saved twins and a red mark |
| `serve.py --promote` | makes that tested version the real one |
| `serve.py --rollback` | goes back to the version before the last update. Run it again to undo that |
| `serve.py --errors` | lists what went wrong, the most frequent first |

`/healthz` tells how the server is doing (answers, errors, p50 and p95 time to the first byte, connections turned away). `/readyz` answers 503 and names the files if some are missing. The log is `logs/server.log`, one JSON object a line, at most 4 MB, without addresses, names or photos.

## Making a new version

1. Raise the number in `version.json`.
2. `npm ci`, `npx playwright install chromium`, `npm test`.
3. `python tools/release.py` makes the folder `release` with the zip files (each under 25 MB) and the starters.
4. Copy the zip files into `staging` next to `serve.py`, start `test-copy.bat`, and look at it.
5. `serve.py --promote`. An update is unpacked beside the old version, every file is compared with its SHA-256 sum, and only then the folders change places. If anything is wrong, the old version stays.

## On the internet

Needs a web host with HTTPS. Without it browsers do not give the camera to the page.

1. `node tools/build.mjs` makes `dist/`: everything in a folder named after the version, with Brotli and gzip copies. No file is larger than 25 MB.
2. **Cloudflare Pages or Netlify**: upload `dist/`. The file `_headers` sets the security headers and the caching.
   **Own server**: `DOMAIN=your.address DIST=/path/to/dist caddy run --config docs/Caddyfile`. Caddy gets the certificate and sends http visitors to https by itself.
3. Files under `/v1.1.0/` may be kept for a year. `index.html` is asked for each time, so a new version is seen at once.
4. **Going back**: put the older `index.html` in place again. Keep the version folder that it names.

A web host serves these files to any number of visitors, and all the computing happens on their own devices. That is why there is no scaling to set up.

## Watching it

`python tools/monitor.py https://your.address --run "program"` asks every minute and starts the program with a message after three failures in a row, and again when it works. For GitHub, set the repository variable `APP_URL`: `.github/workflows/uptime.yml` then asks every 15 minutes, and GitHub mails the owner when it fails.

## Switches

`flags.json` turns parts on and off without a new version: `backups`, `lightMode`, `errorReports`. For one visit: `?flags=lightMode:off`.

## Limits

- serve.py answers 64 connections at a time and asks the rest to come back after a second. It is made for one household, not for the internet.
- Saved twins live in one browser. Clearing the browser's data deletes them, so make a backup file (Looks > Backups).
- Tests: `npm test` (server, loading, backup, access, whole app), `node --test tests/build.test.mjs` (web host), `npm run load` (load and stress).
