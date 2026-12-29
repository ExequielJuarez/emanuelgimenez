// Corazón de la mensajería unificada:
//   recibir() → guarda el mensaje entrante, avisa al panel en tiempo real y deja que responda el chatbot
//   enviar()  → manda un mensaje por la plataforma que corresponda y lo guarda
const { Op } = require("sequelize");
const db = require("../model/database/models");
const conectores = require("../conectores");
const canalService = require("./canalService");
const chatbotService = require("./chatbotService");
const { emitir, salaEmpleado } = require("../tiempoReal");

const HORAS_VENTANA = 24; // WhatsApp: texto libre solo hasta 24 h después del último mensaje del cliente

// Error que se le muestra tal cual a quien está respondiendo (no se guarda ningún mensaje)
const aviso = (texto) => Object.assign(new Error(texto), { aviso: true });

// Teléfono → número de WhatsApp (Argentina: 549 + característica sin el 0, sin el 15)
function numeroWhatsapp(tel) {
  let t = String(tel || "").replace(/\D/g, "").replace(/^00/, "");
  if (t.startsWith("54") && t.length > 11) t = t.slice(2).replace(/^9/, "");
  else if (String(tel || "").trim().startsWith("+")) return t; // otro país
  t = t.replace(/^0/, "");
  // 385 15 6978766 → 385 6978766
  if (t.length === 12) t = t.replace(/^(\d{2,4})15(\d{6,8})$/, (todo, c, n) => (c.length + n.length === 10 ? c + n : todo));
  return t.length === 10 ? "549" + t : null;
}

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
    // Empleado que atiende la conversación (null = sin asignar)
    asignado: o.asignado_a ? { id: o.asignado_a, nombre: o.asignado?.nombre || "" } : null,
    // Seguimiento: etapa del embudo y etiquetas
    etapa: o.etapa || "nuevo",
    etiquetas: String(o.etiquetas || "").split(",").filter(Boolean),
  };
}

