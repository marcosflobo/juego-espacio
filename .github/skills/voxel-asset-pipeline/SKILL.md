---
name: voxel-asset-pipeline
description: Procedimiento para producir, exportar y validar recursos 3D voxel (avatares, robots NPC, escenarios y props) con Blender 5.3 headless, Python y GLB, siguiendo las normas del proyecto (escala, ejes, esqueleto canónico, clips compartidos, paleta y presupuestos). Úsala en cualquier tarea que cree o modifique archivos de blender/ o .glb.
---

# Voxel asset pipeline

## Cuándo usarla
Al generar o modificar modelos, rigs, animaciones o escenarios, o al diagnosticar un GLB que no carga o no se anima en el juego.

## Fuente de verdad
- Normas: `docs/art/PIPELINE.md` (escala, ejes, vóxel 0,0625 m en personajes y 0,5 m en escenario, esqueleto, clips, presupuestos).
- Código común (propiedad de `asset-pipeline`, no lo dupliques):

| Módulo | API principal |
|---|---|
| `blender/common/palette.py` | `idx(name)`, `srgb(index)`; la paleta solo crece al final |
| `blender/common/voxel.py` | `box(...)`, `exposed_quads(voxels, merge=True)`, `build_mesh_object(name, parts, size, merge, material)`, `vertex_color_material()` |
| `blender/common/rig.py` | `create_armature()`, `bind_rigid(mesh_obj, arm_obj)` |
| `blender/common/anim.py` | `create_clips(arm)` (`idle`, `walk`, `turn`), `reset_pose(arm)` |
| `blender/common/export.py` | `export_character(path, mesh, arm)`, `export_animations(path, arm)` |
| `tools/validate/validate-glb.mjs` | Reglas en `RULES`; ejecuta `npm run validate:assets` |

- Ejemplo completo y de referencia: `blender/common/build_test_assets.py`.

## Procedimiento
1. Crea tu script en tu ruta (`blender/characters/<id>.py` o `blender/planets/<id>/build.py`), importando `blender/common` como hace `build_test_assets.py` (añade su carpeta a `sys.path`).
2. Modela con `box(...)` sobre un diccionario de vóxeles por pieza; usa índices de paleta, nunca colores sueltos.
3. Personajes: una pieza por hueso, con `bind_rigid` (skinning rígido) y articulaciones en las posiciones canónicas. No muevas las articulaciones para cambiar proporciones: cambia el volumen de las piezas.
4. Exporta:
   - Personaje → GLB sin animaciones.
   - Animaciones humanoides → solo el `animations.glb` compartido (es de `asset-pipeline`; no crees clips por avatar).
   - Escenarios → mallas estáticas fusionadas por chunk; props repetidos en un GLB por tipo, para instanciarlos en el juego.
5. Ejecuta: `blender -b --factory-startup -P <script> -- --out <dir>`. El script debe salir con código ≠ 0 ante error.
6. Valida con `npm run validate:assets` y comprueba el determinismo (dos ejecuciones, mismo `sha256`).
7. Registra el recurso en `docs/ASSET_LICENSES.md` (vía orquestador si no eres el propietario).
8. Comprueba visualmente en el navegador (visor del spike o escena del juego): orientación (+Z delante), escala y animación.

## Diagnóstico rápido
| Síntoma | Causa probable |
|---|---|
| El clip no mueve el modelo | Nombres de hueso distintos (¿puntos en el nombre?) o el modelo no se clonó con `SkeletonUtils.clone` |
| El modelo mira hacia atrás | Modelado mirando a +Y en Blender (debe ser −Y) |
| Gigante o diminuto | Escala no aplicada o tamaño de vóxel incorrecto |
| Colores grises | Falta `COLOR_0` o el material no usa vertex colors |
| Huecos al animar | La pieza no es una envolvente cerrada o está repartida entre huesos |
| Exportación rota en Blender 5.3 | No pases `export_loglevel` (provoca el fallo) |

## Criterios de calidad
Presupuesto cumplido, sin texturas, un solo material, nombres canónicos, determinista y original (no reproducir personajes ni marcas existentes).

## Entregables
Script, GLB generados, salida de `validate:assets` y captura en el navegador.
