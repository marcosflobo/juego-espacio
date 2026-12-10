# SOLAR SYSTEM EXPLORER
## Plan de implementación del videojuego

**Versión:** 1.1 (Fase 0 completada; ver `docs/TECHNICAL_DECISIONS.md`)  
**Entorno de desarrollo:** Visual Studio Code + GitHub Copilot  
**Modelos:** LLM de OpenAI disponibles en GitHub Copilot  
**Tipo de proyecto:** videojuego educativo 3D para navegador  
**Tecnología:** TypeScript, HTML y CSS  
**Motor gráfico:** Three.js 0.187 (WebGL2), validado en la Fase 0 (ADR-001)  
**Producción 3D:** Blender + Python + exportación GLB  
**Modalidad:** funcionamiento local, sin backend y sin conexión a Internet durante el juego  
**Idioma inicial:** español  
**Público objetivo:** niños y niñas de 12 años en adelante  
**Estilo visual:** voxel, colorido, amable y acogedor  
**Perspectiva:** tercera persona  
**Metodología:** desarrollo incremental mediante agentes especializados y trabajo paralelo.

---

# 1. Objetivo del proyecto

Desarrollar un videojuego educativo de exploración que permita conocer el Sistema Solar mediante una experiencia interactiva.

El jugador elegirá un avatar y podrá explorar diferentes planetas del Sistema Solar. Durante la exploración encontrará personajes NPC (personajes no controlados por el jugador) que actuarán como guías educativos y le formularán preguntas relacionadas con el planeta que está visitando.

El propósito principal es que el jugador aprenda sobre astronomía, los planetas, sus características, sus satélites, sus fenómenos naturales y la exploración espacial de una manera entretenida y accesible.

El juego debe despertar la curiosidad científica y fomentar el interés por seguir aprendiendo sobre el espacio.

El juego no debe convertirse en un cuestionario convencional. La exploración tridimensional, los escenarios y la interacción con los personajes deben constituir el centro de la experiencia.

# 2. Alcance y reglas generales

## 2.1. Contenido inicial

El juego incluirá los ocho planetas del Sistema Solar:

1. Mercurio.
2. Venus.
3. Tierra.
4. Marte.
5. Júpiter.
6. Saturno.
7. Urano.
8. Neptuno.

El Sol aparecerá en el mapa de selección, pero no será seleccionable como planeta.

Los planetas enanos, satélites naturales, asteroides y cometas podrán incorporarse en futuras ampliaciones.

Cada partida se desarrollará en un único planeta, elegido por el jugador.

## 2.2. Funcionamiento general

- Será un juego para un único jugador.
- No habrá competición contra otros jugadores.
- No se guardará el progreso de las partidas.
- No existirá persistencia de estadísticas entre sesiones.
- Cada nueva partida comenzará desde cero.
- El juego funcionará completamente en local.
- No necesitará conexión a Internet durante su ejecución.
- No tendrá backend ni dependerá de servicios externos.
- Todos los recursos gráficos, sonoros y de datos necesarios estarán incluidos en el proyecto.

Las operaciones necesarias para desarrollar y construir el proyecto podrán requerir Internet, por ejemplo, para instalar dependencias. Sin embargo, la versión entregada del videojuego no dependerá de Internet para funcionar.

## 2.3. Restricciones de edad e idioma

El juego estará diseñado para niños y niñas de 12 años en adelante.

La primera versión utilizará español como idioma principal.

Todos los textos, diálogos, preguntas, respuestas y explicaciones deberán estar redactados en español.

La estructura del contenido deberá permitir incorporar otros idiomas en futuras versiones sin modificar la lógica del juego.

El tono será amable, entretenido y ocasionalmente humorístico, sin ridiculizar al jugador.

## 2.4. Precisión científica

La finalidad del juego es educativa. Por tanto, la fidelidad científica debe tener prioridad sobre las licencias artísticas.

Las representaciones visuales podrán simplificar determinados aspectos para facilitar la experiencia, pero no deberán introducir errores científicos importantes.

Se tendrán en cuenta las siguientes reglas:

- Los escenarios deberán respetar las características físicas generales de cada planeta.
- No se presentarán como habitables planetas que no lo son.
- Los planetas gigantes no tendrán superficies sólidas transitables.
- Las distancias y tamaños representados en el mapa del Sistema Solar deberán identificarse como esquemáticos cuando no estén a escala.
- No se presentarán hipótesis científicas como hechos demostrados.
- No se inventarán datos, descubrimientos, misiones espaciales ni características planetarias.
- Las preguntas y respuestas deberán estar contrastadas con fuentes científicas fiables.

Las fuentes de referencia deberán priorizar organismos y publicaciones científicas como NASA, ESA, IAU y otras instituciones científicas reconocidas.

# 3. Experiencia de juego y flujo principal

## 3.1. Landing

Primera pantalla del juego.

Incluirá:

- Imagen o composición visual de portada.
- Título del juego.
- Botón EMPEZAR.

Al pulsar EMPEZAR, se accederá a la selección del avatar.

## 3.2. Selección del avatar

Se mostrarán seis personajes originales que el jugador podrá elegir.

Cada personaje tendrá una apariencia diferente, siguiendo criterios de diversidad visual:

- Diferentes tonos de piel.
- Diferentes rasgos físicos.
- Diferentes peinados.
- Diferentes vestimentas y trajes de exploración.
- Diferentes constituciones corporales.

Todos tendrán exactamente las mismas capacidades y posibilidades de juego.

La elección será exclusivamente estética y no afectará a la jugabilidad.

Los seis avatares utilizarán una base técnica compartida, incluyendo un esqueleto y un conjunto de animaciones comunes, siempre que resulte compatible con la diversidad visual buscada.

## 3.3. Selección del planeta

Después de elegir el avatar, se mostrará el mapa interactivo del Sistema Solar.

El jugador podrá seleccionar cualquiera de los ocho planetas disponibles.

Al seleccionar un planeta, se mostrará su nombre y una breve descripción introductoria.

La selección dará paso a la pantalla de exploración correspondiente.

## 3.4. Exploración

El avatar aparecerá en una ubicación inicial del escenario del planeta seleccionado.

El jugador podrá desplazarse libremente por los caminos y zonas transitables.

Durante la exploración encontrará cinco personajes NPC que podrán formularle preguntas.

## 3.5. Finalización

El jugador podrá finalizar la partida en cualquier momento mediante un botón de «Terminar partida».

Se mostrará una pantalla final con su avatar y las estadísticas de la sesión.

# 4. Diseño visual, cámara y movimiento

## 4.1. Estilo artístico

El juego tendrá una estética voxel o de bloques, en un entorno tridimensional.

El estilo deberá ser:

- Amable.
- Colorido.
- Acogedor.
- Simpático.
- Visualmente atractivo.
- Fácil de entender.

La estética podrá inspirarse en los juegos de exploración con entornos de bloques, sin reproducir directamente personajes, texturas, logotipos o recursos protegidos de otros videojuegos.

## 4.2. Cámara

La cámara utilizará una perspectiva en tercera persona, situada detrás y ligeramente por encima del avatar.

El avatar deberá permanecer visible durante todo el desplazamiento.

La cámara seguirá al personaje manteniendo una distancia y un ángulo adecuados para proporcionar una visión clara del terreno.

Los giros deberán ser naturales y permitir observar parte del perfil del avatar cuando cambie de dirección.

Se evitarán movimientos bruscos de cámara y cambios inesperados de perspectiva.

## 4.3. Movimiento

El avatar se desplazará utilizando las teclas de flechas del cursor.

El movimiento deberá ser fluido y adaptarse al terreno.

El escenario deberá incorporar colisiones para impedir que el personaje atraviese elementos sólidos.

