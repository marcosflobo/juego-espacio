# Pipeline de recursos voxel (Blender → GLB)

Normas técnicas compartidas para todo recurso 3D. Propietario: asset-pipeline. Cualquier cambio en estas normas o en el rig base se propone antes al orquestador.

## Escala, ejes y orientación

- 1 unidad = 1 m. En Blender Z es arriba; se exporta con `export_yup` (glTF Y arriba).
- Personajes: origen en el centro de los pies (suelo en Z = 0). Miran a **-Y en Blender**, que es **+Z en glTF/three.js**. El lado izquierdo del personaje es +X en Blender (sufijo `_L`).
- Vóxel de personaje: **0,0625 m**. Altura de avatar: 1,6–1,75 m (≈ 26–28 vóxeles). Vóxel de escenario: **0,5 m** (escalón máximo transitable: 1 vóxel). Props de escenario: 0,125–0,25 m.

## Geometría y color

- Modelo voxel = diccionario `{(x, y, z): índice_paleta}`; el vóxel `(x, y, z)` ocupa `[x, x+1] · tamaño` en cada eje.
- `blender/common/voxel.py` genera solo caras expuestas (ocultas eliminadas), en quads, y por defecto fusiona caras coplanares contiguas del mismo color (greedy meshing, ≈10× menos triángulos; puede crear uniones en T dentro de una pieza). Desactivable con `merge=False`.
- Cada pieza (parte del cuerpo) es una envolvente cerrada independiente, para que no aparezcan huecos al animar.
- Color: atributo de vértice `Color` (esquina, sRGB) → `COLOR_0`, tomado de la paleta compartida `blender/common/palette.py`. Sombreado plano. **Un material por modelo** (`voxel_palette`, rugosidad 0,9, metal 0, una sola cara). **Sin texturas.**
- La paleta solo crece al final: los modelos guardan índices.

## Esqueleto humanoide canónico

Definido en `blender/common/rig.py` (fuente de verdad). Nombres con guion bajo, **nunca puntos** (three.js elimina los puntos de los nombres de nodo):

```
root
└─ hips
   ├─ spine ─ chest ─┬─ neck ─ head
   │                 ├─ upperarm_L ─ forearm_L ─ hand_L
   │                 └─ upperarm_R ─ forearm_R ─ hand_R
   ├─ thigh_L ─ shin_L ─ foot_L
   └─ thigh_R ─ shin_R ─ foot_R
```

- Pose de reposo idéntica para todos los avatares: de pie, brazos rectos hacia abajo. Articulaciones sobre la rejilla de 0,0625 m (cadera 0,6875 m, hombros x = ±0,375 m, z = 1,21875 m; piernas x = ±0,15625 m).
- Las proporciones de cada avatar pueden variar (anchura, pelo, accesorios) sin mover las articulaciones.
- **Skinning rígido**: cada pieza voxel pesa 100 % en un único hueso (grupo de vértices con el nombre del hueso). Sin deformaciones.

## Robot NPC canónico (base técnica)

`blender/common/robot.py` define el rig independiente del humanoide. Base flotante: evita locomoción de ruedas específica del terreno y permite desplazamiento por código; el origen es el punto del suelo bajo el centro. Altura de prueba 18 vóxeles = 1,125 m, incluyendo antena. El modelo mira a −Y en Blender (+Z en glTF), izquierda +X, vóxel 0,0625 m, piezas cerradas con peso rígido 1.0; una malla, un material y sin texturas. Es una maqueta técnica, no el diseño final.

```
root
├─ body ─┬─ head ─ antenna
│        ├─ arm_L ─ hand_L
│        └─ arm_R ─ hand_R
└─ base
```

Articulaciones en reposo, cabezas en unidades de vóxel Blender `(x,y,z)`: root `(0,0,0)`, body `(0,0,5)`, head `(0,0,11)`, antenna `(0,0,16)`, arm_L `(4,0,10)`, hand_L `(4,0,7)`, arm_R `(-4,0,10)`, hand_R `(-4,0,7)`, base `(0,0,2)`. Colas y orientaciones exactas: `BONES` en `robot.py`. No modificar las articulaciones en variantes; animaciones por nombre como en humanoides.

### Sockets y piezas

Nodos vacíos únicos, exportados como hijos de huesos, con posiciones **de reposo en espacio Blender del rig**:

| Nodo | Hueso padre | Posición (vóxeles) | Uso |
|---|---|---|---|
| `socket_head` | `head` | `(0,0,11)` | cabeza alternativa |
| `socket_screen` | `head` | `(0,-3,14)` | pantalla frontal |
| `socket_accessory` | `body` | `(0,3,9)` | accesorio trasero |

