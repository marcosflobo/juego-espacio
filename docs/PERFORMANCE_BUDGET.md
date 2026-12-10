# Presupuesto de rendimiento

Estado: **provisional (Fase 0)**. Se revisará tras medir el primer escenario completo (Marte, Fase 3). Cada cambio se registra en la tabla de revisiones.

## Equipos y navegador de referencia (D6)

| Rol | Equipo | Uso |
|---|---|---|
| Referencia | MacBook Apple M5, 16 GB, macOS 27, Google Chrome estable | Mediciones oficiales |
| Mínimo objetivo | Portátil con GPU integrada Intel Iris Xe / AMD Radeon 600M, 8 GB, Chrome o Edge | Debe cumplir el mínimo de 30 FPS |
| Compatibilidad | Firefox estable (Playwright) | Funcional, sin regresiones visibles |

El navegador integrado de VS Code (Electron) **no** es válido para medir rendimiento ni audio.

## Objetivos

| Métrica | Objetivo | Límite |
|---|---|---|
| FPS a 1920×1080 en la referencia | 60 | ≥ 30 sostenidos en el equipo mínimo |
| Frame time p95 en la referencia | ≤ 16,7 ms | ≤ 33 ms |
| `pixelRatio` del renderizador | `min(devicePixelRatio, 1.5)` | — |
| Carga hasta la portada (build local) | ≤ 3 s | ≤ 5 s |
| Carga de un planeta | ≤ 5 s | ≤ 8 s |
| Tiempos de bloqueo del hilo principal durante exploración | 0 tareas > 50 ms | — |

## Presupuesto por escena (exploración)

| Recurso | Presupuesto |
|---|---|
| Draw calls | ≤ 150 |
| Triángulos | ≤ 500 000 |
| Luces dinámicas | 1 direccional + 1 hemisférica (+1 puntual opcional) |
| Sombras | Desactivadas por defecto; 1 mapa ≤ 2048² si se aprueban |
| Memoria de texturas en GPU | ≤ 64 MB |
| Memoria JS heap | ≤ 300 MB |

## Presupuesto por recurso

| Recurso | Triángulos | Tamaño |
|---|---|---|
| Avatar (GLB sin animaciones) | ≤ 5 000 | ≤ 300 KB |
| `animations.glb` humanoide | — | ≤ 200 KB |
| Robot NPC base / pieza | ≤ 3 000 / ≤ 800 | ≤ 200 KB / ≤ 60 KB |
| Escenario planetario (todos sus GLB) | ≤ 400 000 | ≤ 6 MB |
| Textura individual | — | ≤ 1024², preferible paleta y vertex colors |
| Música por planeta (OGG Vorbis, bucle) | — | ≤ 1,5 MB |
| Efecto de sonido | — | ≤ 50 KB |
| JS de la aplicación (gzip) | — | ≤ 1 MB |
| Build completa `dist/` | — | ≤ 80 MB |

Los límites de GLB los aplica `npm run validate:assets`; los de audio, `tools/audio` (`analyze.py`).

## Cómo medir

1. `npm run build && npm run preview`.
2. Chrome a 1920×1080 en la referencia; dejar 5 s de calentamiento.
3. Leer `window.__game.frameStats()` (o `__spike.stats()` en la Fase 0): media, p95, draw calls, triángulos.
4. Registrar el resultado en la tabla de mediciones.

## Mediciones

| Fecha | Escena | Navegador | Media (ms) | p95 (ms) | Draw calls | Triángulos | Notas |
|---|---|---|---|---|---|---|---|
| 2026-12-10 | Spike F0-04, terreno 96×96 + 150 rocas + 1 avatar procedural | Chrome 150 (canal `chrome`), 1920×1080, DPR 1 | 16,67 | 17,8 | 10 | 29 054 | 60 FPS (tope del monitor); CPU 0,33 ms/frame |
| 2026-12-10 | Spike F0-06, mismo terreno + 2 avatares GLB con clips compartidos | Navegador integrado (Electron/Chromium 150), DPR 2 → 1,5 | 16,66 | 18,0 | 7 | 18 370 | 60 FPS; solo orientativo (no es navegador de referencia) |

## Revisiones

| Fecha | Cambio | Motivo |
|---|---|---|
| 2026-12-10 | Versión inicial provisional | Fase 0 |
