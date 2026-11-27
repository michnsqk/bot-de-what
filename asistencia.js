// Asistencia — Fase 2.
// "voy" anota a la persona para el próximo evento; "no voy" la quita;
// "lista" muestra quiénes van.
//
// Dónde se guarda: data/asistencia.json. Es un archivo
// simple (sin base de datos): la clave es el evento
// ("entreno-2026-11-11" o "juego-2026-11-15") y el valor es la lista de
// personas { telefono, nombre }.
// NUNCA se sube al repo (está en .gitignore): tiene nombres y teléfonos
// del equipo.
//
// Qué es "el próximo evento":
// - Entreno: lunes a viernes, 3:30 a 5:30 pm. Si ya pasó la hora (después
//   de las 5:30), el próximo es el del día siguiente.
// - Juego: domingo (sin hora fija, el coach no la pasó).
// - Sábado: el próximo evento es el juego del domingo.
// Cada evento tiene su propia lista: al cambiar de día, la lista es nueva.
//
// Reglas de oro:
// - Una persona solo se anota una vez por evento (se identifica por su
//   número, no por su nombre).
// - "voy" significa el próximo evento, no pregunta cuál: en el grupo la
//   gente escribe "voy" y ya.
// - Si el bot no entiende, no contesta (igual que en la Fase 1).

const fs = require('fs')
const path = require('path')
const cambios = require('./cambios')

const ARCHIVO = process.env.ASISTENCIA_ARCHIVO || path.join(__dirname, 'data', 'asistencia.json')
const ARCHIVO_HISTORIAL = process.env.HISTORIAL_ARCHIVO || path.join(__dirname, 'data', 'historial.json')

// Clave estable de un teléfono para comparar números: sin el sufijo de
// WhatsApp, sin espacios, y en 10 dígitos (52 + 1 + 10 dígitos se reduce
// a los 10). Así "5215512345678@s.whatsapp.net" y "5512345678" son el mismo.
function telefonoClave(telefono) {
  if (typeof telefono !== 'string') return ''
  let d = telefono.replace(/\D/g, '')
  if (d.startsWith('52')) d = d.slice(2)
  if (d.length === 11 && d.startsWith('1')) d = d.slice(1)
  return d
}

// Fecha de una clave de evento ("entreno-2026-11-10" o
// "juego-2026-11-22-1300"): un Date al mediodía UTC de ese día, para
// poder avanzar de día sin pelearse con la zona horaria.
function fechaDeClave(clave) {
  const m = typeof clave === 'string' && clave.match(/^\w+-(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return null
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12))
}

// Palabras que activan cada intención. Se revisan en este orden:
// cancelar primero ("no voy" contiene "voy"), luego no_se ("no sé si voy"
// contiene "voy"), luego confirmar, luego lista.
const INTENCIONES = {
  cancelar: ['no voy', 'no puedo', 'no asisto', 'me bajo', 'cancelo', 'no voy a ir', 'no alcanzo', 'no llego', 'hoy no voy', 'hoy no puedo', 'hoy paso'],
  confirmar: ['confirmo', 'asisto', 'me apunto', 'apuntame', 'ahi estoy', 'ahi estare', 'cuento conmigo', 'presente', 'llego tarde', 'llego un poco tarde'],
  lista: ['lista', 'quienes van', 'quien va', 'cuantos van', 'asistencia'],
}

// ¿El mensaje indica duda ("no sé", "nose", "tal vez", "quizás", "depende", "al rato aviso")?
// Evita falsos positivos como "no sé cuánto cuesta" o "no se preocupen".
function esNoSe(texto) {
  if (/\b(tal\s+vez|quizas?|en\s+duda|por\s+confirmar|no\s+estoy\s+segur[oa]|depende|al\s+rato\s+aviso|mas\s+tarde\s+confirmo|mas\s+tarde\s+aviso|aun\s+no\s+confirmo)\b/.test(texto)) return true
  if (/\b(nose|no\s+se)\b/.test(texto)) {
    if (/\bno\s+se\s+(puede|preocupen|olviden|como|donde|cuanto|que|cual|cuando|quien)\b/.test(texto)) return false
    return true
  }
  return false
}

