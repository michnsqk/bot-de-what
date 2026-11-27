// Grupos de entrenamiento (1, 2 y 3) — Ronda 10 / Ronda 11.
// Solo entrena un grupo por sesión: el coach indica con !1, !2 o !3
// (o !grupo 1 / !grupo 2 / !grupo 3) qué grupo entrena, y el bot anuncia
// quién entrena. También guarda notas por grupo que el coach escribe en
// su chat (ej. "grupo 1 no entrena, solo juega los domingos").
// Los datos viven en data/grupos-entreno.json (nunca se sube al repo).

const fs = require('fs')
const path = require('path')
const tono = require('./tono')
const { normalizar } = require('./respuestas')

const ARCHIVO = process.env.GRUPOS_ENTRENO_ARCHIVO || path.join(__dirname, 'data', 'grupos-entreno.json')
const GRUPOS_VALIDOS = [1, 2, 3]

function estructuraVacia() {
  return {
    activo: null,
    grupos: {
      1: { nombre: 'Grupo 1', integrantes: [], entrena: true, nota: null },
      2: { nombre: 'Grupo 2', integrantes: [], entrena: true, nota: null },
      3: { nombre: 'Grupo 3', integrantes: [], entrena: true, nota: null },
    },
  }
}

function esNumeroValido(n) {
  const num = Number(n)
  return Number.isInteger(num) && GRUPOS_VALIDOS.includes(num)
}

function cargar(archivo = ARCHIVO) {
  try {
    const d = JSON.parse(fs.readFileSync(archivo, 'utf8'))
    const base = estructuraVacia()
    if (!d || typeof d !== 'object') return base
    base.activo = esNumeroValido(d.activo) ? Number(d.activo) : null
    if (d.grupos && typeof d.grupos === 'object') {
      for (const n of GRUPOS_VALIDOS) {
        const g = d.grupos[String(n)] || d.grupos[n]
        if (g && typeof g === 'object') {
          if (Array.isArray(g.integrantes)) {
            base.grupos[n].integrantes = g.integrantes.filter((x) => typeof x === 'string' && x.trim())
          }
          if (typeof g.entrena === 'boolean') base.grupos[n].entrena = g.entrena
          if (typeof g.nota === 'string' && g.nota.trim()) base.grupos[n].nota = g.nota.trim()
        }
      }
    }
    return base
  } catch {
    return estructuraVacia()
  }
}

