// Solo deja pasar a administradores con sesión iniciada.
// Si no inició sesión lo manda al login (y después vuelve a donde quería ir).
// El rol se lee de la base en cada pedido: si cambia (o se borra el usuario), vale al instante.
const db = require("../model/database/models");

const sinSesion = (req, res) => {
  if (req.accepts(["html", "json"]) === "json") return res.status(401).json({ ok: false, mensaje: "La sesión expiró. Volvé a ingresar." });
  return res.redirect(`/admin/login?volver=${encodeURIComponent(req.originalUrl)}`);
};

module.exports = async (req, res, next) => {
  try {
    const sesion = req.session.usuarioLogueado;
    if (!sesion) return sinSesion(req, res);
    const u = await db.Usuario.findByPk(sesion.id, { attributes: ["id", "nombre", "email", "rol"] });
    if (!u) {
      delete req.session.usuarioLogueado;
      return sinSesion(req, res);
    }
    const usuario = { id: u.id, nombre: u.nombre, email: u.email, rol: u.rol };
    req.session.usuarioLogueado = usuario;
    res.locals.usuario = usuario;
    res.locals.esSuperadmin = usuario.rol === "superadmin";
    next();
  } catch (e) {
    next(e);
  }
};
