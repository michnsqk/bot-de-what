// Partido anunciado por el coach — Ronda 7 (20/11, pedido de Mich).
// El coach avisa el partido en el grupo bueno con un mensaje normal
// ("jugamos el domingo a las 1:00 Hechiceros vs Rezball") y el bot lo
// lee: saca el día, la hora y el rival, confirma lo que entendió y crea
// tres recordatorios: 12 h, 2 h y 30 min antes del partido.
// El de 12 h nunca sale de noche: si cae entre las 10 pm y las 8 am,
// sale a las 8 am (decisión de Mich 20/11).
// El partido y sus recordatorios viven en data/partido.json, así
// sobreviven a reinicios: al arrancar, el bot rearma los que falten.
// Si el coach anuncia otro partido, el nuevo reemplaza al anterior.

const fs = require('fs')
const path = require('path')
const { normalizar } = require('./respuestas')
const avisos = require('./avisos')
const asistencia = require('./asistencia')
const tono = require('./tono')
const estado = require('./estado')

const ARCHIVO = process.env.PARTIDO_ARCHIVO || path.join(__dirname, 'data', 'partido.json')
const ZONA_MEXICO = 'America/Mexico_City'
// México ya no cambia de horario (sin horario de verano desde 2022),
// así que la diferencia con UTC es fija: -6 h todo el año.
const MEXICO_OFFSET_MIN = -360

// Partes civiles de una fecha en hora de México (sin importar la zona
// del servidor), igual que en asistencia.js.
function partesMexico(fecha) {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: ZONA_MEXICO,
    weekday: 'short',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(fecha)
  const get = (t) => partes.find((p) => p.type === t).value
  const dias = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }
  return {
    diaSemana: dias[get('weekday')],
    y: Number(get('year')),
    m: Number(get('month')),
    d: Number(get('day')),
    hora: Number(get('hour')),
    minuto: Number(get('minute')),
  }
}

// Construye una fecha a partir de partes civiles de México
// (año, mes, día, hora, minuto).
function fechaMexico(y, m, d, h = 0, min = 0) {
  return new Date(Date.UTC(y, m - 1, d, h - MEXICO_OFFSET_MIN / 60, min))
}

// "1:00 pm", "3:30 pm", "10:00 am".
function formatearHora(h, min) {
  const h12 = h % 12 === 0 ? 12 : h % 12
  const ampm = h < 12 ? 'am' : 'pm'
  return `${h12}:${String(min).padStart(2, '0')} ${ampm}`
}

const DIAS = { domingo: 0, lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6 }
const MESES = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 }

// ¿Qué día dice el mensaje? Devuelve { y, m, d } o null si no trae día.
function resolverDia(limpio, ahora) {
  const p = partesMexico(ahora)
  const avanzar = (dias) => {
    const s = new Date(Date.UTC(p.y, p.m - 1, p.d + dias))
    return { y: s.getUTCFullYear(), m: s.getUTCMonth() + 1, d: s.getUTCDate() }
  }
  if (/\bhoy\b/.test(limpio)) return { y: p.y, m: p.m, d: p.d }
  if (/\bmanana\b/.test(limpio)) return avanzar(1)
  for (const [nombre, num] of Object.entries(DIAS)) {
    if (limpio.includes(nombre)) {
      // "el próximo domingo" es el de la semana que viene, no el de hoy.
      const proximo = /\bproximo\b/.test(limpio)
      let delta = (num - p.diaSemana + 7) % 7
      if (delta === 0 && proximo) delta = 7
      return avanzar(delta)
    }
  }
  const mMes = limpio.match(/\b(\d{1,2})\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b/)
  if (mMes) {
    const d = Number(mMes[1])
    const m = MESES[mMes[2]]
    let y = p.y
    if (m < p.m || (m === p.m && d < p.d)) y++
    return fechaValida(y, m, d) ? { y, m, d } : null
  }
  const mDia = limpio.match(/\bel\s+(\d{1,2})\b/)
  if (mDia) {
    const d = Number(mDia[1])
    let m = p.m
    let y = p.y
    if (d < p.d) {
      m++
      if (m > 12) { m = 1; y++ }
    }
    return fechaValida(y, m, d) ? { y, m, d } : null
  }
  return null
}