Durante las conversaciones, el movimiento quedará bloqueado.

## 4.4. Escenarios

Cada planeta tendrá un escenario propio que represente sus características.

Se utilizarán elementos del terreno, colores, iluminación, atmósfera y efectos ambientales adecuados al planeta.

Los escenarios deberán ser reconocibles y visualmente diferentes entre sí.

No se utilizará el mismo escenario cambiando únicamente los colores o las texturas.

### Consideraciones específicas

**Mercurio, Venus, Tierra y Marte**

Se representarán entornos con superficies sólidas y características geológicas y ambientales propias.

**Júpiter, Saturno, Urano y Neptuno**

No se representarán como planetas con suelo sólido sobre el que el avatar pueda caminar.

Se utilizará una plataforma o vehículo científico de exploración atmosférica que permita al jugador desplazarse por un entorno de observación.

El jugador seguirá controlando su avatar en tercera persona. La plataforma podrá incorporar elementos visuales, pantallas y sensores que permitan observar el planeta.

Se utilizará una solución técnica y visual reutilizable para los cuatro planetas, adaptando su apariencia y ambientación a cada uno.

La representación deberá dejar claro que se trata de una simulación educativa y que estos planetas no tienen una superficie sólida transitable.

# 5. Mapa interactivo del Sistema Solar

El mapa será una representación visual del Sistema Solar que se utilizará para seleccionar el planeta que se desea explorar.

## 5.1. Diseño

El mapa incluirá:

- El Sol.
- Los ocho planetas.
- Un fondo espacial.
- Elementos decorativos que contribuyan a representar el Sistema Solar.

La disposición de los planetas respetará su orden real respecto al Sol:

Mercurio, Venus, Tierra, Marte, Júpiter, Saturno, Urano y Neptuno.

La representación será artística y esquemática, no una representación a escala de las distancias ni de los tamaños relativos.

## 5.2. Elementos interactivos

Los planetas deberán representarse como elementos gráficos independientes del fondo.

Cada planeta tendrá una animación que simule una rotación sobre su propio eje.

Cuando el ratón pase por encima de un planeta:

- Se destacará mediante un halo de luz.
- Aumentará ligeramente su tamaño.
- Mostrará su nombre.
- Podrá mostrar una breve descripción.

Al hacer clic, quedará seleccionado.

La selección también deberá poder realizarse mediante teclado.

Los efectos de interacción deberán ser suaves y consistentes.

# 6. Personajes del juego

## 6.1. Avatares del jugador

Se generarán seis personajes originales que representarán a exploradores espaciales.

Para facilitar la implementación y mantener la coherencia visual, se utilizará un modelo humanoide voxel de referencia, compartiendo:

- Esqueleto.
- Rigging.
- Animaciones.
- Proporciones básicas compatibles.

Los seis avatares tendrán variaciones visuales mediante:

- Tonos de piel.
- Rasgos faciales.
- Peinados.
- Vestimenta.
- Colores de los trajes.
- Accesorios.

Los seis personajes tendrán exactamente las mismas capacidades y posibilidades de juego.

No se creará un sistema de animaciones independiente para cada avatar si puede evitarse mediante la reutilización del mismo rig.

## 6.2. Personajes NPC

Los NPC serán pequeños robots exploradores originales que actuarán como guías educativos.

Para facilitar la producción, se utilizará un modelo base de robot reutilizable, con variaciones visuales que permitan diferenciar a los personajes.

Las variaciones podrán incluir:

- Colores.
- Formas de cabeza.
- Pantallas.
- Accesorios.
- Elementos distintivos.
- Personalidades y nombres.

Cada NPC estará asociado a un planeta y tendrá preguntas relacionadas con las características y conocimientos científicos de ese planeta.

Se crearán cinco NPC por planeta, cuarenta en total.

Cada NPC tendrá una única pregunta asociada en la primera versión.

Los NPC deberán tener:

- Identificador único.
- Nombre.
- Planeta asociado.
- Descripción.
- Apariencia visual.
- Personalidad.
- Ubicación dentro del escenario.
- Frase de presentación.
- Una pregunta asignada.

Los modelos 3D deberán disponer de animaciones para permanecer de pie, girar y orientarse hacia el avatar del jugador.

Las animaciones se reutilizarán siempre que sea posible.

# 7. Interacción con los personajes NPC

## 7.1. Inicio de la interacción

La interacción comenzará automáticamente cuando el avatar entre en una distancia de proximidad configurable respecto a un personaje NPC.

Cuando comience:

1. El NPC girará para orientarse hacia el avatar.
2. Se iniciará la conversación.
3. Aparecerá un bocadillo sobre el NPC con el mensaje:

   «Hola, soy X, y tengo una pregunta para ti».

4. Se mostrará la ventana de preguntas en la parte inferior de la pantalla.

## 7.2. Presentación de la pregunta

La ventana de preguntas incluirá:

- Nombre del NPC.
- Texto de la pregunta.
- Tres posibles respuestas.

El jugador deberá seleccionar una de las respuestas.

Podrá hacerlo utilizando el ratón o las teclas numéricas 1, 2 y 3.

Las tres respuestas deberán presentarse de forma clara y legible.

## 7.3. Respuesta correcta

Cuando el jugador responda correctamente:

- El NPC mostrará una frase de felicitación.
- Se mostrará una explicación breve de la respuesta correcta.
- Se registrará el personaje como descubierto.
- Se registrará la pregunta como superada.
- Se actualizarán las estadísticas.
- Se asignarán los puntos correspondientes.

Si vuelve a encontrarse con ese NPC durante la misma partida, este le dirá:

«Ya hemos hablado, continúa tu camino para encontrar nuevo conocimiento».

No volverá a formular la misma pregunta.

## 7.4. Respuesta incorrecta

Cuando el jugador responda incorrectamente:

- El NPC mostrará una de las frases disponibles para respuestas incorrectas.
- La respuesta correcta no se revelará inmediatamente.
- Se volverá a mostrar la misma pregunta.
- Se ofrecerán exactamente las mismas tres posibles respuestas.
- El jugador podrá seguir intentándolo.

No habrá penalizaciones ni se restarán puntos.

## 7.5. Sistema de puntuación

La puntuación dependerá del número de intentos:

| Resultado | Puntos |
|---|---:|
| Acierta en el primer intento | 5 |
| Acierta en el segundo intento | 3 |
| Acierta en el tercer intento | 1 |
| Acierta en el cuarto intento o posteriores | 0 |

El jugador podrá seguir intentándolo indefinidamente.

Los puntos se asignarán una única vez, al responder correctamente.

No se restarán puntos por las respuestas incorrectas.

## 7.6. Proximidad y cancelación

La interacción comenzará cuando el avatar entre en una distancia de proximidad configurable respecto al NPC.

La distancia se definirá mediante unidades del entorno tridimensional.

Durante la conversación, el movimiento del avatar quedará bloqueado.

El jugador podrá cancelar voluntariamente la conversación mediante:

- Tecla ESC.
- Botón visible de cierre.

Si cierra una conversación sin responder correctamente:

- El NPC conservará la pregunta pendiente.
- Se conservará el número de intentos realizados.
- No se asignarán puntos.

Al volver a acercarse al NPC se retomará la pregunta pendiente.

Si el jugador cierra la conversación mientras permanece dentro del radio de proximidad, la interacción no volverá a iniciarse automáticamente. Para volver a interactuar deberá salir del radio y entrar de nuevo.

Una vez respondida correctamente la pregunta, el NPC quedará registrado como descubierto durante el resto de la partida.

# 8. Diálogos

## 8.1. Frases para respuestas correctas

El NPC utilizará aleatoriamente una de las siguientes frases:

- ¡Enhorabuena! Has acertado. Puedes seguir explorando.
- ¡Muy bien! Veo que has estado prestando atención a los detalles.
- Científicamente hablando, tu razonamiento es impecable. Te concedo el punto.
- ¡Has dado en el clavo! Un clavo metafórico, por supuesto, pero un clavo al fin y al cabo.
- Es un argumento sólido. De hecho, es justo lo que habría dicho yo... si hubiera pensado tres segundos más.

## 8.2. Frases para respuestas incorrectas

El NPC utilizará aleatoriamente una de las siguientes frases:

- Mmm... no es esa. ¿Quieres intentarlo de nuevo?
- ¡Buena tentativa! Puede que se te haya escapado alguna pista.
- Interesante teoría, aunque los hechos apuntan a otra respuesta.
- ¡Vaya! Esa no me la esperaba. Pero no es la correcta. ¡Vamos otra vez!
- No exactamente. Piensa en lo que sabes de este planeta y vuelve a intentarlo.

Las frases deberán mantener un tono amable, divertido y ligeramente irónico, sin ridiculizar ni menospreciar al jugador.

Las personalidades individuales de los NPC podrán aportar variaciones en los diálogos.

# 9. Interfaz de conversación y preguntas

La presentación del NPC y la pregunta utilizarán elementos gráficos diferenciados.

## 9.1. Bocadillo del NPC

El NPC mostrará un bocadillo encima de su cabeza con su frase de presentación.

Deberá integrarse visualmente en el estilo del juego.

## 9.2. Ventana de preguntas

Se mostrará una ventana fija en la parte inferior de la pantalla con:

- Nombre del NPC.
- Pregunta.
- Tres respuestas seleccionables.

Las respuestas aparecerán en elementos visuales diferenciados.

El jugador podrá seleccionarlas mediante el ratón o las teclas 1, 2 y 3.

La respuesta seleccionada tendrá un indicador visual claro.

La ventana deberá mantener una posición y un diseño consistentes, independientemente de dónde estén situados el jugador y el NPC.

La legibilidad tendrá prioridad sobre los efectos decorativos.

Mientras la ventana esté abierta, el avatar no podrá desplazarse.

# 10. Música y efectos de sonido

Cada planeta tendrá su propia ambientación sonora.

## 10.1. Música

Cada planeta tendrá una composición musical original que se reproducirá en bucle durante la exploración.

La música deberá reflejar las características y la personalidad del planeta.

No todos los planetas tendrán necesariamente una música animada. Podrán existir ambientes tranquilos, misteriosos, épicos o contemplativos.

## 10.2. Efectos ambientales

Podrán incorporarse sonidos relacionados con:

- Fenómenos atmosféricos.
- Actividad geológica.
- Vehículos y equipos de exploración.
- Robots y maquinaria.
- Otros elementos característicos del planeta.

La ambientación sonora deberá respetar las características físicas de cada entorno.

Por ejemplo, no se presentarán sonidos de animales en planetas donde no se conoce vida animal ni se simulará que el sonido se propaga por el vacío espacial.

Los efectos utilizados para representar fenómenos espaciales sin sonido real deberán entenderse como recursos musicales o de diseño del videojuego.

## 10.3. Controles

La interfaz incluirá controles independientes para:

- Activar o silenciar la música.
- Activar o silenciar los efectos de sonido.

Los niveles de volumen deberán poder ajustarse.

Todos los archivos de audio deberán estar incluidos en el proyecto y funcionar sin conexión a Internet. El formato de entrega es OGG Vorbis (ADR-004): el navegador integrado de VS Code no reproduce Opus ni AAC, y MP3 rompe los bucles sin cortes.

Los recursos deberán ser originales o disponer de licencias adecuadas.

# 11. Finalización de la partida y estadísticas

El jugador podrá finalizar la partida en cualquier momento mediante el botón «Terminar partida».

Al pulsarlo:

- El avatar dejará de responder a los controles.
- Se finalizarán las interacciones pendientes.
- Se mostrará una ventana flotante o pantalla de resultados.
- Se mostrará el avatar seleccionado.
- Se presentarán las estadísticas de la partida.

## 11.1. Estadísticas

| Estadística | Descripción |
|---|---|
| Tiempo de juego | Tiempo transcurrido desde el inicio de la exploración. |
| Puntuación total | Suma de todos los puntos obtenidos. |
| NPC encontrados | Personajes con los que se ha iniciado una interacción. |
| NPC descubiertos | Personajes cuyas preguntas se han respondido correctamente. |
| Preguntas superadas | Preguntas respondidas correctamente. |
| Primeros intentos acertados | Preguntas respondidas correctamente sin cometer errores. |
| Respuestas incorrectas | Número total de respuestas erróneas. |
| Tasa de acierto | Porcentaje de respuestas correctas respecto al total de respuestas realizadas. |

La tasa de acierto se calculará así:

Tasa de acierto = (Respuestas correctas / Total de respuestas realizadas) × 100.

Si el jugador no ha realizado ninguna respuesta, la tasa de acierto se mostrará como «Sin respuestas».

Se contabilizarán tanto las respuestas correctas como las incorrectas.

## 11.2. Resumen educativo

La pantalla final incluirá también un resumen del conocimiento adquirido.

Mostrará:

- Planeta explorado.
- NPC descubiertos.
- Preguntas superadas.
- Breve información de los temas aprendidos.

## 11.3. Acciones posteriores

El jugador podrá:

- Volver a la pantalla inicial.
- Comenzar una nueva partida.

Una nueva partida deberá empezar desde cero.

# 12. Modelo de datos y contenido educativo

El contenido del juego estará desacoplado de la lógica de programación.

Incorporar un nuevo planeta, NPC o pregunta no deberá requerir modificar el motor principal del videojuego.

## 12.1. Modelo de planeta

Cada planeta dispondrá de información estructurada, como mínimo:

- Identificador.
- Nombre.
- Orden respecto al Sol.
- Clasificación planetaria.
- Descripción.
- Características físicas.
- Características de su atmósfera.
- Elementos visuales.
- Tipo de entorno explorable.
- Música y efectos asociados.
- Cinco NPC asignados.
- Catálogo de preguntas.

## 12.2. Modelo de NPC

Cada NPC dispondrá de:

- Identificador único.
- Nombre.
- Planeta asociado.
- Descripción.
- Apariencia visual.
- Personalidad.
- Ubicación en el escenario.
- Frase de presentación.
- Una pregunta asignada.

## 12.3. Modelo de pregunta

Cada pregunta dispondrá de:

- Identificador único.
- Planeta asociado.
- NPC asociado.
- Categoría temática.
- Nivel de dificultad.
- Texto de la pregunta.
- Tres respuestas.
- Identificación inequívoca de la respuesta correcta.
- Explicación educativa.
- Referencias científicas utilizadas.
- Fecha de verificación del contenido.

Las tres respuestas deberán presentarse en orden aleatorio, manteniendo correctamente identificada la respuesta válida.

La aleatorización no deberá provocar que la respuesta correcta aparezca siempre en la misma posición.

## 12.4. Contenido inicial

La primera versión dispondrá de:

- Ocho planetas.
- Cinco NPC por planeta.
- Una pregunta por NPC.
- Cuarenta NPC en total.
- Cuarenta preguntas en total.

Las preguntas podrán abordar las siguientes categorías:

- Características físicas.
- Atmósfera y temperatura.
- Geología y composición.
- Satélites naturales y anillos.
- Fenómenos planetarios.
- Exploración espacial y misiones científicas.

Se prepararán diferentes niveles de dificultad dentro del catálogo.

## 12.5. Validación científica

Las preguntas deberán estar basadas en información verificable.