// ¿Avisó que llega tarde pero sí va? ("llego tarde", "llego a las 4")
function esLlegoTarde(texto) {
  if (/\bno\s+llego\b/.test(texto)) return false
  return /\bllego\s+(tarde|un\s+poco\s+tarde|a\s+las\s+\d)/.test(texto)
}

// Detecta la intención en un texto ya normalizado (minúsculas, sin acentos).
function detectarIntencion(texto) {
  for (const clave of INTENCIONES.cancelar) {
    if (texto.includes(clave)) return 'cancelar'
  }
  if (/^\s*hoy\s+no\s*$/.test(texto)) return 'cancelar'
  if (esNoSe(texto)) return 'no_se'
  if (esLlegoTarde(texto)) return 'confirmar'
  if (esConfirmar(texto)) return 'confirmar'
  for (const clave of INTENCIONES.confirmar) {
    if (texto.includes(clave)) return 'confirmar'
  }
  for (const clave of INTENCIONES.lista) {
    if (texto.includes(clave)) return 'lista'
  }
  return null
}

// ¿El mensaje confirma asistencia? "voy" solo, "yo voy", "voy al entreno", "yo si", "jalo".
// "me voy de vacaciones" o "ya me voy" es irse, NO confirmar...
// ...salvo "me voy al entreno/juego" o "me voy a entrenar": ir al evento
// sí es confirmar.
function esConfirmar(texto) {
  if (/^\s*(yo\s+si|si\s+voy|jalo|va\s+que\s+va)\s*$/.test(texto)) return true
  if (!/\bvoy\b/.test(texto)) return false
  if (/me\s+voy\b/.test(texto)
    && !/me\s+voy\s+al\b/.test(texto)
    && !/me\s+voy\s+a\s/.test(texto)) return false
  return true
}

// "Ahora" en hora de México, sin importar la zona del servidor.
// En Railway el servidor está en UTC: las 13:00 de México son las 19:00 UTC,
// y sin esto un "voy" de la 1 pm caería en el evento del día siguiente.
// Se lee con Intl (fecha civil de México) y se avanza de día en día en UTC,
// así el resultado no depende de dónde corra el bot.
const ZONA_MEXICO = 'America/Mexico_City'

function partesMexico(ahora = new Date()) {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: ZONA_MEXICO,
    weekday: 'short',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(ahora)
  const get = (t) => partes.find((p) => p.type === t).value
  const dias = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }
  return {
    diaSemana: dias[get('weekday')],
    minutos: Number(get('hour')) * 60 + Number(get('minute')),
    y: Number(get('year')),
    m: Number(get('month')),
    d: Number(get('day')),
  }
}

// El próximo evento a partir de una fecha (por defecto: ahora, en México).
// tipoDeseado: null (cualquiera), 'entreno' o 'juego'.
// Devuelve { tipo, clave, nombre, hora } o null si algo raro pasa.
function buscarEvento(ahora, tipoDeseado) {
  let { y, m, d, diaSemana, minutos } = partesMexico(ahora)
  for (let i = 0; i < 8; i++) {
    const dia = diaSemana // 0 dom, 1 lun, ..., 6 sáb
    const esDomingo = dia === 0
    const esEntreno = dia >= 1 && dia <= 5 // lun–vie
    const tipo = esDomingo ? 'juego' : (esEntreno ? 'entreno' : null)
    if (tipo && (!tipoDeseado || tipo === tipoDeseado)) {
      if (i === 0 && tipo === 'entreno') {
        // Hoy es entreno: solo vale si aún no terminó (antes de las 5:30 pm).
        if (minutos < 17 * 60 + 30) return armarEvento({ y, m, d }, 'entreno')
        // Ya terminó: sigue buscando el siguiente día.
      } else {
        return armarEvento({ y, m, d }, tipo)
      }
    }
    // Avanza un día (en UTC para no depender de la zona del servidor).
    const sig = new Date(Date.UTC(y, m - 1, d + 1))
    y = sig.getUTCFullYear()
    m = sig.getUTCMonth() + 1
    d = sig.getUTCDate()
    diaSemana = sig.getUTCDay()
  }
  return null
}

