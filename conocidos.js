// Conocidos — Ronda 8b (25/11, pedido de Mich).
// "Este número ya me mandó mensaje": el bot recuerda cada número que
// le escribió, en data/conocidos.json (nunca se sube al repo: tiene
// teléfonos). Se marca CUALQUIER mensaje de un usuario, tenga texto o
// no, lo entienda el bot o no, y aunque el bot esté en pausa o apagado:
// si escribió, ya lo conoce.
// A un número que ya escribió, JAMÁS se le vuelve a mandar el mensaje
// inicial, el menú completo, la bienvenida ni el resumen de asistencia:
// solo una respuesta breve y con contexto (un acuse cálido, solo la
// respuesta a su pregunta, o un saludo corto). La decisión vive en
// enLugarDeMenu: si el bot iba a soltarle el menú a alguien conocido,
// mejor un saludo corto que rota. Esto vale en el grupo (modo
// solo-grupo activo) y en privado cuando se reactive.

const fs = require('fs')
const path = require('path')
const { MENU } = require('./respuestas')
const tono = require('./tono')

const ARCHIVO = process.env.CONOCIDOS_ARCHIVO || path.join(__dirname, 'data', 'conocidos.json')

function cargar(archivo = ARCHIVO) {
  try {
    const datos = JSON.parse(fs.readFileSync(archivo, 'utf8'))
    return Array.isArray(datos) ? datos : []
  } catch {
    return []
  }
}

// Escritura atómica: se escribe un temporal y se renombra, igual que en
// pausa.js, asistencia.js y saludo.js, para no dejar el archivo a medias.
function guardar(archivo, lista) {
  fs.mkdirSync(path.dirname(archivo), { recursive: true })
  const tmp = `${archivo}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(lista, null, 2) + '\n')
  fs.renameSync(tmp, archivo)
}

// ¿Este número ya le escribió al bot antes?
function yaConocido(remitente, archivo = ARCHIVO) {
  if (!remitente) return false
  return cargar(archivo).includes(remitente)
}

// Guarda que este número ya escribió. Devuelve true solo la primera vez.
function marcarConocido(remitente, archivo = ARCHIVO) {
  if (!remitente) return false
  const lista = cargar(archivo)
  if (lista.includes(remitente)) return false
  lista.push(remitente)
  guardar(archivo, lista)
  return true
}

// Si el bot iba a responder con el menú completo y este número ya
// escribió antes, responde solo un saludo corto (que rota). Si no lo
// conoce o la respuesta no es el menú, la deja como está: un "menu"
// explícito de alguien nuevo sí muestra el menú, y una pregunta
// concreta se responde con esa respuesta, no con un saludo.
function enLugarDeMenu(respuesta, yaLoConozco, chatId, archivoVariantes) {
  if (respuesta !== MENU || !yaLoConozco) return respuesta
  return tono.rotar('saludoConocido', {}, chatId, archivoVariantes)
}

// Todos los números que ya escribieron (para armar la lista del equipo
// cuando no se puede leer el grupo).
function listar(archivo = ARCHIVO) {
  return cargar(archivo)
}

module.exports = { yaConocido, marcarConocido, enLugarDeMenu, listar }
