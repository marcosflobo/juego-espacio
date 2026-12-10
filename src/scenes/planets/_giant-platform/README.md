# Plataforma común de los gigantes

`createGiantPlatformScene(params)` genera, sin GLB ni texturas, la plataforma de investigación atmosférica que comparten Júpiter, Saturno, Urano y Neptuno: los gigantes no tienen superficie sólida, así que el jugador camina sobre una plataforma flotante (simulación educativa).

- Cubierta de 30 × 30 m (esquinas achaflanadas) en rejilla de 0,5 m, con mirador superior a 1,5 m y escalones de 0,5 m. Barandillas sólidas en todo el borde; fuera de la cubierta `groundHeight` devuelve `null`.
- Accesorios científicos: antena giratoria, mástiles de sensores con balizas, consolas con pantallas, telescopio, globo holográfico con las bandas del planeta y cabrestante con sonda descendida a las nubes.
- Entorno por parámetros: bandas de nubes (color, anchura, deriva zonal), niebla, luz, Sol lejano, tormenta ovalada opcional (`storm`) y anillos opcionales (`rings`). El mar de nubes se curva hacia arriba con la distancia en el sombreador para que sea visible por encima de la barandilla.
- Puntos `npc-1`…`npc-5` fijos; `reachableOnPlatform()` verifica la alcanzabilidad con las mismas reglas de radio y escalón que el juego.
- Coste aproximado: ~20 draw calls y ~106 000 triángulos (Júpiter).
