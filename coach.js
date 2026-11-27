// Comandos del coach — Ronda 11 (comandos súper fáciles + chat del coach
// + modo solo lista + tono amigable de bot de WhatsApp).
//
// Atajos rápidos:
// - !on / !activar / !activa / !encender → activa el bot
// - !off / !apagar / !desactivar → apaga el bot
// - !sololista → el bot únicamente pasa lista (voy, no voy, no sé)
// - !normal → regresa a modo normal (lista + preguntas)
// - !1 / !2 / !3 (o !g1 / !grupo 1) → activa qué grupo entrena hoy
// - !1 Juan, Ana → registra integrantes del Grupo 1 (o !1 + Juan / !1 - Juan)
// - !1 no entrena, solo juega domingos → guarda nota de ese grupo
// - !ver / !gruposentreno → muestra los 3 grupos y sus notas
// - !panel / !chatcoach → fija este chat como el chat privado de info del coach
// - !notas → muestra las notas guardadas por el coach
// - !lista / !cierre → lista completa (van, no van, no saben)
// - !aviso / !recordatorio → envía el recordatorio ahora
// - !ayuda → lista de comandos

const pausa = require('./pausa')
const estado = require('./estado')
const avisos = require('./avisos')
const asistencia = require('./asistencia')
const canal = require('./canal')
const grupoElegido = require('./grupoelegido')
const gruposEntreno = require('./grupos-entreno')
const chatCoach = require('./chat-coach')
const config = require('./config')
const partido = require('./partido')
const cambios = require('./cambios')
const pagos = require('./pagos')
const marcadores = require('./marcadores')
const historial = require('./historial')
const conocidos = require('./conocidos')
const tono = require('./tono')
const { HORARIO, COSTOS, normalizar } = require('./respuestas')

const AYUDA = 'Hola coach, soy el bot de WhatsApp. Estos son los comandos fáciles:\n'
  + '\n'
  + 'Encender y modos:\n'
  + '• !on (o !activar / !encender) — activo el bot\n'
  + '• !off (o !apagar / !desactivar) — apago todo\n'
  + '• !sololista — únicamente paso lista de "voy", "no voy" y "no sé"\n'
  + '• !normal — vuelvo a responder también preguntas frecuentes\n'
  + '• !pausa — pauso respuestas (los avisos siguen)\n'
  + '• !estado — veo cómo estoy y qué grupo entrena\n'
  + '\n'
  + '3 grupos de entrenamiento:\n'
  + '• !1 / !2 / !3 (o !grupo 1 / 2 / 3) — indico qué grupo entrena hoy\n'
  + '• !1 Juan, Ana — guardo los jugadores del Grupo 1 (igual con !2 y !3)\n'
  + '• !1 + Luis / !1 - Ana — agrego o quito un jugador\n'
  + '• !1 no entrena, solo juega domingos — guardo info especial de ese grupo\n'
  + '• !ver (o !gruposentreno) — muestro los 3 grupos\n'
  + '• !entrenan — digo qué grupo entrena hoy\n'
  + '\n'
  + 'Chat del coach y lista:\n'
  + '• !panel (o !chatcoach) — fija este chat para que me escribas info sin usar "!"\n'
  + '• !hoy — resumen rápido de hoy (estado, grupo activo, lista y notas)\n'
  + '• !notas — veo las notas que me dejaste\n'
  + '• !lista (o !cierre) — mando la lista (van, no van, no saben)\n'
  + '• !faltan — digo quiénes faltan por responder\n'
  + '• !aviso (o !recordatorio) — mando el recordatorio ahora\n'
  + '\n'
  + 'Otros comandos:\n'
  + '• !info — horario, costos, grupo activo y próximo evento\n'
  + '• !grupo / !grupos — fijo o listo los grupos de WhatsApp\n'
  + '• !cancelar entreno / !cancelar juego — cancelo y aviso en el grupo\n'
  + '• !cambio entreno 4:00 — cambio la hora\n'
  + '• !pagado Juan / !pagos — control de mensualidad\n'
  + '• !resumen — resumen semanal\n'
  + '• !marcador ganamos 45-38 / !temporada — resultados y récord\n'
  + '• !ayuda — esta guía'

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

