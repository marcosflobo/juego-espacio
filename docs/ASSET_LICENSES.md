# Registro de recursos y licencias

Todo recurso incluido en el juego (modelo, textura, sonido, música, tipografía, imagen) debe figurar aquí **antes** de integrarse. La licencia del proyecto es MIT; solo se aceptan recursos originales o con licencia compatible (CC0, CC-BY con atribución, OFL para tipografías, MIT/BSD).

| Recurso | Ruta | Tipo | Origen | Autor | Licencia | Fecha | Notas |
|---|---|---|---|---|---|---|---|
| Avatar de prueba A | `public/assets/test/avatar-a.glb` | Modelo 3D | Generado por `blender/common/build_test_assets.py` | asset-pipeline | MIT (proyecto) | 2026-12-10 | Solo para validar el pipeline; no se distribuye en la versión final |
| Avatar de prueba B | `public/assets/test/avatar-b.glb` | Modelo 3D | Ídem | asset-pipeline | MIT (proyecto) | 2026-12-10 | Ídem |
| Animaciones humanoides de prueba | `public/assets/test/animations.glb` | Animación | Ídem | asset-pipeline | MIT (proyecto) | 2026-12-10 | Ídem |
| Robot NPC base de prueba | `public/assets/test/robot-base.glb` | Modelo 3D | Generado por `blender/common/build_robot_test_assets.py` | asset-pipeline | MIT (proyecto) | 2026-12-10 | Base técnica; el diseño final es de character-artist |
| Animaciones de robot de prueba | `public/assets/test/robot-animations.glb` | Animación | Ídem | asset-pipeline | MIT (proyecto) | 2026-12-10 | `idle`, `turn`, `talk` |
| Exploradores 1–6 (Luna, Sol, Ariel, Noa, Vega, Kai) | `public/assets/characters/explorer-{1..6}.glb` | Modelos 3D | Originales, generados por `blender/characters/build_avatars.py` | character-artist | MIT (proyecto) | 2026-12-10 | Rig y animaciones compartidos |
| Miniaturas de exploradores | `public/assets/characters/explorer-{1..6}.png` | Imágenes | Render original del mismo script | character-artist | MIT (proyecto) | 2026-12-10 | 256×256 |
| Robots exploradores red, ochre, white, teal y blue | `public/assets/characters/robots/robot-{red,ochre,white,teal,blue}.glb` | Modelos 3D | Originales, generados por `blender/characters/build_robots.py` | character-artist | MIT (proyecto) | 2026-12-12 | Rig y animaciones de robot compartidos; cuatro slots de color (ADR-010) |
| Bucle ambiental de prueba | `public/assets/audio/test/ambient-test.ogg` | Música | Generado por `tools/audio/gen_ambient.py` | audio-designer | MIT (proyecto) | 2026-12-10 | Síntesis original, sin muestras externas |
| Efecto `ui-confirm` | `public/assets/audio/test/ui-confirm.ogg` | Efecto | Generado por `tools/audio/gen_sfx.py` | audio-designer | MIT (proyecto) | 2026-12-10 | Ídem |
| Música de Marte | `public/assets/audio/mars/music.ogg` | Música | Síntesis original de `tools/audio/music.py` | audio-designer | MIT (proyecto) | 2026-12-10 | Sin muestras externas |
| Música de Mercurio, Venus, Tierra, Júpiter, Saturno, Urano y Neptuno | `public/assets/audio/<planeta>/music.ogg` | Música | Síntesis original de `tools/audio/music.py` | audio-designer | MIT (proyecto) | 2026-12-10 | Sin muestras externas; un bucle por planeta |
| Efectos de juego (`ui-confirm`, `ui-back`, `answer-correct`, `answer-wrong`, `npc-greet`, `game-end`) | `public/assets/audio/sfx/*.ogg` | Efectos | Síntesis original de `tools/audio/gen_sfx.py` | audio-designer | MIT (proyecto) | 2026-12-10 | Sin muestras externas |

## Dependencias de software incluidas en el bundle

| Paquete | Versión | Licencia |
|---|---|---|
| three | 0.187.0 | MIT |
