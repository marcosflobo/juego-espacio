---
name: tests
description: Reglas para pruebas unitarias y E2E.
applyTo: "tests/**/*.ts"
---

- Unidad: `tests/unit/**/*.test.ts` (Vitest, entorno Node, sin DOM ni WebGL). E2E: `tests/e2e/**/*.spec.ts` (Playwright contra la build de producción).
- E2E importa `test` y `expect` desde `tests/e2e/fixtures.ts`: falla ante errores de consola o peticiones fuera de `localhost`.
- Pruebas deterministas: semilla fija vía `window.__game.setSeed`, esperas por estado (`expect.poll`), nunca `waitForTimeout` para sincronizar.
- Detalles: Skill `browser-game-qa` y `docs/TEST_STRATEGY.md`.
