// Chat del coach (panel de información natural) — Ronda 11 / Ronda 12.
// El coach designa un chat propio con "!panel" donde escribe normal,
// sin necesidad de comandos con "!":
// - "grupo 1 no entrena, solo juega los domingos"
// - "hoy entrena el grupo 2"
// - "grupo 1: Juan, Ana, Pedro"
// - "avisar: el domingo llevar uniforme blanco" (guarda y publica al grupo)
// - "como vamos" / "hoy" / "lista" (resumen ejecutivo del día)
// - "solo lista" / "modo normal" / "activar" / "apagar"
// - Cualquier otro aviso general para el equipo.
// Los datos viven en data/chat-coach.json (nunca se sube al repo).

const fs = require('fs')
const path = require('path')
const estado = require('./estado')
const pausa = require('./pausa')
const asistencia = require('./asistencia')
const gruposEntreno = require('./grupos-entreno')
const { normalizar } = require('./respuestas')

const ARCHIVO = process.env.CHAT_COACH_ARCHIVO || path.join(__dirname, 'data', 'chat-coach.json')
const MAX_NOTAS = 10

function cargar(archivo = ARCHIVO) {
  try {
    const d = JSON.parse(fs.readFileSync(archivo, 'utf8'))
    if (!d || typeof d !== 'object') return { panelChatId: null, notas: [] }
    return {
      panelChatId: typeof d.panelChatId === 'string' && d.panelChatId ? d.panelChatId : null,
      notas: Array.isArray(d.notas) ? d.notas : [],
    }
  } catch {
    return { panelChatId: null, notas: [] }
  }
}

