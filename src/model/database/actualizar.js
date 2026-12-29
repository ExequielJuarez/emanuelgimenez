// Al arrancar la app: crea las tablas que falten (por ejemplo las de mensajería
// en una base instalada antes de que existieran) y agrega columnas nuevas.
// No borra ni modifica datos.
const fs = require("fs");
const path = require("path");
const bcrypt = require("bcryptjs");
const { Op } = require("sequelize");
const db = require("./models");

// ¿Existe la columna? (MySQL 8 no tiene "ADD COLUMN IF NOT EXISTS")
async function existeColumna(tabla, columna) {
  const [filas] = await db.sequelize.query(
    "SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?",
    { replacements: [tabla, columna] }
  );
  return filas.length > 0;
}

module.exports = async function actualizar() {
  // Tablas de mensajería y de seguimiento (CRM): se crean si faltan
  for (const archivo of ["mensajeria.sql", "seguimiento.sql"]) {
    const sql = fs.readFileSync(path.join(__dirname, "../../../database", archivo), "utf8");
    // Se ejecuta sentencia por sentencia (sin los comentarios)
    const sentencias = sql
      .replace(/^\s*--.*$/gm, "")
      .replace(/--[^\n']*$/gm, "")
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean);
    for (const s of sentencias) await db.sequelize.query(s);
  }

  // Seguimiento del cliente: etapa del embudo y ficha (columnas nuevas en contacto)
  const columnasFicha = [
    ["etapa", "ENUM('nuevo', 'contactado', 'visita', 'negociacion', 'vendido', 'perdido') NOT NULL DEFAULT 'nuevo'"],
    ["etapa_en", "DATETIME NULL"],
    ["motivo_perdida", "VARCHAR(160) NULL"],
    ["vehiculo_interes_id", "INT UNSIGNED NULL"],
    ["permuta", "VARCHAR(200) NULL"],
    ["financiacion", "TINYINT(1) NOT NULL DEFAULT 0"],
    ["etiquetas", "VARCHAR(255) NULL"],
    ["notas", "TEXT NULL"],
  ];
  for (const [columna, tipo] of columnasFicha) {
    if (!(await existeColumna("contacto", columna))) {
      await db.sequelize.query(`ALTER TABLE contacto ADD COLUMN ${columna} ${tipo}`);
    }
  }

  // ── Cambios para bases creadas con versiones anteriores ──
  // Canal "zernio" (Facebook e Instagram a través de Zernio)
  await db.sequelize.query(
    "ALTER TABLE canal MODIFY tipo ENUM('whatsapp', 'instagram', 'facebook', 'telegram', 'zernio', 'web') NOT NULL"
  );
  // Rol "empleado" y conversaciones asignadas a un empleado
  await db.sequelize.query("ALTER TABLE usuario MODIFY rol ENUM('admin', 'superadmin', 'empleado') NOT NULL DEFAULT 'admin'");
  if (!(await existeColumna("contacto", "asignado_a"))) {
    await db.sequelize.query("ALTER TABLE contacto ADD COLUMN asignado_a INT UNSIGNED NULL AFTER bot_pausado_hasta, ADD INDEX idx_contacto_asignado (asignado_a)");
  }
  if (!(await existeColumna("contacto", "origen"))) {
    await db.sequelize.query("ALTER TABLE contacto ADD COLUMN origen VARCHAR(20) NULL AFTER usuario");
  }

  // Canal de Zernio (Facebook e Instagram sin pasar la revisión de Meta)
  if ((await db.Canal.count({ where: { tipo: "zernio" } })) === 0) {
    await db.Canal.create({ tipo: "zernio", nombre: "Zernio", estado: "demo" });
  }

  // Consultas de la web → Mensajes
  if (!(await existeColumna("consulta", "contacto_id"))) {
    await db.sequelize.query("ALTER TABLE consulta ADD COLUMN contacto_id INT UNSIGNED NULL AFTER vehiculo_id");
  }
  if ((await db.Canal.count({ where: { tipo: "web" } })) === 0) {
    await db.Canal.create({ tipo: "web", nombre: "Consultas web", estado: "conectado" });
  }

  // Si la base es nueva y no tiene canales, se crean los 4 en modo demo
  if ((await db.Canal.count({ where: { tipo: ["whatsapp", "instagram", "facebook", "telegram"] } })) === 0) {
    await db.Canal.bulkCreate(
      [
        ["whatsapp", "WhatsApp"],
        ["instagram", "Instagram"],
        ["facebook", "Facebook"],
        ["telegram", "Telegram"],
      ].map(([tipo, nombre]) => ({ tipo, nombre, estado: "demo" }))
    );
  }

  // Consultas cuya conversación ya se borró en Mensajes: se borran también
  const [huerfanas] = await db.sequelize.query(
    "DELETE c FROM consulta c LEFT JOIN contacto t ON t.id = c.contacto_id WHERE c.contacto_id IS NOT NULL AND t.id IS NULL"
  );
  if (huerfanas?.affectedRows) console.log(`   🧹 ${huerfanas.affectedRows} consulta(s) de conversaciones borradas`);

  // Las consultas que todavía no están en Mensajes se pasan (con su fecha; solo las "nuevas" quedan sin leer)
  const mensajeria = require("../../services/mensajeriaService");
  const pendientes = await db.Consulta.findAll({ where: { contacto_id: null }, order: [["creado_en", "ASC"], ["id", "ASC"]] });
  for (const c of pendientes) await mensajeria.consulta(c, { fecha: c.creado_en, leido: c.estado !== "nueva" });
  if (pendientes.length) console.log(`   📩 ${pendientes.length} consulta(s) pasadas a Mensajes`);

  // Mensajes nuevos = los que todavía no contestó una persona. Antes se marcaban como leídos con solo abrir
  // el chat: se recuperan los de los últimos 30 días que siguen sin respuesta.
  await db.sequelize.query(
    `UPDATE contacto c
       JOIN canal k ON k.id = c.canal_id
       JOIN (SELECT m.contacto_id, COUNT(*) AS n
               FROM mensaje m
               LEFT JOIN (SELECT contacto_id, MAX(id) AS id FROM mensaje
                           WHERE autor = 'agente' AND estado <> 'error' GROUP BY contacto_id) r ON r.contacto_id = m.contacto_id
              WHERE m.direccion = 'entrante' AND m.id > COALESCE(r.id, 0) AND m.creado_en > ?
              GROUP BY m.contacto_id) x ON x.contacto_id = c.id
        SET c.no_leidos = x.n
      WHERE c.no_leidos < x.n
        AND ((k.tipo <> 'web' AND c.etapa IN ('nuevo', 'contactado', 'visita', 'negociacion')) OR (k.tipo = 'web' AND c.etapa = 'nuevo'))`,
    { replacements: [new Date(Date.now() - 30 * 86400000)] }
  );

  await superadmin();
};

// Usuario superadmin (el único que ve Clientes, Canales y Chatbots).
// Se crea con SUPERADMIN_USUARIO y SUPERADMIN_CLAVE del .env (la clave no se guarda en el código).
async function superadmin() {
  const email = String(process.env.SUPERADMIN_USUARIO || "").toLowerCase().trim();
  const clave = process.env.SUPERADMIN_CLAVE;
  if (!email || !clave) return;
  const existe = await db.Usuario.findOne({ where: { email } });
  if (existe) {
    if (existe.rol !== "superadmin") await existe.update({ rol: "superadmin" });
    return;
  }
  await db.Usuario.create({ nombre: process.env.SUPERADMIN_NOMBRE || "Velta Web", email, clave: await bcrypt.hash(clave, 10), rol: "superadmin" });
  // El resto de los usuarios pasan a ser administradores comunes
  await db.Usuario.update({ rol: "admin" }, { where: { email: { [Op.ne]: email } } });
  console.log(`   👑 Superadmin creado: ${email}`);
}
