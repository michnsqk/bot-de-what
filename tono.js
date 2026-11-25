// Tono del coach y rotación de variantes — Ronda 8 (25/11).
// El coach Stephen Mercado llenó la plantilla plantilla-tono-coach-v2:
// saluda "Hola, buenas tardes, espero se encuentren bien", acusa con
// "Perfecto" / "Excelente", mensajes cortos y al grano (1-2 renglones),
// CERO emojis, jamás tono formal ("Estimado socio").
// Su queja era que el bot sonaba robótico: siempre el mismo texto
// enlatado. Por eso cada mensaje recurrente tiene 3+ variantes y el
// bot rota entre ellas: el mismo chat nunca recibe el texto idéntico
// dos veces seguidas. La última variante usada por chat y tipo se
// guarda en data/variantes.json (nunca se sube al repo).

const fs = require('fs')
const path = require('path')

const ARCHIVO = process.env.VARIANTES_ARCHIVO || path.join(__dirname, 'data', 'variantes.json')

// Cada variante es una función que recibe los datos del mensaje y
// devuelve el texto. Todas las variantes de un tipo dicen lo mismo en
// fondo (mismos datos: nombres, horas, totales), solo cambia la forma:
// así ninguna respuesta pierde información al rotar.
const VARIANTES = {
  voyNuevo: [
    (p) => `Perfecto, ${p.nombre}. Ya te anoté para el ${p.evento}. Van ${p.total}.`,
    (p) => `Excelente, ${p.nombre}. Te anoté para el ${p.evento}.`,
    (p) => `Listo, ${p.nombre}. Anotado para el ${p.evento}, van ${p.total}.`,
  ],
  voyYa: [
    (p) => `Perfecto, ${p.nombre}. Ya estabas anotado para el ${p.evento}.`,
    (p) => `Excelente, ${p.nombre}. Ya te tenía anotado para el ${p.evento}.`,
    (p) => `Ya estabas en la lista del ${p.evento}, ${p.nombre}.`,
  ],
  noVoy: [
    (p) => `Perfecto, ${p.nombre}. Te quité de la lista del ${p.evento}.`,
    (p) => `Excelente, ${p.nombre}. Ya te saqué del ${p.evento}.`,
    (p) => `Listo, ${p.nombre}. Ya no vas en el ${p.evento}.`,
  ],
  noEstaba: [
    (p) => `No estabas anotado para el ${p.evento}, ${p.nombre}.`,
    (p) => `Tranquilo, ${p.nombre}. No estabas en la lista del ${p.evento}.`,
    (p) => `${p.nombre}, no te tenía anotado para el ${p.evento}.`,
  ],
  listaVacia: [
    (p) => `Para el ${p.evento} nadie ha confirmado todavía. Escribe "voy" para anotarte.`,
    (p) => `Nadie ha confirmado para el ${p.evento} todavía. Escribe "voy" si vas.`,
    (p) => `Por ahora nadie va al ${p.evento}. Escribe "voy" para anotarte.`,
  ],
  listaLlena: [
    (p) => `Para el ${p.evento} van ${p.total}:\n${p.lineas}`,
    (p) => `Van ${p.total} para el ${p.evento}:\n${p.lineas}`,
    (p) => `Confirmados para el ${p.evento} (${p.total}):\n${p.lineas}`,
  ],
  gracias: [
    () => 'Perfecto, nos vemos en el entreno.',
    () => 'Excelente, nos vemos en el entreno.',
    () => 'De nada, nos vemos en el entreno.',
  ],
  saludo: [
    () => 'Buenas tardes, espero se encuentren bien.',
    () => 'Hola, buenas tardes.',
    () => 'Buenas tardes a todas, espero se encuentren bien.',
  ],
  avisoEntreno: [
    (p) => `Buenas tardes, espero se encuentren bien.\n\nHoy entrenamos: ${p.evento} (${p.hora}).\n\n${p.confirmados}\n\nConfirma con "voy". Escribe "lista" para ver quiénes van.`,
    (p) => `Hola, buenas tardes.\n\nHoy entrenamos: ${p.evento} (${p.hora}).\n\n${p.confirmados}\n\nConfirma con "voy". Escribe "lista" para ver quiénes van.`,
    (p) => `Buenas tardes a todas, espero se encuentren bien.\n\nHoy entrenamos: ${p.evento} (${p.hora}).\n\n${p.confirmados}\n\nConfirma con "voy". Escribe "lista" para ver quiénes van.`,
  ],
  avisoJuego: [
    (p) => `Buenas tardes, espero se encuentren bien.\n\nMañana es el ${p.evento}.\n\n${p.confirmados}\n\nConfirma con "voy". Escribe "lista" para ver quiénes van.`,
    (p) => `Hola, buenas tardes.\n\nMañana es el ${p.evento}.\n\n${p.confirmados}\n\nConfirma con "voy". Escribe "lista" para ver quiénes van.`,
    (p) => `Buenas tardes a todas, espero se encuentren bien.\n\nMañana es el ${p.evento}.\n\n${p.confirmados}\n\nConfirma con "voy". Escribe "lista" para ver quiénes van.`,
  ],
}

function cargar(archivo = ARCHIVO) {
  try {
    const datos = JSON.parse(fs.readFileSync(archivo, 'utf8'))
    return datos && typeof datos === 'object' ? datos : {}
  } catch {
    return {}
  }
}

function guardar(archivo, estado) {
  fs.mkdirSync(path.dirname(archivo), { recursive: true })
  const tmp = `${archivo}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(estado, null, 2) + '\n')
  fs.renameSync(tmp, archivo)
}

// Devuelve la siguiente variante de un tipo para un chat, y guarda cuál
// se usó, así la próxima vez toca otra. La clave es chat + tipo: cada
// chat rota por su cuenta. Si el archivo no existe, empieza en la
// primera variante.
function rotar(tipo, params = {}, clave = 'general', archivo = ARCHIVO) {
  const lista = VARIANTES[tipo]
  if (!lista || lista.length === 0) return ''
  const estado = cargar(archivo)
  const key = `${clave}|${tipo}`
  const ultimo = typeof estado[key] === 'number' ? estado[key] : -1
  const siguiente = (ultimo + 1) % lista.length
  estado[key] = siguiente
  guardar(archivo, estado)
  return lista[siguiente](params)
}

// Cuántas variantes tiene un tipo (para las pruebas).
function cuantas(tipo) {
  return (VARIANTES[tipo] || []).length
}

module.exports = { rotar, cuantas, VARIANTES }
