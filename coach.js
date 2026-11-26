// Comandos del coach — Ronda 3, ampliados en la Ronda 8 (25/11) y la
// Ronda 9 (25/11).
// El coach escribe desde su propio teléfono, el mismo número del bot.
// Esos mensajes llegan al bot como fromMe (son del propio número), así
// que la autorización es esa: solo quien tiene el teléfono del equipo
// puede mandar desde ese número. Por eso estos comandos solo se atienden
// si el mensaje empieza con "!".
// Se atienden en cualquier chat (grupo o privado): así el coach puede
// mover el grupo elegido con !grupo desde donde esté.
//
// - !pausa → el bot deja de responder preguntas y asistencia.
// - !activa → vuelve a responder.
// - !apagar → apaga TODO: ni respuestas, ni avisos programados ni
//   recordatorios de partido.
// - !encender → vuelve a encender todo (quita pausa y apagado).
// - !estado → dice si el bot está activo, en pausa o apagado.
// - !info → estado actual: horario, costos, próximo evento y modo.
// - !recordatorio → manda ahora mismo el recordatorio del próximo evento.
// - !grupo → este grupo pasa a ser EL grupo del bot (Ronda 7): solo ahí
//   contesta y manda avisos; en los demás grupos se ignora. En privado
//   sigue contestando igual.
// - !grupos → lista los grupos que el bot conoce y cuál es el elegido.
// - !ayuda → lista todos los comandos en palabras sencillas.
// - !cancelar entreno / !cancelar juego → cancela el evento y avisa en
//   el grupo; ya no sale su recordatorio (Ronda 9).
// - !cambio entreno 4:00 → cambia la hora del entreno y avisa en el
//   grupo; el aviso de las 13:00 anuncia la hora nueva (Ronda 9).
// - !cierre → manda la lista final de confirmados del próximo evento.
// - !faltan → dice quiénes no han confirmado para el próximo evento.
// - !pagado Juan → marca que Juan ya pagó la mensualidad de este mes.
// - !pagos → quiénes pagaron la mensualidad y quiénes faltan.
// - !resumen → cómo estuvo la semana (en privado, también los que más
//   faltaron; en el grupo, solo conteos).
// - !marcador ganamos 45-38 vs StarsB → guarda el resultado y lo anuncia.
// - !temporada → ganados, perdidos y empatados.
// No hay "!aviso <texto>": el coach ya puede escribir directo en el
// grupo, no aporta nada.
//
// Los avisos programados SIGUEN saliendo aunque el bot esté en pausa:
// son anuncios del coach, no respuestas a preguntas. Con !apagar no:
// apagado es apagado.

const pausa = require('./pausa')
const estado = require('./estado')
const avisos = require('./avisos')
const asistencia = require('./asistencia')
const canal = require('./canal')
const grupoElegido = require('./grupoelegido')
const config = require('./config')
const partido = require('./partido')
const cambios = require('./cambios')
const pagos = require('./pagos')
const marcadores = require('./marcadores')
const historial = require('./historial')
const conocidos = require('./conocidos')
const tono = require('./tono')
const { HORARIO, COSTOS, normalizar } = require('./respuestas')

