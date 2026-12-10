# Tierra: escenario

Terreno generado en tiempo de ejecución sobre columnas de 0,5 m (rejilla única para render y colisión), sin GLB ni texturas. Paisaje natural simulado de latitudes medias a primera hora de la tarde:

- **Pradera** con suaves ondulaciones de un escalón, hierba, flores silvestres y una colina escalonada al suroeste; senderos de tierra unen la salida con los cinco NPC.
- **Borde de bosque** al oeste (coníferas y frondosas en vóxeles, instanciadas); algunas frondosas empiezan a amarillear (inicio del otoño, guiño a las estaciones).
- **Costa** al este con playa y una **ensenada**; el agua (superficie animada, tono según profundidad) es siempre no transitable.
- **Acantilado estratificado** al norte: capas sedimentarias inclinadas ≈7° y desplazadas por una falla normal (guiño a la tectónica de placas), con bloques caídos al pie.
- **Cielo azul** con Sol bajo (halo), nubes de vóxeles que derivan despacio y la **Luna** creciente (~74° del Sol, el lado iluminado mira al Sol; mismo tamaño aparente que el Sol). Montañas nevadas y colinas desvaídas en el horizonte; mar abierto al este.
- Estación meteorológica automática y tienda de campaña genéricas, sin marcas.

Las escalas son interpretativas (el Sol y la Luna se ven mayores que los ~0,5° reales). La luz direccional viene del acimut del Sol, algo más alta que el disco para que la pradera no quede en penumbra.

Las nubes, el cielo, el horizonte, el mar, la hierba, las flores y las copas de los árboles se excluyen de los rayos de línea de visión del motor (no pueden quedar entre la cámara de conversación y el NPC; las copas están a ≥5 m) para mantener 60 FPS durante las conversaciones.

Verificación: `tests/unit/scenes/earth-scene.test.ts`. Capturas: `docs/evidence/f5-02b/`.