const aMensaje = (registro) => {
  const o = registro.get ? registro.get({ plain: true }) : registro;
  const m = { id: Number(o.id), contacto_id: o.contacto_id, direccion: o.direccion, autor: o.autor, tipo: o.tipo, texto: o.texto, media_url: o.media_url, estado: o.estado, error: o.error, creado_en: o.creado_en };
  // Quién respondió desde el panel
  if (o.autor === "agente" && o.agente?.nombre) m.agente = o.agente.nombre;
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

const conCanal = {
  include: [
    { model: db.Canal, as: "canal", attributes: ["id", "tipo", "nombre", "estado"] },
    { model: db.Usuario, as: "asignado", attributes: ["id", "nombre"] },
  ],
};
const conAgente = { include: [{ model: db.Usuario, as: "agente", attributes: ["nombre"] }] };

// Un mensaje cuenta como nuevo (no_leidos) hasta que contesta una persona del equipo:
// abrir el chat o que responda el bot no lo saca.
// No leídos: de todo (administradores) o solo de las conversaciones de un empleado
async function noLeidosTotal(empleadoId = null) {
  return (await db.Contacto.sum("no_leidos", empleadoId ? { where: { asignado_a: empleadoId } } : {})) || 0;
}

// Avisa en tiempo real a los administradores y, si la conversación está asignada,
// también a ese empleado (cada uno con su propio contador de no leídos)
async function avisar(evento, datos, asignadoA) {
  emitir(evento, { ...datos, noLeidos: await noLeidosTotal() });
  if (asignadoA) emitir(evento, { ...datos, noLeidos: await noLeidosTotal(asignadoA) }, salaEmpleado(asignadoA));
}

module.exports = {
  aConversacion,
  noLeidosTotal,

  // ¿Este usuario puede ver la conversación? Los administradores ven todas; un empleado, solo las suyas
  async puedeVer(usuario, contactoId) {
    if (usuario?.rol !== "empleado") return true;
    return (await db.Contacto.count({ where: { id: contactoId, asignado_a: usuario.id } })) > 0;
  },

  // Personas a las que se les puede asignar una conversación (empleados y administradores)
  async equipo() {
    const lista = await db.Usuario.findAll({
      where: { rol: ["empleado", "admin"] },
      attributes: ["id", "nombre", "rol"],
      order: [["rol", "DESC"], ["nombre", "ASC"]],
    });
    return lista.map((u) => u.get({ plain: true }));
  },

  // Avisa a los paneles abiertos que cambió algo de la conversación (etapa, etiquetas…)
  async avisarCambio(contactoId) {
    const conversacion = await this.conversacion(contactoId);
    if (conversacion) await avisar("asignada", { conversacion }, conversacion.asignado?.id);
    return conversacion;
  },

  // Asigna la conversación a un empleado (o la deja sin asignar con null)
  async asignar(contactoId, usuarioId) {
    const contacto = await db.Contacto.findByPk(contactoId);
    if (!contacto) throw new Error("No se encontró la conversación");
    const nuevo = Number(usuarioId) || null;
    if (nuevo && !(await db.Usuario.count({ where: { id: nuevo, rol: ["empleado", "admin"] } }))) {
      throw new Error("Esa persona no está en el equipo");
    }
    const anterior = contacto.asignado_a;
    await contacto.update({ asignado_a: nuevo });
    const conversacion = await this.conversacion(contacto.id);

    emitir("asignada", { conversacion });
    // El empleado que la tenía deja de verla; el nuevo la recibe al instante
    if (anterior && anterior !== nuevo) {
      emitir("eliminada", { id: contacto.id, noLeidos: await noLeidosTotal(anterior) }, salaEmpleado(anterior));
    }
    if (nuevo && nuevo !== anterior) {
      emitir("asignada", { conversacion, nueva: true, noLeidos: await noLeidosTotal(nuevo) }, salaEmpleado(nuevo));
    }
    return conversacion;
  },

  // Asigna varias conversaciones juntas (null = sin asignar). Devuelve cuántas cambiaron
  async asignarVarios(ids, usuarioId) {
    const nuevo = Number(usuarioId) || null;
    if (nuevo && !(await db.Usuario.count({ where: { id: nuevo, rol: ["empleado", "admin"] } }))) {
      throw new Error("Esa persona no está en el equipo");
    }
    const lista = (await db.Contacto.findAll({ where: { id: ids }, ...conCanal })).filter((c) => (c.asignado_a || null) !== nuevo);
    if (!lista.length) return 0;
    const anteriores = new Map(lista.map((c) => [c.id, c.asignado_a]));
    const cambiados = [...anteriores.keys()];
    await db.Contacto.update({ asignado_a: nuevo }, { where: { id: cambiados } });

    // Mismos avisos que asignar(), pero el vendedor recibe un solo cartel ("varias")
    const noLeidos = new Map();
    for (const u of new Set([nuevo, ...anteriores.values()].filter(Boolean))) noLeidos.set(u, await noLeidosTotal(u));
    const actuales = await db.Contacto.findAll({ where: { id: cambiados }, ...conCanal });
    for (const c of actuales) {
      const conversacion = aConversacion(c);
      const anterior = anteriores.get(c.id);
      emitir("asignada", { conversacion });
      if (anterior) emitir("eliminada", { id: c.id, varias: true, noLeidos: noLeidos.get(anterior) }, salaEmpleado(anterior));
      if (nuevo) emitir("asignada", { conversacion, nueva: true, varias: true, noLeidos: noLeidos.get(nuevo) }, salaEmpleado(nuevo));
    }
    if (nuevo) emitir("asignadas", { cantidad: actuales.length }, salaEmpleado(nuevo));
    return actuales.length;
  },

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
    if (n.contacto.telefono && !contacto.telefono) extra.telefono = n.contacto.telefono;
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
    // La conversación va al panel con su canal (ícono, aviso de modo demo) y a quién está asignada
    const conversacion = await this.conversacion(contacto.id);
    const [datos] = await conConsultas([aMensaje(mensaje)]);
    await avisar("mensaje", { conversacion, mensaje: datos }, contacto.asignado_a);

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
    if (canal.tipo === "web") return this.contestarConsulta(contacto, texto, { usuarioId });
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
    return this.registrarEnvio(contacto, canal, datos);
  },

  // Guarda un mensaje ya enviado, actualiza la conversación y avisa a los paneles
  async registrarEnvio(contacto, canal, datos) {
    const { autor, texto } = datos;
    const mensaje = await db.Mensaje.create(datos);
    const cambios = { ultimo_mensaje: resumen(texto), ultimo_mensaje_en: mensaje.creado_en };
    // Contestó una persona (y el mensaje salió): deja de estar como nuevo
    if (autor === "agente" && datos.estado !== "error") cambios.no_leidos = 0;
    await contacto.update(cambios);

    // Si responde una persona, el bot se pausa un rato en esa conversación
    // y el cliente pasa de "Nuevo" a "Contactado"
    if (autor === "agente") {
      await db.Contacto.update({ etapa: "contactado", etapa_en: new Date() }, { where: { id: contacto.id, etapa: "nuevo" } });
      const minutos = await chatbotService.pausaPara(canal);
      if (minutos) await this.pausarBot(contacto.id, minutos, { avisar: false });
    }
    await contacto.reload(conCanal);
    await mensaje.reload(conAgente);
    await avisar("mensaje", { conversacion: aConversacion(contacto), mensaje: aMensaje(mensaje) }, contacto.asignado_a);
    return aMensaje(mensaje);
  },

  // Contestar una consulta de la web: sale por el WhatsApp de la empresa y la charla sigue en el panel.
  // La conversación "web" pasa a ser la de WhatsApp (o se une a la que ese cliente ya tenía).
  async contestarConsulta(web, texto, { usuarioId = null } = {}) {
    const numero = numeroWhatsapp(web.telefono);
    if (!numero) throw aviso("El teléfono que dejó no sirve para WhatsApp. Probá llamándolo.");
    const canal = await db.Canal.findOne({ where: { tipo: "zernio", activo: true } });
    if (!canal) throw aviso("El WhatsApp de la empresa no está conectado (Canales → Zernio).");
    const conector = conectores.zernio;
    const cred = canalService.credenciales(canal);
    const demo = canal.estado === "demo" || !conector.campos.every((f) => cred[f.clave]);

    // ¿Ya hay un chat de WhatsApp con ese número?
    const [fila] = await db.sequelize.query(
      `SELECT c.id, c.asignado_a,
              (SELECT MAX(m.creado_en) FROM mensaje m WHERE m.contacto_id = c.id AND m.direccion = 'entrante' AND m.tipo <> 'consulta') AS ultimo
         FROM contacto c
        WHERE c.canal_id = :canal AND c.origen = 'whatsapp' AND RIGHT(REGEXP_REPLACE(c.telefono, '[^0-9]', ''), 10) = :tel
        ORDER BY c.ultimo_mensaje_en DESC LIMIT 1`,
      { replacements: { canal: canal.id, tel: numero.slice(-10) }, type: db.Sequelize.QueryTypes.SELECT }
    );
    const quien = usuarioId ? await db.Usuario.findByPk(usuarioId, { attributes: ["id", "rol"] }) : null;
    if (fila?.asignado_a && quien?.rol === "empleado" && fila.asignado_a !== quien.id) {
      throw aviso("Ese cliente ya tiene un chat de WhatsApp con otro vendedor. Avisale a un administrador.");
    }

    const datos = { direccion: "saliente", autor: "agente", tipo: "texto", texto, usuario_id: usuarioId, estado: "simulado" };
    // Si escribió hace menos de 24 h alcanza con un mensaje común; si no, va la plantilla
    const abierta = fila?.ultimo && Date.now() - new Date(fila.ultimo) < HORAS_VENTANA * 3600000;
    let externo = `demo:${numero}`;
    if (abierta) {
      if (!demo) {
        const chat = await db.Contacto.findByPk(fila.id);
        try {
          Object.assign(datos, await conector.enviar(cred, chat, texto, { autor: "agente" }), { estado: "enviado" });
        } catch (e) {
          throw aviso(e.message);
        }
      }
    } else {
      const nombre = String(web.nombre || "").trim().split(/\s+/)[0];
      if (demo) datos.texto = conector.textoPlantilla(nombre || "cliente", texto.replace(/\s+/g, " "));
      else {
        try {
          const r = await conector.iniciar(cred, { telefono: numero, nombre, texto });
          externo = r.contacto_externo_id;
          Object.assign(datos, { texto: r.texto, externo_id: r.externo_id, estado: "enviado" });
        } catch (e) {
          throw aviso(e.message);
        }
      }
    }

    // El mensaje ya salió: la conversación pasa a WhatsApp
    const previo = (fila && (await db.Contacto.findByPk(fila.id))) || (await db.Contacto.findOne({ where: { canal_id: canal.id, externo_id: externo } }));
    let contacto = web;
    await db.sequelize.transaction(async (transaction) => {
      if (previo) {
        for (const modelo of [db.Mensaje, db.Consulta, db.Recordatorio, db.Venta]) {
          await modelo.update({ contacto_id: previo.id }, { where: { contacto_id: web.id }, transaction });
        }
        // Lo que se haya cargado en la ficha de la consulta no se pierde
        const suma = {};
        for (const c of ["asignado_a", "vehiculo_interes_id", "permuta", "nombre", "telefono"]) if (!previo[c] && web[c]) suma[c] = web[c];
        if (web.financiacion) suma.financiacion = true;
        if (web.notas && web.notas !== previo.notas) suma.notas = [previo.notas, web.notas].filter(Boolean).join("\n");
        if (web.etiquetas) suma.etiquetas = [...new Set(`${previo.etiquetas || ""},${web.etiquetas}`.split(",").filter(Boolean))].join(",").slice(0, 255);
        if (previo.etapa === "nuevo" && web.etapa !== "nuevo") Object.assign(suma, { etapa: web.etapa, etapa_en: web.etapa_en });
        await previo.update(suma, { transaction });
        await web.destroy({ transaction });
        contacto = previo;
      } else {
        await web.update({ canal_id: canal.id, externo_id: externo, origen: "whatsapp", telefono: `+${numero}` }, { transaction });
      }
      await db.Consulta.update({ estado: "contactado" }, { where: { contacto_id: contacto.id, estado: "nueva" }, transaction });
    });
    if (previo) await avisar("eliminada", { id: web.id, unida: true }, web.asignado_a);
    return this.registrarEnvio(contacto, canal, { ...datos, contacto_id: contacto.id });
  },

  // Lista de conversaciones (más recientes primero). empleadoId: solo las asignadas a ese empleado
  async conversaciones({ canal = "", q = "", noLeidos = false, empleadoId = null } = {}) {
    const where = {};
    if (empleadoId) where.asignado_a = empleadoId;
    const texto = String(q).trim().slice(0, 60);
    if (texto) where[Op.or] = ["nombre", "usuario", "telefono", "externo_id", "ultimo_mensaje"].map((c) => ({ [c]: { [Op.like]: `%${texto}%` } }));
    if (noLeidos) where.no_leidos = { [Op.gt]: 0 };
    const lista = await db.Contacto.findAll({
      where,
      include: [
        { model: db.Canal, as: "canal", attributes: ["id", "tipo", "nombre", "estado"], ...(canal ? { where: { tipo: canal } } : {}) },
        { model: db.Usuario, as: "asignado", attributes: ["id", "nombre"] },
      ],
      // Primero los que esperan respuesta: así no quedan afuera por viejos
      order: [[db.sequelize.literal("`Contacto`.`no_leidos` > 0"), "DESC"], ["ultimo_mensaje_en", "DESC"], ["id", "DESC"]],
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
    const lista = await db.Mensaje.findAll({ where, order: [["id", "DESC"]], limit: 60, ...conAgente });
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

  // Consultas de la web sin contestar desde el panel (por ejemplo, si se lo llamó). Dejan de estar como nuevas
  // cuando no queda ninguna consulta en "Nueva" o cuando el cliente pasó de etapa ({ porEtapa: true })
  async consultaAtendida(id, { porEtapa = false } = {}) {
    const contacto = await db.Contacto.findByPk(id, { include: [{ model: db.Canal, as: "canal", attributes: ["tipo"] }] });
    if (contacto?.canal?.tipo !== "web" || !contacto.no_leidos) return;
    const atendida = porEtapa ? contacto.etapa !== "nuevo" : !(await db.Consulta.count({ where: { contacto_id: id, estado: "nueva" } }));
    if (!atendida) return;
    await contacto.update({ no_leidos: 0 });
    await avisar("leido", { id: Number(id) }, contacto.asignado_a);
  },

  async pausarBot(id, minutos, { avisar: conAviso = true } = {}) {
    const hasta = minutos ? new Date(Date.now() + minutos * 60000) : null;
    await db.Contacto.update({ bot_pausado_hasta: hasta }, { where: { id } });
    if (conAviso) {
      const contacto = await db.Contacto.findByPk(id, { attributes: ["asignado_a"] });
      await avisar("bot", { id: Number(id), bot_pausado: !!hasta, bot_pausado_hasta: hasta }, contacto?.asignado_a);
    }
    return hasta;
  },

  async eliminar(id) {
    const contacto = await db.Contacto.findByPk(id, { attributes: ["id", "asignado_a"] });
    if (!contacto) return false;
    // Si era una conversación de consultas de la web, las consultas se borran con ella
    // (si no, seguirían apareciendo en el Resumen como "sin responder")
    await db.Consulta.destroy({ where: { contacto_id: id } });
    await contacto.destroy();
    await avisar("eliminada", { id: Number(id) }, contacto.asignado_a);
    return true;
  },

  // Al borrar un empleado, sus conversaciones vuelven a quedar sin asignar
  async liberarDe(usuarioId) {
    const ids = (await db.Contacto.findAll({ where: { asignado_a: usuarioId }, attributes: ["id"] })).map((c) => c.id);
    if (!ids.length) return 0;
    await db.Contacto.update({ asignado_a: null }, { where: { id: ids } });
    for (const id of ids) emitir("asignada", { conversacion: await this.conversacion(id) });
    return ids.length;
  },
};
