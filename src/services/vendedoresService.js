// Control de los vendedores (solo administradores):
//   chats()      → todos los chats con su vendedor, etapa y si están contestados (para repartirlos)
//   porVendedor() → cada vendedor con sus chats asignados, separados en contestados y sin contestar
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

  async porVendedor() {
    const [equipo, chats, ultimas, autores] = await Promise.all([
      mensajeria.equipo(),
      this.chats(),
      db.sequelize.query(
        "SELECT usuario_id, MAX(creado_en) AS ultima FROM mensaje WHERE autor = 'agente' AND usuario_id IS NOT NULL AND estado <> 'error' GROUP BY usuario_id",
        { type: QueryTypes.SELECT }
      ),
      // Quién mandó la última respuesta en cada chat (pudo ser otro, antes de asignárselo)
      db.sequelize.query(
        `SELECT m.contacto_id, m.usuario_id, u.nombre
           FROM (SELECT MAX(id) AS id FROM mensaje WHERE autor = 'agente' AND estado <> 'error' GROUP BY contacto_id) x
           JOIN mensaje m ON m.id = x.id
           JOIN usuario u ON u.id = m.usuario_id`,
        { type: QueryTypes.SELECT }
      ),
    ]);
    const autorDe = new Map(autores.map((a) => [a.contacto_id, a]));
    return equipo
      .map((u) => {
        const suyos = chats.filter((c) => c.asignado?.id === u.id);
        return {
          ...u,
          asignados: suyos.length,
          contestados: suyos
            .filter((c) => c.respuesta.contestado)
            .map((c) => {
              const autor = c.respuesta.fecha && autorDe.get(c.id);
              return { ...c, contestoOtro: autor && autor.usuario_id !== u.id ? autor.nombre : null };
            }),
          // Primero el que espera hace más tiempo
          faltan: suyos.filter((c) => !c.respuesta.contestado).sort((a, b) => new Date(a.respuesta.fecha) - new Date(b.respuesta.fecha)),
          ultima: ultimas.find((x) => x.usuario_id === u.id)?.ultima || null,
        };
      })
      // Un administrador sin chats asignados no aparece
      .filter((u) => u.rol === "empleado" || u.asignados);
  },
};