function fechaValida(y, m, d) {
  if (d < 1 || d > 31) return false
  const f = new Date(Date.UTC(y, m - 1, d))
  return f.getUTCFullYear() === y && f.getUTCMonth() === m - 1 && f.getUTCDate() === d
}

// ¿A qué hora? Devuelve { h, min } en 24 h, o null si no trae hora.
// "a las 1:00", "a la 1", "13:00", "a las 3 pm", "a las 8 am".
// Sin am/pm: los partidos son de día, así que 7–12 es de la mañana y
// 1–6 es de la tarde (la 1 es la 1 pm, no la 1 am).
function convertirHora(h, min, marca) {
  if (h < 0 || h > 23 || min > 59) return null
  if (marca === 'pm' && h < 12) h += 12
  if (marca === 'am' && h === 12) h = 0
  if (!marca) {
    if (h === 0) return null
    if (h >= 1 && h <= 6) h += 12
  }
  return { h, min }
}

function resolverHora(limpio) {
  const m = limpio.match(/a\s+las?\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\s*m|p\s*m)?/)
    || limpio.match(/\b(\d{1,2}):(\d{2})\b/)
  if (!m) return null
  return convertirHora(Number(m[1]), Number(m[2] || 0), (m[3] || '').replace(/\s+/g, ''))
}

// Ronda 9 — doble jornada: TODAS las horas del anuncio, en orden.
// "a las 1:00 y 2:00" son dos juegos; "a las 1:00" es uno. El "y 2:00"
// sin "a las" también cuenta: es la segunda hora de la misma frase.
function extraerHoras(limpio) {
  const horas = []
  const re = /(?:a\s+las?\s+|y\s+(?:las?\s+)?)(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\s*m|p\s*m)?/g
  let m
  while ((m = re.exec(limpio)) !== null) {
    const h = convertirHora(Number(m[1]), Number(m[2] || 0), (m[3] || '').replace(/\s+/g, ''))
    if (h) horas.push(h)
  }
  if (horas.length === 0) {
    const solo = limpio.match(/\b(\d{1,2}):(\d{2})\b/)
    if (solo) {
      const h = convertirHora(Number(solo[1]), Number(solo[2]), '')
      if (h) horas.push(h)
    }
  }
  return horas
}

// El rival, del texto original (para conservar las mayúsculas):
// "vs Rezball" o "contra los Halcones". Máximo 3 palabras y se corta
// en el primer signo o en palabras de día/hora.
function extraerRival(texto) {
  const lista = extraerRivales(texto)
  return lista.length ? lista[0] : null
}

// Ronda 9 — doble jornada: TODOS los rivales del anuncio, en orden.
// "Hechiceras vs StarsB, Hechiceras vs Centrlas" son dos rivales, y
// van emparejados con las horas en el mismo orden (1:00 ↔ StarsB,
// 2:00 ↔ Centrlas). Si hay más horas que rivales, el resto queda sin
// rival: no se inventa ninguno.
function extraerRivales(texto) {
  const rivales = []
  const re = /\b(?:vs\.?|contra)\s+([^.,!\n]+)/gi
  let m
  while ((m = re.exec(texto)) !== null) {
    let resto = m[1]
    const corte = resto.search(/[.,!\n]|a\s+las?\s+\d|\b(hoy|manana|domingo|lunes|martes|miercoles|jueves|viernes|sabado|el\s+\d)/i)
    if (corte >= 0) resto = resto.slice(0, corte)
    const rival = resto.trim().split(/\s+/).slice(0, 3).join(' ').trim()
    if (rival) rivales.push(rival)
  }
  return rivales
}

// ¿Este mensaje avisa un partido? Tiene que hablar de un partido y
// traer día y hora. Si no, null (el bot se calla, como siempre).
// Devuelve { fecha, rival } con fecha en hora absoluta.
function parsearAnuncio(texto, ahora = new Date()) {
  const juegos = parsearAnuncios(texto, ahora)
  return juegos.length ? juegos[0] : null
}

