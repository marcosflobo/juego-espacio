# AGENTS.md — Solar System Explorer

Referencia compartida para todos los agentes (humanos o IA) que trabajan en este repositorio.
Es la **única fuente de reglas generales**: los perfiles de `.github/agents/` y las Skills de `.github/skills/` no deben repetirlas ni contradecirlas.

## 1. Proyecto

Videojuego educativo 3D para navegador sobre el Sistema Solar (público 12+, español). Estilo voxel, tercera persona, un planeta por partida, cinco NPC robot por planeta con una pregunta cada uno. Funciona 100 % en local: sin backend, sin Internet en ejecución, sin persistencia entre partidas.

Documentos de referencia (consúltalos antes de empezar una tarea):

| Documento | Contenido |
|---|---|
| `IMPLEMENTATION_PLAN.md` | Requisitos funcionales y fases |
| `docs/TECHNICAL_DECISIONS.md` | Decisiones técnicas (ADR) vigentes |
| `docs/CONTRACTS.md` + `src/contracts/` | Contratos de integración entre módulos |
| `docs/DEPENDENCY_MAP.md` | Dependencias entre fases, agentes y contratos |
| `docs/PERFORMANCE_BUDGET.md` | Presupuesto de rendimiento y tamaño |
| `docs/TASK_BOARD.md` | Tablero de tareas (solo lo edita el orquestador) |
| `docs/TEST_STRATEGY.md` | Estrategia y comandos de prueba |
| `docs/ASSET_LICENSES.md` | Registro obligatorio de origen y licencia de recursos |

## 2. Stack

- TypeScript (estricto) + Vite + **Three.js (versión fijada en `package.json`)**, renderizador WebGL2.
- UI en HTML/CSS superpuesta al canvas, sin framework.
- Datos en JSON (`data/`) validados por esquema en build y en tests.
- Recursos 3D: Blender (headless, Python) → GLB. Audio: Python (numpy) + ffmpeg → OGG Vorbis.
- Pruebas: Vitest (unidad/contratos), Playwright (E2E, Chromium y Firefox).

## 3. Estructura y propiedad de archivos

Cada ruta tiene **un único agente propietario**. Para tocar una ruta ajena hay que pedirlo al orquestador.

| Ruta | Propietario |
|---|---|
| `AGENTS.md`, `IMPLEMENTATION_PLAN.md`, `docs/**`, `.github/**` | orchestrator |
| `package.json`, `package-lock.json`, `tsconfig*.json`, `vite.config.ts`, `vitest.config.ts`, `playwright.config.ts` | orchestrator |
| `src/contracts/**` | orchestrator (contratos aprobados) |
| `src/core/**`, `src/engine/**`, `src/scenes/runtime/**`, `src/main.ts`, `src/spike/**` | game-engineer |
| `src/ui/**`, `src/styles/**`, `src/scenes/map/**`, `index.html` | ui-engineer |
| `src/audio/**`, `tools/audio/**`, `public/assets/audio/**` | audio-designer |
| `src/scenes/planets/<id>/**`, `blender/planets/<id>/**`, `public/assets/planets/<id>/**` | environment-artist (una instancia por planeta) |
| `blender/common/**`, `tools/validate/**`, `docs/art/**` | asset-pipeline |
| `blender/characters/**`, `public/assets/characters/**` | character-artist |
| `data/content/**` | science-author (el science-reviewer no edita: emite informes) |
| `data/common/**` (textos de interfaz y frases genéricas de diálogo) | ui-engineer |
| `data/schema/**`, `tools/content/**` | orchestrator |
| `tests/**` | qa-engineer |

Otras rutas: `public/assets/ui/**` → ui-engineer; `public/assets/test/**` → asset-pipeline.

## 4. Política multiagente

