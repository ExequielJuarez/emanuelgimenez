// Secciones solo para el superadmin (Clientes, Canales y Chatbots).
// Va después de soloAdmin, que ya cargó res.locals.usuario.
module.exports = (req, res, next) => {
  if (res.locals.usuario?.rol === "superadmin") return next();
  if (req.accepts(["html", "json"]) === "json") return res.status(403).json({ ok: false, mensaje: "No tenés permiso para esta sección" });
  req.session.flash = "No tenés permiso para entrar a esa sección.";
  res.redirect("/admin");
};