function guardar(datos, archivo = ARCHIVO) {
  fs.mkdirSync(path.dirname(archivo), { recursive: true })
  const tmp = `${archivo}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(datos, null, 2) + '\n')
  fs.renameSync(tmp, archivo)
  return datos
}

function parsearNombres(texto) {
  if (typeof texto !== 'string') return []
  return texto
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

function claveNombre(nombre) {
  return normalizar(String(nombre || '')).replace(/\s+/g, ' ').trim()
}

// Activa el grupo 1, 2 o 3 como el único grupo que entrena.
function activarGrupo(numero, archivo = ARCHIVO) {
  if (!esNumeroValido(numero)) return null
  const num = Number(numero)
  const datos = cargar(archivo)
  datos.activo = num
  datos.grupos[num].entrena = true
  guardar(datos, archivo)
  const g = datos.grupos[num]
  return { numero: num, nombre: g.nombre, integrantes: [...g.integrantes], entrena: g.entrena, nota: g.nota }
}

// Actualiza información de un grupo (por ejemplo, desde el chat del coach:
// "grupo 1 no entrena, solo juega los domingos").
function actualizarInfoGrupo(numero, { entrena, nota } = {}, archivo = ARCHIVO) {
  if (!esNumeroValido(numero)) return null
  const num = Number(numero)
  const datos = cargar(archivo)
  const g = datos.grupos[num]
  if (typeof entrena === 'boolean') {
    g.entrena = entrena
    if (entrena === false && datos.activo === num) {
      datos.activo = null
    }
  }
  if (nota !== undefined) {
    g.nota = typeof nota === 'string' && nota.trim() ? nota.trim() : null
  }
  guardar(datos, archivo)
  return { numero: num, nombre: g.nombre, integrantes: [...g.integrantes], entrena: g.entrena, nota: g.nota }
}

function grupoActivo(archivo = ARCHIVO) {
  const datos = cargar(archivo)
  if (!esNumeroValido(datos.activo)) return null
  const num = datos.activo
  const g = datos.grupos[num]
  return { numero: num, nombre: g.nombre, integrantes: [...g.integrantes], entrena: g.entrena, nota: g.nota }
}

function obtenerGrupo(numero, archivo = ARCHIVO) {
  if (!esNumeroValido(numero)) return null
  const num = Number(numero)
  const datos = cargar(archivo)
  const g = datos.grupos[num]
  return { numero: num, nombre: g.nombre, integrantes: [...g.integrantes], entrena: g.entrena, nota: g.nota }
}

function obtenerTodos(archivo = ARCHIVO) {
  return cargar(archivo)
}

function definirIntegrantes(numero, textoLista, archivo = ARCHIVO) {
  if (!esNumeroValido(numero)) return null
  const num = Number(numero)
  const datos = cargar(archivo)
  const vistos = new Set()
  const lista = []
  for (const n of parsearNombres(textoLista)) {
    const c = claveNombre(n)
    if (!c || vistos.has(c)) continue
    vistos.add(c)
    lista.push(n)
  }
  datos.grupos[num].integrantes = lista
  guardar(datos, archivo)
  const g = datos.grupos[num]
  return { numero: num, nombre: g.nombre, integrantes: [...lista], entrena: g.entrena, nota: g.nota }
}

function agregarIntegrantes(numero, textoLista, archivo = ARCHIVO) {
  if (!esNumeroValido(numero)) return null
  const num = Number(numero)
  const datos = cargar(archivo)
  const actuales = datos.grupos[num].integrantes
  const vistos = new Set(actuales.map(claveNombre))
  const agregados = []
  for (const n of parsearNombres(textoLista)) {
    const c = claveNombre(n)
    if (!c || vistos.has(c)) continue
    vistos.add(c)
    actuales.push(n)
    agregados.push(n)
  }
  guardar(datos, archivo)
  return { numero: num, nombre: datos.grupos[num].nombre, integrantes: [...actuales], agregados }
}

function quitarIntegrante(numero, nombre, archivo = ARCHIVO) {
  if (!esNumeroValido(numero)) return null
  const num = Number(numero)
  const objetivo = claveNombre(nombre)
  if (!objetivo) return { numero: num, quitado: false, integrantes: obtenerGrupo(num, archivo).integrantes }
  const datos = cargar(archivo)
  const antes = datos.grupos[num].integrantes
  const despues = antes.filter((n) => claveNombre(n) !== objetivo)
  const quitado = despues.length !== antes.length
  if (quitado) {
    datos.grupos[num].integrantes = despues
    guardar(datos, archivo)
  }
  return { numero: num, quitado, integrantes: [...despues] }
}

function buscarJugador(nombre, archivo = ARCHIVO) {
  const objetivo = claveNombre(nombre)
  if (!objetivo) return null
  const datos = cargar(archivo)
  for (const num of GRUPOS_VALIDOS) {
    for (const integrante of datos.grupos[num].integrantes) {
      if (claveNombre(integrante) === objetivo) {
        return { numero: num, nombre: integrante }
      }
    }
  }
  return null
}

function textoIntegrantes(numero, integrantes = []) {
  if (integrantes.length === 0) {
    return `Aún no hay jugadores anotados en el Grupo ${numero} (el coach puede agregarlos con "!${numero} Juan, Ana").`
  }
  return `Jugadores del Grupo ${numero} (${integrantes.length}): ${integrantes.join(', ')}.`
}

function mensajeGrupoActivo(numero, integrantes = [], chatId = 'general', archivoVariantes) {
  return tono.rotar('grupoEntrenoActivo', {
    numero,
    integrantesTxt: textoIntegrantes(numero, integrantes),
  }, chatId, archivoVariantes)
}

function mensajeQuienEntrena(archivo = ARCHIVO, chatId = 'general', archivoVariantes) {
  const activo = grupoActivo(archivo)
  if (!activo) {
    const datos = cargar(archivo)
    const notas = GRUPOS_VALIDOS
      .map((n) => (datos.grupos[n].nota ? `• Grupo ${n}: ${datos.grupos[n].nota}` : null))
      .filter(Boolean)
    if (notas.length > 0) {
      return `El coach aún no activa qué grupo entrena hoy, pero dejó esta información:\n\n${notas.join('\n')}`
    }
    return 'El coach todavía no ha avisado qué grupo entrena hoy (Grupo 1, 2 o 3). Solo entrena un grupo por sesión.'
  }
  return tono.rotar('quienEntrena', {
    numero: activo.numero,
    integrantesTxt: textoIntegrantes(activo.numero, activo.integrantes),
  }, chatId, archivoVariantes)
}

function resumenCortoActivo(archivo = ARCHIVO) {
  const activo = grupoActivo(archivo)
  if (!activo) return null
  if (activo.integrantes.length === 0) {
    return `Hoy entrena el Grupo ${activo.numero} (solo entrena este grupo).`
  }
  return `Hoy entrena el Grupo ${activo.numero} (solo entrena este grupo): ${activo.integrantes.join(', ')}.`
}

function mensajeResumenGrupos(archivo = ARCHIVO) {
  const datos = cargar(archivo)
  const lineas = GRUPOS_VALIDOS.map((num) => {
    const g = datos.grupos[num]
    const marca = datos.activo === num ? ' [ACTIVO - ENTRENA]' : (!g.entrena ? ' [NO ENTRENA]' : '')
    const lista = g.integrantes.length ? g.integrantes.join(', ') : 'sin jugadores anotados'
    const nota = g.nota ? ` — Nota: ${g.nota}` : ''
    return `• Grupo ${num}${marca}: ${lista}${nota}`
  })
  const pie = datos.activo
    ? `Actualmente solo entrena el Grupo ${datos.activo}.`
    : 'Aún no hay grupo activo. Solo escribe !1, !2 o !3 para indicar quién entrena.'
  return `Así están los 3 grupos de entrenamiento:\n\n${lineas.join('\n')}\n\n${pie}`
}

function responderPreguntaGrupo(texto, archivo = ARCHIVO, chatId = 'general', archivoVariantes) {
  if (typeof texto !== 'string' || !texto.trim()) return null
  const limpio = normalizar(texto)
  const hablaDeEntreno = /\b(entrena|entrenan|entrenamiento|entreno|grupo|toca|juega|juegan)\b/.test(limpio)
  if (!hablaDeEntreno) return null

  const preguntaGrupoNum = limpio.match(/\bgrupo\s*([123])\b/)
  const preguntaQuien = /\b(quien|quienes|que grupo|cual grupo|a quien|quien entrena|quienes entrenan|que grupo entrena|me toca)\b/.test(limpio)
    || /\bentrenan\s+hoy\b/.test(limpio)
    || /\bhoy\s+entrena\b/.test(limpio)

  // 1. Si preguntan por un grupo específico ("¿entrena el grupo 1?", "qué pasa con el grupo 2?")
  if (preguntaGrupoNum) {
    const numPedido = Number(preguntaGrupoNum[1])
    const datos = cargar(archivo)
    const gPedido = datos.grupos[numPedido]
    if (!gPedido.entrena && gPedido.nota) {
      return `No, el coach avisó sobre el Grupo ${numPedido}: ${gPedido.nota}.`
    }
    const activo = grupoActivo(archivo)
    if (!activo) {
      if (gPedido.nota) return `Sobre el Grupo ${numPedido}, el coach dejó esta nota: ${gPedido.nota}.`
      return `El coach todavía no ha avisado qué grupo entrena hoy (Grupo 1, 2 o 3).`
    }
    if (activo.numero === numPedido) {
      const extra = gPedido.nota ? `\nNota del coach: ${gPedido.nota}.` : ''
      return `Sí, hoy le toca entrenar al Grupo ${numPedido} (solo entrena este grupo).${extra}\n\n${textoIntegrantes(numPedido, activo.integrantes)}`
    }
    const extra = gPedido.nota ? ` (${gPedido.nota})` : ''
    return `No, hoy no le toca al Grupo ${numPedido}${extra}. El único grupo que entrena en esta sesión es el Grupo ${activo.numero}.\n\n${textoIntegrantes(activo.numero, activo.integrantes)}`
  }

  // 2. Si mencionan a un jugador registrado junto con "entrena" o "toca" ("¿entrena Juan?")
  const datos = cargar(archivo)
  for (const num of GRUPOS_VALIDOS) {
    for (const integrante of datos.grupos[num].integrantes) {
      const c = claveNombre(integrante)
      if (!c) continue
      const regex = new RegExp(`\\b${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`)
      if (regex.test(limpio)) {
        const g = datos.grupos[num]
        if (!g.entrena && g.nota) {
          return `No, ${integrante} está en el Grupo ${num} y el coach avisó: ${g.nota}.`
        }
        if (!datos.activo) {
          return `${integrante} está en el Grupo ${num}, pero el coach todavía no ha avisado qué grupo entrena hoy.`
        }
        if (datos.activo === num) {
          return `Sí, ${integrante} está en el Grupo ${num}, que es el grupo que entrena hoy.`
        }
        return `No, ${integrante} está en el Grupo ${num}, y hoy solo entrena el Grupo ${datos.activo}.`
      }
    }
  }

  // 3. Pregunta general ("¿quién entrena?", "¿qué grupo entrena hoy?")
  if (preguntaQuien) {
    return mensajeQuienEntrena(archivo, chatId, archivoVariantes)
  }

  return null
}

// Si un jugador confirma "voy" para un entreno, verifica si pertenece a
// un grupo al que NO le toca entrenar hoy y devuelve un aviso amable (o null).
function avisoGrupoParaJugador(nombre, archivo = ARCHIVO) {
  const encontrado = buscarJugador(nombre, archivo)
  if (!encontrado) return null
  const datos = cargar(archivo)
  const g = datos.grupos[encontrado.numero]
  if (!g.entrena && g.nota) {
    return `Solo te aviso por si acaso: estás en el Grupo ${encontrado.numero} y el coach indicó que ${g.nota}.`
  }
  if (esNumeroValido(datos.activo) && datos.activo !== encontrado.numero) {
    return `Solo te aviso por si acaso: estás en el Grupo ${encontrado.numero} y hoy solo entrena el Grupo ${datos.activo}.`
  }
  return null
}

module.exports = {
  GRUPOS_VALIDOS,
  esNumeroValido,
  cargar,
  guardar,
  activarGrupo,
  actualizarInfoGrupo,
  grupoActivo,
  obtenerGrupo,
  obtenerTodos,
  definirIntegrantes,
  agregarIntegrantes,
  quitarIntegrante,
  buscarJugador,
  avisoGrupoParaJugador,
  textoIntegrantes,
  mensajeGrupoActivo,
  mensajeQuienEntrena,
  resumenCortoActivo,
  mensajeResumenGrupos,
  responderPreguntaGrupo,
}
