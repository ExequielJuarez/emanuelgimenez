// Seguimiento de clientes (CRM):
//   etapa del embudo, ficha del cliente (vehículo de interés, permuta, financiación, etiquetas, notas),
//   recordatorios y alertas (sin respuesta, sin seguimiento).
// Un empleado solo trabaja con las conversaciones que tiene asignadas.
const { Op, QueryTypes } = require("sequelize");
const db = require("../model/database/models");

const ETAPAS = [
  { clave: "nuevo", nombre: "Nuevo" },
  { clave: "contactado", nombre: "Contactado" },
  { clave: "visita", nombre: "Visita / prueba" },
  { clave: "negociacion", nombre: "Negociación" },
  { clave: "vendido", nombre: "Vendido" },
  { clave: "perdido", nombre: "Perdido" },
];
const CLAVES = ETAPAS.map((e) => e.clave);
const ABIERTAS = ["nuevo", "contactado", "visita", "negociacion"];
const MOTIVOS_PERDIDA = ["Precio", "No calificó para la financiación", "Compró en otro lado", "No respondió más", "Buscaba otro vehículo", "Otro"];

// Horas sin responder y días sin seguimiento para las alertas
const HORAS_SIN_RESPUESTA = 2;
const DIAS_SIN_SEGUIMIENTO = 3;