Adjuntar la raíz de la pieza al nodo con identidad local; la transformación del socket exportado (incluida su rotación local respecto al hueso) es la fuente de verdad: autorar la pieza en ese espacio. Los sockets siguen a los huesos animados. La maqueta incluye cabeza, antena y pantalla integradas: sustituirlos requiere retirar de una **copia** de la geometría los triángulos rígidamente asignados a `head`/`antenna` para la cabeza, o los triángulos del slot `screen` para la pantalla, antes de adjuntar el reemplazo. El artista puede diseñar una base sin esas piezas en futuras variantes; no hay ocultación automática por socket. Piezas adicionales implican sus propios draw calls.

### Slots de paleta

Un único material y `COLOR_0`: cada cara usa exactamente uno de estos colores sRGB de la paleta común, como identificador de slot y color inicial. Sin sombras horneadas ni otros colores en el robot base; los cuatro valores deben seguir siendo distintos.

| Slot `RobotVariantEntry.palette` | Paleta | sRGB hex |
|---|---|---|
| `primary` | `suit_white` | `#E8ECEF` |
| `secondary` | `suit_grey` | `#8A949C` |
| `accent` | `accent_yellow` | `#F2C230` |
| `screen` | `suit_teal` | `#2A9D8F` |

En runtime, clonar la geometría por variante, identificar una sola vez cada vértice por su color **original** y guardar el índice de slot antes de sobrescribir `COLOR_0`; nunca clasificar a partir de colores ya modificados. Los valores glTF/Three.js son RGB lineales: convertir los hex sRGB a lineal con `THREE.Color` (gestión de color habilitada) y comparar con tolerancia de cuantización `1/65535` por canal; convertir también el hex del override con `THREE.Color` y escribir RGB lineal. Conservar alfa. Sin override se usa el valor original. Marcar el atributo modificado (`needsUpdate`); no modificar geometría compartida entre variantes. El código de recoloreado corresponde al motor y aún no está implementado. Este método conserva un draw call para la base, pero exige colores identificadores únicos y copia de geometría por paleta; no permite sombreado arbitrario por vértice sin cambiar el contrato.

### Clips y ficheros de robot

`robot-animations.glb` contiene solo nodos del rig y clips `idle` (2 s), `turn` (1 s), `talk` (1 s), in-place, bucle cerrado, 24 fps. El juego aplica traslación y giro al objeto raíz. `robot-base.glb` contiene rig, skin y sockets sin animaciones. Límites: robot ≤ 3.000 triángulos y ≤ 200 KiB; animaciones ≤ 200 KiB. La regla de robot se aplica a skins con huesos distintivos `body`, `base` o `antenna`, y al nombre `robot-base.glb`; el archivo de animaciones se identifica por nombre exacto.

```sh
blender -b --factory-startup -P blender/common/build_robot_test_assets.py -- --out public/assets/test
```

## Animaciones

- Clips `idle` (2 s), `walk` (ciclo de 1 s) y `turn` (1 s, en el sitio, sin girar la raíz). Todos en bucle (último fotograma = primero), **24 fps**, definidos en `blender/common/anim.py`.
- Desplazamiento y giro del personaje los aplica el juego, no los clips (in-place).

## Organización de ficheros

| Fichero | Contenido |
|---|---|
| `<avatar>.glb` | malla + armadura (`rig`), **sin animaciones** |
| `animations.glb` | armadura + clips, **sin mallas** (compartido por todos los avatares) |

El juego carga `animations.glb` una vez y reproduce sus clips sobre cualquier avatar (los canales apuntan a nodos con los nombres canónicos).

## Presupuestos (validados automáticamente)

| Recurso | Límite |
|---|---|
| Personaje (fichero con skin) | ≤ 5.000 triángulos, ≤ 300 KB |
| `animations.glb` | ≤ 200 KB |

Las reglas viven en el objeto `RULES` de `tools/validate/validate-glb.mjs`.

## Comandos

```sh
# Recursos de prueba (public/assets/test/)
blender -b --factory-startup -P blender/common/build_test_assets.py -- --out public/assets/test

# Validación de todos los GLB de public/assets
npm run validate:assets
```

- Todo recurso se genera por script, sin interfaz. Los scripts son deterministas: dos ejecuciones producen ficheros idénticos byte a byte (comprobado con Blender 5.3.1).
- Los scripts salen con código ≠ 0 si fallan (`sys.exit(1)`), para poder encadenarlos.
- Exportación: `blender/common/export.py` (`export_character`, `export_animations`). Opciones verificadas contra Blender 5.3.1.
