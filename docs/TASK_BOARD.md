# Tablero de tareas

Único editor: **orchestrator**. Estados: `PENDIENTE` · `EN CURSO` · `BLOQUEADA` · `REVISIÓN` · `HECHA`.
Formato de tarea delegada e informe: `AGENTS.md` §4.

## Fase 0 — Preparación técnica y equipo multiagente

| ID | Tarea | Responsable | Depende de | Estado | Evidencia |
|---|---|---|---|---|---|
| F0-01 | Base Git (plan, `.gitignore`, `.editorconfig`, push) | orchestrator | — | HECHA | `528c7aa` en `origin/main` |
| F0-02 | Herramientas: Blender 5.3.1, ffmpeg 9.1, uv 0.13.13, vorbis-tools 1.4.3, Playwright (Chromium y Firefox) | orchestrator | — | HECHA | Versiones verificadas |
| F0-03 | `AGENTS.md`, estructura, 10 perfiles, configuración JS | orchestrator | F0-01 | HECHA | `610387d` |
| F0-04 | Spike de motor Three.js (worktree `wt/engine-spike`) | game-engineer (subagente) | F0-03 | HECHA | `8b9cede`, merge `7d60d5f` |
| F0-05 | Spike Blender → GLB y validador | asset-pipeline (subagente) | F0-02, F0-03 | HECHA | `validate:assets` OK; determinista |
| F0-06 | Integración de GLB en el spike (2 avatares, clips compartidos) | orchestrator | F0-04, F0-05 | HECHA | `characterSource: glb`, 60 FPS |
| F0-07 | Spike de audio (numpy → OGG Vorbis, bucle) | audio-designer (subagente) | F0-02 | HECHA | `analyze.py` PASS; decodificación exacta en el navegador |
| F0-08 | Piloto científico (Marte, 2 preguntas) con revisión independiente | science-author + science-reviewer | F0-03 | HECHA | Informe del revisor; cambios aplicados |
| F0-09 | Contratos de integración | orchestrator | F0-04…08 | HECHA | `src/contracts/`, `docs/CONTRACTS.md` |
| F0-10 | Documentación (ADR, presupuesto, dependencias, pruebas, licencias) | orchestrator | F0-09 | HECHA | `docs/` |
| F0-11 | 6 Skills | orchestrator | F0-09 | HECHA | Detectadas y cargadas en sesión nueva |
| F0-12 | Perfiles completos con Skills; invocación de prueba | orchestrator | F0-11 | HECHA | `qa-engineer` invocado como subagente |
| F0-13 | Arranque de QA (Vitest, Playwright, guardas sin conexión) | qa-engineer (subagente) | F0-06, F0-09 | HECHA | Vitest 16/16; Playwright 12/12 (Chromium y Firefox) |

## Fase 1 — Infraestructura técnica — CERRADA 2026-12-10

| ID | Tarea | Responsable | Depende de | Estado |
|---|---|---|---|---|
| F1-01a | Núcleo de reglas `src/core` (`createGameCore`, bus, RNG) — worktree `wt/f1-core` | game-engineer | contrato v1.1 | HECHA (merge `533e58e`, 30 tests) |
| F1-01b | Promover el spike a `src/engine` (bucle, renderizador, entrada, carga de recursos, proximidad, `window.__game`) — worktree `wt/f1-engine` | game-engineer | F1-01a | HECHA (merge `c7e350e`; E2E 12/12 con `VITE_E2E=1`) |
| F1-02 | Contenido completo de Marte (3 NPC y 3 preguntas más) y revisión | science-author → science-reviewer | esquema | HECHA (5/5 aprobadas tras 2 rondas de revisión) |
| F1-03 | Música de Marte y efectos de juego | audio-designer | ADR-004 | HECHA (analyze PASS ×7, determinista) |
| F1-04 | Robot NPC base, piezas y `robot-animations.glb` (`idle`, `turn`, `talk`) | asset-pipeline → character-artist | PIPELINE | F1-04a HECHA (rig, sockets, 4 slots de color, clips; validador 5/5). F1-04b recoloreado en motor + diseño final → Fase 4 |
| F1-05 | Favicon e `index.html` base de la UI | ui-engineer | — | HECHA (cierra D-001) |
| F1-06 | Tests independientes (caja negra) del core | qa-engineer | F1-01a | HECHA (10 tests, sin defectos) |

## Defectos abiertos