// Ronda 9 — doble jornada: TODOS los juegos del anuncio, en orden.
// Devuelve [{ fecha, rival }] (vacío si no es un anuncio). La fecha
// es la misma para todos: el día del anuncio con cada hora.
// "doble jornada también el domingo a las 1:00 y 2:00. Hechiceras vs
// StarsB, Hechiceras vs Centrlas" son dos juegos ese domingo.
function parsearAnuncios(texto, ahora = new Date()) {
  if (typeof texto !== 'string' || !texto.trim()) return []
  const limpio = normalizar(texto)
  if (!/jugamos|partido|juego|jornada|\bvs\b|contra/.test(limpio)) return []
  const dia = resolverDia(limpio, ahora)
  if (!dia) return []
  const horas = extraerHoras(limpio)
  if (horas.length === 0) return []
  const rivales = extraerRivales(texto)
  const juegos = []
  for (let i = 0; i < horas.length; i++) {
    const fecha = fechaMexico(dia.y, dia.m, dia.d, horas[i].h, horas[i].min)
    if (fecha.getTime() <= ahora.getTime()) continue
    juegos.push({ fecha, rival: rivales[i] || null })
  }
  return juegos
}

// El de 12 h nunca sale de noche (10 pm–8 am): se mueve a las 8 am
// siguientes (decisión de Mich 20/11). Si cae a la 1 am del domingo,
// sale el domingo a las 8 am; si cae a las 10 pm del sábado, sale el
// domingo a las 8 am (y si choca con el de 2 h, se quita, ver abajo).
function ajustarNoche(fecha) {
  const p = partesMexico(fecha)
  if (p.hora >= 22) {
    const s = new Date(Date.UTC(p.y, p.m - 1, p.d + 1))
    return fechaMexico(s.getUTCFullYear(), s.getUTCMonth() + 1, s.getUTCDate(), 8, 0)
  }
  if (p.hora < 8) return fechaMexico(p.y, p.m, p.d, 8, 0)
  return fecha
}

// Los tres recordatorios del partido, ordenados. Si dos quedan a menos
// de 30 min, se queda solo el más cercano al partido (para no mandar
// dos avisos casi iguales).
function horariosRecordatorio(fechaJuego) {
  const t = fechaJuego.getTime()
  const lista = [
    { tipo: '12h', en: ajustarNoche(new Date(t - 12 * 3600 * 1000)) },
    { tipo: '2h', en: new Date(t - 2 * 3600 * 1000) },
    { tipo: '30m', en: new Date(t - 30 * 60 * 1000) },
  ].sort((a, b) => a.en - b.en)
  const fuera = []
  for (let i = lista.length - 1; i >= 0; i--) {
    const r = lista[i]
    // fuera[0] es el recordatorio más cercano al partido de los que ya
    // quedaron: si este queda a menos de 30 min de él, sobra.
    if (fuera.length && fuera[0].en - r.en < 30 * 60 * 1000) continue
    fuera.unshift(r)
  }
  return fuera
}

// Etiqueta del partido: "domingo, 22 de noviembre".
function etiquetaFecha(fecha) {
  const p = partesMexico(fecha)
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date(Date.UTC(p.y, p.m - 1, p.d)))
}

// --- Persistencia (data/partido.json, nunca se sube al repo) ---
// Ronda 9: el archivo guarda TODOS los juegos anunciados:
// { juegos: [{ fechaISO, rival, avisos: [...] }] }.
// Los archivos viejos de un solo juego ({ fechaISO, avisos }) se leen
// igual: se convierten a un juego en la lista.

function cargarJuegos(archivo = ARCHIVO) {
  try {
    const d = JSON.parse(fs.readFileSync(archivo, 'utf8'))
    if (!d || typeof d !== 'object') return []
    if (Array.isArray(d.juegos)) return d.juegos.filter((j) => j && typeof j.fechaISO === 'string' && Array.isArray(j.avisos))
    if (typeof d.fechaISO === 'string' && Array.isArray(d.avisos)) return [d]
    return []
  } catch {
    return []
  }
}

