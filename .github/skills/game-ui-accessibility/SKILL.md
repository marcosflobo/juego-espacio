---
name: game-ui-accessibility
description: Guía para construir y revisar las pantallas e interfaces de Solar System Explorer (landing, selección de avatar, mapa, HUD, bocadillos, ventana de preguntas, controles de audio, resultados) en HTML/CSS sobre el canvas, con accesibilidad de teclado, legibilidad para 12+ y textos localizados desde data/. Úsala al tocar src/ui, src/styles, src/scenes/map o data/common.
---

# Game UI & accessibility

## Cuándo usarla
Al crear o modificar cualquier pantalla, superposición o texto de interfaz.

## Arquitectura
- Capa DOM (`#ui-root`) sobre el canvas, con `pointer-events` solo en los elementos interactivos.
- Cada pantalla es un módulo con `mount(root, bus, strings)` y `unmount()`. Se suscribe a eventos (`screen/changed`, `session/changed`, `conversation/*`) y emite comandos `cmd/*`. No accede a Three.js salvo `src/scenes/map/`.
- Textos: `data/common/*.json` (interfaz y diálogos) y `data/content/*` (planetas y NPC). Nunca literales en el código.
- Bocadillo del NPC: elemento DOM posicionado proyectando la cabeza del NPC (`Vector3.project`) cada frame; se oculta si queda detrás de la cámara.

## Reglas de diseño
- Resoluciones: 1366×768 y 1920×1080 sin solapes ni scroll.
- Tipografía local (archivo en `public/assets/ui/fonts/`, licencia OFL registrada), ≥ 18 px en el cuerpo de diálogos y ≥ 20 px en las respuestas.
- Contraste WCAG AA (4,5:1 en texto) sobre fondos semiopacos.
- Ventana de preguntas fija abajo: nombre del NPC, pregunta y tres respuestas numeradas `1`, `2`, `3`; foco visible; la opción elegida, claramente marcada.
- Botón de cierre visible y `ESC`. Botón «Terminar partida» siempre accesible en el HUD durante la exploración.
- Animaciones suaves (≤ 250 ms) y respeto de `prefers-reduced-motion`.
- Estética voxel amable: bordes pixelados o redondeados y colores cálidos. Original, sin imitar marcas existentes.

## Teclado
| Contexto | Teclas |
|---|---|
| Pantallas | Tab/Shift+Tab, Enter/Espacio |
| Mapa | ←/→ cambia de planeta en orden, Enter selecciona |
| Conversación | 1/2/3 responden, ESC cierra |
| Exploración | Flechas/WASD (las gestiona el motor) |

## Mapa del Sistema Solar
- Escena Three.js propia: Sol (no seleccionable) y ocho planetas en orden real, con rotación propia.
- Hover y foco: halo, escala ×1,1 suavizada, nombre y `summary`.
- Rótulo visible «Distancias y tamaños no están a escala».

## Validaciones
Capturas Playwright en ambas resoluciones; recorrido completo solo con teclado; contraste comprobado; sin textos fuera de `data/`.

## Entregables
Código, capturas e informe según `AGENTS.md` §4.
