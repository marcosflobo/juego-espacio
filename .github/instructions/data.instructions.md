---
name: content-data
description: Reglas para los archivos de datos del juego (contenido científico y textos).
applyTo: "data/**/*.json"
---

- El esquema manda: `data/schema/*.schema.json` y `src/contracts/content.ts`. No añadas campos que no estén en el esquema; pide el cambio al orquestador.
- Todo texto visible es un objeto localizado `{ "es": "..." }`.
- Contenido científico: sigue la Skill `planetary-science-content`; las preguntas nuevas o modificadas vuelven a `review.status: "pending"`.
- Ejecuta `npm run validate:content` antes de entregar.
