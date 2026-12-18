// Bandeja de mensajes del panel + API REST que usa (JSON)
// Administradores: ven y asignan todas las conversaciones.
// Empleados: solo ven y responden las que tienen asignadas (siempre desde la misma cuenta de la empresa).
const mensajeria = require("../services/mensajeriaService");
const canalService = require("../services/canalService");
const seguimiento = require("../services/seguimientoService");
const db = require("../model/database/models");

const err = (res, status, mensaje) => res.status(status).json({ ok: false, mensaje });
const esEmpleado = (res) => res.locals.usuario?.rol === "empleado";

// Corta el pedido si un empleado intenta abrir una conversación que no es suya
async function sinPermiso(req, res) {
  if (await mensajeria.puedeVer(res.locals.usuario, Number(req.params.id))) return false;
  err(res, 404, "No se encontró la conversación");
  return true;
}

module.exports = {
  // GET /admin/mensajes
  async bandeja(req, res, next) {
    try {
      res.render("admin/mensajes", {
        titulo: "Mensajes",
        seccion: "mensajes",
        // La bandeja ocupa toda la altura disponible
        mainClase: "adm-main--bandeja",
        canales: await canalService.listar(),
        // Para el selector "Asignar a…" (solo administradores)
        equipo: esEmpleado(res) ? [] : await mensajeria.equipo(),
        // Ficha del cliente: etapas, motivos de pérdida y vehículos para "le interesa"
        etapas: seguimiento.ETAPAS,
        motivos: seguimiento.MOTIVOS_PERDIDA,
        vehiculos: await db.Vehiculo.findAll({
          attributes: ["id", "marca", "modelo", "anio", "publicado"],
          order: [["publicado", "DESC"], ["marca", "ASC"], ["modelo", "ASC"]],
          raw: true,
        }),
        abrir: Number(req.query.c) || null,
      });
    } catch (e) {
      next(e);
    }
  },

  // GET /admin/api/conversaciones?canal=&q=&noLeidos=1
  async conversaciones(req, res, next) {
    try {
      const lista = await mensajeria.conversaciones({
        canal: ["whatsapp", "instagram", "facebook", "telegram", "zernio", "web"].includes(req.query.canal) ? req.query.canal : "",
        q: req.query.q || "",
        noLeidos: req.query.noLeidos === "1",
        empleadoId: esEmpleado(res) ? res.locals.usuario.id : null,
      });
      res.json({ ok: true, conversaciones: lista });
    } catch (e) {
      next(e);
    }
  },

  // GET /admin/api/conversaciones/:id/mensajes?antes=
  async mensajes(req, res, next) {
    try {
      if (await sinPermiso(req, res)) return;
      const id = Number(req.params.id);
      const conversacion = await mensajeria.conversacion(id);
      if (!conversacion) return err(res, 404, "No se encontró la conversación");
      const mensajes = await mensajeria.mensajes(id, { antes: Number(req.query.antes) || null });
      res.json({ ok: true, conversacion, mensajes, hayMas: mensajes.length === 60 });
    } catch (e) {
      next(e);
    }
  },

  // POST /admin/api/conversaciones/:id/mensajes { texto }
  async enviar(req, res, next) {
    try {
      if (await sinPermiso(req, res)) return;
      const texto = String(req.body.texto || "").trim();
      if (!texto) return err(res, 422, "Escribí un mensaje");
      if (texto.length > 4000) return err(res, 422, "El mensaje es demasiado largo");
      const mensaje = await mensajeria.enviar(Number(req.params.id), texto, { autor: "agente", usuarioId: res.locals.usuario.id });
      res.json({ ok: true, mensaje });
    } catch (e) {
      if (e.message === "No se encontró la conversación") return err(res, 404, e.message);
      next(e);
    }
  },

  async leido(req, res, next) {
    try {
      if (await sinPermiso(req, res)) return;
      res.json({ ok: true, noLeidos: await mensajeria.marcarLeido(Number(req.params.id), res.locals.usuario) });
    } catch (e) {
      next(e);
    }
  },

  // PATCH /admin/api/conversaciones/:id/bot { pausado: true|false }
  async bot(req, res, next) {
    try {
      if (await sinPermiso(req, res)) return;
      // Pausado "a mano" = 7 días (se reactiva desde el mismo botón)
      const hasta = await mensajeria.pausarBot(Number(req.params.id), req.body.pausado ? 7 * 24 * 60 : 0);
      res.json({ ok: true, bot_pausado: !!hasta, bot_pausado_hasta: hasta });
    } catch (e) {
      next(e);
    }
  },

  // PATCH /admin/api/conversaciones/:id/asignar { usuario_id } → solo administradores
  async asignar(req, res, next) {
    try {
      if (esEmpleado(res)) return err(res, 403, "Solo un administrador puede asignar conversaciones");
      const conversacion = await mensajeria.asignar(Number(req.params.id), req.body.usuario_id);
      res.json({ ok: true, conversacion });
    } catch (e) {
      if (/No se encontró|no está en el equipo/.test(e.message)) return err(res, 422, e.message);
      next(e);
    }
  },

  // DELETE /admin/api/conversaciones/:id → solo administradores
  async eliminar(req, res, next) {
    try {
      if (esEmpleado(res)) return err(res, 403, "Solo un administrador puede borrar conversaciones");
      const ok = await mensajeria.eliminar(Number(req.params.id));
      res.status(ok ? 200 : 404).json({ ok });
    } catch (e) {
      next(e);
    }
  },

  // POST /admin/api/simular { canal_id, nombre, texto }
  // Simula un mensaje entrante (para probar el panel y los bots sin conectar nada)
  async simular(req, res, next) {
    try {
      const canal = await canalService.porId(Number(req.body.canal_id));
      const texto = String(req.body.texto || "").trim().slice(0, 1000);
      const nombre = String(req.body.nombre || "").trim().slice(0, 80) || "Cliente de prueba";
      if (!canal) return err(res, 404, "Elegí un canal");
      if (!texto) return err(res, 422, "Escribí el mensaje");
      const externo = "demo-" + nombre.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      await mensajeria.recibir({
        canal,
        contacto: { externo_id: externo, nombre },
        mensaje: { externo_id: `demo-${Date.now()}`, tipo: "texto", texto },
      });
      res.json({ ok: true });
    } catch (e) {
      next(e);
    }
  },
};