function guardar(datos, archivo = ARCHIVO) {
  fs.mkdirSync(path.dirname(archivo), { recursive: true })
  const tmp = `${archivo}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(datos, null, 2) + '\n')
  fs.renameSync(tmp, archivo)
  return datos
}

function guardarPanel(chatId, archivo = ARCHIVO) {
  if (typeof chatId !== 'string' || !chatId.trim()) return null
  const datos = cargar(archivo)
  datos.panelChatId = chatId.trim()
  guardar(datos, archivo)
  return datos.panelChatId
}

function obtenerPanel(archivo = ARCHIVO) {
  return cargar(archivo).panelChatId
}

function esPanel(chatId, archivo = ARCHIVO) {
  if (!chatId) return false
  const panel = obtenerPanel(archivo)
  return Boolean(panel && panel === chatId)
}

function agregarNota(texto, archivo = ARCHIVO, ahora = new Date()) {
  if (typeof texto !== 'string' || !texto.trim()) return null
  const datos = cargar(archivo)
  const nota = { texto: texto.trim(), fechaISO: ahora.toISOString() }
  datos.notas.push(nota)
  if (datos.notas.length > MAX_NOTAS) {
    datos.notas = datos.notas.slice(-MAX_NOTAS)
  }
  guardar(datos, archivo)
  return nota
}

function obtenerNotas(archivo = ARCHIVO) {
  return cargar(archivo).notas
}

function limpiarNotas(archivo = ARCHIVO) {
  const datos = cargar(archivo)
  datos.notas = []
  guardar(datos, archivo)
  return true
}

function resumenNotas(archivo = ARCHIVO) {
  const notas = obtenerNotas(archivo)
  if (notas.length === 0) return null
  const ultimas = notas.slice(-5).map((n) => `• ${n.texto}`).join('\n')
  return `Información reciente del coach:\n${ultimas}`
}

// Resumen ejecutivo del día para el coach (!hoy o "como vamos" en el panel).
function resumenHoy(opciones = {}) {
  const ahora = opciones.ahora || new Date()
  const m = estado.modo(opciones.archivoEstado, opciones.archivoPausa)
  const etiqueta = m === 'pausa' ? 'en pausa' : m
  const soloListaTxt = estado.estaSoloLista(opciones.archivoEstado) ? ' | modo solo lista' : ''
  const grupoTxt = gruposEntreno.resumenCortoActivo(opciones.archivoGruposEntreno)
    || 'Grupo de hoy: todavía no has elegido (!1, !2 o !3).'
  const lista = asistencia.listaCompleta(ahora, opciones.archivoAsistencia)
  const listaTxt = (lista.total === 0 && lista.totalNoVan === 0 && lista.totalNoSaben === 0)
    ? `Asistencia para el ${lista.evento.nombre}: todavía no responde nadie.`
    : asistencia.formatearListaCompleta(lista, lista.evento.nombre)
  const notasTxt = resumenNotas(opciones.archivoPanel)
  const partes = [
    `Resumen de hoy — bot ${etiqueta}${soloListaTxt}.`,
    grupoTxt,
    listaTxt,
  ]
  if (notasTxt) partes.push(notasTxt)
  return partes.join('\n\n')
}

// Detecta si el coach quiere publicar un aviso directo al grupo del equipo:
// "avisar: ...", "publicar: ...", "mandar al grupo: ...", "avisar al grupo: ..."
function extraerPublicacion(texto) {
  if (typeof texto !== 'string') return null
  const m = texto.trim().match(/^(?:avisar(?:\s+al\s+grupo)?|publicar(?:\s+en\s+el\s+grupo)?|mandar\s+al\s+grupo|di\s+en\s+el\s+grupo)\s*:\s*([\s\S]+)$/i)
  if (!m || !m[1].trim()) return null
  return m[1].trim()
}

// Procesa un mensaje natural del coach en su chat de panel y devuelve
// { respuesta, publicarAlGrupo } (publicarAlGrupo es null si no debe enviarse al grupo).
function procesarMensajeCoachConAccion(texto, opciones = {}) {
  if (typeof texto !== 'string' || !texto.trim()) return { respuesta: null, publicarAlGrupo: null }
  const archPanel = opciones.archivoPanel || ARCHIVO
  const archGE = opciones.archivoGruposEntreno
  const archEstado = opciones.archivoEstado
  const archPausa = opciones.archivoPausa
  const ahora = opciones.ahora || new Date()
  const limpio = normalizar(texto).replace(/[¿?¡!.]/g, ' ').replace(/\s+/g, ' ').trim()

  // 0. Publicar aviso directo al grupo del equipo ("avisar: ...")
  const textoPublicar = extraerPublicacion(texto)
  if (textoPublicar) {
    agregarNota(textoPublicar, archPanel, ahora)
    return {
      respuesta: `Listo, coach, ya guardé el aviso y lo publiqué en el grupo del equipo:\n"${textoPublicar}"`,
      publicarAlGrupo: `Hola, aviso del bot de WhatsApp de parte del coach:\n\n${textoPublicar}`,
    }
  }

  // 1. Controles rápidos sin "!"
  if (/^(activar|prender|encender|on)$/.test(limpio)) {
    estado.ponerApagado(false, archEstado)
    pausa.ponerPausa(false, archPausa)
    return { respuesta: 'Listo, coach, ya activé el bot. Ahora sí responderé en el grupo.', publicarAlGrupo: null }
  }
  if (/^(apagar|desactivar|off)$/.test(limpio)) {
    estado.ponerApagado(true, archEstado)
    return { respuesta: 'Listo, coach, ya apagué el bot. No responderé hasta que me vuelvas a activar.', publicarAlGrupo: null }
  }
  if (/^(solo\s+lista|modo\s+lista|unicamente\s+lista|solo\s+pasar\s+lista)$/.test(limpio)) {
    estado.ponerSoloLista(true, archEstado)
    return { respuesta: 'Listo, coach, quedé en modo solo lista. En el grupo únicamente pasaré lista de "voy", "no voy" y "no sé" (y responderé qué grupo entrena).', publicarAlGrupo: null }
  }
  if (/^(modo\s+normal|responder\s+todo|normal)$/.test(limpio)) {
    estado.ponerSoloLista(false, archEstado)
    return { respuesta: 'Listo, coach, regresé al modo normal (asistencia y preguntas frecuentes).', publicarAlGrupo: null }
  }
  if (/^(borrar\s+notas|limpiar\s+notas|quitar\s+notas)$/.test(limpio)) {
    limpiarNotas(archPanel)
    return { respuesta: 'Listo, coach, borré las notas anteriores.', publicarAlGrupo: null }
  }
  if (/^(hoy|como\s+vamos|resumen|lista|quien\s+va|quienes\s+van)$/.test(limpio)) {
    return { respuesta: resumenHoy(opciones), publicarAlGrupo: null }
  }

  // 2. Instrucciones sobre Grupo 1, 2 o 3
  const mGrupo = limpio.match(/\b(?:grupo\s*|g)([123])\b/)
  if (mGrupo) {
    const num = Number(mGrupo[1])

    const noEntrena = /\bno\s+entrena\b|\bno\s+entrenan\b|\bdescansa\b|\bsolo\s+juega\b|\bsolo\s+juegan\b/.test(limpio)
    if (noEntrena) {
      const nota = texto.trim().replace(/^.*?\b(?:grupo\s*|g)[123]\b[\s:,-]*/i, '').trim() || 'no entrena'
      gruposEntreno.actualizarInfoGrupo(num, { entrena: false, nota }, archGE)
      return {
        respuesta: `Listo, coach. Anoté que el Grupo ${num} ${nota}. Si alguien pregunta en el grupo, les paso esa información.`,
        publicarAlGrupo: null,
      }
    }

    const mLista = texto.trim().match(/\b(?:grupo\s*|g)[123]\s*:\s*(.+)$/i)
    if (mLista && !/\b(entrena|juega|solo|lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/.test(normalizar(mLista[1]))) {
      const res = gruposEntreno.definirIntegrantes(num, mLista[1], archGE)
      return {
        respuesta: `Listo, coach, ya guardé los integrantes del Grupo ${num}: ${res.integrantes.join(', ')}.`,
        publicarAlGrupo: null,
      }
    }

    const notaExtra = texto.trim().replace(/^.*?\b(?:grupo\s*|g)[123]\b[\s:,-]*/i, '').trim()
    gruposEntreno.activarGrupo(num, archGE)
    if (notaExtra && !/^(entrena|entrenan|hoy|activo|si)$/i.test(normalizar(notaExtra))) {
      gruposEntreno.actualizarInfoGrupo(num, { entrena: true, nota: notaExtra }, archGE)
      return {
        respuesta: `Listo, coach. Activé el Grupo ${num} y guardé la nota: "${notaExtra}".`,
        publicarAlGrupo: null,
      }
    }
    const g = gruposEntreno.obtenerGrupo(num, archGE)
    const extraJug = g.integrantes.length ? ` Integrantes: ${g.integrantes.join(', ')}.` : ''
    return {
      respuesta: `Listo, coach. Activé el Grupo ${num} como el único grupo que entrena.${extraJug}`,
      publicarAlGrupo: null,
    }
  }

  // 3. Cualquier otra información general del coach -> se guarda como nota
  agregarNota(texto, archPanel, ahora)
  return {
    respuesta: 'Anotado, coach. Ya guardé esa información para compartirla cuando pregunten en el grupo (si quieres mandarlo directo al grupo, escribe "avisar: tu mensaje").',
    publicarAlGrupo: null,
  }
}

// Compatibilidad directa: devuelve solo el texto de respuesta al coach.
function procesarMensajeCoach(texto, opciones = {}) {
  return procesarMensajeCoachConAccion(texto, opciones).respuesta
}

module.exports = {
  cargar,
  guardar,
  guardarPanel,
  obtenerPanel,
  esPanel,
  agregarNota,
  obtenerNotas,
  limpiarNotas,
  resumenNotas,
  resumenHoy,
  extraerPublicacion,
  procesarMensajeCoach,
  procesarMensajeCoachConAccion,
}
