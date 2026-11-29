// Instagram Direct (cuenta profesional vinculada a una página de Facebook)
const { graph, probarToken } = require("./meta");

module.exports = {
  tipo: "instagram",
  nombre: "Instagram",
  webhook: "meta",
  campos: [
    { clave: "igUserId", etiqueta: "ID de la cuenta de Instagram", ayuda: "Meta for Developers → Instagram → cuenta profesional vinculada (Instagram Business Account ID)" },
    { clave: "pageToken", etiqueta: "Token de acceso de la página", ayuda: "Token de la página de Facebook vinculada a la cuenta de Instagram", secreto: true },
  ],
  identificador: (cred) => cred.igUserId,

  // Si faltan permisos para leer el nombre de usuario, alcanza con que el token
  // pueda ver la cuenta (pedido mínimo: solo el id).
  async probar(cred) {
    const t = { token: cred.pageToken };
    return probarToken([
      async () => {
        const r = await graph(`${cred.igUserId}?fields=id,username`, t);
        return r.username ? `@${r.username}` : `Cuenta ${r.id}`;
      },
      async () => `Cuenta ${(await graph(`${cred.igUserId}?fields=id`, t)).id}`,
    ]);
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
