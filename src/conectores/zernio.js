// Zernio (https://zernio.com): API unificada que ya tiene los permisos de Meta.
// Conectás tu página de Facebook, tu Instagram y tu WhatsApp en Zernio, pegás la API key acá
// y los mensajes de cualquier persona llegan a la bandeja (y se responden desde el panel).
// Las 2 primeras cuentas conectadas en Zernio son gratis.
//
// API: https://docs.zernio.com · base https://zernio.com/api/v1 · Authorization: Bearer sk_…
const crypto = require("crypto");
const { cifrar } = require("../helpers/cifrado");
const concesionaria = require("../helpers/concesionaria");

const BASE = () => (process.env.ZERNIO_BASE_URL || "https://zernio.com/api/v1").replace(/\/$/, "");

async function api(apiKey, ruta, { metodo = "GET", datos } = {}) {
  const r = await fetch(`${BASE()}/${ruta}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${apiKey}`, ...(datos ? { "Content-Type": "application/json" } : {}) },
    body: datos ? JSON.stringify(datos) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const json = await r.json().catch(() => ({}));
  if (!r.ok || json.success === false) {
    if (r.status === 401) throw new Error("Zernio rechazó la API key: revisala en Zernio → Settings → API Keys");
    const detalle = json.error?.message || json.message || json.error || `Zernio respondió ${r.status}`;
    const e = new Error(typeof detalle === "string" ? detalle : JSON.stringify(detalle));
    e.status = r.status;
    throw e;
  }
  return json;
}

// Redes que se reciben por Zernio
const REDES = ["facebook", "instagram", "whatsapp"];
const NOMBRE_RED = { facebook: "Facebook", instagram: "Instagram", whatsapp: "WhatsApp" };

// Cuentas de Facebook, Instagram y WhatsApp conectadas en Zernio
// Todas las cuentas que ve la API key (solo las del workspace de Zernio donde se creó la key)
async function todas(apiKey) {
  // includeSandbox: también trae el WhatsApp de prueba de Zernio (número compartido) si está activo
  const r = await api(apiKey, "accounts?limit=100&excludeHidden=true&includeSandbox=true");
  return r.accounts || [];
}

async function cuentas(apiKey, lista = null) {
  return (lista || (await todas(apiKey)))
    .filter((c) => REDES.includes(String(c.platform).toLowerCase()))
    .filter((c) => c.isActive !== false && String(c.status || "connected") !== "disconnected")
    .map((c) => ({
      id: c._id || c.id,
      red: String(c.platform).toLowerCase(),
      nombre: c.displayName || c.metadata?.selectedPageName || c.metadata?.phoneNumber || c.username || c._id,
      usuario: c.username || null,
      reconectar: !!c.needsReconnection,
    }));
}

// La conversación se guarda como "idCuenta:idConversación" (hace falta para responder)
const separar = (externoId) => {
  const i = String(externoId).indexOf(":");
  return i > 0 ? { cuenta: externoId.slice(0, i), conversacion: externoId.slice(i + 1) } : { cuenta: null, conversacion: externoId };
};

const TIPOS = { image: "imagen", video: "video", audio: "audio", file: "documento", sticker: "sticker" };
const TEXTO_TIPO = { imagen: "📷 Imagen", video: "🎬 Video", audio: "🎤 Audio", documento: "📎 Documento", sticker: "Sticker" };

// ── WhatsApp a alguien que todavía no nos escribió (consultas de la web) ──
// Meta solo deja empezar la charla con una plantilla aprobada: {{1}} = nombre, {{2}} = lo que escribe el vendedor.
// Cuando el cliente contesta, se sigue con mensajes normales.
const PLANTILLA = {
  name: "consulta_web",
  language: "es_AR",
  texto: `Hola {{1}}, te escribimos de ${concesionaria.nombre} por la consulta que hiciste en nuestra página web.\n\n{{2}}\n\nRespondé este mensaje y seguimos hablando por acá.`,
};
const textoPlantilla = (nombre, texto) => PLANTILLA.texto.replace("{{1}}", () => nombre).replace("{{2}}", () => texto);
// Meta no acepta saltos de línea ni muchos espacios seguidos dentro de una variable
const enUnaLinea = (t) => String(t || "").replace(/\s+/g, " ").trim();

async function cuentaWhatsapp(cred) {
  const lista = (await cuentas(cred.apiKey)).filter((c) => c.red === "whatsapp");
  const cuenta = lista.find((c) => !c.reconectar) || lista[0];
  if (!cuenta) throw new Error("No hay ningún WhatsApp conectado en Zernio");
  return cuenta.id;
}

