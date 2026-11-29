// Carga el chatbot "Asistente de ventas" (el mismo de los datos de prueba) en una
// base que ya está funcionando, sin borrar nada. Si ya existe un bot con ese
// nombre, no hace nada.
//
//   npm run db:chatbot

require("dotenv").config({ quiet: true });
const db = require("../src/model/database/models");
const chatbotService = require("../src/services/chatbotService");

const NOMBRE = "Asistente de ventas";

const BOT = {
  nombre: NOMBRE,
  activo: true,
  canales: [], // todos
  pausa_minutos: 60,
  bienvenida:
    "¡Hola {nombre}! 👋 Gracias por escribir a Emanuel Gimenez Automotores. Escribí *stock* para ver las unidades, *financiación* para las cuotas o *asesor* para hablar con una persona.",
  respuesta_defecto: "No entendí tu consulta 🤔. Podés escribir *stock*, *financiación*, *usado*, *horarios* o *asesor*.",
  palabras_humano: "asesor, humano, persona, vendedor",
  respuesta_humano: "¡Listo! Un asesor te responde en breve por este mismo chat. 🙌",
  reglas: [
    { palabras: "hola, buenas, buen dia, buenas tardes, buenas noches", respuesta: "¡Hola {nombre}! ¿En qué te podemos ayudar? Escribí *stock* para ver las unidades disponibles." },
    { palabras: "stock, autos, unidades, disponibles, precio, precios, catalogo, cuanto sale, cuanto cuesta, valor, modelos", respuesta: "Estas son las unidades disponibles hoy 🚗\n\n{stock}\n\nPara consultar por alguna, escribí *asesor*." },
    { palabras: "financiacion, financiar, cuotas, credito, prestamo", respuesta: "Financiamos hasta en *48 cuotas fijas* 💳. Decinos qué unidad te interesa y un asesor te arma el plan." },
    { palabras: "usado, permuta, entregar, vender, tasacion, cotizar", respuesta: "Tomamos tu usado en parte de pago 🔑 con la mejor tasación y gestoría propia. Mandanos marca, modelo, año y kilómetros." },
    { palabras: "horario, horarios, direccion, donde estan, ubicacion, abren", respuesta: "Atendemos {horarios} 🕘" },
  ].map((r) => ({ ...r, coincidencia: "contiene", activa: true })),
};

(async () => {
  try {
    await require("../src/model/database/actualizar")(); // por si faltan las tablas
    if (await db.Chatbot.findOne({ where: { nombre: NOMBRE } })) {
      console.log(`ℹ️  Ya existe el chatbot "${NOMBRE}": no se cambió nada.`);
    } else {
      const id = await chatbotService.guardar(null, BOT);
      console.log(`✅ Chatbot "${NOMBRE}" creado (id ${id}) y activo en todos los canales.`);
      console.log("   Editalo en /admin/chatbots");
    }
  } catch (e) {
    console.error("❌", e.message);
    process.exitCode = 1;
  } finally {
    await db.sequelize.close();
  }
})();
