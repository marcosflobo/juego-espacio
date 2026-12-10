---
name: game-audio-production
description: Procedimiento para producir música ambiental y efectos de sonido originales de Solar System Explorer en tiempo de build (Python, numpy, ffmpeg y oggenc → OGG Vorbis), con bucles sin cortes, sonoridad normalizada, fidelidad física y registro de licencias, e integrarlos en el reproductor Web Audio. Úsala en cualquier tarea de tools/audio, src/audio o public/assets/audio.
---

# Game audio production

## Cuándo usarla
Para crear o modificar música, ambientes o efectos, o el reproductor de audio del juego.

## Herramientas (verificadas en la Fase 0)
- Proyecto `uv` en `tools/audio/` (Python 3.12–3.13, numpy fijado en `uv.lock`). No uses el Python del sistema.
- `ffmpeg` para medir y aplicar ganancia. **Su encoder Vorbis es experimental: no lo uses.**
- `oggenc -q 4 -s <serial>` (libvorbis) para codificar; `oggdec` como referencia de longitud.
- Documentación y scripts de referencia: `tools/audio/README.md`, `gen_ambient.py`, `gen_sfx.py`, `master.py`, `analyze.py`, `build.py`.

## Procedimiento para una pista nueva
1. Crea un generador (`gen_music_<planeta>.py` o una función con parámetros de estado de ánimo) con semilla fija.
2. Bucles: duración igual a un número entero de compases; renderiza en búfer circular (las colas y la reverberación se suman al inicio, `add_wrapped` y `circular_reverb` de `gen_ambient.py`).
3. Masteriza con `master.py`: música −18 LUFS, efectos −16 LUFS, pico real ≤ −1,5 dBTP antes de codificar y ganancia estática (nunca `loudnorm` dinámico en bucles).
4. Codifica a OGG Vorbis a 48 kHz: `public/assets/audio/<planeta>/music.ogg` y `public/assets/audio/sfx/<id>.ogg`.
5. Ejecuta `uv run --project tools/audio python tools/audio/build.py`. `analyze.py` debe dar PASS (LUFS ±0,5 LU, pico ≤ −1 dBTP, longitud exacta, costura ≤ p99).
6. Añade la entrada `AudioCueEntry` (`src/contracts/assets.ts`) y registra la licencia en `docs/ASSET_LICENSES.md`.
7. Escucha en Chrome (no en el navegador integrado de VS Code) con el bucle reproducido por Web Audio.

## Identidad sonora y fidelidad física
- Cada planeta, un carácter propio (tranquilo, misterioso, épico o contemplativo) definido por tempo, modo, timbre y densidad. Que no suenen todos igual.
- Nada de fauna donde no se conoce vida ni de sonido «propagándose» por el vacío. Viento solo donde hay atmósfera (Marte: tenue; Venus: densa). Lo que no existe en la realidad se trata como recurso musical.
- Tono amable, sin sustos fuertes para el público de 12+.

## Reproductor (`src/audio/`)
- Implementa `AudioService` (`src/contracts/audio.ts`). `AudioContext` creado o reanudado en `unlock()` tras un gesto del usuario.
- Música: `AudioBufferSourceNode` con `loop = true` y fundidos con `GainNode`. Canales música y efectos con mute y volumen independientes.
- Precarga de las pistas del planeta en `world/loaded`; los efectos se disparan con `audio/cue`.

## Presupuesto
Música ≤ 1,5 MB por planeta; efecto ≤ 50 KB (`docs/PERFORMANCE_BUDGET.md`).

## Entregables
Scripts, OGG, salida de `analyze.py`, entradas del manifiesto y del registro de licencias.
