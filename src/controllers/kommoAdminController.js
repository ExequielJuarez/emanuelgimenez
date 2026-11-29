// Integración con Kommo desde el panel: botón de chat en la web y leads desde el formulario
const kommoService = require("../services/kommoService");

module.exports = {
  // GET /admin/kommo
  async ver(req, res, next) {
    try {
      res.render("admin/kommo", { titulo: "Kommo", seccion: "kommo", k: await kommoService.paraPanel(), errores: {} });
    } catch (e) {
      next(e);
    }
  },

  // POST /admin/kommo
  async guardar(req, res, next) {
    try {
      const { errores, config } = await kommoService.guardar({
        codigoBoton: req.body.codigoBoton,
        botonActivo: req.body.botonActivo === "1",
        subdominio: req.body.subdominio,
        token: req.body.token,
        leadsActivo: req.body.leadsActivo === "1",
      });
      if (Object.keys(errores).length) {
        return res.status(422).render("admin/kommo", { titulo: "Kommo", seccion: "kommo", k: config, errores, codigoBoton: req.body.codigoBoton });
      }
      req.session.flash = "Integración con Kommo guardada.";
      res.redirect("/admin/kommo");
    } catch (e) {
      next(e);
    }
  },

  // POST /admin/kommo/probar → JSON
  async probar(req, res) {
    try {
      res.json({ ok: true, detalle: await kommoService.probar() });
    } catch (e) {
      res.status(400).json({ ok: false, mensaje: e.message });
    }
  },

  // POST /admin/kommo/quitar-boton
  async quitarBoton(req, res, next) {
    try {
      await kommoService.quitarBoton();
      req.session.flash = "Botón de Kommo quitado de la web.";
      res.redirect("/admin/kommo");
    } catch (e) {
      next(e);
    }
  },
};
