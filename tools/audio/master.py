"""Masterización: normalización de sonoridad en dos pasadas y codificación OGG Vorbis.

Pasada 1: `loudnorm` de ffmpeg mide sonoridad integrada (LUFS) y pico real (dBTP).
Pasada 2: se aplica la ganancia lineal estática equivalente a `loudnorm linear=true`
(objetivo - medido) con el filtro `volume`. Así se evita el modo dinámico de
`loudnorm` (cambios de ganancia en el tiempo que romperían el bucle) y su
remuestreo interno a 192 kHz (efectos de borde en el punto de bucle). Si la
ganancia superase el techo de pico real, se reduce y se informa.

Después se codifica con `oggenc -q 4` (libvorbis de referencia) con número de
serie fijo, para que el OGG también sea reproducible.
"""

from __future__ import annotations

import json
import re
import subprocess
from pathlib import Path

from audiolib import OUT_DIR, REPO_ROOT, SAMPLE_RATE, read_meta

TARGETS_LUFS = {"music": -18.0, "sfx": -16.0}
TRUE_PEAK_CEILING = -1.5  # dBTP before encoding; leaves margin for the -1 dBTP spec after Vorbis
OGG_QUALITY = "4"
OGG_SERIAL = "1"


def run(cmd: list[str]) -> str:
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"{' '.join(cmd)}\n{proc.stderr}")
    return proc.stderr + proc.stdout


def measure(path: Path, target: float) -> dict:
    log = run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af",
               f"loudnorm=I={target}:TP=-1:LRA=11:print_format=json", "-f", "null", "-"])
    blob = re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", log, re.S)
    if not blob:
        raise RuntimeError(f"loudnorm produced no measurement for {path}")
    return {k: float(v) if k != "normalization_type" else v for k, v in json.loads(blob.group(0)).items()}


def master(name: str) -> dict:
    meta = read_meta(name)
    target = TARGETS_LUFS[meta["kind"]]
    src = OUT_DIR / f"{name}.wav"
    mastered = OUT_DIR / f"{name}.master.wav"
    output = meta.get("output", f"assets/audio/test/{name}.ogg")
    ogg = REPO_ROOT / "public" / output

    m = measure(src, target)
    gain = target - m["input_i"]
    limited = False
    if m["input_tp"] + gain > TRUE_PEAK_CEILING:
        gain = TRUE_PEAK_CEILING - m["input_tp"]
        limited = True

    run(["ffmpeg", "-hide_banner", "-nostats", "-y", "-i", str(src),
         "-af", f"volume={gain:.4f}dB:precision=double", "-ar", str(SAMPLE_RATE),
         "-c:a", "pcm_s24le", "-bitexact", "-map_metadata", "-1", str(mastered)])

    ogg.parent.mkdir(parents=True, exist_ok=True)
    run(["oggenc", "-Q", "-q", OGG_QUALITY, "-s", OGG_SERIAL, "-o", str(ogg), str(mastered)])

    info = {"name": name, "target_lufs": target, "measured_lufs": m["input_i"],
            "measured_tp": m["input_tp"], "gain_db": round(gain, 4), "tp_limited": limited,
            "ogg": str(ogg)}
    print(f"{name}: {m['input_i']:.2f} LUFS -> target {target} LUFS, gain {gain:+.2f} dB"
          f"{' (limited by true-peak ceiling)' if limited else ''} -> {ogg.name}")
    return info


def main() -> None:
    for meta_file in sorted(OUT_DIR.glob("*.json")):
        if meta_file.name == "report.json":
            continue
        master(meta_file.stem)


if __name__ == "__main__":
    main()