const esEmpleado = (u) => u?.rol === "empleado";
const limpiar = (t, max) => String(t ?? "").trim().slice(0, max) || null;
const etiquetasDe = (t) =>
  [...new Set(String(t || "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean))].slice(0, 12);
// Teléfono → últimos 10 dígitos (así "385 697-8766" y "+5493856978766" son el mismo cliente)
const claveTelefono = (t) => String(t || "").replace(/\D/g, "").slice(-10);

const tituloVehiculo = (v) => (v ? `${v.anio} ${v.marca} ${v.modelo}` : null);

// ¿Está contestado? { contestado, fecha }: fecha de la última respuesta, o desde cuándo espera el cliente.
// Las consultas de la web se responden por fuera: cuentan como contestadas al pasar de "Nuevo".
function estadoDe(etapa, canal, e) {
  if (canal === "web") return etapa === "nuevo" ? { contestado: false, fecha: e?.entrante_en || null } : { contestado: true, fecha: null };
  const espera = !!e?.entrante_en && !(e.respuesta_id > e.entrante_id) && ABIERTAS.includes(etapa);
  return { contestado: !espera, fecha: (espera ? e.entrante_en : e?.respuesta_en) || null };
}

// Para el tablero y la lista: los datos de seguimiento de un contacto
function aTarjeta(c, proximos = new Map(), estados = new Map()) {
  const o = c.get ? c.get({ plain: true }) : c;
  return {
    id: o.id,
    nombre: o.nombre || o.usuario || o.telefono || o.externo_id,
    etapa: o.etapa,
    origen: o.origen || o.canal?.tipo || null,
    canal: o.canal?.tipo || null,
    etiquetas: etiquetasDe(o.etiquetas),
    vehiculo: tituloVehiculo(o.vehiculoInteres),
    financiacion: !!o.financiacion,
    permuta: o.permuta || null,
    asignado: o.asignado ? { id: o.asignado.id, nombre: o.asignado.nombre } : null,
    ultimo_mensaje: o.ultimo_mensaje,
    ultimo_mensaje_en: o.ultimo_mensaje_en,
    no_leidos: o.no_leidos,
    proximo: proximos.get(o.id) || null,
    respuesta: estadoDe(o.etapa, o.canal?.tipo, estados.get(o.id)),
  };
}

module.exports = {
  ETAPAS,
  ABIERTAS,
  MOTIVOS_PERDIDA,
  HORAS_SIN_RESPUESTA,
  DIAS_SIN_SEGUIMIENTO,
  etiquetasDe,
  estadoDe,

  // Último mensaje del cliente y última respuesta del equipo en cada conversación (las que fallaron no cuentan)
  async estadosRespuesta() {
    const filas = await db.sequelize.query(
      `SELECT x.contacto_id, x.entrante_id, x.respuesta_id, e.creado_en AS entrante_en, r.creado_en AS respuesta_en
         FROM (SELECT contacto_id,
                      MAX(CASE WHEN direccion = 'entrante' THEN id END) AS entrante_id,
                      MAX(CASE WHEN autor = 'agente' AND estado <> 'error' THEN id END) AS respuesta_id
                 FROM mensaje GROUP BY contacto_id) x
         LEFT JOIN mensaje e ON e.id = x.entrante_id
         LEFT JOIN mensaje r ON r.id = x.respuesta_id`,
      { type: QueryTypes.SELECT }
    );
    return new Map(filas.map((f) => [f.contacto_id, { ...f, entrante_id: Number(f.entrante_id) || 0, respuesta_id: Number(f.respuesta_id) || 0 }]));
  },

  // ── Ficha del cliente ───────────────────────────────────
  async ficha(contactoId) {
    const c = await db.Contacto.findByPk(contactoId, {
      include: [{ model: db.Vehiculo, as: "vehiculoInteres", attributes: ["id", "marca", "modelo", "anio", "precio"] }],
    });
    if (!c) return null;
    const recordatorios = await db.Recordatorio.findAll({
      where: { contacto_id: c.id },
      include: [{ model: db.Usuario, as: "usuario", attributes: ["id", "nombre"] }],
      order: [["hecho", "ASC"], ["fecha", "ASC"]],
      limit: 30,
    });
    const ventas = await db.Venta.findAll({ where: { contacto_id: c.id }, order: [["fecha", "DESC"]], limit: 5 });

    // El mismo cliente por otro canal (mismo teléfono): ej. consultó en la web y después escribió por WhatsApp
    let otras = [];
    const tel = claveTelefono(c.telefono);
    if (tel.length >= 8) {
      otras = await db.sequelize.query(
        `SELECT c.id, c.nombre, c.origen, k.tipo AS canal, c.ultimo_mensaje_en
           FROM contacto c JOIN canal k ON k.id = c.canal_id
          WHERE c.id <> :id AND c.telefono IS NOT NULL
            AND RIGHT(REGEXP_REPLACE(c.telefono, '[^0-9]', ''), 10) = :tel
          ORDER BY c.ultimo_mensaje_en DESC LIMIT 5`,
        { replacements: { id: c.id, tel }, type: QueryTypes.SELECT }
      );
    }
    return {
      id: c.id,
      etapa: c.etapa,
      etapa_en: c.etapa_en,
      motivo_perdida: c.motivo_perdida,
      vehiculo_interes_id: c.vehiculo_interes_id,
      vehiculo: c.vehiculoInteres ? { id: c.vehiculoInteres.id, titulo: tituloVehiculo(c.vehiculoInteres), precio: Number(c.vehiculoInteres.precio) } : null,
      permuta: c.permuta,
      financiacion: !!c.financiacion,
      etiquetas: etiquetasDe(c.etiquetas),
      notas: c.notas || "",
      telefono: c.telefono,
      recordatorios: recordatorios.map((r) => ({
        id: r.id,
        fecha: r.fecha,
        texto: r.texto,
        hecho: r.hecho,
        usuario: r.usuario ? r.usuario.nombre : null,
      })),
      ventas: ventas.map((v) => ({ id: v.id, vehiculo: v.vehiculo, precio: Number(v.precio), fecha: v.fecha })),
      otras,
    };
  },

  // Guarda los datos de la ficha. Solo cambia lo que llega.
  async guardarFicha(contactoId, datos) {
    const c = await db.Contacto.findByPk(contactoId);
    if (!c) throw new Error("No se encontró la conversación");
    const cambios = {};
    if (datos.etapa !== undefined) {
      if (!CLAVES.includes(datos.etapa)) throw new Error("Etapa no válida");
      if (datos.etapa !== c.etapa) Object.assign(cambios, { etapa: datos.etapa, etapa_en: new Date() });
      // El motivo solo tiene sentido si se perdió
      if (datos.etapa !== "perdido") cambios.motivo_perdida = null;
    }
    if (datos.motivo_perdida !== undefined && (datos.etapa || c.etapa) === "perdido") cambios.motivo_perdida = limpiar(datos.motivo_perdida, 160);
    if (datos.vehiculo_interes_id !== undefined) {
      const id = Number(datos.vehiculo_interes_id) || null;
      if (id && !(await db.Vehiculo.count({ where: { id } }))) throw new Error("No se encontró el vehículo");
      cambios.vehiculo_interes_id = id;
    }
    if (datos.permuta !== undefined) cambios.permuta = limpiar(datos.permuta, 200);
    if (datos.financiacion !== undefined) cambios.financiacion = !!datos.financiacion && datos.financiacion !== "0";
    if (datos.etiquetas !== undefined) cambios.etiquetas = etiquetasDe(datos.etiquetas).join(",") || null;
    if (datos.notas !== undefined) cambios.notas = String(datos.notas ?? "").slice(0, 5000) || null;
    if (Object.keys(cambios).length) await c.update(cambios);
    return c;
  },

  // Cuando alguien del equipo responde por primera vez, el cliente pasa de "Nuevo" a "Contactado"
  async marcarContactado(contactoId) {
    await db.Contacto.update({ etapa: "contactado", etapa_en: new Date() }, { where: { id: contactoId, etapa: "nuevo" } });
  },

  // ── Recordatorios ───────────────────────────────────────
  async crearRecordatorio(contactoId, { fecha, texto }, usuario) {
    const cuando = new Date(fecha);
    if (!fecha || Number.isNaN(cuando.getTime())) throw new Error("Elegí la fecha y la hora");
    const t = limpiar(texto, 255);
    if (!t) throw new Error("Escribí qué hay que hacer");
    const c = await db.Contacto.findByPk(contactoId, { attributes: ["id", "asignado_a"] });
    if (!c) throw new Error("No se encontró la conversación");
    // Lo hace quien atiende la conversación (o quien lo creó, si no está asignada)
    return db.Recordatorio.create({ contacto_id: c.id, usuario_id: c.asignado_a || usuario.id, fecha: cuando, texto: t });
  },

  // Recordatorio que este usuario puede tocar (admin: todos; empleado: los suyos o de sus conversaciones)
  async recordatorioDe(id, usuario) {
    const r = await db.Recordatorio.findByPk(id, { include: [{ model: db.Contacto, as: "contacto", attributes: ["id", "asignado_a"] }] });
    if (!r) return null;
    if (esEmpleado(usuario) && r.usuario_id !== usuario.id && r.contacto?.asignado_a !== usuario.id) return null;
    return r;
  },

  // Pendientes: vencidos, de hoy y de los próximos días
  async agenda(usuario, { dias = 7 } = {}) {
    const hasta = new Date();
    hasta.setHours(23, 59, 59, 999);
    hasta.setDate(hasta.getDate() + dias);
    const where = { hecho: false, fecha: { [Op.lte]: hasta } };
    const incluir = [
      { model: db.Contacto, as: "contacto", attributes: ["id", "nombre", "usuario", "telefono", "asignado_a", "etapa"], required: true,
        ...(esEmpleado(usuario) ? { where: { asignado_a: usuario.id } } : {}) },
      { model: db.Usuario, as: "usuario", attributes: ["id", "nombre"] },
    ];
    const lista = await db.Recordatorio.findAll({ where, include: incluir, order: [["fecha", "ASC"]], limit: 100 });
    const finHoy = new Date();
    finHoy.setHours(23, 59, 59, 999);
    const ahora = new Date();
    return lista.map((r) => ({
      id: r.id,
      fecha: r.fecha,
      texto: r.texto,
      usuario: r.usuario?.nombre || null,
      contacto: { id: r.contacto.id, nombre: r.contacto.nombre || r.contacto.usuario || r.contacto.telefono },
      estado: r.fecha < ahora ? "vencido" : r.fecha <= finHoy ? "hoy" : "proximo",
    }));
  },

  // Cuántos recordatorios hay para hoy o vencidos (número del menú)
  async pendientesHoy(usuario) {
    const finHoy = new Date();
    finHoy.setHours(23, 59, 59, 999);
    return db.Recordatorio.count({
      where: { hecho: false, fecha: { [Op.lte]: finHoy } },
      include: [{ model: db.Contacto, as: "contacto", attributes: [], required: true, ...(esEmpleado(usuario) ? { where: { asignado_a: usuario.id } } : {}) }],
    });
  },

  // ── Alertas ─────────────────────────────────────────────
  // Sin respuesta: el cliente escribió hace más de 2 h y nadie del equipo le contestó después.
  // (Las consultas de la web se responden por WhatsApp/teléfono: cuentan como atendidas al pasar de "Nuevo")
  async sinRespuesta(usuario) {
    const filas = await db.sequelize.query(
      `SELECT c.id, c.nombre, c.usuario, c.telefono, c.origen, k.tipo AS canal, c.etapa, u.nombre AS asignado, x.ult_entrante
         FROM (SELECT contacto_id,
                      MAX(CASE WHEN direccion = 'entrante' THEN creado_en END) AS ult_entrante,
                      MAX(CASE WHEN autor = 'agente' THEN creado_en END) AS ult_agente
                 FROM mensaje GROUP BY contacto_id) x
         JOIN contacto c ON c.id = x.contacto_id
         JOIN canal k ON k.id = c.canal_id
         LEFT JOIN usuario u ON u.id = c.asignado_a
        WHERE x.ult_entrante IS NOT NULL
          AND (x.ult_agente IS NULL OR x.ult_agente < x.ult_entrante)
          AND x.ult_entrante < :limite
          AND x.ult_entrante > :hace30
          AND c.etapa IN ('nuevo', 'contactado', 'visita', 'negociacion')
          AND NOT (k.tipo = 'web' AND c.etapa <> 'nuevo')
          ${esEmpleado(usuario) ? "AND c.asignado_a = :yo" : ""}
        ORDER BY x.ult_entrante ASC LIMIT 50`,
      {
        // Las horas se calculan acá (no con NOW() de la base, que puede tener otro reloj)
        replacements: { yo: usuario?.id || 0, limite: new Date(Date.now() - HORAS_SIN_RESPUESTA * 3600000), hace30: new Date(Date.now() - 30 * 86400000) },
        type: QueryTypes.SELECT,
      }
    );
    return filas.map((f) => ({ ...f, nombre: f.nombre || f.usuario || f.telefono, desde: f.ult_entrante }));
  },

  // Sin seguimiento: cliente en curso sin mensajes hace 3 días y sin un recordatorio pendiente
  async sinSeguimiento(usuario) {
    const filas = await db.sequelize.query(
      `SELECT c.id, c.nombre, c.usuario, c.telefono, c.origen, k.tipo AS canal, c.etapa, u.nombre AS asignado, c.ultimo_mensaje_en AS desde
         FROM contacto c
         JOIN canal k ON k.id = c.canal_id
         LEFT JOIN usuario u ON u.id = c.asignado_a
        WHERE c.etapa IN ('contactado', 'visita', 'negociacion')
          AND c.ultimo_mensaje_en < :limite
          AND NOT EXISTS (SELECT 1 FROM recordatorio r WHERE r.contacto_id = c.id AND r.hecho = 0)
          ${esEmpleado(usuario) ? "AND c.asignado_a = :yo" : ""}
        ORDER BY c.ultimo_mensaje_en ASC LIMIT 50`,
      { replacements: { yo: usuario?.id || 0, limite: new Date(Date.now() - DIAS_SIN_SEGUIMIENTO * 86400000) }, type: QueryTypes.SELECT }
    );
    return filas.map((f) => ({ ...f, nombre: f.nombre || f.usuario || f.telefono }));
  },

  // ── Tablero (embudo) ────────────────────────────────────
  // Va de "Contactado" en adelante: los nuevos se atienden desde Mensajes y entran acá con la primera respuesta
  async tablero(usuario, { asignado = "" } = {}) {
    const where = {};
    if (esEmpleado(usuario)) where.asignado_a = usuario.id;
    else if (asignado === "sin") where.asignado_a = null;
    else if (Number(asignado)) where.asignado_a = Number(asignado);
    // Vendidos y perdidos: solo los de los últimos 60 días (si no, el tablero se llena)
    const hace60 = new Date(Date.now() - 60 * 86400000);
    where[Op.or] = [{ etapa: ABIERTAS.filter((e) => e !== "nuevo") }, { etapa: ["vendido", "perdido"], etapa_en: { [Op.gte]: hace60 } }];
    const lista = await db.Contacto.findAll({
      where,
      include: [
        { model: db.Canal, as: "canal", attributes: ["tipo"] },
        { model: db.Usuario, as: "asignado", attributes: ["id", "nombre"] },
        { model: db.Vehiculo, as: "vehiculoInteres", attributes: ["id", "marca", "modelo", "anio"] },
      ],
      order: [["ultimo_mensaje_en", "DESC"]],
      limit: 600,
    });
    // Próximo recordatorio de cada uno
    const pendientes = await db.Recordatorio.findAll({
      where: { hecho: false, contacto_id: lista.map((c) => c.id) },
      attributes: ["contacto_id", "fecha", "texto"],
      order: [["fecha", "ASC"]],
    });
    const proximos = new Map();
    for (const r of pendientes) if (!proximos.has(r.contacto_id)) proximos.set(r.contacto_id, { fecha: r.fecha, texto: r.texto });
    const estados = await this.estadosRespuesta();
    const columnas = ETAPAS.filter((e) => e.clave !== "nuevo").map((e) => ({ ...e, tarjetas: [] }));
    for (const c of lista) columnas.find((col) => col.clave === c.etapa)?.tarjetas.push(aTarjeta(c, proximos, estados));
    return columnas;
  },
};
