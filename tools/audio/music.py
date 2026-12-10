"""Data-driven, deterministic planetary music renderer."""
from __future__ import annotations
from dataclasses import dataclass
import numpy as np
from audiolib import OUT_DIR, SAMPLE_RATE, normalize_peak, write_meta, write_wav24

@dataclass(frozen=True)
class TrackSpec:
    planet: str
    tempo: int
    mode: tuple[int, ...]
    root: int
    timbre_mix: tuple[tuple[str, float], ...]
    density: float
    seed: int
    register: int = 0  # semitone transposition for the full voicing
    lead_pattern: str = "random"
    seam_fade_seconds: float = 0.03
    bars: int = 16
    beats_per_bar: int = 4
    @property
    def seconds(self) -> float:
        return self.bars * self.beats_per_bar * 60 / self.tempo

# Eight distinct identities rendered by the same data-driven synthesizer.
TRACKS: dict[str, TrackSpec] = {
    # Distinct tempo, scale, register, timbre and event density per planetary identity.
    "mercury": TrackSpec("mercury", 80, (0,2,4,7,9), 64, (("glass",.72),("sine",.28)), .16, 1101, register=12),
    "venus": TrackSpec("venus", 60, (0,1,3,5,7,8,10), 43, (("reed",.70),("sine",.30)), .26, 1102, register=-5),
    "earth": TrackSpec("earth", 72, (0,2,4,7,9), 53, (("plucked",.60),("sine",.40)), .34, 1103),
    "mars": TrackSpec("mars", 75, (0,2,3,7,9), 45, (("glass",.68),("sine",.32)), .13, 1104),
    "jupiter": TrackSpec("jupiter", 60, (0,2,3,5,7,8,10), 41, (("reed",.58),("sine",.42)), .24, 1105, register=-2),
    "saturn": TrackSpec("saturn", 80, (0,2,4,7,9), 55, (("glass",.72),("plucked",.28)), .38, 1106, register=12, lead_pattern="arpeggio"),
    "uranus": TrackSpec("uranus", 68, (0,1,4,6,7,10), 48, (("sine",.62),("glass",.38)), .18, 1107, register=5, lead_pattern="tilted"),
    "neptune": TrackSpec("neptune", 64, (0,3,5,7,10), 39, (("sine",.56),("reed",.44)), .12, 1108, register=-2, seam_fade_seconds=0.08),
}

def midi_hz(note: float) -> float:
    return 440.0 * 2 ** ((note - 69) / 12)

def _pan(signal: np.ndarray, pos: float) -> np.ndarray:
    theta = (pos + 1) * np.pi / 4
    return np.column_stack((signal * np.cos(theta), signal * np.sin(theta)))

def _mix_wrapped(buf: np.ndarray, start: int, signal: np.ndarray) -> None:
    start %= len(buf)
    first = min(len(signal), len(buf) - start)
    buf[start:start + first] += signal[:first]
    if first < len(signal): buf[:len(signal)-first] += signal[first:]

def _partials(t: np.ndarray, freq: float, timbre: str) -> np.ndarray:
    phase = 2 * np.pi * freq * t
    if timbre == "glass": return (np.sin(phase)+.28*np.sin(phase*2.71)+.10*np.sin(phase*4.13))/1.25
    if timbre == "reed": return np.sin(phase)+.25*np.sin(phase*2)+.08*np.sin(phase*3)
    if timbre == "plucked": return np.sin(phase)+.32*np.sin(phase*2)+.16*np.sin(phase*3)
    return np.sin(phase)

def _circular_reverb(dry: np.ndarray, seed: int, seconds: float = 2.4) -> np.ndarray:
    rng = np.random.default_rng(seed ^ 0x5EED)
    n = len(dry); ir_n = int(seconds*SAMPLE_RATE); t = np.arange(ir_n)/SAMPLE_RATE
    decay = np.exp(-t/(seconds/6.4)); out = np.zeros_like(dry)
    for channel in range(2):
        ir = np.zeros(n); start = int(.025*SAMPLE_RATE)
        ir[start:start+ir_n] = rng.standard_normal(ir_n)*decay
        ir /= max(np.sqrt(np.sum(ir*ir)), 1e-12)
        out[:,channel] = np.fft.irfft(np.fft.rfft(dry[:,channel])*np.fft.rfft(ir), n=n)
    return out

