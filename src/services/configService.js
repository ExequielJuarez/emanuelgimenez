// Ajustes guardados en la tabla "configuracion" (valores JSON).
// Se cachean en memoria: la web pública los lee en cada página sin ir a la base.
const db = require("../model/database/models");

const cache = new Map();

module.exports = {
  async obtener(clave, porDefecto = null) {
    if (cache.has(clave)) return cache.get(clave);
    const fila = await db.Configuracion.findByPk(clave);
    let valor = porDefecto;
    if (fila?.valor) {
      try {
        valor = JSON.parse(fila.valor);
      } catch {
        valor = porDefecto;
      }
    }
    cache.set(clave, valor);
    return valor;
  },

  async guardar(clave, valor) {
    await db.Configuracion.upsert({ clave, valor: JSON.stringify(valor) });
    cache.set(clave, valor);
    return valor;
  },
};
