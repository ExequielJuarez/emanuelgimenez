// Todos los conectores. Cada uno sabe probar la conexión y enviar mensajes
// a su plataforma con la misma interfaz, así el resto del sistema no distingue.
module.exports = {
  whatsapp: require("./whatsapp"),
  instagram: require("./instagram"),
  facebook: require("./facebook"),
  telegram: require("./telegram"),
  zernio: require("./zernio"), // Facebook e Instagram a través de Zernio
  web: require("./web"), // consultas del formulario de la web
};
