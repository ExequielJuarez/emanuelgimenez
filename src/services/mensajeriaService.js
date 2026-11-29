// Corazón de la mensajería unificada:
//   recibir() → guarda el mensaje entrante, avisa al panel en tiempo real y deja que responda el chatbot
//   enviar()  → manda un mensaje por la plataforma que corresponda y lo guarda
const { Op } = require("sequelize");
const db = require("../model/database/models");
const conectores = require("../conectores");
const canalService = require("./canalService");
const chatbotService = require("./chatbotService");
const { emitir } = require("../tiempoReal");

const resumen = (t) => String(t || "").replace(/\s+/g, " ").trim().slice(0, 250);

// Datos de una conversación para la lista del panel
function aConversacion(c) {
  const o = c.get ? c.get({ plain: true }) : c;
  return {
    id: o.id,
    nombre: o.nombre || o.usuario || o.telefono || o.externo_id,
    usuario: o.usuario,
    telefono: o.telefono,
    externo_id: o.externo_id,
    no_leidos: o.no_leidos,
    ultimo_mensaje: o.ultimo_mensaje,
    ultimo_mensaje_en: o.ultimo_mensaje_en,
    bot_pausado: !!(o.bot_pausado_hasta && new Date(o.bot_pausado_hasta) > new Date()),
    bot_pausado_hasta: o.bot_pausado_hasta,
    canal: o.canal ? { id: o.canal.id, tipo: o.canal.tipo, nombre: o.canal.nombre, estado: o.canal.estado } : null,
  };
}

const aMensaje = (m) => {
  const o = m.get ? m.get({ plain: true }) : m;
  return { id: Number(o.id), contacto_id: o.contacto_id, direccion: o.direccion, autor: o.autor, tipo: o.tipo, texto: o.texto, media_url: o.media_url, estado: o.estado, error: o.error, creado_en: o.creado_en };
};

const conCanal = { include: [{ model: db.Canal, as: "canal", attributes: ["id", "tipo", "nombre", "estado"] }] };

async function noLeidosTotal() {
  return (await db.Contacto.sum("no_leidos")) || 0;
}

