// Tono amigable de bot de WhatsApp y rotación de variantes — Ronda 11.
// El bot se presenta honestamente como un bot de WhatsApp, pero con un
// trato cálido, amable y natural (NUNCA seco, frío ni cortante como un
// sistema burocrático). Cada tipo de mensaje tiene 3 variantes distintas
// y el bot rota entre ellas para no repetir siempre lo mismo.
// CERO emojis, sin tono formal ("Estimado socio").

const fs = require('fs')
const path = require('path')

const ARCHIVO = process.env.VARIANTES_ARCHIVO || path.join(__dirname, 'data', 'variantes.json')

const VARIANTES = {
  // Activación por el coach (!on / !activar / !activa / !encender).
  activacion: [
    () => 'Hola, ya estoy activo. Soy un bot de WhatsApp del equipo de básquetbol y con gusto te ayudo con esto:\n\n'
      + '• Ver qué grupo entrena hoy (Grupo 1, 2 o 3)\n'
      + '• Pasar lista de asistencia ("voy", "no voy", "no sé" o "lista")\n'
      + '• Horarios de entrenamientos y partidos\n'
      + '• Costos, ubicación de la cancha, qué llevar y categorías\n'
      + '• Próximo entreno o juego\n\n'
      + 'Cuando necesites algo, solo escríbeme aquí.',
    () => 'Listo, ya estoy por aquí. Soy el bot de WhatsApp del equipo y en esto te puedo ayudar:\n\n'
      + '• Consultar qué grupo entrena (Grupo 1, 2 o 3) y qué avisos dejó el coach\n'
      + '• Anotar tu asistencia con "voy", "no voy" o "no sé", y revisar la "lista"\n'
      + '• Revisar horarios, costos, cancha, inscripción y categorías\n'
      + '• Saber cuándo es el próximo entreno o partido\n\n'
      + 'Pregúntame lo que necesites.',
    () => 'Hola, el coach ya me activó. Soy un bot de WhatsApp del equipo y puedo ayudarte con lo siguiente:\n\n'
      + '• Saber qué grupo entrena hoy (Grupo 1, 2 o 3) y quiénes están convocados\n'
      + '• Llevar la lista de "voy", "no voy" y "no sé"\n'
      + '• Consultar horarios, costos, ubicación y qué llevar\n'
      + '• Revisar próximos juegos e información general\n\n'
      + 'Con gusto te respondo cuando gustes.',
  ],
  // Saludo / presentación general ("hola", "bot", "menu", "ayuda", "qué puedes hacer").
  saludo: [
    () => 'Hola, soy un bot de WhatsApp del equipo de básquetbol y con gusto te ayudo con esto:\n\n'
      + '• Qué grupo entrena hoy (Grupo 1, 2 o 3)\n'
      + '• Asistencia ("voy", "no voy", "no sé", "lista")\n'
      + '• Horarios, costos, ubicación y qué llevar\n'
      + '• Inscripción, categorías por edad y próximo partido\n\n'
      + 'Dime en qué te puedo ayudar.',
    () => 'Hola, qué tal. Soy el bot de WhatsApp del equipo y en esto puedo ayudarte:\n\n'
      + '• Consultar qué grupo entrena (Grupo 1, 2 o 3)\n'
      + '• Pasar lista con "voy", "no voy" o "no sé", o ver la "lista"\n'
      + '• Revisar horarios, mensualidad, cancha y categorías\n'
      + '• Ver cuándo es el próximo entreno o juego\n\n'
      + 'Escríbeme tu duda y con gusto te respondo.',
    () => 'Hola. Soy un bot de WhatsApp del equipo. Puedo echarte la mano con:\n\n'
      + '• Saber qué grupo entrena (Grupo 1, 2 o 3)\n'
      + '• Confirmar asistencia ("voy", "no voy", "no sé", "lista")\n'
      + '• Horarios, costos, dirección e inscripción\n'
      + '• Información del próximo evento o partido\n\n'
      + '¿En qué te ayudo?',
  ],
  // Saludo corto para usuarios que ya escribieron antes (amigable, sin soltar todo el menú).
  saludoConocido: [
    () => 'Hola, por aquí anda el bot de WhatsApp del equipo. Si necesitas horarios, costos, pasar lista o saber qué grupo entrena, dime con confianza.',
    () => 'Hola, qué tal. Soy el bot de WhatsApp del equipo; avísame si quieres confirmar asistencia o consultar algún dato.',
    () => 'Hola de nuevo. Soy el bot de WhatsApp del equipo, con gusto te ayudo con la lista, el grupo que entrena o cualquier duda.',
  ],
  // Grupo de entrenamiento activo (Grupo 1, 2 o 3 — solo entrena un grupo).
  grupoEntrenoActivo: [
    (p) => `Hola, aviso del bot de WhatsApp: hoy le toca entrenar solo al Grupo ${p.numero}.\n\n${p.integrantesTxt}`,
    (p) => `Listo, ya quedó actualizado: en esta sesión entrena únicamente el Grupo ${p.numero}.\n\n${p.integrantesTxt}`,
    (p) => `Aviso del equipo: el coach indicó que solo entrena el Grupo ${p.numero}.\n\n${p.integrantesTxt}`,
  ],
  quienEntrena: [
    (p) => `Hoy entrena únicamente el Grupo ${p.numero}.\n\n${p.integrantesTxt}`,
    (p) => `El grupo asignado para entrenar es el Grupo ${p.numero} (solo entrena este grupo).\n\n${p.integrantesTxt}`,
    (p) => `Para esta sesión le toca entrenar solo al Grupo ${p.numero}.\n\n${p.integrantesTxt}`,
  ],
  voyNuevo: [
    (p) => `Listo, ${p.nombre}, ya te anoté para el ${p.evento}. Con eso van ${p.total} confirmados.`,
    (p) => `Anotado, ${p.nombre}. Ya quedaste en la lista del ${p.evento}, van ${p.total}.`,
    (p) => `Perfecto, ${p.nombre}, ya te apunté para el ${p.evento}. Hasta ahora van ${p.total} confirmados.`,
  ],
  voyYa: [
    (p) => `Ya te tenía en la lista para el ${p.evento}, ${p.nombre}, todo listo.`,
    (p) => `Sin problema, ${p.nombre}, ya estabas confirmado para el ${p.evento}.`,
    (p) => `Ya apareces anotado en el ${p.evento}, ${p.nombre}.`,
  ],
  noVoy: [
    (p) => `Entendido, ${p.nombre}, ya te pasé a los que no van al ${p.evento}. Gracias por avisar.`,
    (p) => `Listo, ${p.nombre}, ya te quité de confirmados y te anoté como que no vas al ${p.evento}.`,
    (p) => `Gracias por avisar, ${p.nombre}. Ya quedó actualizado que no vas al ${p.evento}.`,
  ],
  noVoyRegistrado: [
    (p) => `Gracias por avisar, ${p.nombre}, ya anoté que no vas al ${p.evento}.`,
    (p) => `Entendido, ${p.nombre}, te pongo en la lista de los que no van al ${p.evento}.`,
    (p) => `Listo, ${p.nombre}, ya quedó registrado que no podrás ir al ${p.evento}.`,
  ],
  noEstaba: [
    (p) => `No estabas en la lista del ${p.evento}, ${p.nombre}. Si luego te animas, solo escribe "voy".`,
    (p) => `No te tenía anotado para el ${p.evento}, ${p.nombre}. Si decides ir, avísame con "voy".`,
    (p) => `${p.nombre}, no aparecías confirmado para el ${p.evento}. Cuando gustes me pones "voy".`,
  ],
  noSe: [
    (p) => `Anotado, ${p.nombre}, te pongo en duda ("no sé") para el ${p.evento}. Cuando sepas, solo escríbeme "voy" o "no voy".`,
    (p) => `Sin problema, ${p.nombre}, quedas en "no sé" para el ${p.evento}. Me avisas cuando confirmes.`,
    (p) => `Listo, ${p.nombre}, te dejé en los que todavía no saben para el ${p.evento}. Cuando decidas, escribe "voy" o "no voy".`,
  ],
  noSeYa: [
    (p) => `Ya te tenía en "no sé" para el ${p.evento}, ${p.nombre}. Cuando confirmes me escribes "voy" o "no voy".`,
    (p) => `Seguimos igual, ${p.nombre}, ya apareces en duda para el ${p.evento}.`,
    (p) => `Listo, ${p.nombre}, ya estabas anotado en "no sé" para el ${p.evento}.`,
  ],
  listaVacia: [
    (p) => `Todavía nadie ha respondido para el ${p.evento}. Pueden escribir "voy", "no voy" o "no sé".`,
    (p) => `Aún no hay respuestas en la lista del ${p.evento}. Si quieres empezar, escribe "voy", "no voy" o "no sé".`,
    (p) => `La lista del ${p.evento} sigue vacía por ahora. Confirmen con "voy", "no voy" o "no sé".`,
  ],
  listaLlena: [
    (p) => `Así va la lista para el ${p.evento} (${p.total} confirmados):\n${p.lineas}`,
    (p) => `Para el ${p.evento} van ${p.total} confirmados:\n${p.lineas}`,
    (p) => `Lista del ${p.evento} (${p.total} que van):\n${p.lineas}`,
  ],
  gracias: [
    () => 'Con gusto. Aquí sigue el bot de WhatsApp por si necesitas algo más.',
    () => 'De nada, para eso estoy. Cualquier duda me escribes.',
    () => 'Para servirte. Cuando necesites otro dato, solo dime.',
  ],
  avisoEntreno: [
    (p) => `Hola, les escribe el bot de WhatsApp con el recordatorio de hoy.\n\nEntrenamiento: ${p.evento} (${p.hora}).${p.grupoTxt ? `\n${p.grupoTxt}` : ''}\n\n${p.confirmados}\n\nConfirmen escribiendo "voy", "no voy" o "no sé". Para ver quiénes van, escriban "lista".`,
    (p) => `Hola, paso a recordarles el entreno de hoy.\n\nEvento: ${p.evento} (${p.hora}).${p.grupoTxt ? `\n${p.grupoTxt}` : ''}\n\n${p.confirmados}\n\nMe pueden responder con "voy", "no voy" o "no sé", y con "lista" ven cómo vamos.`,
    (p) => `Hola equipo, recordatorio del bot de WhatsApp: hoy toca ${p.evento} (${p.hora}).${p.grupoTxt ? `\n${p.grupoTxt}` : ''}\n\n${p.confirmados}\n\nEscriban "voy", "no voy" o "no sé" para pasar lista.`,
  ],
  avisoJuego: [
    (p) => `Hola, recordatorio del bot de WhatsApp para mañana.\n\nToca: ${p.evento}.\n\n${p.confirmados}\n\nConfirmen con "voy", "no voy" o "no sé", o escriban "lista" para ver cómo va.`,
    (p) => `Hola, paso a recordarles que mañana es el ${p.evento}.\n\n${p.confirmados}\n\nPueden confirmar con "voy", "no voy" o "no sé".`,
    (p) => `Hola equipo, mañana tenemos ${p.evento}.\n\n${p.confirmados}\n\nAnoten su asistencia con "voy", "no voy" o "no sé".`,
  ],
  cierre: [
    (p) => `Así quedó la lista final del ${p.evento} (${p.total} confirmados):\n${p.lineas}`,
    (p) => `Lista cerrada para el ${p.evento} (${p.total} confirmados):\n${p.lineas}`,
    (p) => `Cierre de asistencia del ${p.evento} — van ${p.total}:\n${p.lineas}`,
  ],
  eventoCancelado: [
    (p) => `Hola ${p.nombre}, el coach canceló el ${p.evento}, así que hoy no se toma lista.`,
    (p) => `Aviso rápido, ${p.nombre}: el ${p.evento} se canceló, no hace falta confirmar.`,
    (p) => `${p.nombre}, el ${p.evento} quedó cancelado por el coach, nos vemos en el siguiente.`,
  ],
  avisoMensualidad: [
    (p) => `Hola, recordatorio amable del bot de WhatsApp.\n\nLa mensualidad de ${p.mes} es de $500 y se entrega directo al coach en el entreno.`,
    (p) => `Hola equipo, les recuerdo la mensualidad de ${p.mes}: es de $500 y pueden entregarla al coach en el entrenamiento.`,
    (p) => `Hola, paso a recordarles que la mensualidad de ${p.mes} ($500) ya se puede entregar al coach en el entreno.`,
  ],
  avisoMensualidad15: [
    (p) => `Hola, un recordatorio amable de medio mes.\n\nPara quienes aún falten con la mensualidad de ${p.mes} ($500), pueden entregarla al coach en el entreno.`,
    (p) => `Hola equipo, paso a recordarles la mensualidad de ${p.mes} ($500) por si todavía falta alguien por cubrirla en el entreno.`,
    (p) => `Hola, recordatorio rápido del bot de WhatsApp: la mensualidad de ${p.mes} ($500) sigue abierta con el coach en el entrenamiento.`,
  ],
  // FAQ con variantes rotativas en tono amigable de bot.
  faqHorario: [
    () => 'Con gusto, estos son los horarios:\nEntrenamientos: lunes a viernes, 3:30 a 5:30 pm.\nJuegos: los domingos.',
    () => 'Los horarios del equipo son:\n• Entrenamientos: lunes a viernes de 3:30 a 5:30 pm.\n• Partidos: domingos.',
    () => 'Aquí tienes el horario:\nEntrenamos de lunes a viernes de 3:30 a 5:30 pm y jugamos los domingos.',
  ],
  faqCostos: [
    () => 'Con gusto, estos son los costos:\nMensualidad: $500\nSemana: $150\nPor clase: $70',
    () => 'Te comparto las tarifas del equipo:\n• Mensualidad: $500\n• Semana: $150\n• Por clase: $70',
    () => 'Los costos actuales son: mensualidad $500, semana $150 y por clase $70.',
  ],
  faqUbicacion: [
    () => 'La cancha está en Berriozabal Manzana 001, Los Héroes Coacalco, 55712 San Francisco Coacalco, Méx.',
    () => 'Con gusto, la dirección de entrenamiento es: Berriozabal Manzana 001, Los Héroes Coacalco, 55712 San Francisco Coacalco, Méx.',
    () => 'Entrenamos en Berriozabal Manzana 001, Los Héroes Coacalco, 55712 San Francisco Coacalco, Méx.',
  ],
  faqLlevar: [
    () => 'Para entrenar solo necesitas llevar hidratación, ropa deportiva y balón de basketball.',
    () => 'Con gusto: hay que llevar hidratación, ropa deportiva y balón de basketball.',
    () => 'Lo que se requiere para el entreno es hidratación, ropa deportiva y balón de basketball.',
  ],
  faqJuegos: [
    () => 'Los juegos son los domingos, y los entrenamientos de lunes a viernes de 3:30 a 5:30 pm.',
    () => 'El calendario regular es: partidos los domingos y entrenamientos de lunes a viernes de 3:30 a 5:30 pm.',
    () => 'Los partidos se juegan los domingos; los entrenamientos son de lunes a viernes, 3:30 a 5:30 pm.',
  ],
  faqCoach: [
    () => 'El coach es Stephen Mercado. Puedes escribirle directo aquí en el grupo.',
    () => 'El entrenador del equipo es el coach Stephen Mercado; si necesitas algo directo, puedes escribirle en el grupo.',
    () => 'Con gusto: el coach es Stephen Mercado y lo encuentras aquí en el grupo.',
  ],
  faqInscripcion: [
    () => 'Con gusto: la inscripción es de $100 anuales y el primer entrenamiento es de cortesía, gratis.\nMensualidad: $500\nSemana: $150\nPor clase: $70',
    () => 'Para entrar al equipo la inscripción anual es de $100 y la primera clase es gratis de cortesía.\nCostos: mensualidad $500, semana $150, por clase $70.',
    () => 'Te paso los datos de inscripción: $100 anuales y el primer entreno es gratis.\nTarifas: mensualidad $500 | semana $150 | por clase $70.',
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

function cuantas(tipo) {
  return (VARIANTES[tipo] || []).length
}

module.exports = { rotar, cuantas, VARIANTES }
