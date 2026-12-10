# F5-02b · Tierra: evidencias

Chrome estable (canal `chrome`), 1920×1080, servidor de desarrollo. La Tierra se cargó con un mapeo temporal y local del registro (`mars` → escena de la Tierra, revertido antes del commit); por eso el HUD y las preguntas son de Marte.

| Captura | Draw calls | Triángulos | FPS | p95 (ms) | framingReport |
|---|---|---|---|---|---|
| spawn.png | 33 | 84 290 | 60 | 16,7 | — |
| npc-1.png | 32 | 81 180 | 60 | 16,7 | passes (solape 0) |
| npc-2.png | 33 | 80 798 | 60 | 16,7 | passes (solape 0) |
| npc-3.png | 26 | 69 574 | 60 | 16,7 | passes (solape 0) |
| npc-4.png | 33 | 83 442 | 60 | 16,7 | passes (solape 0) |
| npc-5.png | 31 | 77 252 | 49* | 33,4* | passes (solape 0) |

En todos los NPC: `lineOfSightClear`, `npcInUpper60` y `cameraAboveGround` verdaderos. Sin errores de consola.

\* La ventana de 120 fotogramas de npc-5 incluyó la captura de pantalla; en la ejecución inmediatamente anterior, con la misma escena, midió 60 FPS / p95 16,8 ms.
