# Contratos de integración

Estado: **aprobados para la Fase 1** (v1, Fase 0). Cualquier cambio lo hace el orquestador, con un ADR si rompe compatibilidad.

Los contratos son código: `src/contracts/*.ts` (tipos y constantes) y `data/schema/*.json` (datos). Este documento explica su intención; en caso de discrepancia, manda el código.

## Mapa de contratos

| Contrato | Archivo | Productor | Consumidores |
|---|---|---|---|
| Contenido educativo | `src/contracts/content.ts`, `data/schema/content.schema.json` | science-author | core, UI, engine |
| Diálogos comunes | `data/schema/dialogue.schema.json`, `data/common/dialogue.json` | ui-engineer | core, UI |
| Sesión, reglas y estadísticas | `src/contracts/session.ts` | game-engineer (`src/core`) | UI, QA |
| Bus de eventos | `src/contracts/events.ts` | todos | todos |
| Módulo de escena planetaria | `src/contracts/planet-scene.ts` | environment-artist | engine |
| Manifiesto de recursos | `src/contracts/assets.ts` + `docs/art/PIPELINE.md` | character-artist, audio-designer, asset-pipeline | engine, audio |
| Servicio de audio | `src/contracts/audio.ts` | audio-designer | UI, core (vía eventos) |
| API de depuración y pruebas | `src/contracts/debug.ts` | game-engineer | QA |

## Principios

1. **Comandos frente a hechos.** La UI y la entrada emiten `cmd/*`; el núcleo decide y emite hechos (`conversation/answered`, `session/changed`...). Nadie modifica el estado de otro módulo directamente.
2. **El núcleo es puro.** `src/core` implementa `session.ts` sin Three.js ni DOM y se prueba con Vitest.
3. **Todo por datos e id.** Un planeta nuevo = carpeta `data/content/<id>/` + módulo de escena + entradas de recursos. El motor no cambia.
4. **Textos localizados.** Todo texto visible es `LocalizedText` (`{ "es": "..." }`). Añadir un idioma = añadir una clave y ampliar el esquema.

## Reglas de juego fijadas en el contrato

| Regla | Dónde |
|---|---|
| Puntos 5 / 3 / 1 / 0 según intento; nunca negativos; se asignan una vez | `pointsForAttempt` |
| Tasa de acierto = correctas / total × 100; `null` → «Sin respuestas» | `accuracyPercent` |
| Orden de respuestas barajado una vez por NPC y partida, idéntico en reintentos (D10) | `NpcProgress.answerOrder` |
| Al cerrar dentro del radio no se reabre hasta salir y volver a entrar | `NpcProgress.suppressedUntilExit` |
| Se conservan los intentos al cancelar | `NpcProgress.attempts` |
| «NPC encontrado» = interacción iniciada; «descubierto» = respondido correctamente | `NpcProgress.encountered`, `solved` |
| Radio de proximidad por defecto 2,5 m | `DEFAULT_PROXIMITY_RADIUS` |

## Contenido (`data/content/<planetId>/content.json`)

- Un archivo por planeta con `planet`, `npcs` y `questions`, y `status: draft | complete`.
- `complete` exige 5 NPC, 5 preguntas y todas con `review.status = approved`.
- La ubicación del NPC es un `spawnId`; las coordenadas las define el módulo de escena (`npcSpawns`). Así contenido y escenario son independientes.
- La apariencia del NPC es un `appearanceVariant` del manifiesto de recursos.
- Validación: `npm run validate:content` (esquema, referencias cruzadas, orden y clasificación de los planetas, gigantes con plataforma atmosférica, ids únicos globales).

## API del núcleo (v1.1)

`GameCore` / `createGameCore(options)` en `src/contracts/session.ts`: el comportamiento normativo está en el comentario del contrato. El núcleo consume `cmd/*`, `world/loaded` y `npc/proximity-*`, y elige la frase de respuesta (`conversation/answered.feedback`) con RNG con semilla.

## Puente motor ↔ UI (v1.2)

`src/contracts/ui-bridge.ts`: `mountUi(ctx)` en `src/ui/index.ts` (ui-engineer) recibe bus, snapshot, contenido, manifiesto, textos (`data/common/ui.json`), `WorldScreenBridge` (implementado por el motor: ancla del bocadillo sobre la cabeza del NPC) y, opcionalmente, `AudioService`. El orquestador conecta `mountUi` en `src/main.ts` al integrar.

## Manifiesto de recursos

`public/assets/manifest.json` (`AssetManifest`) lo mantiene el orquestador agregando las entradas de cada propietario: avatares y robots (character-artist / asset-pipeline) y audio (copia de `public/assets/audio/cues.json`, propiedad de audio-designer). Los slots de color de robot son `primary`, `secondary`, `accent`, `screen` (ver `docs/art/PIPELINE.md`).

## Escena planetaria

Cada módulo implementa `PlanetSceneModule.load()` y devuelve raíz 3D, aparición del jugador, al menos 5 `npcSpawns`, un `CollisionProvider` (altura del suelo, bloqueo y escalón máximo) y ajustes de entorno. El motor gestiona avatar, cámara, NPC y renderizador.

## Recursos

- Normas técnicas de GLB: `docs/art/PIPELINE.md`; las verifica `npm run validate:assets`.
- Avatares: GLB sin animaciones más un `animations.glb` humanoide compartido (`idle`, `walk`, `turn`).
- Robots NPC: base con piezas y paleta (`RobotVariantEntry`) y animaciones compartidas (`idle`, `turn`, `talk`).
- Audio: entradas `AudioCueEntry` (OGG Vorbis) con canal `music` o `sfx`.

## API de depuración

`window.__game` (solo en desarrollo y E2E) permite a QA saltar pantallas, teletransportar al jugador, responder y fijar la semilla aleatoria, para tener pruebas deterministas.
