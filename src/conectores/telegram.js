// Telegram (bot de @BotFather)
// Recibe mensajes por webhook si APP_URL es https, o por "long polling" si no
// (así funciona también en tu compu, sin dominio público).
const { firmaCanal } = require("../helpers/cifrado");

async function api(token, metodo, datos, { timeout = 15000 } = {}) {
  const r = await fetch(`https://api.telegram.org/bot${token}/${metodo}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(datos || {}),
    signal: AbortSignal.timeout(timeout),
  });
  const json = await r.json().catch(() => ({}));
  if (!json.ok) {
    if (r.status === 401) throw new Error("El token no es válido: revisalo en @BotFather");
    throw new Error(json.description || `Telegram respondió ${r.status}`);
  }
  return json.result;
}

const TEXTO_TIPO = { photo: ["imagen", "📷 Imagen"], voice: ["audio", "🎤 Audio"], audio: ["audio", "🎵 Audio"], video: ["video", "🎬 Video"], document: ["documento", "📎 Documento"], sticker: ["sticker", "Sticker"], location: ["ubicacion", "📍 Ubicación"] };

// Update de Telegram → mensaje normalizado (o null si no es un mensaje)
function parsear(update) {
  const m = update?.message || update?.edited_message;
  if (!m || !m.chat) return null;
  const clave = Object.keys(TEXTO_TIPO).find((k) => m[k]);
  const [tipo, etiqueta] = m.text ? ["texto", null] : TEXTO_TIPO[clave] || ["otro", "Mensaje"];
  const nombre = [m.from?.first_name, m.from?.last_name].filter(Boolean).join(" ") || m.chat.title || null;
  return {
    contacto: { externo_id: String(m.chat.id), nombre, usuario: m.from?.username || null },
    mensaje: { externo_id: String(m.message_id), tipo, texto: m.text || [etiqueta, m.caption].filter(Boolean).join(": ") },
  };
}

// Polling por canal (id → AbortController)
const polling = new Map();

module.exports = {
  tipo: "telegram",
  nombre: "Telegram",
  webhook: "telegram",
  campos: [{ clave: "botToken", etiqueta: "Token del bot", ayuda: "Hablale a @BotFather en Telegram → /newbot → copiá el token", secreto: true }],
  // El id del bot es la primera parte del token (123456:ABC...)
  identificador: (cred) => String(cred.botToken || "").split(":")[0] || null,
  parsear,

  async probar(cred) {
    const r = await api(cred.botToken, "getMe");
    return `@${r.username}`;
  },

  async enviar(cred, contacto, texto) {
    const r = await api(cred.botToken, "sendMessage", { chat_id: contacto.externo_id, text: texto });
    return { externo_id: String(r.message_id) };
  },

  // Empieza a recibir mensajes. alRecibir(normalizado) procesa cada uno.
  async conectar(canal, cred, alRecibir) {
    this.desconectar(canal.id);
    const appUrl = process.env.APP_URL || "";
    if (appUrl.startsWith("https://")) {
      await api(cred.botToken, "setWebhook", {
        url: `${appUrl.replace(/\/$/, "")}/webhooks/telegram/${canal.id}`,
        secret_token: firmaCanal(canal.id),
        allowed_updates: ["message", "edited_message"],
      });
      return "webhook";
    }
    // Sin https: long polling (pregunta a Telegram cada 25 s si hay mensajes nuevos)
    await api(cred.botToken, "deleteWebhook", { drop_pending_updates: false });
    const control = new AbortController();
    polling.set(canal.id, control);
    (async () => {
      let offset = 0;
      while (!control.signal.aborted) {
        try {
          const updates = await api(cred.botToken, "getUpdates", { offset, timeout: 25, allowed_updates: ["message", "edited_message"] }, { timeout: 35000 });
          for (const u of updates) {
            offset = u.update_id + 1;
            const n = parsear(u);
            if (n) await alRecibir(n).catch((e) => console.error("Telegram:", e.message));
          }
        } catch (e) {
          if (control.signal.aborted) break;
          console.error(`⚠️  Telegram (canal ${canal.id}):`, e.message);
          await new Promise((r) => setTimeout(r, 5000));
        }
      }
    })();
    return "polling";
  },

  desconectar(canalId) {
    polling.get(canalId)?.abort();
    polling.delete(canalId);
  },
};
