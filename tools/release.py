"""Packs a version for Windows users: python tools/release.py [folder]

Makes app1.zip, app2.zip ... (each under 25 MB) with files.json, the list that serve.py checks every file against,
and copies serve.py, the .bat files and the guides next to them.
"""
import hashlib
import json
import pathlib
import shutil
import sys
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
FOLDERS, LIMIT = ("assets", "thumbs", "vendor"), 23 << 20
PLAIN = {".js", ".css", ".html", ".json", ".md"}
OUTSIDE = {"package.json", "package-lock.json"}
BESIDE = ("serve.py", "start.bat", "rollback.bat", "test-copy.bat", "phone.bat", "README.md", "CREDITS.md")


def files():
    yield from (p for p in sorted(ROOT.iterdir()) if p.is_file() and p.suffix in PLAIN and p.name not in OUTSIDE | {"files.json"})
    for folder in FOLDERS:
        yield from (p for p in sorted((ROOT / folder).rglob("*")) if p.is_file() and p.suffix not in (".br", ".gz"))


def main(out):
    out.mkdir(parents=True, exist_ok=True)
    if any(out.iterdir()):
        raise SystemExit(f"{out} is not empty. Choose an empty folder.")
    sums, packs = {}, []

    def add(name, data):
        info = zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0))  # the same files always give the same zip
        info.compress_type = zipfile.ZIP_DEFLATED
        if not packs or packs[-1].fp.tell() + len(data) > LIMIT:
            packs.append(zipfile.ZipFile(out / f"app{len(packs) + 1}.zip", "w", compresslevel=9))
        packs[-1].writestr(info, data)

    for path in sorted(files(), key=lambda p: -p.stat().st_size):
        data, name = path.read_bytes(), path.relative_to(ROOT).as_posix()
        sums[name] = hashlib.sha256(data).hexdigest()
        add(name, data)
    add("files.json", json.dumps(sums, indent=0, sort_keys=True).encode())
    for pack in packs:
        pack.close()
    for name in BESIDE:
        shutil.copyfile(ROOT / name, out / name)
    version = json.loads((ROOT / "version.json").read_text("utf-8"))["version"]
    print(f"Version {version}: {len(sums)} files in {len(packs)} zip files, " + ", ".join(f"{p.stat().st_size / 1e6:.1f} MB" for p in sorted(out.glob("app*.zip"))))


if __name__ == "__main__":
    main(pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / "release"))
