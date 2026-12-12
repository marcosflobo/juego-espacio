# F4-02 · Robots exploradores

## Resumen y archivos

Cinco GLB originales completos, una malla y un material, con cuatro slots `COLOR_0`,
rig y sockets canónicos y sin animaciones propias. Generador:
`blender/characters/build_robots.py`. Recursos y manifiesto de integración:
`public/assets/characters/robots/`. Evidencia y comprobación reproducible:
`docs/evidence/f4-02/`.

```sh
blender -b --factory-startup -P blender/characters/build_robots.py -- --out public/assets/characters/robots
npm run validate:assets
```

## Diseño y presupuesto

Todos flotan desde y=0,125 m hasta y=1,125 m en reposo: altura de malla
1,000 m, altura desde el origen/suelo 1,125 m. El máximo de ancho es 0,625 m.
Los accesorios son partes de la malla, no piezas montadas en runtime.

| Variante | Diseño | Triángulos | KiB | Altura desde suelo |
|---|---|---:|---:|---:|
| robot-red | Mensajero: casco ancho, visor, antena en barra y mochila | 266 | 30,47 | 1,125 m |
| robot-ochre | Geólogo: cabeza escalonada, ojos separados, antena doble y herramienta | 242 | 28,41 | 1,125 m |
| robot-white | Auxiliar: cabeza alta, visor cuadrado, cruz y mochila | 270 | 31,31 | 1,125 m |
| robot-teal | Botánico: cabeza ancha, visor horizontal, orejeras y panel solar trasero | 296 | 34,00 | 1,125 m |
| robot-blue | Astrónomo: sensor asimétrico, pantalla, antena parabólica escalonada y mochila | 254 | 29,59 | 1,125 m |

## Interfaces para el orquestador

Sustituir `robotVariants` en `public/assets/manifest.json` por el contenido
exacto de `public/assets/characters/robots/robots.json`:

```json
[
  {"id":"robot-red","base":"assets/characters/robots/robot-red.glb","palette":{"primary":"#c8553d","secondary":"#7a8288","accent":"#f2c14e","screen":"#2a9d8f"}},
  {"id":"robot-ochre","base":"assets/characters/robots/robot-ochre.glb","palette":{"primary":"#d9a441","secondary":"#6b5b4b","accent":"#3d5a80","screen":"#98c1d9"}},
  {"id":"robot-white","base":"assets/characters/robots/robot-white.glb","palette":{"primary":"#eceff1","secondary":"#8d99ae","accent":"#9b5de5","screen":"#00bbf9"}},
  {"id":"robot-teal","base":"assets/characters/robots/robot-teal.glb","palette":{"primary":"#2a9d8f","secondary":"#264653","accent":"#e9c46a","screen":"#f4a261"}},
  {"id":"robot-blue","base":"assets/characters/robots/robot-blue.glb","palette":{"primary":"#3a86ff","secondary":"#5c677d","accent":"#ffbe0b","screen":"#8ac926"}}
]
```

Añadir a `docs/ASSET_LICENSES.md`:

| Recurso | Ruta | Tipo | Origen | Autor | Licencia | Fecha | Notas |
|---|---|---|---|---|---|---|---|
| Robots exploradores red, ochre, white, teal y blue | `public/assets/characters/robots/robot-{red,ochre,white,teal,blue}.glb` | Modelos 3D | Originales, generados por `blender/characters/build_robots.py` | character-artist | MIT (proyecto) | 2026-12-12 | Rig y animaciones de robot compartidos; cuatro slots de color |
| Evidencia visual F4-02 | `docs/evidence/f4-02/{robots-sheet,mars-conversation,jupiter-conversation}.png` | Imágenes | Capturas originales del visor y juego | character-artist | MIT (proyecto) | 2026-12-12 | No se incluyen como recursos del juego |

## Pruebas y resultados

- Blender 5.3.1: dos builds en carpetas distintas idénticas byte a byte,
  incluidos los cinco GLB y `robots.json`.
- `npm run validate:assets`: 16 GLB, 0 errores; los cinco se clasifican como robot.
- Se compararon nombres, padres y transformaciones locales de reposo de los
  nueve huesos contra `assets/test/robot-base.glb`: idénticos.
- Chromium contra Vite local en 4198 con manifiesto temporal: las cinco rutas
  nuevas cargaron en Marte y Júpiter; se abrieron las diez conversaciones,
  sin errores de consola, página ni HTTP. Las capturas son de esa ejecución.
- Se instrumentó temporalmente `RobotLoader` en el navegador: se observaron
  cambios de la orientación de la cabeza en `idle` y `talk` en ambos planetas.
  En el visor, usando el mismo `RobotLoader`, se verificaron los cuatro colores
  recoloreados y movimiento de cabeza en `idle`, `turn` y `talk` para cada
  variante. `check-robots.mjs` reproduce las pruebas con el manifiesto temporal.
- Manifiesto original restaurado byte a byte; servidor 4198 detenido.

## Problemas, pendientes y limitaciones

`turn` funciona al forzarlo en `RobotLoader`, pero **no se observó en la escena
de juego**: `NpcActor.update` solo establece `turning` dentro de `if (talking)`
y `AnimatedRobot.update` prioriza `talk` sobre `turn`. Corresponde al propietario
del motor decidir cuándo reproducir `turn`; no se ha modificado `src/`. Por ello
la verificación de `turn` en juego queda pendiente, aunque el clip sí se ha
probado con las cinco variantes en el visor.

La integración definitiva del manifiesto y del registro de licencias es del
orquestador; no se modificaron esos archivos. No se ha hecho revisión QA independiente.
