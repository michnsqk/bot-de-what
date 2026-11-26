// Tono del coach y rotación de variantes — Ronda 8 (25/11), afinado en
// la Ronda 8b (25/11, pedido de Mich).
// El coach Stephen Mercado llenó la plantilla plantilla-tono-coach-v2:
// saluda "Hola, buenas tardes, espero se encuentren bien", acusa con
// "Perfecto" / "Excelente", mensajes cortos y al grano (1-2 renglones),
// CERO emojis, jamás tono formal ("Estimado socio").
// Su queja era que el bot sonaba robótico: siempre el mismo texto
// enlatado. Por eso cada mensaje recurrente tiene 3+ variantes y el
// bot rota entre ellas: el mismo chat nunca recibe el texto idéntico
// dos veces seguidas. La última variante usada por chat y tipo se
// guarda en data/variantes.json (nunca se sube al repo).
// Ronda 8b: las variantes ya no son acuses secos de sistema ("Perfecto,
// ya te anoté"), sino frases cálidas de persona por WhatsApp, con
// contexto ("Perfecto, ya te tenía anotado, nos vemos ahí"). Siguen
// siendo cortas (1-2 renglones), con el vocabulario del coach y sin
// emojis; y todas las variantes de un tipo dicen lo mismo en fondo
// (mismos datos: nombres, horas, totales), solo cambia la forma.

const fs = require('fs')
const path = require('path')

const ARCHIVO = process.env.VARIANTES_ARCHIVO || path.join(__dirname, 'data', 'variantes.json')

