// Resumen semanal — Ronda 9 (25/11, pedido de Mich).
// El coach escribe !resumen y el bot le dice cómo estuvo la semana
// (lunes a domingo): cada entreno con su conteo de asistentes, el
// juego y el próximo evento. Los eventos pasados se leen de
// data/historial.json (los archiva asistencia.archivarPasados); los de
// hoy y los que faltan, de data/asistencia.json.
// En el grupo el resumen lleva solo conteos y el próximo evento, sin
// señalar a nadie. En privado (al coach) también van los que más
// faltaron esa semana.

const asistencia = require('./asistencia')

const ZONA_MEXICO = 'America/Mexico_City'

function partesMexico(fecha) {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: ZONA_MEXICO,
    weekday: 'short',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(fecha)
  const get = (t) => partes.find((p) => p.type === t).value
  const dias = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }
  return {
    diaSemana: dias[get('weekday')],
    y: Number(get('year')),
    m: Number(get('month')),
    d: Number(get('day')),
  }
}

function claveFecha(y, m, d) {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

function etiquetaDia(fecha) {
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
  }).format(fecha)
}

// Los 6 eventos de la semana (lunes a viernes entreno, domingo juego)
// que contiene la fecha dada. Devuelve [{ fecha, tipo, clave, etiqueta }]
// con etiqueta como "lunes 23" o "domingo 29".
function eventosSemana(ahora = new Date()) {
  const p = partesMexico(ahora)
  const lunes = new Date(Date.UTC(p.y, p.m - 1, p.d - ((p.diaSemana + 6) % 7)))
  const eventos = []
  for (let i = 0; i < 5; i++) {
    const f = new Date(Date.UTC(lunes.getUTCFullYear(), lunes.getUTCMonth(), lunes.getUTCDate() + i))
    eventos.push({
      fecha: claveFecha(f.getUTCFullYear(), f.getUTCMonth() + 1, f.getUTCDate()),
      tipo: 'entreno',
      clave: `entreno-${claveFecha(f.getUTCFullYear(), f.getUTCMonth() + 1, f.getUTCDate())}`,
      etiqueta: etiquetaDia(f),
    })
  }
  const domingo = new Date(Date.UTC(lunes.getUTCFullYear(), lunes.getUTCMonth(), lunes.getUTCDate() + 6))
  eventos.push({
    fecha: claveFecha(domingo.getUTCFullYear(), domingo.getUTCMonth() + 1, domingo.getUTCDate()),
    tipo: 'juego',
    clave: `juego-${claveFecha(domingo.getUTCFullYear(), domingo.getUTCMonth() + 1, domingo.getUTCDate())}`,
    etiqueta: etiquetaDia(domingo),
  })
  return eventos
}

// Conteo de un evento de la semana. Primero en el historial (si ya
// pasó) y si no, en asistencia (hoy o todavía no pasa). Con doble
// jornada se suman los dos juegos del domingo (sin repetir personas).
// Devuelve { total, telefonos: Set } con los teléfonos normalizados.
function conteoEvento(evento, archivoAsistencia, archivoHistorial) {
  const telefonos = new Set()
  let enHistorial = false
  for (const h of asistencia.cargarHistorial(archivoHistorial)) {
    if (h.clave === evento.clave || h.clave.startsWith(`${evento.clave}-`)) {
      enHistorial = true
      for (const t of h.telefonos || []) telefonos.add(asistencia.telefonoClave(t))
    }
  }
  if (enHistorial) return { total: telefonos.size, telefonos }
  const datos = asistencia.cargar(archivoAsistencia)
  for (const [clave, personas] of Object.entries(datos)) {
    if (clave === evento.clave || clave.startsWith(`${evento.clave}-`)) {
      for (const p of personas || []) telefonos.add(asistencia.telefonoClave(p.telefono))
    }
  }
  return { total: telefonos.size, telefonos }
}

// El resumen de la semana. roster es [{ telefono, nombre }] (los
// participantes del grupo): solo se usa para los que más faltaron.
// Devuelve { lineas: [{ etiqueta, tipo, total, pasado }], faltantes:
// [{ nombre, faltas }], proximo: { nombre, hora, total } }.
function resumenSemana(ahora = new Date(), archivoAsistencia, archivoHistorial, roster = []) {
  const p = partesMexico(ahora)
  const hoy = claveFecha(p.y, p.m, p.d)
  const eventos = eventosSemana(ahora)
  const lineas = eventos.map((evento) => {
    const { total, telefonos } = conteoEvento(evento, archivoAsistencia, archivoHistorial)
    return { ...evento, total, telefonos, pasado: evento.fecha < hoy }
  })
  const faltantes = []
  for (const persona of roster) {
    const clave = asistencia.telefonoClave(persona.telefono)
    if (!clave) continue
    let faltas = 0
    for (const linea of lineas) {
      if (linea.pasado && !linea.telefonos.has(clave)) faltas++
    }
    if (faltas > 0) faltantes.push({ nombre: persona.nombre, faltas })
  }
  faltantes.sort((a, b) => b.faltas - a.faltas || a.nombre.localeCompare(b.nombre, 'es'))
  const { evento, total } = asistencia.lista(ahora, archivoAsistencia)
  return { lineas, faltantes: faltantes.slice(0, 3), proximo: { nombre: evento.nombre, hora: evento.hora, total } }
}

// El texto del resumen. enPrivado=true es para el coach en su chat:
// lleva también los que más faltaron; en el grupo solo conteos.
function mensajeResumen(resumen, enPrivado) {
  const lineas = resumen.lineas.map((l) => {
    const verbo = l.pasado ? 'asistieron' : 'confirmados'
    return `• ${l.etiqueta}: ${l.total} ${verbo}`
  }).join('\n')
  let texto = `Resumen semanal del equipo:\n\n${lineas}\n\nPróximo evento: ${resumen.proximo.nombre}${resumen.proximo.hora ? ` (${resumen.proximo.hora})` : ''} — ${resumen.proximo.total} confirmados.`
  if (enPrivado) {
    if (resumen.faltantes.length === 0) {
      texto += '\n\nNadie faltó esta semana.'
    } else {
      const lista = resumen.faltantes.map((f) => `• ${f.nombre} (${f.faltas})`).join('\n')
      texto += `\n\nQuienes tuvieron más faltas esta semana:\n${lista}`
    }
  }
  return texto
}

module.exports = { eventosSemana, conteoEvento, resumenSemana, mensajeResumen }