Cada pregunta deberá poder vincularse a una o varias fuentes fiables.

No se permitirán preguntas cuya respuesta correcta sea discutible, ambigua o dependa de una interpretación no explicada.

Cuando un dato científico sea variable o dependa de la fecha de consulta, deberá registrarse su contexto temporal.

Las explicaciones deberán aportar valor educativo adicional y no limitarse a repetir la respuesta correcta.

El contenido se preparará y validará antes de incorporarse al juego.

No se generarán preguntas científicas improvisadas durante la ejecución de una partida.

# 13. Requisitos técnicos, herramientas y arquitectura

## 13.1. Entorno de desarrollo

El desarrollo se realizará en Visual Studio Code utilizando GitHub Copilot.

Se utilizará el harness de GitHub Copilot como entorno de ejecución de los agentes.

No se requerirá utilizar OpenAI Codex.

El agente principal y los subagentes utilizarán los modelos OpenAI disponibles en el selector de GitHub Copilot.

La elección del modelo deberá basarse en su disponibilidad real, capacidad de razonamiento, capacidad de programación y coste de uso.

No se deberán fijar identificadores de modelos que no estén disponibles en el entorno.

## 13.2. Motor gráfico

La implementación deberá utilizar tecnologías web compatibles con navegadores modernos.

Se proponen inicialmente:

- Three.js para la representación 3D.
- TypeScript para la lógica del juego.
- HTML y CSS para la interfaz.
- Vite para el desarrollo y la construcción del proyecto.

Durante la fase 0 se comparó Three.js con Babylon.js mediante investigación documental y se validó Three.js con un único prototipo con criterios de rechazo (en lugar de dos prototipos completos, para no duplicar coste). Babylon.js queda como alternativa si Three.js no cumpliera.

La tecnología definitiva está documentada en `docs/TECHNICAL_DECISIONS.md` (ADR-001).

## 13.3. Producción de recursos 3D

Se utilizará Blender como herramienta principal de producción 3D.

Se utilizarán scripts de Python para automatizar las tareas repetitivas de creación, modificación, validación y exportación de modelos cuando resulte adecuado.

El formato preferido de intercambio con el juego será GLB (glTF binario).

La producción deberá contemplar:

- Modelos voxel.
- Materiales y texturas.
- Rigging y esqueletos.
- Animaciones.
- Exportación.
- Optimización.
- Validación de los recursos.

Se priorizará la reutilización de modelos base, esqueletos, materiales y animaciones.

Se evitará crear recursos innecesariamente complejos que incrementen el coste de producción y el rendimiento requerido.

Cuando sea posible, los modelos voxel se generarán de manera procedural mediante scripts de Blender, evitando procesos manuales innecesarios.

## 13.4. Producción de audio

La generación de audio se realizará antes de la ejecución del juego.

El especialista de audio investigará las herramientas disponibles para producir música y efectos originales.

Podrá utilizar herramientas de generación de audio, producción procedural mediante código o recursos externos con licencias adecuadas.

La ejecución del juego no dependerá de servicios de generación de audio ni de APIs externas.

Todos los archivos se almacenarán localmente.

## 13.5. Arquitectura

La solución deberá mantener separadas las siguientes responsabilidades:

- Motor y ciclo principal del juego.
- Escenarios y planetas.
- Cámara y movimiento.
- Avatares.
- NPC.
- Sistema de proximidad e interacciones.
- Diálogos.
- Preguntas y respuestas.
- Puntuación y estadísticas.
- Interfaz.
- Sonido.
- Datos y recursos multimedia.

La lógica no deberá depender directamente de un planeta concreto.

## 13.6. Ejecución local

El juego deberá poder ejecutarse completamente en local.

No necesitará backend ni conexión a Internet.

Todas las bibliotecas, modelos 3D, texturas, sonidos y datos deberán estar disponibles dentro del proyecto.

El agente deberá proporcionar un mecanismo sencillo para iniciar el juego en local: `npm run build` + `npm run preview`, o bien servir la carpeta `dist/` con `python3 -m http.server` (ADR-007).

Se acepta la utilización de un pequeño servidor estático local para evitar las restricciones que algunos navegadores aplican al acceso a recursos mediante `file://`.

El usuario no deberá necesitar instalar ni configurar un backend.

## 13.7. Compatibilidad

El juego deberá funcionar en navegadores de escritorio modernos.

Se priorizarán Chrome, Firefox y Edge.

La interfaz deberá adaptarse, como mínimo, a resoluciones de 1366 × 768 y 1920 × 1080.

El rendimiento deberá ser fluido y las animaciones no deberán provocar bloqueos durante la exploración.

# 14. Equipo de agentes especializados

El proyecto utilizará un agente principal y nueve perfiles de especialistas, definidos en `.github/agents/`.

> **Cambio aprobado en la Fase 0 (ADR-006).** Avatar Creator y NPC Creator se fusionan en un único perfil `character-artist`, porque comparten pipeline, rig, paleta y Skill; el paralelismo se consigue invocando el perfil varias veces. Planetary Science se divide en `science-author` y `science-reviewer` (solo lectura) para garantizar técnicamente que la validación sea independiente de la autoría. **Solo el agente principal delega**: el harness no permite por defecto que un subagente invoque a otros, así que las «instancias» por planeta o por tarea las lanza siempre el orquestador.
>
> | Perfil del plan | Perfil en `.github/agents/` |
> |---|---|
> | Project Orchestrator | `orchestrator` |
> | Game Engine & Gameplay Specialist | `game-engineer` |
> | 3D Asset Pipeline & Technical Artist | `asset-pipeline` |
> | Avatar Creator + NPC Creator | `character-artist` |
> | Planet Environment Builder | `environment-artist` |
> | UI/UX & Game Screens Specialist | `ui-engineer` |
> | Audio & Ambient Generation Specialist | `audio-designer` |
> | Planetary Science & Educational Content Specialist | `science-author` + `science-reviewer` |
> | QA, Testing & Accessibility Specialist | `qa-engineer` |
>
> Las Skills se renombraron: `planetary-science-research` pasa a llamarse `planetary-science-content`. La personalidad y el nombre de los NPC los redacta `science-author`; su apariencia, `character-artist`.

El agente principal será responsable de coordinar y delegar, no de implementar necesariamente todas las funcionalidades.

## 14.1. Agente principal: Project Orchestrator

**Responsabilidad:** arquitectura, planificación, delegación, integración y control de calidad global.

Se encargará de:

- Analizar el plan.
- Mantener la arquitectura.
- Identificar dependencias.
- Dividir el trabajo.
- Crear y delegar tareas.
- Supervisar entregables.
- Resolver incompatibilidades.
- Integrar módulos.
- Validar fases.
- Mantener la documentación.

Deberá utilizar razonamiento elevado para decisiones que afecten a diferentes módulos o fases.

## 14.2. Game Engine & Gameplay Specialist

Responsable del núcleo del juego:

- Motor gráfico.
- Ciclo de actualización.
- Escenas.
- Cámara.
- Movimiento.
- Colisiones.
- Navegación.
- Detección de proximidad.
- Máquina de estados.
- Diálogos.
- Preguntas y respuestas.
- Puntuación.
- Estadísticas.
- Integración de eventos.

No será responsable de producir los modelos 3D definitivos.

Skill: `threejs-game-development`.

## 14.3. 3D Asset Pipeline & Technical Artist

Responsable de los estándares gráficos y el pipeline de producción:

- Blender.
- Automatización mediante Python.
- Estándares voxel.
- Escalas y ejes.
- Esqueletos.
- Animaciones.
- Materiales.
- Texturas.
- Exportación GLB.
- Validación.
- Optimización.

No será el responsable de producir todos los modelos, sino de garantizar que los recursos desarrollados por los demás especialistas sean compatibles.

