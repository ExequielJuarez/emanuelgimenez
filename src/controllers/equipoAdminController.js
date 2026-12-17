// Equipo (/admin/equipo): el administrador crea empleados para asignarles conversaciones.
// Los empleados entran al panel con su usuario y clave, y solo ven Mensajes (sus conversaciones) y Mi cuenta.
const usuarioService = require("../services/usuarioService");
const mensajeria = require("../services/mensajeriaService");

const volver = (req, res, mensaje, tipo = "ok") => {
  req.session.flash = mensaje;
  req.session.flashTipo = tipo;
  res.redirect("/admin/equipo");
};

module.exports = {
  // GET /admin/equipo
  async ver(req, res, next) {
    try {
      res.render("admin/equipo", { titulo: "Equipo", seccion: "equipo", equipo: await usuarioService.equipo() });
    } catch (e) {
      next(e);
    }
  },

  // POST /admin/equipo { nombre, usuario, clave }
  async crear(req, res, next) {
    try {
      const error = await usuarioService.crearEmpleado(req.body);
      if (error) return volver(req, res, error, "error");
      volver(req, res, `Empleado creado. Ya puede entrar con el usuario "${String(req.body.usuario).toLowerCase().trim()}".`);
    } catch (e) {
      next(e);
    }
  },

  // POST /admin/equipo/:id/clave { clave }
  async clave(req, res, next) {
    try {
      const error = await usuarioService.nuevaClaveEmpleado(Number(req.params.id), req.body.clave);
      volver(req, res, error || "Clave cambiada. Pasásela al empleado.", error ? "error" : "ok");
    } catch (e) {
      next(e);
    }
  },

  // DELETE /admin/equipo/:id → sus conversaciones quedan sin asignar
  async eliminar(req, res, next) {
    try {
      const id = Number(req.params.id);
      // Solo borra empleados; recién entonces libera sus conversaciones
      const ok = await usuarioService.eliminarEmpleado(id);
      if (!ok) return volver(req, res, "No se encontró el empleado.", "error");
      const liberadas = await mensajeria.liberarDe(id);
      volver(req, res, liberadas ? `Empleado borrado. Sus ${liberadas} conversación(es) quedaron sin asignar.` : "Empleado borrado.");
    } catch (e) {
      next(e);
    }
  },
};
