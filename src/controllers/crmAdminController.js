// Seguimiento de clientes (CRM): ficha del cliente, recordatorios, tablero, ventas y estadísticas.
// Empleados: ficha, recordatorios y tablero solo de sus conversaciones. Ventas y estadísticas: administradores.
const db = require("../model/database/models");
const mensajeria = require("../services/mensajeriaService");
const seguimiento = require("../services/seguimientoService");
const ventaService = require("../services/ventaService");
const estadisticas = require("../services/estadisticasService");
const hace = require("../helpers/hace");

const err = (res, status, mensaje) => res.status(status).json({ ok: false, mensaje });
const usuarioDe = (res) => res.locals.usuario;

// ¿Puede ver esta conversación? (los empleados, solo las asignadas)
async function sinPermiso(req, res) {
  if (await mensajeria.puedeVer(usuarioDe(res), Number(req.params.id))) return false;
  err(res, 404, "No se encontró la conversación");
  return true;
}

// Vehículos para elegir en la ficha y en ventas (publicados primero)
const listaVehiculos = () =>
  db.Vehiculo.findAll({ attributes: ["id", "marca", "modelo", "anio", "precio", "publicado"], order: [["publicado", "DESC"], ["marca", "ASC"], ["modelo", "ASC"]], raw: true });

