# F5-05 · Neptuno (plataforma de gigantes)

Medición: build `VITE_E2E=1`, Chrome del sistema (`channel: 'chrome'`), 1920×1080, 6 s de calentamiento, escena registrada temporalmente en lugar de Marte (cambio revertido). Referencia en la misma sesión: Júpiter 60,0 FPS, 22 draw calls, 106 236 triángulos.

| Vista | FPS | Frame medio | p95 | Draw calls | Triángulos |
|---|---|---|---|---|---|
| `deck.png` (aparición, mirando al sur: arco tenue de los anillos con los arcos del anillo Adams, estelas blancas de metano y mancha oscura) | 60,0 | 16,67 ms | 16,70 ms | 28 | 126 284 |
| `sky.png` (girado al este: Tritón, rosado pálido, sobre el mar de nubes) | 59,5 | 16,81 ms | 16,80 ms | 27 | 126 164 |

Sin errores ni avisos de consola. Presupuesto: ≤ 150 draw calls y ≤ 500 000 triángulos.

`framingReport` en conversación (tras `teleportToNpc`): los cinco NPC pasan (`npcOnScreen`, `npcInUpper60`, línea de visión libre, cámara sobre el suelo; solapamiento 0,075–0,078).
