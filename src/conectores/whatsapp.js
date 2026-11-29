// WhatsApp Business (Cloud API oficial de Meta)
const { graph } = require("./meta");

module.exports = {
  tipo: "whatsapp",
  nombre: "WhatsApp",
  webhook: "meta",
  campos: [
    { clave: "phoneNumberId", etiqueta: "Phone Number ID", ayuda: "Meta for Developers → tu app → WhatsApp → Configuración de la API" },
    { clave: "accessToken", etiqueta: "Token de acceso", ayuda: "Token permanente de un usuario del sistema (Business Manager)", secreto: true },
  ],
  identificador: (cred) => cred.phoneNumberId,

  async probar(cred) {
    const r = await graph(`${cred.phoneNumberId}?fields=display_phone_number,verified_name`, { token: cred.accessToken });
    return `${r.verified_name || "Número"} · ${r.display_phone_number || cred.phoneNumberId}`;
  },

  async enviar(cred, contacto, texto) {
    const r = await graph(`${cred.phoneNumberId}/messages`, {
      token: cred.accessToken,
      metodo: "POST",
      datos: { messaging_product: "whatsapp", recipient_type: "individual", to: contacto.externo_id, type: "text", text: { body: texto, preview_url: false } },
    });
    return { externo_id: r.messages?.[0]?.id || null };
  },
};
