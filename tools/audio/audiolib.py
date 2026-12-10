"""Utilidades compartidas: E/S WAV, rutas y metadatos de los renders."""

from __future__ import annotations

import json
import wave
from pathlib import Path

import numpy as np

SAMPLE_RATE = 48_000
TOOLS_DIR = Path(__file__).resolve().parent
REPO_ROOT = TOOLS_DIR.parent.parent
OUT_DIR = TOOLS_DIR / "out"
DELIVERABLE_DIR = REPO_ROOT / "public" / "assets" / "audio" / "test"


def write_wav24(path: Path, audio: np.ndarray, sample_rate: int = SAMPLE_RATE) -> None:
    """Write float audio shaped (frames, channels) in [-1, 1] as 24-bit PCM WAV."""
    if audio.ndim == 1:
        audio = audio[:, None]
    if np.max(np.abs(audio)) > 1.0:
        raise ValueError(f"{path.name}: audio clips before writing")
    ints = np.round(audio * (2**23 - 1)).astype("<i4")
    raw = ints.view(np.uint8).reshape(-1, 4)[:, :3].tobytes()
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as wav:
        wav.setnchannels(audio.shape[1])
        wav.setsampwidth(3)
        wav.setframerate(sample_rate)
        wav.writeframes(raw)


def normalize_peak(audio: np.ndarray, peak_dbfs: float = -6.0) -> np.ndarray:
    """Scale to a fixed sample peak; final loudness is set later in mastering."""
    return audio * (10 ** (peak_dbfs / 20) / np.max(np.abs(audio)))


def write_meta(name: str, **meta: object) -> None:
    """Sidecar consumed by master/analyze (intended length, loop flag, target)."""
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    (OUT_DIR / f"{name}.json").write_text(json.dumps(meta, indent=2, sort_keys=True) + "\n")


def read_meta(name: str) -> dict:
    return json.loads((OUT_DIR / f"{name}.json").read_text())