function proximoEvento(ahora = new Date()) {
  return buscarEvento(ahora, null)
}

function proximoJuego(ahora = new Date()) {
  return buscarEvento(ahora, 'juego')
}

function proximoEntreno(ahora = new Date()) {
  return buscarEvento(ahora, 'entreno')
}

// ¿Para qué evento es el mensaje? "voy al juego" → 'juego',
// "lista del entreno" → 'entreno', "voy" solo → null (el próximo).
// Se usa para confirmar, cancelar y ver la lista de ese evento.
function eventoPedido(texto) {
  if (texto.includes('juego') || texto.includes('partido') || texto.includes('domingo')) return 'juego'
  if (texto.includes('entreno') || texto.includes('entrenar')) return 'entreno'
  return null
}

// ¿El mensaje pregunta por el próximo evento? ("¿cuándo es el próximo
// juego?", "qué sigue", "cuándo jugamos"...). 'cuando' solo no basta:
// "¿a qué hora entrenan?" es horario, no próximo evento.
function esPreguntaProximo(texto) {
  return texto.includes('proximo')
    || texto.includes('siguiente')
    || texto.includes('que sigue')
    || (texto.includes('cuando') && (texto.includes('juego') || texto.includes('partido')))
}

// El texto con el que el bot responde a "¿cuándo es el próximo evento?".
// Tono del coach (Ronda 8, cálido en la Ronda 8b): corto, sin adornos,
// y con contexto en vez de una orden.
// Ronda 9: si el coach cambió la hora de ese entreno (!cambio), se
// anuncia la hora nueva, no la vieja (archivoCambios es opcional).
function mensajeProximo(ahora = new Date(), archivo = ARCHIVO, archivoCambios) {
  const { evento, total } = lista(ahora, archivo)
  const hora = cambios.horaPara(evento.clave, archivoCambios) || evento.hora
  return `El próximo evento es el ${evento.nombre}${hora ? ` (${hora})` : ''}.\n\nHasta ahora van ${total} confirmados.\n\nPuedes responder con "voy", "no voy" o "no sé".`
}

