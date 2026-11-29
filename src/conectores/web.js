// Consultas del formulario "Consultar con asesor" de la web.
// No es una plataforma de chat: cada consulta entra a Mensajes como un mensaje,
// y se responde por WhatsApp o por teléfono (no hay forma de contestar en la web).
module.exports = {
  tipo: "web",
  nombre: "Consultas de la web",
  campos: [],
  identificador: () => null,

  async probar() {
    return "Las consultas de la web entran solas";
  },

  async enviar() {
    throw new Error("Las consultas de la web se responden por WhatsApp o por teléfono");
  },
};
