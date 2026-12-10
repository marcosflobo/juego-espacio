"""Bucle de música ambiental de prueba (Marte, tono tranquilo y misterioso).

Síntesis aditiva determinista: pads con armónicos que evolucionan, un dron grave,
un motivo de campanas FM y reverberación por convolución. Todo se renderiza en
un búfer circular de longitud exacta (8 compases a 60 BPM = 32 s): las colas de
las notas y de la reverberación que pasan del final se suman al principio, de
modo que el bucle es continuo sin clics.

Uso: uv run --project tools/audio python tools/audio/gen_ambient.py [--seed N]
"""

from __future__ import annotations

import argparse

import numpy as np

from audiolib import OUT_DIR, SAMPLE_RATE, normalize_peak, write_meta, write_wav24

NAME = "ambient-test"
BPM = 60
BEATS_PER_BAR = 4
BARS = 8
SECONDS_PER_BEAT = 60 / BPM
LOOP_SECONDS = BARS * BEATS_PER_BAR * SECONDS_PER_BEAT
N = int(round(LOOP_SECONDS * SAMPLE_RATE))
DEFAULT_SEED = 20261210

# Two bars per chord (MIDI notes), D Dorian colour.
CHORDS = [
    [50, 57, 60, 64, 65],  # Dm9
    [46, 53, 57, 62, 64],  # Bbmaj7(#11)
    [43, 50, 53, 57, 58],  # Gm9
    [45, 52, 55, 62, 64],  # A7sus4
]
# Bell motif: (beat, MIDI note, velocity).
MOTIF = [
    (0.0, 74, 0.9), (1.0, 77, 0.7), (2.0, 81, 0.8), (5.5, 79, 0.6),
    (8.5, 77, 0.7), (10.0, 74, 0.8), (12.0, 72, 0.6),
    (16.0, 74, 0.9), (17.0, 77, 0.7), (18.0, 79, 0.8), (21.5, 81, 0.6),
    (24.5, 79, 0.7), (26.0, 76, 0.7), (28.0, 74, 0.8),
]


def midi_hz(note: float) -> float:
    return 440.0 * 2 ** ((note - 69) / 12)


def loop_hz(freq: float) -> float:
    """Round a frequency to a whole number of cycles per loop (periodic signal)."""
    return round(freq * LOOP_SECONDS) / LOOP_SECONDS


def add_wrapped(buf: np.ndarray, start: int, sig: np.ndarray) -> None:
    """Mix sig (frames, 2) into the circular buffer starting at `start`."""
    start %= N
    first = min(len(sig), N - start)
    buf[start : start + first] += sig[:first]
    if first < len(sig):
        buf[: len(sig) - first] += sig[first:]


def pan(sig: np.ndarray, position: float) -> np.ndarray:
    angle = (position + 1) * np.pi / 4
    return np.stack([sig * np.cos(angle), sig * np.sin(angle)], axis=1)


def brightness(t_abs: np.ndarray) -> np.ndarray:
    """Slow timbre evolution, period = one loop so it stays seamless."""
    return 0.38 + 0.16 * np.sin(2 * np.pi * t_abs / LOOP_SECONDS - np.pi / 2)


def render_pads(buf: np.ndarray, rng: np.random.Generator) -> None:
    chord_len = 2 * BEATS_PER_BAR * SECONDS_PER_BEAT
    attack, release, overlap = 2.0, 3.0, 0.5
    for idx, chord in enumerate(CHORDS):
        start_s = idx * chord_len - overlap
        dur = chord_len + overlap + release
        n = int(dur * SAMPLE_RATE)
        t = np.arange(n) / SAMPLE_RATE
        t_abs = ((start_s * SAMPLE_RATE + np.arange(n)) % N) / SAMPLE_RATE
        env = np.minimum(1.0, t / attack)
        rel_start = chord_len + overlap
        env *= np.clip(1 - (t - rel_start) / release, 0, 1)
        env = env**2 * (3 - 2 * env)  # smoothstep
        breathe = 0.85 + 0.15 * np.sin(2 * np.pi * t_abs / (LOOP_SECONDS / 4))
        bright = brightness(t_abs)
        for note in chord:
            for _ in range(3):
                f0 = midi_hz(note) * 2 ** (rng.uniform(-7, 7) / 1200)
                voice = np.zeros(n)
                for h in range(1, 9):
                    if f0 * h > 9000:
                        break
                    phase = rng.uniform(0, 2 * np.pi)
                    voice += bright ** (h - 1) / h * np.sin(2 * np.pi * f0 * h * t + phase)
                gain = 0.05 * (1.0 if note >= 50 else 0.8)
                add_wrapped(buf, int(round(start_s * SAMPLE_RATE)),
                            pan(voice * env * breathe * gain, rng.uniform(-0.6, 0.6)))


