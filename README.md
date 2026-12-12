# juego-espacio — Solar System Explorer

Juego para ejecución en local para que niñas y niños conozcan más acerca del universo.

Videojuego educativo 3D (voxel, tercera persona) para navegador. Se explora un planeta del Sistema Solar y se responden las preguntas de robots guía. Funciona sin Internet y sin backend.

> **Estado:** juego completo. Los ocho planetas son jugables, con seis avatares, cuarenta robots guía y cuarenta preguntas revisadas científicamente. Estado detallado en [docs/TASK_BOARD.md](docs/TASK_BOARD.md).

## Requisitos

| Herramienta | Uso | Instalación (macOS) |
|---|---|---|
| Node.js ≥ 22.12 | Juego, pruebas | `brew install node` |
| Blender 5.3 | Producción de modelos 3D (solo desarrollo) | `brew install --cask blender` |
| uv, ffmpeg, vorbis-tools | Producción de audio (solo desarrollo) | `brew install uv ffmpeg vorbis-tools` |

Para **jugar** solo hace falta Node (o Python 3 para servir `dist/`).

## Jugar en local

```sh
npm ci                 # dependencias (solo la primera vez)
npm run build          # build de producción en dist/
npm run preview        # abre http://localhost:4173 en Chrome, Edge o Firefox
```

Alternativa sin Node, con la build ya hecha: `cd dist && python3 -m http.server 8000` y abre http://localhost:8000.
No abras `dist/index.html` con doble clic (`file://`): el navegador bloquea la carga de modelos y sonidos. Tras la primera instalación no hace falta Internet.

### Cómo se juega

1. Pulsa **Empezar**, elige un explorador o exploradora y un planeta en el mapa del Sistema Solar.
2. Muévete con **W A S D** o las **flechas**. La cámara te sigue en tercera persona.
3. Acércate a un robot para hablar con él. Responde con **1**, **2** o **3**, o con el ratón; **Esc** cierra la ventana.
4. Encuentra a los cinco robots. Con **Terminar partida** verás tus estadísticas. Las partidas no se guardan.

Todo funciona con teclado (**Tab** para recorrer los botones). El volumen de música y efectos está en el panel **Sonido**.

## Desarrollo

```sh
npm install
npm run dev            # servidor de desarrollo en http://localhost:5173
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