// "falta" | "PENDING" | "APPROVED" | "REJECTED"
async function estadoPlantilla(cred, cuenta) {
  const r = await api(cred.apiKey, `whatsapp/templates?accountId=${encodeURIComponent(cuenta)}&name=${PLANTILLA.name}`);
  return (r.templates || []).find((t) => t.name === PLANTILLA.name && t.language === PLANTILLA.language)?.status || "falta";
}

// Cuerpo del webhook message.received → mensaje normalizado (o null)
function parsear(cuerpo) {
  if (!cuerpo || cuerpo.event !== "message.received") return null;
  const m = cuerpo.message || {};
  const cuenta = cuerpo.account?.accountId || cuerpo.account?.id || m.accountId;
  const conversacion = cuerpo.conversation?.id || m.conversationId;
  const red = String(m.platform || cuerpo.account?.platform || "").toLowerCase();
  if (!cuenta || !conversacion || !REDES.includes(red)) return null;
  // Otra app maneja ese hilo (standby): no se procesa
  if (m.metadata?.standby) return null;

  const adj = (m.attachments || [])[0];
  const tipo = m.text ? "texto" : TIPOS[String(adj?.type || "").toLowerCase()] || "otro";
  const saliente = String(m.direction).toLowerCase() === "outgoing";
  const s = m.sender || {};
  // En WhatsApp el cliente se identifica por su número (no tiene @usuario)
  const telefono = red === "whatsapp" ? String(s.phone || s.phoneNumber || s.username || s.id || "").replace(/[^\d+]/g, "") || null : null;
  return {
    saliente,
    contacto: {
      externo_id: `${cuenta}:${conversacion}`,
      nombre: saliente ? null : s.name || (red === "whatsapp" ? telefono : s.username) || null,
      usuario: saliente || red === "whatsapp" ? null : s.username || null,
      telefono: saliente ? null : telefono,
      origen: red,
    },
    mensaje: {
      // El id de la plataforma coincide con el que devuelve el envío: así no se duplican los propios
      externo_id: String(m.platformMessageId || m.id || cuerpo.id),
      tipo,
      texto: m.text || TEXTO_TIPO[tipo] || "Mensaje",
      media_url: null, // los links de Meta vencen: no se guardan
    },
  };
}

