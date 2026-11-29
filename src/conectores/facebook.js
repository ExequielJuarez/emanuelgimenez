// Facebook Messenger (página de Facebook)
const { graph } = require("./meta");

module.exports = {
  tipo: "facebook",
  nombre: "Facebook",
  webhook: "meta",
  campos: [
    { clave: "pageId", etiqueta: "ID de la página", ayuda: "Página de Facebook → Información → ID de la página" },
    { clave: "pageToken", etiqueta: "Token de acceso de la página", ayuda: "Meta for Developers → Messenger → Configuración → Tokens de acceso", secreto: true },
  ],
  identificador: (cred) => cred.pageId,

  async probar(cred) {
    const r = await graph(`${cred.pageId}?fields=name`, { token: cred.pageToken });
    return `Página: ${r.name}`;
  },

  async enviar(cred, contacto, texto) {
    const r = await graph("me/messages", {
      token: cred.pageToken,
      metodo: "POST",
      datos: { recipient: { id: contacto.externo_id }, messaging_type: "RESPONSE", message: { text: texto } },
    });
    return { externo_id: r.message_id || null };
  },

  // Nombre de quien escribe (si Meta lo permite)
  async perfil(cred, externoId) {
    const r = await graph(`${externoId}?fields=first_name,last_name`, { token: cred.pageToken });
    return { nombre: [r.first_name, r.last_name].filter(Boolean).join(" ") || null };
  },
};
