// Modo solo-grupo — Ronda 8 (25/11, pedido de Mich).
// Por el momento el bot solo contesta en el grupo: los mensajes
// privados de usuarios NO reciben respuesta. El flag vive en
// data/modo-grupo.json, así sobrevive a reinicios y redeploys y para
// reactivar lo privado no hay que tocar código: basta con poner
// soloGrupo en false en ese archivo (o borrarlo, que vuelve a true).
// Sin archivo (nunca se configuró) el bot YA está en modo solo-grupo:
// es lo que pidió Mich.
// El código de bienvenida y categorías en privado queda intacto, solo
// con el gate en index.js. Los comandos del coach (fromMe !...) siguen
// funcionando: se atienden antes del gate.

const fs = require('fs')
const path = require('path')

const ARCHIVO = process.env.MODO_GRUPO_ARCHIVO || path.join(__dirname, 'data', 'modo-grupo.json')

// ¿El bot solo contesta en el grupo? Sin archivo, sí (modo solo-grupo
// por defecto, decisión de Mich 25/11).
function soloGrupo(archivo = ARCHIVO) {
  try {
    return JSON.parse(fs.readFileSync(archivo, 'utf8')).soloGrupo !== false
  } catch {
    return true
  }
}

// Guarda el modo. Escritura atómica: primero a un temporal y luego se
// renombra, igual que en pausa.js y asistencia.js.
function ponerSoloGrupo(valor, archivo = ARCHIVO) {
  fs.mkdirSync(path.dirname(archivo), { recursive: true })
  const tmp = `${archivo}.tmp`
  fs.writeFileSync(tmp, JSON.stringify({ soloGrupo: !!valor }, null, 2) + '\n')
  fs.renameSync(tmp, archivo)
  return !!valor
}

module.exports = { soloGrupo, ponerSoloGrupo }
