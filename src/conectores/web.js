// Consultas del formulario "Consultar con asesor" de la web.
// No es una plataforma de chat: cada consulta entra a Mensajes como un mensaje,
// y se contesta por el WhatsApp de la empresa (mensajeriaService.contestarConsulta).
module.exports = {
  tipo: "web",
  nombre: "Consultas de la web",
  campos: [],
  identificador: () => null,

  async probar() {
    return "Las consultas de la web entran solas";
  },

  async enviar() {
    throw new Error("Las consultas de la web se contestan por WhatsApp");
  },
};
