# F5-04 · Urano (plataforma de gigantes)

Medición: build `VITE_E2E=1`, Chrome del sistema (`channel: 'chrome'`), 1920×1080, escena registrada temporalmente en `src/scenes/runtime/index.ts` (cambio revertido) y partida `quickStart('explorer-1', 'uranus')`.

| Vista | FPS | Frame medio | p95 | Draw calls | Triángulos |
|---|---|---|---|---|---|
| `deck.png` (girado al nordeste: mirador, Sol diminuto fuera de cuadro, nubes brillantes de hielo de metano) | 60,0 | 16,67 ms | 16,70 ms | 19 | 94 620 |
| `rings.png` (girado al este: anillos oscuros casi verticales y Ariel) | 60,0 | 16,67 ms | 16,80 ms | 18 | 93 900 |

En algunas tomas el navegador limitó el refresco a 30 Hz (33,3 ms exactos); Saturno medido en la misma sesión dio el mismo límite, así que es del equipo, no de la escena. Sin errores ni avisos de consola. Presupuesto: ≤ 150 draw calls y ≤ 500 000 triángulos.

`framingReport` en conversación (tras `teleportToNpc`): los cinco NPC (`uranus-npc-01`…`05`) pasan (`npcOnScreen`, `npcInUpper60`, `lineOfSightClear`, `cameraAboveGround`; solapamiento 0,077–0,092).