| ID | Severidad | Descripción | Propietario | Estado |
|---|---|---|---|---|
| D-001 | Bajo | `GET /favicon.ico` 404 genera un error de consola en Chrome con interfaz (no se reproduce en headless) | ui-engineer | Cerrado (F1-05) |
| D-002 | Bajo | Retroceder reproduce `walk` hacia delante | game-engineer | Cerrado (F1-01b, `timeScale` −1) |
| D-003 | Bajo | En esquinas con dos escalones de 0,5 m el avatar puede subir antes de tiempo | game-engineer | Cerrado (F1-01b), pendiente de verificación de QA |
| D-004 | Bajo | La cámara sube, pero no se acerca, cuando el terreno tapa al avatar | game-engineer | Mitigado (la cámara se eleva); revisar en pruebas de juego F2 |
| D-005 | Info | Vite avisa de un chunk > 500 kB (Three.js); valorar code-splitting o ajustar el límite | orchestrator | Cerrado (POLISH-01: chunk `three` aparte, 646 kB / 161 kB gzip; `chunkSizeWarningLimit: 700` justificado: JS total ≈ 240 kB gzip frente a 1 MB de presupuesto) |
| D-006 | Medio | Durante una conversación, el NPC puede quedar entre la cámara y el avatar y taparlo; falta un encuadre de conversación (avatar y NPC visibles) | game-engineer | Cerrado (F3-03b; `framingReport` verificado en E2E para los 5 NPC) |
| D-007 | Medio | La build de producción arranca en `landing` sin interfaz: pantalla en negro hasta que exista la UI de portada | ui-engineer | Cerrado (F3-01: portada real) |
| D-008 | Bajo | `devConversationInput` (1/2/3, ESC) está activo también en producción; debe sustituirse por la ventana de preguntas | ui-engineer / game-engineer | Cerrado (F3-03: solo con build de depuración y `?devinput`) |
| D-009 | Medio | Suite E2E intermitente: 1 fallo de 6 ejecuciones completas tras `e97ad16` (no reproducido en las 5 siguientes); sospechosos: pruebas con esperas fijas de teclado (`world edge`, encuadre) bajo carga en paralelo | qa-engineer | Cerrado (F3-06: puertos aislados y sin esperas fijas; 3 ejecuciones estables) |
| D-010 | Bajo | Texto para el jugador con jerga interna: «Solo Marte está disponible en esta versión del vertical slice.» | ui-engineer | Cerrado (textos para 12+; «Robots encontrados/descubiertos») |
| D-011 | Bajo | El panel de audio del HUD es muy grande (sliders a todo el ancho); compactarlo (iconos + desplegable) | ui-engineer | Cerrado (HUD de 59 px; panel «Sonido» desplegable con `aria-expanded`) |
| D-012 | Bajo | Portada y miniaturas de avatar provisionales (formas planas); falta estética voxel | ui-engineer | Cerrado con F7-01 (portada y mapa voxel; miniaturas definitivas de F4-01) |
| D-013 | Info | `ui-flow.spec.ts` depende de un servidor de desarrollo aparte (solo con `UI_HARNESS=1`); sustituir por el E2E real de F3-06 | qa-engineer | Cerrado (sustituido por `vertical-slice.spec.ts`) |
| D-014 | Medio | Al reencontrar un NPC resuelto, la UI muestra la pregunta y las respuestas además de «Ya hemos hablado…» (plan §7.3) | ui-engineer | Cerrado (ventana compacta sin pregunta; E2E 26/26) |
| D-015 | Bajo | El overlay de depuración (solo builds dev/E2E) tapa «Sonido» y «Terminar partida» en la esquina superior derecha; moverlo abajo a la izquierda u ocultarlo tras `?debug` | game-engineer | Cerrado (POLISH-01: abajo a la izquierda; `docs/evidence/polish/`) |

## Fase 2–3 — Vertical slice de Marte — CERRADA 2026-12-10

