# F5-01 · Júpiter y plataforma común de gigantes

Medición: build `VITE_E2E=1`, Chrome del sistema (`channel: 'chrome'`), 1920×1080, 6 s de calentamiento, escena registrada temporalmente en lugar de Marte (cambio revertido).

| Vista | FPS | Frame medio | p95 | Draw calls | Triángulos |
|---|---|---|---|---|---|
| `deck.png` (aparición) | 60,0 | 16,67 ms | 16,70 ms | 22 | 106 110 |
| `great-red-spot.png` (proa, mirando a la mancha) | 60,0 | 16,67 ms | 16,70 ms | 20 | 105 804 |

Sin errores ni avisos de consola. Presupuesto: ≤ 150 draw calls y ≤ 500 000 triángulos.