module.exports = {
  aConversacion,
  noLeidosTotal,

  // n = { canal, contacto: {externo_id, nombre, usuario, telefono}, mensaje: {externo_id, tipo, texto, media_url} }
  async recibir(n) {
    const { canal } = n;
    if (!canal || !n.contacto?.externo_id) return null;

    const [contacto, esNuevo] = await db.Contacto.findOrCreate({
      where: { canal_id: canal.id, externo_id: String(n.contacto.externo_id) },
      defaults: { nombre: n.contacto.nombre, usuario: n.contacto.usuario, telefono: n.contacto.telefono },
    });

    // Si la plataforma no mandó el nombre, se intenta pedir el perfil (Facebook / Instagram)
    if (!contacto.nombre) {
      const conector = conectores[canal.tipo];
      const datos = n.contacto.nombre ? { nombre: n.contacto.nombre } : await conector.perfil?.(canalService.credenciales(canal), contacto.externo_id).catch(() => null);
      if (datos?.nombre) await contacto.update({ nombre: datos.nombre, usuario: datos.usuario || contacto.usuario });
    }

    let mensaje;
    try {
      mensaje = await db.Mensaje.create({
        contacto_id: contacto.id,
        direccion: "entrante",
        autor: "contacto",
        tipo: n.mensaje.tipo || "texto",
        texto: n.mensaje.texto || "",
        media_url: n.mensaje.media_url || null,
        externo_id: n.mensaje.externo_id || null,
        estado: "recibido",
      });
    } catch (e) {
      // La plataforma reenvió un mensaje que ya teníamos: se ignora
      if (e.name === "SequelizeUniqueConstraintError") return null;
      throw e;
    }

    await contacto.update({
      ultimo_mensaje: resumen(n.mensaje.texto),
      ultimo_mensaje_en: mensaje.creado_en,
      no_leidos: contacto.no_leidos + 1,
    });
    // La conversación va al panel con su canal (para el ícono y el aviso de modo demo)
    const conversacion = aConversacion({ ...contacto.get({ plain: true }), canal: canal.get({ plain: true }) });
    emitir("mensaje", { conversacion, mensaje: aMensaje(mensaje), noLeidos: await noLeidosTotal() });

    // Chatbot
    const pausado = contacto.bot_pausado_hasta && new Date(contacto.bot_pausado_hasta) > new Date();
    if (!pausado) {
      const r = await chatbotService.responder({ canal, contacto, texto: n.mensaje.texto, esNuevo });
      for (const texto of r.respuestas) await this.enviar(contacto.id, texto, { autor: "bot" });
      if (r.derivar) await this.pausarBot(contacto.id, 24 * 60);
    }
    return mensaje;
  },

  // Envía un mensaje a un contacto por su canal. Sin credenciales queda "simulado".
  async enviar(contactoId, texto, { autor = "agente", usuarioId = null } = {}) {
    const contacto = await db.Contacto.findByPk(contactoId, conCanal);
    if (!contacto) throw new Error("No se encontró la conversación");
    const canal = await db.Canal.findByPk(contacto.canal_id);
    const conector = conectores[canal.tipo];
    const cred = canalService.credenciales(canal);

    const datos = { contacto_id: contacto.id, direccion: "saliente", autor, tipo: "texto", texto, usuario_id: usuarioId, estado: "simulado" };
    if (canal.activo && canal.estado !== "demo" && conector.campos.every((f) => cred[f.clave])) {
      try {
        const r = await conector.enviar(cred, contacto, texto);
        Object.assign(datos, { estado: "enviado", externo_id: r.externo_id });
      } catch (e) {
        Object.assign(datos, { estado: "error", error: e.message.slice(0, 255) });
      }
    }
    const mensaje = await db.Mensaje.create(datos);
    const cambios = { ultimo_mensaje: resumen(texto), ultimo_mensaje_en: mensaje.creado_en };
    if (autor === "agente") cambios.no_leidos = 0;
    await contacto.update(cambios);

    // Si responde una persona, el bot se pausa un rato en esa conversación
    if (autor === "agente") {
      const minutos = await chatbotService.pausaPara(canal);
      if (minutos) await this.pausarBot(contacto.id, minutos, { avisar: false });
    }
    await contacto.reload(conCanal);
    emitir("mensaje", { conversacion: aConversacion(contacto), mensaje: aMensaje(mensaje), noLeidos: await noLeidosTotal() });
    return aMensaje(mensaje);
  },

  // Lista de conversaciones (más recientes primero)
  async conversaciones({ canal = "", q = "", noLeidos = false } = {}) {
    const where = {};
    const texto = String(q).trim().slice(0, 60);
    if (texto) where[Op.or] = ["nombre", "usuario", "telefono", "externo_id", "ultimo_mensaje"].map((c) => ({ [c]: { [Op.like]: `%${texto}%` } }));
    if (noLeidos) where.no_leidos = { [Op.gt]: 0 };
    const lista = await db.Contacto.findAll({
      where,
      include: [{ model: db.Canal, as: "canal", attributes: ["id", "tipo", "nombre", "estado"], ...(canal ? { where: { tipo: canal } } : {}) }],
      order: [["ultimo_mensaje_en", "DESC"], ["id", "DESC"]],
      limit: 200,
    });
    return lista.map(aConversacion);
  },

  async conversacion(id) {
    const c = await db.Contacto.findByPk(id, conCanal);
    return c ? aConversacion(c) : null;
  },

  // Últimos mensajes (de a 60; "antes" para cargar los anteriores)
  async mensajes(contactoId, { antes = null } = {}) {
    const where = { contacto_id: contactoId };
    if (antes) where.id = { [Op.lt]: antes };
    const lista = await db.Mensaje.findAll({ where, order: [["id", "DESC"]], limit: 60 });
    return lista.reverse().map(aMensaje);
  },

  async marcarLeido(id) {
    await db.Contacto.update({ no_leidos: 0 }, { where: { id } });
    const total = await noLeidosTotal();
    emitir("leido", { id: Number(id), noLeidos: total });
    return total;
  },

  async pausarBot(id, minutos, { avisar = true } = {}) {
    const hasta = minutos ? new Date(Date.now() + minutos * 60000) : null;
    await db.Contacto.update({ bot_pausado_hasta: hasta }, { where: { id } });
    if (avisar) emitir("bot", { id: Number(id), bot_pausado: !!hasta, bot_pausado_hasta: hasta });
    return hasta;
  },

  async eliminar(id) {
    const ok = (await db.Contacto.destroy({ where: { id } })) > 0;
    if (ok) emitir("eliminada", { id: Number(id), noLeidos: await noLeidosTotal() });
    return ok;
  },
};