function armarEvento({ y, m, d }, tipo) {
  const etiqueta = new Intl.DateTimeFormat('es-MX', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date(Date.UTC(y, m - 1, d)))
  return {
    tipo,
    clave: `${tipo}-${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
    nombre: tipo === 'entreno' ? `entreno del ${etiqueta}` : `juego del ${etiqueta}`,
    hora: tipo === 'entreno' ? '3:30 a 5:30 pm' : null,
  }
}

function cargar(archivo = ARCHIVO) {
  try {
    return JSON.parse(fs.readFileSync(archivo, 'utf8'))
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

function quitarDe(datos, clave, telefono) {
  if (!Array.isArray(datos[clave])) return false
  const antes = datos[clave].length
  datos[clave] = datos[clave].filter((p) => p.telefono !== telefono)
  return datos[clave].length !== antes
}

// Anota a una persona como "voy" para un evento y la quita de "no voy" / "no sé".
function confirmar(telefono, nombre, ahora = new Date(), archivo = ARCHIVO, tipo = null, eventoFijo = null) {
  const evento = eventoFijo
    || (tipo === 'juego' ? proximoJuego(ahora)
      : tipo === 'entreno' ? proximoEntreno(ahora)
      : proximoEvento(ahora))
  const datos = cargar(archivo)
  const listaVoy = datos[evento.clave] || []
  const quitoOtro = quitarDe(datos, `novoy:${evento.clave}`, telefono) | quitarDe(datos, `nose:${evento.clave}`, telefono)
  if (listaVoy.some((p) => p.telefono === telefono)) {
    if (quitoOtro) guardar(datos, archivo)
    return { estado: 'ya', evento, total: listaVoy.length }
  }
  listaVoy.push({ telefono, nombre })
  datos[evento.clave] = listaVoy
  guardar(datos, archivo)
  return { estado: 'nuevo', evento, total: listaVoy.length }
}

// Quita a una persona de "voy" / "no sé" y, si se pasa nombre, la registra en "no voy".
function cancelar(telefono, ahora = new Date(), archivo = ARCHIVO, tipo = null, eventoFijo = null, nombre = null) {
  const evento = eventoFijo
    || (tipo === 'juego' ? proximoJuego(ahora)
      : tipo === 'entreno' ? proximoEntreno(ahora)
      : proximoEvento(ahora))
  const datos = cargar(archivo)
  const listaVoy = datos[evento.clave] || []
  const nueva = listaVoy.filter((p) => p.telefono !== telefono)
  const estabaEnVoy = nueva.length !== listaVoy.length
  const estabaEnNoSe = quitarDe(datos, `nose:${evento.clave}`, telefono)
  let registradoNoVoy = false
  if (nombre) {
    const claveNoVoy = `novoy:${evento.clave}`
    const listaNoVoy = datos[claveNoVoy] || []
    if (!listaNoVoy.some((p) => p.telefono === telefono)) {
      listaNoVoy.push({ telefono, nombre })
      datos[claveNoVoy] = listaNoVoy
      registradoNoVoy = true
    }
  }
  if (!estabaEnVoy && !estabaEnNoSe && !registradoNoVoy) {
    return { estado: 'no-estaba', registradoNoVoy: false, evento, total: listaVoy.length }
  }
  datos[evento.clave] = nueva
  guardar(datos, archivo)
  return { estado: estabaEnVoy ? 'quitado' : 'no-estaba', registradoNoVoy, evento, total: nueva.length }
}

// Anota a una persona en "no sé" (en duda) y la quita de "voy" / "no voy".
function marcarNoSe(telefono, nombre, ahora = new Date(), archivo = ARCHIVO, tipo = null, eventoFijo = null) {
  const evento = eventoFijo
    || (tipo === 'juego' ? proximoJuego(ahora)
      : tipo === 'entreno' ? proximoEntreno(ahora)
      : proximoEvento(ahora))
  const datos = cargar(archivo)
  const claveNoSe = `nose:${evento.clave}`
  const listaNoSe = datos[claveNoSe] || []
  const quitoOtro = quitarDe(datos, evento.clave, telefono) | quitarDe(datos, `novoy:${evento.clave}`, telefono)
  if (listaNoSe.some((p) => p.telefono === telefono)) {
    if (quitoOtro) guardar(datos, archivo)
    return { estado: 'ya', evento, total: listaNoSe.length }
  }
  listaNoSe.push({ telefono, nombre })
  datos[claveNoSe] = listaNoSe
  guardar(datos, archivo)
  return { estado: 'nuevo', evento, total: listaNoSe.length }
}

// La lista de confirmados ("voy") de un evento. Devuelve { evento, nombres, total }.
function lista(ahora = new Date(), archivo = ARCHIVO, eventoFijo = null) {
  const evento = eventoFijo || proximoEvento(ahora)
  const datos = cargar(archivo)
  const personas = datos[evento.clave] || []
  return { evento, nombres: personas.map((p) => p.nombre), total: personas.length }
}

// Lista completa con las 3 opciones: van, noVan y noSaben.
function listaCompleta(ahora = new Date(), archivo = ARCHIVO, eventoFijo = null) {
  const evento = eventoFijo || proximoEvento(ahora)
  const datos = cargar(archivo)
  const van = (datos[evento.clave] || []).map((p) => p.nombre)
  const noVan = (datos[`novoy:${evento.clave}`] || []).map((p) => p.nombre)
  const noSaben = (datos[`nose:${evento.clave}`] || []).map((p) => p.nombre)
  return {
    evento,
    van,
    noVan,
    noSaben,
    total: van.length,
    totalNoVan: noVan.length,
    totalNoSaben: noSaben.length,
  }
}

// Formatea la lista completa (Van, No van, No saben) en tono amigable.
function formatearListaCompleta(res, nombreEv) {
  const bloques = []
  if (res.total > 0) {
    const lineasVan = res.van.map((n, i) => `${i + 1}. ${n}`).join('\n')
    bloques.push(`Van (${res.total}):\n${lineasVan}`)
  } else {
    bloques.push('Van (0): nadie todavía')
  }
  if (res.totalNoVan > 0) {
    bloques.push(`No van (${res.totalNoVan}):\n${res.noVan.map((n) => `• ${n}`).join('\n')}`)
  }
  if (res.totalNoSaben > 0) {
    bloques.push(`No saben (${res.totalNoSaben}):\n${res.noSaben.map((n) => `• ${n}`).join('\n')}`)
  }
  return `Así va la lista para el ${nombreEv}:\n\n${bloques.join('\n\n')}`
}

// Como lista, pero con los teléfonos: la necesitan !faltan y !resumen.
function listaConTelefonos(ahora = new Date(), archivo = ARCHIVO, eventoFijo = null) {
  const evento = eventoFijo || proximoEvento(ahora)
  const datos = cargar(archivo)
  const personas = datos[evento.clave] || []
  return { evento, personas: personas.map((p) => ({ telefono: p.telefono, nombre: p.nombre })), total: personas.length }
}

function nombresPorTelefono(archivo = ARCHIVO) {
  const datos = cargar(archivo)
  const mapa = {}
  for (const personas of Object.values(datos)) {
    if (!Array.isArray(personas)) continue
    for (const p of personas) {
      if (p && p.telefono && p.nombre) mapa[telefonoClave(p.telefono)] = p.nombre
    }
  }
  return mapa
}

// --- Historial (Ronda 9): lo que ya pasó se archiva ---

function cargarHistorial(archivo = ARCHIVO_HISTORIAL) {
  try {
    const datos = JSON.parse(fs.readFileSync(archivo, 'utf8'))
    return Array.isArray(datos) ? datos : []
  } catch {
    return []
  }
}

function guardarHistorial(historial, archivo = ARCHIVO_HISTORIAL) {
  fs.mkdirSync(path.dirname(archivo), { recursive: true })
  const tmp = `${archivo}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(historial, null, 2) + '\n')
  fs.renameSync(tmp, archivo)
}

