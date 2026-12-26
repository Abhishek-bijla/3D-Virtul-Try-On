"""Stores the decimal numbers of the wearable things with 16 bits instead of 32: the files shrink by about a third and nothing visible changes.

pack_small.py <assets folder>   rewrites clothes, items and hair (.json and .bin) in place. Running it again changes nothing.
An array becomes ["q16", start, length, lowest, step]; human.js turns it back into decimals when a piece is first worn.
"""
import json
import pathlib
import sys

import numpy as np

SIZES = {"f32": np.float32, "u32": np.uint32, "u16": np.uint16, "i16": np.int16, "u8": np.uint8}
SMALLER = ("bary", "offset", "uv", "uv1")

folder = pathlib.Path(sys.argv[1])
for stem in ("clothes", "items", "hair"):
    info, old = json.loads((folder / f"{stem}.json").read_text("utf-8")), (folder / f"{stem}.bin").read_bytes()
    new, worst = bytearray(), {}
    for name, (kind, start, length, *more) in info["arrays"].items():
        a = np.frombuffer(old, SIZES.get(kind, np.uint16), length, start)
        what = name.rsplit(".", 1)[-1]
        if kind == "f32" and what in SMALLER and length:
            low = float(a.min())
            step = (float(a.max()) - low) / 65535 or 1.0
            q = np.round((a.astype(np.float64) - low) / step).astype(np.uint16)
            worst[what] = max(worst.get(what, 0), float(np.abs(q * step + low - a).max()))
            a, kind, more = q, "q16", [low, step]
        new.extend(b"\0" * (-len(new) % 4))
        info["arrays"][name] = [kind, len(new), length, *more]
        new.extend(a.tobytes())
    (folder / f"{stem}.json").write_text(json.dumps(info, separators=(",", ":")), "utf-8")
    (folder / f"{stem}.bin").write_bytes(new)
    print(stem, len(old), "->", len(new), "largest error", {k: f"{v:.1e}" for k, v in worst.items()})
