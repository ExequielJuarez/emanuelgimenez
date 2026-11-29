const express = require("express");
const router = express.Router();

const inicioController = require("../controllers/inicioController");
const consultaController = require("../controllers/consultaController");
const consultaValidator = require("../validations/consultaValidator");
const kommoService = require("../services/kommoService");

// Botón de chat de Kommo (si está activo en el panel → Kommo)
router.use(async (req, res, next) => {
  try {
    res.locals.kommoBoton = await kommoService.botonPublico();
  } catch {
    res.locals.kommoBoton = null; // si falla la base, la web sigue sin el botón
  }
  next();
});

// ── INICIO (showroom: portada, destacados, stock y vender mi auto) ──
router.get("/", inicioController.inicio);

// Accesos directos a las secciones de la página
router.get("/vehiculos", (req, res) => res.redirect("/#vehiculos-disp"));
router.get("/vender", (req, res) => res.redirect("/#consignaciones"));

// ── CONSULTAS (modal "Consultar con asesor") ─────────────────
router.post("/consultas", consultaValidator, consultaController.crear);

module.exports = router;
