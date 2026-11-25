# Bot de WhatsApp — Equipo de básquetbol

Bot con Baileys v7 (librería no oficial, por QR). Responde en el grupo del
equipo a preguntas de horarios y costos, y atiende la asistencia. No
contesta cuando no sabe la respuesta, para no spamear. Por el momento
solo contesta en el grupo (Ronda 8, 25 nov 2026): en privado no
responde. Los avisos programados solo salen en el grupo, nunca en
privado. Habla como el coach Stephen Mercado: corto y al grano, con
"Perfecto" y "Excelente", sin emojis.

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