module.exports = {
  // ── Ficha del cliente (API) ─────────────────────────────
  // GET /admin/api/conversaciones/:id/ficha
  async ficha(req, res, next) {
    try {
      if (await sinPermiso(req, res)) return;
      const ficha = await seguimiento.ficha(Number(req.params.id));
      if (!ficha) return err(res, 404, "No se encontró la conversación");
      res.json({ ok: true, ficha });
    } catch (e) {
      next(e);
    }
  },

  // PATCH /admin/api/conversaciones/:id/ficha { etapa?, motivo_perdida?, vehiculo_interes_id?, permuta?, financiacion?, etiquetas?, notas? }
  async guardarFicha(req, res, next) {
    try {
      if (await sinPermiso(req, res)) return;
      await seguimiento.guardarFicha(Number(req.params.id), req.body);
      if (req.body.etapa) await mensajeria.consultaAtendida(Number(req.params.id), { porEtapa: true });
      const conversacion = await mensajeria.avisarCambio(Number(req.params.id));
      res.json({ ok: true, conversacion, ficha: await seguimiento.ficha(Number(req.params.id)) });
    } catch (e) {
      if (/no válida|No se encontró/.test(e.message)) return err(res, 422, e.message);
      next(e);
    }
  },

  // POST /admin/api/conversaciones/:id/recordatorios { fecha, texto }
  async crearRecordatorio(req, res, next) {
    try {
      if (await sinPermiso(req, res)) return;
      await seguimiento.crearRecordatorio(Number(req.params.id), req.body, usuarioDe(res));
      res.json({ ok: true, ficha: await seguimiento.ficha(Number(req.params.id)), pendientes: await seguimiento.pendientesHoy(usuarioDe(res)) });
    } catch (e) {
      if (/Elegí|Escribí|No se encontró/.test(e.message)) return err(res, 422, e.message);
      next(e);
    }
  },

  // PATCH /admin/api/recordatorios/:id { hecho }
  async marcarRecordatorio(req, res, next) {
    try {
      const r = await seguimiento.recordatorioDe(Number(req.params.id), usuarioDe(res));
      if (!r) return err(res, 404, "No se encontró el recordatorio");
      const hecho = !!req.body.hecho;
      await r.update({ hecho, hecho_en: hecho ? new Date() : null });
      res.json({ ok: true, hecho, pendientes: await seguimiento.pendientesHoy(usuarioDe(res)) });
    } catch (e) {
      next(e);
    }
  },

  // DELETE /admin/api/recordatorios/:id
  async eliminarRecordatorio(req, res, next) {
    try {
      const r = await seguimiento.recordatorioDe(Number(req.params.id), usuarioDe(res));
      if (!r) return err(res, 404, "No se encontró el recordatorio");
      await r.destroy();
      res.json({ ok: true, pendientes: await seguimiento.pendientesHoy(usuarioDe(res)) });
    } catch (e) {
      next(e);
    }
  },

  // ── Tablero de seguimiento ──────────────────────────────
  // GET /admin/seguimiento?asignado=
  async tablero(req, res, next) {
    try {
      const usuario = usuarioDe(res);
      const asignado = String(req.query.asignado || "");
      // Los avisos de arriba son solo para administradores: un empleado ve directamente el tablero
      const empleado = usuario.rol === "empleado";
      const [columnas, agenda, sinRespuesta, sinSeguimiento, equipo] = await Promise.all([
        seguimiento.tablero(usuario, { asignado }),
        empleado ? [] : seguimiento.agenda(usuario),
        empleado ? [] : seguimiento.sinRespuesta(usuario),
        empleado ? [] : seguimiento.sinSeguimiento(usuario),
        empleado ? [] : mensajeria.equipo(),
      ]);
      res.render("admin/seguimiento", {
        titulo: "Seguimiento",
        seccion: "seguimiento",
        hace,
        columnas,
        agenda,
        sinRespuesta,
        sinSeguimiento,
        equipo,
        asignado,
        motivos: seguimiento.MOTIVOS_PERDIDA,
        horas: seguimiento.HORAS_SIN_RESPUESTA,
        diasSeguimiento: seguimiento.DIAS_SIN_SEGUIMIENTO,
      });
    } catch (e) {
      next(e);
    }
  },

  // ── Ventas (administradores) ────────────────────────────
  // GET /admin/ventas?mes=2026-12&vendedor=&cliente=<contacto_id>
  async ventas(req, res, next) {
    try {
      const datos = await ventaService.listar({ mes: req.query.mes, vendedor: req.query.vendedor });
      // "Registrar venta" desde la ficha de un cliente: el formulario viene con sus datos
      const contactoId = Number(req.query.cliente) || null;
      const contacto = contactoId ? await db.Contacto.findByPk(contactoId, { attributes: ["id", "nombre", "usuario", "telefono", "vehiculo_interes_id", "asignado_a"] }) : null;
      res.render("admin/ventas", {
        titulo: "Ventas",
        seccion: "ventas",
        ...datos,
        vendedor: String(req.query.vendedor || ""),
        formas: ventaService.FORMAS_PAGO,
        equipo: await mensajeria.equipo(),
        vehiculos: await listaVehiculos(),
        contacto: contacto ? contacto.get({ plain: true }) : null,
        abrirFormulario: !!contacto || req.query.nueva === "1",
      });
    } catch (e) {
      next(e);
    }
  },

  // POST /admin/ventas
  async crearVenta(req, res, next) {
    try {
      const r = await ventaService.crear({ ...req.body, ocultar: req.body.ocultar === "1" });
      if (r.error) {
        req.session.flash = r.error;
        req.session.flashTipo = "error";
        return res.redirect(`/admin/ventas?nueva=1${req.body.contacto_id ? `&cliente=${Number(req.body.contacto_id)}` : ""}`);
      }
      if (r.venta.contacto_id) await mensajeria.avisarCambio(r.venta.contacto_id);
      req.session.flash = `Venta registrada: ${r.venta.vehiculo}.`;
      res.redirect(`/admin/ventas?mes=${String(r.venta.fecha).slice(0, 7)}`);
    } catch (e) {
      next(e);
    }
  },

  // DELETE /admin/ventas/:id
  async eliminarVenta(req, res, next) {
    try {
      const ok = await ventaService.eliminar(Number(req.params.id));
      req.session.flash = ok ? "Venta borrada." : "No se encontró la venta.";
      req.session.flashTipo = ok ? "ok" : "error";
      res.redirect(req.get("Referer")?.includes("/admin/ventas") ? req.get("Referer") : "/admin/ventas");
    } catch (e) {
      next(e);
    }
  },

  // ── Estadísticas (administradores) ──────────────────────
  // GET /admin/estadisticas?dias=30
  async estadisticas(req, res, next) {
    try {
      const datos = await estadisticas.calcular({ dias: req.query.dias });
      res.render("admin/estadisticas", { titulo: "Estadísticas", seccion: "estadisticas", ...datos, formas: ventaService.FORMAS_PAGO });
    } catch (e) {
      next(e);
    }
  },

  // ── Vista de un vehículo en la web (público) ────────────
  // POST /api/vista/:id → suma una vista del día (la ficha se abrió)
  async vista(req, res) {
    const id = Number(req.params.id);
    if (!id) return res.sendStatus(204);
    try {
      if (await db.Vehiculo.count({ where: { id, publicado: true } })) {
        // La fecha de hoy se calcula acá (no con CURDATE() de la base, que puede tener otro reloj)
        const h = new Date();
        const hoy = `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, "0")}-${String(h.getDate()).padStart(2, "0")}`;
        await db.sequelize.query(
          "INSERT INTO vehiculo_vista (vehiculo_id, fecha, vistas) VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE vistas = vistas + 1",
          { replacements: [id, hoy] }
        );
      }
    } catch {
      /* una vista que no se cuenta no es grave */
    }
    res.sendStatus(204);
  },
};
