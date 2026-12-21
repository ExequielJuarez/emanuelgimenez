// Subida del Excel de stock (campo "excel"): queda en memoria, no se guarda en el disco
const multer = require("multer");

const subir = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, archivo, listo) => {
    const ok = /\.xlsx$/i.test(archivo.originalname);
    listo(ok ? null : new Error("Subí el archivo de Excel (.xlsx)."), ok);
  },
}).single("excel");

module.exports = (req, res, next) =>
  subir(req, res, (err) => {
    if (!err) return next();
    req.session.flash = err.code === "LIMIT_FILE_SIZE" ? "El Excel pesa demasiado (máximo 5 MB)." : err.message;
    req.session.flashTipo = "error";
    res.redirect("/admin/vehiculos");
  });
