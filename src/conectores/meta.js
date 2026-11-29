// Base común de WhatsApp Cloud API, Messenger (Facebook) e Instagram:
// las tres usan la Graph API de Meta y llegan por el mismo webhook.
const crypto = require("crypto");

const VERSION = () => process.env.META_GRAPH_VERSION || "v21.0";

// Pedido a la Graph API. Tira un error con el mensaje de Meta si falla.
async function graph(ruta, { token, metodo = "GET", datos } = {}) {
  const r = await fetch(`https://graph.facebook.com/${VERSION()}/${ruta}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${token}`, ...(datos ? { "Content-Type": "application/json" } : {}) },
    body: datos ? JSON.stringify(datos) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const json = await r.json().catch(() => ({}));
  if (!r.ok || json.error) {
    const error = new Error(json.error?.message || `Meta respondió ${r.status}`);
    // 190 = token inválido o vencido · 10 / 100 / 200 = falta un permiso (el token sí sirve)
    error.codigo = json.error?.code;
    throw error;
  }
  return json;
}

// Verifica la firma X-Hub-Signature-256 con el App Secret de la app de Meta
function firmaValida(req) {
  const secreto = process.env.META_APP_SECRET;
  if (!secreto) return process.env.NODE_ENV !== "production"; // en tu compu se acepta sin firma
  const firma = req.get("x-hub-signature-256") || "";
  const esperada = "sha256=" + crypto.createHmac("sha256", secreto).update(req.rawBody || "").digest("hex");
  return firma.length === esperada.length && crypto.timingSafeEqual(Buffer.from(firma), Buffer.from(esperada));
}

// Texto que se muestra para mensajes que no son texto
const ETIQUETAS = { image: "imagen", audio: "audio", video: "video", file: "documento", document: "documento", sticker: "sticker", location: "ubicacion" };
const TEXTO_TIPO = { imagen: "📷 Imagen", audio: "🎤 Audio", video: "🎬 Video", documento: "📎 Documento", sticker: "Sticker", ubicacion: "📍 Ubicación", otro: "Mensaje" };

// Convierte el cuerpo de un webhook de Meta en mensajes normalizados:
// [{ tipo: 'whatsapp'|'facebook'|'instagram', identificador, contacto: {...}, mensaje: {...} }]
function parsear(body) {
  const salida = [];
  if (!body || !Array.isArray(body.entry)) return salida;

  // WhatsApp Cloud API
  if (body.object === "whatsapp_business_account") {
    for (const entry of body.entry) {
      for (const cambio of entry.changes || []) {
        const v = cambio.value || {};
        const identificador = v.metadata?.phone_number_id;
        const nombres = Object.fromEntries((v.contacts || []).map((c) => [c.wa_id, c.profile?.name]));
        for (const m of v.messages || []) {
          const tipo = m.type === "text" ? "texto" : ETIQUETAS[m.type] || "otro";
          const texto =
            m.text?.body ||
            m.button?.text ||
            m.interactive?.button_reply?.title ||
            m.interactive?.list_reply?.title ||
            [TEXTO_TIPO[tipo], m[m.type]?.caption].filter(Boolean).join(": ");
          salida.push({
            tipo: "whatsapp",
            identificador,
            contacto: { externo_id: m.from, nombre: nombres[m.from] || null, telefono: "+" + m.from },
            mensaje: { externo_id: m.id, tipo, texto },
          });
        }
      }
    }
    return salida;
  }

  // Messenger (object: page) e Instagram (object: instagram): misma forma
  if (body.object === "page" || body.object === "instagram") {
    const tipoCanal = body.object === "page" ? "facebook" : "instagram";
    for (const entry of body.entry) {
      for (const ev of entry.messaging || []) {
        const m = ev.message;
        // Los "echo" son los mensajes que mandó la propia página: se ignoran
        if ((!m && !ev.postback) || m?.is_echo) continue;
        const adjunto = m?.attachments?.[0];
        const tipo = m?.text || ev.postback ? "texto" : ETIQUETAS[adjunto?.type] || "otro";
        salida.push({
          tipo: tipoCanal,
          identificador: String(entry.id),
          contacto: { externo_id: String(ev.sender.id), nombre: null },
          mensaje: {
            externo_id: m?.mid || `postback-${ev.timestamp}`,
            tipo,
            texto: m?.text || ev.postback?.title || TEXTO_TIPO[tipo],
            media_url: adjunto?.payload?.url || null,
          },
        });
      }
    }
  }
  return salida;
}

// Prueba un token con varios pedidos, del más completo al más básico.
// Devuelve el texto del primero que funcione. Si todos fallan solo por permisos
// (el token es válido pero la app no tiene, por ejemplo, pages_read_engagement),
// lo da por bueno con un aviso: para mensajes esos permisos no hacen falta.
async function probarToken(intentos) {
  let ultimo;
  for (const intento of intentos) {
    try {
      return await intento();
    } catch (e) {
      ultimo = e;
      if (e.codigo === 190) throw new Error("El token no es válido o venció: generá uno nuevo en Meta");
      if (e.esPropio) throw e; // error de validación nuestro (ej: token de otra página)
    }
  }
  if ([10, 100, 200].includes(ultimo?.codigo) || /permission/i.test(ultimo?.message || "")) {
    return "Token guardado (Meta no deja leer los datos de la página sin permisos extra; los mensajes funcionan igual)";
  }
  throw ultimo;
}

module.exports = { graph, firmaValida, parsear, probarToken, VERSION };
