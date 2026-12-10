# Venus: verificación del escenario

Terreno generado en tiempo de ejecución sobre columnas de 0,5 m (rejilla única para render y colisión), sin GLB ni texturas. Llanuras de basalto oscuro con lóbulos de colada (un escalón de 0,5 m), grietas de enfriamiento en el color de vértice, un canal de lava sinuoso, un volcán escudo bajo y escalable y un domo «pancake» (cima plana, laderas abruptas, fosa central y fracturas radiales y concéntricas, como los de las imágenes radar de Magellan). Las escalas son interpretativas: los domos reales miden ~15–65 km de diámetro y hasta ~1,5 km de alto.

Calima naranja densa (niebla corta) y luz difusa cenital: el Sol no se ve como disco desde la superficie. Sin agua, sin vida y sin lunas. En el horizonte, siluetas desvaídas de un gran volcán escudo y de domos planos. La sonda tumbada es genérica, sin logotipos ni réplica de una misión real. La visibilidad está acortada por jugabilidad.

Verificación: `tests/unit/scenes/venus-scene.test.ts` (alcanzabilidad de los 5 NPC, bordes, losas y sonda bloqueadas, espacio abierto ≥3 m junto a cada NPC, determinismo). Capturas: `docs/evidence/f5-02/`.
