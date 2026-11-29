// Al arrancar la app: crea las tablas que falten (por ejemplo las de mensajería
// en una base instalada antes de que existieran). No borra ni modifica datos.
const fs = require("fs");
const path = require("path");
const db = require("./models");

module.exports = async function actualizar() {
  const sql = fs.readFileSync(path.join(__dirname, "../../../database/mensajeria.sql"), "utf8");
  // Se ejecuta sentencia por sentencia (sin los comentarios)
  const sentencias = sql
    .replace(/^\s*--.*$/gm, "")
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const s of sentencias) await db.sequelize.query(s);

  // Si la base es nueva y no tiene canales, se crean los 4 en modo demo
  if ((await db.Canal.count()) === 0) {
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