def render_drone(buf: np.ndarray) -> None:
    t = np.arange(N) / SAMPLE_RATE
    swell = 0.75 + 0.25 * np.sin(2 * np.pi * t / (LOOP_SECONDS / 2))
    sig = np.zeros(N)
    for note, amp in ((38, 0.10), (45, 0.045), (50, 0.025)):
        f = loop_hz(midi_hz(note))
        sig += amp * (np.sin(2 * np.pi * f * t) + 0.25 * np.sin(2 * np.pi * 2 * f * t))
    buf += pan(sig * swell, 0.0)


def render_bells(buf: np.ndarray, rng: np.random.Generator) -> None:
    dur = 6.0
    n = int(dur * SAMPLE_RATE)
    t = np.arange(n) / SAMPLE_RATE
    for beat, note, vel in MOTIF:
        fc = midi_hz(note)
        index = 2.2 * np.exp(-t / 0.7)
        mod = np.sin(2 * np.pi * fc * 1.4 * t)
        tone = np.sin(2 * np.pi * fc * t + index * mod)
        tone += 0.18 * np.sin(2 * np.pi * fc * 2.76 * t) * np.exp(-t / 0.9)
        env = np.minimum(1.0, t / 0.006) * np.exp(-t / 1.6)
        jitter = rng.uniform(-0.01, 0.01)
        gain = 0.09 * vel * rng.uniform(0.92, 1.0)
        start = int(round((beat * SECONDS_PER_BEAT + jitter) * SAMPLE_RATE))
        add_wrapped(buf, start, pan(tone * env * gain, rng.uniform(-0.5, 0.5)))


def circular_reverb(dry: np.ndarray, rng: np.random.Generator,
                    rt60: float = 4.5, predelay: float = 0.03) -> np.ndarray:
    """Convolve circularly with a seeded decaying-noise impulse response."""
    tau = rt60 / np.log(1000)
    ir_len = int(rt60 * SAMPLE_RATE)
    t = np.arange(ir_len) / SAMPLE_RATE
    freqs = np.fft.rfftfreq(N, 1 / SAMPLE_RATE)
    damping = 1 / np.sqrt(1 + (freqs / 2500) ** 2)
    out = np.empty_like(dry)
    for ch in range(2):
        ir = np.zeros(N)
        pd = int(predelay * SAMPLE_RATE)
        ir[pd : pd + ir_len] = rng.standard_normal(ir_len) * np.exp(-t / tau)
        ir /= np.sqrt(np.sum(ir**2))
        spec = np.fft.rfft(dry[:, ch]) * np.fft.rfft(ir) * damping
        out[:, ch] = np.fft.irfft(spec, n=N)
    return out


def render(seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    pads = np.zeros((N, 2))
    bells = np.zeros((N, 2))
    drone = np.zeros((N, 2))
    render_pads(pads, rng)
    render_bells(bells, rng)
    render_drone(drone)
    mix = 0.8 * pads + 0.55 * bells + drone
    wet = circular_reverb(0.6 * pads + 1.0 * bells, rng)
    mix += 0.9 * wet
    mix -= mix.mean(axis=0)
    return normalize_peak(mix, -6.0)


def build(seed: int = DEFAULT_SEED) -> None:
    audio = render(seed)
    write_wav24(OUT_DIR / f"{NAME}.wav", audio)
    write_meta(NAME, frames=N, sample_rate=SAMPLE_RATE, channels=2, loop=True,
               kind="music", seed=seed, bpm=BPM, bars=BARS)
    print(f"{NAME}: {N} frames ({LOOP_SECONDS:.1f} s, {BARS} bars @ {BPM} BPM), seed {seed}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--seed", type=int, default=DEFAULT_SEED)
    build(parser.parse_args().seed)


if __name__ == "__main__":
    main()
