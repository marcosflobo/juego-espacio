"""Efecto de interfaz `ui-confirm` al estilo sfxr (onda de pulso + arpegio).

Onda de pulso de banda limitada (aditiva, sin aliasing), salto de arpegio de una
quinta ascendente, ligero vibrato y envolvente ataque/punch/caída. Mono, 48 kHz.
El sonido dura ~0,3 s; el archivo se completa con silencio hasta 0,4 s para que
la sonoridad integrada (bloques EBU R128 de 400 ms) sea medible.

Uso: uv run --project tools/audio python tools/audio/gen_sfx.py [--seed N]
"""

from __future__ import annotations

import argparse

import numpy as np

from audiolib import OUT_DIR, SAMPLE_RATE, normalize_peak, write_meta, write_wav24

NAME = "ui-confirm"
SOUND_SECONDS = 0.30
FILE_SECONDS = 0.40
DEFAULT_SEED = 7

BASE_HZ = 880.0  # A5
ARP_RATIO = 1.5  # perfect fifth -> E6
ARP_AT = 0.065
DUTY = 0.30
ATTACK, PUNCH, SUSTAIN = 0.004, 0.35, 0.05


def render(seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    n_sound = int(SOUND_SECONDS * SAMPLE_RATE)
    t = np.arange(n_sound) / SAMPLE_RATE
    vib_phase = rng.uniform(0, 2 * np.pi)
    freq = np.where(t < ARP_AT, BASE_HZ, BASE_HZ * ARP_RATIO)
    freq = freq * (1 + 0.004 * np.sin(2 * np.pi * 9 * t + vib_phase))
    phase = 2 * np.pi * np.cumsum(freq) / SAMPLE_RATE
    wave = np.zeros(n_sound)
    max_f = BASE_HZ * ARP_RATIO * 1.01
    h = 1
    while max_f * h < 16_000:
        amp = 2 / (h * np.pi) * np.sin(h * np.pi * DUTY)
        amp /= 1 + (h * max_f / 5000) ** 2  # soften the buzz
        wave += amp * np.sin(h * phase)
        h += 1

    decay = SOUND_SECONDS - ATTACK - SUSTAIN
    env = np.select(
        [t < ATTACK, t < ATTACK + SUSTAIN],
        [t / ATTACK * (1 + PUNCH), 1 + PUNCH * (1 - (t - ATTACK) / SUSTAIN)],
        np.clip(1 - (t - ATTACK - SUSTAIN) / decay, 0, 1) ** 2,
    )
    sound = wave * env
    out = np.zeros(int(FILE_SECONDS * SAMPLE_RATE))
    out[:n_sound] = sound
    out[:n_sound] *= np.minimum(1.0, (n_sound - np.arange(n_sound)) / 48)  # no end click
    return normalize_peak(out, -6.0)[:, None]


def build(seed: int = DEFAULT_SEED) -> None:
    audio = render(seed)
    write_wav24(OUT_DIR / f"{NAME}.wav", audio)
    write_meta(NAME, frames=len(audio), sample_rate=SAMPLE_RATE, channels=1, loop=False,
               kind="sfx", seed=seed)
    print(f"{NAME}: {len(audio)} frames ({FILE_SECONDS:.2f} s), seed {seed}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--seed", type=int, default=DEFAULT_SEED)
    build(parser.parse_args().seed)


if __name__ == "__main__":
    main()
