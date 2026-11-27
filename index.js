// Bot de WhatsApp para el equipo de básquetbol.
// Librería: Baileys v7 (no oficial, por QR). Ronda 8 (25/11): por el
// momento solo contesta en el grupo del equipo (ver modo-grupo.js); en
// privado no responde. Los avisos programados solo salen en grupos,
// nunca en privado.

const qrcode = require('qrcode-terminal')
const fs = require('fs')
const pino = require('pino')
const { Boom } = require('@hapi/boom')
const makeWASocket = require('@whiskeysockets/baileys').default
const {
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} = require('@whiskeysockets/baileys')
const { reglas, extraerTexto, normalizar, esGracias, INSCRIPCION } = require('./respuestas')
const config = require('./config')
const canal = require('./canal')
const grupoElegido = require('./grupoelegido')
const partido = require('./partido')
const saludo = require('./saludo')
const categorias = require('./categorias')
const asistencia = require('./asistencia')
const avisos = require('./avisos')
const pausa = require('./pausa')
const estado = require('./estado')
const modoGrupo = require('./modo-grupo')
const tono = require('./tono')
const conocidos = require('./conocidos')
const cambios = require('./cambios')
const coach = require('./coach')
const inteligencia = require('./inteligencia')
const chatCoach = require('./chat-coach')
const gruposEntreno = require('./grupos-entreno')

const logger = pino({ level: 'silent' })

// Evita reintentar en bucle cerrado si la conexión se cae: un solo
// reintento programado, con 5 segundos de espera entre intentos.
let reconectando = false
function programarReconexion() {
  if (reconectando) return
  reconectando = true
  console.log('Conexión perdida, reintentando en', config.esperaReconexionMs / 1000, 'segundos...')
  setTimeout(() => {
    reconectando = false
    iniciar().catch((err) => {
      console.error('No se pudo arrancar el bot:', err.message)
      programarReconexion()
    })
  }, config.esperaReconexionMs)
}

// Busca la primera regla cuyas palabras clave aparecen en el mensaje
function buscarRespuesta(texto) {
  const limpio = normalizar(texto)
  for (const regla of reglas) {
    if (regla.claves.some((clave) => limpio.includes(clave))) {
      return regla.respuesta
    }
  }
  return null
}

// Nombre del evento con hora y rival cuando hay un partido anunciado
// para esa fecha (Ronda 7); si no, el nombre normal del evento.
function nombreEvento(evento) {
  return partido.textoEventoJuego(evento)
}

// Ronda 9 — doble jornada: ¿a qué juego se refiere el mensaje?
// Devuelve el juego objetivo, null si no hay doble jornada, o
// 'ambiguo' si quiso especificar y no coincide con ningún juego.
// Sin especificar, va al próximo: el primero que falta.
function resolverJuegoObjetivo(limpio) {
  const juegos = partido.juegosFuturos()
  if (juegos.length <= 1) return null
  const idx = partido.resolverJuegoObjetivo(limpio, juegos)
  if (idx === 'ambiguo') return 'ambiguo'
  return juegos[idx === null ? 0 : idx]
}

