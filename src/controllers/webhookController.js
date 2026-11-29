// Webhooks: por acá entran los mensajes de las plataformas.
//   GET/POST /webhooks/meta           → WhatsApp, Instagram y Facebook (una sola URL para la app de Meta)
//   POST     /webhooks/telegram/:id   → Telegram (cuando APP_URL es https)
//   POST     /webhooks/zernio/:id     → Facebook e Instagram a través de Zernio
const crypto = require("crypto");
const meta = require("../conectores/meta");
const telegram = require("../conectores/telegram");
const zernio = require("../conectores/zernio");
const canalService = require("../services/canalService");
const mensajeria = require("../services/mensajeriaService");
const { firmaCanal } = require("../helpers/cifrado");

const iguales = (a, b) => {
  const x = Buffer.from(String(a || ""));
  const y = Buffer.from(String(b || ""));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

module.exports = {
  // Meta verifica la URL una vez, al configurar el webhook en la app
  verificarMeta(req, res) {
    const token = process.env.META_VERIFY_TOKEN;
    if (req.query["hub.mode"] === "subscribe" && token && iguales(req.query["hub.verify_token"], token)) {
      return res.status(200).send(String(req.query["hub.challenge"] || ""));
    }
    res.sendStatus(403);
  },

  async recibirMeta(req, res) {
    if (!meta.firmaValida(req)) return res.sendStatus(401);
    // Meta pide responder rápido: se contesta 200 y después se procesa
    res.sendStatus(200);
    for (const n of meta.parsear(req.body)) {
      try {
        const canal = await canalService.porIdentificador(n.tipo, n.identificador);
        if (!canal) {
          console.warn(`⚠️  Llegó un mensaje de ${n.tipo} (${n.identificador}) pero no hay un canal conectado con ese id.`);
          continue;
        }
        await mensajeria.recibir({ ...n, canal });
      } catch (e) {
        console.error("❌ Webhook Meta:", e.message);
      }
    }
  },

  // Zernio firma cada aviso con HMAC-SHA256 del cuerpo (secreto creado por el panel)
  async recibirZernio(req, res) {
    const canal = await canalService.porId(Number(req.params.id)).catch(() => null);
    if (!canal || canal.tipo !== "zernio" || !canal.activo) return res.sendStatus(404);
    const { webhookSecret } = canalService.credenciales(canal);
    if (!zernio.firmaValida(req.rawBody, req.get("x-zernio-signature") || req.get("x-late-signature"), webhookSecret)) {
      return res.sendStatus(401);
    }
    // Zernio pide responder en menos de 5 segundos: se contesta y después se procesa
    res.sendStatus(200);
    try {
      const n = zernio.parsear(req.body);
      if (n) await mensajeria.recibir({ ...n, canal });
    } catch (e) {
      console.error("❌ Webhook Zernio:", e.message);
    }
  },

  async recibirTelegram(req, res) {
    const canal = await canalService.porId(Number(req.params.id)).catch(() => null);
    if (!canal || canal.tipo !== "telegram" || !iguales(req.get("x-telegram-bot-api-secret-token"), firmaCanal(canal.id))) {
      return res.sendStatus(401);
    }
    res.sendStatus(200);
    const n = telegram.parsear(req.body);
    if (n) await mensajeria.recibir({ ...n, canal }).catch((e) => console.error("❌ Webhook Telegram:", e.message));
  },
};
