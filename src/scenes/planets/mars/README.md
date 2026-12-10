# Mars scene verification

The terrain is generated deterministically at runtime from 0.5 m columns; this shares the engine chunk mesher and rock instancing and needs no GLB or textures. The crater, canyon and distant shield profile are interpretive, not a geographically accurate map. No surface ice is shown.

Verificación: `tests/unit/scenes/mars-scene.test.ts` (alcanzabilidad de los 5 NPC y colisión de rocas). Capturas de referencia: `docs/evidence/f3-02/`.
