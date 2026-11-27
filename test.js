// Pruebas del bot. Corre con: npm test
// No necesita WhatsApp: prueba la lógica (respuestas, asistencia, avisos)
// con archivos temporales. Sale con código 1 si algo falla.

const fs = require('fs')
const os = require('os')
const path = require('path')
const { reglas, extraerTexto, normalizar, esGracias, categoriaParaEdad, LISTA_CATEGORIAS, INSCRIPCION, MENU, HORARIO, COSTOS } = require('./respuestas')
const A = require('./asistencia')
const V = require('./avisos')
const P = require('./pausa')
const E = require('./estado')
const MG = require('./modo-grupo')
const T = require('./tono')
const CN = require('./conocidos')
const C = require('./coach')
const K = require('./canal')
const S = require('./saludo')
const CE = require('./categorias')
const GE = require('./grupoelegido')
const PJ = require('./partido')
const CB = require('./cambios')
const PG = require('./pagos')
const MC = require('./marcadores')
const H = require('./historial')
const G3 = require('./grupos-entreno')
const I = require('./inteligencia')
const CC = require('./chat-coach')
const config = require('./config')
const cron = require('node-cron')

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bot-test-'))
const tmpA = path.join(tmpDir, 'asistencia.json')
const tmpG = path.join(tmpDir, 'grupos.json')