function archivarPasados(ahora = new Date(), archivo = ARCHIVO, archivoHistorial = ARCHIVO_HISTORIAL) {
  const datos = cargar(archivo)
  const historial = cargarHistorial(archivoHistorial)
  const p = partesMexico(ahora)
  const hoy = `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`
  let movidos = 0
  for (const clave of Object.keys(datos)) {
    const m = clave.match(/^(entreno|juego)-(\d{4})-(\d{2})-(\d{2})/)
    if (!m) continue
    const fecha = `${m[2]}-${m[3]}-${m[4]}`
    const pasado = fecha < hoy || (fecha === hoy && m[1] === 'entreno' && p.minutos >= 17 * 60 + 30)
    if (!pasado) continue
    if (!historial.some((h) => h.clave === clave)) {
      const personas = Array.isArray(datos[clave]) ? datos[clave] : []
      historial.push({
        clave,
        tipo: m[1],
        fecha,
        total: personas.length,
        nombres: personas.map((x) => x.nombre),
        telefonos: personas.map((x) => x.telefono),
      })
    }
    delete datos[clave]
    delete datos[`novoy:${clave}`]
    delete datos[`nose:${clave}`]
    movidos++
  }
  if (movidos > 0) {
    guardar(datos, archivo)
    guardarHistorial(historial, archivoHistorial)
  }
  return movidos
}

module.exports = {
  detectarIntencion,
  esLlegoTarde,
  eventoPedido,
  proximoEvento,
  proximoJuego,
  proximoEntreno,
  esPreguntaProximo,
  mensajeProximo,
  confirmar,
  cancelar,
  marcarNoSe,
  lista,
  listaCompleta,
  formatearListaCompleta,
  listaConTelefonos,
  nombresPorTelefono,
  telefonoClave,
  fechaDeClave,
  cargar,
  cargarHistorial,
  guardarHistorial,
  archivarPasados,
}
