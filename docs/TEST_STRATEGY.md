# Estrategia de pruebas

Responsable: `qa-engineer`. Aprobación final: orquestador. Regla: quien desarrolla no es quien certifica.

## Pirámide

| Nivel | Herramienta | Qué cubre | Comando |
|---|---|---|---|
| Datos | Validador propio (Ajv + reglas cruzadas) | Esquema, referencias, orden y clasificación de planetas, revisión aprobada | `npm run validate:content` (también en `npm test`) |
| Recursos | `tools/validate/validate-glb.mjs` | Esqueleto canónico, clips, triángulos, tamaño | `npm run validate:assets` |
| Audio | `tools/audio/analyze.py` | LUFS, pico, duración, empalme del bucle, tamaño | `uv run --project tools/audio python tools/audio/analyze.py` |
| Unidad | Vitest | `src/core` (puntuación, intentos, cancelación, estadísticas, barajado), contratos | `npm test` |
| E2E | Playwright (Chromium y Firefox) sobre la build de producción | Flujo de pantallas, conversación, fin de partida, consola limpia | `npm run e2e` |
| Sin conexión | Playwright con `context.setOffline(true)` y bloqueo de peticiones externas | Ninguna petición fuera de `localhost` | dentro de `npm run e2e` |
| Visual | Capturas Playwright a 1366×768 y 1920×1080 | Legibilidad y maquetación | dentro de `npm run e2e` |
| Rendimiento | Chrome real (canal `chrome`) más `frameStats()` | Presupuesto de `docs/PERFORMANCE_BUDGET.md` | manual o script por fase |
| Ciencia | `science-reviewer` | Exactitud, ambigüedad, fuentes | revisión por planeta |

## Principios

- **Determinismo:** la lógica vive en `src/core` y se prueba sin navegador. En E2E se usa `window.__game` (semilla fija, teletransporte, respuesta directa) en lugar de conducir el avatar con el teclado, salvo en las pruebas específicas de movimiento.
- **Probar la build real:** E2E arranca `npm run build && npm run preview` (puerto 4173).
- **Consola limpia:** todo E2E falla ante `console.error` o `pageerror`.
- **Sin Internet:** toda petición a un host distinto de `localhost` hace fallar la prueba.
- **Navegadores:** Chromium y Firefox de Playwright en cada fase; Chrome y Edge reales en la Fase 10. El navegador integrado de VS Code solo sirve para inspección manual.
- **Validar `main` en limpio:** si hay agentes trabajando en el checkout principal, verifica el commit integrado en un worktree desechable (`git worktree add --detach ../juego-espacio-wt/verify HEAD`), no en la copia de trabajo con cambios ajenos.
- **Puertos E2E:** cada checkout o worktree usa su propio `E2E_PORT` (por defecto 4173). `reuseExistingServer` está desactivado para que una ejecución nunca pruebe la build de otro checkout; si el puerto está ocupado, la prueba falla con un error claro.
- **Firefox en macOS 27:** `playwright.config.ts` fija `CFFIXED_USER_HOME` a un directorio temporal (ver «Incidencias de entorno resueltas» en `docs/TECHNICAL_DECISIONS.md`). No lo quites.

## Pruebas existentes (Fase 0)

| Archivo | Cubre |
|---|---|
| `tests/unit/session-contract.test.ts` | `pointsForAttempt`, `accuracyPercent` |
| `tests/unit/content.test.ts` | Contenido real válido; detección de fallos inyectados |
| `tests/e2e/fixtures.ts` | Guarda de consola y de peticiones externas |
| `tests/e2e/spike-smoke.spec.ts` | Carga de GLB, movimiento, colisión con roca, capturas a 1366×768 y 1920×1080, ausencia de URLs externas en `dist/` |

El spike se sustituirá en la Fase 1; `spike-smoke.spec.ts` se migrará a `window.__game`.

## Casos obligatorios de reglas (unidad)

1. Puntos por intento: 1→5, 2→3, 3→1, 4+→0; asignados una sola vez.
2. Respuesta incorrecta: misma pregunta, mismas respuestas en el mismo orden; sin penalización.
3. Cancelar (ESC o botón): se conservan los intentos; no hay puntos; no se reabre hasta salir y volver a entrar en el radio.
4. NPC resuelto: al volver muestra «Ya hemos hablado…» y no repite la pregunta.
5. Estadísticas: encontrados, descubiertos, primeros intentos, incorrectas y tasa de acierto (`null` → «Sin respuestas»).
6. Terminar partida: bloquea controles, cierra conversaciones pendientes y congela el tiempo.
7. Nueva partida: estado completamente nuevo.

## Criterio de aceptación de cada fase

`npm run build`, `npm test`, `npm run validate:content`, `npm run validate:assets` y `npm run e2e` en verde; ningún defecto crítico abierto; mediciones de rendimiento registradas si la fase toca el render.

## Formato de defecto

ID · severidad · pasos · esperado · obtenido · evidencia · propietario sugerido. Se registran en `docs/TASK_BOARD.md` (sección Defectos).