Skill: `voxel-3d-asset-pipeline`.

## 14.4. Avatar Creator

Responsable de los seis avatares originales.

Se encargará de:

- Diseñar los seis personajes.
- Crear los modelos 3D.
- Preparar sus materiales y texturas.
- Crear o reutilizar un rig común.
- Preparar animaciones de espera y caminar.
- Preparar animaciones de giro.
- Exportar modelos GLB.
- Entregar manifiestos de recursos.

Priorizará la reutilización del modelo base y de sus animaciones.

Skill: `voxel-3d-asset-pipeline`.

## 14.5. NPC Creator

Responsable de los personajes guía.

Se encargará de:

- Diseñar el robot base.
- Crear sus variaciones visuales.
- Crear modelos 3D.
- Preparar animaciones.
- Definir perfiles visuales.
- Preparar personalidades y nombres.
- Entregar los recursos y datos de integración.

Se priorizará un modelo técnico reutilizable para los cuarenta NPC, con variantes estéticas para diferenciarlos.

No será responsable de inventar ni validar el contenido científico.

Skill: `voxel-3d-asset-pipeline`.

## 14.6. Planet Environment Builder

Responsable de construir los ocho escenarios planetarios.

Se encargará de:

- Dirección artística.
- Terrenos.
- Paisajes.
- Iluminación.
- Elementos ambientales.
- Caminos.
- Zonas transitables.
- Puntos de aparición de NPC.
- Colisiones.
- Optimización.

Una vez validado un escenario de referencia, el agente principal delegará instancias independientes de este perfil para construir planetas concretos.

Cada instancia trabajará exclusivamente en el escenario asignado.

Skill: `voxel-3d-asset-pipeline`.

## 14.7. UI/UX & Game Screens Specialist

Responsable de todas las interfaces:

- Landing.
- Selección de avatar.
- Mapa del Sistema Solar.
- HUD.
- Ventanas de conversación.
- Preguntas y respuestas.
- Mensajes de acierto y error.
- Controles de audio.
- Finalización.
- Estadísticas.

Respetará los contratos de comunicación con el motor gráfico.

Skill: `game-ui-accessibility`.

## 14.8. Audio & Ambient Generation Specialist

Responsable de:

- Música ambiental.
- Efectos sonoros.
- Identidad sonora de los planetas.
- Bucles de audio.
- Recursos de interfaz.
- Sonidos de interacción.
- Producción procedural o mediante herramientas de generación.
- Exportación y optimización.

Todos los recursos se entregarán como archivos locales.

Skill: `game-audio-production`.

## 14.9. Planetary Science & Educational Content Specialist

Responsable del conocimiento científico.

Se encargará de:

- Investigación de los ocho planetas.
- Recopilación de fuentes.
- Descripciones educativas.
- Características físicas.
- Atmósferas.
- Fenómenos planetarios.
- Misiones espaciales.
- Elaboración de cuarenta preguntas.
- Respuestas.
- Explicaciones.
- Referencias científicas.
- Validación de contenido.

El agente principal podrá delegar la investigación de planetas concretos en tareas independientes de `science-author`.

La elaboración (`science-author`) y la validación (`science-reviewer`) son procesos y perfiles diferenciados.

Skill: `planetary-science-content`.

## 14.10. QA, Testing & Accessibility Specialist

Responsable de la calidad global.

Se encargará de:

- Pruebas unitarias.
- Pruebas de integración.
- Pruebas funcionales.
- Pruebas visuales.
- Compatibilidad.
- Accesibilidad.
- Rendimiento.
- Validación de recursos.
- Funcionamiento local.
- Comprobación de contenido científico.

Inicialmente documentará los defectos encontrados y sus evidencias, coordinando las correcciones con los especialistas responsables.

Skill: `browser-game-qa`.

# 15. Skills e instrucciones del proyecto

## 15.1. Skills

Se crearán las siguientes seis Skills:

1. `threejs-game-development`
2. `voxel-3d-asset-pipeline`
3. `planetary-science-content`
4. `game-ui-accessibility`
5. `game-audio-production`
6. `browser-game-qa`

Cada Skill contendrá un archivo `SKILL.md` con:

- Nombre.
- Descripción.
- Cuándo utilizarla.
- Procedimientos.
- Requisitos.
- Criterios de calidad.
- Validaciones.
- Entregables.

Las Skills podrán incluir scripts, plantillas, documentación de referencia y recursos auxiliares.

No se duplicarán instrucciones generales del proyecto en todas las Skills.

## 15.2. Instrucciones generales

Se creará un archivo `AGENTS.md` en la raíz del repositorio.

Contendrá:

- Objetivo del proyecto.
- Arquitectura.
- Convenciones.
- Estructura.
- Instrucciones de trabajo.
- Política multiagente.
- Reglas de propiedad de archivos.
- Contratos.
- Pruebas.
- Criterios de aceptación.
- Documentación.
- Restricciones científicas.

Será la referencia compartida para todos los agentes.

Se podrán crear instrucciones específicas adicionales en `.github/instructions/` para determinados directorios o tipos de archivos.

No se crearán copias contradictorias de las instrucciones generales.

## 15.3. Configuración de agentes de Copilot

Los perfiles personalizados se crearán en:

`.github/agents/`

Cada agente tendrá su propio archivo `.agent.md`.

Los archivos utilizarán el formato de configuración admitido por la versión instalada de GitHub Copilot.

Podrán incluir:

- Nombre.
- Descripción.
- Herramientas autorizadas.
- Modelo preferido.
- Nivel de razonamiento, cuando esté soportado.
- Skills asignadas.
- Herramientas o recursos adicionales.
- Restricciones de actuación.

Los modelos se seleccionarán del catálogo disponible en VS Code.

No se inventarán identificadores de modelos ni se supondrá que un modelo está disponible porque exista en otro producto o plan de OpenAI.

Los agentes deberán poder ser invocados y, cuando el harness lo permita, utilizarse como subagentes del coordinador.

## 15.4. Ubicación de las Skills

Las Skills del proyecto se almacenarán en:

`.github/skills/`

Cada Skill tendrá su propio directorio con `SKILL.md`.

## 15.5. Estructura del repositorio

Estructura adoptada en la Fase 0 (la propiedad de cada ruta está en `AGENTS.md` §3):

- `AGENTS.md`, `IMPLEMENTATION_PLAN.md`, `README.md` en la raíz.
- `docs/`: `TECHNICAL_DECISIONS.md`, `CONTRACTS.md`, `DEPENDENCY_MAP.md`, `PERFORMANCE_BUDGET.md`, `TASK_BOARD.md`, `TEST_STRATEGY.md`, `ASSET_LICENSES.md`, `art/PIPELINE.md`. Se movieron a `docs/` para no saturar la raíz.

Directorios principales:

- `.github/agents/`: agentes personalizados.
- `.github/skills/`: Skills.
- `.github/instructions/`: instrucciones específicas.
- `src/contracts/`: contratos de integración. `src/core/`: reglas puras. `src/engine/`: motor. `src/scenes/`: escenas (planetas, mapa). `src/ui/`, `src/styles/`, `src/audio/`.
- `public/assets/{characters,planets,audio,ui}/`: recursos servidos localmente. Sustituye a `assets/`: un único directorio servido por Vite evita copias.
- `data/content/<planeta>/content.json`, `data/common/`, `data/schema/`: datos y esquemas.
- `blender/common/`, `blender/characters/`, `blender/planets/<planeta>/`: scripts de producción 3D. Las plantillas son scripts, no `.blend`.
- `tools/validate/`, `tools/audio/`, `tools/content/`: validadores y producción de audio.
- `tests/unit/`, `tests/e2e/`: pruebas.

