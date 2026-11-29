// Crear y editar chatbots
const chatbotService = require("../services/chatbotService");
const canalService = require("../services/canalService");

// Las reglas llegan del formulario como reglas[0][palabras], reglas[0][respuesta]...
// (urlencoded sin "extended"), así que se arman a mano.
function reglasDe(body) {
  if (Array.isArray(body.reglas)) return body.reglas;
  const reglas = [];
  for (const [clave, valor] of Object.entries(body)) {
    const m = clave.match(/^reglas\[(\d+)\]\[(\w+)\]$/);
    if (m) (reglas[m[1]] ||= {})[m[2]] = valor;
  }
  return reglas.filter(Boolean);
}

const VACIO = { nombre: "", activo: true, canales: "", bienvenida: "", respuesta_defecto: "", palabras_humano: "asesor, humano, persona", respuesta_humano: "Un asesor te responde en breve por este chat. 🙌", pausa_minutos: 60, reglas: [] };

async function formulario(res, bot, { status = 200, error = null } = {}) {
  res.status(status).render("admin/chatbot-form", {
    titulo: bot.id ? `Editar ${bot.nombre}` : "Nuevo chatbot",
    seccion: "chatbots",
    bot,
    canales: await canalService.listar(),
    error,
  });
}

module.exports = {
  async lista(req, res, next) {
    try {
      res.render("admin/chatbots", { titulo: "Chatbots", seccion: "chatbots", bots: await chatbotService.listar(), canales: await canalService.listar() });
    } catch (e) {
      next(e);
    }
  },

  nuevo: (req, res, next) => formulario(res, { ...VACIO, reglas: [{ palabras: "", coincidencia: "contiene", respuesta: "", activa: true }] }).catch(next),

  async editar(req, res, next) {
    try {
      const bot = await chatbotService.porId(Number(req.params.id));
      if (!bot) return next();
      await formulario(res, bot);
    } catch (e) {
      next(e);
    }
  },

  // POST /admin/chatbots  y  PUT /admin/chatbots/:id
  async guardar(req, res, next) {
    try {
      const id = req.params.id ? Number(req.params.id) : null;
      const datos = { ...req.body, activo: req.body.activo === "1", reglas: reglasDe(req.body) };
      if (!String(datos.nombre || "").trim()) {
        return formulario(res, { ...VACIO, ...datos, id, canales: [].concat(datos.canales || []).join(",") }, { status: 422, error: "Poné un nombre al chatbot." });
      }
      const nuevoId = await chatbotService.guardar(id, datos);
      if (!nuevoId) return next();
      req.session.flash = "Chatbot guardado.";
      res.redirect(`/admin/chatbots/${nuevoId}/editar`);
    } catch (e) {
      next(e);
    }
  },

  async alternar(req, res, next) {
    try {
      const activo = await chatbotService.alternar(Number(req.params.id));
      if (activo === null) return res.status(404).json({ ok: false });
      res.json({ ok: true, activo });
    } catch (e) {
      next(e);
    }
  },

  async eliminar(req, res, next) {
    try {
      const ok = await chatbotService.eliminar(Number(req.params.id));
      if (req.accepts(["html", "json"]) === "json") return res.status(ok ? 200 : 404).json({ ok });
      req.session.flash = ok ? "Chatbot eliminado." : "No se encontró el chatbot.";
      res.redirect("/admin/chatbots");
    } catch (e) {
      next(e);
    }
  },

  // POST /admin/api/chatbots/:id/probar { texto, esNuevo }
  async probar(req, res, next) {
    try {
      const r = await chatbotService.probar(Number(req.params.id), {
        texto: String(req.body.texto || ""),
        esNuevo: !!req.body.esNuevo,
        nombre: String(req.body.nombre || "Juan"),
      });
      if (!r) return res.status(404).json({ ok: false });
      res.json({ ok: true, ...r });
    } catch (e) {
      next(e);
    }
  },
};