let total = 0
let fails = 0
function check(ok, label) {
  total++
  if (ok) console.log('OK  ', label)
  else { fails++; console.log('FALLO', label) }
}
const norm = normalizar
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function main() {
  // 1. Preguntas frecuentes (Fase 1): lo específico gana, el menú va al final.
  const faq = [
    ['¿Cuál es el horario?', 'Entrenamientos'],
    ['cuanto cuesta la mensualidad', 'Mensualidad'],
    ['donde entrenan', 'Berriozabal'],
    ['a qué hora entrenan', 'Entrenamientos'],
    ['hola', 'bot de WhatsApp'],
    ['hola, ¿cuánto cuesta?', 'Mensualidad'],
    ['bot, ¿cuál es el horario?', 'Entrenamientos'],
    ['juegos el domingo', 'domingos'],
    ['donde es la cancha', 'Berriozabal'],
    ['cuánto cuesta por clase', 'Por clase'],
    ['quién es el coach', 'Stephen Mercado'],
    ['algo random sin sentido', null],
    ['cómo me inscribo', '$100'],
    ['quiero entrar al equipo', '$100'],
    ['me quiero unir', '$100'],
    ['cómo entro al equipo', '$100'],
    ['cuánto debo', 'Mensualidad'],
    ['cuánto es', 'Mensualidad'],
    ['qué necesito llevar', 'hidratación'],
    ['qué llevo al entreno', 'hidratación'],
    ['qué llevo al entrenamiento', 'balón'],
    ['qué categorías hay', 'Chupón'],
    ['categorías', 'Benjamín'],
    ['categoría u-13', 'U-13'],
    ['qué categoría es sub 21', 'Sub-21'],
    ['categoría libre', 'Libre'],
    ['gracias, ¿cuánto cuesta?', 'Mensualidad'],
    ['q es el horario', 'Entrenamientos'],
    ['q cuesta la mensualidad', 'Mensualidad'],
    ['tmb quiero saber el horario', 'Entrenamientos'],
    ['orario de los entrenamientos', 'Entrenamientos'],
  ]
  for (const [msg, expected] of faq) {
    const limpio = norm(msg)
    const hit = reglas.find((r) => r.claves.some((c) => limpio.includes(c)))
    check(expected ? (hit && hit.respuesta.includes(expected)) : !hit, 'FAQ ' + JSON.stringify(msg))
  }

  // 1b. Normalización: abreviaturas de chat como palabra completa.
  check(norm('Q es el horario') === 'que es el horario', 'norm: q -> que')
  check(norm('xq cuesta?') === 'porque cuesta?', 'norm: xq -> porque')
  check(norm('pq no vienes tmb') === 'porque no vienes tambien', 'norm: pq y tmb')
  check(norm('QUESO') === 'queso', 'norm: la q dentro de una palabra no se toca')
  check(norm('¿Cuánto Cuesta?') === '¿cuanto cuesta?', 'norm: minúsculas y sin acentos')

  // 2. Próximo evento (Fase 2): con horas explícitas de México (-06:00),
  // así la prueba vale en cualquier zona horaria del servidor.
  const ev = (s) => A.proximoEvento(new Date(s))
  check(ev('2026-11-10T10:00:00-06:00').clave === 'entreno-2026-11-10', 'mar 10am -> entreno hoy')
  check(ev('2026-11-10T13:00:00-06:00').clave === 'entreno-2026-11-10', 'mar 1pm -> entreno hoy')
  check(ev('2026-11-10T19:00:00Z').clave === 'entreno-2026-11-10', 'mar 1pm México (=19:00 UTC) -> entreno hoy, también en UTC')
  check(ev('2026-11-10T18:00:00-06:00').clave === 'entreno-2026-11-11', 'mar 6pm -> entreno mié')
  check(ev('2026-11-13T18:00:00-06:00').clave === 'juego-2026-11-15', 'vie 6pm -> juego dom')
  check(ev('2026-11-14T12:00:00-06:00').clave === 'juego-2026-11-15', 'sáb -> juego dom')
  check(ev('2026-11-15T12:00:00-06:00').clave === 'juego-2026-11-15', 'dom -> juego hoy')
  check(ev('2026-11-16T10:00:00-06:00').clave === 'entreno-2026-11-16', 'lun 10am -> entreno hoy')
  check(ev('2026-11-10T10:00:00-06:00').hora === '3:30 a 5:30 pm', 'entreno trae hora')
  check(ev('2026-11-15T12:00:00-06:00').hora === null, 'juego sin hora (no inventada)')

  // 3. Intenciones (Fase 2): "me voy de vacaciones" NO confirma.
  const di = (t) => A.detectarIntencion(norm(t))
  check(di('voy al entreno') === 'confirmar', 'intención: voy al entreno')
  check(di('voy') === 'confirmar', 'intención: voy')
  check(di('me voy de vacaciones') === null, 'intención: me voy de vacaciones -> nada')
  check(di('ya me voy') === null, 'intención: ya me voy -> nada')
  check(di('me voy al entreno') === 'confirmar', 'intención: me voy al entreno')
  check(di('me voy a entrenar') === 'confirmar', 'intención: me voy a entrenar')
  check(di('no voy') === 'cancelar', 'intención: no voy')
  check(di('no puedo ir hoy') === 'cancelar', 'intención: no puedo')
  check(di('quiénes van') === 'lista', 'intención: quiénes van')
  check(di('quién va') === 'lista', 'intención: quién va')
  check(di('lista') === 'lista', 'intención: lista')
  check(di('¿cuánto cuesta?') === null, 'intención: costos -> null (lo atiende FAQ)')
  check(di('hola') === null, 'intención: hola -> null (lo atiende FAQ)')
  check(di('voy, ¿cuánto cuesta?') === 'confirmar', 'intención: voy + costos -> confirmar (asistencia primero)')

  // 3b. Próximo evento: qué es, cuándo es el próximo juego/entreno.
  const ahora = new Date('2026-11-10T10:00:00-06:00')
  const esP = (t) => A.esPreguntaProximo(norm(t))
  check(esP('¿cuándo es el próximo juego?') === true, 'próximo: ¿cuándo es el próximo juego?')
  check(esP('qué sigue') === true, 'próximo: qué sigue')
  check(esP('cuál es el siguiente entreno') === true, 'próximo: siguiente entreno')
  check(esP('¿a qué hora entrenan?') === false, 'próximo: ¿a qué hora entrenan? -> no (es horario)')
  check(esP('¿cuánto cuesta?') === false, 'próximo: ¿cuánto cuesta? -> no')
  const mP1 = A.mensajeProximo(ahora, tmpA)
  check(mP1.includes('entreno del martes, 10 de noviembre') && mP1.includes('van 0 confirmados'), 'mensaje próximo: entreno de hoy sin confirmados aún')
  check(mP1.includes('\n\n'), 'mensaje próximo: con espacios entre bloques')
  const mP2 = A.mensajeProximo(new Date('2026-11-14T12:00:00-06:00'), tmpA)
  check(mP2.includes('juego del domingo, 15 de noviembre') && mP2.includes('van 0 confirmados'), 'mensaje próximo: juego del domingo sin confirmados')
  check(A.proximoJuego(new Date('2026-11-10T10:00:00-06:00')).clave === 'juego-2026-11-15', 'próximo juego desde martes -> domingo')
  check(A.proximoEntreno(new Date('2026-11-10T10:00:00-06:00')).clave === 'entreno-2026-11-10', 'próximo entreno martes 10am -> hoy')
  check(A.proximoEntreno(new Date('2026-11-10T18:00:00-06:00')).clave === 'entreno-2026-11-11', 'próximo entreno martes 6pm -> mié')
  check(A.proximoJuego(new Date('2026-11-15T12:00:00-06:00')).clave === 'juego-2026-11-15', 'próximo juego domingo -> hoy')
  const tmpA3b = path.join(tmpDir, 'asistencia-3b.json')
  A.confirmar('5215522222222@s.whatsapp.net', 'Luis', new Date('2026-11-14T12:00:00-06:00'), tmpA3b)
  A.confirmar('5215511111111@s.whatsapp.net', 'Mich', ahora, tmpA3b)
  const lj = A.lista(ahora, tmpA3b, A.proximoJuego(ahora))
  check(lj.total === 1 && lj.evento.tipo === 'juego', 'lista del juego: trae la lista del domingo')
  const le = A.lista(ahora, tmpA3b, A.proximoEntreno(ahora))
  check(le.total === 1 && le.evento.tipo === 'entreno', 'lista del entreno: trae la lista de hoy')

  // 3c. El menú ya trae los comandos nuevos.
  const menu = reglas.find((r) => r.claves.includes('menu')).respuesta
  check(menu.includes('próximo') && menu.includes('coach'), 'menú: trae próximo y coach')
  check(menu.includes('categorías') && menu.includes('$100') && menu.includes('hidratación'), 'menú: trae categorías, inscripción $100 y qué llevar')

  // 3d. Leer el texto venga como venga: texto, respuesta, pie de foto/video.
  check(extraerTexto({ message: { conversation: 'hola' } }) === 'hola', 'texto: mensaje normal')
  check(extraerTexto({ message: { extendedTextMessage: { text: 'horario' } } }) === 'horario', 'texto: respuesta a otro mensaje')
  check(extraerTexto({ message: { imageMessage: { caption: 'costos' } } }) === 'costos', 'texto: pie de foto')
  check(extraerTexto({ message: { videoMessage: { caption: 'voy' } } }) === 'voy', 'texto: pie de video')
  check(extraerTexto({ message: { stickerMessage: {} } }) === '', 'texto: sticker sin texto -> vacío')
  check(extraerTexto({ message: {} }) === '', 'texto: mensaje sin texto -> vacío')

  // 4. Flujo confirmar/cancelar/lista (Fase 2).
  let r = A.confirmar('5215511111111@s.whatsapp.net', 'Mich', ahora, tmpA)
  check(r.estado === 'nuevo' && r.total === 1, 'confirmar Mich -> nuevo, total 1')
  r = A.confirmar('5215511111111@s.whatsapp.net', 'Mich', ahora, tmpA)
  check(r.estado === 'ya' && r.total === 1, 'confirmar Mich otra vez -> ya, sin duplicado')
  r = A.confirmar('5215522222222@s.whatsapp.net', 'Luis', ahora, tmpA)
  check(r.estado === 'nuevo' && r.total === 2, 'confirmar Luis -> total 2')
  let l = A.lista(ahora, tmpA)
  check(l.total === 2 && l.nombres.join() === 'Mich,Luis', 'lista trae a los dos')
  r = A.cancelar('5215511111111@s.whatsapp.net', ahora, tmpA)
  check(r.estado === 'quitado' && r.total === 1, 'cancelar Mich -> quitado, total 1')
  r = A.cancelar('5215511111111@s.whatsapp.net', ahora, tmpA)
  check(r.estado === 'no-estaba', 'cancelar Mich otra vez -> no-estaba')
  l = A.lista(new Date('2026-11-11T10:00:00-06:00'), tmpA)
  check(l.total === 0, 'al día siguiente la lista es nueva (vacía)')

  // 4b. Asistencia con objetivo.
  const tmpA4b = path.join(tmpDir, 'asistencia-4b.json')
  const martes = new Date('2026-11-10T10:00:00-06:00')
  check(A.eventoPedido(norm('voy al juego')) === 'juego', 'objetivo: voy al juego -> juego')
  check(A.eventoPedido(norm('voy al partido')) === 'juego', 'objetivo: voy al partido -> juego')
  check(A.eventoPedido(norm('voy al entreno')) === 'entreno', 'objetivo: voy al entreno -> entreno')
  check(A.eventoPedido(norm('me voy a entrenar')) === 'entreno', 'objetivo: me voy a entrenar -> entreno')
  check(A.eventoPedido(norm('voy')) === null, 'objetivo: voy solo -> null (próximo)')
  check(A.eventoPedido(norm('lista del juego')) === 'juego', 'objetivo: lista del juego -> juego')
  check(A.eventoPedido(norm('lista del entreno')) === 'entreno', 'objetivo: lista del entreno -> entreno')
  check(A.eventoPedido(norm('lista')) === null, 'objetivo: lista sola -> null')
  let r4 = A.confirmar('5215511111111@s.whatsapp.net', 'Mich', martes, tmpA4b, 'juego')
  check(r4.estado === 'nuevo' && r4.evento.clave === 'juego-2026-11-15', 'voy al juego el martes -> anota para el domingo')
  r4 = A.confirmar('5215522222222@s.whatsapp.net', 'Luis', martes, tmpA4b, 'entreno')
  check(r4.estado === 'nuevo' && r4.evento.clave === 'entreno-2026-11-10', 'voy al entreno el martes -> anota para hoy')
  r4 = A.confirmar('5215533333333@s.whatsapp.net', 'Ana', martes, tmpA4b)
  check(r4.estado === 'nuevo' && r4.evento.clave === 'entreno-2026-11-10', 'voy solo el martes -> próximo (entreno de hoy)')
  let l4 = A.lista(martes, tmpA4b, A.proximoJuego(martes))
  check(l4.total === 1 && l4.nombres[0] === 'Mich', 'lista del juego: solo Mich')
  r4 = A.cancelar('5215511111111@s.whatsapp.net', martes, tmpA4b, 'juego')
  check(r4.estado === 'quitado' && r4.evento.clave === 'juego-2026-11-15', 'no voy al juego -> se quita del domingo')
  l4 = A.lista(martes, tmpA4b, A.proximoEntreno(martes))
  check(l4.total === 2, 'cancelar del juego no toca la lista del entreno')

  // 4c. Pausa del coach.
  const tmpP = path.join(tmpDir, 'pausa.json')
  check(P.estaEnPausa(tmpP) === false, 'pausa: sin archivo -> no hay pausa')
  P.ponerPausa(true, tmpP)
  check(P.estaEnPausa(tmpP) === true, 'pausa: !pausa -> en pausa')
  P.ponerPausa(false, tmpP)
  check(P.estaEnPausa(tmpP) === false, 'pausa: !activa -> sin pausa')
  check(!fs.existsSync(`${tmpP}.tmp`), 'pausa: escritura atómica, sin temporal')
  check(JSON.parse(fs.readFileSync(tmpP, 'utf8')).pausa === false, 'pausa: el archivo guarda el estado')

  // 5. Avisos (Fase 3): mensajes, grupos y destinos.
  const tmpV5 = path.join(tmpDir, 'variantes-5.json')
  const evE = A.proximoEvento(new Date('2026-11-10T10:00:00-06:00'))
  const mE = V.mensajeRecordatorioEntreno(evE, 2, [], '111@g.us', tmpV5)
  check(mE.includes('entreno del martes') && mE.includes('3:30 a 5:30 pm') && mE.includes('Confirmados (2)') && mE.includes('"voy"'), 'aviso entreno: texto completo')
  const evJ = A.proximoEvento(new Date('2026-11-14T12:00:00-06:00'))
  const mJ = V.mensajeRecordatorioJuego(evJ, 0, [], '111@g.us', tmpV5)
  check(mJ.includes('juego del domingo') && mJ.includes('Confirmados hasta ahora: 0') && mJ.includes('"voy"'), 'aviso juego: texto completo')
  check(V.registrarGrupo('12345@g.us', tmpG) === true, 'grupo nuevo se guarda')
  check(V.registrarGrupo('12345@g.us', tmpG) === false, 'grupo repetido no se duplica')
  V.registrarGrupo('67890@g.us', tmpG)
  check(V.cargarGrupos(tmpG).length === 2, 'dos grupos guardados')
  const dest = V.gruposDestino({ grupoId: '99999@g.us' }, tmpG)
  check(dest.length === 1 && dest[0] === '99999@g.us', 'destino = solo el grupo de config, los aprendidos se ignoran')
  const dest2 = V.gruposDestino({ grupoId: '12345@g.us' }, tmpG)
  check(dest2.length === 1 && dest2[0] === '12345@g.us', 'config repetido no duplica (sigue siendo solo ese grupo)')
  const li = A.lista(ahora, tmpA)
  const mInt = V.mensajeRecordatorioEntreno(li.evento, li.total, [], '111@g.us', tmpV5)
  check(mInt.includes('Confirmados (1)'), 'aviso usa el conteo real de la lista')

  // 5d. Ronda 4.
  check(K.esGrupo('12345@g.us') === true, 'canal: grupo termina en @g.us')
  check(K.esGrupo('5215511111111@s.whatsapp.net') === false, 'canal: privado no es grupo')
  check(K.respondeEn('12345@g.us', { soloGrupos: true }) === true, 'canal: en grupo responde aunque soloGrupos sea true')
  check(K.respondeEn('5215511111111@s.whatsapp.net', { soloGrupos: true }) === false, 'canal: en privado no responde con soloGrupos true')
  check(K.respondeEn('5215511111111@s.whatsapp.net', { soloGrupos: false }) === true, 'canal: en privado responde con soloGrupos false')
  check(K.respondeEn('', { soloGrupos: false }) === false, 'canal: sin chat no responde')
  check(config.soloGrupos === false, 'config: soloGrupos false (individual + grupal, decisión 15/11)')
  const tmpG4 = path.join(tmpDir, 'grupos-4.json')
  check(V.registrarGrupo('5215511111111@s.whatsapp.net', tmpG4) === false, 'aviso: un privado no se aprende como destino')
  check(V.cargarGrupos(tmpG4).length === 0, 'aviso: grupos.json sigue vacío tras un privado')
  check(V.registrarGrupo('12345@g.us', tmpG4) === true, 'aviso: un grupo sí se aprende')
  check(V.gruposDestino({ grupoId: null }, tmpG4).length === 1, 'aviso: destino solo el grupo, no el privado')

  // 5e. Ronda 5.
  const tmpS = path.join(tmpDir, 'saludados.json')
  check(S.debeSaludar('5215511111111@s.whatsapp.net', '5215522222222@s.whatsapp.net', { soloGrupos: false }, tmpS) === true, 'saludo: primer privado sí saluda')
  check(S.debeSaludar('12345@g.us', '5215522222222@s.whatsapp.net', { soloGrupos: false }, tmpS) === false, 'saludo: en grupo nunca saluda')
  check(S.debeSaludar('5215511111111@s.whatsapp.net', '5215522222222@s.whatsapp.net', { soloGrupos: true }, tmpS) === false, 'saludo: con soloGrupos no hay saludo')
  S.marcarSaludado('5215522222222@s.whatsapp.net', tmpS)
  check(S.yaSaludado('5215522222222@s.whatsapp.net', tmpS) === true, 'saludo: marcado queda guardado')
  check(S.debeSaludar('5215511111111@s.whatsapp.net', '5215522222222@s.whatsapp.net', { soloGrupos: false }, tmpS) === false, 'saludo: segunda vez ya no saluda')
  check(!fs.existsSync(`${tmpS}.tmp`), 'saludo: escritura atómica, sin temporal')

  // 5b. Avisos con nombres.
  const mN1 = V.mensajeRecordatorioEntreno(evE, 2, ['Mich', 'Luis'], '111@g.us', tmpV5)
  check(mN1.includes('Confirmados (2): Mich, Luis'), 'aviso entreno: trae los nombres')
  const mN0 = V.mensajeRecordatorioEntreno(evE, 0, [], '111@g.us', tmpV5)
  check(mN0.includes('Confirmados hasta ahora: 0.'), 'aviso entreno: sin confirmados no trae nombres')
  const muchos = Array.from({ length: 17 }, (_, i) => `Persona${i + 1}`)
  const mN17 = V.mensajeRecordatorioEntreno(evE, 17, muchos, '111@g.us', tmpV5)
  check(mN17.includes('Persona15') && mN17.includes('y 2 más') && !mN17.includes('Persona16'), 'aviso entreno: máx. 15 nombres y "y 2 más"')
  const mNJ = V.mensajeRecordatorioJuego(evJ, 1, ['Ana'], '111@g.us', tmpV5)
  check(mNJ.includes('Confirmados (1): Ana'), 'aviso juego: trae el nombre')
  const tmpA5b = path.join(tmpDir, 'asistencia-5b.json')
  A.confirmar('5215511111111@s.whatsapp.net', 'Mich', new Date('2026-11-10T10:00:00-06:00'), tmpA5b)
  const mProxE = V.mensajeRecordatorioProximo(new Date('2026-11-10T10:00:00-06:00'), tmpA5b, '111@g.us', tmpV5)
  check(mProxE.includes('entreno del martes') && mProxE.includes('Mich') && mProxE.includes('Confirmados (1)'), 'recordatorio próximo (martes): entreno con Mich')
  A.confirmar('5215522222222@s.whatsapp.net', 'Luis', new Date('2026-11-14T12:00:00-06:00'), tmpA5b)
  const mProxJ = V.mensajeRecordatorioProximo(new Date('2026-11-14T12:00:00-06:00'), tmpA5b, '111@g.us', tmpV5)
  check(mProxJ.includes('juego del domingo') && mProxJ.includes('Luis'), 'recordatorio próximo (sábado): juego con Luis')

  // 5c. Comandos del coach (!pausa, !activa, !info, !recordatorio).
  const tmpA5c = path.join(tmpDir, 'asistencia-5c.json')
  const tmpP5c = path.join(tmpDir, 'pausa-5c.json')
  const tmpE5c = path.join(tmpDir, 'estado-5c.json')
  const tmpV5c = path.join(tmpDir, 'variantes-5c.json')
  E.ponerApagado(false, tmpE5c)
  const martes5c = new Date('2026-11-10T10:00:00-06:00')
  const sockFalso = { enviados: [], sendMessage: async (chatId, m) => { sockFalso.enviados.push(m.text) } }
  const opc5c = { ahora: martes5c, archivoAsistencia: tmpA5c, archivoPausa: tmpP5c, archivoEstado: tmpE5c, archivoVariantes: tmpV5c }
  let rC = await C.manejarComando('!info', sockFalso, '111@g.us', opc5c)
  check(rC.includes('activo') && rC.includes('Mensualidad') && rC.includes('entreno del martes, 10 de noviembre') && rC.includes('Confirmados hasta ahora: 0'), '!info: estado, horario, costos y próximo sin confirmados')
  check(rC.includes('\n\n'), '!info: con espacios entre bloques')
  rC = await C.manejarComando('!pausa', sockFalso, '111@g.us', opc5c)
  check(rC.includes('en pausa') && P.estaEnPausa(tmpP5c) === true, '!pausa: pone en pausa y lo guarda')
  rC = await C.manejarComando('!pausa', sockFalso, '111@g.us', opc5c)
  check(rC.includes('ya estaba en pausa'), '!pausa dos veces: avisa que ya estaba')
  rC = await C.manejarComando('!info', sockFalso, '111@g.us', opc5c)
  check(rC.includes('en pausa'), '!info en pausa: dice que está en pausa')
  A.confirmar('5215511111111@s.whatsapp.net', 'Mich', martes5c, tmpA5c)
  rC = await C.manejarComando('!recordatorio', sockFalso, '111@g.us', opc5c)
  check(rC === null && sockFalso.enviados.length === 1 && sockFalso.enviados[0].includes('entreno del martes') && sockFalso.enviados[0].includes('Mich'), '!recordatorio: manda el aviso al grupo y no responde nada más')
  rC = await C.manejarComando('!activa', sockFalso, '111@g.us', opc5c)
  check(rC.includes('bot de WhatsApp') && P.estaEnPausa(tmpP5c) === false, '!activa: quita la pausa y se presenta como bot')
  rC = await C.manejarComando('!activa', sockFalso, '111@g.us', opc5c)
  check(rC.includes('ya está activo'), '!activa dos veces: avisa que ya estaba')
  rC = await C.manejarComando('!aviso hola', sockFalso, '111@g.us', opc5c)
  check(rC.includes('comandos fáciles'), 'comando desconocido: lista los comandos')
  rC = await C.manejarComando('! pausa', sockFalso, '111@g.us', opc5c)
  check(rC.includes('en pausa'), '"! pausa" con espacio también funciona')

  // 5f. Ronda 6: categorías por edad, bienvenida y nombre+edad.
  check(categoriaParaEdad(4).nombre === 'Chupón', 'categoría: 4 -> Chupón')
  check(categoriaParaEdad(7).nombre === 'Chupón', 'categoría: 7 -> Chupón')
  check(categoriaParaEdad(8).nombre === 'Benjamín', 'categoría: 8 -> Benjamín')
  check(categoriaParaEdad(9).nombre === 'Benjamín', 'categoría: 9 -> Benjamín')
  check(categoriaParaEdad(10).nombre === 'Infantil', 'categoría: 10 -> Infantil')
  check(categoriaParaEdad(11).nombre === 'Infantil', 'categoría: 11 -> Infantil')
  check(categoriaParaEdad(12).nombre === 'U-13', 'categoría: 12 -> U-13')
  check(categoriaParaEdad(13).nombre === 'U-13', 'categoría: 13 -> U-13')
  check(categoriaParaEdad(14).nombre === 'U-15', 'categoría: 14 -> U-15')
  check(categoriaParaEdad(15).nombre === 'U-15', 'categoría: 15 -> U-15')
  check(categoriaParaEdad(16).nombre === 'U-17', 'categoría: 16 -> U-17')
  check(categoriaParaEdad(17).nombre === 'U-17', 'categoría: 17 -> U-17')
  check(categoriaParaEdad(18).nombre === 'U-19', 'categoría: 18 -> U-19')
  check(categoriaParaEdad(19).nombre === 'U-19', 'categoría: 19 -> U-19')
  check(categoriaParaEdad(20).nombre === 'Sub-21', 'categoría: 20 -> Sub-21')
  check(categoriaParaEdad(21).nombre === 'Sub-21', 'categoría: 21 -> Sub-21')
  check(categoriaParaEdad(22).nombre === 'Sub-22', 'categoría: 22 -> Sub-22')
  check(categoriaParaEdad(23).nombre === 'Categoría Libre', 'categoría: 23 -> Libre')
  check(categoriaParaEdad(30).nombre === 'Categoría Libre', 'categoría: 30 -> Libre')
  check(categoriaParaEdad(3) === null, 'categoría: 3 -> null (desde los 4)')
  check(categoriaParaEdad(6).rango === '4 a 7 años', 'categoría: rango 4 a 7 años')
  check(categoriaParaEdad(22).rango === '22 años', 'categoría: rango Sub-22 es solo 22 años')
  const ex = (t) => CE.extraerNombreEdad(t)
  let d = ex('Juan, 12 años')
  check(d && d.nombre === 'Juan' && d.edad === 12, 'nombre+edad: Juan, 12 años')
  d = ex('Pedro 10')
  check(d && d.nombre === 'Pedro' && d.edad === 10, 'nombre+edad: Pedro 10')
  d = ex('Se llama Ana, tiene 8 años')
  check(d && d.nombre === 'Ana' && d.edad === 8, 'nombre+edad: Se llama Ana, tiene 8 años')
  d = ex('Mi hijo Diego, 7')
  check(d && d.nombre === 'Diego' && d.edad === 7, 'nombre+edad: Mi hijo Diego, 7')
  d = ex('12 años')
  check(d && d.nombre === null && d.edad === 12, 'nombre+edad: 12 años sin nombre')
  check(ex('llego a las 5:30') === null, 'nombre+edad: llego a las 5:30 -> null (es una hora)')
  check(ex('tengo 5 boletos') === null, 'nombre+edad: tengo 5 boletos -> null')
  check(ex('hola') === null, 'nombre+edad: hola -> null')
  check(ex('Juan tiene 12 años y su hermano 10') !== null, 'nombre+edad: dos edades toma la primera')
  const mc = CE.mensajeCategoria('Juan', 6)
  check(mc.includes('Chupón') && mc.includes('4 a 7 años') && mc.includes('3:30 a 5:30') && mc.includes('$100') && mc.includes('cortesía') && mc.includes('hidratación') && mc.includes('Mensualidad: $500'), 'mensaje categoría: Chupón con horarios, inscripción, qué llevar y costos')
  check(CE.mensajeCategoria(null, 25).includes('Categoría Libre') && !CE.mensajeCategoria(null, 25).includes('null'), 'mensaje categoría: sin nombre, Libre, sin "null"')
  check(CE.mensajeCategoria('Ana', 3).includes('desde los 4 años'), 'mensaje categoría: 3 años -> desde los 4')
  check(S.BIENVENIDA.includes('Hechiceros Coacalco') && S.BIENVENIDA.includes('nombre y edad'), 'bienvenida: texto del coach')
  const tmpE = path.join(tmpDir, 'esperando-datos.json')
  check(S.esperandoDatos('5215522222222@s.whatsapp.net', tmpE) === false, 'esperando datos: al inicio no')
  S.marcarEsperandoDatos('5215522222222@s.whatsapp.net', tmpE)
  check(S.esperandoDatos('5215522222222@s.whatsapp.net', tmpE) === true, 'esperando datos: marcado queda guardado')
  S.quitarEsperandoDatos('5215522222222@s.whatsapp.net', tmpE)
  check(S.esperandoDatos('5215522222222@s.whatsapp.net', tmpE) === false, 'esperando datos: quitar lo borra')
  check(!fs.existsSync(`${tmpE}.tmp`), 'esperando datos: escritura atómica, sin temporal')

  // 5g. Ronda 6b: saludar al que saluda, saludo en grupo y presentación.
  check(S.esSaludo('hola') === true, 'esSaludo: hola')
  check(S.esSaludo('¡Hola!') === true, 'esSaludo: ¡Hola!')
  check(S.esSaludo('buenas tardes') === true, 'esSaludo: buenas tardes')
  check(S.esSaludo('qué tal') === true, 'esSaludo: qué tal')
  check(S.esSaludo('hola bot') === true, 'esSaludo: hola bot')
  check(S.esSaludo('hola, ¿cuánto cuesta?') === false, 'esSaludo: hola + pregunta no es solo saludo')
  check(S.esSaludo('horario') === false, 'esSaludo: horario no es saludo')
  check(S.esSaludo('') === false, 'esSaludo: vacío no es saludo')
  check(S.FUNNEL_GRUPO.includes('privado') && S.FUNNEL_GRUPO.includes('nombre y edad'), 'funnel grupo: invita al privado con nombre y edad')
  const tmpG6 = path.join(tmpDir, 'saludados-grupo.json')
  check(S.yaSaludadoGrupo('5215522222222@s.whatsapp.net', tmpG6) === false, 'saludo grupo: al inicio no')
  S.marcarSaludadoGrupo('5215522222222@s.whatsapp.net', tmpG6)
  check(S.yaSaludadoGrupo('5215522222222@s.whatsapp.net', tmpG6) === true, 'saludo grupo: marcado queda guardado')
  check(!fs.existsSync(`${tmpG6}.tmp`), 'saludo grupo: escritura atómica, sin temporal')
  check(INSCRIPCION.includes('$100') && INSCRIPCION.includes('cortesía'), 'inscripción: texto único exportado')
  check(menu.includes('\n\n') && menu.includes('bot de WhatsApp'), 'menú: con espacios y presentación de bot')
  check(LISTA_CATEGORIAS.includes('\n\n') && LISTA_CATEGORIAS.includes('*Categorías por edad:*'), 'lista categorías: con espacios y título en negrita')
  check(S.BIENVENIDA.includes('\n\n'), 'bienvenida: con espacios entre líneas')
  check(CE.mensajeCategoria('Juan', 6).includes('\n\n') && CE.mensajeCategoria('Juan', 6).includes('*Chupón*'), 'mensaje categoría: con espacios y categoría en negrita')
  check(mE.includes('\n\n') && mJ.includes('\n\n'), 'avisos: con espacios entre bloques')

  // 6. El cron dispara (cada segundo, 2.5 s).
  let disparos = 0
  const job = cron.schedule('* * * * * *', () => { disparos++ })
  await sleep(2500)
  job.stop()
  check(disparos >= 2, `cron dispara cada segundo (${disparos} veces en 2.5s)`)

  // 7. Tras una reconexión, los avisos usan la conexión NUEVA, no la vieja.
  // Como el bot inicia apagado por defecto (Ronda 10), lo activamos en un
  // archivo temporal para probar el disparo del cron.
  const tmpE7 = path.join(tmpDir, 'estado-7.json')
  E.ponerApagado(false, tmpE7)
  process.env.ESTADO_BOT_ARCHIVO = tmpE7
  delete require.cache[require.resolve('./estado')]
  const tmpG2 = path.join(tmpDir, 'grupos2.json')
  fs.writeFileSync(tmpG2, JSON.stringify(['111@g.us']))
  process.env.GRUPOS_ARCHIVO = tmpG2
  const rutaAsistencia = require.resolve('./asistencia')
  const realAsistencia = require.cache[rutaAsistencia]
  require.cache[rutaAsistencia] = {
    exports: {
      lista: () => ({
        evento: { tipo: 'entreno', nombre: 'entreno del martes 11 de noviembre', hora: '3:30 a 5:30 pm' },
        total: 2,
      }),
    },
  }
  delete require.cache[require.resolve('./avisos')]
  const V2 = require('./avisos')
  const recibidos1 = []
  const recibidos2 = []
  const sock1 = { sendMessage: async (chatId, m) => { recibidos1.push(m.text) } }
  const sock2 = { sendMessage: async (chatId, m) => { recibidos2.push(m.text) } }
  const cfg = {
    recordatorioEntreno: '* * * * * *',
    recordatorioJuego: '0 0 29 2 *', // 29 de febrero: válido, no dispara en la prueba
    zonaHoraria: 'America/Mexico_City',
    grupoId: null,
  }
  V2.programarAvisos(sock1, cfg) // primera conexión
  V2.programarAvisos(sock2, cfg) // reconexión: debe usar esta
  await sleep(2500)
  check(recibidos2.length >= 2, `avisos tras reconexión llegan por la conexión nueva (${recibidos2.length} avisos)`)
  check(recibidos1.length === 0, 'la conexión vieja ya no recibe avisos')
  check(recibidos2[0] && recibidos2[0].includes('entreno del martes 11 de noviembre'), 'el aviso tras reconexión trae el texto correcto')
  require.cache[rutaAsistencia] = realAsistencia

  // 8. Una hora inválida en config no tumba el bot: se registra el error y
  // el otro aviso sigue funcionando.
  const tmpG3 = path.join(tmpDir, 'grupos3.json')
  fs.writeFileSync(tmpG3, JSON.stringify(['222@g.us']))
  process.env.GRUPOS_ARCHIVO = tmpG3
  require.cache[rutaAsistencia] = {
    exports: {
      lista: () => ({
        evento: { tipo: 'entreno', nombre: 'entreno del martes 11 de noviembre', hora: '3:30 a 5:30 pm' },
        total: 2,
      }),
    },
  }
  delete require.cache[require.resolve('./avisos')]
  const V3 = require('./avisos')
  const recibidos3 = []
  const sock3 = { sendMessage: async (chatId, m) => { recibidos3.push(m.text) } }
  let noTumbo = true
  try {
    V3.programarAvisos(sock3, {
      recordatorioEntreno: '* * * * * *',
      recordatorioJuego: 'basura-no-es-cron',
      zonaHoraria: 'America/Mexico_City',
      grupoId: null,
    })
  } catch { noTumbo = false }
  check(noTumbo, 'hora inválida en config no tumba el bot')
  await sleep(2500)
  check(recibidos3.length >= 1, `el aviso válido sigue funcionando aunque el otro sea inválido (${recibidos3.length} avisos)`)
  require.cache[rutaAsistencia] = realAsistencia

  // 9. Escrituras atómicas: 20 confirmaciones rápidas no corrompen el archivo.
  const tmpA2 = path.join(tmpDir, 'asistencia2.json')
  const fechaAtom = new Date('2026-11-10T10:00:00-06:00')
  for (let i = 0; i < 20; i++) {
    A.confirmar(`52155000000${String(i).padStart(2, '0')}@s.whatsapp.net`, `Persona${i}`, fechaAtom, tmpA2)
  }
  let atomOk = false
  try {
    const datos = JSON.parse(fs.readFileSync(tmpA2, 'utf8'))
    atomOk = datos['entreno-2026-11-10'].length === 20
  } catch { atomOk = false }
  check(atomOk, '20 confirmaciones rápidas: archivo válido con 20 personas')
  check(!fs.existsSync(`${tmpA2}.tmp`), 'no quedan archivos temporales tras escribir')

  // 10. Ronda 7: grupo elegido, solo avisos + asistencia en el grupo, y
  // lectura del anuncio del partido con sus 3 recordatorios.
  // 10a. Grupo elegido: se guarda, se lee y manda el de config.
  const tmpGE = path.join(tmpDir, 'grupo-elegido.json')
  check(GE.cargar(tmpGE) === null, 'grupo elegido: sin archivo -> null')
  check(GE.guardar('111@g.us', tmpGE) === '111@g.us', 'grupo elegido: se guarda')
  check(GE.cargar(tmpGE) === '111@g.us', 'grupo elegido: se lee de vuelta')
  check(GE.guardar('no-es-grupo', tmpGE) === null, 'grupo elegido: un privado no se guarda')
  check(GE.elegido({ grupoId: null }, tmpGE) === '111@g.us', 'grupo elegido: sin config manda el guardado')
  check(GE.elegido({ grupoId: '999@g.us' }, tmpGE) === '999@g.us', 'grupo elegido: el de config manda sobre el guardado')
  check(GE.limpiar(tmpGE) === true && GE.cargar(tmpGE) === null, 'grupo elegido: limpiar lo borra')
  check(!fs.existsSync(`${tmpGE}.tmp`), 'grupo elegido: escritura atómica, sin temporal')

  // 10b. Canal y avisos con grupo elegido: los demás grupos se ignoran.
  check(K.respondeEn('111@g.us', { soloGrupos: false }, '111@g.us') === true, 'canal: en el grupo elegido sí responde')
  check(K.respondeEn('222@g.us', { soloGrupos: false }, '111@g.us') === false, 'canal: en otro grupo no responde')
  check(K.respondeEn('5215511111111@s.whatsapp.net', { soloGrupos: false }, '111@g.us') === true, 'canal: en privado sigue respondiendo con grupo elegido')
  check(K.respondeEn('222@g.us', { soloGrupos: false }) === true, 'canal: sin grupo elegido, en todos como antes')
  const tmpG7 = path.join(tmpDir, 'grupos-7.json')
  check(V.registrarGrupo('222@g.us', tmpG7, '111@g.us') === false, 'aviso: con grupo elegido no se aprende otro grupo')
  check(V.cargarGrupos(tmpG7).length === 0, 'aviso: grupos.json sigue vacío tras ignorar el otro grupo')
  check(V.registrarGrupo('111@g.us', tmpG7, '111@g.us') === true, 'aviso: el grupo elegido sí se aprende')
  const dest7 = V.gruposDestino({ grupoId: null }, tmpG7, '111@g.us')
  check(dest7.length === 1 && dest7[0] === '111@g.us', 'aviso: destino solo el grupo elegido')

  // 10c. Comandos !grupo y !grupos.
  const sockG = {
    enviados: [],
    sendMessage: async (chatId, m) => { sockG.enviados.push(m.text) },
    groupMetadata: async (id) => ({ subject: id === '111@g.us' ? 'Hechiceros' : 'Selectivo' }),
  }
  const tmpGE2 = path.join(tmpDir, 'grupo-elegido-2.json')
  const tmpG7b = path.join(tmpDir, 'grupos-7b.json')
  V.registrarGrupo('222@g.us', tmpG7b)
  let rG = await C.manejarComando('!grupo', sockG, '111@g.us', { archivoGrupoElegido: tmpGE2 })
  check(rG.includes('Hechiceros') && rG.toLowerCase().includes('grupo del bot') && GE.cargar(tmpGE2) === '111@g.us', '!grupo: guarda el grupo y confirma con su nombre')
  rG = await C.manejarComando('!grupo', sockG, '5215511111111@s.whatsapp.net', { archivoGrupoElegido: tmpGE2 })
  check(rG.toLowerCase().includes('no en privado'), '!grupo en privado: pide mandarlo en el grupo')
  rG = await C.manejarComando('!grupos', sockG, '111@g.us', { archivoGrupoElegido: tmpGE2, archivoGrupos: tmpG7b })
  check(rG.includes('Hechiceros') && rG.includes('grupo del bot') && rG.includes('Selectivo'), '!grupos: lista los grupos con el elegido marcado')
  rG = await C.manejarComando('!nose', sockG, '111@g.us', {})
  check(rG.includes('!grupo') && rG.includes('!grupos'), 'ayuda: trae !grupo y !grupos')
  const grupoIdOrig = config.grupoId
  config.grupoId = '999@g.us'
  rG = await C.manejarComando('!grupo', sockG, '111@g.us', { archivoGrupoElegido: tmpGE2 })
  check(rG.includes('config.js'), '!grupo con grupo fijado en config: no lo cambia')
  config.grupoId = grupoIdOrig

  // 10d. Leer el anuncio del coach: día, hora y rival.
  // Miércoles 18 nov 2026, 10:00 hora de México.
  const miercoles = new Date('2026-11-18T10:00:00-06:00')
  const pa = (t, a = miercoles) => PJ.parsearAnuncio(t, a)
  let pj = pa('Buenos días a todos. Espero se encuentren bien, jugamos el domingo a las 1:00 Hechiceros vs Rezball. Confirmar asistencia')
  check(pj && pj.fecha.toISOString() === '2026-11-22T19:00:00.000Z' && pj.rival === 'Rezball', 'partido: el anuncio real del coach -> domingo 13:00 vs Rezball')
  pj = pa('Partido el sábado a las 4')
  check(pj && pj.fecha.toISOString() === '2026-11-21T22:00:00.000Z' && pj.rival === null, 'partido: sábado a las 4 -> 16:00 sin rival')
  pj = pa('mañana jugamos a las 10')
  check(pj && pj.fecha.toISOString() === '2026-11-19T16:00:00.000Z', 'partido: mañana a las 10 -> jueves 10:00')
  pj = pa('hoy a las 3 pm vs Halcones')
  check(pj && pj.fecha.toISOString() === '2026-11-18T21:00:00.000Z' && pj.rival === 'Halcones', 'partido: hoy 3 pm vs Halcones')
  pj = pa('el domingo jugamos a las 13:00')
  check(pj && pj.fecha.toISOString() === '2026-11-22T19:00:00.000Z', 'partido: domingo 13:00 en 24 h')
  pj = pa('jugamos el 23 a las 5')
  check(pj && pj.fecha.toISOString() === '2026-11-23T23:00:00.000Z', 'partido: el 23 a las 5 -> 17:00')
  pj = pa('jugamos el próximo domingo a las 2', new Date('2026-11-22T10:00:00-06:00'))
  check(pj && pj.fecha.toISOString() === '2026-11-29T20:00:00.000Z', 'partido: el próximo domingo en domingo -> el siguiente')
  pj = pa('jugamos el domingo a las 10')
  check(pj && pj.fecha.toISOString() === '2026-11-22T16:00:00.000Z', 'partido: a las 10 sin am/pm -> 10:00 am')
  pj = pa('jugamos el domingo a las 3')
  check(pj && pj.fecha.toISOString() === '2026-11-22T21:00:00.000Z', 'partido: a las 3 sin am/pm -> 3:00 pm')
  pj = pa('jugamos el domingo a las 8 pm')
  check(pj && pj.fecha.toISOString() === '2026-11-23T02:00:00.000Z', 'partido: a las 8 pm -> 20:00')
  pj = pa('jugamos el domingo a las 8 am')
  check(pj && pj.fecha.toISOString() === '2026-11-22T14:00:00.000Z', 'partido: a las 8 am -> 08:00')
  check(pa('jugamos bien el domingo') === null, 'partido: jugamos bien el domingo -> null (sin hora)')
  check(pa('hola a todos') === null, 'partido: hola -> null')
  check(pa('nos vemos el domingo a la 1') === null, 'partido: nos vemos el domingo -> null (no es anuncio)')
  check(pa('hoy a las 8') === null, 'partido: hoy a las 8 ya pasó -> null')
  check(pa('') === null, 'partido: vacío -> null')

  // 10e. Los 3 recordatorios: 12 h, 2 h y 30 min antes. El de 12 h
  // nunca sale de noche: si cae entre 10 pm y 8 am, sale a las 8 am
  // siguientes. Para un juego domingo 13:00, el de 12 h cae domingo
  // 1:00 am y se mueve a domingo 8:00 am.
  const juegoDom13 = new Date('2026-11-22T13:00:00-06:00')
  const rec13 = PJ.horariosRecordatorio(juegoDom13)
  check(rec13.length === 3, 'recordatorios: juego domingo 13:00 -> 3 avisos')
  check(rec13[0].tipo === '12h' && rec13[0].en.toISOString() === '2026-11-22T14:00:00.000Z', 'recordatorios: 12 h antes cae 1 am del domingo -> se mueve a domingo 8:00 am')
  check(rec13[1].tipo === '2h' && rec13[1].en.toISOString() === '2026-11-22T17:00:00.000Z', 'recordatorios: 2 h antes -> domingo 11:00 am')
  check(rec13[2].tipo === '30m' && rec13[2].en.toISOString() === '2026-11-22T18:30:00.000Z', 'recordatorios: 30 min antes -> domingo 12:30 pm')
  const rec10 = PJ.horariosRecordatorio(new Date('2026-11-22T10:00:00-06:00'))
  check(rec10.length === 2 && rec10.map((r) => r.tipo).join() === '2h,30m', 'recordatorios: juego 10:00 -> el de 12 h cae sábado 10 pm, se mueve a domingo 8 am y choca con el de 2 h')
  const rec20 = PJ.horariosRecordatorio(new Date('2026-11-22T20:00:00-06:00'))
  check(rec20.length === 3 && rec20[0].en.toISOString() === '2026-11-22T14:00:00.000Z', 'recordatorios: juego 20:00 -> 12 h antes es 8:00 am, no se mueve')

  // 10f. Anunciar guarda el partido y la confirmación dice lo que entendió.
  const tmpPJ = path.join(tmpDir, 'partido.json')
  check(PJ.anunciar('hola a todos', miercoles, tmpPJ) === null, 'anunciar: hola no es un partido')
  const j1 = PJ.anunciar('jugamos el domingo a las 1:00 Hechiceros vs Rezball', miercoles, tmpPJ)
  check(j1 && j1.rival === 'Rezball' && j1.avisos.length === 3, 'anunciar: guarda el partido con 3 recordatorios')
  check(PJ.cargar(tmpPJ).fechaISO === '2026-11-22T19:00:00.000Z', 'anunciar: el partido queda guardado')
  check(!fs.existsSync(`${tmpPJ}.tmp`), 'anunciar: escritura atómica, sin temporal')
  const mConf = PJ.mensajeConfirmacion(j1)
  check(mConf.includes('domingo, 22 de noviembre') && mConf.includes('1:00 pm') && mConf.includes('Rezball'), 'confirmación: día, hora y rival')
  check(mConf.includes('domingo 8:00 am') && mConf.includes('domingo 11:00 am') && mConf.includes('domingo 12:30 pm'), 'confirmación: las 3 horas de aviso')
  const m12 = PJ.mensajeRecordatorioPartido(j1, j1.avisos[0], 0, [])
  check(m12.includes('Hoy hay partido') && m12.includes('domingo, 22 de noviembre') && m12.includes('1:00 pm') && m12.includes('Rezball') && m12.includes('Confirmados hasta ahora: 0'), 'aviso 12 h: hoy, con hora, rival y confirmados')
  const m30 = PJ.mensajeRecordatorioPartido(j1, j1.avisos[2], 2, ['Mich', 'Luis'])
  check(m30.includes('Hoy hay partido — faltan 30 minutos') && m30.includes('Confirmados (2): Mich, Luis'), 'aviso 30 min: hoy, con nombres')
  const evJuego = { tipo: 'juego', clave: 'juego-2026-11-22', nombre: 'juego del domingo, 22 de noviembre' }
  check(PJ.textoEventoJuego(evJuego, tmpPJ) === 'juego del domingo, 22 de noviembre a las 1:00 pm vs Rezball', 'evento: el juego anunciado trae hora y rival')
  check(PJ.textoEventoJuego({ tipo: 'juego', clave: 'juego-2026-11-29', nombre: 'juego del domingo, 29 de noviembre' }, tmpPJ) === 'juego del domingo, 29 de noviembre', 'evento: otro domingo no es el anunciado')
  check(PJ.textoEventoJuego({ tipo: 'entreno', clave: 'entreno-2026-11-18', nombre: 'entreno del martes, 18 de noviembre' }, tmpPJ) === 'entreno del martes, 18 de noviembre', 'evento: el entreno no cambia')

  // 10g. Los recordatorios se mandan a su hora y quedan marcados.
  const t0 = new Date()
  const tmpPJ2 = path.join(tmpDir, 'partido-2.json')
  const tmpE10g = path.join(tmpDir, 'estado-10g.json')
  E.ponerApagado(false, tmpE10g)
  const juegoT = { fechaISO: new Date(t0.getTime() + 31 * 60 * 1000).toISOString(), rival: 'Rezball', avisos: [{ tipo: '30m', enISO: new Date(t0.getTime() + 1200).toISOString(), enviado: false }] }
  PJ.guardar(juegoT, tmpPJ2)
  const sockT = { enviados: [], sendMessage: async (chatId, m) => { sockT.enviados.push(m.text) } }
  const armados = PJ.programarRecordatorios(sockT, '111@g.us', { archivo: tmpPJ2, ahora: t0, archivoEstado: tmpE10g })
  check(armados === 1, 'recordatorio 30m: se arma 1 temporizador')
  await sleep(2000)
  check(sockT.enviados.length === 1 && sockT.enviados[0].includes('faltan 30 minutos'), 'recordatorio 30m: se manda a su hora')
  check(PJ.cargar(tmpPJ2).avisos[0].enviado === true, 'recordatorio 30m: queda marcado como enviado')
  check(PJ.programarRecordatorios(sockT, '111@g.us', { archivo: tmpPJ2, ahora: t0, archivoEstado: tmpE10g }) === 0, 'recordatorio 30m: ya enviado no se vuelve a armar')
  check(PJ.programarRecordatorios(sockT, null, { archivo: tmpPJ2, archivoEstado: tmpE10g }) === 0, 'recordatorio: sin grupo no se arma nada')

  // 11. Ronda 8/10: tono de robot, rotación, apagado por defecto, solo-grupo.
  // 11a. Rotación de variantes: 3 por tipo, nunca el mismo dos veces
  // seguidas en el mismo chat, y cada chat rota por su cuenta.
  const tmpV8 = path.join(tmpDir, 'variantes.json')
  check(T.cuantas('voyNuevo') === 3 && T.cuantas('gracias') === 3 && T.cuantas('avisoEntreno') === 3 && T.cuantas('saludo') === 3, 'tono: 3 variantes por tipo')
  const pVoy = { nombre: 'Mich', evento: 'entreno del martes, 10 de noviembre (3:30 a 5:30 pm)', total: 2 }
  const v1 = T.rotar('voyNuevo', pVoy, '111@g.us', tmpV8)
  const v2 = T.rotar('voyNuevo', pVoy, '111@g.us', tmpV8)
  const v3 = T.rotar('voyNuevo', pVoy, '111@g.us', tmpV8)
  const v4 = T.rotar('voyNuevo', pVoy, '111@g.us', tmpV8)
  check(v1 !== v2 && v2 !== v3 && v1 !== v3, 'tono: voyNuevo rota 3 textos distintos')
  check(v4 === v1, 'tono: la cuarta vez vuelve a la primera variante')
  check(v1.includes('anoté') && v1.includes('Mich') && v1.includes('2'), 'tono: voyNuevo trae tono amigable, nombre y total')
  const vOtro = T.rotar('voyNuevo', pVoy, '222@g.us', tmpV8)
  check(vOtro === v1, 'tono: otro grupo empieza su propia rotación en la primera variante')
  check(JSON.parse(fs.readFileSync(tmpV8, 'utf8'))['111@g.us|voyNuevo'] === 0, 'tono: la última variante queda guardada en el archivo')
  check(!fs.existsSync(`${tmpV8}.tmp`), 'tono: escritura atómica, sin temporal')
  // "Gracias" rota: las 3 son distintas y en tono amigable.
  const g1 = T.rotar('gracias', {}, '111@g.us', tmpV8)
  const g2 = T.rotar('gracias', {}, '111@g.us', tmpV8)
  const g3 = T.rotar('gracias', {}, '111@g.us', tmpV8)
  check(g1 !== g2 && g2 !== g3 && g1 !== g3, 'tono: gracias rota 3 acuses distintos')
  // Ninguna variante lleva emojis ni tono formal.
  const pDummy = { nombre: 'Mich', evento: 'entreno del martes', total: 2, lineas: '1. Mich', hora: '3:30 a 5:30 pm', confirmados: 'Confirmados (2): Mich, Luis', mes: 'noviembre', numero: 1, integrantesTxt: 'Jugadores del Grupo 1: Juan' }
  let sinEmoji = true
  for (const tipo of Object.keys(T.VARIANTES)) {
    const txt = T.rotar(tipo, pDummy, 'prueba-emoji', tmpV8)
    if (/[🏀🤖]/.test(txt) || /estimado socio/i.test(txt)) sinEmoji = false
  }
  check(sinEmoji, 'tono: ninguna variante lleva emojis ni "Estimado socio"')

  // 11b. "Gracias" solo es acuse; con pregunta es la pregunta.
  check(esGracias('gracias') === true, 'gracias: gracias solo -> acuse')
  check(esGracias('muchas gracias') === true, 'gracias: muchas gracias -> acuse')
  check(esGracias('¡Gracias!') === true, 'gracias: ¡Gracias! -> acuse')
  check(esGracias('gracias, ¿cuánto cuesta?') === false, 'gracias: gracias + pregunta no es solo gracias')
  check(esGracias('horario') === false, 'gracias: horario no es gracias')
  check(esGracias('') === false, 'gracias: vacío no es gracias')
  check(!reglas.find((r) => r.claves.some((c) => norm('gracias').includes(c))), 'gracias: ya no hay regla fija de gracias (rota en tono.js)')

  // 11c. Estado del bot: apagado por defecto hasta que el coach active.
  const tmpE8 = path.join(tmpDir, 'estado-bot.json')
  const tmpP8 = path.join(tmpDir, 'pausa-8.json')
  check(E.estaApagado(tmpE8) === true, 'estado: sin archivo -> apagado por defecto (espera activación del coach)')
  check(E.modo(tmpE8, tmpP8) === 'apagado', 'estado: sin nada -> apagado')
  E.ponerApagado(true, tmpE8)
  check(E.estaApagado(tmpE8) === true, 'estado: !apagar -> apagado')
  check(E.modo(tmpE8, tmpP8) === 'apagado', 'estado: apagado manda sobre todo')
  check(!fs.existsSync(`${tmpE8}.tmp`), 'estado: escritura atómica, sin temporal')
  check(JSON.parse(fs.readFileSync(tmpE8, 'utf8')).apagado === true, 'estado: el archivo guarda el apagado')
  E.ponerApagado(false, tmpE8)
  P.ponerPausa(true, tmpP8)
  check(E.modo(tmpE8, tmpP8) === 'pausa', 'estado: sin apagado y en pausa -> pausa')
  P.ponerPausa(false, tmpP8)
  check(E.modo(tmpE8, tmpP8) === 'activo', 'estado: sin apagado ni pausa -> activo')

  // 11d. Modo solo-grupo.
  const tmpMG8 = path.join(tmpDir, 'modo-grupo.json')
  check(MG.soloGrupo(tmpMG8) === true, 'solo-grupo: sin archivo -> solo grupo (decisión 25/11)')
  MG.ponerSoloGrupo(false, tmpMG8)
  check(MG.soloGrupo(tmpMG8) === false, 'solo-grupo: poner false -> responde también en privado')
  MG.ponerSoloGrupo(true, tmpMG8)
  check(MG.soloGrupo(tmpMG8) === true, 'solo-grupo: poner true -> solo grupo de nuevo')
  check(!fs.existsSync(`${tmpMG8}.tmp`), 'solo-grupo: escritura atómica, sin temporal')

  // 11e. Comandos !apagar, !encender, !activar y !estado.
  const tmpA8 = path.join(tmpDir, 'asistencia-8.json')
  const tmpP8b = path.join(tmpDir, 'pausa-8b.json')
  const tmpE8b = path.join(tmpDir, 'estado-bot-8b.json')
  const tmpV8e = path.join(tmpDir, 'variantes-8e.json')
  const sock8 = { enviados: [], sendMessage: async (chatId, m) => { sock8.enviados.push(m.text) } }
  const opc8 = { ahora: martes5c, archivoAsistencia: tmpA8, archivoPausa: tmpP8b, archivoEstado: tmpE8b, archivoVariantes: tmpV8e }
  let r8 = await C.manejarComando('!estado', sock8, '111@g.us', opc8)
  check(r8.includes('apagado'), '!estado: al inicio dice apagado (espera activación del coach)')
  r8 = await C.manejarComando('!apagar', sock8, '111@g.us', opc8)
  check(r8.includes('ya estaba apagado') && E.estaApagado(tmpE8b) === true, '!apagar al inicio: ya estaba apagado')
  r8 = await C.manejarComando('!encender', sock8, '111@g.us', opc8)
  check(r8.includes('bot de WhatsApp') && E.estaApagado(tmpE8b) === false && P.estaEnPausa(tmpP8b) === false, '!encender: activa el bot y se presenta')
  r8 = await C.manejarComando('!estado', sock8, '111@g.us', opc8)
  check(r8.includes('activo'), '!estado tras !encender: dice activo')
  r8 = await C.manejarComando('!apagar', sock8, '111@g.us', opc8)
  check(r8.includes('apagado') && E.estaApagado(tmpE8b) === true, '!apagar: apaga todo y lo guarda')
  r8 = await C.manejarComando('!info', sock8, '111@g.us', opc8)
  check(r8.includes('apagado'), '!info apagado: dice que está apagado')
  r8 = await C.manejarComando('!encender', sock8, '111@g.us', opc8)
  check(r8.includes('bot de WhatsApp') && E.estaApagado(tmpE8b) === false, '!encender: vuelve a encender todo')
  r8 = await C.manejarComando('!encender', sock8, '111@g.us', opc8)
  check(r8.includes('ya está activo'), '!encender dos veces: avisa que ya estaba')
  await C.manejarComando('!apagar', sock8, '111@g.us', opc8)
  await C.manejarComando('!pausa', sock8, '111@g.us', opc8)
  r8 = await C.manejarComando('!encender', sock8, '111@g.us', opc8)
  check(E.modo(tmpE8b, tmpP8b) === 'activo', '!encender quita también la pausa: vuelve a activo')
  r8 = await C.manejarComando('!nose', sock8, '111@g.us', opc8)
  check(r8.includes('!apagar') && r8.includes('!encender') && r8.includes('!estado'), 'ayuda: trae !apagar, !encender y !estado')

  // 11f. Los avisos rotan: 3 saludos distintos, todos con los datos.
  const tmpV8b = path.join(tmpDir, 'variantes-avisos.json')
  const a1 = V.mensajeRecordatorioEntreno(evE, 2, ['Mich', 'Luis'], '111@g.us', tmpV8b)
  const a2 = V.mensajeRecordatorioEntreno(evE, 2, ['Mich', 'Luis'], '111@g.us', tmpV8b)
  const a3 = V.mensajeRecordatorioEntreno(evE, 2, ['Mich', 'Luis'], '111@g.us', tmpV8b)
  const a4 = V.mensajeRecordatorioEntreno(evE, 2, ['Mich', 'Luis'], '111@g.us', tmpV8b)
  check(a1 !== a2 && a2 !== a3 && a4 === a1, 'aviso entreno: rota 3 textos distintos')
  check(a1.includes('entreno del martes') && a1.includes('3:30 a 5:30 pm') && a1.includes('Confirmados (2): Mich, Luis'), 'aviso entreno: la variante trae hora y confirmados')
  const aOtro = V.mensajeRecordatorioEntreno(evE, 2, ['Mich', 'Luis'], '222@g.us', tmpV8b)
  check(aOtro === a1, 'aviso entreno: otro grupo rota por su cuenta')
  const aj1 = V.mensajeRecordatorioJuego(evJ, 1, ['Ana'], '111@g.us', tmpV8b)
  const aj2 = V.mensajeRecordatorioJuego(evJ, 1, ['Ana'], '111@g.us', tmpV8b)
  check(aj1 !== aj2 && aj1.includes('juego del domingo') && aj1.includes('Confirmados (1): Ana'), 'aviso juego: rota y trae el nombre')

  // 11g. El recordatorio del partido rota el saludo y respeta el apagado.
  const tmpV8c = path.join(tmpDir, 'variantes-partido.json')
  const mp1 = PJ.mensajeRecordatorioPartido({ fechaISO: '2026-11-22T19:00:00.000Z', rival: 'Rezball' }, { tipo: '30m', enISO: '2026-11-22T18:30:00.000Z' }, 0, [], '111@g.us', tmpV8c)
  const mp2 = PJ.mensajeRecordatorioPartido({ fechaISO: '2026-11-22T19:00:00.000Z', rival: 'Rezball' }, { tipo: '30m', enISO: '2026-11-22T18:30:00.000Z' }, 0, [], '111@g.us', tmpV8c)
  check(mp1 !== mp2 && mp1.includes('Hoy hay partido') && mp1.includes('faltan 30 minutos') && mp1.includes('Rezball'), 'aviso partido: rota el saludo y trae hora, rival y faltan 30 minutos')
  const t8 = new Date()
  const tmpPJ8a = path.join(tmpDir, 'partido-8a.json')
  const tmpE8c = path.join(tmpDir, 'estado-bot-8c.json')
  E.ponerApagado(true, tmpE8c)
  const juego8a = { fechaISO: new Date(t8.getTime() + 31 * 60 * 1000).toISOString(), rival: 'Rezball', avisos: [{ tipo: '30m', enISO: new Date(t8.getTime() + 1200).toISOString(), enviado: false }] }
  PJ.guardar(juego8a, tmpPJ8a)
  const sock8a = { enviados: [], sendMessage: async (chatId, m) => { sock8a.enviados.push(m.text) } }
  const arm8a = PJ.programarRecordatorios(sock8a, '111@g.us', { archivo: tmpPJ8a, ahora: t8, archivoEstado: tmpE8c })
  check(arm8a === 1, 'recordatorio partido apagado: se arma el temporizador')
  await sleep(2000)
  check(sock8a.enviados.length === 0, 'recordatorio partido apagado: no sale mientras está apagado')
  check(PJ.cargar(tmpPJ8a).avisos[0].enviado === true, 'recordatorio partido apagado: queda marcado como enviado')

  // 11h. Textos del usuario: sin emojis ni "Estimado socio".
  const textosUsuario = [MENU, HORARIO, COSTOS, LISTA_CATEGORIAS, INSCRIPCION, S.BIENVENIDA, S.FUNNEL_GRUPO, CE.mensajeCategoria('Juan', 6)]
  check(textosUsuario.every((t) => !/[🏀🤖]/.test(t)), 'tono: menú, bienvenida, funnel, categoría y datos sin emojis')
  check(!/estimado socio/i.test(textosUsuario.join(' ')), 'tono: ningún texto dice "Estimado socio"')

  // 12. Conocidos y tono amigable de bot (sin frases secas).
  const tmpC12 = path.join(tmpDir, 'conocidos-12.json')
  const num12 = '5215511111111@s.whatsapp.net'
  check(CN.yaConocido(num12, tmpC12) === false, 'conocido: al inicio no')
  check(CN.yaConocido('', tmpC12) === false, 'conocido: sin número no')
  check(CN.marcarConocido(num12, tmpC12) === true, 'conocido: marcar la primera vez')
  check(CN.marcarConocido(num12, tmpC12) === false, 'conocido: marcar dos veces no duplica')
  check(CN.yaConocido(num12, tmpC12) === true, 'conocido: después de marcar sí')
  check(CN.yaConocido('5215522222222@s.whatsapp.net', tmpC12) === false, 'conocido: otro número sigue sin conocer')
  check(JSON.parse(fs.readFileSync(tmpC12, 'utf8')).includes(num12), 'conocido: el número queda guardado en el archivo')
  check(!fs.existsSync(`${tmpC12}.tmp`), 'conocido: escritura atómica, sin temporal')

  // 12b. enLugarDeMenu.
  const tmpV12b = path.join(tmpDir, 'variantes-12b.json')
  const sal12 = CN.enLugarDeMenu(MENU, true, '111@g.us', tmpV12b)
  check(!sal12.includes('Consultas de información') && sal12.includes('bot de WhatsApp'), 'saludo repetido: saludo corto de bot, sin menú')
  check(CN.enLugarDeMenu(MENU, false, '111@g.us', tmpV12b) === MENU, 'menú nuevo: a un número nuevo sí se le muestra')
  check(CN.enLugarDeMenu(COSTOS, true, '111@g.us', tmpV12b) === COSTOS, 'pregunta conocida: solo esa respuesta, sin menú ni saludo')
  check(CN.enLugarDeMenu(null, true, '111@g.us', tmpV12b) === null, 'menú: sin respuesta no inventa saludo')

  // 12c. Número repetido que dice "voy" de nuevo.
  const tmpA12 = path.join(tmpDir, 'asistencia-12.json')
  A.confirmar(num12, 'Mich', ahora, tmpA12)
  const rep12 = A.confirmar(num12, 'Mich', ahora, tmpA12)
  check(rep12.estado === 'ya', 'voy repetido: asistencia dice ya')
  const tmpV12 = path.join(tmpDir, 'variantes-12.json')
  const acks12 = [0, 1, 2].map(() => T.rotar('voyYa', { nombre: 'Mich', evento: 'entreno del martes, 10 de noviembre (3:30 a 5:30 pm)' }, '111@g.us', tmpV12))
  check(acks12.every((a) => !a.includes('Consultas de información')), 'voy repetido: ningún acuse trae el menú')
  check(acks12.every((a) => a.toLowerCase().includes('confirmado') || a.toLowerCase().includes('en la lista') || a.toLowerCase().includes('anotado')), 'voy repetido: todos dicen que ya estaba anotado')
  check(acks12[0].includes('Ya te tenía en la lista'), 'voy repetido: el primero usa tono amigable')
  check(new Set(acks12).size === 3, 'voy repetido: las 3 variantes son distintas')

  // 12d. Número repetido que saluda.
  const saludos12 = [0, 1, 2].map(() => T.rotar('saludoConocido', {}, '111@g.us', tmpV12))
  check(saludos12.every((s) => !s.includes('Consultas de información')), 'saludo repetido: ningún saludo trae el menú')
  check(saludos12.every((s) => !s.includes('\n\n')), 'saludo repetido: todos cortos, un solo bloque')
  check(saludos12.every((s) => s.includes('bot de WhatsApp')), 'saludo repetido: todos se identifican como bot de WhatsApp')
  check(new Set(saludos12).size === 3, 'saludo repetido: las 3 variantes son distintas')

  // 12e. Tono amigable de bot: sin frases secas/burocráticas ni emojis.
  const SECO = /Consulta procesada|Baja registrada|Registro bloqueado|Parámetro requerido|Sistema activado|Sin cambios:|Estimado socio/i
  let amigableOk = true
  for (const tipo of Object.keys(T.VARIANTES)) {
    for (let i = 0; i < 3; i++) {
      const txt = T.rotar(tipo, pDummy, 'prueba-amigable', tmpV12)
      if (SECO.test(txt) || /[🏀🤖]/.test(txt)) amigableOk = false
    }
  }
  check(amigableOk, 'tono 11: todas las variantes usan tono amigable, sin frases secas ni emojis')
  const textos10 = [MENU, HORARIO, COSTOS, LISTA_CATEGORIAS, INSCRIPCION, S.BIENVENIDA, S.FUNNEL_GRUPO, CE.mensajeCategoria('Juan', 6), A.mensajeProximo(ahora, tmpA12)]
  check(textos10.every((t) => !SECO.test(t) && !/[🏀🤖]/.test(t)), 'textos 11: sin frases secas ni emojis en FAQ, bienvenida y categoría')
  check(HORARIO.includes('Con gusto') && COSTOS.includes('Con gusto') && INSCRIPCION.includes('Con gusto'), 'FAQ 11: horario, costos e inscripción en tono amigable')
  check(HORARIO.includes('Entrenamientos') && COSTOS.includes('Mensualidad') && COSTOS.includes('Por clase'), 'FAQ 11: mantiene todos los datos')

  // 13. Ronda 9: !ayuda, !cancelar/!cambio, doble jornada, !cierre/!faltan,
  // mensualidad, !resumen, !marcador/!temporada.
  // 13a. !ayuda: incluye los comandos anteriores y los nuevos.
  const comandosAyuda = ['!pausa', '!activa', '!activar', '!apagar', '!desactivar', '!encender', '!estado', '!info', '!recordatorio', '!grupo', '!grupos', '!entrenan', '!gruposentreno', '!cancelar', '!cambio', '!cierre', '!faltan', '!pagado', '!pagos', '!resumen', '!marcador', '!temporada', '!ayuda']
  check(comandosAyuda.every((c) => C.AYUDA.includes(c)), 'ayuda: trae todos los comandos')
  check(!/estimado socio/i.test(C.AYUDA) && !/🏀|🤖/.test(C.AYUDA), 'ayuda: sin tono formal ni emojis')
  const sock9 = { enviados: [], sendMessage: async (chatId, m) => { sock9.enviados.push(m.text) }, groupMetadata: async (id) => ({ subject: id === '111@g.us' ? 'Hechiceros' : 'Selectivo', participants: [{ id: '5215511111111@s.whatsapp.net' }, { id: '5215522222222@s.whatsapp.net' }] }) }
  const rAyuda = await C.manejarComando('!ayuda', sock9, '111@g.us', {})
  check(rAyuda.includes('!cancelar entreno') && rAyuda.includes('!marcador'), '!ayuda: el comando devuelve la lista')
  const rAyuda2 = await C.manejarComando('!nose', sock9, '111@g.us', {})
  check(rAyuda2.includes('!ayuda') && rAyuda2.includes('!temporada'), 'ayuda: comando desconocido devuelve la lista')

  // 13b. cambios.js: horas, cancelaciones y cambios de hora.
  check(CB.parsearHora('4:00') && CB.parsearHora('4:00').texto === '4:00 pm' && CB.parsearHora('4:00').h === 16, 'cambio: 4:00 -> 4:00 pm')
  check(CB.parsearHora('4') && CB.parsearHora('4').h === 16, 'cambio: 4 -> 4:00 pm')
  check(CB.parsearHora('10') && CB.parsearHora('10').h === 10, 'cambio: 10 -> 10:00 am')
  check(CB.parsearHora('8 pm') && CB.parsearHora('8 pm').h === 20, 'cambio: 8 pm -> 20:00')
  check(CB.parsearHora('sin hora') === null, 'cambio: sin hora -> null')
  const tmpCB = path.join(tmpDir, 'cambios.json')
  check(CB.cancelar('entreno-2026-11-10', 'entreno', tmpCB) === true, 'cancelar: la primera vez sí')
  check(CB.cancelar('entreno-2026-11-10', 'entreno', tmpCB) === false, 'cancelar: dos veces no duplica')
  check(CB.estaCancelado('entreno-2026-11-10', tmpCB) === true, 'cancelar: queda marcado')
  check(CB.estaCancelado('entreno-2026-11-11', tmpCB) === false, 'cancelar: otro día no')
  check(CB.guardarHora('entreno-2026-11-10', '4:00 pm', tmpCB) === '4:00 pm', 'cambio: se guarda la hora nueva')
  check(CB.horaPara('entreno-2026-11-10', tmpCB) === '4:00 pm', 'cambio: se lee la hora nueva')
  check(CB.horaPara('entreno-2026-11-11', tmpCB) === null, 'cambio: sin cambio no hay hora')
  check(!fs.existsSync(`${tmpCB}.tmp`), 'cambios: escritura atómica, sin temporal')

  // 13c. !cancelar y !cambio (coach).
  const tmpCB9 = path.join(tmpDir, 'cambios-9.json')
  const tmpPJ9c = path.join(tmpDir, 'partido-9c.json')
  const opc9c = { ahora: martes5c, archivoCambios: tmpCB9, archivoPartido: tmpPJ9c, archivoAsistencia: tmpA }
  let r9c = await C.manejarComando('!cancelar', sock9, '111@g.us', opc9c)
  check(r9c.includes('!cancelar entreno'), '!cancelar solo: pide aclarar qué se cancela')
  r9c = await C.manejarComando('!cancelar entreno', sock9, '111@g.us', opc9c)
  check(r9c.includes('cancelado') && r9c.includes('martes, 10 de noviembre') && r9c.includes('miércoles, 11 de noviembre'), '!cancelar entreno: avisa y dice el siguiente')
  check(CB.estaCancelado('entreno-2026-11-10', tmpCB9) === true, '!cancelar entreno: queda guardado')
  r9c = await C.manejarComando('!cancelar entreno', sock9, '111@g.us', opc9c)
  check(r9c.includes('ya estaba cancelado'), '!cancelar entreno dos veces: avisa que ya estaba')
  r9c = await C.manejarComando('!cancelar juego', sock9, '111@g.us', { ...opc9c, ahora: miercoles })
  check(r9c.includes('cancelado') && r9c.includes('domingo, 22 de noviembre') && r9c.includes('lunes, 23 de noviembre'), '!cancelar juego: avisa y dice el siguiente entreno')
  check(CB.estaCancelado('juego-2026-11-22', tmpCB9) === true, '!cancelar juego: queda guardado')
  // !cancelar juego con partido anunciado: lo quita y ya no se arma nada.
  const tmpPJ9c2 = path.join(tmpDir, 'partido-9c2.json')
  const tmpCB9c2 = path.join(tmpDir, 'cambios-9c2.json')
  PJ.anunciar('jugamos el domingo a las 1:00 Hechiceros vs Rezball', miercoles, tmpPJ9c2)
  check(PJ.cargarJuegos(tmpPJ9c2).length === 1, '!cancelar juego: hay un partido anunciado')
  r9c = await C.manejarComando('!cancelar juego', sock9, '111@g.us', { ...opc9c, ahora: miercoles, archivoPartido: tmpPJ9c2, archivoCambios: tmpCB9c2 })
  check(PJ.cargarJuegos(tmpPJ9c2).length === 0, '!cancelar juego: el partido anunciado se quita')
  check(PJ.programarRecordatorios(sock9, '111@g.us', { archivo: tmpPJ9c2, ahora: miercoles }) === 0, '!cancelar juego: ya no se arma ningún recordatorio')
  // !cambio
  const tmpCB9b = path.join(tmpDir, 'cambios-9b.json')
  const opc9cb = { ahora: martes5c, archivoCambios: tmpCB9b, archivoPartido: tmpPJ9c }
  r9c = await C.manejarComando('!cambio', sock9, '111@g.us', opc9cb)
  check(r9c.includes('!cambio entreno'), '!cambio solo: pide aclarar qué cambia')
  r9c = await C.manejarComando('!cambio entreno', sock9, '111@g.us', opc9cb)
  check(r9c.includes('falta la hora'), '!cambio sin hora: pide la hora')
  r9c = await C.manejarComando('!cambio entreno 4:00', sock9, '111@g.us', opc9cb)
  check(r9c.includes('4:00 pm') && r9c.includes('3:30 a 5:30 pm'), '!cambio entreno: avisa la hora nueva y la vieja')
  check(CB.horaPara('entreno-2026-11-10', tmpCB9b) === '4:00 pm', '!cambio entreno: la hora nueva queda guardada')
  const evCambio = { nombre: 'entreno del martes, 10 de noviembre', hora: CB.horaPara('entreno-2026-11-10', tmpCB9b) || '3:30 a 5:30 pm' }
  const avisoCambio = V.mensajeRecordatorioEntreno(evCambio, 0, [], '111@g.us', path.join(tmpDir, 'variantes-9c.json'))
  check(avisoCambio.includes('4:00 pm'), 'aviso 13:00: con el cambio anuncia la hora nueva')
  check(A.mensajeProximo(martes5c, tmpA, tmpCB9b).includes('4:00 pm'), 'próximo: con el cambio dice la hora nueva')
  const tmpPJ9c3 = path.join(tmpDir, 'partido-9c3.json')
  PJ.anunciar('jugamos el domingo a las 1:00 Hechiceros vs Rezball', miercoles, tmpPJ9c3)
  r9c = await C.manejarComando('!cambio juego 2:00', sock9, '111@g.us', { ...opc9cb, ahora: miercoles, archivoPartido: tmpPJ9c3 })
  check(r9c.includes('1:00 pm') && r9c.includes('2:00 pm'), '!cambio juego: avisa la hora vieja y la nueva')
  check(PJ.cargar(tmpPJ9c3).fechaISO === '2026-11-22T20:00:00.000Z', '!cambio juego: el partido queda a las 2:00 pm')
  r9c = await C.manejarComando('!cambio juego 3:00', sock9, '111@g.us', { ...opc9cb, ahora: miercoles, archivoPartido: path.join(tmpDir, 'partido-9c-vacio.json') })
  check(r9c.includes('No hay ningún juego anunciado'), '!cambio juego sin partido: avisa que no hay nada que cambiar')

  // 13d. Doble jornada.
  const doble = 'Buenas tardes a todas. Espero se encuentren bien, tenemos doble jornada también el domingo a las 1:00 y 2:00. Hechiceras vs StarsB, Hechiceras vs Centrlas. Confirmar asistencia'
  const dj = PJ.parsearAnuncios(doble, miercoles)
  check(dj.length === 2, 'doble jornada: son dos juegos')
  check(dj[0].fecha.toISOString() === '2026-11-22T19:00:00.000Z' && dj[0].rival === 'StarsB', 'doble jornada: primero domingo 13:00 vs StarsB')
  check(dj[1].fecha.toISOString() === '2026-11-22T20:00:00.000Z' && dj[1].rival === 'Centrlas', 'doble jornada: segundo domingo 14:00 vs Centrlas')
  check(PJ.parsearAnuncio(doble, miercoles).fecha.toISOString() === '2026-11-22T19:00:00.000Z', 'doble jornada: parsearAnuncio sigue devolviendo el primero')
  const tmpPJ9d = path.join(tmpDir, 'partido-9d.json')
  const djGuardados = PJ.anunciarJuegos(doble, miercoles, tmpPJ9d)
  check(djGuardados.length === 2 && PJ.cargarJuegos(tmpPJ9d).length === 2, 'doble jornada: se guardan los dos juegos')
  check(djGuardados[0].avisos.length === 3 && djGuardados[1].avisos.length === 3, 'doble jornada: cada juego con sus 3 recordatorios')
  const evDoble = { tipo: 'juego', clave: 'juego-2026-11-22', nombre: 'juego del domingo, 22 de noviembre' }
  check(PJ.textoEventoJuego(evDoble, tmpPJ9d) === 'juego del domingo, 22 de noviembre a las 1:00 pm vs StarsB y 2:00 pm vs Centrlas', 'doble jornada: el evento muestra los dos juegos')
  const confDoble = PJ.mensajeConfirmacionJuegos(djGuardados)
  check(confDoble.includes('StarsB') && confDoble.includes('Centrlas') && confDoble.includes('1:00 pm') && confDoble.includes('2:00 pm'), 'doble jornada: la confirmación trae los dos juegos')
  check(PJ.programarRecordatorios(sock9, '111@g.us', { archivo: tmpPJ9d, ahora: miercoles }) === 6, 'doble jornada: se arman 6 recordatorios (3 por juego)')
  const juegosDoble = PJ.cargarJuegos(tmpPJ9d)
  check(PJ.resolverJuegoObjetivo(norm('voy al de las 2'), juegosDoble) === 1, 'doble jornada: voy al de las 2 -> el segundo')
  check(PJ.resolverJuegoObjetivo(norm('voy al segundo'), juegosDoble) === 1, 'doble jornada: voy al segundo -> el segundo')
  check(PJ.resolverJuegoObjetivo(norm('voy al primero'), juegosDoble) === 0, 'doble jornada: voy al primero -> el primero')
  check(PJ.resolverJuegoObjetivo(norm('voy'), juegosDoble) === null, 'doble jornada: voy solo no especifica -> el próximo')
  check(PJ.resolverJuegoObjetivo(norm('voy al de las 3'), juegosDoble) === 'ambiguo', 'doble jornada: voy al de las 3 no existe -> ambiguo')
  check(PJ.resolverJuegoObjetivo(norm('voy al de la 1'), juegosDoble) === 0, 'doble jornada: voy al de la 1 -> el primero')
  const pregDoble = PJ.preguntaJuego(juegosDoble)
  check(pregDoble.includes('1:00 pm') && pregDoble.includes('2:00 pm'), 'doble jornada: la pregunta trae las dos horas')
  const tmpA9d = path.join(tmpDir, 'asistencia-9d.json')
  const evJ1 = PJ.eventoParaJuego(juegosDoble[0])
  const evJ2 = PJ.eventoParaJuego(juegosDoble[1])
  check(evJ1.clave === 'juego-2026-11-22-1300' && evJ2.clave === 'juego-2026-11-22-1400', 'doble jornada: cada juego con su propia clave')
  check(evJ1.nombre.includes('1:00 pm') && evJ1.nombre.includes('StarsB'), 'doble jornada: el evento del juego trae hora y rival')
  A.confirmar('5215511111111@s.whatsapp.net', 'Mich', miercoles, tmpA9d, 'juego', evJ1)
  A.confirmar('5215522222222@s.whatsapp.net', 'Luis', miercoles, tmpA9d, 'juego', evJ2)
  check(A.lista(miercoles, tmpA9d, evJ1).nombres.join() === 'Mich', 'doble jornada: lista del primer juego solo Mich')
  check(A.lista(miercoles, tmpA9d, evJ2).nombres.join() === 'Luis', 'doble jornada: lista del segundo juego solo Luis')
  PJ.anunciarJuegos('jugamos el domingo a las 3:00 Hechiceros vs Halcones', miercoles, tmpPJ9d)
  check(PJ.cargarJuegos(tmpPJ9d).length === 1 && PJ.cargarJuegos(tmpPJ9d)[0].rival === 'Halcones', 'doble jornada: un anuncio nuevo el mismo día reemplaza los dos')
  PJ.anunciarJuegos('jugamos el domingo a las 1:00 Hechiceros vs StarsB', miercoles, tmpPJ9d)
  PJ.anunciarJuegos('jugamos el 29 a las 1:00 Hechiceros vs Tigres', miercoles, tmpPJ9d)
  check(PJ.cargarJuegos(tmpPJ9d).length === 2, 'doble jornada: el anuncio de otro domingo no borra el primero')
  const tmpPJ9v = path.join(tmpDir, 'partido-9v.json')
  PJ.guardar({ fechaISO: '2026-11-22T19:00:00.000Z', rival: 'Rezball', avisos: [{ tipo: '30m', enISO: '2026-11-22T18:30:00.000Z', enviado: false }] }, tmpPJ9v)
  check(PJ.cargar(tmpPJ9v).rival === 'Rezball' && PJ.cargarJuegos(tmpPJ9v).length === 1, 'partido: archivo viejo de un juego se lee igual')

  // 13e. !cierre y !faltan.
  const tmpA9e = path.join(tmpDir, 'asistencia-9e.json')
  A.confirmar('5215511111111@s.whatsapp.net', 'Mich', martes5c, tmpA9e)
  A.confirmar('5215522222222@s.whatsapp.net', 'Luis', martes5c, tmpA9e)
  const tmpV9e = path.join(tmpDir, 'variantes-9e.json')
  const opc9e = { ahora: martes5c, archivoAsistencia: tmpA9e, archivoVariantes: tmpV9e }
  let r9e = await C.manejarComando('!cierre', sock9, '111@g.us', opc9e)
  check(r9e.includes('2 confirmados') && r9e.includes('Mich') && r9e.includes('Luis'), '!cierre: lista final con conteo y nombres')
  const tmpA9e0 = path.join(tmpDir, 'asistencia-9e0.json')
  r9e = await C.manejarComando('!cierre', sock9, '111@g.us', { ...opc9e, archivoAsistencia: tmpA9e0 })
  check(r9e.includes('0 confirmados'), '!cierre vacío: avisa que nadie confirma')
  const tmpA9f = path.join(tmpDir, 'asistencia-9f.json')
  A.confirmar('5215522222222@s.whatsapp.net', 'Luis', new Date('2026-11-09T10:00:00-06:00'), tmpA9f)
  A.confirmar('5215511111111@s.whatsapp.net', 'Mich', martes5c, tmpA9f)
  const sock9f = {
    enviados: [],
    sendMessage: async (chatId, m) => { sock9f.enviados.push(m.text) },
    user: { id: '5215657383923@s.whatsapp.net' },
    groupMetadata: async (id) => ({
      subject: 'Hechiceros',
      participants: [
        { id: '5215511111111@s.whatsapp.net' },
        { id: '5215522222222@s.whatsapp.net' },
        { id: '5215533333333@s.whatsapp.net' },
        { id: '5215657383923@s.whatsapp.net' },
      ],
    }),
  }
  r9e = await C.manejarComando('!faltan', sock9f, '111@g.us', { ahora: martes5c, archivoAsistencia: tmpA9f })
  check(r9e.includes('faltan 2') && r9e.includes('Luis') && r9e.includes('5215533333333'), '!faltan: los que faltan, con nombre si se conoce y número si no')
  check(!r9e.includes('5215657383923'), '!faltan: el coach no se cuenta')
  check(!r9e.includes('Mich'), '!faltan: quien ya confirmó no sale')
  r9e = await C.manejarComando('!faltan', sock9f, '5215511111111@s.whatsapp.net', { ahora: martes5c, archivoAsistencia: tmpA9f, archivoGrupoElegido: path.join(tmpDir, 'grupo-elegido-vacio.json') })
  check(r9e.includes('dentro del grupo'), '!faltan en privado sin grupo: pide mandarlo en el grupo')

  // 13f. Mensualidad.
  check(PG.MENSUALIDAD === 500, 'pagos: la mensualidad es $500')
  check(PG.mesActual(new Date('2026-11-10T10:00:00-06:00')) === '2026-11', 'pagos: mes actual 2026-11')
  check(PG.etiquetaMes('2026-11') === 'noviembre de 2026', 'pagos: etiqueta noviembre de 2026')
  const tmpPG = path.join(tmpDir, 'pagos.json')
  const tmpA9p = path.join(tmpDir, 'asistencia-9p.json')
  A.confirmar('5215522222222@s.whatsapp.net', 'Luis', martes5c, tmpA9p)
  let pg = PG.marcarPagado('Juan', martes5c, tmpPG, tmpA9p)
  check(pg.estado === 'nuevo' && pg.nombre === 'Juan' && pg.mes === '2026-11', 'pagado: marca por nombre')
  pg = PG.marcarPagado('Juan', martes5c, tmpPG, tmpA9p)
  check(pg.estado === 'ya', 'pagado: dos veces no duplica')
  pg = PG.marcarPagado('5215522222222', martes5c, tmpPG, tmpA9p)
  check(pg.estado === 'nuevo' && pg.nombre === 'Luis', 'pagado: por número resuelve el nombre')
  check(PG.pagadosDe('2026-11', tmpPG).length === 2, 'pagos: dos pagados este mes')
  check(PG.pagadosDe('2026-10', tmpPG).length === 0, 'pagos: el mes pasado vacío')
  const roster9p = [
    { telefono: '5215511111111@s.whatsapp.net', nombre: 'Mich' },
    { telefono: '5215522222222@s.whatsapp.net', nombre: 'Luis' },
    { telefono: '5215533333333@s.whatsapp.net', nombre: 'Ana' },
  ]
  PG.marcarPagado('Mich', martes5c, tmpPG, tmpA9p)
  const est9p = PG.estadoMes('2026-11', roster9p, tmpPG)
  check(est9p.pagaron.join() === 'Mich,Luis' && est9p.faltan.join() === 'Ana', 'pagos: pagaron y faltan')
  check(!fs.existsSync(`${tmpPG}.tmp`), 'pagos: escritura atómica, sin temporal')
  const tmpV9p = path.join(tmpDir, 'variantes-9p.json')
  const mMens = V.mensajeRecordatorioMensualidad('2026-11', '111@g.us', tmpV9p)
  check(mMens.includes('$500') && mMens.includes('noviembre'), 'mensualidad día 1: recuerda los $500 del mes')
  const mMens15 = V.mensajeRecordatorioMensualidad15('2026-11', '111@g.us', tmpV9p)
  check(mMens15.includes('$500') && !mMens15.includes('Ana'), 'mensualidad día 15: suave, sin señalar a nadie')
  check(V.faltanPagos('2026-11', roster9p, tmpPG) === true, 'mensualidad día 15: hay pendientes')
  PG.marcarPagado('Ana', martes5c, tmpPG, tmpA9p)
  check(V.faltanPagos('2026-11', roster9p, tmpPG) === false, 'mensualidad día 15: si todos pagaron, no hay recordatorio')
  check(V.faltanPagos('2026-11', null, tmpPG) === true, 'mensualidad día 15: sin roster no se calla el recordatorio')
  const tmpPG9 = path.join(tmpDir, 'pagos-9.json')
  const opc9p = { ahora: martes5c, archivoPagos: tmpPG9, archivoAsistencia: tmpA9p }
  r9e = await C.manejarComando('!pagado', sock9, '111@g.us', opc9p)
  check(r9e.includes('!pagado Juan'), '!pagado solo: pide a quién')
  r9e = await C.manejarComando('!pagado Juan', sock9, '111@g.us', opc9p)
  check(r9e.includes('Juan') && r9e.includes('pagó'), '!pagado Juan: lo marca')
  r9e = await C.manejarComando('!pagado Juan', sock9, '111@g.us', opc9p)
  check(r9e.includes('ya aparecía como pagado'), '!pagado Juan dos veces: avisa que ya estaba')
  r9e = await C.manejarComando('!pagado 5215522222222', sock9, '111@g.us', opc9p)
  check(r9e.includes('Luis') && r9e.includes('pagó'), '!pagado por número: marca y resuelve el nombre')
  r9e = await C.manejarComando('!pagos', sock9, '111@g.us', opc9p)
  check(r9e.includes('noviembre de 2026 ($500)') && r9e.includes('Pagaron (1)') && r9e.includes('Luis'), '!pagos: estado del mes con pagados')

  // 13g. Historial y !resumen semanal.
  const tmpA9h = path.join(tmpDir, 'asistencia-9h.json')
  const tmpH9 = path.join(tmpDir, 'historial-9.json')
  const lunes9 = new Date('2026-11-09T10:00:00-06:00')
  A.confirmar('5215511111111@s.whatsapp.net', 'Mich', lunes9, tmpA9h)
  A.confirmar('5215522222222@s.whatsapp.net', 'Luis', lunes9, tmpA9h)
  A.confirmar('5215511111111@s.whatsapp.net', 'Mich', martes5c, tmpA9h)
  A.confirmar('5215533333333@s.whatsapp.net', 'Ana', new Date('2026-11-15T10:00:00-06:00'), tmpA9h, 'juego')
  A.confirmar('5215544444444@s.whatsapp.net', 'Pedro', new Date('2026-11-11T10:00:00-06:00'), tmpA9h)
  check(A.archivarPasados(new Date('2026-11-11T10:00:00-06:00'), tmpA9h, tmpH9) === 2, 'historial: archiva lunes y martes, el domingo sigue')
  check(A.archivarPasados(new Date('2026-11-11T10:00:00-06:00'), tmpA9h, tmpH9) === 0, 'historial: segunda vez no duplica')
  check(A.cargarHistorial(tmpH9).length === 2, 'historial: dos eventos archivados')
  check(A.cargar(tmpA9h)['juego-2026-11-15'].length === 1, 'historial: el juego del domingo sigue en asistencia')
  const evSem = H.eventosSemana(new Date('2026-11-11T10:00:00-06:00'))
  check(evSem.length === 6 && evSem[0].clave === 'entreno-2026-11-09' && evSem[5].clave === 'juego-2026-11-15', 'resumen: la semana es lun 9 a dom 15')
  const roster9h = [
    { telefono: '5215511111111@s.whatsapp.net', nombre: 'Mich' },
    { telefono: '5215522222222@s.whatsapp.net', nombre: 'Luis' },
    { telefono: '5215533333333@s.whatsapp.net', nombre: 'Ana' },
    { telefono: '5215544444444@s.whatsapp.net', nombre: 'Pedro' },
  ]
  const res9h = H.resumenSemana(new Date('2026-11-11T10:00:00-06:00'), tmpA9h, tmpH9, roster9h)
  const lin9h = Object.fromEntries(res9h.lineas.map((l) => [l.clave, l.total]))
  check(lin9h['entreno-2026-11-09'] === 2 && lin9h['entreno-2026-11-10'] === 1 && lin9h['juego-2026-11-15'] === 1, 'resumen: conteos de lunes, martes y domingo')
  check(res9h.faltantes.map((f) => `${f.nombre}(${f.faltas})`).join() === 'Ana(2),Pedro(2),Luis(1)', 'resumen: los que más faltaron, en orden')
  const msgGrupo9h = H.mensajeResumen(res9h, false)
  check(msgGrupo9h.includes('lunes 9: 2 asistieron') && msgGrupo9h.includes('Próximo evento:') && !msgGrupo9h.includes('faltas'), 'resumen en grupo: conteos y próximo, sin señalar a nadie')
  const msgPriv9h = H.mensajeResumen(res9h, true)
  check(msgPriv9h.includes('más faltas') && msgPriv9h.includes('Ana (2)'), 'resumen en privado: sí van los que más faltaron')
  // !resumen por el coach: en el grupo y en privado.
  const tmpGE9h = path.join(tmpDir, 'grupo-elegido-9h.json')
  GE.guardar('111@g.us', tmpGE9h)
  const sock9h = {
    enviados: [],
    sendMessage: async (chatId, m) => { sock9h.enviados.push(m.text) },
    user: { id: '5215657383923@s.whatsapp.net' },
    groupMetadata: async (id) => ({
      subject: 'Hechiceros',
      participants: [
        { id: '5215511111111@s.whatsapp.net' },
        { id: '5215522222222@s.whatsapp.net' },
        { id: '5215533333333@s.whatsapp.net' },
        { id: '5215544444444@s.whatsapp.net' },
        { id: '5215657383923@s.whatsapp.net' },
      ],
    }),
  }
  const opc9h = { ahora: new Date('2026-11-11T10:00:00-06:00'), archivoAsistencia: tmpA9h, archivoHistorial: tmpH9, archivoGrupoElegido: tmpGE9h }
  r9e = await C.manejarComando('!resumen', sock9h, '111@g.us', opc9h)
  check(r9e.includes('Resumen semanal') && !r9e.includes('más faltas'), '!resumen en grupo: conteos sin faltantes')
  r9e = await C.manejarComando('!resumen', sock9h, '5215511111111@s.whatsapp.net', opc9h)
  check(r9e.includes('más faltas') && r9e.includes('Pedro (2)'), '!resumen en privado: con los que más faltaron')

  // 13h. !marcador y !temporada.
  let mcr = MC.parsearMarcador('ganamos 45-38 vs StarsB')
  check(mcr && mcr.resultado === 'ganado' && mcr.nosotros === 45 && mcr.ellos === 38 && mcr.rival === 'StarsB', 'marcador: ganamos 45-38 vs StarsB')
  mcr = MC.parsearMarcador('perdimos 30-40')
  check(mcr && mcr.resultado === 'perdido' && mcr.nosotros === 30 && mcr.ellos === 40 && mcr.rival === null, 'marcador: perdimos 30-40 sin rival')
  mcr = MC.parsearMarcador('empatamos 50-50 vs Centrlas')
  check(mcr && mcr.resultado === 'empatado' && mcr.nosotros === 50 && mcr.ellos === 50, 'marcador: empatamos 50-50')
  mcr = MC.parsearMarcador('45-38 vs StarsB')
  check(mcr && mcr.resultado === 'ganado', 'marcador: sin palabra se deduce del marcador (45-38 gana)')
  mcr = MC.parsearMarcador('38-45 vs StarsB')
  check(mcr && mcr.resultado === 'perdido', 'marcador: sin palabra se deduce (38-45 pierde)')
  mcr = MC.parsearMarcador('ganamos 45 a 38 vs StarsB')
  check(mcr && mcr.nosotros === 45 && mcr.ellos === 38, 'marcador: 45 a 38 también vale')
  check(MC.parsearMarcador('nos vemos el domingo') === null, 'marcador: sin números no inventa')
  check(MC.parsearMarcador('') === null, 'marcador: vacío no inventa')
  const tmpMC = path.join(tmpDir, 'marcadores.json')
  MC.registrar({ resultado: 'ganado', nosotros: 45, ellos: 38, rival: 'StarsB' }, martes5c, tmpMC)
  MC.registrar({ resultado: 'perdido', nosotros: 30, ellos: 40, rival: 'Halcones' }, martes5c, tmpMC)
  MC.registrar({ resultado: 'empatado', nosotros: 50, ellos: 50, rival: null }, martes5c, tmpMC)
  const temp9 = MC.temporada(tmpMC)
  check(temp9.ganados === 1 && temp9.perdidos === 1 && temp9.empatados === 1 && temp9.total === 3, 'temporada: 1 ganado, 1 perdido, 1 empatado')
  check(MC.mensajeResultado({ resultado: 'ganado', nosotros: 45, ellos: 38, rival: 'StarsB' }).includes('victoria 45-38'), 'marcador: anuncio de victoria en tono de robot')
  check(MC.mensajeResultado({ resultado: 'perdido', nosotros: 30, ellos: 40, rival: 'Halcones' }).includes('derrota 30-40'), 'marcador: anuncio de derrota en tono de robot')
  check(MC.mensajeTemporada(tmpMC).includes('1 ganados, 1 perdidos y 1 empatados'), 'temporada: el récord en texto')
  check(MC.mensajeTemporada(path.join(tmpDir, 'marcadores-vacio.json')).includes('Todavía no hay marcadores'), 'temporada vacía: avisa que no hay nada')
  check(!fs.existsSync(`${tmpMC}.tmp`), 'marcadores: escritura atómica, sin temporal')
  const tmpMC9 = path.join(tmpDir, 'marcadores-9.json')
  r9e = await C.manejarComando('!marcador', sock9, '111@g.us', { ahora: martes5c, archivoMarcadores: tmpMC9 })
  check(r9e.includes('!marcador ganamos'), '!marcador solo: pide el formato')
  r9e = await C.manejarComando('!marcador ganamos 45-38 vs StarsB', sock9, '111@g.us', { ahora: martes5c, archivoMarcadores: tmpMC9 })
  check(r9e.includes('victoria 45-38 vs StarsB'), '!marcador: anuncia el resultado')
  check(MC.cargar(tmpMC9).length === 1, '!marcador: queda guardado')
  r9e = await C.manejarComando('!temporada', sock9, '111@g.us', { archivoMarcadores: tmpMC9 })
  check(r9e.includes('1 ganados, 0 perdidos y 0 empatados'), '!temporada: el récord del coach')

  // 13i. Regresiones Ronda 9.
  check(T.cuantas('cierre') === 3 && T.cuantas('eventoCancelado') === 3 && T.cuantas('avisoMensualidad') === 3 && T.cuantas('avisoMensualidad15') === 3, 'tono 9: 3 variantes por tipo nuevo')
  const pDummy9 = { nombre: 'Mich', evento: 'entreno del martes', total: 2, lineas: '1. Mich', hora: '3:30 a 5:30 pm', confirmados: 'Confirmados (2): Mich, Luis', mes: 'noviembre' }
  let sinEmoji9 = true
  for (const tipo of ['cierre', 'eventoCancelado', 'avisoMensualidad', 'avisoMensualidad15']) {
    const txt = T.rotar(tipo, pDummy9, 'prueba-9', path.join(tmpDir, 'variantes-9.json'))
    if (/[🏀🤖]/.test(txt) || /estimado socio/i.test(txt)) sinEmoji9 = false
  }
  check(sinEmoji9, 'tono 9: las variantes nuevas sin emojis ni "Estimado socio"')
  check(config.recordatorioMensualidad === '0 9 1 * *' && config.recordatorioMensualidad15 === '0 9 15 * *', 'config: crons de mensualidad día 1 y 15 a las 9 am')

  // 14. Ronda 10: 3 grupos de entrenamiento (1, 2, 3), activación obligatoria
  // por el coach con presentación rotativa, tono amigable e inteligencia.
  const tmpGE10 = path.join(tmpDir, 'grupos-entreno-10.json')
  const tmpV10 = path.join(tmpDir, 'variantes-10.json')
  const tmpE10 = path.join(tmpDir, 'estado-10.json')
  const tmpP10 = path.join(tmpDir, 'pausa-10.json')
  const opc10 = { ahora: martes5c, archivoGruposEntreno: tmpGE10, archivoVariantes: tmpV10, archivoEstado: tmpE10, archivoPausa: tmpP10 }

  check(E.estaApagado(tmpE10) === true, 'ronda 10: inicia desactivado hasta que el coach lo active')
  const act1 = await C.manejarComando('!activar', sock9, '111@g.us', opc10)
  check(act1.includes('bot de WhatsApp') && act1.includes('ayudo') && E.estaApagado(tmpE10) === false, 'ronda 10: !activar enciende y presenta al bot de WhatsApp')
  await C.manejarComando('!desactivar', sock9, '111@g.us', opc10)
  check(E.estaApagado(tmpE10) === true, 'ronda 10: !desactivar apaga el bot')
  const act2 = await C.manejarComando('!activar', sock9, '111@g.us', opc10)
  await C.manejarComando('!apagar', sock9, '111@g.us', opc10)
  const act3 = await C.manejarComando('!activar', sock9, '111@g.us', opc10)
  check(act1 !== act2 && act2 !== act3 && act1 !== act3, 'ronda 10: al activar no responde siempre lo mismo (3 variantes rotativas)')
  check([act1, act2, act3].every((a) => a.includes('bot de WhatsApp') && a.includes('Grupo 1, 2 o 3')), 'ronda 10: todas las variantes de activación mencionan bot de WhatsApp y grupos 1, 2, 3')

  check(G3.grupoActivo(tmpGE10) === null, 'grupos entreno: al inicio ningún grupo activo')
  let r10 = await C.manejarComando('!grupo 1 Juan, Ana, Pedro', sock9, '111@g.us', opc10)
  check(r10.includes('Grupo 1') && r10.includes('Juan, Ana, Pedro'), '!grupo 1 nombres: registra integrantes del Grupo 1')
  r10 = await C.manejarComando('!grupo 2 Luis, Sofía', sock9, '111@g.us', opc10)
  check(r10.includes('Grupo 2') && r10.includes('Luis, Sofía'), '!grupo 2 nombres: registra integrantes del Grupo 2')
  r10 = await C.manejarComando('!grupo 3 Carlos', sock9, '111@g.us', opc10)
  check(r10.includes('Grupo 3') && r10.includes('Carlos'), '!grupo 3 nombres: registra integrantes del Grupo 3')
  r10 = await C.manejarComando('!grupo 1 agregar María', sock9, '111@g.us', opc10)
  check(r10.includes('María') && G3.obtenerGrupo(1, tmpGE10).integrantes.length === 4, '!grupo 1 agregar: añade integrante sin borrar anteriores')
  r10 = await C.manejarComando('!grupo 1 quitar Pedro', sock9, '111@g.us', opc10)
  check(r10.includes('quité a Pedro') && G3.obtenerGrupo(1, tmpGE10).integrantes.length === 3, '!grupo 1 quitar: elimina integrante')
  r10 = await C.manejarComando('!grupo 1', sock9, '111@g.us', opc10)
  check(r10.includes('Grupo 1') && r10.includes('Juan') && r10.includes('Ana') && r10.includes('María') && G3.grupoActivo(tmpGE10).numero === 1, '!grupo 1: activa Grupo 1 y anuncia quién entrena')
  r10 = await C.manejarComando('!grupo2', sock9, '111@g.us', opc10)
  check(r10.includes('Grupo 2') && r10.includes('Luis') && G3.grupoActivo(tmpGE10).numero === 2, '!grupo2 (sin espacio): activa Grupo 2 (solo entrena un grupo)')
  r10 = await C.manejarComando('!grupo 3', sock9, '111@g.us', opc10)
  check(r10.includes('Grupo 3') && r10.includes('Carlos') && G3.grupoActivo(tmpGE10).numero === 3, '!grupo 3: activa Grupo 3')
  r10 = await C.manejarComando('!grupo 4', sock9, '111@g.us', opc10)
  check(r10.includes('no existe') && r10.includes('Grupo 1, Grupo 2 y Grupo 3'), '!grupo 4: rechaza grupos fuera de 1, 2 y 3')
  r10 = await C.manejarComando('!entrenan', sock9, '111@g.us', opc10)
  check(r10.includes('Grupo 3') && r10.includes('Carlos'), '!entrenan: indica el grupo activo y sus integrantes')
  r10 = await C.manejarComando('!gruposentreno', sock9, '111@g.us', opc10)
  check(r10.includes('Grupo 1') && r10.includes('Grupo 2') && r10.includes('Grupo 3 [ACTIVO - ENTRENA]'), '!gruposentreno: lista los 3 grupos con el activo marcado')
  check(!fs.existsSync(`${tmpGE10}.tmp`), 'grupos entreno: escritura atómica, sin temporal')

  const est10 = await C.manejarComando('!estado', sock9, '111@g.us', opc10)
  check(est10.includes('Grupo 3') && est10.includes('Carlos'), '!estado: muestra el grupo de entrenamiento activo')
  const av10 = V.mensajeRecordatorioEntreno(evE, 1, ['Carlos'], '111@g.us', tmpV10, tmpGE10)
  check(av10.includes('Grupo 3') && av10.includes('Carlos'), 'aviso entreno: incluye el grupo activo que entrena')

  const optsInt = { chatId: '111@g.us', archivoGruposEntreno: tmpGE10, archivoVariantes: tmpV10 }
  const q1 = I.responderInteligente('¿quién entrena hoy?', optsInt)
  check(q1 && q1.includes('Grupo 3') && q1.includes('Carlos'), 'inteligencia: ¿quién entrena hoy? -> Grupo 3 y Carlos')
  const q2 = I.responderInteligente('¿entrena el grupo 1?', optsInt)
  check(q2 && q2.startsWith('No,') && q2.includes('Grupo 3'), 'inteligencia: ¿entrena el grupo 1? -> No, entrena Grupo 3')
  const q3 = I.responderInteligente('¿entrena el grupo 3?', optsInt)
  check(q3 && q3.startsWith('Sí,') && q3.includes('Grupo 3'), 'inteligencia: ¿entrena el grupo 3? -> Sí')
  const q4 = I.responderInteligente('¿entrena Carlos hoy?', optsInt)
  check(q4 && q4.startsWith('Sí,') && q4.includes('Carlos') && q4.includes('Grupo 3'), 'inteligencia: ¿entrena Carlos? -> Sí, pertenece al Grupo 3')
  const q5 = I.responderInteligente('¿entrena Juan?', optsInt)
  check(q5 && q5.startsWith('No,') && q5.includes('Juan') && q5.includes('Grupo 1') && q5.includes('Grupo 3'), 'inteligencia: ¿entrena Juan? -> No, Juan es Grupo 1 y entrena Grupo 3')
  const qMulti = I.responderInteligente('¿cuánto cuesta y dónde entrenan?', optsInt)
  check(qMulti && qMulti.includes('$500') && qMulti.includes('Berriozabal'), 'inteligencia: pregunta multi-tema responde costos Y ubicación')
  const qMulti2 = I.responderInteligente('¿qué grupo entrena y a qué hora?', optsInt)
  check(qMulti2 && qMulti2.includes('Grupo 3') && qMulti2.includes('3:30 a 5:30 pm'), 'inteligencia: pregunta multi-tema responde grupo activo Y horario')
  const qCap1 = I.responderInteligente('¿en qué me puedes ayudar?', optsInt)
  const qCap2 = I.responderInteligente('¿qué puedes hacer?', optsInt)
  check(qCap1 && qCap2 && qCap1 !== qCap2 && qCap1.includes('bot de WhatsApp') && qCap2.includes('bot de WhatsApp'), 'inteligencia: consultas de ayuda rotan presentación de bot de WhatsApp')
  const qFaq1 = I.responderInteligente('¿cuánto cuesta?', optsInt)
  const qFaq2 = I.responderInteligente('¿cuánto cuesta?', optsInt)
  check(qFaq1 && qFaq2 && qFaq1 !== qFaq2 && qFaq1.includes('$500') && qFaq2.includes('$500'), 'inteligencia: FAQ costos rota variantes en tono amigable')
  check(I.responderInteligente('jajaja ok pasen el balón', optsInt) === null, 'inteligencia: conversación casual -> null (no spamea)')

  // 15. Ronda 11: comandos súper fáciles (!1/!2/!3, !on/!off, !sololista, !panel),
  // chat del coach en lenguaje natural y asistencia con 3 opciones (voy, no voy, no sé).
  const tmpGE11 = path.join(tmpDir, 'grupos-entreno-11.json')
  const tmpPanel11 = path.join(tmpDir, 'chat-coach-11.json')
  const tmpE11 = path.join(tmpDir, 'estado-11.json')
  const tmpP11 = path.join(tmpDir, 'pausa-11.json')
  const tmpA11 = path.join(tmpDir, 'asistencia-11.json')
  const tmpV11 = path.join(tmpDir, 'variantes-11.json')
  const opc11 = {
    ahora: martes5c,
    archivoGruposEntreno: tmpGE11,
    archivoPanel: tmpPanel11,
    archivoEstado: tmpE11,
    archivoPausa: tmpP11,
    archivoAsistencia: tmpA11,
    archivoVariantes: tmpV11,
  }

  // 15a. Comandos cortos súper fáciles.
  let r11 = await C.manejarComando('!on', sock9, '111@g.us', opc11)
  check(r11.includes('bot de WhatsApp') && E.estaApagado(tmpE11) === false, 'ronda 11: !on activa el bot')
  r11 = await C.manejarComando('!off', sock9, '111@g.us', opc11)
  check(E.estaApagado(tmpE11) === true, 'ronda 11: !off apaga el bot')
  r11 = await C.manejarComando('!sololista', sock9, '111@g.us', opc11)
  check(E.estaSoloLista(tmpE11) === true && r11.includes('solo lista'), 'ronda 11: !sololista activa modo solo lista')
  r11 = await C.manejarComando('!normal', sock9, '111@g.us', opc11)
  check(E.estaSoloLista(tmpE11) === false, 'ronda 11: !normal vuelve a modo normal')
  r11 = await C.manejarComando('!1 Juan, Ana', sock9, '111@g.us', opc11)
  check(G3.obtenerGrupo(1, tmpGE11).integrantes.join() === 'Juan,Ana', 'ronda 11: !1 Juan, Ana guarda integrantes')
  r11 = await C.manejarComando('!1 + Pedro', sock9, '111@g.us', opc11)
  check(G3.obtenerGrupo(1, tmpGE11).integrantes.includes('Pedro'), 'ronda 11: !1 + Pedro agrega jugador')
  r11 = await C.manejarComando('!1 - Ana', sock9, '111@g.us', opc11)
  check(!G3.obtenerGrupo(1, tmpGE11).integrantes.includes('Ana'), 'ronda 11: !1 - Ana quita jugador')
  r11 = await C.manejarComando('!2', sock9, '111@g.us', opc11)
  check(G3.grupoActivo(tmpGE11).numero === 2 && r11.includes('Grupo 2'), 'ronda 11: !2 activa Grupo 2 directamente')
  r11 = await C.manejarComando('!ver', sock9, '111@g.us', opc11)
  check(r11.includes('Grupo 1') && r11.includes('Grupo 2 [ACTIVO - ENTRENA]') && r11.includes('Grupo 3'), 'ronda 11: !ver muestra los 3 grupos')

  // 15b. Chat del coach (!panel): escribe en lenguaje natural sin usar "!".
  r11 = await C.manejarComando('!panel', sock9, 'coach-privado@s.whatsapp.net', opc11)
  check(CC.esPanel('coach-privado@s.whatsapp.net', tmpPanel11) === true && r11.includes('panel de información'), 'ronda 11: !panel registra el chat del coach')
  let pResp = CC.procesarMensajeCoach('grupo 1 no entrena, solo juega los domingos', opc11)
  check(pResp.includes('Grupo 1') && pResp.includes('no entrena') && G3.obtenerGrupo(1, tmpGE11).entrena === false, 'panel coach: "grupo 1 no entrena, solo juega los domingos" se guarda en Grupo 1')
  const qG1 = I.responderInteligente('¿entrena el grupo 1?', { chatId: '111@g.us', archivoGruposEntreno: tmpGE11, archivoPanel: tmpPanel11, archivoVariantes: tmpV11 })
  check(qG1 && qG1.includes('no entrena') && qG1.includes('domingos'), 'panel coach: cuando preguntan por Grupo 1, el bot responde con la nota del coach')
  const qJuan = I.responderInteligente('¿entrena Juan?', { chatId: '111@g.us', archivoGruposEntreno: tmpGE11, archivoPanel: tmpPanel11, archivoVariantes: tmpV11 })
  check(qJuan && qJuan.includes('Juan') && qJuan.includes('domingos'), 'panel coach: cuando preguntan por Juan (Grupo 1), avisa que no entrena')
  pResp = CC.procesarMensajeCoach('solo lista', opc11)
  check(E.estaSoloLista(tmpE11) === true && pResp.includes('solo lista'), 'panel coach: "solo lista" activa modo solo lista sin "!"')
  pResp = CC.procesarMensajeCoach('activar', opc11)
  check(E.estaApagado(tmpE11) === false, 'panel coach: "activar" prende el bot sin "!"')
  pResp = CC.procesarMensajeCoach('el domingo llevar uniforme blanco', opc11)
  check(CC.obtenerNotas(tmpPanel11).length === 1 && pResp.includes('Anotado'), 'panel coach: guarda notas generales del coach')
  const qNotas = I.responderInteligente('¿qué avisó el coach?', { chatId: '111@g.us', archivoGruposEntreno: tmpGE11, archivoPanel: tmpPanel11, archivoVariantes: tmpV11 })
  check(qNotas && qNotas.includes('uniforme blanco'), 'panel coach: jugadores pueden consultar avisos/notas del coach')
  check(!fs.existsSync(`${tmpPanel11}.tmp`), 'panel coach: escritura atómica, sin temporal')

  // 15c. Asistencia con 3 opciones: voy, no voy y no sé (nose / tal vez).
  check(A.detectarIntencion(norm('no sé')) === 'no_se', 'asistencia 3 opciones: "no sé" -> no_se')
  check(A.detectarIntencion(norm('nose')) === 'no_se', 'asistencia 3 opciones: "nose" -> no_se')
  check(A.detectarIntencion(norm('tal vez voy')) === 'no_se', 'asistencia 3 opciones: "tal vez voy" -> no_se')
  check(A.detectarIntencion(norm('no sé cuánto cuesta')) === null, 'asistencia 3 opciones: "no sé cuánto cuesta" -> null (no falso positivo)')
  A.confirmar('5215511111111@s.whatsapp.net', 'Mich', martes5c, tmpA11)
  A.cancelar('5215522222222@s.whatsapp.net', martes5c, tmpA11, null, null, 'Pedro')
  const rNoSe = A.marcarNoSe('5215533333333@s.whatsapp.net', 'Ana', martes5c, tmpA11)
  check(rNoSe.estado === 'nuevo' && rNoSe.total === 1, 'asistencia 3 opciones: Ana queda en no sé')
  const lc11 = A.listaCompleta(martes5c, tmpA11)
  check(lc11.total === 1 && lc11.totalNoVan === 1 && lc11.totalNoSaben === 1, 'listaCompleta: 1 va, 1 no va, 1 no sabe')
  const txtLista11 = A.formatearListaCompleta(lc11, 'entreno del martes')
  check(txtLista11.includes('Van (1)') && txtLista11.includes('Mich') && txtLista11.includes('No van (1)') && txtLista11.includes('Pedro') && txtLista11.includes('No saben (1)') && txtLista11.includes('Ana'), 'formatearListaCompleta: muestra Van, No van y No saben')
  // Si Ana cambia de "no sé" a "voy", sale de "no saben" y entra a "van".
  A.confirmar('5215533333333@s.whatsapp.net', 'Ana', martes5c, tmpA11)
  const lc11b = A.listaCompleta(martes5c, tmpA11)
  check(lc11b.total === 2 && lc11b.totalNoSaben === 0, 'asistencia 3 opciones: cambiar de no sé a voy mueve a la persona sin duplicar')
  r11 = await C.manejarComando('!lista', sock9, '111@g.us', opc11)
  check(r11.includes('Van (2)') && r11.includes('No van (1)') && r11.includes('Pedro'), 'ronda 11: !lista muestra la lista completa')

  // 16. Ronda 12: frases naturales mexicanas, aviso si confirmas en grupo equivocado,
  // publicar avisos desde el panel ("avisar: ...") y resumen ejecutivo (!hoy / "como vamos").
  check(A.detectarIntencion(norm('yo sí')) === 'confirmar', 'ronda 12: "yo sí" -> confirmar')
  check(A.detectarIntencion(norm('jalo')) === 'confirmar', 'ronda 12: "jalo" -> confirmar')
  check(A.detectarIntencion(norm('presente')) === 'confirmar', 'ronda 12: "presente" -> confirmar')
  check(A.detectarIntencion(norm('llego tarde')) === 'confirmar' && A.esLlegoTarde(norm('llego tarde')) === true, 'ronda 12: "llego tarde" -> confirmar + llega tarde')
  check(A.detectarIntencion(norm('llego a las 4')) === 'confirmar' && A.esLlegoTarde(norm('llego a las 4')) === true, 'ronda 12: "llego a las 4" -> confirmar + llega tarde')
  check(A.detectarIntencion(norm('no llego')) === 'cancelar' && A.esLlegoTarde(norm('no llego')) === false, 'ronda 12: "no llego" -> cancelar (no llega tarde)')
  check(A.detectarIntencion(norm('no alcanzo')) === 'cancelar', 'ronda 12: "no alcanzo" -> cancelar')
  check(A.detectarIntencion(norm('hoy no')) === 'cancelar', 'ronda 12: "hoy no" -> cancelar')
  check(A.detectarIntencion(norm('depende')) === 'no_se', 'ronda 12: "depende" -> no_se')
  check(A.detectarIntencion(norm('al rato aviso')) === 'no_se', 'ronda 12: "al rato aviso" -> no_se')

  // Aviso amable si un jugador confirma "voy" pero pertenece a un grupo que no entrena hoy.
  await C.manejarComando('!2 Luis', sock9, '111@g.us', opc11)
  await C.manejarComando('!3 Carlos', sock9, '111@g.us', opc11)
  await C.manejarComando('!2', sock9, '111@g.us', opc11) // Grupo 2 activo; Grupo 1 tiene nota "no entrena..."
  const avJuan = G3.avisoGrupoParaJugador('Juan', tmpGE11)
  check(avJuan && avJuan.includes('Grupo 1') && avJuan.includes('domingos'), 'ronda 12: avisa a Juan (Grupo 1) que su grupo no entrena')
  const avCarlos = G3.avisoGrupoParaJugador('Carlos', tmpGE11)
  check(avCarlos && avCarlos.includes('Grupo 3') && avCarlos.includes('Grupo 2'), 'ronda 12: avisa a Carlos (Grupo 3) que hoy solo entrena Grupo 2')
  check(G3.avisoGrupoParaJugador('Luis', tmpGE11) === null, 'ronda 12: a Luis (Grupo 2 activo) no le muestra advertencia')

  // Publicar aviso directo al grupo desde el chat del coach ("avisar: ...").
  const pub = CC.procesarMensajeCoachConAccion('avisar: lleguen 15 min antes', opc11)
  check(pub.publicarAlGrupo && pub.publicarAlGrupo.includes('lleguen 15 min antes') && pub.respuesta.includes('publiqué'), 'ronda 12: "avisar: ..." genera aviso para publicar al grupo')

  // Resumen ejecutivo del día (!hoy y "como vamos" en el panel).
  const hoyCmd = await C.manejarComando('!hoy', sock9, '111@g.us', opc11)
  check(hoyCmd.includes('Resumen de hoy') && hoyCmd.includes('Grupo 2') && hoyCmd.includes('Van (2)') && hoyCmd.includes('lleguen 15 min antes'), 'ronda 12: !hoy da resumen completo del día')
  const hoyPanel = CC.procesarMensajeCoach('como vamos', opc11)
  check(hoyPanel.includes('Resumen de hoy') && hoyPanel.includes('Grupo 2') && hoyPanel.includes('Van (2)'), 'ronda 12: "como vamos" en el panel devuelve resumen de hoy')

  fs.rmSync(tmpDir, { recursive: true, force: true })
  console.log(fails === 0 ? `TODAS LAS PRUEBAS PASAN (${total}/${total})` : `${fails} FALLOS de ${total}`)
  process.exit(fails ? 1 : 0)
}

main()
