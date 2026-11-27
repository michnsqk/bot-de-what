# Bot de WhatsApp — Equipo de básquetbol

Bot con Baileys v7 (librería no oficial, por QR). **Inicia apagado por defecto** y no contesta hasta que el coach lo active con `!on` (o `!activar`). Se presenta honestamente como el bot de WhatsApp del equipo, con un tono amable y natural (sin sonar seco ni cortante), rotando 3 variantes para no repetir siempre lo mismo.

## Guía rápida para el coach

- **Encender / apagar:** `!on` (activa y presenta en qué ayuda) | `!off` (apaga todo)
- **Modo solo lista:** `!sololista` (únicamente pasa lista de `voy`, `no voy`, `no sé` y dice qué grupo entrena) | `!normal` (modo completo)
- **3 grupos de entrenamiento (solo entrena uno):**
  - `!1`, `!2` o `!3` — activa qué grupo entrena hoy y anuncia quién entrena
  - `!1 Juan, Ana` / `!1 + Luis` / `!1 - Ana` — administra los jugadores del Grupo 1 (igual con `!2` y `!3`)
  - `!1 no entrena, solo juega los domingos` — guarda una nota especial para ese grupo
  - `!ver` — muestra los 3 grupos y cuál está activo
- **Chat del coach sin usar `!`:** escribe `!panel` una sola vez en tu chat privado (o en un grupo solo para ti) y a partir de ahí escribe normal:
  - `"grupo 1 no entrena, solo juega los domingos"`
  - `"hoy entrena el grupo 2"`
  - `"avisar: el domingo llevar uniforme blanco"` (lo guarda y lo publica directo al grupo del equipo)
  - `"como vamos"` (resumen rápido de hoy: estado, grupo activo, lista y notas)
  - `"solo lista"` / `"modo normal"` / `"activar"` / `"apagar"`
- **Resumen y lista:** `!hoy` (resumen ejecutivo del día) | `!lista` (muestra **Van**, **No van** y **No saben**) | `!faltan`


## Qué responde

Todo está en `respuestas.js` (edítalo ahí, no toques `index.js`). Los ajustes
generales —si responde en privado, nombre del equipo, espera entre
reintentos— están en `config.js`.

- **horario** — Entrenamientos lunes a viernes, 3:30 a 5:30 pm. Juegos los domingos.
- **costos** — Mensualidad $500, semana $150, por clase $70.
- **juegos** — Los domingos.
- **ubicación** — Berriozabal Manzana 001, Los Héroes Coacalco, 55712 San Francisco Coacalco, Méx.
- **entrar al equipo** — Cómo inscribirse: hablar con el coach Stephen Mercado, más los costos.
- **qué llevar** — El bot no lo inventa: dice que le pregunten al coach.
- **gracias** — Responde corto. "Gracias, ¿cuánto cuesta?" responde los costos.
- **menu / ayuda / hola** — Muestra el menú.
- **próximo** — Cuándo es el próximo entreno o juego (con cuántos van).
- **coach** — Quién es el coach (Stephen Mercado).

El bot también entiende abreviaturas de chat ("q", "xq", "pq", "tmb") y
algún typo ("orario"). Si no entiende el mensaje, no contesta nada.

El bot también lee el pie de las fotos y videos: si mandas una foto con
el texto "horario", responde igual.

## Asistencia (Fase 2)

- **voy** — Te anota para el próximo evento. "Voy" solo significa el
  próximo evento: si es lunes a viernes antes de las 5:30 pm, el entreno
  de hoy; si ya pasó la hora, el del día siguiente; el sábado, el juego
  del domingo. Cada quien se anota una sola vez.
- **voy al juego / voy al entreno** — Te anota para ese evento aunque
  no sea el próximo: "voy al juego" un martes te anota para el domingo.
  Igual con "no voy al juego" / "no voy al entreno" para quitarte.
- **no voy** — Te quita de la lista del próximo evento.
- **lista** — Muestra quiénes van al próximo evento. "Lista del juego"
  muestra la del domingo y "lista del entreno" la del próximo entreno.

La asistencia se guarda en `data/asistencia.json` (un archivo, sin base de
datos). Ese archivo **nunca se sube al repo**: tiene nombres y teléfonos
del equipo. Si quieres empezar de cero, borra el archivo y el bot crea
otro en la siguiente confirmación. La lista es por evento: cada día tiene
su propia lista.

## Avisos programados (Fase 3)

El bot manda solo dos avisos por semana, al grupo del equipo:

- **Entreno:** lunes a viernes a la 1:00 pm. "Hoy entrenamos... Confirma
  con 'voy'."
- **Juego:** sábado a las 6:00 pm. "Mañana es el juego... Confirma con
  'voy'."

El aviso dice cuántos van confirmados hasta ahora y sus nombres (máx.
15, luego "y N más"). Las horas se cambian
en `config.js` (`recordatorioEntreno` y `recordatorioJuego`, formato cron,
zona `America/Mexico_City`).

El bot aprende el grupo solo: cuando alguien escribe en el grupo, guarda
su ID en `data/grupos.json` (tampoco se sube al repo) y ahí manda los avisos.
También puedes pegar el ID a mano en `config.grupoId`.

**Ojo:** el aviso solo sale si el bot está prendido a esa hora. Si la
compu está apagada, no hay aviso. Por eso existe la Fase 4.

## Hosting 24/7 (Fase 4)

Para que el bot no se apague con tu compu, vive en un servidor. Los pasos
están en `DEPLOY.md` (Railway, lo más simple). Lo importante: hay que
crear un volumen en `/app/data` para que la sesión y los datos sobrevivan
a los reinicios; sin volumen, cada redeploy pide escanear el QR otra vez y
se borran las listas. El despliegue en sí lo haces tú con tu cuenta (ahí
se escanea el QR con el teléfono del equipo).

## Cómo funciona el QR, el grupo y el coach

- **El QR solo inicia sesión como el número del equipo.** El bot se
  conecta como un dispositivo vinculado (multi-dispositivo): el coach
  sigue chateando normal desde su teléfono mientras el bot corre.
- **El número ya tiene que estar en el grupo.** Si el número del equipo
  no está en el grupo del equipo, Stephen Mercado lo agrega (él es admin). El bot
  no puede meterse solo a un grupo.
- **El bot responde en el grupo y (por ahora) solo en el grupo (Ronda 8,
  25 nov 2026).** El flag vive en `data/modo-grupo.json`: para reactivar
  lo privado no hay que tocar código, solo ese archivo. El código de
  bienvenida y categorías en privado queda intacto.
- **El bot solo sirve a UN grupo (Ronda 7, 20 nov 2026).** El coach manda
  `!grupo` dentro del grupo bueno y el bot lo guarda como el único: en
  los demás grupos no contesta ni manda avisos. En el grupo bueno
  atiende avisos, asistencia (voy / no voy / lista) y preguntas
  (precios, horarios, ubicación, partidos): nada de categorías ni
  flujo de nombre y edad, eso va en privado.
- **Lo que el coach escriba desde su teléfono es solo suyo.** El bot ignora
  sus mensajes salvo los comandos con `!` y los anuncios de partido
  (ver abajo). El bot nunca le escribe a nadie por su cuenta: solo
  responde donde le escriben.

## Partidos: el coach avisa y el bot recuerda (Ronda 7)

Cuando el coach avisa un partido en el grupo bueno con un mensaje
normal ("jugamos el domingo a las 1:00 Hechiceros vs Rezball"), el bot
lo lee, confirma lo que entendió y crea tres recordatorios: 12 h, 2 h
y 30 min antes del partido. El de 12 h nunca sale de noche: si cae
entre las 10 pm y las 8 am, sale a las 8 am siguientes. Si el coach
anuncia otro partido, el nuevo reemplaza al anterior. Los recordatorios
sobreviven a reinicios del bot.

## Tono del coach y variedad (Ronda 8, 25 nov 2026)

El coach llenó la plantilla `plantilla-tono-coach-v2`: saluda "Hola,
buenas tardes, espero se encuentren bien", acusa con "Perfecto" y
"Excelente", mensajes cortos y al grano (1-2 renglones), cero emojis,
jamás tono formal. El bot habla así en todos sus mensajes.

Para no sonar robótico, cada mensaje recurrente tiene 3 variantes
(`tono.js`) y el bot rota entre ellas: el mismo chat nunca recibe el
texto idéntico dos veces seguidas. La última variante usada por chat
se guarda en `data/variantes.json` (tampoco se sube al repo).

Además, el bot tiene memoria de contexto: si alguien ya contestó
("voy") y vuelve a escribir, no le suelta el menú inicial otra vez:
le confirma corto ("Perfecto, ya estabas anotado"). Y un "hola" de
alguien que ya saludó antes recibe solo un saludo corto, no el menú
completo.

## Tono humano, no directo (Ronda 8b, 25 nov 2026)

