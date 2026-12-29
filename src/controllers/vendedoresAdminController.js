// Asignar varios chats a la vez y ver los chats de cada vendedor.
// Solo administradores: soloEmpleadoPermitido no deja entrar a los empleados.
const mensajeria = require("../services/mensajeriaService");
const vendedores = require("../services/vendedoresService");
const hace = require("../helpers/hace");

module.exports = {
  // GET /admin/asignar
  async asignar(req, res, next) {
    try {
      const [chats, equipo] = await Promise.all([vendedores.chats(), mensajeria.equipo()]);
      res.render("admin/asignar", { titulo: "Asignar chats", seccion: "asignar", chats, equipo, hace });
    } catch (e) {
      next(e);
    }
  },

  // POST /admin/api/asignar { ids: [1, 2, 3], usuario_id } → usuario_id vacío: quedan sin asignar
  async asignarVarios(req, res, next) {
    try {
      const ids = [...new Set((Array.isArray(req.body.ids) ? req.body.ids : []).map(Number))].filter((n) => Number.isInteger(n) && n > 0).slice(0, 1000);
      if (!ids.length) return res.status(422).json({ ok: false, mensaje: "Elegí al menos un chat" });
      const cambiados = await mensajeria.asignarVarios(ids, req.body.usuario_id);
      res.json({ ok: true, cambiados });
    } catch (e) {
      if (/no está en el equipo/.test(e.message)) return res.status(422).json({ ok: false, mensaje: e.message });
      next(e);
    }
  },

  // GET /admin/respuestas?abiertos=1,2 (vendedores desplegados)
  async respuestas(req, res, next) {
    try {
      const abiertos = String(req.query.abiertos || "").split(",").map(Number);
      res.render("admin/respuestas", { titulo: "Respuestas", seccion: "respuestas", vendedores: await vendedores.porVendedor(), abiertos, hace });
    } catch (e) {
      next(e);
    }
  },
};