// Cada variante es una función que recibe los datos del mensaje y
// devuelve el texto. Todas las variantes de un tipo dicen lo mismo en
// fondo (mismos datos: nombres, horas, totales), solo cambia la forma:
// así ninguna respuesta pierde información al rotar.
const VARIANTES = {
  voyNuevo: [
    (p) => `Perfecto, ${p.nombre}. Ya te anoté para el ${p.evento}, nos vemos ahí. Van ${p.total}.`,
    (p) => `Excelente, ${p.nombre}. Te anoté para el ${p.evento}, qué bueno que vas. Van ${p.total}.`,
    (p) => `Listo, ${p.nombre}. Ya quedaste anotado para el ${p.evento}, ahí nos vemos. Van ${p.total}.`,
  ],
  voyYa: [
    (p) => `Perfecto, ${p.nombre}. Ya te tenía anotado para el ${p.evento}, nos vemos ahí.`,
    (p) => `Excelente, ${p.nombre}. Ya estabas en la lista del ${p.evento}, no te preocupes.`,
    (p) => `Tranquilo, ${p.nombre}. Ya te tenía anotado para el ${p.evento}, ahí nos vemos.`,
  ],
  noVoy: [
    (p) => `Perfecto, ${p.nombre}. Ya te quité de la lista del ${p.evento}, no pasa nada.`,
    (p) => `Excelente, ${p.nombre}. Ya te saqué del ${p.evento}, nos vemos en el siguiente.`,
    (p) => `Listo, ${p.nombre}. Ya no vas en el ${p.evento}, gracias por avisar.`,
  ],
  noEstaba: [
    (p) => `Tranquilo, ${p.nombre}. No estabas anotado para el ${p.evento}, no pasa nada.`,
    (p) => `No te tenía anotado para el ${p.evento}, ${p.nombre}. Si vas, escríbeme "voy" y te anoto.`,
    (p) => `${p.nombre}, no estabas en la lista del ${p.evento}. Avísame si quieres que te anote.`,
  ],
  listaVacia: [
    (p) => `Para el ${p.evento} todavía nadie confirma. Si vas, escríbeme "voy" y te anoto.`,
    (p) => `Nadie ha confirmado para el ${p.evento} todavía. ¿Vas? Escríbeme "voy".`,
    (p) => `Por ahora nadie va al ${p.evento}. Si te animas, escríbeme "voy".`,
  ],
  listaLlena: [
    (p) => `Claro, para el ${p.evento} van ${p.total}:\n${p.lineas}`,
    (p) => `Van ${p.total} para el ${p.evento}:\n${p.lineas}`,
    (p) => `Confirmados para el ${p.evento} (${p.total}):\n${p.lineas}`,
  ],
  gracias: [
    () => 'Perfecto, nos vemos en el entreno.',
    () => 'Excelente, nos vemos en el entreno, ahí te veo.',
    () => 'De nada, nos vemos en el entreno.',
  ],
  saludo: [
    () => 'Buenas tardes, ¿cómo están? Espero se encuentren bien.',
    () => 'Hola, buenas tardes. ¿Qué tal?',
    () => 'Buenas tardes a todas, espero se encuentren bien.',
  ],
  avisoEntreno: [
    (p) => `Buenas tardes, espero se encuentren bien.\n\nHoy entrenamos: ${p.evento} (${p.hora}).\n\n${p.confirmados}\n\nSi van, confírmenme con "voy". Para ver quiénes van, escriban "lista".`,
    (p) => `Hola, buenas tardes.\n\nHoy entrenamos: ${p.evento} (${p.hora}).\n\n${p.confirmados}\n\n¿Van? Confírmenme con "voy". "lista" para ver quiénes van.`,
    (p) => `Buenas tardes a todas, espero se encuentren bien.\n\nHoy entrenamos: ${p.evento} (${p.hora}).\n\n${p.confirmados}\n\nMe avisan con "voy" si van. "lista" para ver quiénes van.`,
  ],
  avisoJuego: [
    (p) => `Buenas tardes, espero se encuentren bien.\n\nMañana es el ${p.evento}.\n\n${p.confirmados}\n\nSi van, confírmenme con "voy". Para ver quiénes van, escriban "lista".`,
    (p) => `Hola, buenas tardes.\n\nMañana es el ${p.evento}.\n\n${p.confirmados}\n\n¿Van? Confírmenme con "voy". "lista" para ver quiénes van.`,
    (p) => `Buenas tardes a todas, espero se encuentren bien.\n\nMañana es el ${p.evento}.\n\n${p.confirmados}\n\nMe avisan con "voy" si van. "lista" para ver quiénes van.`,
  ],
  // Ronda 9 — !cierre: la lista final del evento, con el conteo.
  cierre: [
    (p) => `Perfecto, para el ${p.evento} van ${p.total}:\n${p.lineas}`,
    (p) => `Excelente, así quedó la lista del ${p.evento} (${p.total}):\n${p.lineas}`,
    (p) => `Listo, para el ${p.evento} van ${p.total} confirmados:\n${p.lineas}`,
  ],
  // Ronda 9 — el evento se canceló: "voy" ya no anota.
  eventoCancelado: [
    (p) => `Tranquilo, ${p.nombre}. El ${p.evento} se canceló, no pasa nada. Nos vemos en el siguiente.`,
    (p) => `Perfecto, ${p.nombre}. El ${p.evento} se canceló, gracias por avisar. Nos vemos en el siguiente.`,
    (p) => `${p.nombre}, el ${p.evento} ya no va, se canceló. Nos vemos en el siguiente.`,
  ],
  // Ronda 9 — recordatorio de mensualidad ($500): día 1 y día 15.
  avisoMensualidad: [
    (p) => `Buenas tardes, espero se encuentren bien.\n\nLes recuerdo que la mensualidad de ${p.mes} es de $500. Con gusto me la pueden pasar en el entreno.\n\nGracias.`,
    (p) => `Hola, buenas tardes.\n\nLes recuerdo la mensualidad de ${p.mes}: $500. Me la pueden pasar en el entreno, con gusto.\n\nGracias.`,
    (p) => `Buenas tardes a todas, espero se encuentren bien.\n\nLa mensualidad de ${p.mes} es de $500. Quien pueda, me la pasa en el entreno.\n\nGracias.`,
  ],
  avisoMensualidad15: [
    (p) => `Buenas tardes, espero se encuentren bien.\n\nLes recuerdo con cariño que todavía falta la mensualidad de ${p.mes} ($500) para algunos. Cuando puedan, me la pasan en el entreno.\n\nGracias.`,
    (p) => `Hola, buenas tardes.\n\nUn recordatorio suave: la mensualidad de ${p.mes} es de $500 y todavía faltan algunos. Me la pueden pasar en el entreno, con gusto.\n\nGracias.`,
    (p) => `Buenas tardes a todas, espero se encuentren bien.\n\nLes recuerdo que la mensualidad de ${p.mes} ($500) sigue pendiente para algunos. Cuando puedan, me la pasan en el entreno.\n\nGracias.`,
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
