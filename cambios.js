// Cambios de último momento — Ronda 9 (25/11, pedido de Mich).
// El coach cancela un entreno o un juego con !cancelar, o cambia la
// hora de un entreno con !cambio. Todo queda en data/cambios.json
// (nunca se sube al repo) y vive por clave de evento:
// - cancelados: [{ clave, tipo }] — "entreno-2026-11-25".
// - cambiosHora: { clave: "4:00 pm" } — la hora nueva para ese día.
// El aviso de las 13:00 no sale si el entreno está cancelado, y si
// cambió la hora anuncia la nueva (ver avisos.js). El aviso del juego
// del sábado tampoco sale si el juego está cancelado.

const fs = require('fs')
const path = require('path')

const ARCHIVO = process.env.CAMBIOS_ARCHIVO || path.join(__dirname, 'data', 'cambios.json')

function cargar(archivo = ARCHIVO) {
  try {
    const d = JSON.parse(fs.readFileSync(archivo, 'utf8'))
    if (!d || typeof d !== 'object') return { cancelados: [], cambiosHora: {} }
    return { cancelados: Array.isArray(d.cancelados) ? d.cancelados : [], cambiosHora: d.cambiosHora && typeof d.cambiosHora === 'object' ? d.cambiosHora : {} }
  } catch {
    return { cancelados: [], cambiosHora: {} }
  }
}

function guardar(datos, archivo = ARCHIVO) {
  fs.mkdirSync(path.dirname(archivo), { recursive: true })
  const tmp = `${archivo}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(datos, null, 2) + '\n')
  fs.renameSync(tmp, archivo)
}

// ¿A qué hora? "4:00", "4", "4 pm", "4:00 pm". Sin am/pm, 1–6 es de
// la tarde (igual que en partido.js: "a las 4" es las 4 pm, no las 4 am).
// Devuelve { h, min, texto } ("4:00 pm") o null si no trae hora.
function parsearHora(texto) {
  if (typeof texto !== 'string') return null
  const limpio = texto.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const m = limpio.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\s*m|p\s*m)?/)
  if (!m) return null
  let h = Number(m[1])
  const min = Number(m[2] || 0)
  if (h < 0 || h > 23 || min > 59) return null
  const marca = (m[3] || '').replace(/\s+/g, '')
  if (marca === 'pm' && h < 12) h += 12
  if (marca === 'am' && h === 12) h = 0
  if (!marca) {
    if (h === 0) return null
    if (h >= 1 && h <= 6) h += 12
  }
  const h12 = h % 12 === 0 ? 12 : h % 12
  const ampm = h < 12 ? 'am' : 'pm'
  return { h, min, texto: `${h12}:${String(min).padStart(2, '0')} ${ampm}` }
}

// Cancela un evento (clave "entreno-2026-11-25"). Devuelve true solo la
// primera vez; si ya estaba cancelado, false.
function cancelar(clave, tipo, archivo = ARCHIVO) {
  if (!clave) return false
  const datos = cargar(archivo)
  if (datos.cancelados.some((c) => c.clave === clave)) return false
  datos.cancelados.push({ clave, tipo })
  guardar(datos, archivo)
  return true
}

function estaCancelado(clave, archivo = ARCHIVO) {
  if (!clave) return false
  return cargar(archivo).cancelados.some((c) => c.clave === clave)
}

// Guarda la hora nueva de un evento. Devuelve el texto de la hora.
function guardarHora(clave, horaTexto, archivo = ARCHIVO) {
  if (!clave || !horaTexto) return null
  const datos = cargar(archivo)
  datos.cambiosHora[clave] = horaTexto
  guardar(datos, archivo)
  return horaTexto
}

// La hora nueva de un evento, o null si no cambió.
function horaPara(clave, archivo = ARCHIVO) {
  if (!clave) return null
  return cargar(archivo).cambiosHora[clave] || null
}

module.exports = { parsearHora, cancelar, estaCancelado, guardarHora, horaPara, cargar, guardar }
