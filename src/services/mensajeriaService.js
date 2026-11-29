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
    origen: o.origen || null, // red real si llega por un conector (Zernio: facebook / instagram)
    externo_id: o.externo_id,
    no_leidos: o.no_leidos,
    ultimo_mensaje: o.ultimo_mensaje,
    ultimo_mensaje_en: o.ultimo_mensaje_en,
    bot_pausado: !!(o.bot_pausado_hasta && new Date(o.bot_pausado_hasta) > new Date()),
    bot_pausado_hasta: o.bot_pausado_hasta,
    canal: o.canal ? { id: o.canal.id, tipo: o.canal.tipo, nombre: o.canal.nombre, estado: o.canal.estado } : null,
  };
}

const aMensaje = (registro) => {
  const o = registro.get ? registro.get({ plain: true }) : registro;
  const m = { id: Number(o.id), contacto_id: o.contacto_id, direccion: o.direccion, autor: o.autor, tipo: o.tipo, texto: o.texto, media_url: o.media_url, estado: o.estado, error: o.error, creado_en: o.creado_en };
  // Consulta de la web: el id viene en externo_id ("consulta:12")
  if (o.tipo === "consulta") m.consulta_id = Number(String(o.externo_id || "").split(":")[1]) || null;
  return m;
};

// Agrega los datos de la consulta (vehículo, estado, teléfono…) a los mensajes que son consultas de la web
async function conConsultas(mensajes) {
  const ids = mensajes.map((m) => m.consulta_id).filter(Boolean);
  if (!ids.length) return mensajes;
  const consultas = await db.Consulta.findAll({
    where: { id: ids },
    include: [{ model: db.Vehiculo, as: "vehiculo", attributes: ["id", "marca", "modelo", "anio"] }],
  });
  const porId = new Map(consultas.map((c) => [c.id, c.get({ plain: true })]));
  for (const m of mensajes) {
    if (!m.consulta_id) continue;
    const c = porId.get(m.consulta_id);
    // null = la consulta se borró en la sección Consultas
    m.consulta = c
      ? { id: c.id, nombre: c.nombre, telefono: c.telefono, motivo: c.motivo, mensaje: c.mensaje, estado: c.estado, nota: c.nota, creado_en: c.creado_en,
          vehiculo: c.vehiculo ? { id: c.vehiculo.id, titulo: `${c.vehiculo.anio} ${c.vehiculo.marca} ${c.vehiculo.modelo}` } : null }
      : null;
  }
  return mensajes;
}

const conCanal = { include: [{ model: db.Canal, as: "canal", attributes: ["id", "tipo", "nombre", "estado"] }] };

async function noLeidosTotal() {
  return (await db.Contacto.sum("no_leidos")) || 0;
}