# 16. Plan de implementación por fases

El desarrollo será incremental y multiagente.

No se intentará desarrollar todo el juego en una única iteración.

Las tareas independientes podrán desarrollarse simultáneamente, respetando los contratos y dependencias.

## Fase 0. Preparación técnica y creación del equipo multiagente

**Objetivo:** preparar el entorno VS Code + GitHub Copilot, crear los agentes y Skills, definir la arquitectura y habilitar el trabajo paralelo.

### 0.1. Configuración de GitHub Copilot

El agente principal deberá:

1. Comprobar que el proyecto se abre correctamente en VS Code.
2. Confirmar que se está utilizando el harness de GitHub Copilot.
3. Comprobar los modelos OpenAI disponibles en el selector.
4. Configurar el modelo principal según disponibilidad y capacidad.
5. Establecer preferencias de modelo para cada especialista, cuando sea posible.
6. Comprobar las herramientas de ejecución, edición, búsqueda, navegador y delegación disponibles.
7. Comprobar el funcionamiento del sistema de subagentes.

### 0.2. Creación de los agentes

Crear los diez perfiles descritos en el apartado 14.

Cada perfil tendrá:

- Instrucciones específicas.
- Responsabilidades.
- Herramientas autorizadas.
- Skills asignadas.
- Modelo preferido cuando corresponda.
- Límites de actuación.
- Formato de entrega.

Los agentes estarán disponibles en el repositorio y podrán utilizarse en diferentes sesiones del proyecto.

### 0.3. Creación de Skills

Crear las seis Skills descritas en el apartado 15.

Validar que Copilot las detecta y que puede cargarlas correctamente.

Cada Skill deberá probarse con una tarea representativa.

### 0.4. Instrucciones compartidas

Crear `AGENTS.md` con las reglas generales del proyecto.

Crear las instrucciones específicas adicionales que sean necesarias.

Evitar duplicaciones y contradicciones entre perfiles, Skills e instrucciones.

### 0.5. Prueba real de delegación y paralelismo

Antes de comenzar el desarrollo principal, el agente principal deberá realizar una prueba de coordinación.

La prueba incluirá:

1. Delegar una tarea de investigación.
2. Delegar una tarea técnica independiente.
3. Ejecutar ambas tareas en paralelo mediante el mecanismo disponible en Copilot.
4. Recibir y revisar los resultados.
5. Comprobar que los subagentes pueden utilizar las herramientas asignadas.
6. Comprobar que pueden devolver resultados y, cuando corresponda, generar cambios.
7. Validar que se puede trabajar en paralelo sin sobrescribir los cambios de otros agentes.

Para los trabajos de programación independientes se priorizará el uso de worktrees de Git.

Antes de crear worktrees se comprobará que existe un estado base comprometido en Git y que no se perderán cambios locales pendientes. No se descartarán modificaciones preexistentes para facilitar el paralelismo.

Si no es posible utilizar worktrees, el agente principal utilizará tareas de solo lectura o asignaciones de archivos estrictamente independientes hasta disponer de aislamiento adecuado.

### 0.6. Validación del pipeline 3D

Comprobar:

- Que Blender está instalado.
- Que puede ejecutarse desde el entorno local.
- Que permite ejecutar scripts de Python.
- Que puede crear un modelo voxel sencillo.
- Que puede exportarlo a GLB.
- Que el modelo exportado se carga correctamente en el prototipo del motor gráfico.

El resultado deberá demostrar que la producción automatizada de recursos 3D es viable.

### 0.7. Prueba del motor gráfico

Se comparan Three.js y Babylon.js mediante investigación documental y se valida la opción elegida (Three.js) con un único prototipo que debe implementar:

- Una escena tridimensional.
- Un modelo voxel.
- Una cámara en tercera persona.
- Movimiento.
- Giros.
- Colisiones básicas.
- Carga de modelos GLB.

El agente principal seleccionará la opción más adecuada y documentará la decisión en `docs/TECHNICAL_DECISIONS.md`.

### 0.8. Investigación de las herramientas de audio

El Audio Specialist deberá comprobar qué herramientas de generación y producción sonora están disponibles.

Se creará un ejemplo de música ambiental y un efecto sonoro para validar el procedimiento de producción local.

No se incorporará una dependencia de generación de audio en tiempo de ejecución.

### 0.9. Definición de contratos

Definir las interfaces compartidas entre:

- Motor.
- Avatares.
- NPC.
- Escenarios.
- Datos científicos.
- Interfaz.
- Audio.
- Estadísticas.

El agente principal aprobará los contratos antes de iniciar la producción paralela.

### 0.10. Dependencias y rendimiento

Crear `docs/DEPENDENCY_MAP.md` para representar gráficamente las dependencias entre agentes, módulos y fases.

Crear `docs/PERFORMANCE_BUDGET.md` para documentar:

- Dispositivo de referencia.
- Navegador de referencia.
- Resolución.
- Objetivos de FPS.
- Tiempos de carga.
- Presupuesto de geometría.
- Número de llamadas de renderizado.
- Uso de memoria.
- Tamaño de texturas.
- Tamaño de modelos.
- Tamaño de recursos de audio.

Se utilizará inicialmente como objetivo alcanzar 60 FPS a 1920 × 1080 en el equipo de referencia y mantener al menos 30 FPS sostenidos como límite mínimo provisional.

Los límites concretos de geometría, texturas y recursos se establecerán después de medir el primer escenario completo.

### Entregables

- Repositorio preparado.
- Diez perfiles de agentes.
- Seis Skills.
- `AGENTS.md`.
- Contratos de integración.
- Pipeline Blender + GLB probado.
- Comparativa Three.js / Babylon.js.
- Estrategia de audio.
- `docs/DEPENDENCY_MAP.md`.
- `docs/PERFORMANCE_BUDGET.md`.
- `docs/TECHNICAL_DECISIONS.md`.
- `docs/TASK_BOARD.md`.
- Plan de pruebas.

### Criterios de aceptación

La fase solo se considerará terminada cuando:

1. Los perfiles estén disponibles en Copilot.
2. Las Skills sean detectadas y ejecutables.
3. La delegación entre agentes se haya probado.
4. Se hayan podido ejecutar tareas independientes en paralelo.
5. Se haya validado el aislamiento de cambios.
6. El pipeline Blender + GLB funcione.
7. El motor gráfico esté seleccionado.
8. Los contratos estén documentados.
9. El mapa de dependencias esté disponible.
10. El presupuesto de rendimiento esté definido.

---

## Fase 1. Infraestructura técnica y prototipo gráfico

**Objetivo:** conseguir que el proyecto pueda ejecutar una escena tridimensional básica en el navegador.

El Game Engine Specialist se encargará de:

1. Inicializar el proyecto.
2. Configurar el motor gráfico.
3. Configurar la escena 3D.
4. Configurar iluminación y cámara.
5. Crear un escenario voxel sencillo.
6. Implementar el ciclo de actualización.
7. Comprobar el funcionamiento local.

### Trabajo paralelo

- Asset Pipeline: preparar el proceso de exportación e integración.
- UI/UX: preparar la estructura visual utilizando datos de ejemplo.
- Science: comenzar la investigación de los planetas.
- QA: preparar los primeros tests.
- Audio: validar formatos y procedimiento de producción.

### Criterio de aceptación

El juego debe abrirse correctamente y mostrar una escena 3D funcional.

## Fase 2. Movimiento del avatar y sistemas principales

**Objetivo:** implementar las capacidades básicas de exploración.

El Game Engine Specialist implementará:

1. Avatar provisional.
2. Movimiento mediante las flechas del cursor.
3. Giros.
4. Cámara de seguimiento.
5. Colisiones.
6. Navegación.
7. Control del estado del avatar.

