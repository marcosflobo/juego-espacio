"""Análisis de los OGG entregables: formato, sonoridad, pico real, longitud y costura del bucle.

Métrica de costura: se decodifica el OGG a PCM con ffmpeg y se compara el salto
absoluto en el punto de vuelta (última muestra -> primera) con el percentil 99 de
los saltos entre muestras consecutivas del propio archivo. PASS si salto <= p99.
También se comprueba que la longitud decodificada coincide con la prevista
(Vorbis podría añadir o recortar muestras): con oggdec (libvorbisfile, respeta la
posición de gránulo final) debe ser exacta; con ffmpeg debe ser exacta en los
bucles, y en one-shots se tolera un recorte final máximo de 128 muestras solo si la cola
omitida es silencio digital en la referencia masterizada.

Uso: uv run --project tools/audio python tools/audio/analyze.py
Sale con código 1 si alguna comprobación falla.
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

import numpy as np

from audiolib import OUT_DIR, REPO_ROOT, read_meta

NAMES = ("music-mercury", "music-venus", "music-earth", "music-mars", "music-jupiter", "music-saturn", "music-uranus", "music-neptune", "sfx-ui-confirm", "sfx-ui-back", "sfx-answer-correct", "sfx-answer-wrong", "sfx-npc-greet", "sfx-game-end")
TARGETS_LUFS = {"music": -18.0, "sfx": -16.0}
LUFS_TOLERANCE = 0.5
TRUE_PEAK_MAX = -1.0
SIZE_BUDGET = {"music": 1_500_000, "sfx": 50_000}


def ffprobe(path: Path) -> dict:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries",
         "stream=codec_name,sample_rate,channels:format=duration", "-of", "json", str(path)],
        capture_output=True, text=True, check=True).stdout
    data = json.loads(out)
    stream = data["streams"][0]
    return {"codec": stream["codec_name"], "sample_rate": int(stream["sample_rate"]),
            "channels": int(stream["channels"]), "duration_s": float(data["format"]["duration"])}


def ebur128(path: Path) -> tuple[float, float]:
    log = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af", "ebur128=peak=true",
         "-f", "null", "-"], capture_output=True, text=True, check=True).stderr
    summary = log[log.rfind("Summary:"):]
    lufs = float(re.search(r"I:\s+(-?[\d.]+|-inf) LUFS", summary).group(1))
    peak = float(re.search(r"Peak:\s+(-?[\d.]+|-inf) dBFS", summary).group(1))
    return lufs, peak


def decode(path: Path, channels: int) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-hide_banner", "-v", "error", "-i", str(path),
                          "-f", "f32le", "-acodec", "pcm_f32le", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype="<f4").reshape(-1, channels).astype(np.float64)


def reference_frames(path: Path, channels: int) -> int:
    """Frame count from libvorbisfile (oggdec), which honours the final granule position."""
    raw = subprocess.run(["oggdec", "-Q", "-R", "-b", "16", "-o", "-", str(path)],
                         capture_output=True, check=True).stdout
    return len(raw) // (2 * channels)


def seam_metric(pcm: np.ndarray) -> dict:
    jumps = np.abs(np.diff(pcm, axis=0))
    p99 = float(np.percentile(jumps, 99))
    seam = float(np.max(np.abs(pcm[0] - pcm[-1])))
    return {"seam_jump": seam, "p99_jump": p99, "ratio": seam / p99 if p99 else float("inf"),
            "pass": seam <= p99}


def ffmpeg_length_ok(pcm: np.ndarray, meta: dict, name: str) -> bool:
    expected = meta["frames"]
    if len(pcm) == expected:
        return True
    if meta["loop"] or abs(len(pcm)-expected) > 128:
        return False
    # ffmpeg may trim a final Vorbis block on a one-shot; permit it only when
    # the omitted reference-WAV tail is digital silence. oggdec remains exact.
    if len(pcm) < expected:
        mastered = decode(OUT_DIR/f"{name}.master.wav", meta["channels"])
        return len(mastered) == expected and float(np.max(np.abs(mastered[len(pcm):]))) == 0.0
    return float(np.max(np.abs(pcm[expected:]))) == 0.0


def analyze(name: str) -> dict:
    meta = read_meta(name)
    ogg = REPO_ROOT / "public" / meta["output"]
    info = ffprobe(ogg)
    lufs, tp = ebur128(ogg)
    pcm = decode(ogg, info["channels"])
    ref_frames = reference_frames(ogg, info["channels"])
    size = ogg.stat().st_size
    target = TARGETS_LUFS[meta["kind"]]
    checks = {
        "codec_vorbis": info["codec"] == "vorbis",
        "sample_rate_48k": info["sample_rate"] == 48_000,
        "channels": info["channels"] == meta["channels"],
        "reference_length_exact": ref_frames == meta["frames"],
        # Loops must also decode exactly with ffmpeg (Chromium's decoder); for one-shots
        # a short-file tail trim is tolerated only if the omitted tail is digital silence.
        "ffmpeg_length_ok": ffmpeg_length_ok(pcm, meta, name),
        "lufs_on_target": abs(lufs - target) <= LUFS_TOLERANCE,
        "true_peak": tp <= TRUE_PEAK_MAX,
        "size_budget": size <= SIZE_BUDGET[meta["kind"]],
    }
    result = {"name": name, "file": str(ogg.relative_to(REPO_ROOT)), **info,
              "intended_frames": meta["frames"], "decoded_frames_ffmpeg": len(pcm),
              "decoded_frames_oggdec": ref_frames,
              "integrated_lufs": lufs, "target_lufs": target, "true_peak_dbtp": tp,
              "size_bytes": size}
    if meta["loop"]:
        result["seam"] = seam_metric(pcm)
        master = decode(OUT_DIR / f"{name}.master.wav", meta["channels"])
        result["seam_master_wav"] = seam_metric(master)
        checks["loop_seam"] = result["seam"]["pass"]
    result["checks"] = checks
    result["pass"] = all(checks.values())
    return result


def print_result(r: dict) -> None:
    print(f"\n== {r['name']} ({r['file']}) -> {'PASS' if r['pass'] else 'FAIL'}")
    print(f"  {r['codec']}, {r['sample_rate']} Hz, {r['channels']} ch, {r['duration_s']:.3f} s,"
          f" {r['size_bytes'] / 1024:.1f} KiB")
    print(f"  frames: intended {r['intended_frames']}, oggdec {r['decoded_frames_oggdec']},"
          f" ffmpeg {r['decoded_frames_ffmpeg']}")
    print(f"  loudness: {r['integrated_lufs']:.1f} LUFS (target {r['target_lufs']}),"
          f" true peak {r['true_peak_dbtp']:.1f} dBTP")
    for key in ("seam_master_wav", "seam"):
        if key in r:
            s = r[key]
            print(f"  {key}: jump {s['seam_jump']:.6f} vs p99 {s['p99_jump']:.6f}"
                  f" (ratio {s['ratio']:.3f}) -> {'PASS' if s['pass'] else 'FAIL'}")
    failed = [k for k, ok in r["checks"].items() if not ok]
    if failed:
        print(f"  failed checks: {', '.join(failed)}")


def main() -> int:
    results = [analyze(name) for name in NAMES]
    for r in results:
        print_result(r)
    (OUT_DIR / "report.json").write_text(json.dumps(results, indent=2) + "\n")
    return 0 if all(r["pass"] for r in results) else 1


if __name__ == "__main__":
    sys.exit(main())
