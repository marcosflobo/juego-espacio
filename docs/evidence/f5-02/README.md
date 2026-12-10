# F5-02a · Venus: evidencias

Chrome estable (canal `chrome`), 1920×1080, servidor de desarrollo. Venus se cargó con un mapeo temporal y local del registro (`mars` → escena de Venus, revertido antes del commit); por eso el HUD y las preguntas son de Marte.

| Captura | Draw calls | Triángulos | p95 (ms) | framingReport |
|---|---|---|---|---|
| spawn.png | 26 | 34 192 | 16,7 | — |
| npc-1.png | 27 | 37 258 | 16,8 | passes (solape 0) |
| npc-2.png | 16 | 23 332 | 16,8 | passes (solape 0) |
| npc-3.png | 28 | 37 354 | 16,7 | passes (solape 0) |
| npc-4.png | 25 | 32 788 | 16,8 | passes (solape 0) |
| npc-5.png | 27 | 35 084 | 16,7 | passes (solape 0) |

60 FPS en todos los casos; sin errores de consola.
