// Motor de chatbots: decide qué responder a un mensaje entrante.
//   1. Si pide hablar con una persona ("asesor") → avisa y pausa el bot.
//   2. Si es un contacto nuevo → mensaje de bienvenida.
//   3. La primera regla cuyas palabras coincidan → su respuesta.
//   4. Si nada coincide → respuesta por defecto.
// Variables en las respuestas: {nombre} {stock} {horarios}
const db = require("../model/database/models");
const concesionaria = require("../helpers/concesionaria");
const { precio } = require("../helpers/formato");

// Sin tildes, minúsculas y espacios simples: "¿Financiación?" → "financiacion"
const normalizar = (t) =>
  String(t || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

const lista = (t) => String(t || "").split(",").map(normalizar).filter(Boolean);

// Qué tan específica es la coincidencia (0 = no coincide): el largo de la palabra
// más larga de la frase que coincidió. Los saludos tienen palabras cortas, así que
// "financiacion" le gana a "buenas tardes" y "autos" a "hola".
function mejorCoincidencia(texto, palabras, modo = "contiene") {
  const t = normalizar(texto);
  let mejor = { largo: 0, frase: null };
  for (const p of lista(palabras)) {
    const ok = modo === "exacta" ? t === p : modo === "empieza" ? t === p || t.startsWith(p + " ") : ` ${t} `.includes(` ${p} `);
    const largo = ok ? Math.max(...p.split(" ").map((w) => w.length)) : 0;
    if (largo > mejor.largo) mejor = { largo, frase: p };
  }
  return mejor;
}
const coincide = (texto, palabras, modo) => mejorCoincidencia(texto, palabras, modo).largo > 0;

// Saludos: si la regla elegida solo coincidió por un saludo y el contacto es nuevo,
// alcanza con el mensaje de bienvenida (no se saluda dos veces).
const SALUDOS = ["hola", "holis", "buenas", "buen dia", "buenos dias", "buenas tardes", "buenas noches", "que tal", "saludos", "hey"];

// Lista de unidades publicadas para la variable {stock}
async function stockTexto() {
  const autos = await db.Vehiculo.findAll({
    where: { publicado: true },
    order: [["destacado", "DESC"], ["id", "ASC"]],
    limit: 12,
  });
  if (!autos.length) return "Por el momento no hay unidades publicadas.";
  return autos.map((v) => `• ${v.anio} ${v.marca} ${v.modelo} — ${precio(v.precio)}`).join("\n");
}

async function reemplazar(texto, { contacto }) {
  let t = String(texto || "");
  const nombre = String(contacto?.nombre || "").split(" ")[0];
  // Sin nombre: "¡Hola {nombre}!" queda "¡Hola!" (se quita el espacio que sobra)
  t = nombre ? t.replace(/\{nombre\}/g, nombre) : t.replace(/ ?\{nombre\}/g, "");
  t = t.replace(/\{horarios\}/g, `${concesionaria.horarios} y ${concesionaria.sabados.replace(/^S/, "s")}`);
  if (t.includes("{stock}")) t = t.replace(/\{stock\}/g, await stockTexto());
  return t.trim();
}

const usaCanal = (bot, canalId) => !bot.canales || String(bot.canales).split(",").map(Number).includes(Number(canalId));

// Bot activo para un canal (el primero que lo incluya)
async function botPara(canal) {
  const bots = await db.Chatbot.findAll({
    where: { activo: true },
    include: [{ model: db.ChatbotRegla, as: "reglas", where: { activa: true }, required: false }],
    order: [["id", "ASC"], [{ model: db.ChatbotRegla, as: "reglas" }, "orden", "ASC"]],
  });
  return bots.find((b) => usaCanal(b, canal.id)) || null;
}

// Lógica pura: dado un bot y un mensaje, qué contestar (sirve también para "probar")
async function decidir(bot, { texto, esNuevo, contacto }) {
  const respuestas = [];
  if (!bot) return { respuestas, derivar: false };

  if (bot.palabras_humano && coincide(texto, bot.palabras_humano)) {
    if (bot.respuesta_humano) respuestas.push(await reemplazar(bot.respuesta_humano, { contacto }));
    return { respuestas, derivar: true };
  }
  if (esNuevo && bot.bienvenida) respuestas.push(await reemplazar(bot.bienvenida, { contacto }));

  // Si coinciden varias reglas gana la de la palabra más específica (más larga);
  // si empatan, la que está más arriba.
  let regla = null;
  let mejor = { largo: 0, frase: null };
  for (const r of bot.reglas || []) {
    if (r.activa === false) continue;
    const m = mejorCoincidencia(texto, r.palabras, r.coincidencia);
    if (m.largo > mejor.largo) [regla, mejor] = [r, m];
  }
  if (regla) {
    const soloSaludo = esNuevo && bot.bienvenida && SALUDOS.includes(mejor.frase);
    if (!soloSaludo) respuestas.push(await reemplazar(regla.respuesta, { contacto }));
  } else if (!esNuevo && bot.respuesta_defecto) {
    respuestas.push(await reemplazar(bot.respuesta_defecto, { contacto }));
  }
  return { respuestas, derivar: false, regla: regla?.id || null };
}

module.exports = {
  normalizar,
  coincide,

  async responder({ canal, contacto, texto, esNuevo }) {
    return decidir(await botPara(canal), { texto, esNuevo, contacto });
  },

  // Minutos que se pausa el bot cuando contesta una persona
  async pausaPara(canal) {
    const bot = await botPara(canal);
    return bot ? bot.pausa_minutos : 0;
  },

  // "Probar" desde el panel: qué respondería el bot (sin enviar nada)
  async probar(id, { texto, esNuevo = false, nombre = "Juan" }) {
    const bot = await db.Chatbot.findByPk(id, {
      include: [{ model: db.ChatbotRegla, as: "reglas", required: false }],
      order: [[{ model: db.ChatbotRegla, as: "reglas" }, "orden", "ASC"]],
    });
    if (!bot) return null;
    return decidir(bot, { texto, esNuevo, contacto: { nombre } });
  },

  // ── Panel ───────────────────────────────────────────────
  async listar() {
    const bots = await db.Chatbot.findAll({
      include: [{ model: db.ChatbotRegla, as: "reglas", attributes: ["id"], required: false }],
      order: [["id", "ASC"]],
    });
    return bots.map((b) => ({ ...b.get({ plain: true }), cantidadReglas: b.reglas.length }));
  },

  async porId(id) {
    const b = await db.Chatbot.findByPk(id, {
      include: [{ model: db.ChatbotRegla, as: "reglas", required: false }],
      order: [[{ model: db.ChatbotRegla, as: "reglas" }, "orden", "ASC"]],
    });
    return b ? b.get({ plain: true }) : null;
  },

  // datos: campos del bot + reglas: [{palabras, coincidencia, respuesta, activa}]
  async guardar(id, datos) {
    const campos = {
      nombre: String(datos.nombre || "").trim().slice(0, 80) || "Chatbot",
      activo: !!datos.activo,
      canales: [].concat(datos.canales || []).map(Number).filter(Boolean).join(",") || null,
      bienvenida: String(datos.bienvenida || "").trim() || null,
      respuesta_defecto: String(datos.respuesta_defecto || "").trim() || null,
      palabras_humano: String(datos.palabras_humano || "").trim().slice(0, 255) || null,
      respuesta_humano: String(datos.respuesta_humano || "").trim() || null,
      pausa_minutos: Math.min(Math.max(parseInt(datos.pausa_minutos, 10) || 0, 0), 10080),
    };
    const reglas = (datos.reglas || [])
      .map((r) => ({
        palabras: String(r.palabras || "").trim().slice(0, 255),
        coincidencia: ["contiene", "exacta", "empieza"].includes(r.coincidencia) ? r.coincidencia : "contiene",
        respuesta: String(r.respuesta || "").trim(),
        activa: r.activa !== false && r.activa !== "0",
      }))
      .filter((r) => r.palabras && r.respuesta);

    return db.sequelize.transaction(async (t) => {
      let bot;
      if (id) {
        bot = await db.Chatbot.findByPk(id, { transaction: t });
        if (!bot) return null;
        await bot.update(campos, { transaction: t });
        await db.ChatbotRegla.destroy({ where: { chatbot_id: id }, transaction: t });
      } else {
        bot = await db.Chatbot.create(campos, { transaction: t });
      }
      await db.ChatbotRegla.bulkCreate(reglas.map((r, i) => ({ ...r, chatbot_id: bot.id, orden: i })), { transaction: t });
      return bot.id;
    });
  },

  async alternar(id) {
    const b = await db.Chatbot.findByPk(id);
    if (!b) return null;
    await b.update({ activo: !b.activo });
    return b.activo;
  },

  eliminar: async (id) => (await db.Chatbot.destroy({ where: { id } })) > 0,
};