// Firma de Zernio: HMAC-SHA256 del cuerpo crudo con el secreto, en hex
function firmaValida(rawBody, firma, secreto) {
  if (!secreto || !firma) return false;
  const esperada = crypto.createHmac("sha256", secreto).update(rawBody || "").digest("hex");
  const a = Buffer.from(String(firma).toLowerCase());
  const b = Buffer.from(esperada);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = {
  tipo: "zernio",
  nombre: "Zernio (Facebook, Instagram y WhatsApp)",
  webhook: "zernio",
  campos: [{ clave: "apiKey", etiqueta: "API key de Zernio", ayuda: "Zernio → Settings → API Keys (empieza con sk_)", secreto: true }],
  identificador: () => null,
  cuentas,
  parsear,
  firmaValida,
  textoPlantilla,

  async verPlantilla(cred) {
    return { estado: await estadoPlantilla(cred, await cuentaWhatsapp(cred)), texto: PLANTILLA.texto };
  },

  // La manda a revisar a Meta (tarda hasta 24 h). Si ya existe, no se crea otra
  async crearPlantilla(cred) {
    const cuenta = await cuentaWhatsapp(cred);
    let estado = await estadoPlantilla(cred, cuenta);
    if (estado === "falta") {
      const r = await api(cred.apiKey, "whatsapp/templates", {
        metodo: "POST",
        datos: {
          accountId: cuenta,
          name: PLANTILLA.name,
          category: "UTILITY",
          language: PLANTILLA.language,
          parameter_format: "POSITIONAL",
          components: [{ type: "body", text: PLANTILLA.texto, example: { body_text: [["José", "El Gol Trend que consultaste está disponible, ¿querés venir a verlo?"]] } }],
        },
      });
      estado = r.template?.status || "PENDING";
    }
    return { estado, texto: PLANTILLA.texto };
  },

  // Primer mensaje por WhatsApp → { contacto_externo_id, externo_id, texto (como lo ve el cliente) }
  async iniciar(cred, { telefono, nombre, texto }) {
    const cuenta = await cuentaWhatsapp(cred);
    const estado = await estadoPlantilla(cred, cuenta);
    if (estado !== "APPROVED") {
      throw new Error(
        estado === "PENDING"
          ? "Meta todavía está revisando la plantilla de WhatsApp (tarda hasta 24 h). Cuando la apruebe vas a poder escribirle desde acá."
          : estado === "falta"
            ? "Falta crear la plantilla de WhatsApp: el superadmin la crea en Canales → Zernio."
            : "La plantilla de WhatsApp no está aprobada por Meta. Revisala en Canales → Zernio."
      );
    }
    const params = [enUnaLinea(nombre) || "cliente", enUnaLinea(texto)];
    const r = await api(cred.apiKey, "inbox/conversations", {
      metodo: "POST",
      datos: { accountId: cuenta, participantId: telefono, templateName: PLANTILLA.name, templateLanguage: PLANTILLA.language, templateParams: params },
    });
    if (!r.data?.conversationId) throw new Error("Zernio no devolvió la conversación de WhatsApp");
    return { contacto_externo_id: `${cuenta}:${r.data.conversationId}`, externo_id: r.data.messageId || null, texto: textoPlantilla(...params) };
  },

  async probar(cred) {
    const todasLasCuentas = await todas(cred.apiKey);
    const lista = await cuentas(cred.apiKey, todasLasCuentas);
    if (!lista.length) {
      // Dice qué ve la key, para saber si falta conectar o si la key es de otro workspace
      const otras = [...new Set(todasLasCuentas.map((c) => c.platform))];
      throw new Error(
        otras.length
          ? `La API key funciona, pero en ese workspace de Zernio solo hay: ${otras.join(", ")}. Conectá Facebook, Instagram o WhatsApp en Connections.`
          : "La API key funciona, pero en el workspace de Zernio donde la creaste no hay ninguna cuenta conectada. Conectalas en Connections, o creá la key en el workspace donde ya las tenés (botón Switch, arriba a la izquierda en Zernio)."
      );
    }
    const avisos = lista.filter((c) => c.reconectar).map((c) => c.nombre);
    const texto = lista.map((c) => `${NOMBRE_RED[c.red]}: ${c.usuario && c.red !== "whatsapp" ? "@" + c.usuario : c.nombre}`).join(" · ");
    return avisos.length ? `${texto} (⚠️ reconectá en Zernio: ${avisos.join(", ")})` : texto;
  },

  // Responder una conversación. Fuera de las 24 h:
  //   Facebook / Instagram → si responde una persona, Meta permite hasta 7 días con la etiqueta HUMAN_AGENT.
  //   WhatsApp → solo con una plantilla aprobada por Meta (no se puede responder texto libre).
  async enviar(cred, contacto, texto, { autor } = {}) {
    const { cuenta, conversacion } = separar(contacto.externo_id);
    if (!cuenta) throw new Error("Conversación de Zernio sin cuenta asociada");
    const ruta = `inbox/conversations/${encodeURIComponent(conversacion)}/messages`;
    try {
      const r = await api(cred.apiKey, ruta, { metodo: "POST", datos: { accountId: cuenta, message: texto } });
      return { externo_id: r.data?.messageId || null };
    } catch (e) {
      const ventana = /24|window|ventana|outside|allowed|re-?engagement|131047/i.test(e.message);
      if (ventana && contacto.origen === "whatsapp") {
        throw new Error("WhatsApp: pasaron más de 24 h desde el último mensaje del cliente. Solo se le puede escribir con una plantilla aprobada (o esperar a que vuelva a escribir).");
      }
      if (!ventana || autor !== "agente") throw e;
      const r = await api(cred.apiKey, ruta, {
        metodo: "POST",
        datos: { accountId: cuenta, message: texto, messagingType: "MESSAGE_TAG", messageTag: "HUMAN_AGENT" },
      });
      return { externo_id: r.data?.messageId || null };
    }
  },

  // Al guardar la API key: crea (o actualiza) el webhook en Zernio apuntando a este panel.
  // El secreto de la firma lo genera el panel y queda guardado (cifrado) con la API key.
  async conectar(canal, cred) {
    const appUrl = (process.env.APP_URL || "").replace(/\/$/, "");
    if (!appUrl.startsWith("https://")) {
      throw new Error("Zernio necesita la dirección pública https de la web: completá APP_URL en el .env y reiniciá");
    }
    const url = `${appUrl}/webhooks/zernio/${canal.id}`;
    const secreto = cred.webhookSecret || crypto.randomBytes(24).toString("hex");
    const datos = { name: "Panel Emanuel Gimenez", url, secret: secreto, events: ["message.received"], isActive: true };

    const existentes = await api(cred.apiKey, "webhooks/settings").catch(() => ({}));
    const lista = existentes.webhooks || existentes.data || [];
    const previo = (Array.isArray(lista) ? lista : []).find((w) => w.url === url);
    if (previo) await api(cred.apiKey, "webhooks/settings", { metodo: "PUT", datos: { webhookId: previo._id || previo.id, ...datos } });
    else await api(cred.apiKey, "webhooks/settings", { metodo: "POST", datos });

    if (secreto !== cred.webhookSecret) await canal.update({ credenciales: cifrar({ ...cred, webhookSecret: secreto }) });
    return "webhook";
  },
};
