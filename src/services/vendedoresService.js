// Control de los vendedores (solo administradores):
//   chats()      → todos los chats con su vendedor, etapa y si están contestados (para repartirlos)
//   respuestas() → qué contestó cada vendedor en el período
const { QueryTypes } = require("sequelize");
const db = require("../model/database/models");
const mensajeria = require("./mensajeriaService");
const seguimiento = require("./seguimientoService");

const redDe = (canal, origen) => (canal === "zernio" ? origen || "facebook" : canal);

module.exports = {
  async chats() {
    const lista = await db.Contacto.findAll({
      include: [
        { model: db.Canal, as: "canal", attributes: ["tipo"] },
        { model: db.Usuario, as: "asignado", attributes: ["id", "nombre"] },
      ],
      order: [["ultimo_mensaje_en", "DESC"], ["id", "DESC"]],
      limit: 1000,
    });
    const estados = await seguimiento.estadosRespuesta();
    const nombres = Object.fromEntries(seguimiento.ETAPAS.map((e) => [e.clave, e.nombre]));
    return lista.map((c) => ({
      id: c.id,
      nombre: c.nombre || c.usuario || c.telefono || c.externo_id,
      telefono: c.telefono,
      red: redDe(c.canal?.tipo, c.origen),
      ultimo_mensaje: String(c.ultimo_mensaje || "").replace(/\*/g, ""),
      etapa: c.etapa,
      etapaNombre: nombres[c.etapa] || c.etapa,
      asignado: c.asignado_a ? { id: c.asignado_a, nombre: c.asignado?.nombre || "" } : null,
      respuesta: seguimiento.estadoDe(c.etapa, c.canal?.tipo, estados.get(c.id)),
    }));
  },

  async respuestas({ dias = 7, vendedor = null } = {}) {
    dias = [1, 7, 30, 90].includes(Number(dias)) ? Number(dias) : 7;
    const desde = new Date();
    desde.setHours(0, 0, 0, 0);
    desde.setDate(desde.getDate() - (dias - 1));

    const equipo = await mensajeria.equipo();
    const enviados = await db.sequelize.query(
      `SELECT usuario_id, COUNT(*) AS mensajes, COUNT(DISTINCT contacto_id) AS chats
         FROM mensaje
        WHERE autor = 'agente' AND usuario_id IS NOT NULL AND estado <> 'error' AND creado_en >= :desde
        GROUP BY usuario_id`,
      { replacements: { desde }, type: QueryTypes.SELECT }
    );
    const ultimas = await db.sequelize.query(
      "SELECT usuario_id, MAX(creado_en) AS ultima FROM mensaje WHERE autor = 'agente' AND usuario_id IS NOT NULL AND estado <> 'error' GROUP BY usuario_id",
      { type: QueryTypes.SELECT }
    );
    const chats = await this.chats();
    const vendedores = equipo
      .map((u) => {
        const suyos = chats.filter((c) => c.asignado?.id === u.id);
        const env = enviados.find((e) => e.usuario_id === u.id);
        return {
          ...u,
          asignados: suyos.length,
          sinContestar: suyos.filter((c) => !c.respuesta.contestado).length,
          mensajes: Number(env?.mensajes || 0),
          chats: Number(env?.chats || 0),
          ultima: ultimas.find((x) => x.usuario_id === u.id)?.ultima || null,
        };
      })
      // Un administrador que no atiende chats no suma nada acá
      .filter((u) => u.rol === "empleado" || u.asignados || u.mensajes);

    const elegido = equipo.find((u) => u.id === Number(vendedor))?.id || null;
    const ids = elegido ? [elegido] : equipo.map((u) => u.id);
    // Cada respuesta, con el último mensaje del cliente antes de ella
    const filas = ids.length
      ? await db.sequelize.query(
          `SELECT m.id, m.texto, m.estado, m.creado_en, u.nombre AS vendedor,
                  c.id AS contacto_id, COALESCE(c.nombre, c.usuario, c.telefono) AS cliente, c.origen, k.tipo AS canal,
                  e.id AS pregunta_id, e.texto AS pregunta, e.creado_en AS pregunta_en,
                  (SELECT COUNT(*) FROM mensaje x
                    WHERE x.contacto_id = m.contacto_id AND x.autor = 'agente' AND x.id > e.id AND x.id < m.id) AS previas
             FROM mensaje m
             JOIN usuario u ON u.id = m.usuario_id
             JOIN contacto c ON c.id = m.contacto_id
             JOIN canal k ON k.id = c.canal_id
             LEFT JOIN mensaje e ON e.id = (SELECT MAX(y.id) FROM mensaje y
                                             WHERE y.contacto_id = m.contacto_id AND y.direccion = 'entrante' AND y.id < m.id)
            WHERE m.autor = 'agente' AND m.usuario_id IN (:ids) AND m.creado_en >= :desde
            ORDER BY m.id DESC LIMIT 100`,
          { replacements: { ids, desde }, type: QueryTypes.SELECT }
        )
      : [];
    return {
      dias,
      vendedor: elegido,
      vendedores,
      respuestas: filas.map((f) => ({
        id: f.id,
        texto: f.texto,
        error: f.estado === "error",
        fecha: f.creado_en,
        vendedor: f.vendedor,
        contacto_id: f.contacto_id,
        cliente: f.cliente || "Cliente",
        red: redDe(f.canal, f.origen),
        pregunta: f.pregunta,
        // Cuánto tardó: solo en la primera respuesta a ese mensaje
        minutos: f.pregunta_id && !Number(f.previas) ? Math.max(0, (new Date(f.creado_en) - new Date(f.pregunta_en)) / 60000) : null,
      })),
    };
  },
};