// Todos los comandos, en palabras sencillas, para !ayuda.
const AYUDA = 'Comandos del coach, esto es lo que puedo hacer por ti:\n'
  + '\n'
  + '• !pausa — dejo de responder preguntas y asistencia\n'
  + '• !activa — vuelvo a responder\n'
  + '• !apagar — apago todo, también los avisos\n'
  + '• !encender — prendo todo de nuevo\n'
  + '• !estado — te digo si estoy activo, en pausa o apagado\n'
  + '• !info — horario, costos y próximo evento\n'
  + '• !recordatorio — mando ahora el recordatorio del próximo evento\n'
  + '• !grupo — este grupo pasa a ser el grupo del bot\n'
  + '• !grupos — los grupos que conozco\n'
  + '• !cancelar entreno — cancelo el entreno y aviso en el grupo\n'
  + '• !cancelar juego — cancelo el juego y aviso en el grupo\n'
  + '• !cambio entreno 4:00 — cambio la hora del entreno\n'
  + '• !cierre — mando la lista final de confirmados\n'
  + '• !faltan — te digo quiénes no han confirmado\n'
  + '• !pagado Juan — marco que Juan ya pagó la mensualidad\n'
  + '• !pagos — quiénes pagaron y quiénes faltan\n'
  + '• !resumen — cómo estuvo la semana\n'
  + '• !marcador ganamos 45-38 — guardo el resultado del juego\n'
  + '• !temporada — ganados, perdidos y empatados\n'
  + '• !ayuda — esta lista de comandos'

// Participantes del grupo (metadata de WhatsApp): [{ telefono, nombre }].
// El nombre sale de las listas de asistencia (si alguna vez confirmó)
// y si no, el número. El coach no se cuenta: él no confirma ni paga.
// Sin metadata (o sin grupo) devuelve null.
async function rosterGrupo(sock, grupoId, opciones = {}) {
  if (!grupoId) return null
  try {
    const meta = await sock.groupMetadata(grupoId)
    if (!meta || !Array.isArray(meta.participants)) return null
    const nombres = asistencia.nombresPorTelefono(opciones.archivoAsistencia)
    const yo = sock.user && sock.user.id ? asistencia.telefonoClave(sock.user.id) : null
    const roster = []
    for (const p of meta.participants) {
      const id = typeof p === 'string' ? p : p.id
      if (!id) continue
      if (yo && asistencia.telefonoClave(id) === yo) continue
      roster.push({ telefono: id, nombre: nombres[asistencia.telefonoClave(id)] || id.split('@')[0] })
    }
    return roster
  } catch {
    return null
  }
}

// El equipo aunque no se pueda leer el grupo: los que alguna vez
// confirmaron asistencia, más los números que ya le escribieron al bot.
function rosterRespaldo(opciones = {}) {
  const nombres = asistencia.nombresPorTelefono(opciones.archivoAsistencia)
  const roster = Object.entries(nombres).map(([clave, nombre]) => ({ telefono: clave, nombre }))
  const vistos = new Set(roster.map((r) => asistencia.telefonoClave(r.telefono)))
  for (const id of conocidos.listar(opciones.archivoConocidos)) {
    if (!vistos.has(asistencia.telefonoClave(id))) {
      roster.push({ telefono: id, nombre: id.split('@')[0] })
    }
  }
  return roster
}

// El equipo: primero los participantes del grupo (chat actual o grupo
// elegido); si no se puede leer el grupo o sale vacío, el respaldo.
async function obtenerRoster(sock, chatId, opciones = {}) {
  const grupoId = canal.esGrupo(chatId) ? chatId : grupoElegido.elegido(config, opciones.archivoGrupoElegido)
  const grupo = await rosterGrupo(sock, grupoId, opciones)
  return grupo && grupo.length ? grupo : rosterRespaldo(opciones)
}

// El grupo donde el bot trabaja (para rearmar recordatorios tras un
// !cancelar o !cambio juego): el chat si es grupo, si no el elegido.
function grupoTrabajo(chatId, opciones = {}) {
  return canal.esGrupo(chatId) ? chatId : grupoElegido.elegido(config, opciones.archivoGrupoElegido)
}

// El próximo entreno después de una fecha (para el "nos vemos" de una
// cancelación): se pasa la fecha del evento cancelado más un día.
function proximoDespuesDe(clave, tipo, ahora) {
  const fecha = asistencia.fechaDeClave(clave)
  if (!fecha) return null
  const despues = new Date(fecha.getTime() + 24 * 3600 * 1000)
  return tipo === 'juego' ? asistencia.proximoEntreno(despues) : asistencia.proximoEntreno(despues)
}

