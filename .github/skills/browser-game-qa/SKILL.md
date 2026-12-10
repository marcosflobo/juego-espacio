---
name: browser-game-qa
description: Procedimientos de QA para Solar System Explorer. Pruebas Vitest del núcleo, E2E con Playwright (Chromium y Firefox) sobre la build de producción, comprobación sin conexión, consola limpia, capturas por resolución, medición de rendimiento con frameStats y formato de defectos. Úsala al escribir o ejecutar pruebas o al validar una entrega.
---

# Browser game QA

## Cuándo usarla
Al crear o ejecutar pruebas, validar una fase o investigar un defecto. La estrategia completa está en `docs/TEST_STRATEGY.md`.

## Comandos
| Objetivo | Comando |
|---|---|
| Unidad y datos | `npm test` |
| Contenido | `npm run validate:content` |
| Recursos 3D | `npm run validate:assets` |
| E2E (build más preview en el puerto 4173) | `npm run e2e` |
| Un navegador | `npx playwright test --project=chromium` |
| Rendimiento en Chrome real | `npx playwright test tests/e2e/perf.spec.ts --project=chrome-perf` (si existe) o un script con `channel: 'chrome'` |

## Plantillas
- Fixture común: [fixtures.ts](./fixtures.ts). Cópiala a `tests/e2e/fixtures.ts`; falla ante `console.error`, `pageerror` o cualquier petición fuera de `localhost`.
- Usa `window.__game` (`src/contracts/debug.ts`) para estados deterministas: `setSeed`, `quickStart`, `teleportToNpc`, `answer`.

## Procedimiento de validación de una entrega
1. Lee la tarea y sus criterios de aceptación.
2. Ejecuta las pruebas existentes; no reescribas pruebas que ya aportan evidencia.
3. Añade solo los casos nuevos que exige la entrega.
4. Comprueba la consola, el modo sin conexión y las capturas a 1366×768 y 1920×1080 si hay UI.
5. Si toca el render, mide 5 s tras 5 s de calentamiento y compara con `docs/PERFORMANCE_BUDGET.md`.
6. Informa: PASA/FALLA por criterio, con evidencia (salida, captura o métrica).

## Reglas
- Las pruebas no dependen del tiempo real ni del azar: semilla fija y esperas por estado (`expect.poll`), no `waitForTimeout`.
- El navegador integrado de VS Code no sirve para validar audio ni rendimiento.
- No corrijas código de producción: abre un defecto (`docs/TEST_STRATEGY.md`, formato de defecto).

## Entregables
Pruebas en `tests/**`, salida de la ejecución e informe según `AGENTS.md` §4.