module.exports = {
  aConversacion,
  noLeidosTotal,

  // n = { canal, contacto: {externo_id, nombre, usuario, telefono, origen?},
  //       mensaje: {externo_id, tipo, texto, media_url}, saliente? }
  // saliente = true: respuesta hecha fuera del panel (ej: desde la app de Instagram); solo se registra.
  async recibir(n) {
    const { canal } = n;
    if (!canal || !n.contacto?.externo_id) return null;
    const conector = conectores[canal.tipo];

    const donde = { canal_id: canal.id, externo_id: String(n.contacto.externo_id) };
    let contacto;
    try {
      [contacto] = await db.Contacto.findOrCreate({
        where: donde,
        defaults: { nombre: n.contacto.nombre, usuario: n.contacto.usuario, telefono: n.contacto.telefono, origen: n.contacto.origen || null },
      });
    } catch (e) {
      // Dos avisos del mismo contacto al mismo tiempo: el otro ya lo creó
      if (e.name !== "SequelizeUniqueConstraintError") throw e;
      contacto = await db.Contacto.findOne({ where: donde });
    }
    // Conector (Zernio): se completa la red de origen y el @usuario si faltaban
    const extra = {};
    if (n.contacto.origen && n.contacto.origen !== contacto.origen) extra.origen = n.contacto.origen;
    if (n.contacto.usuario && !contacto.usuario) extra.usuario = n.contacto.usuario;
    if (Object.keys(extra).length) await contacto.update(extra);

    // Si la plataforma no mandó el nombre, se intenta pedir el perfil (Facebook / Instagram)
    if (!contacto.nombre && (n.contacto.nombre || conector.perfil)) {
      const datos = n.contacto.nombre ? { nombre: n.contacto.nombre } : await conector.perfil?.(canalService.credenciales(canal), contacto.externo_id).catch(() => null);
      if (datos?.nombre) await contacto.update({ nombre: datos.nombre, usuario: datos.usuario || contacto.usuario });
    }

    let mensaje;
    try {
      mensaje = await db.Mensaje.create({
        contacto_id: contacto.id,
        direccion: n.saliente ? "saliente" : "entrante",
        autor: n.saliente ? "agente" : "contacto",
        tipo: n.mensaje.tipo || "texto",
        texto: n.mensaje.texto || "",
        media_url: n.mensaje.media_url || null,
        externo_id: n.mensaje.externo_id || null,
        estado: n.saliente ? "enviado" : "recibido",
      });
      // Consultas viejas que se pasan a Mensajes: conservan su fecha
      if (n.fecha) {
        await db.sequelize.query("UPDATE mensaje SET creado_en = ? WHERE id = ?", { replacements: [n.fecha, mensaje.id] });
        mensaje.setDataValue("creado_en", n.fecha);
      }
    } catch (e) {
      // La plataforma reenvió un mensaje que ya teníamos: se ignora
      if (e.name === "SequelizeUniqueConstraintError") return null;
      throw e;
    }

    await contacto.update({
      ultimo_mensaje: resumen(n.mensaje.texto),
      ultimo_mensaje_en: mensaje.creado_en,
      // Una respuesta hecha fuera del panel no cuenta como no leído
      no_leidos: n.saliente ? 0 : contacto.no_leidos + (n.leido ? 0 : 1),
    });
    // La conversación va al panel con su canal (para el ícono y el aviso de modo demo)
    const conversacion = aConversacion({ ...contacto.get({ plain: true }), canal: canal.get({ plain: true }) });
    const [datos] = await conConsultas([aMensaje(mensaje)]);
    emitir("mensaje", { conversacion, mensaje: datos, noLeidos: await noLeidosTotal() });

    // Chatbot: no responde a mensajes propios ni a las consultas de la web (no hay cómo contestar ahí)
    if (n.saliente || canal.tipo === "web") return mensaje;
    // Es nuevo si este es su primer mensaje guardado (aunque otro aviso haya creado el contacto)
    const esNuevo = (await db.Mensaje.count({ where: { contacto_id: contacto.id } })) === 1;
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
    if (canal.tipo === "web") throw new Error("Las consultas de la web se responden por WhatsApp o por teléfono");
    const conector = conectores[canal.tipo];
    const cred = canalService.credenciales(canal);

    const datos = { contacto_id: contacto.id, direccion: "saliente", autor, tipo: "texto", texto, usuario_id: usuarioId, estado: "simulado" };
    if (canal.activo && canal.estado !== "demo" && conector.campos.every((f) => cred[f.clave])) {
      try {
        const r = await conector.enviar(cred, contacto, texto, { autor });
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
    return conConsultas(lista.reverse().map(aMensaje));
  },

  // Una consulta del formulario "Consultar con asesor" entra a Mensajes.
  // Las consultas de un mismo teléfono quedan en la misma conversación.
  // { fecha, leido }: para pasar consultas viejas sin cambiar su fecha ni marcarlas como nuevas
  async consulta(c, { fecha = null, leido = false } = {}) {
    const canal = await db.Canal.findOne({ where: { tipo: "web" } });
    if (!canal) return null;
    const tel = String(c.telefono || "").replace(/\D/g, "");
    const texto = [c.motivo, c.mensaje].filter(Boolean).join("\n");
    const mensaje = await this.recibir({
      canal,
      contacto: { externo_id: tel || `consulta-${c.id}`, nombre: c.nombre, telefono: c.telefono, origen: "web" },
      mensaje: { externo_id: `consulta:${c.id}`, tipo: "consulta", texto },
      fecha,
      leido,
    });
    if (mensaje) await db.Consulta.update({ contacto_id: mensaje.contacto_id }, { where: { id: c.id } });
    return mensaje;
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
    // Si era una conversación de consultas de la web, las consultas se borran con ella
    // (si no, seguirían apareciendo en el Resumen como "sin responder")
    await db.Consulta.destroy({ where: { contacto_id: id } });
    const ok = (await db.Contacto.destroy({ where: { id } })) > 0;
    if (ok) emitir("eliminada", { id: Number(id), noLeidos: await noLeidosTotal() });
    return ok;
  },
};
