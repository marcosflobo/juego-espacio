# D-023 — mediciones y capturas

Comparación en el mismo worktree, antes (`b472cba`) y después, Chrome 158
headless, 1920×1080, DPR 1, servidor Vite de desarrollo, 5 s de calentamiento,
posición inicial, `frameStats()` (ventana de 120 fotogramas). Incluye avatar y
NPC; es una medición orientativa, no el protocolo oficial de build de producción
en el equipo de referencia. Los contadores dependen de la vista.

| Planeta | Draw calls antes → después | Triángulos antes → después | p95 ms antes → después |
|---|---:|---:|---:|
| Júpiter | 23 → 24 | 106 692 → 106 728 | 16,7 → 16,8 |
| Saturno | 19 → 19 | 92 124 → 92 124 | 16,8 → 16,8 |
| Urano | 19 → 19 | 94 482 → 94 482 | 16,7 → 16,7 |
| Neptuno | 28 → 28 | 126 726 → 126 726 | 16,8 → 16,7 |

Media ~16,67 ms / 60 FPS en todos los casos. Todos bajo 150 calls y
500 000 triángulos. La luna de Júpiter añade un draw call y 36 triángulos.

`before.json` y `after.json` contienen informes completos de cámara y métricas
a 1920×1080 y 1366×768: `teleportToNpc` y `settleCamera`, cinco NPC por planeta.
En ambas resoluciones y fases, los 40 informes pasan y la fracción de visión
es idéntica por planeta: `[2/3, 1, 1, 1, 1]`. Sin errores `pageerror`.
Capturas `*-before.png` y `*-after.png` tomadas en la posición inicial.

`measure.mjs` reproduce las mediciones con el servidor en el puerto 4194;
`verify-options.mjs` comprueba opciones nuevas y predeterminadas, raycast de la
cubierta, marca de decoración y cinco rutas accesibles en una escena de prueba.

Verificación: typecheck sin errores; Vitest 83/83; Playwright Chromium y Firefox
56/56 con `E2E_PORT=4194 npm run e2e -- --workers=2`. La primera ejecución con
cinco workers, simultánea con otra batería ajena, tuvo 52/56: cuatro timeouts
o expiraciones de espera en Chromium (Marte, Tierra y Neptuno); al reducir la
concurrencia pasaron las 56 pruebas. El build emitió el aviso de chunk >500 kB.