function guardarJuegos(juegos, archivo = ARCHIVO) {
  fs.mkdirSync(path.dirname(archivo), { recursive: true })
  const tmp = `${archivo}.tmp`
  fs.writeFileSync(tmp, JSON.stringify({ juegos }, null, 2) + '\n')
  fs.renameSync(tmp, archivo)
  return juegos
}

// El primer juego guardado (o null). Se mantiene por compatibilidad:
// el código viejo y algunas pruebas leen el partido así.
function cargar(archivo = ARCHIVO) {
  const juegos = cargarJuegos(archivo)
  return juegos.length ? juegos[0] : null
}

function guardar(juego, archivo = ARCHIVO) {
  guardarJuegos([juego], archivo)
  return juego
}

function limpiar(archivo = ARCHIVO) {
  try {
    fs.unlinkSync(archivo)
    return true
  } catch {
    return false
  }
}

// Clave de día de un juego ("juego-2026-11-22"), en hora de México.
function claveDia(fecha) {
  const p = partesMexico(fecha)
  return `juego-${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`
}

// Los juegos de un día (fecha en hora absoluta), ordenados por hora.
function juegosDelDia(fecha, archivo = ARCHIVO) {
  const clave = claveDia(fecha)
  return cargarJuegos(archivo)
    .filter((j) => claveDia(new Date(j.fechaISO)) === clave)
    .sort((a, b) => new Date(a.fechaISO) - new Date(b.fechaISO))
}

// Los juegos que todavía no empiezan, ordenados por fecha.
function juegosFuturos(ahora = new Date(), archivo = ARCHIVO) {
  return cargarJuegos(archivo)
    .filter((j) => new Date(j.fechaISO).getTime() > ahora.getTime())
    .sort((a, b) => new Date(a.fechaISO) - new Date(b.fechaISO))
}

// Guarda los partidos anunciados y sus recordatorios. Un anuncio nuevo
// reemplaza los juegos de ESE día (si el coach corrige la hora o el
// rival); los de otros días se quedan. Devuelve el primer juego nuevo.
function anunciar(texto, ahora = new Date(), archivo = ARCHIVO) {
  const juegos = anunciarJuegos(texto, ahora, archivo)
  return juegos.length ? juegos[0] : null
}

// Como anunciar, pero devuelve TODOS los juegos nuevos del anuncio
// (doble jornada: dos juegos el mismo día).
function anunciarJuegos(texto, ahora = new Date(), archivo = ARCHIVO) {
  const juegos = parsearAnuncios(texto, ahora)
  if (juegos.length === 0) return []
  const nuevos = juegos.map((j) => ({
    fechaISO: j.fecha.toISOString(),
    rival: j.rival,
    avisos: horariosRecordatorio(j.fecha).map((r) => ({ tipo: r.tipo, enISO: r.en.toISOString(), enviado: false })),
  }))
  const dia = claveDia(new Date(nuevos[0].fechaISO))
  const guardados = cargarJuegos(archivo).filter((j) => claveDia(new Date(j.fechaISO)) !== dia)
  guardarJuegos([...guardados, ...nuevos], archivo)
  return nuevos
}

// Quita el próximo juego que todavía no empieza (para !cancelar juego).
// Devuelve el juego quitado o null si no había ninguno.
function cancelarProximoJuego(ahora = new Date(), archivo = ARCHIVO) {
  const juegos = cargarJuegos(archivo)
  const futuros = juegos
    .filter((j) => new Date(j.fechaISO).getTime() > ahora.getTime())
    .sort((a, b) => new Date(a.fechaISO) - new Date(b.fechaISO))
  if (futuros.length === 0) return null
  const quitar = futuros[0]
  guardarJuegos(juegos.filter((j) => j !== quitar), archivo)
  return quitar
}

