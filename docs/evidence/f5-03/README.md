# F5-03 · Saturno (plataforma de gigantes)

Medición: build `VITE_E2E=1`, Chrome del sistema (`channel: 'chrome'`), 1920×1080, 6 s de calentamiento, escena registrada temporalmente en lugar de Marte (cambio revertido).

| Vista | FPS | Frame medio | p95 | Draw calls | Triángulos |
|---|---|---|---|---|---|
| `deck.png` (aparición, mirando al sur: arco de los anillos) | 60,0 | 16,67 ms | 16,70 ms | 18 | 91 632 |
| `rings.png` (girado al este: anillos, división de Cassini y Titán) | 60,0 | 16,66 ms | 16,80 ms | 19 | 91 568 |

Sin errores ni avisos de consola. Presupuesto: ≤ 150 draw calls y ≤ 500 000 triángulos.

`framingReport` en conversación (tras `teleportToNpc`): npc-3, npc-4 y npc-5 pasan; npc-1 y npc-2 fallan (`npcOnScreen: false`, `npcInUpper60: false`, sin solapamiento, línea de visión libre). Es el defecto de encuadre de plataformas D-016 (motor), pendiente en otra rama; no depende del escenario.