async function iniciar() {
  // La sesión y los datos viven en data/ (en el servidor, esa carpeta es
  // el volumen: sobrevive a reinicios y redeploys).
  fs.mkdirSync('data/auth', { recursive: true })
  const { state, saveCreds } = await useMultiFileAuthState('data/auth')
  const { version } = await fetchLatestBaileysVersion()

  const sock = makeWASocket({
    version,
    logger,
    auth: state,
  })

  sock.ev.on('creds.update', saveCreds)

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update

    if (qr) {
      console.log('\nEscanea este QR con el teléfono del equipo:')
      console.log('(WhatsApp > Dispositivos vinculados > Vincular un dispositivo)\n')
      qrcode.generate(qr, { small: true })
    }

    if (connection === 'close') {
      const codigo = lastDisconnect?.error instanceof Boom
        ? lastDisconnect.error.output?.statusCode
        : null
      if (codigo === DisconnectReason.loggedOut) {
        console.log('Sesión cerrada. Borra la carpeta data/auth/ y vuelve a escanear el QR.')
      } else {
        programarReconexion()
      }
    }

    if (connection === 'open') {
      console.log('Bot conectado como:', sock.user?.id)
      console.log('Listo. Responde en ' + (modoGrupo.soloGrupo() ? 'solo el grupo (modo solo-grupo, Ronda 8)' : 'grupos y en privado') + '. Equipo:', config.nombreEquipo)
      console.log('Modo:', estado.modo(), '(inactivo por defecto hasta que el coach envíe !activar / !encender)')
      const { evento } = asistencia.lista()
      console.log('Próximo evento:', evento.nombre, evento.hora ? `(${evento.hora})` : '')
      // Ronda 9: lo que ya pasó se archiva en data/historial.json para
      // el resumen semanal.
      asistencia.archivarPasados()
      avisos.programarAvisos(sock, config)
      // Ronda 7: si hay un partido anunciado guardado, se rearman sus
      // recordatorios (por si el bot se reinició).
      const armados = partido.programarRecordatorios(sock, grupoElegido.elegido(config))
      if (armados > 0) console.log('Recordatorios del partido rearmados:', armados)
    }
  })

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return

    // Ronda 9: archiva las listas de los eventos que ya pasaron, para
    // que el resumen semanal las vea en el historial.
    asistencia.archivarPasados()

    for (const msg of messages) {
      // Ronda 8: por el momento el bot solo contesta en el grupo (ver
      // modo-grupo.js). Los grupos terminan en @g.us; los chats
      // privados, no. El código de privado queda intacto, solo con el
      // gate más abajo.
      // Ronda 7: en grupos el bot solo sirve al grupo elegido (con
      // !grupo o en config); a los demás grupos los ignora.
      const chatId = msg.key?.remoteJid || ''
      const texto = extraerTexto(msg)
      const elegidoId = grupoElegido.elegido(config)

      // El coach escribe desde su propio teléfono (mismo número del bot):
      // sus mensajes llegan como fromMe. Solo los que empiezan con "!"
      // son comandos del coach. Se atienden en cualquier chat, incluso
      // en un grupo que el bot ignora: así el coach puede mover el
      // grupo elegido con !grupo desde donde esté. Los comandos se
      // atienden aunque el bot esté en pausa o apagado (si no, no habría
      // cómo volver con !activa o !encender).
      if (msg.key.fromMe && texto && texto.trim().startsWith('!')) {
        try {
          const respuestaCoach = await coach.manejarComando(texto, sock, chatId)
          if (respuestaCoach) {
            await sock.sendMessage(chatId, { text: respuestaCoach }, { quoted: msg })
          }
          console.log('Comando del coach:', texto.trim().split(/\s+/)[0])
        } catch (err) {
          console.error('No se pudo ejecutar el comando:', err.message)
        }
        continue
      }

      // Chat del coach (!panel): el coach puede escribir información en
      // lenguaje natural sin usar "!" (ej. "grupo 1 no entrena, solo juega
      // los domingos", "avisar: ...", "como vamos", "solo lista", "activar").
      if (msg.key.fromMe && texto && chatCoach.esPanel(chatId)) {
        try {
          const { respuesta: respPanel, publicarAlGrupo } = chatCoach.procesarMensajeCoachConAccion(texto)
          if (publicarAlGrupo) {
            const destino = elegidoId || avisos.gruposDestino(config)[0]
            if (destino) {
              await sock.sendMessage(destino, { text: publicarAlGrupo })
            }
          }
          if (respPanel) {
            await sock.sendMessage(chatId, { text: respPanel }, { quoted: msg })
          }
          console.log('Info recibida en panel del coach:', texto.slice(0, 60))
        } catch (err) {
          console.error('No se pudo procesar mensaje en panel del coach:', err.message)
        }
        continue
      }

      if (!canal.respondeEn(chatId, config, elegidoId)) continue

      if (!canal.esGrupo(chatId) && modoGrupo.soloGrupo()) continue

      if (msg.key.fromMe) {
        if (canal.esGrupo(chatId) && texto) {
          const juegos = partido.anunciarJuegos(texto, new Date())
          if (juegos && juegos.length) {
            partido.programarRecordatorios(sock, chatId)
            if (!estado.estaApagado()) {
              try {
                await sock.sendMessage(chatId, { text: partido.mensajeConfirmacionJuegos(juegos) }, { quoted: msg })
              } catch (err) {
                console.error('No se pudo confirmar el partido:', err.message)
              }
            }
            console.log('Partido anunciado:', juegos.map((j) => `${j.fechaISO} vs ${j.rival || ''}`).join(' | '))
          }
        }
        continue
      }

      const remitente = msg.key.participant || msg.key.remoteJid
      const yaLoConozco = conocidos.yaConocido(remitente)
      conocidos.marcarConocido(remitente)

      if (!texto) continue

      if (avisos.registrarGrupo(chatId, undefined, elegidoId)) {
        console.log('Grupo detectado:', chatId, '(ahí se mandarán los avisos)')
      }

      if (estado.estaApagado() || pausa.estaEnPausa()) continue

      // Fase 2 / Ronda 11-12 — Asistencia con 3 opciones: voy, no voy y no sé.
      const nombre = msg.pushName || remitente.split('@')[0]
      const limpio = normalizar(texto)
      const intencion = asistencia.detectarIntencion(limpio)
      const pedido = asistencia.eventoPedido(limpio)
      const base = pedido === 'juego' ? asistencia.proximoJuego()
        : pedido === 'entreno' ? asistencia.proximoEntreno()
        : asistencia.proximoEvento()
      let objetivoJuego = null
      let ambiguoJuego = false
      if (base.tipo === 'juego') {
        const res = resolverJuegoObjetivo(limpio)
        if (res === 'ambiguo') ambiguoJuego = true
        else if (res) objetivoJuego = res
      }
      const eventoFijo = objetivoJuego ? partido.eventoParaJuego(objetivoJuego) : null
      let respuesta = null
      if (intencion === 'confirmar') {
        if (ambiguoJuego) {
          respuesta = partido.preguntaJuego(partido.juegosFuturos())
        } else if (cambios.estaCancelado(base.clave)) {
          respuesta = tono.rotar('eventoCancelado', { nombre, evento: nombreEvento(base) }, chatId)
        } else {
          const r = asistencia.confirmar(remitente, nombre, undefined, undefined, pedido, eventoFijo)
          const horaTxt = cambios.horaPara(r.evento.clave) || r.evento.hora
          const eventoTxt = `${nombreEvento(r.evento)}${horaTxt ? ` (${horaTxt})` : ''}`
          respuesta = r.estado === 'nuevo'
            ? tono.rotar('voyNuevo', { nombre, evento: eventoTxt, total: r.total }, chatId)
            : tono.rotar('voyYa', { nombre, evento: eventoTxt }, chatId)
          if (asistencia.esLlegoTarde(limpio)) {
            respuesta += ' Sin problema con la hora.'
          }
          if (r.evento.tipo === 'entreno') {
            const avisoGrupo = gruposEntreno.avisoGrupoParaJugador(nombre)
            if (avisoGrupo) respuesta += `\n\n${avisoGrupo}`
          }
        }
      } else if (intencion === 'cancelar') {
        if (ambiguoJuego) {
          respuesta = partido.preguntaJuego(partido.juegosFuturos())
        } else {
          const r = asistencia.cancelar(remitente, undefined, undefined, pedido, eventoFijo, nombre)
          const horaTxt = cambios.horaPara(r.evento.clave) || r.evento.hora
          const eventoTxt = `${nombreEvento(r.evento)}${horaTxt ? ` (${horaTxt})` : ''}`
          respuesta = r.estado === 'quitado'
            ? tono.rotar('noVoy', { nombre, evento: eventoTxt }, chatId)
            : r.registradoNoVoy
              ? tono.rotar('noVoyRegistrado', { nombre, evento: eventoTxt }, chatId)
              : tono.rotar('noEstaba', { nombre, evento: eventoTxt }, chatId)
        }
      } else if (intencion === 'no_se') {
        if (ambiguoJuego) {
          respuesta = partido.preguntaJuego(partido.juegosFuturos())
        } else if (cambios.estaCancelado(base.clave)) {
          respuesta = tono.rotar('eventoCancelado', { nombre, evento: nombreEvento(base) }, chatId)
        } else {
          const r = asistencia.marcarNoSe(remitente, nombre, undefined, undefined, pedido, eventoFijo)
          const horaTxt = cambios.horaPara(r.evento.clave) || r.evento.hora
          const eventoTxt = `${nombreEvento(r.evento)}${horaTxt ? ` (${horaTxt})` : ''}`
          respuesta = r.estado === 'nuevo'
            ? tono.rotar('noSe', { nombre, evento: eventoTxt }, chatId)
            : tono.rotar('noSeYa', { nombre, evento: eventoTxt }, chatId)
        }
      } else if (intencion === 'lista') {
        if (ambiguoJuego) {
          respuesta = partido.preguntaJuego(partido.juegosFuturos())
        } else {
          const fijo = eventoFijo || (pedido === 'juego' ? asistencia.proximoJuego() : pedido === 'entreno' ? asistencia.proximoEntreno() : null)
          const r = asistencia.listaCompleta(undefined, undefined, fijo)
          if (r.total === 0 && r.totalNoVan === 0 && r.totalNoSaben === 0) {
            respuesta = tono.rotar('listaVacia', { evento: nombreEvento(r.evento) }, chatId)
          } else if (r.totalNoVan > 0 || r.totalNoSaben > 0) {
            respuesta = asistencia.formatearListaCompleta(r, nombreEvento(r.evento))
          } else {
            const lineas = r.van.map((n, i) => `${i + 1}. ${n}`).join('\n')
            respuesta = tono.rotar('listaLlena', { evento: nombreEvento(r.evento), total: r.total, lineas }, chatId)
          }
        }
      }

      // Modo solo lista (!sololista): únicamente pasa lista (voy, no voy, no sé, lista)
      // y responde si preguntan qué grupo entrena hoy.
      if (!respuesta && estado.estaSoloLista()) {
        respuesta = gruposEntreno.responderPreguntaGrupo(texto, undefined, chatId)
        if (!respuesta) continue
      }

      // "¿Cuándo es el próximo juego?" — responde con el evento real.
      if (!respuesta && asistencia.esPreguntaProximo(limpio)) {
        respuesta = asistencia.mensajeProximo()
      }

      // Ronda 6b — Saludar al que saluda: en privado, si es la primera
      // vez de esa persona y solo saluda ("hola", "buenas"...), se le
      // muestra la bienvenida (que pide nombre y edad) en vez del menú.
      // Antes el "hola" caía en el menú y la bienvenida nunca salía.
      // Ronda 8b: si este número ya escribió antes, nada de bienvenida:
      // ya lo conozco, solo un saludo corto (lo atiende el bloque de
      // contexto de más abajo).
      if (!respuesta && !canal.esGrupo(chatId) && !yaLoConozco && saludo.debeSaludar(chatId, remitente, config) && saludo.esSaludo(texto)) {
        respuesta = saludo.BIENVENIDA
        saludo.marcarSaludado(remitente)
        saludo.marcarEsperandoDatos(remitente)
      }

      // Ronda 6b — En el grupo, a quien saluda por primera vez se le
      // contesta una vez invitándolo a escribir en privado: el saludo
      // completo (nombre y edad de un menor) no va en un grupo de 30.
      // Ronda 8: en modo solo-grupo no se invita al privado (no
      // contesta ahí), así que se saluda corto, en tono del coach.
      if (!respuesta && canal.esGrupo(chatId) && !saludo.yaSaludadoGrupo(remitente) && saludo.esSaludo(texto)) {
        respuesta = modoGrupo.soloGrupo() ? tono.rotar('saludo', {}, chatId) : saludo.FUNNEL_GRUPO
        saludo.marcarSaludadoGrupo(remitente)
      }

      // A quien ya saludó o ya escribió antes, un "hola" recibe un saludo
      // breve en tono de robot que rota (sin repetir el menú completo).
      if (!respuesta && saludo.esSaludo(texto)) {
        const ya = canal.esGrupo(chatId) ? saludo.yaSaludadoGrupo(remitente) : saludo.yaSaludado(remitente)
        if (ya || yaLoConozco) respuesta = tono.rotar('saludoConocido', {}, chatId)
      }

      // "Gracias" solo: acuse rotativo en tono de robot.
      if (!respuesta && esGracias(texto)) {
        respuesta = tono.rotar('gracias', {}, chatId)
      }

      // Motor inteligente (Ronda 10): consultas de grupo de entrenamiento
      // (Grupo 1, 2 o 3), múltiples temas en un mismo mensaje, variantes
      // rotativas en tono de robot y presentación de capacidades.
      if (!respuesta) respuesta = inteligencia.responderInteligente(texto, { chatId })
      if (!respuesta) respuesta = buscarRespuesta(texto)
      if (respuesta) respuesta = conocidos.enLugarDeMenu(respuesta, yaLoConozco, chatId)
      if (respuesta === INSCRIPCION && canal.esGrupo(chatId) && !modoGrupo.soloGrupo() && !saludo.yaSaludadoGrupo(remitente)) {
        respuesta += '\n\nPara consultar categoría e inscripción de un jugador, envía un mensaje privado a este número con su nombre y edad.'
        saludo.marcarSaludadoGrupo(remitente)
      }
      if (!respuesta && !canal.esGrupo(chatId)) {
        const datos = categorias.extraerNombreEdad(texto)
        if (datos && (saludo.esperandoDatos(remitente) || saludo.debeSaludar(chatId, remitente, config))) {
          respuesta = categorias.mensajeCategoria(datos.nombre, datos.edad)
          saludo.marcarSaludado(remitente)
          saludo.quitarEsperandoDatos(remitente)
        } else if (!datos && saludo.esperandoDatos(remitente)) {
          respuesta = 'Dato incompleto: para indicar la categoría requiero el nombre y la edad del jugador. Ejemplo: Juan, 12 años.'
        }
      }
      if (!respuesta && !yaLoConozco && saludo.debeSaludar(chatId, remitente, config)) {
        respuesta = saludo.BIENVENIDA
        saludo.marcarSaludado(remitente)
        saludo.marcarEsperandoDatos(remitente)
      }
      if (!respuesta) continue // si no sabe la respuesta, no contesta

      try {
        await sock.sendMessage(chatId, { text: respuesta }, { quoted: msg })
        console.log(`Respondido en el grupo: "${texto.slice(0, 60)}"`)
      } catch (err) {
        console.error('No se pudo responder:', err.message)
      }
    }
  })
}

// Si arrancar falla (por ejemplo, sin internet), reintenta en 5 segundos
// en lugar de morirse.
iniciar().catch((err) => {
  console.error('No se pudo arrancar el bot:', err.message)
  programarReconexion()
})