El bot debe parecer una persona por WhatsApp: amigable, con contexto,
no un sistema que acusa seco. Por eso los acuses llevan contexto
("Perfecto, ya te tenía anotado, nos vemos ahí") y las respuestas de
preguntas empiezan con "Claro, con gusto". Sigue corto (1-2 renglones),
con el vocabulario del coach y cero emojis.

Y recuerda a cada número que ya le escribió (`data/conocidos.json`,
tampoco se sube al repo): a un número conocido JAMÁS le vuelve a
mandar el menú completo, la bienvenida ni el resumen. Solo responde
breve y con contexto: si ya dijo "voy", un acuse cálido; si pregunta
algo, solo esa respuesta; si saluda, un saludo corto. Vale en el grupo
y en privado cuando se reactive.

## Ronda 9 (25 nov 2026): !ayuda, cancelaciones, doble jornada, cierre, mensualidad, resumen y marcadores

- **!ayuda** — lista los 19 comandos del coach en palabras sencillas.
  También sale cuando el coach escribe un comando que no existe.
- **!cancelar entreno / !cancelar juego** — el bot avisa en el grupo
  que se cancela y ya no manda sus recordatorios (el de las 13:00 del
  entreno, o los de 12 h / 2 h / 30 min del partido). Los cambios se
  guardan en `data/cambios.json` (tampoco se sube al repo). Si el
  comando viene ambiguo, el bot pide que lo aclaren, no inventa nada.
- **!cambio entreno 4:00 / !cambio juego 2:00** — avisa la hora nueva
  en el grupo; el aviso de las 13:00 de ese día anuncia la hora nueva,
  y si cambia la hora de un juego se vuelven a armar sus recordatorios.
- **Doble jornada** — si el coach anuncia dos juegos el mismo día
  ("doble jornada también el domingo a las 1:00 y 2:00. Hechiceras vs
  StarsB, Hechiceras vs Centrlas"), el bot guarda los dos, con sus
  recordatorios para cada uno, y la asistencia va por juego: "voy" sin
  más va al próximo, "voy al de las 2" o "voy al segundo" va a ese; si
  no se entiende a cuál, el bot pregunta en una línea.
- **!cierre** — la lista final de confirmados del próximo evento con
  su conteo ("Perfecto, para hoy van 18: ..."). Se puede pedir de
  nuevo y se actualiza; los voy/no voy tardíos siguen entrando.
- **!faltan** — compara la lista de participantes del grupo con la
  asistencia del próximo evento y dice quiénes no han confirmado
  (nombre si se conoce, número si no), con su conteo. Sin regañar.
- **Mensualidad** — el día 1 de cada mes el bot recuerda en el grupo
  la mensualidad de $500; el día 15, si falta alguien por pagar,
  manda un segundo recordatorio suave. **!pagado Juan** (o un número)
  marca quién pagó ese mes en `data/pagos.json`; **!pagos** dice
  quiénes pagaron y quiénes faltan.
- **!resumen** — la semana (lun–dom): cada entreno con su conteo, el
  juego y el próximo evento. Los eventos pasados se archivan en
  `data/historial.json` (tampoco se sube al repo). Los nombres de
  quienes más faltaron solo se dan en privado; en el grupo el resumen
  lleva solo conteos, sin señalar a nadie.
- **!marcador ganamos 45-38 vs StarsB** — guarda el resultado en
  `data/marcadores.json` y lo anuncia en el grupo en tono del coach
  (para derrota, con sus palabras: "El marcador no nos favoreció, nos
  faltó tiempo, nada más"). Acepta "ganamos/perdimos/empatamos
  45-38", con o sin rival; si no se entiende, pide el formato en una
  línea, no inventa el marcador. **!temporada** — el récord: ganados,
  perdidos y empatados.

## Comandos del coach (desde su propio teléfono)

El coach escribe en el grupo desde el número del equipo. Esos mensajes
los ve el bot como propios, así que solo los que empiezan con `!` son
comandos; lo demás que escriba el coach es su chat normal y el bot no
se mete.

- **!pausa** — El bot deja de responder preguntas y asistencia. Los
  avisos programados siguen saliendo.
- **!activa** — Vuelve a responder.
- **!apagar** — Apaga TODO: ni respuestas, ni avisos programados ni
  recordatorios de partido.
- **!encender** — Vuelve a encender todo (quita pausa y apagado).
- **!estado** — Dice si el bot está activo, en pausa o apagado, y cuál
  es el próximo evento.
- **!info** — Estado actual: horario, costos, próximo evento con
  confirmados y si está en pausa, apagado o activo.
- **!recordatorio** — Manda ahora mismo el recordatorio del próximo
  evento, en ese grupo.
- **!grupo** — Este grupo pasa a ser EL grupo del bot: solo ahí contesta
  y manda avisos. En los demás grupos ya no contesta ni manda avisos.
  Para cambiarlo, el coach manda `!grupo` en otro grupo.
- **!grupos** — Lista los grupos que el bot conoce y cuál es el elegido.
- **!ayuda** — Lista los 19 comandos en palabras sencillas.
- **!cancelar entreno / !cancelar juego** — Avisa en el grupo que el
  entreno o el partido se cancela y ya no manda sus recordatorios.
- **!cambio entreno 4:00 / !cambio juego 2:00** — Cambia la hora del
  entreno o del juego y avisa en el grupo.
- **!cierre** — Lista final de confirmados del próximo evento.
- **!faltan** — Quiénes del grupo no han confirmado el próximo evento.
- **!pagado Juan** — Marca que Juan pagó la mensualidad de este mes.
- **!pagos** — Quiénes pagaron la mensualidad y quiénes faltan.
- **!resumen** — La semana: conteos por entreno, el juego y lo que
  sigue (en privado incluye a quienes más faltaron).
- **!marcador ganamos 45-38 vs StarsB** — Guarda el resultado y lo
  anuncia en el grupo.
- **!temporada** — Ganados, perdidos y empatados de la temporada.

**Si el bot no responde:** revisa en este orden: 1) ¿la compu o el
servidor donde corre sigue prendido? 2) ¿el coach puso !pausa o
!apagar? (!estado lo dice; !encender lo quita) 3) ¿la sesión sigue
viva? Si WhatsApp cerró la sesión, borra `data/auth/` y vuelve a
escanear el QR. 4) ¿el bot está en el grupo? Si lo sacaron del grupo,
hay que volver a agregarlo.