| ID | Tarea | Responsable | Depende de | Estado |
|---|---|---|---|---|
| F3-01 | UI del vertical slice: portada, selección de avatar (2 de prueba), selección de planeta provisional, HUD con «Terminar partida», bocadillo, ventana de preguntas (1/2/3, ESC, botón de cierre), pantalla de resultados | ui-engineer (worktree) | F1 | HECHA (merge `4dc186b`; `mountUi` conectado en `main.ts`; flujo completo verificado a mano) |
| F3-02 | Escenario de referencia de Marte (`src/scenes/planets/mars`) que sustituye a `dev-terrain` | environment-artist (worktree) | F1, PIPELINE | HECHA (merge; 23 draw calls, 60 FPS) |
| F3-03 | Encuadre de conversación (D-006), orientación del NPC y recoloreado de variantes de robot | game-engineer | F1 | HECHA (manifiesto, variantes de color, puente, D-008); F3-03b HECHA: encuadre medible, 5/5 NPC cumplen (`docs/evidence/f3-03/`) |
| F3-04 | Reproductor de audio (`src/audio`, `AudioService`) conectado a `audio/cue` | audio-designer | F1-03 | HECHA (conectado en `main.ts`; se desbloquea desde EMPEZAR en F3-01) |
| F3-05 | Manifiesto `public/assets/manifest.json` que sustituye al manifiesto embebido | orchestrator | F1-04 | HECHA (`f49e525`) |
| F3-06 | E2E del flujo completo del vertical slice | qa-engineer | F3-01…05 | HECHA (26/26 tras D-014) |

## ▶ PUNTO DE REANUDACIÓN (actualizado 2026-12-12, cierre de las Fases 9–11)

**Estado de `main` (`6433203` + este commit):** proyecto completo y entregable. 8 planetas jugables, 6 avatares, 40 NPC y 40 preguntas revisadas; README de ejecución local; registro de licencias revisado.
**Última verificación en limpio (worktree `verify`, `6433203`):** `tsc` OK · Vitest 86/86 · `validate:content` OK · `validate:assets` 16/16 · E2E 74/74 y 4 omitidas (capturas, solo con `CAPTURE_EVIDENCE=1`) · 5,4 min.

**Defectos pendientes, todos Bajo:** QA-02 (en `jupiter-npc-01` la cámara mira a través de la barandilla del piso superior; posible arreglo de escena por environment-artist). D-004 sigue mitigado. QA-03 cerrado en POLISH-02.

**Prueba manual (2026-12-12):** el usuario recorrió la lista completa (build de `preview` en Chrome: selección, rocoso y gigante, preguntas y reencuentro, resultados, teclado, audio, sin conexión y consola). Todo correcto.

**Siguiente (opcional):** QA-02 como tarea de escena si hay créditos; si no, ninguna tarea abierta. El push a `origin/main` lo hace el usuario.

**Normas de sesión:** máximo 3 subagentes; un worktree y un `E2E_PORT` por tarea; verificar `main` siempre en el worktree limpio `../juego-espacio-wt/verify` y con la máquina sin otras suites E2E en marcha. **Nunca dos suites E2E a la vez en esta máquina.** Las capturas de evidencia se regeneran solo con `CAPTURE_EVIDENCE=1`.

## Fases 9–11 — Integración, validación y entrega (CERRADAS, 2026-12-12)