El QA Specialist podrá preparar y ejecutar pruebas de movimiento y colisiones en paralelo.

El Asset Pipeline Specialist podrá preparar modelos de prueba y validar su integración.

### Criterio de aceptación

El jugador deberá poder recorrer un escenario tridimensional, girar y desplazarse sin errores de cámara ni atravesar elementos sólidos.

## Fase 3. Primera experiencia jugable completa (Vertical Slice)

**Objetivo:** implementar y validar el ciclo completo del juego en Marte antes de ampliar el desarrollo.

La versión inicial incluirá:

- Un avatar.
- Un escenario sencillo de Marte.
- Un NPC.
- Una pregunta.
- Tres respuestas.
- Respuestas correctas e incorrectas.
- Sistema de puntuación.
- Cancelación y reanudación de conversaciones.
- Finalización de partida.
- Estadísticas básicas.

Los especialistas de motor, UI, avatares y NPC trabajarán coordinadamente mediante los contratos de integración.

El QA Specialist validará toda la experiencia.

### Criterio de aceptación

El ciclo completo de exploración e interacción debe funcionar antes de comenzar la producción masiva.

## Fase 4. Producción paralela de avatares y NPC

**Objetivo:** generar los recursos definitivos de los personajes.

El Avatar Creator desarrollará los seis avatares.

El NPC Creator desarrollará los robots educativos.

El Asset Pipeline Specialist validará los recursos y resolverá incompatibilidades.

Se podrán distribuir tareas independientes para:

- Modelos.
- Variantes estéticas.
- Animaciones.
- Materiales.
- Texturas.

Se priorizará compartir los rigs y animaciones.

### Criterio de aceptación

Todos los personajes deberán integrarse correctamente y disponer de las animaciones necesarias.

## Fase 5. Producción paralela de los ocho escenarios planetarios

**Objetivo:** desarrollar los ocho entornos de exploración.

Una vez validado el escenario de referencia, el agente principal lanzará instancias independientes del `environment-artist` para los diferentes planetas.

Cada instancia tendrá asignado un planeta y un directorio exclusivo.

Los ocho escenarios podrán desarrollarse en paralelo mediante varias oleadas.

Se reutilizarán los elementos técnicos y las herramientas comunes, pero no se permitirá que los escenarios pierdan su identidad visual.

Los cuatro planetas gigantes utilizarán la solución común de exploración atmosférica.

### Criterio de aceptación

Los ocho escenarios deberán poder cargarse y recorrerse correctamente mediante el mismo sistema de juego.

## Fase 6. Producción paralela del contenido científico

**Objetivo:** preparar el contenido educativo de los ocho planetas.

> Cambio aprobado en la Fase 0: esta fase **puede empezar en cuanto termina la Fase 0**, porque solo depende del esquema de contenido, y la revisión científica es la tarea más lenta. Ver `docs/DEPENDENCY_MAP.md`.

El agente principal delegará la investigación de cada planeta en tareas independientes de `science-author`, y la validación en `science-reviewer`.

Cada tarea producirá:

- Descripción del planeta.
- Características físicas.
- Atmósfera.
- Fenómenos relevantes.
- Satélites y anillos.
- Exploración espacial.
- Cinco NPC.
- Cinco preguntas.
- Tres posibles respuestas por pregunta.
- Explicaciones educativas.
- Fuentes científicas.

Se producirán cuarenta preguntas en español.

La validación de la información deberá ser independiente de su elaboración.

### Criterio de aceptación

Las cuarenta preguntas deberán tener una respuesta inequívoca y estar vinculadas a referencias científicas verificables.

## Fase 7. Mapa del Sistema Solar e interfaces

**Objetivo:** completar las pantallas del juego.

El UI/UX Specialist desarrollará:

- Landing.
- Selección de avatar.
- Mapa interactivo.
- HUD.
- Ventana de conversación.
- Preguntas y respuestas.
- Mensajes de acierto y error.
- Controles de sonido.
- Pantalla final.
- Estadísticas.

El mapa incorporará el Sol y los ocho planetas, con animaciones individuales, halo de selección y efectos de interacción.

### Criterio de aceptación

Todas las pantallas deberán funcionar correctamente y mantener una identidad visual consistente.

## Fase 8. Producción paralela de audio y ambientación

**Objetivo:** incorporar la identidad sonora de los planetas.

El Audio Specialist desarrollará:

- Música ambiental.
- Efectos sonoros.
- Ambientes.
- Sonidos de interacción.
- Recursos de interfaz.
- Sistema de reproducción.
- Controles de volumen.

La generación de recursos se podrá realizar en paralelo con los escenarios y el contenido científico.

### Criterio de aceptación

Cada planeta tendrá su ambientación sonora y el jugador podrá controlar música y efectos de manera independiente.

## Fase 9. Integración global

**Objetivo:** incorporar todos los módulos y recursos desarrollados.

El agente principal será responsable de la integración.

Se incorporarán:

- Ocho escenarios.
- Seis avatares.
- Cuarenta NPC.
- Cuarenta preguntas.
- Mapa.
- Interfaces.
- Audio.
- Mecánica de juego.
- Estadísticas.

Se resolverán incompatibilidades y se comprobarán los contratos.

### Criterio de aceptación

Los ocho planetas estarán disponibles y el jugador podrá completar una partida en cualquiera de ellos.

## Fase 10. Validación y pruebas

**Objetivo:** verificar el funcionamiento completo.

El QA Specialist coordinará las pruebas.

Se comprobarán:

1. Selección de avatar.
2. Selección de planeta.
3. Carga de escenarios.
4. Movimiento y cámara.
5. Colisiones.
6. Interacciones con NPC.
7. Preguntas y respuestas.
8. Puntuación.
9. Estadísticas.
10. Audio.
11. Interfaz.
12. Ejecución local.
13. Funcionamiento sin Internet.
14. Rendimiento.
15. Compatibilidad entre navegadores.
16. Precisión científica.

Los defectos se asignarán a los especialistas responsables para su corrección.

### Criterio de aceptación

Todas las funcionalidades deberán cumplir sus criterios de aceptación y no deberán existir defectos críticos pendientes.

## Fase 11. Optimización y entrega

**Objetivo:** preparar el videojuego para su utilización.

Tareas:

- Optimizar modelos.
- Optimizar escenarios.
- Optimizar texturas.
- Optimizar audio.
- Reducir tiempos de carga.
- Comprobar memoria y rendimiento.
- Comprobar resoluciones.
- Revisar errores de consola.
- Preparar instrucciones de ejecución.
- Completar la documentación técnica.

### Entregables

- Código fuente completo.
- Recursos gráficos y sonoros.
- Catálogo educativo.
- Instrucciones de ejecución.
- Documentación de arquitectura.
- Documentación de agentes y Skills.
- Pruebas ejecutadas.
- Lista de limitaciones o funcionalidades pendientes.

### Criterio de aceptación

El juego deberá poder ejecutarse en local, completar una partida de principio a fin y cumplir todas las funcionalidades definidas.

# 17. Estrategia de coordinación y trabajo multiagente

## 17.1. Harness y entorno de trabajo

Se utilizará GitHub Copilot como harness de agentes dentro de Visual Studio Code.

El agente principal coordinará los subagentes mediante el mecanismo de delegación nativo de Copilot. Es el único que delega: los subagentes no lanzan otros subagentes.

Para trabajos de programación en paralelo, el orquestador crea un worktree por tarea (`../juego-espacio-wt/<tarea>`, rama `wt/<tarea>`) e integra con merge local en `main`. Se podrán usar también sesiones independientes en la ventana Agents cuando resulte más adecuado.

