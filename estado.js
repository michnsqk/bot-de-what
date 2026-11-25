// Estado general del bot — Ronda 8 (25/11, pedido de Mich).
// Tres modos:
// - 'activo': responde todo (preguntas, asistencia, avisos).
// - 'pausa' (!pausa): no responde preguntas ni asistencia. Los avisos
//   programados y los recordatorios de partido SIGUEN saliendo: son
//   anuncios del coach, no respuestas.
// - 'apagado' (!apagar): para TODO: no responde nada, ni avisos
//   programados ni recordatorios de partido.
// !encender quita los dos y vuelve a 'activo'.
// El apagado vive en data/estado-bot.json; la pausa sigue en
// data/pausa.json (pausa.js). Ninguno se sube al repo.

const fs = require('fs')
const path = require('path')
const pausa = require('./pausa')

const ARCHIVO = process.env.ESTADO_BOT_ARCHIVO || path.join(__dirname, 'data', 'estado-bot.json')

// ¿Está el bot apagado del todo? Si no hay archivo (nunca se apagó), no.
function estaApagado(archivo = ARCHIVO) {
  try {
    return JSON.parse(fs.readFileSync(archivo, 'utf8')).apagado === true
  } catch {
    return false
  }
}

// Guarda el apagado. Escritura atómica: primero a un temporal y luego
// se renombra, igual que en pausa.js y asistencia.js.
function ponerApagado(valor, archivo = ARCHIVO) {
  fs.mkdirSync(path.dirname(archivo), { recursive: true })
  const tmp = `${archivo}.tmp`
  fs.writeFileSync(tmp, JSON.stringify({ apagado: !!valor }, null, 2) + '\n')
  fs.renameSync(tmp, archivo)
  return !!valor
}

// El modo efectivo: 'apagado' manda sobre 'pausa', y 'pausa' sobre
// 'activo'. archivoPausa es opcional (solo para las pruebas).
function modo(archivoEstado = ARCHIVO, archivoPausa) {
  if (estaApagado(archivoEstado)) return 'apagado'
  if (pausa.estaEnPausa(archivoPausa)) return 'pausa'
  return 'activo'
}

module.exports = { estaApagado, ponerApagado, modo }
