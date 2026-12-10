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
