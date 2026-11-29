// Facebook Messenger (página de Facebook)
const { graph, probarToken } = require("./meta");

module.exports = {
  tipo: "facebook",
  nombre: "Facebook",
  webhook: "meta",
  campos: [
    { clave: "pageId", etiqueta: "ID de la página", ayuda: "Página de Facebook → Información → ID de la página" },
    { clave: "pageToken", etiqueta: "Token de acceso de la página", ayuda: "Meta for Developers → Messenger → Configuración → Tokens de acceso", secreto: true },
  ],
  identificador: (cred) => cred.pageId,

  // Prueba el token sin exigir permisos que la mensajería no necesita
  // (como pages_read_engagement) y controla que sea de la página indicada.
  async probar(cred) {
    const t = { token: cred.pageToken };
    return probarToken([
      // 1) Datos de la página (si la app tiene permiso de lectura)
      async () => {
        const r = await graph("me?fields=id,name", t);
        if (String(r.id) !== String(cred.pageId)) {
          const e = new Error(`El token es de otra página (ID ${r.id}${r.name ? `, ${r.name}` : ""}), no de ${cred.pageId}`);
          e.esPropio = true;
          throw e;
        }
        return `Página: ${r.name || r.id}`;
      },
      // 2) Apps suscriptas a la página (usa el permiso con el que se suscribió a los mensajes)
      async () => {
        const r = await graph(`${cred.pageId}/subscribed_apps`, t);
        const n = (r.data || []).length;
        return `Página ${cred.pageId} · ${n ? "suscripta a los mensajes" : "⚠️ sin apps suscriptas: revisá las suscripciones del webhook"}`;
      },
    ]);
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
