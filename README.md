# juego-espacio — Solar System Explorer

Juego para ejecución en local para que niñas y niños conozcan más acerca del universo.

Videojuego educativo 3D (voxel, tercera persona) para navegador. Se explora un planeta del Sistema Solar y se responden las preguntas de robots guía. Funciona sin Internet y sin backend.

> **Estado:** Fase 0 completada (entorno, equipo multiagente y pipelines validados). El juego todavía no es jugable: `npm run dev` muestra el prototipo técnico del motor (spike).

## Requisitos

| Herramienta | Uso | Instalación (macOS) |
|---|---|---|
| Node.js ≥ 22.12 | Juego, pruebas | `brew install node` |
| Blender 5.3 | Producción de modelos 3D (solo desarrollo) | `brew install --cask blender` |
| uv, ffmpeg, vorbis-tools | Producción de audio (solo desarrollo) | `brew install uv ffmpeg vorbis-tools` |

Para **jugar** solo hace falta Node (o Python 3 para servir `dist/`).

## Uso

```sh
npm install
npm run dev            # desarrollo en http://localhost:5173
npm run build          # build de producción en dist/
npm run preview        # sirve dist/ en http://localhost:4173
# Alternativa sin Node, con la build ya hecha:
cd dist && python3 -m http.server 8000
```

## Pruebas y validaciones

```sh
npm test                    # Vitest: reglas, contratos y contenido
npm run e2e                 # Playwright (Chromium y Firefox) sobre la build
npm run validate:content    # contenido científico (esquema y referencias)
npm run validate:assets     # GLB (esqueleto, clips, presupuestos)
uv run --project tools/audio python tools/audio/build.py   # genera y analiza el audio
blender -b --factory-startup -P blender/common/build_test_assets.py -- --out public/assets/test
```

## Documentación

- [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md): requisitos y fases.
- [AGENTS.md](AGENTS.md): reglas para agentes y colaboradores (propiedad de archivos, convenciones, política multiagente).
- [docs/](docs/): decisiones técnicas, contratos, dependencias, presupuesto de rendimiento, tablero, pruebas, licencias y pipeline 3D.
- `.github/agents/` y `.github/skills/`: agentes y Skills de GitHub Copilot.

## Licencia

MIT. Los recursos incluidos se registran en [docs/ASSET_LICENSES.md](docs/ASSET_LICENSES.md).
