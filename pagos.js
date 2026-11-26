// Mensualidad — Ronda 9 (25/11, pedido de Mich).
// El día 1 de cada mes el bot recuerda en el grupo la mensualidad de
// $500. El coach marca quién pagó con !pagado y consulta con !pagos.
// El día 15, si todavía falta alguien, sale un segundo recordatorio
// suave (sin nombres: en el grupo no se señala a nadie).
// Los pagos viven en data/pagos.json: { "2026-11": [{ nombre, telefono }] }.
// Nunca se sube al repo (tiene nombres y teléfonos).

const fs = require('fs')
const path = require('path')
const asistencia = require('./asistencia')

const ARCHIVO = process.env.PAGOS_ARCHIVO || path.join(__dirname, 'data', 'pagos.json')
const MENSUALIDAD = 500

const ZONA_MEXICO = 'America/Mexico_City'

// Mes actual en hora de México ("2026-11").
function mesActual(ahora = new Date()) {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: ZONA_MEXICO,
    year: 'numeric',
    month: 'numeric',
  }).formatToParts(ahora)
  const get = (t) => partes.find((p) => p.type === t).value
  return `${get('year')}-${String(Number(get('month'))).padStart(2, '0')}`
}

// "noviembre 2026" para los mensajes.
function etiquetaMes(mesISO) {
  const [y, m] = mesISO.split('-').map(Number)
  return new Intl.DateTimeFormat('es-MX', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(Date.UTC(y, m - 1, 1)))
}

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
}

// ¿El coach escribió un nombre o un número? Un número son solo dígitos
// (con o sin 52, con o sin espacios o guiones).
function esTelefono(texto) {
  const d = (texto || '').replace(/\D/g, '')
  return d.length >= 10
}

// Marca a alguien como pagado este mes. nombreOTelefono es lo que
// escribió el coach ("Juan" o "5215512345678"). Si es un número y está
// en las listas de asistencia, se guarda con su nombre.
// Devuelve { estado: 'nuevo' | 'ya', nombre, mes }.
function marcarPagado(nombreOTelefono, ahora = new Date(), archivo = ARCHIVO, archivoAsistencia) {
  const mes = mesActual(ahora)
  const datos = cargar(archivo)
  const lista = datos[mes] || []
  const limpio = (nombreOTelefono || '').trim()
  if (esTelefono(limpio)) {
    const clave = asistencia.telefonoClave(limpio)
    if (lista.some((p) => p.telefono && asistencia.telefonoClave(p.telefono) === clave)) {
      const ya = lista.find((p) => p.telefono && asistencia.telefonoClave(p.telefono) === clave)
      return { estado: 'ya', nombre: ya.nombre, mes }
    }
    const nombres = asistencia.nombresPorTelefono(archivoAsistencia)
    const nombre = nombres[clave] || limpio
    lista.push({ nombre, telefono: limpio })
    datos[mes] = lista
    guardar(datos, archivo)
    return { estado: 'nuevo', nombre, mes }
  }
  const claveNombre = limpio.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  if (lista.some((p) => p.nombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') === claveNombre)) {
    const ya = lista.find((p) => p.nombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') === claveNombre)
    return { estado: 'ya', nombre: ya.nombre, mes }
  }
  lista.push({ nombre: limpio, telefono: null })
  datos[mes] = lista
  guardar(datos, archivo)
  return { estado: 'nuevo', nombre: limpio, mes }
}

// Quiénes pagaron este mes: [{ nombre, telefono }].
function pagadosDe(mes, archivo = ARCHIVO) {
  const datos = cargar(archivo)
  return Array.isArray(datos[mes]) ? datos[mes] : []
}

// Estado del mes contra una lista de personas (el equipo):
// quiénes pagaron y quiénes faltan. roster es [{ telefono, nombre }].
// Devuelve { pagaron: [nombres], faltan: [nombres] }.
function estadoMes(mes, roster = [], archivo = ARCHIVO) {
  const pagados = pagadosDe(mes, archivo)
  const clavesPagadas = new Set()
  for (const p of pagados) {
    if (p.telefono) clavesPagadas.add(asistencia.telefonoClave(p.telefono))
    if (p.nombre) clavesPagadas.add(p.nombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''))
  }
  const pagaron = []
  const faltan = []
  for (const persona of roster) {
    const claveTel = persona.telefono ? asistencia.telefonoClave(persona.telefono) : ''
    const claveNom = (persona.nombre || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    if ((claveTel && clavesPagadas.has(claveTel)) || (claveNom && clavesPagadas.has(claveNom))) {
      pagaron.push(persona.nombre)
    } else {
      faltan.push(persona.nombre)
    }
  }
  return { pagaron, faltan }
}

module.exports = { MENSUALIDAD, mesActual, etiquetaMes, cargar, guardar, esTelefono, marcarPagado, pagadosDe, estadoMes }
