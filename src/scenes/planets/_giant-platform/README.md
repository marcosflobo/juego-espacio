# Plataforma común de los gigantes

`createGiantPlatformScene(params)` genera, sin GLB ni texturas, la plataforma de investigación atmosférica que comparten Júpiter, Saturno, Urano y Neptuno: los gigantes no tienen superficie sólida, así que el jugador camina sobre una plataforma flotante (simulación educativa).

- Cubierta de 30 × 30 m (esquinas achaflanadas) en rejilla de 0,5 m, con mirador superior a 1,5 m y escalones de 0,5 m. Barandillas sólidas en todo el borde; fuera de la cubierta `groundHeight` devuelve `null`.
- Accesorios científicos: antena giratoria, mástiles de sensores con balizas, consolas con pantallas, telescopio, globo holográfico con las bandas del planeta y cabrestante con sonda descendida a las nubes.
- Entorno por parámetros: bandas de nubes (color, anchura, deriva zonal), niebla, luz, Sol lejano, tormenta ovalada opcional (`storm`) y anillos opcionales (`rings`). El mar de nubes se curva hacia arriba con la distancia en el sombreador para que sea visible por encima de la barandilla.
- Puntos `npc-1`…`npc-5` fijos; `reachableOnPlatform()` verifica la alcanzabilidad con las mismas reglas de radio y escalón que el juego.
- Coste aproximado: ~20 draw calls y ~106 000 triángulos (Júpiter).

## Opciones y reutilización

- `moons?: { radius, azimuth, elevation, color }[]`: cuerpos voxel decorativos,
  fusionados en una malla. Radio en metros de escena; ángulos en radianes,
  acimut desde +Z hacia +X y elevación desde el horizonte. Tamaño y posición
  son ilustrativos, no efemérides. Sin la opción no se crea ninguna malla.
- `storm.height?: number`: desplazamiento vertical en metros sobre `cloudDeckY`;
  por defecto `0.4`. La curvatura del mar se aplica también a la tormenta.
- `bands[].streaks?: { color, coverage, strength }`: vetas zonales periódicas
  incorporadas a los colores de vértice, sin draw calls extra. `coverage` y
  `strength` están en [0, 1]; sin la opción la banda conserva su aspecto anterior.
- `bowlMaterial({ start, reach, rise }, extra?)` está exportado para mallas
  de nubes con vertex colors y sombreado Lambert plano. `start`, `reach` y
  `rise` son metros; `extra` acepta `transparent`, `opacity` y `depthWrite`.
  La deformación se calcula en GPU: desactivar frustum culling si los límites
  de la geometría no abarcan el desplazamiento. Cada material es propiedad del
  consumidor y debe liberarse.
- `markDecorative(object)` marca recursivamente `userData.nonOccluding` y
  desactiva el raycast; solo para objetos lejanos sin colisión. La cubierta,
  las barandillas, consolas y demás elementos cercanos siguen siendo oclusores.
  La colisión transitable sigue gobernada por la rejilla, sin cambios.