| ID | Tarea | Responsable | Estado |
|---|---|---|---|
| POLISH-01 | D-015 (overlay de depuración), D-024 (clip `turn`), D-005 (chunk de Three.js) y medición del coste de la pose de conversación en Júpiter y Saturno. Worktree `wt/polish`, `E2E_PORT=4195`; autorizado a tocar `vite.config.ts` solo para D-005 | game-engineer | HECHA (merge `bd72fd4`; autor: Vitest 86/86, E2E 56/56. Pose de conversación con prefiltrado sin rayos y caché de oclusores, criterios intactos: Júpiter y Saturno de 1 424 ms de media y 2 936 ms de pico a 18 ms y 46 ms; Marte de 65 a 14 ms de pico) |
| F10-01 | Pasada de QA de las Fases 9–10: partida completa en los 8 planetas, teclado, sin conexión, consola y `frameStats`. Worktree `wt/qa-final`, `E2E_PORT=4197`, después de integrar POLISH-01 | qa-engineer | HECHA (`1ae5456`: E2E de partida completa en los 8 planetas y de teclado; la guarda falla también con warnings de consola. Autor: Vitest 86/86, E2E 76/76 con 2 capturas omitidas a propósito, Chromium 39 y Firefox 37, 7,1 min; 0 peticiones externas; 60 FPS y presupuestos de draw calls y triángulos cumplidos en 8 planetas × 2 resoluciones; capturas en `docs/evidence/f10-01/`) |
| F11-01 | README de ejecución local y revisión de `ASSET_LICENSES.md` (animaciones de `test/` que sí se distribuyen, favicon, recursos procedurales y tipografía) | orchestrator | HECHA |
| QA-01 | Medio: peor frame tras iniciar conversación en Júpiter/Saturno 66,7 ms a 1920×1080 (50 ms a 1366×768); la selección síncrona solo tarda 2–8 ms, así que el tirón viene de otra parte | game-engineer | Cerrado (FIX-01, merge `e5a7537`). Causa: todas las candidatas se evaluaban del todo en un solo frame. Ahora se reparten entre frames, con la mejor pose hasta el momento estable y un enfriamiento si ninguna pasa. Peor frame medido como QA: 66,7 → 33,3 ms en Júpiter y Saturno a las dos resoluciones; criterios intactos; autor: E2E 74/74 y 4 capturas omitidas |
| QA-02 | Medio: en `jupiter-npc-01` la barandilla tapa la mayor parte del robot (pasa la métrica porque los rayos atraviesan los huecos entre barrotes y la cabeza queda libre) | game-engineer | Rebajado a Bajo y aplazado. Revisando las capturas: cabeza, torso y brazos visibles, solo las piernas tras la barandilla, y todas las métricas cumplen. Un endurecimiento intentado no cambió el encuadre, subió la selección a 47 ms y se revirtió. POLISH-02: `teleportToNpc` coloca al avatar solo en posiciones alcanzables a pie, se queda. La causa real es la **cámara**, que se sitúa fuera del piso superior y mira a través de la barandilla. Una penalización de esas poses no cambió las capturas y se revirtió. Propuesta: arreglo de escena, acercando `npc-1` al centro del piso superior en `_giant-platform` (environment-artist), y medir después. Sigue aplazado |
| QA-03 | Bajo: el overlay de depuración (solo builds dev/E2E) tapa parte del resumen educativo en resultados a 1366×768 | game-engineer | Cerrado (POLISH-02: se oculta fuera de `exploring` y se actualiza con los eventos del bus; `docs/evidence/polish-2/`) |
| QA-04 | Bajo: p95 de 16,8 ms frente a 16,7 ms en 6 de 16 mediciones | — | Rechazado: es la granularidad del vsync a 60 Hz (media de 60 FPS y peor frame de 16,8 ms en todas) |
| F11-03 | Prueba manual de aceptación con la lista del orquestador | usuario | HECHA (2026-12-12, todo correcto) |
| F11-02 | Build final (`build` + `preview`) y verificación final de `main` en `verify` (`E2E_PORT=4196`) | orchestrator | HECHA: build sin avisos (JS 81 + 161 kB gzip); `preview` sirve portada, manifiesto, GLB y OGG con HTTP 200. Verificación de `6433203` en `verify`: `npm ci`, `tsc` OK, Vitest 86/86, `validate:content` OK, `validate:assets` 16/16, E2E 74/74 con 4 capturas opcionales omitidas (5,4 min, sin otras suites) |

## Fases 4–8 — Producción paralela (CERRADAS)

Oleada 1: F5-01, F4-01, F6-01a. Un planeta solo se habilita en el juego cuando su contenido es `complete` y su escena está registrada (`src/main.ts`, `61ce6fd`).

