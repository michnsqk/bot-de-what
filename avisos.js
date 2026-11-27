// Avisos programados — Fase 3.
// El bot manda solo dos avisos por semana, al grupo del equipo:
// - Entreno: lunes a viernes a la 1:00 pm (2.5 h antes del entreno).
// - Juego: sábado a las 6:00 pm (la noche antes del juego del domingo).
// Las horas se cambian en config.js (recordatorioEntreno / recordatorioJuego).
//
// Para mandar el aviso el bot necesita saber el grupo. Hay dos formas:
// 1. Solo: cuando alguien escribe en el grupo, el bot guarda su ID en
//    data/grupos.json y ahí manda los avisos. El ID sale en la consola como
//    "Grupo detectado".
// 2. A mano: pega el ID del grupo en config.grupoId.
//
// Los avisos solo salen en grupos, aunque el bot ya responda en privado
// (Ronda 4, decisión de Mich 15/11): un chat privado nunca se guarda
// como destino, así jamás recibe avisos.
//
// OJO: el aviso solo sale si el bot está prendido a esa hora. Si la compu
// está apagada, no hay aviso: por eso existe la Fase 4 (hosting 24/7).
// Y el bot no sabe de días festivos: si no hay entreno un día, el coach
// lo avisa en el grupo como siempre.

const fs = require('fs')
const path = require('path')
const cron = require('node-cron')
const asistencia = require('./asistencia')
const tono = require('./tono')
const estado = require('./estado')
const cambios = require('./cambios')
const pagos = require('./pagos')
const gruposEntreno = require('./grupos-entreno')

const ARCHIVO_GRUPOS = process.env.GRUPOS_ARCHIVO || path.join(__dirname, 'data', 'grupos.json')

function cargarGrupos(archivo = ARCHIVO_GRUPOS) {
  try {
    const datos = JSON.parse(fs.readFileSync(archivo, 'utf8'))
    return Array.isArray(datos) ? datos : []
  } catch {
    return []
  }
}

