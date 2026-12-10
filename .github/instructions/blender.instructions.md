---
name: blender-scripts
description: Reglas para scripts de Blender que generan recursos 3D del juego.
applyTo: "blender/**/*.py"
---

- Ejecuta siempre sin interfaz y de forma reproducible: `blender -b --factory-startup -P <script> -- <args>`. Lee los argumentos después de `--` con `argparse`; nada de rutas absolutas en el código.
- Reutiliza `blender/common/` (vóxeles, rig, animaciones, exportación) en lugar de duplicar lógica. Si necesitas cambiarlo, es tarea del `asset-pipeline`.
- Normas de escala, ejes, esqueleto, nombres de clips y paleta: `docs/art/PIPELINE.md`.
- Tras exportar, ejecuta `npm run validate:assets` y no entregues si falla.
- Solo módulos de la biblioteca estándar y `bpy`/`bmesh`/`mathutils`: no instales paquetes en el Python de Blender.