| ID | Tarea | Responsable | Depende de |
|---|---|---|---|
| F4-01 | Seis avatares definitivos (diversidad real) sobre el rig común — HECHA (6 pieles, 6 trajes; ≤554 tris; en el manifiesto) | character-artist | PIPELINE |
| F4-02 | Diseño final del robot y 5 variantes (GLB completos, ADR-010) — HECHA (merge; 242–296 tris, ≤34 KiB, deterministas; manifiesto actualizado; `docs/evidence/f4-02/`) | character-artist | F1-04a |
| F5-01 | Plataforma atmosférica común para gigantes — HECHA; Júpiter, Saturno, Urano y Neptuno registrados (framing 5/5 cada uno) | environment-artist | F3-02 |
| F5-02 | Escenarios de Mercurio, Venus y Tierra — HECHA (registrados; framing 5/5 cada uno) | environment-artist ×3 | F3-02 |
| F6-01 | Contenido de los 7 planetas restantes + revisión — HECHA: 8/8 planetas, 40 NPC, 40 preguntas aprobadas por revisión independiente | science-author ×N → science-reviewer | esquema |
| F7-01 | Mapa 3D del Sistema Solar y portada voxel (D-012, ADR-010) — HECHA (merge `ab01d48`, 3 rondas de revisión; geometría proyectada verificada en 2 resoluciones; ~28 draw calls; E2E 56/56 en `main` limpio) | ui-engineer | F3-01 |
| F8-01 | Música de los 7 planetas restantes — HECHA (14/14 PASS, determinista) | audio-designer | F1-03 |
| D-016 | Alto | En Júpiter el encuadre de conversación falla para los 5 NPC (`framingReport.passes=false`; solape 0,6–1 o NPC fuera del 60 % superior): los props de la plataforma y el avatar tapan al robot | game-engineer | Cerrado en motor (framing 20/20 Marte+Júpiter, 2 resoluciones); E2E multi-planeta pendiente (D-018) |
| D-017 | Medio | Júpiter: frame medio ≫ p95 (58 ms frente a 17,7 ms en el navegador integrado) → picos puntuales; medir en Chrome real y eliminar los tirones | game-engineer | Cerrado (Chrome: media 16,67 ms, máx 17,8 ms en Júpiter y Marte) |
| D-018 | Alto | `main` en rojo (14 E2E): (1) el escaneo de URLs trata como externas las URLs de fuentes citadas en el contenido; (2) `vertical-slice.spec.ts` asume que solo Marte está habilitado; (3) el test de encuadre multi-planeta agota el tiempo en `quickStart` | qa-engineer (+ game-engineer si (3) es del motor) | Cerrado (E2E data-driven; 47–48/48 en 3 ejecuciones; resto = D-021) |
| D-019 | Medio | Encuadre de conversación en plataformas: cumple las métricas pero elige vistas casi cenitales (solo cubierta, sin cielo/anillos; avatar bajo la ventana de preguntas). Añadir criterio estético: inclinación máxima de cámara y horizonte/cielo visible | game-engineer | Cerrado (merge `b472cba`): informe sobre cámara viva (`settleCamera` síncrono), pitch ≤ 35°, cielo visible, avatar sobre la ventana, NPC ≥ 10 % de alto, oclusión multi-rayo (cabeza + ≥ 60 %), `teleportToNpc` determinista sin reintentos; 40 NPC × 2 resoluciones × 2 navegadores; E2E 3/3 del autor + 56/56 en `main` limpio |
| D-020 | Bajo | Propuestas de parámetros para `_giant-platform`: `moons`, opacidad por banda de anillos, inclinación de cámara | environment-artist | Cerrado (sustituido por D-023) |
| D-021 | Medio | Encuadre en Venus `venus-npc-04` a 1920×1080 (Chromium): `lineOfSightClear:false`, solape 0,24 en 2 de 3 ejecuciones. Reproducido en `main` `22cf83a` también en Firefox 1366×768 (solape 0,24) | game-engineer | Cerrado con D-019 (`lineOfSightFraction` = 1 en Venus) |
| D-022 | Bajo | `tests/unit/scenes/mercury-scene.test.ts`: la primera carga tarda ~5 s y agota el tiempo bajo carga | qa-engineer | Cerrado (escena compartida por archivo en los tests de escenas: Mercurio 2,16 s → 0,63 s; Vitest 83/83 ×5 y ×2 bajo carga; + contrato de variantes de robot, verificación independiente de F4-02) |
| D-023 | Bajo | `_giant-platform`: desactivar `raycast` de los decorativos en la propia fábrica, exportar `bowlMaterial`, parámetros `moons`, `storm.height` y vetas blancas (sustituye a D-020) | environment-artist | Cerrado (merge `4bc2e6f`: decorados `nonOccluding`, `bowlMaterial` exportado, `moons`, `storm.height`, `bands[].streaks`; rendimiento sin cambios; framing de gigantes sin cambios) |
| D-024 | Bajo | El clip `turn` del robot nunca se reproduce en juego: `NpcActor.update` solo pone `turning` dentro de `if (talking)` y `AnimatedRobot.update` prioriza `talk` sobre `turn` (hallado en F4-02) | game-engineer | Cerrado (POLISH-01: prioridad `turn` > `talk` > `idle`, `resolveRobotClip` con test) |
| D-025 | Info | Bajo carga fuerte (3 suites E2E simultáneas) fallaron encuadres de Júpiter (Firefox), Saturno y Neptuno (Chromium) en una ejecución parcial de QA, sin diagnóstico. Revisar al integrar D-019 (posible sensibilidad del encuadre al tiempo de asentamiento) | game-engineer / qa-engineer | Cerrado con D-019 (settle y teletransporte síncronos; 3/3 bajo carga) |
