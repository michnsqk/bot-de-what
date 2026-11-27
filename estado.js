// Estado general del bot — Ronda 8 / Ronda 10 / Ronda 11.
// Modos:
// - 'apagado' (!apagar / !off): por defecto al iniciar. No responde nada
//   hasta que el coach lo active con !on / !activar / !activa / !encender.
// - 'pausa' (!pausa): no responde preguntas ni asistencia; avisos siguen.
// - 'activo': responde todo (o solo lista de voy / no voy / no sé si
//   soloLista está activo con !sololista).
// Vive en data/estado-bot.json (nunca se sube al repo).

const fs = require('fs')
const path = require('path')
const pausa = require('./pausa')

const ARCHIVO = process.env.ESTADO_BOT_ARCHIVO || path.join(__dirname, 'data', 'estado-bot.json')

function cargar(archivo = ARCHIVO) {
  try {
    const d = JSON.parse(fs.readFileSync(archivo, 'utf8'))
    return d && typeof d === 'object' ? d : {}
  } catch {
    return {}
  }
}

function guardar(datos, archivo = ARCHIVO) {
  fs.mkdirSync(path.dirname(archivo), { recursive: true })
  const tmp = `${archivo}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(datos, null, 2) + '\n')
  fs.renameSync(tmp, archivo)
  return datos
}

// ¿Está el bot apagado del todo? Por defecto SÍ (true): el bot NO
// contesta nada hasta que el coach lo active con !on, !activar, !activa o !encender.
function estaApagado(archivo = ARCHIVO) {
  const d = cargar(archivo)
  return d.apagado !== false
}

// Guarda el apagado conservando el resto de flags (como soloLista).
function ponerApagado(valor, archivo = ARCHIVO) {
  const d = cargar(archivo)
  d.apagado = !!valor
  guardar(d, archivo)
  return !!valor
}

// ¿Está en modo "solo lista" (únicamente voy / no voy / no sé / lista)?
function estaSoloLista(archivo = ARCHIVO) {
  const d = cargar(archivo)
  return d.soloLista === true
}

function ponerSoloLista(valor, archivo = ARCHIVO) {
  const d = cargar(archivo)
  if (typeof d.apagado !== 'boolean') d.apagado = true
  d.soloLista = !!valor
  guardar(d, archivo)
  return !!valor
}

// El modo efectivo: 'apagado' manda sobre 'pausa', y 'pausa' sobre 'activo'.
function modo(archivoEstado = ARCHIVO, archivoPausa) {
  if (estaApagado(archivoEstado)) return 'apagado'
  if (pausa.estaEnPausa(archivoPausa)) return 'pausa'
  return 'activo'
}

module.exports = { estaApagado, ponerApagado, estaSoloLista, ponerSoloLista, modo }
