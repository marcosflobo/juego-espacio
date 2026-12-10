# Herramientas de audio

Generación **determinista** (semillas fijas) de la música y los efectos del juego con Python + numpy,
masterización con ffmpeg y codificación OGG Vorbis con `oggenc` (libvorbis de referencia).
Todo el audio resultante es original, generado por el código de este directorio (licencia MIT).

## Requisitos

- `uv` (crea un Python gestionado 3.12–3.13 y instala `numpy` fijado en `uv.lock`).
- `ffmpeg`/`ffprobe` (medición de sonoridad, ganancia, decodificación para el análisis).
- `oggenc`/`oggdec` (vorbis-tools). No se usa el codificador Vorbis nativo de ffmpeg (experimental).

## Uso

```sh
uv run --project tools/audio python tools/audio/build.py      # build completo desde cero
```

Pasos (también ejecutables por separado desde `tools/audio/`):

| Script | Función |
|---|---|
| `music.py` | Ocho identidades planetarias usan especificaciones independientes (tempo, modo, raíz, registro, mezcla tímbrica, densidad, patrón y semilla) en un renderizador compartido. |
| `gen_sfx.py` | Seis efectos tonales sintetizados a partir de eventos parametrizados; conserva la función de test `render(seed)`. |
| `master.py` | Pasada 1: `loudnorm` mide LUFS y pico real. Pasada 2: ganancia lineal estática (equivale a `loudnorm linear=true`, sin modo dinámico ni remuestreo a 192 kHz que romperían el bucle). Objetivos: música −18 LUFS, efectos −16 LUFS, pico real ≤ −1,5 dBTP antes de codificar. Codifica con `oggenc -q 4` y número de serie fijo. |
| `analyze.py` | Informe: duración, frecuencia, canales, LUFS integrado y pico real (`ebur128`), longitud decodificada (oggdec y ffmpeg) y costura del bucle. Sale con código 1 si algo falla. |
| `build.py` | Ejecuta todo, imprime los SHA-256 de los WAV y el análisis. `--keep` no borra `out/`. |

Salidas de producción: `public/assets/audio/<planeta>/music.ogg` para los ocho planetas y seis archivos en `public/assets/audio/sfx/`; los cues de producción están en `public/assets/audio/cues.json`. El build no modifica `public/assets/audio/test/`.
Intermedios (WAV 24 bit, metadatos `.json`, `report.json`) en `tools/audio/out/` (ignorado por Git).

## Criterios del análisis

- Sonoridad integrada en ±0,5 LU del objetivo; pico real del OGG ≤ −1 dBTP; 48 kHz; Vorbis.
- Costura: salto absoluto última→primera muestra ≤ percentil 99 de los saltos entre muestras consecutivas del archivo decodificado.
- Longitud: exacta con oggdec. Con ffmpeg (decodificador de Chromium) exacta en bucles; en one-shots se tolera un recorte final de hasta 128 muestras solo si la cola omitida es silencio digital; oggdec sigue debiendo dar la longitud exacta.
- Presupuesto: música ≤ 1,5 MB por bucle, efectos ≤ 50 KB.

## Notas

- En el juego los bucles se reproducen con Web Audio (`AudioBufferSourceNode`, `loop = true`).
- Determinismo: dos builds producen WAV y OGG idénticos byte a byte en la misma máquina y versiones de herramientas.
- Fidelidad física: solo timbres claramente musicales; nada de fauna ni sonidos que impliquen propagación por el aire.
