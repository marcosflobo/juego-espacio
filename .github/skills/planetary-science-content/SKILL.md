---
name: planetary-science-content
description: Procedimiento para investigar, redactar y revisar el contenido educativo de un planeta (descripción, datos, NPC, preguntas de tres respuestas, explicaciones y fuentes) en data/content/<planeta>/content.json, con la autoría y la revisión científica independiente separadas. Úsala en cualquier tarea de contenido científico.
---

# Planetary science content

## Cuándo usarla
Para crear, ampliar, corregir o revisar `data/content/<planetId>/content.json`.

## Esquema
- Tipos: `src/contracts/content.ts`. Esquema: `data/schema/content.schema.json`. Plantilla: [template.json](./template.json).
- `status: "draft"` mientras falten NPC o revisiones; `"complete"` exige 5 NPC y 5 preguntas aprobadas.
- Ids en kebab-case: `<planeta>-npc-01..05`, `<planeta>-q-01..05`; `spawnId`: `npc-1..npc-5`.

## Fuentes admitidas (por orden de preferencia)
1. NASA (science.nasa.gov, nssdc.gsfc.nasa.gov *Planetary Fact Sheets*, jpl.nasa.gov, ssd.jpl.nasa.gov).
2. ESA (esa.int), IAU (iau.org).
3. Publicaciones revisadas por pares o instituciones científicas reconocidas.

No valen como fuente única: Wikipedia, blogs ni medios generalistas.

## Procedimiento del autor (`science-author`)
1. Investiga el planeta en fuentes primarias. Anota URL y fecha (`accessed`).
2. Redacta el planeta: `summary` (1–2 frases para el mapa), `description`, `physicalFacts`, `atmosphere`, `topics`.
3. Reparte las 5 preguntas en al menos 4 categorías y en las tres dificultades (al menos una pregunta de dificultad 1 y una de 3).
4. Por pregunta:
   - Una sola respuesta inequívocamente correcta.
   - Dos distractores plausibles pero claramente falsos (nada de «casi cierto» ni respuestas de broma).
   - Las tres respuestas con longitud y estilo parecidos, para que la correcta no destaque.
   - Varía la letra correcta entre preguntas.
   - Explicación de 2–3 frases que añada un dato o el porqué.
   - `verifiedAt` = fecha de la verificación; `review.status = "pending"`.
5. NPC: nombre original y apto para niños, personalidad breve, `greeting` coherente con la plantilla común y `appearanceVariant` provisional (`robot-<color>`).
6. Ejecuta `npm run validate:content` y entrega.

## Reglas de exactitud
- Cifras redondeadas de forma honesta («unos 687 días terrestres»); sin falsa precisión.
- **Datos que cambian con el tiempo** (lunas conocidas, misiones activas, récords): evítalos o añade `timeContext` con fecha y nota.
- Diferencia «se ha observado» de «se cree que» o «hipótesis». No presentes hipótesis como hechos.
- Gigantes: no tienen superficie sólida; nada de «aterrizar» en ellos.
- Unidades del SI y formato español (coma decimal, «°C»).
- Español claro para 12+, con humor amable y nunca condescendiente.

## Procedimiento del revisor (`science-reviewer`)
Solo lectura. Para cada pregunta, verifica en una fuente que consultes tú mismo:
1. La correcta es verdadera.
2. Los distractores son falsos sin matices.
3. No hay ambigüedad ni dependencia de convenciones no explicadas.
4. Los datos temporales están fechados o se han evitado.
5. La explicación es correcta y aporta algo.
6. Las fuentes existen y respaldan lo dicho.
7. Tono y nivel adecuados.

Emite el informe con [review-template.md](./review-template.md). Veredicto por pregunta: `APROBADA | CAMBIOS | RECHAZADA`. El autor aplica los cambios y marca `review` (`status`, `reviewer: "science-reviewer"`, `date`, `notes`).

## Validaciones
`npm run validate:content` en verde; informe del revisor sin preguntas en `CAMBIOS` ni `RECHAZADA`.

## Entregables
`content.json` actualizado, lista de fuentes e informe de revisión.