- **Solo el orquestador delega.** Los subagentes no lanzan otros subagentes (no está habilitado en el harness).
- Máximo **3 subagentes activos** a la vez (política del proyecto, revisable).
- Código en paralelo → **Git worktree** por tarea (`../juego-espacio-wt/<tarea>`, rama `wt/<tarea>`). El orquestador integra con merge local en `main`.
- Subagentes en el checkout principal → solo lectura o rutas disjuntas según la tabla anterior.
- Nunca descartar cambios ajenos (`git reset --hard`, `git checkout -- .`, `git clean`) ni reescribir historia publicada.
- Cambios en contratos, dependencias (`package.json`) o configuración global → solo el orquestador.
- Los perfiles y Skills nuevos o modificados solo se cargan en chats o sesiones **nuevos**. Invoca los perfiles por su nombre (p. ej. `qa-engineer`), no por los alias `vscode-agent-<hash>`.

### Formato de tarea delegada

Identificador · agente · objetivo · contexto · dependencias · archivos permitidos · archivos prohibidos · contratos · entregables · criterios de aceptación · pruebas requeridas.

### Informe obligatorio al terminar

Resumen · archivos creados/modificados · decisiones · interfaces implementadas · pruebas ejecutadas y resultados · problemas · dependencias pendientes · limitaciones.
**No declares una tarea terminada sin ejecutar su verificación.**

## 5. Convenciones

- Código y nombres de identificadores en inglés; textos visibles al jugador en español, **siempre en `data/`**, nunca en el código.
- Identificadores de contenido en `kebab-case` (`mars`, `mars-npc-01`, `mars-q-01`).
- Unidades: 1 unidad = 1 metro, eje Y hacia arriba. Tamaños de vóxel, esqueleto y nombres de clips: `docs/art/PIPELINE.md`.
- La lógica de reglas (`src/core/`) es TypeScript puro sin dependencias de Three.js ni del DOM.
- Ningún módulo depende de un planeta concreto: todo se resuelve por datos e id.
- Sin URLs externas en tiempo de ejecución (CDN, fuentes web, APIs). Todo recurso vive en el repo.
- Commits en inglés, en imperativo, con un propósito por commit.

## 6. Comandos

| Comando | Uso |
|---|---|
| `npm install` | Dependencias JS |
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Typecheck + build a `dist/` |
| `npm run preview` | Sirve `dist/` en local |
| `npm test` | Vitest (unidad + contratos + validación de datos) |
| `npm run e2e` | Playwright (en un worktree: `E2E_PORT=<puerto único> npm run e2e`) |
| `npm run validate:assets` | Valida los GLB de `public/assets/` |
| `blender -b -P <script.py> -- <args>` | Scripts de Blender sin interfaz |
| `uv run --project tools/audio <script>` | Scripts de audio |

## 7. Restricciones científicas y de contenido

- La precisión científica prevalece sobre la licencia artística. Fuentes prioritarias: NASA, ESA, IAU, JPL, instituciones científicas reconocidas.
- No inventar datos, misiones ni descubrimientos. No presentar hipótesis como hechos.
- Gigantes gaseosos: sin suelo transitable; se usa una plataforma de observación atmosférica.
- Datos que cambian con el tiempo (p. ej., número de lunas): evitarlos o registrar fecha y contexto.
- Cada pregunta: tres respuestas, una correcta inequívoca, explicación con valor añadido, fuentes y fecha de verificación.
- El autor y el revisor del contenido científico deben ser agentes distintos.
- Tono amable y con humor ligero; nunca ridiculizar al jugador.

## 8. Recursos y licencias

Todo recurso (modelo, textura, sonido, fuente tipográfica) debe ser original o tener licencia compatible con MIT, y registrarse en `docs/ASSET_LICENSES.md` antes de integrarse. No reproducir personajes, texturas ni logotipos de otros juegos.

## 9. Criterios de aceptación generales

Una entrega se acepta cuando: compila (`npm run build`), pasa `npm test`, respeta los contratos, cumple el presupuesto de rendimiento aplicable, no introduce errores de consola, está registrada en licencias (si incluye recursos) y ha sido verificada por alguien distinto de su autor (QA o revisor).
