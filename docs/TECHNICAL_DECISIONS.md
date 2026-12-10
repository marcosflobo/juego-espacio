# Decisiones técnicas (ADR)

Formato: contexto → decisión → consecuencias. Estados: `Aceptada`, `Provisional`, `Sustituida por ADR-n`.

## ADR-001 · Motor gráfico: Three.js con WebGL2 — Aceptada (validada en el spike F0-04)

- **Contexto.** El plan pedía comparar Three.js y Babylon.js con dos prototipos. Las necesidades son: GLB con esqueleto, clips compartidos entre modelos, cámara en tercera persona, colisiones simples sobre vóxeles, bundle ligero y facilidad para que los agentes generen código correcto.
- **Comparativa** (investigación documental, diciembre de 2026):

  | Criterio | Three.js 0.187 | Babylon.js 9.x |
  |---|---|---|
  | Bundle mínimo (gzip) | ~150–300 KB | ~400 KB–1 MB+ |
  | Clips compartidos | `AnimationMixer` + nombres de hueso | Redireccionamiento integrado |
  | Colisiones | No incluidas (para vóxeles bastan rejilla y AABB) | Integradas, simples (elipsoide) |
  | Volumen de ejemplos y conocimiento de los LLM | Muy alto | Medio |
  | Licencia | MIT | Apache-2.0 |
  | Riesgo | Cambios frecuentes de API → fijar versión | API extensa y más peso |

- **Decisión.** Three.js **0.187.0 fijado** (`--save-exact`), `WebGLRenderer` (WebGL2). Un único spike de validación con criterios de rechazo sustituye al prototipo doble. Babylon.js queda como alternativa si el spike fallara.
- **Consecuencias.** El controlador de personaje y las colisiones son propios (rejilla y alturas); se actualiza Three.js solo con un ADR. WebGPU se descarta: el navegador integrado no lo ofrece y no aporta nada a este estilo visual.

## ADR-002 · Stack de aplicación — Aceptada

TypeScript 7.0.2 estricto, Vite 8.4.2, UI en HTML/CSS sin framework, Vitest 5.1.2, Playwright 1.65.2 (Chromium y Firefox), Ajv 8.20.0 para el esquema de datos, glTF-Transform 4.5.1 para validar GLB. Node ≥ 22.12 (probado con Node 26). Todas las versiones exactas en `package.json`.

## ADR-003 · Pipeline 3D: Blender headless + Python → GLB — Aceptada (validada en el spike F0-05)

- Blender **5.3.1** (Homebrew cask, `blender` en el PATH), ejecutado con `blender -b --factory-startup -P script.py -- args`, usando el Python 3.13 de Blender.
- Vóxeles con caras ocultas eliminadas, vertex colors (`COLOR_0`) y sombreado plano; sin texturas.
- Un esqueleto humanoide canónico (nombres con guion bajo: Three.js elimina los puntos de los nombres de nodo), skinning rígido por pieza y `animations.glb` compartido (`idle`, `walk`, `turn`).
- Sin compresión Draco (no hace falta incluir decodificadores); meshopt solo si el presupuesto lo exige.
- Normas detalladas en `docs/art/PIPELINE.md`; validación con `npm run validate:assets`.

## ADR-004 · Audio: síntesis en Python + OGG Vorbis — Aceptada (validada en el spike F0-07)

- Generación determinista en build con Python (numpy) en un proyecto `uv` (Python 3.12–3.13; el Python 3.15 del sistema se evita por falta de wheels).
- Masterización con ffmpeg (`loudnorm`) y codificación con **`oggenc`** (libvorbis): el ffmpeg de Homebrew no trae libvorbis y su encoder Vorbis nativo es experimental.
- **OGG Vorbis**: el navegador integrado de VS Code no reproduce Opus ni AAC, y MP3 añade relleno que rompe los bucles. Chrome, Firefox y Edge reproducen Vorbis.
- Reproducción con Web Audio (`AudioBufferSourceNode`, `loop`), desbloqueada por gesto del usuario.
- Se permiten recursos externos CC0 o compatibles con MIT, registrados en `docs/ASSET_LICENSES.md` (D11).

## ADR-005 · Datos de contenido — Aceptada

Un `content.json` por planeta (`data/content/<id>/`) validado con JSON Schema y reglas cruzadas (`tools/content/validate-content.ts`). Textos como `LocalizedText` (`{ "es": … }`). La ubicación de los NPC es un `spawnId` resuelto por la escena; la apariencia, una variante del manifiesto.

## ADR-006 · Equipo multiagente y aislamiento — Aceptada

- 10 perfiles en `.github/agents/`: Avatar Creator y NPC Creator fusionados en `character-artist`; Science dividido en `science-author` y `science-reviewer` (solo lectura).
- Solo el orquestador delega: en el harness Copilot, `chat.subagents.allowInvocationsFromSubagents` está desactivado por defecto.
- Máximo 3 subagentes simultáneos. Código en paralelo en Git worktrees (`../juego-espacio-wt/<tarea>`, rama `wt/<tarea>`), integrados con merge local en `main` (D12; sin PR por ahora, `gh` no está instalado).
- Modelos por perfil como lista ordenada de IDs del catálogo (`gpt-6.2-sol`, `gpt-6.1-terra`, `gpt-6-luna`, `gpt-5.3-codex`). Es provisional hasta confirmar los multiplicadores de coste en el selector (D5).

## ADR-007 · Entrega y ejecución local — Aceptada

`npm run build` genera `dist/` con `base: './'`. Se arranca con `npm run preview` y, como alternativa sin Node, con `python3 -m http.server` dentro de `dist/` (D7). Ninguna URL externa en tiempo de ejecución.

## ADR-008 · Controles, cámara y mapa — Provisional

- Flechas y WASD: adelante y atrás mueven; izquierda y derecha giran con velocidad angular suave. Cámara automática detrás del avatar con amortiguación (D8). Se revisará con pruebas de juego en la Fase 2.
- El mapa del Sistema Solar es una escena 3D con Three.js (D9).
- `pixelRatio` limitado a 1,5.

## ADR-009 · Reglas de presentación de preguntas — Aceptada

Las tres respuestas se barajan una vez por NPC y partida, y el orden se mantiene en cada reintento (D10).

## Resultados de validación de la Fase 0

_Se completa al cierre de la Fase 0._