Para tareas que requieran modificar archivos de manera independiente se priorizarán worktrees de Git.

Los worktrees se utilizarán únicamente cuando exista un estado base comprometido y se haya comprobado que no se perderán cambios locales pendientes.

## 17.2. Selección de modelos

El agente principal utilizará preferentemente el modelo OpenAI disponible con mayor capacidad para tareas complejas de ingeniería, arquitectura e integración.

Los subagentes utilizarán modelos OpenAI adecuados al coste y complejidad de sus tareas.

La selección deberá realizarse utilizando el catálogo real de modelos de GitHub Copilot.

No se utilizarán identificadores de modelos inventados o incompatibles con el catálogo de Copilot.

Las preferencias de modelo deberán ser flexibles para permitir alternativas cuando una opción no esté disponible.

Se priorizará el equilibrio entre calidad, razonamiento y consumo de créditos.

## 17.3. Responsabilidades del agente principal

El agente principal actuará como arquitecto, coordinador e integrador.

Su trabajo consistirá en:

- Mantener la visión global.
- Actualizar el plan.
- Gestionar dependencias.
- Definir contratos.
- Identificar trabajo paralelizable.
- Asignar tareas.
- Seleccionar especialistas.
- Revisar entregables.
- Resolver conflictos.
- Aprobar integraciones.
- Validar fases.
- Mantener documentación.

No deberá asumir necesariamente la implementación de todos los módulos.

## 17.4. Política de concurrencia

Se comenzará con un máximo de tres subagentes activos simultáneamente.

Este límite será una política inicial del proyecto, no una limitación técnica que se atribuya a VS Code.

Podrá aumentarse cuando las pruebas demuestren que el paralelismo adicional es beneficioso y no genera conflictos ni costes de coordinación excesivos.

Se utilizarán oleadas de trabajo independientes.

## 17.5. Estrategia de aislamiento

Para trabajos de programación independientes se priorizará el uso de worktrees de Git o sesiones con espacios de trabajo separados.

Cada agente tendrá una responsabilidad y un ámbito de archivos definidos.

Los cambios en contratos compartidos, dependencias globales y componentes centrales requerirán coordinación del agente principal.

No se permitirá que varios agentes modifiquen simultáneamente los mismos archivos sin coordinación explícita.

## 17.6. Formato de tareas delegadas

Cada tarea deberá incluir:

1. Identificador.
2. Agente responsable.
3. Objetivo.
4. Contexto.
5. Dependencias.
6. Archivos que puede modificar.
7. Archivos que no puede modificar.
8. Contratos que debe respetar.
9. Entregables.
10. Criterios de aceptación.
11. Pruebas requeridas.

Las tareas deberán estar suficientemente delimitadas para que cada agente pueda trabajar de forma autónoma.

## 17.7. Informes de los subagentes

Al terminar una tarea, cada subagente deberá devolver:

- Resumen.
- Archivos creados.
- Archivos modificados.
- Decisiones adoptadas.
- Interfaces implementadas.
- Pruebas ejecutadas.
- Resultados.
- Problemas encontrados.
- Dependencias pendientes.
- Limitaciones conocidas.

No declarará una tarea completada únicamente por haber generado código o recursos. Deberá verificar sus resultados.

## 17.8. Gestión de dependencias

El agente principal mantendrá actualizado `docs/DEPENDENCY_MAP.md`.

Este documento mostrará:

- Dependencias entre fases.
- Dependencias entre agentes.
- Contratos necesarios.
- Tareas paralelizables.
- Bloqueos.
- Orden de integración.

No se iniciará una tarea que dependa de contratos todavía no aprobados.

Podrán adelantarse tareas de investigación y preparación que sean independientes.

## 17.9. Integración continua

Los entregables se integrarán de forma incremental.

No se esperará al final del proyecto para incorporar los módulos.

Cada módulo se probará primero de forma independiente y posteriormente dentro del juego.

El agente principal aprobará los cambios compartidos y ejecutará pruebas de integración.

## 17.10. Gestión de Skills

Los agentes deberán utilizar las Skills correspondientes a sus responsabilidades.

Las Skills evolucionarán cuando se detecten procedimientos repetitivos o criterios de calidad que necesiten estandarizarse.

No se duplicarán instrucciones contradictorias entre `AGENTS.md`, perfiles de agentes y Skills.

## 17.11. Gestión de contexto

El agente principal mantendrá actualizados:

- `IMPLEMENTATION_PLAN.md`
- `docs/TECHNICAL_DECISIONS.md`
- `docs/DEPENDENCY_MAP.md`
- `docs/PERFORMANCE_BUDGET.md`
- `docs/TASK_BOARD.md`
- `AGENTS.md`

Cada agente deberá consultar la información relevante antes de comenzar una nueva tarea.

No se dependerá exclusivamente del historial de conversaciones para conservar el conocimiento del proyecto.

## 17.12. Control de calidad independiente

El QA Specialist deberá realizar revisiones independientes de los entregables.

No será suficiente con que el mismo agente que desarrolla una funcionalidad afirme que funciona.

Las pruebas deberán demostrar:

- Que el código se ejecuta.
- Que los recursos se cargan.
- Que las interfaces funcionan.
- Que se respetan los contratos.
- Que no se han introducido regresiones.
- Que se cumplen los criterios de aceptación.

El agente principal tendrá la responsabilidad final de aprobar los resultados.

## 17.13. Control de costes y eficiencia

La utilización de subagentes deberá justificarse por la independencia del trabajo y el beneficio esperado.

Se evitará:

- Duplicar investigaciones.
- Generar recursos que no estén conectados con una funcionalidad.
- Lanzar varios agentes a modificar los mismos archivos.
- Mantener agentes activos sin una tarea concreta.
- Repetir pruebas que ya hayan proporcionado evidencia suficiente.
- Utilizar modelos de razonamiento elevado para tareas rutinarias.

Se priorizará el uso eficiente de créditos y modelos disponibles.

# 18. Criterios globales de calidad

El proyecto se considerará satisfactorio cuando cumpla todos los siguientes requisitos:

- El juego se ejecuta en local sin necesitar Internet.
- Incluye los ocho planetas del Sistema Solar.
- Permite seleccionar seis avatares diferentes.
- Cada planeta tiene cinco NPC.
- Cada NPC tiene una pregunta.
- Incluye cuarenta preguntas en español.
- Cada planeta tiene un escenario visual propio.
- El jugador puede explorar los escenarios en tercera persona.
- Los NPC interactúan correctamente con el jugador.
- Las preguntas tienen exactamente tres respuestas.
- La puntuación se calcula correctamente.
- Las respuestas y explicaciones son científicamente correctas.
- El jugador puede terminar una partida y consultar sus estadísticas.
- Las partidas no se guardan ni mantienen progreso entre sesiones.
- La interfaz es legible y sencilla.
- El rendimiento es adecuado en navegadores de escritorio modernos.
- La arquitectura permite incorporar nuevos planetas, NPC y preguntas sin reescribir el motor principal.
- Los especialistas pueden desarrollar módulos independientes.
- El agente principal puede integrar y validar el trabajo de todos los subagentes.
- Las Skills y la documentación permiten mantener la continuidad del proyecto.
- La ejecución paralela no provoca conflictos de integración recurrentes.

**Principio fundamental del proyecto:** primero conseguir una experiencia de exploración funcional y coherente; después ampliar los contenidos, escenarios y recursos gráficos. La calidad y la precisión educativa deben mantenerse durante todo el desarrollo.

**Principio fundamental del trabajo multiagente:** dividir el trabajo por responsabilidades y contratos bien definidos, desarrollar en paralelo todo lo que sea independiente y mantener centralizadas las decisiones de arquitectura y la integración final.