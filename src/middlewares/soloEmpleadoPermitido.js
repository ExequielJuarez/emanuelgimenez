// Un empleado solo puede usar:
//   Mensajes (sus conversaciones asignadas, con su ficha y recordatorios), Seguimiento,
//   cambiar el estado de una consulta desde el chat
//   y Mi cuenta (nombre y clave). Lo demás es para administradores.
// Va después de soloAdmin, que ya cargó res.locals.usuario.
const PERMITIDAS = [
  ["GET", /^\/mensajes$/],
  ["GET", /^\/api\/conversaciones$/],
  ["*", /^\/api\/conversaciones\/\d+\/(mensajes|leido|bot|ficha|recordatorios)$/],
  ["*", /^\/api\/recordatorios\/\d+$/],
  ["GET", /^\/seguimiento$/],
  ["PATCH", /^\/consultas\/\d+$/],
  ["GET", /^\/cuenta$/],
  ["POST", /^\/(clave|nombre)$/],
];

module.exports = (req, res, next) => {
  if (res.locals.usuario?.rol !== "empleado") return next();
  const ok = PERMITIDAS.some(([metodo, ruta]) => (metodo === "*" || metodo === req.method) && ruta.test(req.path));
  if (ok) return next();
  if (req.accepts(["html", "json"]) === "json") return res.status(403).json({ ok: false, mensaje: "No tenés permiso para esta sección" });
  // El inicio del panel, para un empleado, es su bandeja
  if (req.path !== "/") req.session.flash = "Tu usuario solo tiene acceso a Mensajes.";
  res.redirect("/admin/mensajes");
};
