# F5-02c · Mercurio: evidencias

Chrome estable (canal `chrome`), 1920×1080, servidor de desarrollo. Mercurio se cargó con un mapeo temporal y local del registro (`mars` → escena de Mercurio, revertido antes del commit); por eso el HUD y las preguntas son de Marte. Para cada NPC se colocó al jugador a 4 m y luego a 2,3 m en la dirección del punto de inicio (como si llegara andando).

| Captura | Draw calls | Triángulos | FPS | p95 (ms) | framingReport |
|---|---|---|---|---|---|
| spawn.png | 25 | 56 614 | 60 | 16,7 | — |
| scarp-ramp.png (rampa este del escarpe) | 17 | 42 266 | 60 | 16,7 | — |
| big-crater.png (cráter con pico central) | 23 | 54 128 | 60 | — | — |
| npc-1.png | 9 | 27 040 | 60 | 16,7 | passes (solape 0) |
| npc-2.png | 12 | 33 804 | 60 | 16,8 | passes (solape 0) |
| npc-3.png | 16 | 45 092 | 60 | 16,7 | passes (solape 0) |
| npc-4.png | 9 | 27 616 | 60 | 16,8 | passes (solape 0) |
| npc-5.png | 9 | 27 214 | 60 | 16,7 | passes (solape 0) |

En todos los NPC: `lineOfSightClear`, `npcInUpper60` y `cameraAboveGround` verdaderos. Sin errores de consola.

- El encuadre de conversación elegido por el motor es casi cenital (defecto abierto D-019, también reproducido con la Tierra en el motor actual); no depende de la escena.
- El terreno responde a los raycasts de línea de visión recorriendo la rejilla de columnas: antes, la reevaluación del encuadre producía picos de 50–83 ms cada ~24 fotogramas; después, 60 FPS sin fotogramas > 25 ms.
