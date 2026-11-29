// Conectar las plataformas (WhatsApp, Instagram, Facebook, Telegram)
const canalService = require("../services/canalService");
const conectores = require("../conectores");
const { firmaCanal } = require("../helpers/cifrado");

module.exports = {
  // GET /admin/canales
  async ver(req, res, next) {
    try {
      const appUrl = (process.env.APP_URL || `${req.protocol}://${req.get("host")}`).replace(/\/$/, "");
      res.render("admin/canales", {
        titulo: "Canales",
        seccion: "canales",
        canales: await canalService.listar(),
        conectores,
        meta: {
          webhook: `${appUrl}/webhooks/meta`,
          verifyToken: process.env.META_VERIFY_TOKEN || "",
          appSecret: !!process.env.META_APP_SECRET,
          https: appUrl.startsWith("https://"),
        },
        appUrl,
        firmaCanal,
      });
    } catch (e) {
      next(e);
    }
  },

  // POST /admin/canales/:id → guarda y prueba (JSON)
  async guardar(req, res, next) {
    try {
      const r = await canalService.guardar(Number(req.params.id), req.body);
      if (!r) return res.status(404).json({ ok: false, mensaje: "No se encontró el canal" });
      const canal = canalService.aObjeto(await canalService.porId(Number(req.params.id)));
      res.json({ ...r, canal });
    } catch (e) {
      next(e);
    }
  },

  // POST /admin/canales/:id/probar
  async probar(req, res, next) {
    try {
      const canal = await canalService.porId(Number(req.params.id));
      if (!canal) return res.status(404).json({ ok: false, mensaje: "No se encontró el canal" });
      const r = await canalService.conectar(canal);
      res.json({ ...r, canal: canalService.aObjeto(await canal.reload()) });
    } catch (e) {
      next(e);
    }
  },

  async desconectar(req, res, next) {
    try {
      const ok = await canalService.desconectar(Number(req.params.id));
      const canal = ok ? canalService.aObjeto(await canalService.porId(Number(req.params.id))) : null;
      res.status(ok ? 200 : 404).json({ ok, canal });
    } catch (e) {
      next(e);
    }
  },

  async alternar(req, res, next) {
    try {
      const activo = await canalService.alternar(Number(req.params.id));
      if (activo === null) return res.status(404).json({ ok: false });
      res.json({ ok: true, activo });
    } catch (e) {
      next(e);
    }
  },
};