// Cambia la hora del próximo juego (para !cambio juego). Misma fecha,
// hora nueva; los recordatorios se vuelven a calcular. Devuelve el
// juego actualizado o null si no había ninguno.
function cambiarHoraJuego(h, min, ahora = new Date(), archivo = ARCHIVO) {
  const juegos = cargarJuegos(archivo)
  const futuros = juegos
    .filter((j) => new Date(j.fechaISO).getTime() > ahora.getTime())
    .sort((a, b) => new Date(a.fechaISO) - new Date(b.fechaISO))
  if (futuros.length === 0) return null
  const juego = futuros[0]
  const f = new Date(juego.fechaISO)
  const p = partesMexico(f)
  const fecha = fechaMexico(p.y, p.m, p.d, h, min)
  if (fecha.getTime() <= ahora.getTime()) return null
  juego.fechaISO = fecha.toISOString()
  juego.avisos = horariosRecordatorio(fecha).map((r) => ({ tipo: r.tipo, enISO: r.en.toISOString(), enviado: false }))
  guardarJuegos(juegos, archivo)
  return juego
}

// --- Mensajes ---

const TEXTO_AVISO = { '12h': '12 h antes', '2h': '2 h antes', '30m': '30 min antes' }

// Ronda 8: el saludo del recordatorio rota (tono del coach) para que
// no sea siempre el mismo texto. chatId es el grupo: cada grupo rota
// por su cuenta. archivoVariantes es opcional (solo para las pruebas).
function mensajeRecordatorioPartido(juego, aviso, total, nombres = [], chatId, archivoVariantes) {
  const fecha = new Date(juego.fechaISO)
  const p = partesMexico(fecha)
  const horaTxt = formatearHora(p.hora, p.minuto)
  const rivalTxt = juego.rival ? ` vs ${juego.rival}` : ''
  const en = new Date(aviso.enISO)
  const pe = partesMexico(en)
  const mismoDia = pe.y === p.y && pe.m === p.m && pe.d === p.d
  const cuando = mismoDia ? 'Hoy hay partido' : 'Mañana hay partido'
  const falta = aviso.tipo === '12h' ? '' : aviso.tipo === '2h' ? ' — faltan 2 horas' : ' — faltan 30 minutos'
  const saludo = tono.rotar('saludoConocido', {}, chatId || 'general', archivoVariantes)
  return `${saludo}\n\n${cuando}${falta}\n\nPartido programado: ${etiquetaFecha(fecha)} a las ${horaTxt}${rivalTxt}.\n\n${avisos.textoConfirmados(total, nombres)}\n\nPara confirmar asistencia escribe "voy". Para ver la lista escribe "lista".`
}

// Lo que el bot le contesta al coach cuando entendió el anuncio, para
// que vea qué juego registró y a qué hora saldrá cada recordatorio.
function mensajeConfirmacion(juego) {
  return mensajeConfirmacionJuegos([juego])
}

// Ronda 9 — doble jornada: confirma todos los juegos del anuncio.
// Con uno solo sale igual que antes; con dos, agrupa los recordatorios
// por juego para que se entienda.
function mensajeConfirmacionJuegos(juegos) {
  if (!juegos || juegos.length === 0) return ''
  if (juegos.length === 1) {
    const juego = juegos[0]
    const fecha = new Date(juego.fechaISO)
    const p = partesMexico(fecha)
    const horaTxt = formatearHora(p.hora, p.minuto)
    const rivalTxt = juego.rival ? ` vs ${juego.rival}` : ''
    const lineas = juego.avisos.map((a) => {
      const en = new Date(a.enISO)
      const pe = partesMexico(en)
      const dia = new Intl.DateTimeFormat('es-MX', { timeZone: 'UTC', weekday: 'long' }).format(new Date(Date.UTC(pe.y, pe.m - 1, pe.d)))
      return `• ${TEXTO_AVISO[a.tipo]}: ${dia} ${formatearHora(pe.hora, pe.minuto)}`
    })
    return `Partido registrado por el bot: ${etiquetaFecha(fecha)} a las ${horaTxt}${rivalTxt}.\n\nRecordatorios programados:\n${lineas.join('\n')}`
  }
  const fecha = new Date(juegos[0].fechaISO)
  const listaJuegos = juegos.map((j) => {
    const p = partesMexico(new Date(j.fechaISO))
    return `• ${formatearHora(p.hora, p.minuto)}${j.rival ? ` vs ${j.rival}` : ''}`
  }).join('\n')
  const bloques = juegos.map((j) => {
    const p = partesMexico(new Date(j.fechaISO))
    const titulo = `${formatearHora(p.hora, p.minuto)}${j.rival ? ` vs ${j.rival}` : ''}`
    const lineas = j.avisos.map((a) => {
      const en = new Date(a.enISO)
      const pe = partesMexico(en)
      const dia = new Intl.DateTimeFormat('es-MX', { timeZone: 'UTC', weekday: 'long' }).format(new Date(Date.UTC(pe.y, pe.m - 1, pe.d)))
      return `• ${TEXTO_AVISO[a.tipo]}: ${dia} ${formatearHora(pe.hora, pe.minuto)}`
    }).join('\n')
    return `${titulo}:\n${lineas}`
  }).join('\n\n')
  return `Partidos registrados por el bot para el ${etiquetaFecha(fecha)}:\n\n${listaJuegos}\n\nRecordatorios programados:\n${bloques}`
}

