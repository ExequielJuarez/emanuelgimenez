// Carga el stock desde el Excel de la concesionaria (hojas "0 KM" y "Usados").
// Uso:
//   npm run db:stock -- "ruta/al/Stock.xlsx"               → agrega los que falten y los publica
//   npm run db:stock -- "ruta/al/Stock.xlsx" --reemplazar  → además oculta de la web los que ya no están en el Excel
//   npm run db:stock -- "ruta/al/Stock.xlsx" --sin-publicar → los carga ocultos (para revisarlos antes)
// No borra nada. También se puede hacer desde el panel: Vehículos → Importar Excel.
require("dotenv").config({ quiet: true });
const fs = require("fs");
const db = require("../src/model/database/models");
const actualizar = require("../src/model/database/actualizar");
const stockExcel = require("../src/services/stockExcelService");

(async () => {
  const archivo = process.argv.slice(2).find((a) => !a.startsWith("--"));
  if (!archivo || !fs.existsSync(archivo)) {
    console.error('❌ Indicá el Excel: npm run db:stock -- "Stock excel 0KM - USADOS.xlsx"');
    process.exit(1);
  }
  try {
    await db.sequelize.authenticate();
    await actualizar();
    const r = await stockExcel.importar(fs.readFileSync(archivo), {
      publicar: !process.argv.includes("--sin-publicar"),
      reemplazar: process.argv.includes("--reemplazar"),
    });
    console.log(`✅ Leídos: ${r.leidos} · nuevos: ${r.nuevos} · ya estaban: ${r.yaEstaban}${r.ocultados ? ` · ocultados: ${r.ocultados}` : ""}`);
    if (r.sinAnio.length) console.log(`⚠️  Sin año (quedaron ocultos, completalos en el panel): ${r.sinAnio.join(" · ")}`);
    console.log("   Cargales precio, kilómetros y fotos en el panel (Vehículos).");
    process.exit(0);
  } catch (e) {
    console.error("❌ No se pudo importar:", e.message);
    process.exit(1);
  }
})();