## Cómo correrlo

Requisitos: Node.js 20 o más, y el teléfono del equipo.

```bash
npm install
node index.js
```

1. Al arrancar muestra un QR en la terminal.
2. En el teléfono del equipo: WhatsApp > Dispositivos vinculados >
   Vincular un dispositivo, y escanea el QR.
3. La sesión queda guardada en la carpeta `data/auth/`. La próxima vez que
   arranques ya no pide QR.

**Prueba primero en un grupo de prueba**: crea un grupo con el número del
equipo y tu número, escribe "horario" y "costos", y revisa que responda
bien antes de dejarlo en el grupo real de 30 personas. También pruébalo
en privado: escríbele al número "horario" desde tu teléfono y debe
responder igual.

Para probar la lógica sin conectar WhatsApp: `npm test` (320 casos:
respuestas, asistencia, avisos, pausa, apagado, solo-grupo, tono y
rotación, comandos del coach, canal grupal y privado, saludo de
bienvenida, y reconexión).

## Cosas honestas que debes saber

- **La conexión en vivo NO está verificada desde aquí.** Mi entorno
  bloquea el WebSocket de WhatsApp, así que en mi prueba el bot no pudo
  llegar a mostrar el QR. El código carga bien y la lógica está probada
  (320 casos con `npm test`), pero la primera conexión real la haces tú en tu
  compu escaneando el QR. Si al arrancar no sale el QR, revisa tu internet
  y que Node.js sea 20 o más.
- **Si apagas la compu, el bot se apaga.** Para que esté 24/7 necesitas
  dejarlo corriendo en un servidor (una VPS, Railway, etc.). Eso es otro
  paso, no está en esta versión.
- **El número sigue funcionando normal en el teléfono.** Baileys se conecta
  como un dispositivo vinculado (multi-dispositivo): el coach puede seguir
  chateando desde su teléfono mientras el bot corre.
- **Riesgo de bloqueo.** Baileys no es oficial y va contra las reglas de
  WhatsApp: el número puede ser bloqueado temporal o permanentemente. El
  coach ya eligió esta opción sabiéndolo. No compartas la carpeta
  `data/auth/` con nadie: es la sesión del número del equipo.
- **Si WhatsApp cierra la sesión**, borra la carpeta `data/auth/` y vuelve a
  escanear el QR.

## Cómo actualizar la info

Edita los textos en `respuestas.js` (horarios, costos, ubicación cuando el
coach la pase) y reinicia el bot (`Ctrl+C` y otra vez `node index.js`).