// Guarda el grupo si es nuevo. Devuelve true solo cuando lo acaba de aprender.
// Solo grupos: un chat privado nunca se guarda aquí, así los avisos
// programados solo salen en grupos (Ronda 4: el bot responde en privado,
// pero jamás manda avisos a un privado).
// Ronda 7: si ya hay un grupo elegido, no se aprende ningún otro grupo.
function registrarGrupo(chatId, archivo = ARCHIVO_GRUPOS, grupoElegidoId = null) {
  if (typeof chatId !== 'string' || !chatId.endsWith('@g.us')) return false
  if (grupoElegidoId && chatId !== grupoElegidoId) return false
  const grupos = cargarGrupos(archivo)
  if (grupos.includes(chatId)) return false
  grupos.push(chatId)
  fs.mkdirSync(path.dirname(archivo), { recursive: true })
  // Escritura atómica: primero a un temporal y luego se renombra.
  const tmp = `${archivo}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(grupos, null, 2) + '\n')
  fs.renameSync(tmp, archivo)
  return true
}

// A qué grupos se mandan los avisos. Ronda 7: si hay un grupo elegido
// (en config o con !grupo), SOLO a ese; los demás grupos se ignoran.
// Sin grupo elegido, como antes: el de config (si está puesto) más los
// que el bot aprendió solo, sin repetir.
function gruposDestino(config, archivo = ARCHIVO_GRUPOS, grupoElegidoId = null) {
  const elegido = grupoElegidoId || (config.grupoId && config.grupoId.endsWith('@g.us') ? config.grupoId : null)
  if (elegido) return [elegido]
  const lista = cargarGrupos(archivo)
  if (config.grupoId && !lista.includes(config.grupoId)) lista.unshift(config.grupoId)
  return lista
}

// Cuántos van confirmados y quiénes, para los avisos y para !info.
// Máximo 15 nombres: si son más, se dice cuántos faltan ("y N más").
function textoConfirmados(total, nombres = []) {
  if (total === 0) return 'Confirmados hasta ahora: 0.'
  const visibles = nombres.slice(0, 15)
  let texto = `Confirmados (${total}): ${visibles.join(', ')}`
  if (nombres.length > 15) texto += ` y ${nombres.length - 15} más`
  return texto + '.'
}

// Ronda 8/10: el aviso rota en tono de robot y, si hay grupo de entreno
// activo (1, 2 o 3), anuncia qué grupo entrena.
function mensajeRecordatorioEntreno(evento, total, nombres = [], chatId, archivoVariantes, archivoGruposEntreno) {
  return tono.rotar('avisoEntreno', {
    evento: evento.nombre,
    hora: evento.hora,
    confirmados: textoConfirmados(total, nombres),
    grupoTxt: gruposEntreno.resumenCortoActivo(archivoGruposEntreno),
  }, chatId || 'general', archivoVariantes)
}

function mensajeRecordatorioJuego(evento, total, nombres = [], chatId, archivoVariantes) {
  return tono.rotar('avisoJuego', {
    evento: evento.nombre,
    confirmados: textoConfirmados(total, nombres),
  }, chatId || 'general', archivoVariantes)
}

// Mensaje del recordatorio del próximo evento (el que toque: entreno o
// juego). Lo usa el comando "!recordatorio" del coach.
function mensajeRecordatorioProximo(ahora = new Date(), archivo, chatId, archivoVariantes, archivoGruposEntreno) {
  const { evento, total, nombres } = asistencia.lista(ahora, archivo)
  return evento.tipo === 'juego'
    ? mensajeRecordatorioJuego(evento, total, nombres, chatId, archivoVariantes)
    : mensajeRecordatorioEntreno(evento, total, nombres, chatId, archivoVariantes, archivoGruposEntreno)
}

// Ronda 9 — recordatorio de mensualidad. Día 1: siempre. Día 15: solo
// si todavía falta alguien por pagar (roster es [{ telefono, nombre }]).
// archivoVariantes es opcional (solo para las pruebas).
function mensajeRecordatorioMensualidad(mes, chatId, archivoVariantes) {
  return tono.rotar('avisoMensualidad', { mes: pagos.etiquetaMes(mes) }, chatId || 'general', archivoVariantes)
}

function mensajeRecordatorioMensualidad15(mes, chatId, archivoVariantes) {
  return tono.rotar('avisoMensualidad15', { mes: pagos.etiquetaMes(mes) }, chatId || 'general', archivoVariantes)
}

// ¿Falta alguien por pagar este mes? roster es [{ telefono, nombre }].
// Sin roster (no se pudo leer el grupo) no se sabe: se devuelve true
// para no callar el recordatorio por un error de lectura.
function faltanPagos(mes, roster, archivoPagos) {
  if (!roster || roster.length === 0) return true
  return pagos.estadoMes(mes, roster, archivoPagos).faltan.length > 0
}

// construirMensaje es una función (grupo) => texto: el mensaje se arma
// por grupo, para que la rotación de variantes sea por grupo.
async function enviarATodos(sock, construirMensaje, config) {
  for (const grupo of gruposDestino(config)) {
    try {
      await sock.sendMessage(grupo, { text: construirMensaje(grupo) })
      console.log('Aviso enviado a', grupo)
    } catch (err) {
      console.error('No se pudo mandar el aviso a', grupo, '-', err.message)
    }
  }
}

// Programa los dos avisos. Se programa una sola vez, pero la conexión se
// actualiza en cada llamada: si el bot se cae y se reconecta, los avisos
// deben usar la conexión nueva, no la vieja (que ya está muerta).
// El conteo de confirmados se lee en el momento de mandar el aviso.
let sockActual = null
let programado = false
function programarAvisos(sock, config) {
  sockActual = sock
  if (programado) return
  programado = true

  if (!cron.validate(config.recordatorioEntreno)) {
    console.error('Aviso de entreno: la hora en config no es válida:', config.recordatorioEntreno)
  } else {
    cron.schedule(config.recordatorioEntreno, async () => {
      if (!sockActual) return
      if (estado.estaApagado()) return // Ronda 8: !apagar para todo, también los avisos
      const { evento, total, nombres } = asistencia.lista()
      if (evento.tipo !== 'entreno') return // por si el cron y el evento no coinciden
      // Ronda 9: si el coach canceló el entreno (!cancelar), no se avisa.
      if (cambios.estaCancelado(evento.clave)) return
      // Ronda 9: si cambió la hora (!cambio), el aviso anuncia la nueva.
      const hora = cambios.horaPara(evento.clave) || evento.hora
      const eventoAviso = { ...evento, hora }
      await enviarATodos(sockActual, (grupo) => mensajeRecordatorioEntreno(eventoAviso, total, nombres, grupo), config)
    }, { timezone: config.zonaHoraria })
  }

  if (!cron.validate(config.recordatorioJuego)) {
    console.error('Aviso de juego: la hora en config no es válida:', config.recordatorioJuego)
  } else {
    cron.schedule(config.recordatorioJuego, async () => {
      if (!sockActual) return
      if (estado.estaApagado()) return // Ronda 8: !apagar para todo, también los avisos
      const { evento, total, nombres } = asistencia.lista()
      if (evento.tipo !== 'juego') return
      // Ronda 9: si el coach canceló el juego (!cancelar), no se avisa.
      if (cambios.estaCancelado(evento.clave)) return
      await enviarATodos(sockActual, (grupo) => mensajeRecordatorioJuego(evento, total, nombres, grupo), config)
    }, { timezone: config.zonaHoraria })
  }

  // Ronda 9 — mensualidad ($500). Día 1 del mes a las 9 am: siempre.
  // Día 15 a las 9 am: solo si todavía falta alguien por pagar.
  if (cron.validate(config.recordatorioMensualidad)) {
    cron.schedule(config.recordatorioMensualidad, async () => {
      if (!sockActual) return
      if (estado.estaApagado()) return
      const mes = pagos.mesActual()
      await enviarATodos(sockActual, (grupo) => mensajeRecordatorioMensualidad(mes, grupo), config)
    }, { timezone: config.zonaHoraria })
  } else {
    console.error('Aviso de mensualidad: la hora en config no es válida:', config.recordatorioMensualidad)
  }

  if (cron.validate(config.recordatorioMensualidad15)) {
    cron.schedule(config.recordatorioMensualidad15, async () => {
      if (!sockActual) return
      if (estado.estaApagado()) return
      const mes = pagos.mesActual()
      const grupo = gruposDestino(config)[0]
      let roster = null
      if (grupo) {
        try {
          const meta = await sockActual.groupMetadata(grupo)
          if (meta && Array.isArray(meta.participants)) {
            const nombres = asistencia.nombresPorTelefono()
            roster = meta.participants.map((p) => {
              const id = typeof p === 'string' ? p : p.id
              return { telefono: id, nombre: nombres[asistencia.telefonoClave(id)] || id.split('@')[0] }
            })
          }
        } catch { /* sin roster no se sabe: se manda igual */ }
      }
      if (!faltanPagos(mes, roster)) return
      await enviarATodos(sockActual, (g) => mensajeRecordatorioMensualidad15(mes, g), config)
    }, { timezone: config.zonaHoraria })
  } else {
    console.error('Aviso de mensualidad día 15: la hora en config no es válida:', config.recordatorioMensualidad15)
  }

  console.log('Avisos programados: entreno', config.recordatorioEntreno, '| juego', config.recordatorioJuego, '| mensualidad', config.recordatorioMensualidad, '| zona', config.zonaHoraria)
}

module.exports = { cargarGrupos, registrarGrupo, gruposDestino, textoConfirmados, mensajeRecordatorioEntreno, mensajeRecordatorioJuego, mensajeRecordatorioProximo, mensajeRecordatorioMensualidad, mensajeRecordatorioMensualidad15, faltanPagos, programarAvisos }