async function obtenerRoster(sock, chatId, opciones = {}) {
  const grupoId = canal.esGrupo(chatId) ? chatId : grupoElegido.elegido(config, opciones.archivoGrupoElegido)
  const grupo = await rosterGrupo(sock, grupoId, opciones)
  return grupo && grupo.length ? grupo : rosterRespaldo(opciones)
}

function grupoTrabajo(chatId, opciones = {}) {
  return canal.esGrupo(chatId) ? chatId : grupoElegido.elegido(config, opciones.archivoGrupoElegido)
}

function proximoDespuesDe(clave, tipo, ahora) {
  const fecha = asistencia.fechaDeClave(clave)
  if (!fecha) return null
  const despues = new Date(fecha.getTime() + 24 * 3600 * 1000)
  return tipo === 'juego' ? asistencia.proximoEntreno(despues) : asistencia.proximoEntreno(despues)
}

// Maneja !1 / !2 / !3, !g1 / !g2 / !g3, !grupo 1 / 2 / 3 y sus subcomandos.
function manejarGrupoEntreno(num, subTexto, chatId, opciones) {
  if (!gruposEntreno.esNumeroValido(num)) {
    return 'Ese número de grupo no existe. Solo tenemos Grupo 1, Grupo 2 y Grupo 3 (usa !1, !2 o !3).'
  }
  const arch = opciones.archivoGruposEntreno
  const archV = opciones.archivoVariantes
  const sub = (subTexto || '').trim()

  // Sin texto extra: activa este grupo como el único que entrena y anuncia quién entrena.
  if (!sub) {
    const res = gruposEntreno.activarGrupo(num, arch)
    return gruposEntreno.mensajeGrupoActivo(res.numero, res.integrantes, chatId, archV)
  }

  const subLimpio = normalizar(sub)

  if (subLimpio === 'lista' || subLimpio === 'ver') {
    const g = gruposEntreno.obtenerGrupo(num, arch)
    const activo = gruposEntreno.grupoActivo(arch)
    const estadoTxt = activo && activo.numero === num
      ? 'Está activo (entrena hoy).'
      : (!g.entrena ? 'Marcado como que no entrena.' : 'Inactivo por ahora.')
    const notaTxt = g.nota ? `\nNota: ${g.nota}` : ''
    return `Grupo ${num} — ${estadoTxt}${notaTxt}\n\n${gruposEntreno.textoIntegrantes(num, g.integrantes)}`
  }

  // !1 + Juan, Ana  o  !1 agregar Juan, Ana
  if (sub.startsWith('+') || subLimpio.startsWith('agregar ')) {
    const nombresTxt = sub.startsWith('+') ? sub.slice(1).trim() : sub.slice(sub.search(/\s+/) + 1).trim()
    if (!nombresTxt) return `Escribe el nombre a agregar, por ejemplo: !${num} + Juan`
    const res = gruposEntreno.agregarIntegrantes(num, nombresTxt, arch)
    return `Listo, ya los agregué al Grupo ${num}. ${gruposEntreno.textoIntegrantes(num, res.integrantes)}`
  }

  // !1 - Juan  o  !1 quitar Juan
  if (sub.startsWith('-') || subLimpio.startsWith('quitar ')) {
    const nombreTxt = sub.startsWith('-') ? sub.slice(1).trim() : sub.slice(sub.search(/\s+/) + 1).trim()
    if (!nombreTxt) return `Escribe el nombre a quitar, por ejemplo: !${num} - Juan`
    const res = gruposEntreno.quitarIntegrante(num, nombreTxt, arch)
    if (!res.quitado) return `"${nombreTxt}" no estaba anotado en el Grupo ${num}.`
    return `Listo, quité a ${nombreTxt} del Grupo ${num}. ${gruposEntreno.textoIntegrantes(num, res.integrantes)}`
  }

  // !1 no entrena, solo juega los domingos (nota de estado/días del grupo)
  if (/\bno\s+entrena\b|\bno\s+entrenan\b|\bdescansa\b|\bsolo\s+juega\b|\bsolo\s+juegan\b/.test(subLimpio)) {
    gruposEntreno.actualizarInfoGrupo(num, { entrena: false, nota: sub }, arch)
    return `Listo, coach. Guardé que el Grupo ${num} ${sub}. Cuando pregunten en el grupo les comparto esa info.`
  }

  // Lista directa de nombres: "!1 Juan, Ana, Pedro" o "!grupo 1 Juan, Ana, Pedro"
  const res = gruposEntreno.definirIntegrantes(num, sub, arch)
  return `Listo, actualicé la lista del Grupo ${num}.\n\n${gruposEntreno.textoIntegrantes(num, res.integrantes)}\n\nCuando quieras avisar que entrena este grupo, solo escribe !${num}.`
}