// Atiende un comando del coach. Devuelve el texto para responder en el
// grupo, o null si ya se mandó el mensaje (como el recordatorio).
// opciones (solo para las pruebas): { ahora, archivoAsistencia, archivoPausa, archivoEstado, archivoGrupoElegido, archivoGrupos, archivoPartido, archivoCambios, archivoPagos, archivoMarcadores, archivoHistorial, archivoConocidos, archivoVariantes }.
async function manejarComando(texto, sock, chatId, opciones = {}) {
  const ahora = opciones.ahora || new Date()
  const cmd = texto.trim().toLowerCase().replace(/^!\s+/, '!').split(/\s+/)[0]
  const resto = texto.trim().replace(/^!\s*\S+\s*/i, '').trim()
  const restoLimpio = normalizar(resto)

  if (cmd === '!ayuda') return AYUDA

  if (cmd === '!pausa') {
    if (pausa.estaEnPausa(opciones.archivoPausa)) return 'Tranquilo, coach, el bot ya estaba en pausa.'
    pausa.ponerPausa(true, opciones.archivoPausa)
    return 'Perfecto, bot en pausa. Ya no respondo preguntas ni asistencia. Los avisos programados siguen saliendo. Escribe "!activa" para volver.'
  }

  if (cmd === '!activa') {
    if (!pausa.estaEnPausa(opciones.archivoPausa)) return 'Tranquilo, coach, el bot ya estaba activo.'
    pausa.ponerPausa(false, opciones.archivoPausa)
    return 'Perfecto, bot activo de nuevo. Ya respondo preguntas y asistencia.'
  }

  if (cmd === '!apagar') {
    if (estado.estaApagado(opciones.archivoEstado)) return 'Tranquilo, coach, el bot ya estaba apagado.'
    estado.ponerApagado(true, opciones.archivoEstado)
    return 'Listo, coach, bot apagado. Ya no respondo nada: ni preguntas, ni asistencia, ni avisos programados ni recordatorios de partido. Escribe "!encender" cuando quieras que vuelva.'
  }

  if (cmd === '!encender') {
    if (!estado.estaApagado(opciones.archivoEstado) && !pausa.estaEnPausa(opciones.archivoPausa)) return 'Tranquilo, coach, el bot ya estaba activo.'
    estado.ponerApagado(false, opciones.archivoEstado)
    pausa.ponerPausa(false, opciones.archivoPausa)
    return 'Perfecto, bot encendido. Ya respondo todo de nuevo.'
  }

  if (cmd === '!estado') {
    const m = estado.modo(opciones.archivoEstado, opciones.archivoPausa)
    const { evento, nombres, total } = asistencia.lista(ahora, opciones.archivoAsistencia)
    const etiqueta = m === 'pausa' ? 'en pausa' : m
    return `Bot del equipo — ${etiqueta}.\n\nPróximo: ${evento.nombre}${evento.hora ? ` (${evento.hora})` : ''} — ${avisos.textoConfirmados(total, nombres)}`
  }

  if (cmd === '!info') {
    const { evento, nombres, total } = asistencia.lista(ahora, opciones.archivoAsistencia)
    const m = estado.modo(opciones.archivoEstado, opciones.archivoPausa)
    const etiqueta = m === 'pausa' ? 'en pausa' : m
    return `Bot del equipo — ${etiqueta}\n\n${HORARIO}\n\n${COSTOS}\n\nPróximo: ${evento.nombre}${evento.hora ? ` (${evento.hora})` : ''} — ${avisos.textoConfirmados(total, nombres)}`
  }

  if (cmd === '!recordatorio') {
    // El recordatorio va solo al grupo donde el coach lo pidió, no a
    // todos los grupos que el bot conoce.
    const mensaje = avisos.mensajeRecordatorioProximo(ahora, opciones.archivoAsistencia, chatId, opciones.archivoVariantes)
    await sock.sendMessage(chatId, { text: mensaje })
    return null
  }

  if (cmd === '!grupo') {
    // El grupo donde el coach manda esto pasa a ser EL grupo del bot.
    if (!canal.esGrupo(chatId)) return 'Coach, mándame !grupo dentro del grupo del equipo, no en privado: ahí es donde el bot tiene que trabajar.'
    if (config.grupoId) return 'El grupo está fijado en config.js; !grupo no lo cambia. Pídele a Mich que lo cambie ahí.'
    grupoElegido.guardar(chatId, opciones.archivoGrupoElegido)
    let nombre = chatId
    try {
      const meta = await sock.groupMetadata(chatId)
      if (meta && meta.subject) nombre = meta.subject
    } catch { /* si no se puede leer el nombre, se muestra el ID */ }
    return `Listo, coach. Este es el grupo del bot: ${nombre}. Aquí seguiré mandando avisos y atendiendo voy / no voy / lista. En los demás grupos ya no contesto ni mando avisos.`
  }

  if (cmd === '!grupos') {
    const elegidoId = grupoElegido.elegido(config, opciones.archivoGrupoElegido)
    const conocidos = avisos.cargarGrupos(opciones.archivoGrupos)
    const ids = [...new Set([elegidoId, ...conocidos].filter(Boolean))]
    if (ids.length === 0) return 'Todavía no conozco ningún grupo.'
    const lineas = []
    for (const id of ids) {
      let nombre = id
      try {
        const meta = await sock.groupMetadata(id)
        if (meta && meta.subject) nombre = meta.subject
      } catch { /* si no se puede leer el nombre, se muestra el ID */ }
      lineas.push(`• ${nombre}${id === elegidoId ? ' — grupo del bot' : ''}`)
    }
    return `Grupos que conozco:\n\n${lineas.join('\n')}`
  }

  // Ronda 9 — !cancelar entreno / !cancelar juego.
  if (cmd === '!cancelar') {
    const esJuego = restoLimpio.includes('juego') || restoLimpio.includes('partido') || restoLimpio.includes('domingo')
    const esEntreno = restoLimpio.includes('entreno') || restoLimpio.includes('entrenar')
    if (!esJuego && !esEntreno) return 'Coach, ¿qué cancelo, el entreno o el juego? Escríbeme "!cancelar entreno" o "!cancelar juego".'
    if (esJuego) {
      const evento = asistencia.proximoJuego(ahora)
      if (cambios.estaCancelado(evento.clave, opciones.archivoCambios)) return `Tranquilo, coach, el juego del ${evento.nombre.replace('juego del ', '')} ya estaba cancelado.`
      const juego = partido.cancelarProximoJuego(ahora, opciones.archivoPartido)
      cambios.cancelar(evento.clave, 'juego', opciones.archivoCambios)
      const grupoId = grupoTrabajo(chatId, opciones)
      if (grupoId) partido.programarRecordatorios(sock, grupoId, { archivo: opciones.archivoPartido, archivoAsistencia: opciones.archivoAsistencia, archivoEstado: opciones.archivoEstado, ahora })
      const siguiente = proximoDespuesDe(evento.clave, 'juego', ahora)
      const rivalTxt = juego && juego.rival ? ` vs ${juego.rival}` : ''
      return `Buenas tardes a todas, espero se encuentren bien.\n\nEl juego del ${evento.nombre.replace('juego del ', '')}${rivalTxt} se cancela, no hay partido. Nos vemos en el ${siguiente ? siguiente.nombre : 'próximo entreno'}.`
    }
    const evento = asistencia.proximoEntreno(ahora)
    if (cambios.estaCancelado(evento.clave, opciones.archivoCambios)) return `Tranquilo, coach, el entreno del ${evento.nombre.replace('entreno del ', '')} ya estaba cancelado.`
    cambios.cancelar(evento.clave, 'entreno', opciones.archivoCambios)
    const siguiente = proximoDespuesDe(evento.clave, 'entreno', ahora)
    return `Buenas tardes a todas, espero se encuentren bien.\n\nEl entreno del ${evento.nombre.replace('entreno del ', '')} se cancela, hoy no hay entreno. Nos vemos el ${siguiente ? siguiente.nombre : 'próximo entreno'}.`
  }

  // Ronda 9 — !cambio entreno 4:00 / !cambio juego 2:00.
  if (cmd === '!cambio') {
    const esJuego = restoLimpio.includes('juego') || restoLimpio.includes('partido') || restoLimpio.includes('domingo')
    const esEntreno = restoLimpio.includes('entreno') || restoLimpio.includes('entrenar')
    if (!esJuego && !esEntreno) return 'Coach, ¿qué cambio, el entreno o el juego? Escríbeme "!cambio entreno 4:00", por ejemplo.'
    const hora = cambios.parsearHora(resto)
    if (!hora) return 'Coach, ¿a qué hora? Escríbeme "!cambio entreno 4:00", por ejemplo.'
    if (esJuego) {
      const antes = partido.juegosFuturos(ahora, opciones.archivoPartido)[0]
      if (!antes) return 'Tranquilo, coach, no hay ningún juego anunciado para cambiarle la hora.'
      const nombreAntes = partido.eventoParaJuego(antes).nombre
      const juego = partido.cambiarHoraJuego(hora.h, hora.min, ahora, opciones.archivoPartido)
      if (!juego) return 'Tranquilo, coach, esa hora ya pasó para el juego de hoy.'
      const grupoId = grupoTrabajo(chatId, opciones)
      if (grupoId) partido.programarRecordatorios(sock, grupoId, { archivo: opciones.archivoPartido, archivoAsistencia: opciones.archivoAsistencia, archivoEstado: opciones.archivoEstado, ahora })
      return `Buenas tardes a todas, espero se encuentren bien.\n\nEl ${nombreAntes} cambia: ahora es a las ${hora.texto}. Nos vemos ahí.`
    }
    const evento = asistencia.proximoEntreno(ahora)
    cambios.guardarHora(evento.clave, hora.texto, opciones.archivoCambios)
    return `Buenas tardes a todas, espero se encuentren bien.\n\nEl entreno del ${evento.nombre.replace('entreno del ', '')} ya no es de ${evento.hora}, ahora es a las ${hora.texto}. Nos vemos ahí.`
  }

  // Ronda 9 — !cierre: la lista final de confirmados del próximo evento.
  if (cmd === '!cierre') {
    let eventoFijo = null
    const evento = asistencia.proximoEvento(ahora)
    if (evento.tipo === 'juego') {
      const futuros = partido.juegosFuturos(ahora, opciones.archivoPartido)
      if (futuros.length > 1) eventoFijo = partido.eventoParaJuego(futuros[0])
    }
    const { evento: ev, nombres, total } = asistencia.lista(ahora, opciones.archivoAsistencia, eventoFijo)
    const nombreEv = partido.textoEventoJuego(ev, opciones.archivoPartido)
    if (total === 0) return `Perfecto, coach. Para el ${nombreEv} todavía nadie confirma.`
    const lineas = nombres.map((n, i) => `${i + 1}. ${n}`).join('\n')
    return tono.rotar('cierre', { evento: nombreEv, total, lineas }, chatId, opciones.archivoVariantes)
  }

  // Ronda 9 — !faltan: quiénes no han confirmado para el próximo evento.
  // Usa los participantes del grupo (metadata): en privado, del grupo
  // elegido. Sin grupo no se sabe quiénes son: se pide mandarlo ahí.
  if (cmd === '!faltan') {
    let eventoFijo = null
    const evento = asistencia.proximoEvento(ahora)
    if (evento.tipo === 'juego') {
      const futuros = partido.juegosFuturos(ahora, opciones.archivoPartido)
      if (futuros.length > 1) eventoFijo = partido.eventoParaJuego(futuros[0])
    }
    const grupoId = grupoTrabajo(chatId, opciones)
    const roster = await rosterGrupo(sock, grupoId, opciones)
    if (!roster) return 'Coach, mándame !faltan dentro del grupo del equipo para ver quiénes faltan.'
    const { evento: ev, personas, total } = asistencia.listaConTelefonos(ahora, opciones.archivoAsistencia, eventoFijo)
    const nombreEv = partido.textoEventoJuego(ev, opciones.archivoPartido)
    const confirmados = new Set(personas.map((p) => asistencia.telefonoClave(p.telefono)))
    const faltan = roster.filter((p) => !confirmados.has(asistencia.telefonoClave(p.telefono)))
    if (faltan.length === 0) return `Excelente, coach. Para el ${nombreEv} ya confirmaron todos.`
    const lineas = faltan.map((p) => `• ${p.nombre}`).join('\n')
    return `Perfecto, coach. Para el ${nombreEv} van ${total}. Todavía no confirman ${faltan.length}:\n\n${lineas}\n\nSi quieres, les escribes y me avisas.`
  }

  // Ronda 9 — !pagado Juan / !pagado 5215512345678.
  if (cmd === '!pagado') {
    if (!resto) return 'Coach, ¿a quién marco? Escríbeme "!pagado Juan", por ejemplo.'
    const r = pagos.marcarPagado(resto, ahora, opciones.archivoPagos, opciones.archivoAsistencia)
    if (r.estado === 'ya') return `Tranquilo, coach, ${r.nombre} ya estaba marcado como pagado en ${pagos.etiquetaMes(r.mes)}.`
    return `Perfecto, coach. ${r.nombre} ya quedó marcado como pagado en ${pagos.etiquetaMes(r.mes)}.`
  }

  // Ronda 9 — !pagos: quiénes pagaron la mensualidad y quiénes faltan.
  if (cmd === '!pagos') {
    const mes = pagos.mesActual(ahora)
    const roster = await obtenerRoster(sock, chatId, opciones)
    const { pagaron, faltan } = pagos.estadoMes(mes, roster, opciones.archivoPagos)
    const pagaronTxt = pagaron.length ? pagaron.join(', ') : 'nadie todavía'
    const faltanTxt = faltan.length ? faltan.join(', ') : 'nadie, excelente'
    return `Mensualidad de ${pagos.etiquetaMes(mes)} ($${pagos.MENSUALIDAD}):\n\nPagaron (${pagaron.length}): ${pagaronTxt}\nFaltan (${faltan.length}): ${faltanTxt}`
  }

  // Ronda 9 — !resumen: cómo estuvo la semana. En privado lleva también
  // los que más faltaron; en el grupo, solo conteos.
  if (cmd === '!resumen') {
    asistencia.archivarPasados(ahora, opciones.archivoAsistencia, opciones.archivoHistorial)
    const enPrivado = !canal.esGrupo(chatId)
    const roster = enPrivado ? await obtenerRoster(sock, chatId, opciones) : []
    const resumen = historial.resumenSemana(ahora, opciones.archivoAsistencia, opciones.archivoHistorial, roster)
    return historial.mensajeResumen(resumen, enPrivado)
  }

  // Ronda 9 — !marcador ganamos 45-38 vs StarsB.
  if (cmd === '!marcador') {
    const r = marcadores.parsearMarcador(resto)
    if (!r) return 'Coach, pásame el marcador así: "!marcador ganamos 45-38 vs StarsB".'
    const registro = marcadores.registrar(r, ahora, opciones.archivoMarcadores)
    return marcadores.mensajeResultado(registro)
  }

  // Ronda 9 — !temporada: el récord.
  if (cmd === '!temporada') {
    return marcadores.mensajeTemporada(opciones.archivoMarcadores)
  }

  return AYUDA
}

module.exports = { manejarComando, AYUDA }
