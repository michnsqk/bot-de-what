// Marcadores y temporada — Ronda 9 (25/11, pedido de Mich).
// El coach escribe el resultado con !marcador ("ganamos 45-38 vs
// StarsB") y el bot lo guarda y lo anuncia en el grupo. !temporada
// dice el récord: ganados, perdidos y empatados.
// Los marcadores viven en data/marcadores.json:
// [{ fechaISO, rival, nosotros, ellos, resultado }]. Nunca se sube
// al repo.

const fs = require('fs')
const path = require('path')
const { normalizar } = require('./respuestas')
const partido = require('./partido')

const ARCHIVO = process.env.MARCADORES_ARCHIVO || path.join(__dirname, 'data', 'marcadores.json')

// Parsea "!marcador ganamos 45-38 vs StarsB" (el "!" ya viene quitado
// o no: se tolera). Acepta "ganamos/perdimos/empatamos" (o sin palabra,
// se deduce del marcador), "45-38" o "45 a 38", con o sin rival.
// Devuelve { resultado, nosotros, ellos, rival } o null si no trae
// marcador: el bot pide el formato en una línea, no inventa nada.
function parsearMarcador(texto) {
  if (typeof texto !== 'string' || !texto.trim()) return null
  const limpio = normalizar(texto).replace(/^!\s*marcador\s*/, '')
  const m = limpio.match(/(\d{1,3})\s*(?:-|\s+a\s+)\s*(\d{1,3})/)
  if (!m) return null
  const nosotros = Number(m[1])
  const ellos = Number(m[2])
  let resultado = null
  if (/\bganamos\b|\bgane\b|\bganado\b|\bvictoria\b/.test(limpio)) resultado = 'ganado'
  else if (/\bperdimos\b|\bperdi\b|\bperdido\b|\bderrota\b/.test(limpio)) resultado = 'perdido'
  else if (/\bempatamos\b|\bempate\b|\bempatado\b/.test(limpio)) resultado = 'empatado'
  if (!resultado) resultado = nosotros > ellos ? 'ganado' : nosotros < ellos ? 'perdido' : 'empatado'
  const rivales = partido.extraerRivales(texto)
  return { resultado, nosotros, ellos, rival: rivales.length ? rivales[0] : null }
}

function cargar(archivo = ARCHIVO) {
  try {
    const d = JSON.parse(fs.readFileSync(archivo, 'utf8'))
    return Array.isArray(d) ? d : []
  } catch {
    return []
  }
}

function guardar(marcadores, archivo = ARCHIVO) {
  fs.mkdirSync(path.dirname(archivo), { recursive: true })
  const tmp = `${archivo}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(marcadores, null, 2) + '\n')
  fs.renameSync(tmp, archivo)
  return marcadores
}

// Guarda un resultado. Devuelve el marcador guardado.
function registrar(resultado, ahora = new Date(), archivo = ARCHIVO) {
  const marcadores = cargar(archivo)
  const registro = {
    fechaISO: ahora.toISOString(),
    rival: resultado.rival || null,
    nosotros: resultado.nosotros,
    ellos: resultado.ellos,
    resultado: resultado.resultado,
  }
  marcadores.push(registro)
  guardar(marcadores, archivo)
  return registro
}

// El récord de la temporada: { ganados, perdidos, empatados, total }.
function temporada(archivo = ARCHIVO) {
  const marcadores = cargar(archivo)
  const cuenta = { ganados: 0, perdidos: 0, empatados: 0, total: marcadores.length }
  for (const m of marcadores) {
    if (m.resultado === 'ganado') cuenta.ganados++
    else if (m.resultado === 'perdido') cuenta.perdidos++
    else if (m.resultado === 'empatado') cuenta.empatados++
  }
  return cuenta
}

// El anuncio del resultado en el grupo, en tono del coach. Para la
// derrota, con sus palabras reales: "El marcador no nos favoreció,
// nos faltó tiempo, nada más."
function mensajeResultado(registro) {
  const rivalTxt = registro.rival ? ` vs ${registro.rival}` : ''
  const marcador = `${registro.nosotros}-${registro.ellos}`
  if (registro.resultado === 'ganado') return `Perfecto, ganamos ${marcador}${rivalTxt}. Excelente, a seguir así.`
  if (registro.resultado === 'perdido') return `Perdimos ${marcador}${rivalTxt}. El marcador no nos favoreció, nos faltó tiempo, nada más.`
  return `Empatamos ${marcador}${rivalTxt}. Nos vemos en el siguiente.`
}

function mensajeTemporada(archivo = ARCHIVO) {
  const t = temporada(archivo)
  if (t.total === 0) return 'Todavía no hay marcadores registrados, coach. Mándame el resultado así: "!marcador ganamos 45-38 vs StarsB".'
  return `Perfecto, coach. En la temporada llevamos ${t.ganados} ganados, ${t.perdidos} perdidos y ${t.empatados} empatados.`
}

module.exports = { parsearMarcador, cargar, guardar, registrar, temporada, mensajeResultado, mensajeTemporada }