async function manejarComando(texto, sock, chatId, opciones = {}) {
  const ahora = opciones.ahora || new Date()
  const cmd = texto.trim().toLowerCase().replace(/^!\s+/, '!').split(/\s+/)[0]
  const resto = texto.trim().replace(/^!\s*\S+\s*/i, '').trim()
  const restoLimpio = normalizar(resto)

  if (cmd === '!ayuda') return AYUDA

  if (cmd === '!pausa') {
    if (pausa.estaEnPausa(opciones.archivoPausa)) return 'El bot ya estaba en pausa, coach.'
    pausa.ponerPausa(true, opciones.archivoPausa)
    return 'Listo, puse el bot en pausa. No responderé preguntas ni lista (los avisos programados siguen). Escribe !on cuando quieras que vuelva.'
  }

  // !on, !activar, !activa, !encender -> activan el bot con presentación amigable rotativa.
  if (cmd === '!on' || cmd === '!activa' || cmd === '!activar' || cmd === '!encender') {
    if (!estado.estaApagado(opciones.archivoEstado) && !pausa.estaEnPausa(opciones.archivoPausa)) {
      return 'El bot ya está activo, coach.'
    }
    estado.ponerApagado(false, opciones.archivoEstado)
    pausa.ponerPausa(false, opciones.archivoPausa)
    return tono.rotar('activacion', {}, chatId, opciones.archivoVariantes)
  }

  // !off, !apagar, !desactivar -> apagan todo.
  if (cmd === '!off' || cmd === '!apagar' || cmd === '!desactivar') {
    if (estado.estaApagado(opciones.archivoEstado)) return 'El bot ya estaba apagado, coach.'
    estado.ponerApagado(true, opciones.archivoEstado)
    return 'Listo, bot apagado. No responderé mensajes ni mandaré avisos hasta que escribas !on o !activar.'
  }

  // !sololista / !normal -> modo únicamente pasar lista (voy / no voy / no sé).
  if (cmd === '!sololista') {
    estado.ponerSoloLista(true, opciones.archivoEstado)
    return 'Listo, coach. Quedé en modo solo lista: en el grupo únicamente pasaré lista de "voy", "no voy" y "no sé" (y responderé "lista"). Escribe !normal para volver al modo completo.'
  }

  if (cmd === '!normal') {
    estado.ponerSoloLista(false, opciones.archivoEstado)
    return 'Listo, coach. Volví al modo normal: atiendo lista de asistencia y también preguntas del equipo.'
  }

  // !panel / !chatcoach -> fija el chat actual como chat de info del coach.
  if (cmd === '!panel' || cmd === '!chatcoach') {
    chatCoach.guardarPanel(chatId, opciones.archivoPanel)
    return 'Listo, coach. Este chat quedó como tu panel de información.\n\nAquí puedes escribirme normal, sin usar "!", por ejemplo:\n• "grupo 1 no entrena, solo juega los domingos"\n• "hoy entrena el grupo 2"\n• "avisar: el domingo llevar uniforme blanco" (lo mando directo al grupo)\n• "como vamos" (te paso el resumen de hoy)\n• "solo lista" / "activar" / "apagar"'
  }

  if (cmd === '!hoy') {
    return chatCoach.resumenHoy({ ...opciones, ahora })
  }

  if (cmd === '!notas') {
    const res = chatCoach.resumenNotas(opciones.archivoPanel)
    return res || 'Todavía no hay notas guardadas, coach. Puedes escribirme cualquier aviso en tu chat de !panel.'
  }

  if (cmd === '!estado') {
    const m = estado.modo(opciones.archivoEstado, opciones.archivoPausa)
    const { evento, nombres, total } = asistencia.lista(ahora, opciones.archivoAsistencia)
    const etiqueta = m === 'pausa' ? 'en pausa' : m
    const modoListaTxt = estado.estaSoloLista(opciones.archivoEstado) ? ' (modo solo lista)' : ''
    const grupoTxt = gruposEntreno.resumenCortoActivo(opciones.archivoGruposEntreno)
    return `Estado del bot de WhatsApp: ${etiqueta}${modoListaTxt}.${grupoTxt ? `\n${grupoTxt}` : ''}\n\nPróximo evento: ${evento.nombre}${evento.hora ? ` (${evento.hora})` : ''} — ${avisos.textoConfirmados(total, nombres)}`
  }

  if (cmd === '!info') {
    const { evento, nombres, total } = asistencia.lista(ahora, opciones.archivoAsistencia)
    const m = estado.modo(opciones.archivoEstado, opciones.archivoPausa)
    const etiqueta = m === 'pausa' ? 'en pausa' : m
    const grupoTxt = gruposEntreno.resumenCortoActivo(opciones.archivoGruposEntreno)
    return `Bot de WhatsApp del equipo — estado: ${etiqueta}.${grupoTxt ? `\n${grupoTxt}` : ''}\n\n${HORARIO}\n\n${COSTOS}\n\nPróximo evento: ${evento.nombre}${evento.hora ? ` (${evento.hora})` : ''} — ${avisos.textoConfirmados(total, nombres)}`
  }

  if (cmd === '!recordatorio' || cmd === '!recordar' || (cmd === '!aviso' && !resto)) {
    const mensaje = avisos.mensajeRecordatorioProximo(ahora, opciones.archivoAsistencia, chatId, opciones.archivoVariantes, opciones.archivoGruposEntreno)
    await sock.sendMessage(chatId, { text: mensaje })
    return null
  }

  // Atajos ultra fáciles: !1, !2, !3, !g1, !g2, !g3, !grupo1, !grupo2, !grupo3
  const matchCorto = cmd.match(/^!(?:grupo|g)?(\d+)$/)
  if (matchCorto) {
    return manejarGrupoEntreno(Number(matchCorto[1]), resto, chatId, opciones)
  }

  if (cmd === '!entrenan' || cmd === '!quienentrena') {
    return gruposEntreno.mensajeQuienEntrena(opciones.archivoGruposEntreno, chatId, opciones.archivoVariantes)
  }

  if (cmd === '!gruposentreno' || cmd === '!ver') {
    return gruposEntreno.mensajeResumenGrupos(opciones.archivoGruposEntreno)
  }

  if (cmd === '!grupo') {
    const matchNum = resto.match(/^(\d+)(?:\s+([\s\S]+))?$/)
    if (matchNum) {
      return manejarGrupoEntreno(Number(matchNum[1]), matchNum[2] || '', chatId, opciones)
    }

    if (!canal.esGrupo(chatId)) return 'Coach, manda !grupo dentro del grupo de WhatsApp del equipo (no en privado).'
    if (config.grupoId) return 'El grupo está fijado en config.js; !grupo no lo cambia.'
    grupoElegido.guardar(chatId, opciones.archivoGrupoElegido)
    let nombre = chatId
    try {
      const meta = await sock.groupMetadata(chatId)
      if (meta && meta.subject) nombre = meta.subject
    } catch { /* si no se puede leer el nombre, se muestra el ID */ }
    return `Listo, coach. Quedó guardado "${nombre}" como el grupo del bot. Solo atenderé mensajes y avisos en este grupo.`
  }

  if (cmd === '!grupos') {
    const elegidoId = grupoElegido.elegido(config, opciones.archivoGrupoElegido)
    const conocidosGrupos = avisos.cargarGrupos(opciones.archivoGrupos)
    const ids = [...new Set([elegidoId, ...conocidosGrupos].filter(Boolean))]
    if (ids.length === 0) return 'Todavía no conozco ningún grupo de WhatsApp.'
    const lineas = []
    for (const id of ids) {
      let nombre = id
      try {
        const meta = await sock.groupMetadata(id)
        if (meta && meta.subject) nombre = meta.subject
      } catch { /* si no se puede leer el nombre, se muestra el ID */ }
      lineas.push(`• ${nombre}${id === elegidoId ? ' — grupo del bot' : ''}`)
    }
    return `Estos son los grupos de WhatsApp que conozco:\n\n${lineas.join('\n')}`
  }

  if (cmd === '!cancelar') {
    const esJuego = restoLimpio.includes('juego') || restoLimpio.includes('partido') || restoLimpio.includes('domingo')
    const esEntreno = restoLimpio.includes('entreno') || restoLimpio.includes('entrenar')
    if (!esJuego && !esEntreno) return 'Coach, ¿cuál cancelo? Escribe !cancelar entreno o !cancelar juego.'
    if (esJuego) {
      const evento = asistencia.proximoJuego(ahora)
      if (cambios.estaCancelado(evento.clave, opciones.archivoCambios)) return `El juego del ${evento.nombre.replace('juego del ', '')} ya estaba cancelado, coach.`
      const juego = partido.cancelarProximoJuego(ahora, opciones.archivoPartido)
      cambios.cancelar(evento.clave, 'juego', opciones.archivoCambios)
      const grupoId = grupoTrabajo(chatId, opciones)
      if (grupoId) partido.programarRecordatorios(sock, grupoId, { archivo: opciones.archivoPartido, archivoAsistencia: opciones.archivoAsistencia, archivoEstado: opciones.archivoEstado, ahora })
      const siguiente = proximoDespuesDe(evento.clave, 'juego', ahora)
      const rivalTxt = juego && juego.rival ? ` vs ${juego.rival}` : ''
      return `Hola, aviso del bot de WhatsApp: el juego del ${evento.nombre.replace('juego del ', '')}${rivalTxt} quedó cancelado por el coach. El siguiente evento es el ${siguiente ? siguiente.nombre : 'próximo entreno'}.`
    }
    const evento = asistencia.proximoEntreno(ahora)
    if (cambios.estaCancelado(evento.clave, opciones.archivoCambios)) return `El entreno del ${evento.nombre.replace('entreno del ', '')} ya estaba cancelado, coach.`
    cambios.cancelar(evento.clave, 'entreno', opciones.archivoCambios)
    const siguiente = proximoDespuesDe(evento.clave, 'entreno', ahora)
    return `Hola, aviso del bot de WhatsApp: el entreno del ${evento.nombre.replace('entreno del ', '')} quedó cancelado por el coach. El siguiente es el ${siguiente ? siguiente.nombre : 'próximo entreno'}.`
  }

  if (cmd === '!cambio') {
    const esJuego = restoLimpio.includes('juego') || restoLimpio.includes('partido') || restoLimpio.includes('domingo')
    const esEntreno = restoLimpio.includes('entreno') || restoLimpio.includes('entrenar')
    if (!esJuego && !esEntreno) return 'Coach, ¿qué cambio? Escribe por ejemplo !cambio entreno 4:00 o !cambio juego 2:00.'
    const hora = cambios.parsearHora(resto)
    if (!hora) return 'Me falta la hora, coach. Escribe por ejemplo !cambio entreno 4:00.'
    if (esJuego) {
      const antes = partido.juegosFuturos(ahora, opciones.archivoPartido)[0]
      if (!antes) return 'No hay ningún juego anunciado para cambiarle la hora, coach.'
      const nombreAntes = partido.eventoParaJuego(antes).nombre
      const juego = partido.cambiarHoraJuego(hora.h, hora.min, ahora, opciones.archivoPartido)
      if (!juego) return 'Esa hora ya pasó para el juego de hoy, coach.'
      const grupoId = grupoTrabajo(chatId, opciones)
      if (grupoId) partido.programarRecordatorios(sock, grupoId, { archivo: opciones.archivoPartido, archivoAsistencia: opciones.archivoAsistencia, archivoEstado: opciones.archivoEstado, ahora })
      return `Hola, aviso del bot de WhatsApp: el ${nombreAntes} cambió de horario y ahora es a las ${hora.texto}.`
    }
    const evento = asistencia.proximoEntreno(ahora)
    cambios.guardarHora(evento.clave, hora.texto, opciones.archivoCambios)
    return `Hola, aviso del bot de WhatsApp: el entreno del ${evento.nombre.replace('entreno del ', '')} cambió de horario (antes ${evento.hora}), ahora es a las ${hora.texto}.`
  }

  if (cmd === '!cierre' || cmd === '!lista') {
    let eventoFijo = null
    const evento = asistencia.proximoEvento(ahora)
    if (evento.tipo === 'juego') {
      const futuros = partido.juegosFuturos(ahora, opciones.archivoPartido)
      if (futuros.length > 1) eventoFijo = partido.eventoParaJuego(futuros[0])
    }
    const res = asistencia.listaCompleta(ahora, opciones.archivoAsistencia, eventoFijo)
    const nombreEv = partido.textoEventoJuego(res.evento, opciones.archivoPartido)
    if (res.total === 0 && res.totalNoVan === 0 && res.totalNoSaben === 0) {
      return `Para el ${nombreEv} todavía no ha respondido nadie (0 confirmados).`
    }
    if (res.totalNoVan > 0 || res.totalNoSaben > 0) {
      return asistencia.formatearListaCompleta(res, nombreEv)
    }
    const lineas = res.van.map((n, i) => `${i + 1}. ${n}`).join('\n')
    return tono.rotar('cierre', { evento: nombreEv, total: res.total, lineas }, chatId, opciones.archivoVariantes)
  }

  if (cmd === '!faltan') {
    let eventoFijo = null
    const evento = asistencia.proximoEvento(ahora)
    if (evento.tipo === 'juego') {
      const futuros = partido.juegosFuturos(ahora, opciones.archivoPartido)
      if (futuros.length > 1) eventoFijo = partido.eventoParaJuego(futuros[0])
    }
    const grupoId = grupoTrabajo(chatId, opciones)
    const roster = await rosterGrupo(sock, grupoId, opciones)
    if (!roster) return 'Coach, manda !faltan dentro del grupo del equipo para ver quiénes faltan por confirmar.'
    const { evento: ev, personas, total } = asistencia.listaConTelefonos(ahora, opciones.archivoAsistencia, eventoFijo)
    const nombreEv = partido.textoEventoJuego(ev, opciones.archivoPartido)
    const confirmados = new Set(personas.map((p) => asistencia.telefonoClave(p.telefono)))
    const faltan = roster.filter((p) => !confirmados.has(asistencia.telefonoClave(p.telefono)))
    if (faltan.length === 0) return `Para el ${nombreEv} ya confirmaron todos.`
    const lineas = faltan.map((p) => `• ${p.nombre}`).join('\n')
    return `Para el ${nombreEv} van ${total} confirmados y faltan ${faltan.length} por responder:\n\n${lineas}`
  }

  if (cmd === '!pagado') {
    if (!resto) return 'Coach, dime a quién marco, por ejemplo: !pagado Juan'
    const r = pagos.marcarPagado(resto, ahora, opciones.archivoPagos, opciones.archivoAsistencia)
    if (r.estado === 'ya') return `${r.nombre} ya aparecía como pagado en ${pagos.etiquetaMes(r.mes)}.`
    return `Listo, ya anoté que ${r.nombre} pagó la mensualidad de ${pagos.etiquetaMes(r.mes)}.`
  }

  if (cmd === '!pagos') {
    const mes = pagos.mesActual(ahora)
    const roster = await obtenerRoster(sock, chatId, opciones)
    const { pagaron, faltan } = pagos.estadoMes(mes, roster, opciones.archivoPagos)
    const pagaronTxt = pagaron.length ? pagaron.join(', ') : 'nadie todavía'
    const faltanTxt = faltan.length ? faltan.join(', ') : 'ninguno, ya están todos'
    return `Así va la mensualidad de ${pagos.etiquetaMes(mes)} ($${pagos.MENSUALIDAD}):\n\nPagaron (${pagaron.length}): ${pagaronTxt}\nFaltan (${faltan.length}): ${faltanTxt}`
  }

  if (cmd === '!resumen') {
    asistencia.archivarPasados(ahora, opciones.archivoAsistencia, opciones.archivoHistorial)
    const enPrivado = !canal.esGrupo(chatId)
    const roster = enPrivado ? await obtenerRoster(sock, chatId, opciones) : []
    const resumen = historial.resumenSemana(ahora, opciones.archivoAsistencia, opciones.archivoHistorial, roster)
    return historial.mensajeResumen(resumen, enPrivado)
  }

  if (cmd === '!marcador') {
    const r = marcadores.parsearMarcador(resto)
    if (!r) return 'Pásame el marcador así, coach: !marcador ganamos 45-38 vs StarsB'
    const registro = marcadores.registrar(r, ahora, opciones.archivoMarcadores)
    return marcadores.mensajeResultado(registro)
  }

  if (cmd === '!temporada') {
    return marcadores.mensajeTemporada(opciones.archivoMarcadores)
  }

  return AYUDA
}

module.exports = { manejarComando, AYUDA }
