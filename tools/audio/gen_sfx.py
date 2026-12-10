"""Deterministic, gentle, fully synthesized gameplay cues."""
from __future__ import annotations
import argparse
import numpy as np
from audiolib import OUT_DIR, SAMPLE_RATE, normalize_peak, write_meta, write_wav24

# (frequency, onset seconds, decay seconds, relative level); all are musical tones.
PRESETS = {
    "ui-confirm": ((880,.00,.24,1.0),(1320,.075,.32,.72)),
    "ui-back": ((740,.00,.22,.85),(554,.075,.30,.70)),
    "answer-correct": ((659,.00,.30,.65),(831,.09,.35,.72),(988,.18,.48,.85)),
    "answer-wrong": ((587,.00,.28,.65),(554,.12,.34,.55)),
    "npc-greet": ((523,.00,.20,.62),(784,.11,.24,.75),(1047,.25,.38,.82)),
    "game-end": ((523,.00,.38,.60),(659,.11,.42,.64),(784,.22,.48,.70),(1047,.34,.62,.82)),
}
SEEDS = {name: 2101+i for i,name in enumerate(PRESETS)}

def render(name: str | int = "ui-confirm", seed: int | None = None) -> np.ndarray:
    if isinstance(name, int):
        seed, name = name, "ui-confirm"
    if name not in PRESETS: raise KeyError(f"unknown cue {name}")
    rng = np.random.default_rng(SEEDS[name] if seed is None else seed)
    events = PRESETS[name]; length = max(onset+decay for _,onset,decay,_ in events)+.28
    n = round(length*SAMPLE_RATE); t = np.arange(n)/SAMPLE_RATE; out = np.zeros(n)
    for freq,onset,decay,level in events:
        local = t-onset; active = local>=0
        phase = 2*np.pi*freq*np.maximum(local,0)
        tone = np.sin(phase)+.16*np.sin(phase*2.01)+.045*np.sin(phase*3.97)
        attack = np.minimum(1,np.maximum(0,local)/.008)
        env = attack*np.exp(-np.maximum(local,0)/(decay*.46))
        # Slight per-note phase variety keeps repeated cues from feeling mechanical without noise.
        env *= 1 + .015*np.sin(2*np.pi*5*np.maximum(local,0)+rng.uniform(0,2*np.pi))
        out += np.where(active,tone*env*level,0)
    out = np.pad(out,(0,round(.16*SAMPLE_RATE)))
    return normalize_peak(out,-12.0)[:,None]

def build_cue(name: str, seed: int | None = None) -> str:
    audio=render(name,seed); out_name=f"sfx-{name}"; used_seed=SEEDS[name] if seed is None else seed
    write_wav24(OUT_DIR/f"{out_name}.wav",audio)
    write_meta(out_name,frames=len(audio),sample_rate=SAMPLE_RATE,channels=1,loop=False,
               kind="sfx",seed=used_seed,output=f"assets/audio/sfx/{name}.ogg")
    print(f"{out_name}: {len(audio)} frames ({len(audio)/SAMPLE_RATE:.3f}s), seed {used_seed}")
    return out_name

def build_all() -> list[str]: return [build_cue(name) for name in PRESETS]
def build(seed: int = 7) -> None:
    audio=render("ui-confirm",seed)
    write_wav24(OUT_DIR/"ui-confirm.wav",audio)
    write_meta("ui-confirm",frames=len(audio),sample_rate=SAMPLE_RATE,channels=1,
               loop=False,kind="sfx",seed=seed,output="assets/audio/test/ui-confirm.ogg")

def main() -> None:
    parser=argparse.ArgumentParser(description=__doc__); parser.add_argument("--seed",type=int,default=7)
    build(parser.parse_args().seed)
if __name__=="__main__": main()