def render_track(spec: TrackSpec) -> np.ndarray:
    rng = np.random.default_rng(spec.seed)
    frames = round(spec.seconds*SAMPLE_RATE); loop_s = frames/SAMPLE_RATE
    beat_frames = round(SAMPLE_RATE*60/spec.tempo); t = np.arange(frames)/SAMPLE_RATE
    mix = np.zeros((frames,2), dtype=np.float64)
    # Musical sub-root: no environmental or recorded planetary sound.
    base_hz = round(midi_hz(spec.root+spec.register-12)*loop_s)/loop_s
    mix += _pan(.075*(np.sin(2*np.pi*base_hz*t)+.12*np.sin(4*np.pi*base_hz*t)), 0)
    chord_degrees = (0,3,4,1); chord_bars = max(1,spec.bars//4); weights = dict(spec.timbre_mix)
    for chord_index, degree in enumerate(chord_degrees):
        bar = chord_index*chord_bars; start_frame = bar*spec.beats_per_bar*beat_frames
        duration = chord_bars*spec.beats_per_bar*beat_frames; n = duration+int(.7*SAMPLE_RATE)
        local_t = np.arange(n)/SAMPLE_RATE
        env = np.minimum(1,local_t/2.2)*np.clip((duration/SAMPLE_RATE+.7-local_t)/.7,0,1)
        env = env*env*(3-2*env); chord = np.zeros(n)
        for interval in (degree,degree+2,degree+4):
            note = spec.root+spec.register+spec.mode[interval%len(spec.mode)]+12*(interval//len(spec.mode))
            for timbre,weight in weights.items(): chord += weight*_partials(local_t,midi_hz(note),timbre)/3
        _mix_wrapped(mix,start_frame,_pan(chord*env*.115,-.22 if chord_index%2 else .22))
    subdivisions = spec.bars*spec.beats_per_bar*2
    for step in range(subdivisions):
        if rng.random()>spec.density: continue
        start = step*beat_frames//2
        if spec.lead_pattern == "arpeggio":
            note_index = (0,2,4,2)[(step//2)%4] % len(spec.mode)
        else:
            note_index = int(rng.integers(0,len(spec.mode)))
        if spec.lead_pattern == "tilted" and step%2:
            start += beat_frames//4
        note = spec.root+spec.register+12+spec.mode[note_index]
        if rng.random()<.22: note += 12
        duration = .85 if rng.random()<.7 else 1.25; n = int(duration*SAMPLE_RATE)
        local_t = np.arange(n)/SAMPLE_RATE; env = np.minimum(1,local_t/.012)*np.exp(-local_t/(duration*.42))
        freq = midi_hz(note)
        tone = sum(weight*_partials(local_t,freq,timbre) for timbre,weight in weights.items())
        tone += .13*np.sin(2*np.pi*freq*2.01*local_t)*np.exp(-local_t/.35)
        _mix_wrapped(mix,start,_pan(tone*env*rng.uniform(.10,.16),rng.uniform(-.72,.72)))
    mix += .34*_circular_reverb(mix.copy(),spec.seed)
    mix -= mix.mean(axis=0)
    # Tiny symmetric edge taper keeps codec ringing below the loop-seam threshold.
    fade_frames = int(spec.seam_fade_seconds*SAMPLE_RATE)
    fade = np.sin(np.linspace(0,np.pi/2,fade_frames))
    mix[:fade_frames] *= fade[:,None]
    mix[-fade_frames:] *= fade[::-1,None]
    return normalize_peak(mix,-8.0)

def build_track(planet: str) -> str:
    spec = TRACKS[planet]; name = f"music-{planet}"; audio = render_track(spec)
    write_wav24(OUT_DIR/f"{name}.wav",audio)
    write_meta(name,frames=len(audio),sample_rate=SAMPLE_RATE,channels=2,loop=True,kind="music",
               seed=spec.seed,bpm=spec.tempo,bars=spec.bars,planet=planet,
               output=f"assets/audio/{planet}/music.ogg")
    print(f"{name}: {len(audio)} frames ({len(audio)/SAMPLE_RATE:.3f}s, {spec.bars} bars @ {spec.tempo} BPM), seed {spec.seed}")
    return name