// El evento de asistencia de UN juego concreto (doble jornada): su
// propia clave con la hora, para que "voy al de las 2" anote solo en
// ese juego y no en el de la 1. El nombre ya trae la hora y el rival;
// hora va en null para no repetirla en el texto.
function eventoParaJuego(juego) {
  const fecha = new Date(juego.fechaISO)
  const p = partesMexico(fecha)
  const clave = `${claveDia(fecha)}-${String(p.hora).padStart(2, '0')}${String(p.minuto).padStart(2, '0')}`
  return {
    tipo: 'juego',
    clave,
    nombre: `juego del ${etiquetaFecha(fecha)} a las ${formatearHora(p.hora, p.minuto)}${juego.rival ? ` vs ${juego.rival}` : ''}`,
    hora: null,
  }
}

// ¿A qué juego de la doble jornada se refiere el mensaje? "voy al de
// las 2" o "voy al segundo" van a ese; "voy" solo no especifica nada
// (devuelve null: va al próximo, el primero que falta). Si quiso
// especificar y no coincide con ningún juego, 'ambiguo': el bot
// pregunta en una línea en vez de anotar donde no es.
function resolverJuegoObjetivo(limpio, juegos) {
  if (!juegos || juegos.length <= 1) return null
  if (/\bsegundo\b|\b2do\b|\bsegunda\b/.test(limpio)) return 1
  if (/\btercer\b|\b3er\b|\btercera\b/.test(limpio)) return juegos.length >= 3 ? 2 : 'ambiguo'
  if (/\bprimer\b|\bprimero\b|\b1er\b|\bprimera\b/.test(limpio)) return 0
  const m = limpio.match(/(?:de\s+las?|a\s+las?|las?)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/)
  if (m) {
    let h = Number(m[1])
    const min = Number(m[2] || 0)
    const marca = m[3] || ''
    if (marca === 'pm' && h < 12) h += 12
    if (marca === 'am' && h === 12) h = 0
    if (!marca && h >= 1 && h <= 6) h += 12
    const idx = juegos.findIndex((j) => {
      const p = partesMexico(new Date(j.fechaISO))
      return p.hora === h && p.minuto === min
    })
    return idx >= 0 ? idx : 'ambiguo'
  }
  return null
}

// La pregunta cuando no se entendió a qué juego de la doble jornada
// se refiere: una línea, con las horas, para que conteste con una.
function preguntaJuego(juegos) {
  const horas = juegos.map((j) => {
    const p = partesMexico(new Date(j.fechaISO))
    return formatearHora(p.hora, p.minuto)
  })
  return `¿Al juego de las ${horas.join(' o al de las ')}? Escríbeme "voy al de las ${horas[horas.length - 1]}", por ejemplo.`
}

