// Canales conectados: guardar credenciales (cifradas), probar la conexión
// y empezar a recibir (Telegram por polling o webhook; Meta siempre por webhook).
const { Op } = require("sequelize");
const db = require("../model/database/models");
const conectores = require("../conectores");
const { cifrar, descifrar } = require("../helpers/cifrado");

// Datos del canal para mostrar en el panel (sin tokens)
function aObjeto(c) {
  const o = c.get({ plain: true });
  const cred = descifrar(o.credenciales);
  const conector = conectores[o.tipo];
  delete o.credenciales;
  o.configurado = conector.campos.every((f) => cred[f.clave]);
  // Los secretos se muestran tapados: "••••abcd"
  o.valores = Object.fromEntries(
    conector.campos.map((f) => [f.clave, !cred[f.clave] ? "" : f.secreto ? "••••••" + String(cred[f.clave]).slice(-4) : cred[f.clave]])
  );
  return o;
}

async function recibirTelegram(canal) {
  // require acá para evitar la dependencia circular con mensajeriaService
  const mensajeria = require("./mensajeriaService");
  return (n) => mensajeria.recibir({ ...n, canal });
}

module.exports = {
  aObjeto,

  async listar() {
    // Las consultas de la web no se configuran: no aparecen en Canales ni en los chatbots
    return (await db.Canal.findAll({ where: { tipo: { [Op.ne]: "web" } }, order: [["id", "ASC"]] })).map(aObjeto);
  },


  porId: (id) => db.Canal.findByPk(id),

  credenciales: (canal) => descifrar(canal.credenciales),

  // Canal activo de una plataforma por el id de cuenta que trae el webhook
  async porIdentificador(tipo, identificador) {
    if (!identificador) return null;
    return db.Canal.findOne({ where: { tipo, identificador: String(identificador), activo: true } });
  },

  // Guarda los datos del formulario. Los campos secretos que llegan tapados
  // ("••••") o vacíos conservan el valor anterior.
  async guardar(id, { nombre, ...valores }) {
    const canal = await db.Canal.findByPk(id);
    if (!canal) return null;
    const conector = conectores[canal.tipo];
    const anterior = descifrar(canal.credenciales);
    // Se conservan los datos internos (ej: el secreto del webhook de Zernio)
    const cred = { ...anterior };
    for (const f of conector.campos) {
      const v = String(valores[f.clave] ?? "").trim();
      cred[f.clave] = !v || v.startsWith("••") ? anterior[f.clave] || "" : v;
    }
    // Zernio: si cambia la API key (otra cuenta de Zernio), el webhook estrena secreto.
    // Así lo que mande la cuenta anterior ya no pasa la firma y se rechaza.
    if (canal.tipo === "zernio" && anterior.apiKey && cred.apiKey !== anterior.apiKey) delete cred.webhookSecret;
    await canal.update({
      nombre: String(nombre || "").trim().slice(0, 80) || canal.nombre,
      credenciales: cifrar(cred),
      identificador: conector.identificador(cred) || null,
    });
    return this.conectar(canal);
  },

  // Prueba la conexión con la plataforma y, si anda, empieza a recibir mensajes
  async conectar(canal) {
    const conector = conectores[canal.tipo];
    const cred = descifrar(canal.credenciales);
    if (!conector.campos.every((f) => cred[f.clave])) {
      conector.desconectar?.(canal.id);
      await canal.update({ estado: "demo", ultimo_error: null });
      return { ok: false, estado: "demo", detalle: "Faltan datos: el canal queda en modo demo." };
    }
    try {
      const detalle = await conector.probar(cred);
      let modo = "webhook";
      if (conector.conectar && canal.activo) modo = await conector.conectar(canal, cred, await recibirTelegram(canal));
      await canal.update({ estado: "conectado", ultimo_error: null });
      return { ok: true, estado: "conectado", detalle, modo };
    } catch (e) {
      conector.desconectar?.(canal.id);
      await canal.update({ estado: "error", ultimo_error: e.message.slice(0, 255) });
      return { ok: false, estado: "error", detalle: e.message };
    }
  },

  // Borra las credenciales y vuelve a modo demo
  async desconectar(id) {
    const canal = await db.Canal.findByPk(id);
    if (!canal) return false;
    conectores[canal.tipo].desconectar?.(canal.id);
    await canal.update({ credenciales: null, identificador: null, estado: "demo", ultimo_error: null });
    return true;
  },

  async alternar(id) {
    const canal = await db.Canal.findByPk(id);
    if (!canal) return null;
    await canal.update({ activo: !canal.activo });
    if (!canal.activo) conectores[canal.tipo].desconectar?.(canal.id);
    else if (canal.estado !== "demo") await this.conectar(canal);
    return canal.activo;
  },

  // Al arrancar la app: vuelve a conectar los canales que tienen credenciales
  async arrancar() {
    const canales = await db.Canal.findAll({ where: { activo: true } });
    for (const c of canales) {
      if (!c.credenciales) continue;
      const r = await this.conectar(c);
      const icono = r.ok ? "✅" : "⚠️ ";
      console.log(`   ${icono} ${conectores[c.tipo].nombre}: ${r.detalle}${r.modo === "polling" ? " (recibiendo por polling)" : ""}`);
    }
  },
};
