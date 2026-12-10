# Mapa de dependencias

Mantenido por el orquestador. Regla: **no se inicia una tarea que dependa de un contrato no aprobado**; la investigación y la preparación independientes sí pueden adelantarse.

## Fases

```mermaid
graph LR
  F0[F0 Preparación] --> F1[F1 Infraestructura]
  F1 --> F2[F2 Movimiento y sistemas]
  F2 --> F3[F3 Vertical slice Marte]
  F3 --> F4[F4 Avatares y NPC]
  F3 --> F5[F5 Ocho escenarios]
  F3 --> F7[F7 Mapa e interfaces]
  F0 --> F6[F6 Contenido científico]
  F0 --> F8[F8 Audio]
  F4 & F5 & F6 & F7 & F8 --> F9[F9 Integración]
  F9 --> F10[F10 Validación] --> F11[F11 Optimización y entrega]
```

Cambios respecto al plan original:
- **F6 (contenido)** empieza tras F0: solo depende del esquema de contenido, y la revisión científica es la tarea más lenta.
- **F8 (audio)** empieza tras F0: solo depende del contrato de audio y del flujo validado en el spike.
- **F1–F2** parten del spike del motor de la Fase 0, que no se desecha.

## Agentes y contratos

```mermaid
graph TD
  O[orchestrator<br/>contratos, AGENTS.md] --> GE[game-engineer]
  O --> AP[asset-pipeline]
  O --> SA[science-author]
  AP -- rig, paleta, validador --> CA[character-artist]
  AP -- normas voxel --> EA[environment-artist]
  GE -- API de escena + bus --> UI[ui-engineer]
  GE -- escenario de referencia Marte --> EA
  SA -- borrador --> SR[science-reviewer]
  SR -- informe --> SA
  SA -- contenido aprobado --> GE
  SA -- contenido aprobado --> UI
  GE -- eventos audio/cue --> AU[audio-designer]
  GE & UI & CA & EA & AU --> QA[qa-engineer]
  QA -- defectos --> O
```

| Consumidor | Necesita | Contrato o entregable | Estado |
|---|---|---|---|
| Todos | Reglas comunes | `AGENTS.md` | ✅ F0 |
| game-engineer, ui-engineer | Tipos y eventos | `src/contracts/*` | ✅ F0 |
| science-author | Esquema de contenido | `data/schema/content.schema.json` | ✅ F0 |
| character-artist, environment-artist | Normas 3D, rig, validador | `docs/art/PIPELINE.md`, `blender/common`, `tools/validate` | ✅ F0 (spike) |
| environment-artist (7 planetas) | Escenario de referencia | Marte (F3) | ⏳ F3 |
| ui-engineer | Núcleo de sesión funcionando | `src/core` (F2–F3) | ⏳ |
| audio-designer | Flujo de producción | `tools/audio` (spike) | ✅ F0 |
| QA | API de depuración | `window.__game` (F1) | ⏳ |

## Trabajo paralelizable (máximo 3 subagentes)

| Oleada | Tareas en paralelo | Aislamiento |
|---|---|---|
| F1 | game-engineer (infraestructura) · science-author (Marte) · audio-designer (Marte) | worktree · rutas disjuntas · rutas disjuntas |
| F2 | game-engineer (movimiento) · asset-pipeline (robot base) · science-reviewer (Marte) | worktree · rutas disjuntas · solo lectura |
| F3 | game-engineer + ui-engineer (vertical slice) · qa-engineer | dos worktrees · `tests/**` |
| F4–F8 | Por planeta: environment-artist ×N, science-author ×N, audio-designer; personajes en paralelo | un worktree por instancia |

## Orden de integración

contratos → núcleo (`src/core`) → motor y escena de referencia → UI de conversación → personajes → escenarios → contenido → audio → mapa y pantallas finales.

## Bloqueos activos

Ninguno al cierre de la Fase 0 (ver `docs/TASK_BOARD.md`).
