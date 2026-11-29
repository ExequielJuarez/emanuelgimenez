// Al arrancar la app: crea las tablas que falten (por ejemplo las de mensajería
// en una base instalada antes de que existieran) y agrega columnas nuevas.
// No borra ni modifica datos.
const fs = require("fs");
const path = require("path");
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
  const sql = fs.readFileSync(path.join(__dirname, "../../../database/mensajeria.sql"), "utf8");
  // Se ejecuta sentencia por sentencia (sin los comentarios)
  const sentencias = sql
    .replace(/^\s*--.*$/gm, "")
    .replace(/--[^\n']*$/gm, "")
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const s of sentencias) await db.sequelize.query(s);

  // ── Cambios para bases creadas con versiones anteriores ──
  // Canal "zernio" (Facebook e Instagram a través de Zernio)
  await db.sequelize.query(
    "ALTER TABLE canal MODIFY tipo ENUM('whatsapp', 'instagram', 'facebook', 'telegram', 'zernio') NOT NULL"
  );
  if (!(await existeColumna("contacto", "origen"))) {
    await db.sequelize.query("ALTER TABLE contacto ADD COLUMN origen VARCHAR(20) NULL AFTER usuario");
  }

  // Canal de Zernio (Facebook e Instagram sin pasar la revisión de Meta)
  if ((await db.Canal.count({ where: { tipo: "zernio" } })) === 0) {
    await db.Canal.create({ tipo: "zernio", nombre: "Zernio", estado: "demo" });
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
};
