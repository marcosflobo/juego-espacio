---
name: threejs-game-development
description: Patrones y procedimientos para implementar el motor y la jugabilidad de Solar System Explorer con Three.js 0.187 y TypeScript (bucle de juego, escenas, cámara en tercera persona, colisiones sobre vóxeles, carga de GLB con animaciones compartidas, eventos y rendimiento). Úsala al tocar src/core, src/engine, src/scenes o src/spike.
---

# Three.js game development

## Cuándo usarla
Para implementar o revisar código del motor, de la jugabilidad o de una escena (planetas o mapa). Las reglas generales están en `AGENTS.md`; los contratos, en `src/contracts/`.

## Requisitos previos
- Lee `docs/CONTRACTS.md` y el ADR-001 y el ADR-008 de `docs/TECHNICAL_DECISIONS.md`.
- Three.js está fijado en 0.187.0. Importa los addons desde `three/examples/jsm/...`. No añadas dependencias: pídelo al orquestador.

## Arquitectura en capas
1. `src/core/`: estado de sesión y reglas (implementa `session.ts`). TypeScript puro, probado con Vitest.
2. `src/engine/`: renderizador, bucle, entrada, cámara, controlador de personaje, actores NPC, proximidad. Traduce el mundo 3D a comandos y eventos del bus.
3. `src/scenes/planets/<id>/`: implementa `PlanetSceneModule`. Solo aporta mundo, spawns, colisión y entorno.
4. UI y audio escuchan eventos; nunca leen objetos 3D.

## Procedimientos

### Bucle
- Un único `requestAnimationFrame`; `dt = min(realDelta, 0.1)`.
- Orden: entrada → core (`update`) → controlador → proximidad → mixers de animación → cámara → escena (`update`) → render.
- Movimiento bloqueado si `exploration !== 'free'`.

### Voxels y draw calls
- Terreno: geometría fusionada por chunks, con caras ocultas eliminadas, `vertexColors` y `flatShading`. Nunca una malla por cubo.
- Props repetidos: un `InstancedMesh` por tipo.
- Comprueba `renderer.info.render.calls` y `.triangles` frente a `docs/PERFORMANCE_BUDGET.md`.

### Colisión (rejilla)
- `CollisionProvider.groundHeight(x,z)` y `isBlocked(x,z,r,y)`; escalón máximo en `maxStepHeight`.
- Resuelve el movimiento por ejes por separado (X y luego Z) para deslizar a lo largo de las paredes.
- Suaviza Y hacia la altura del suelo; nunca dejes al avatar fuera de los límites.

### Personajes y animaciones compartidas
- Carga cada avatar (sin clips) y una sola vez `animations.glb`. Clona con `SkeletonUtils.clone`.
- Un `AnimationMixer` por personaje; los clips se enlazan por nombre de hueso (canónicos en `docs/art/PIPELINE.md`, con guion bajo y sin puntos).
- Fundido `idle` ↔ `walk` según la velocidad (`crossFadeTo`, unos 0,2 s).

### Cámara en tercera persona
- Objetivo detrás y por encima del avatar. Posición y yaw con amortiguación crítica (`1 - exp(-k·dt)`), de modo que la cámara se retrase un poco al girar y se vea el perfil.
- Nunca por debajo del suelo (`groundHeight + margen`). Mira al pecho del avatar.

### Proximidad y conversación
- Distancia horizontal frente a `DEFAULT_PROXIMITY_RADIUS` (u otra configurada). Emite `npc/proximity-enter` y `npc/proximity-exit` solo en los cambios de estado.
- Respeta `suppressedUntilExit`: no reabras la conversación hasta un `exit` seguido de un `enter`.
- Orienta el NPC hacia el avatar con interpolación de yaw y el clip `turn`.

### Recursos y memoria
- Rutas relativas (`assets/...`) resueltas con `import.meta.env.BASE_URL`.
- Al cambiar de escena: `dispose()` de geometrías, materiales y texturas, y `mixer.stopAllAction()`.
- `renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))`.

### Depuración y pruebas
- Expón `window.__game` (`src/contracts/debug.ts`) solo si `import.meta.env.DEV || import.meta.env.VITE_E2E`.
- `frameStats()` usa una ventana móvil de 120 frames (media y p95).

## Criterios de calidad
- Cero `console.error`; sin asignaciones de memoria por frame en los caminos calientes (reutiliza `Vector3`).
- Nada específico de un planeta fuera de `src/scenes/planets/<id>/`.
- Cada regla del core tiene un test.

## Validaciones
`npm run build`, `npm test`, `npm run e2e`, y medición con `frameStats()` en Chrome si cambia el render.

## Entregables
Código y tests, informe según `AGENTS.md` §4 y métricas medidas cuando corresponda.
