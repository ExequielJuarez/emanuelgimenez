// Instagram Direct (cuenta profesional vinculada a una página de Facebook)
const { graph } = require("./meta");

module.exports = {
  tipo: "instagram",
  nombre: "Instagram",
  webhook: "meta",
  campos: [
    { clave: "igUserId", etiqueta: "ID de la cuenta de Instagram", ayuda: "Meta for Developers → Instagram → cuenta profesional vinculada (Instagram Business Account ID)" },
    { clave: "pageToken", etiqueta: "Token de acceso de la página", ayuda: "Token de la página de Facebook vinculada a la cuenta de Instagram", secreto: true },
  ],
  identificador: (cred) => cred.igUserId,

  async probar(cred) {
    const r = await graph(`${cred.igUserId}?fields=username,name`, { token: cred.pageToken });
    return `@${r.username || r.name || cred.igUserId}`;
  },

  async enviar(cred, contacto, texto) {
    const r = await graph("me/messages", {
      token: cred.pageToken,
      metodo: "POST",
      datos: { recipient: { id: contacto.externo_id }, message: { text: texto } },
    });
    return { externo_id: r.message_id || null };
  },

  async perfil(cred, externoId) {
    const r = await graph(`${externoId}?fields=name,username`, { token: cred.pageToken });
    return { nombre: r.name || r.username || null, usuario: r.username || null };
  },
};
