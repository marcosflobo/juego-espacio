"""Punto de entrada único: genera, masteriza, codifica y analiza los recursos de audio de producción.

Uso: uv run --project tools/audio python tools/audio/build.py [--keep]
  --keep  no borra tools/audio/out/ antes de empezar (por defecto, build desde cero).
"""

from __future__ import annotations

import argparse
import hashlib
import shutil
import sys

import analyze
import gen_sfx
import master
import music
from audiolib import OUT_DIR, REPO_ROOT, read_meta


def sha256(path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--keep", action="store_true")
    args = parser.parse_args()
    if not args.keep and OUT_DIR.exists():
        shutil.rmtree(OUT_DIR)

    print("== generate")
    names = [*(music.build_track(planet) for planet in music.TRACKS), *gen_sfx.build_all()]

    print("== master + encode")
    for name in names:
        master.master(name)

    print("== hashes (sha256)")
    files = sorted(OUT_DIR.glob("*.wav"))
    files += [REPO_ROOT / "public" / read_meta(name)["output"] for name in names]
    for path in files:
        print(f"  {sha256(path)}  {path.relative_to(REPO_ROOT)}")

    print("== analyze")
    return analyze.main()


if __name__ == "__main__":
    sys.exit(main())
