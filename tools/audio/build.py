"""Punto de entrada único: genera, masteriza, codifica y analiza todo el audio de prueba.

Uso: uv run --project tools/audio python tools/audio/build.py [--keep]
  --keep  no borra tools/audio/out/ antes de empezar (por defecto, build desde cero).
"""

from __future__ import annotations

import argparse
import hashlib
import shutil
import sys

import analyze
import gen_ambient
import gen_sfx
import master
from audiolib import OUT_DIR


def sha256(path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--keep", action="store_true")
    args = parser.parse_args()
    if not args.keep and OUT_DIR.exists():
        shutil.rmtree(OUT_DIR)

    print("== generate")
    gen_ambient.build()
    gen_sfx.build()

    print("== master + encode")
    for name in (gen_ambient.NAME, gen_sfx.NAME):
        master.master(name)

    print("== hashes (sha256)")
    for wav in sorted(OUT_DIR.glob("*.wav")):
        print(f"  {sha256(wav)}  {wav.name}")

    print("== analyze")
    return analyze.main()


if __name__ == "__main__":
    sys.exit(main())
