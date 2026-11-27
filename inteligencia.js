// Motor de respuestas inteligentes en tono de robot — Ronda 10.
// En lugar de contestar siempre la misma cadena fija (y solo una regla),
// este módulo:
// 1. Detecta preguntas sobre qué puede hacer el bot ("qué haces", "en qué
//    me ayudas", "quién eres", "ayuda", "menu") y responde con variantes
//    rotativas ("Soy un bot de WhatsApp y en esto puedo ayudarte...").
// 2. Detecta consultas sobre qué grupo entrena (Grupo 1, 2 o 3) o si un
//    jugador específico entrena hoy.
// 3. Detecta múltiples temas en un mismo mensaje (ej. "¿cuánto cuesta y
//    dónde entrenan?" o "¿qué grupo entrena y a qué hora?") y combina las
//    respuestas en un solo mensaje estructurado.
// 4. Usa tono.rotar para que nunca repita el mismo texto dos veces seguidas.
// 5. Si el mensaje no es una consulta reconocida, devuelve null (no spamea).

const { normalizar, LISTA_CATEGORIAS } = require('./respuestas')
const tono = require('./tono')
const gruposEntreno = require('./grupos-entreno')
const chatCoach = require('./chat-coach')

const CLAVES_CAPACIDADES = [
  'que puedes hacer',
  'que haces',
  'en que me puedes ayudar',
  'en que puedes ayudar',
  'en que ayudas',
  'como funcionas',
  'quien eres',
  'eres un bot',
  'eres robot',
  'para que sirves',
  'menu',
  'ayuda',
  'info',
]

function esPreguntaCapacidades(texto) {
  if (typeof texto !== 'string' || !texto.trim()) return false
  const limpio = normalizar(texto).replace(/[¿?¡!.,]/g, ' ').replace(/\s+/g, ' ').trim()
  if (limpio === 'bot') return true
  return CLAVES_CAPACIDADES.some((c) => limpio.includes(c))
}

const TEMAS = [
  {
    id: 'ubicacion',
    claves: ['donde', 'ubicacion', 'hubicacion', 'lugar', 'cancha', 'direccion'],
    responder: (chatId, archV) => tono.rotar('faqUbicacion', {}, chatId, archV),
  },
  {
    id: 'llevar',
    claves: ['llevar', 'llevo', 'traer', 'traigo'],
    responder: (chatId, archV) => tono.rotar('faqLlevar', {}, chatId, archV),
  },
  {
    id: 'categorias',
    claves: ['categoria', 'chupon', 'benjamin', 'infantil', 'u-13', 'u-15', 'u-17', 'u-19', 'u13', 'u15', 'u17', 'u19', 'sub-21', 'sub-22', 'sub 21', 'sub 22', 'libre'],
    responder: () => LISTA_CATEGORIAS,
  },
  {
    id: 'horario',
    claves: ['horario', 'orario', 'a que hora', 'que hora'],
    clavesRespaldo: ['entrenamiento', 'entrenan', 'cuando'],
    responder: (chatId, archV) => tono.rotar('faqHorario', {}, chatId, archV),
  },
  {
    id: 'inscripcion',
    claves: ['inscrib', 'entrar al equipo', 'quiero entrar', 'me quiero unir', 'quiero unirme', 'como entro'],
    responder: (chatId, archV) => tono.rotar('faqInscripcion', {}, chatId, archV),
  },
  {
    id: 'costos',
    claves: ['costo', 'precio', 'cuanto', 'mensualidad', 'semana', 'clase', 'pagar', 'pago', 'cuesta', 'tarifa'],
    responder: (chatId, archV) => tono.rotar('faqCostos', {}, chatId, archV),
  },
  {
    id: 'juegos',
    claves: ['juego', 'partido', 'domingo'],
    responder: (chatId, archV) => tono.rotar('faqJuegos', {}, chatId, archV),
  },
  {
    id: 'coach',
    claves: ['coach', 'entrenador', 'profe'],
    responder: (chatId, archV) => tono.rotar('faqCoach', {}, chatId, archV),
  },
]

function responderInteligente(texto, opciones = {}) {
  if (typeof texto !== 'string' || !texto.trim()) return null
  const chatId = opciones.chatId || 'general'
  const archV = opciones.archivoVariantes
  const archGE = opciones.archivoGruposEntreno
  const archPanel = opciones.archivoPanel
  const limpio = normalizar(texto)

  const partes = []
  const temasEncontrados = new Set()

  // 1. Consulta sobre qué grupo entrena (Grupo 1, 2 o 3) o si un jugador entrena.
  const respGrupo = gruposEntreno.responderPreguntaGrupo(texto, archGE, chatId, archV)
  if (respGrupo) {
    partes.push(respGrupo)
    temasEncontrados.add('grupoEntreno')
  }

  // 1b. Consulta sobre avisos o notas recientes del coach.
  if (/\b(avisos|aviso|novedades|noticias|notas|que dijo el coach|que aviso)\b/.test(limpio)) {
    const notas = chatCoach.resumenNotas(archPanel)
    if (notas) {
      partes.push(notas)
      temasEncontrados.add('notasCoach')
    }
  }

  // 2. Temas específicos (pueden combinarse varios en un mismo mensaje).
  for (const tema of TEMAS) {
    if (tema.claves.some((c) => limpio.includes(c))) {
      if (tema.id === 'costos' && temasEncontrados.has('inscripcion')) continue
      if (tema.id === 'coach' && temasEncontrados.has('notasCoach')) continue
      temasEncontrados.add(tema.id)
      partes.push(tema.responder(chatId, archV))
    }
  }

  // 3. Claves de respaldo de horario ("entrenamiento", "entrenan", "cuando")
  if (partes.length === 0) {
    const temaHorario = TEMAS.find((t) => t.id === 'horario')
    if (temaHorario.clavesRespaldo.some((c) => limpio.includes(c))) {
      temasEncontrados.add('horario')
      partes.push(temaHorario.responder(chatId, archV))
    }
  }

  if (partes.length > 0) {
    return partes.join('\n\n')
  }

  // 4. Preguntas sobre qué hace el bot / ayuda / menú.
  if (esPreguntaCapacidades(texto)) {
    return tono.rotar('saludo', {}, chatId, archV)
  }

  return null
}

module.exports = { esPreguntaCapacidades, responderInteligente }