// Para las respuestas de asistencia: si hay partidos anunciados para
// la fecha de este evento, se muestran con su hora y su rival;
// si no, el nombre normal del evento.
// Ronda 9: con doble jornada se muestran los dos juegos.
function textoEventoJuego(evento, archivo = ARCHIVO) {
  if (!evento || evento.tipo !== 'juego') return evento ? evento.nombre : ''
  const m = evento.clave.match(/^juego-(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return evento.nombre
  const fecha = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12))
  const juegos = juegosDelDia(fecha, archivo)
  if (juegos.length === 0) return evento.nombre
  const partes = juegos.map((j, i) => {
    const p = partesMexico(new Date(j.fechaISO))
    return `${i === 0 ? 'a las ' : ''}${formatearHora(p.hora, p.minuto)}${j.rival ? ` vs ${j.rival}` : ''}`
  })
  return `${evento.nombre} ${partes.join(' y ')}`
}

// --- Programación de los recordatorios ---

let timers = []

// Arma los recordatorios de los partidos guardados. Se llama al
// arrancar el bot (para rearmar tras un reinicio) y cuando el coach
// anuncia un partido nuevo. Devuelve cuántos quedaron armados.
// Ronda 9: arma los de TODOS los juegos (doble jornada: cada juego
// con sus recordatorios). Un recordatorio con hasta 30 min de retraso
// sale ahora mismo (por si el bot estuvo apagado); si pasó hace más,
// se salta.
function programarRecordatorios(sock, grupoId, opciones = {}) {
  for (const t of timers) clearTimeout(t)
  timers = []
  if (!sock || !grupoId) return 0
  const ahora = opciones.ahora || new Date()
  const archivo = opciones.archivo || ARCHIVO
  const archivoAsistencia = opciones.archivoAsistencia
  const juegos = cargarJuegos(archivo).filter((j) => new Date(j.fechaISO).getTime() > ahora.getTime())
  if (juegos.length === 0) {
    // Nada que armar: si quedaba un archivo viejo con juegos pasados,
    // se limpia para no rearmarlo en cada arranque.
    const guardados = cargarJuegos(archivo)
    if (guardados.length > 0) limpiar(archivo)
    return 0
  }
  let armados = 0
  for (const juego of juegos) {
    const fechaJuego = new Date(juego.fechaISO)
    for (const aviso of juego.avisos) {
      if (aviso.enviado) continue
      const en = new Date(aviso.enISO)
      let demora = en.getTime() - ahora.getTime()
      if (demora < -30 * 60 * 1000) {
        aviso.enviado = true
        continue
      }
      if (demora < 0) demora = 0
      timers.push(setTimeout(async () => {
        try {
          // Ronda 8: si el bot está apagado (!apagar), el recordatorio no
          // sale. Se marca como enviado igual: el momento ya pasó.
          if (!estado.estaApagado(opciones.archivoEstado)) {
            // Ronda 9 — doble jornada: los confirmados son los de ESTE
            // juego (su propia lista), no los del día en general.
            const delDia = juegos.filter((g) => claveDia(new Date(g.fechaISO)) === claveDia(fechaJuego))
            const eventoFijo = delDia.length > 1 ? eventoParaJuego(juego) : null
            const { total, nombres } = asistencia.lista(fechaJuego, archivoAsistencia, eventoFijo)
            await sock.sendMessage(grupoId, { text: mensajeRecordatorioPartido(juego, aviso, total, nombres, grupoId, opciones.archivoVariantes) })
          }
        } catch (err) {
          console.error('No se pudo mandar el recordatorio del partido:', err.message)
        }
        aviso.enviado = true
        guardarJuegos(juegos, archivo)
      }, demora))
      armados++
    }
  }
  guardarJuegos(juegos, archivo)
  return armados
}

module.exports = {
  parsearAnuncio,
  parsearAnuncios,
  extraerRival,
  extraerRivales,
  horariosRecordatorio,
  anunciar,
  anunciarJuegos,
  cargar,
  cargarJuegos,
  guardar,
  guardarJuegos,
  limpiar,
  cancelarProximoJuego,
  cambiarHoraJuego,
  juegosDelDia,
  juegosFuturos,
  eventoParaJuego,
  resolverJuegoObjetivo,
  preguntaJuego,
  programarRecordatorios,
  mensajeRecordatorioPartido,
  mensajeConfirmacion,
  mensajeConfirmacionJuegos,
  textoEventoJuego,
}
