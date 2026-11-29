const express = require("express");
const router = express.Router();

const inicioController = require("../controllers/inicioController");
const consultaController = require("../controllers/consultaController");
const consultaValidator = require("../validations/consultaValidator");

// ── INICIO (portada, destacados, financiación, nosotros, ubicación) ──
router.get("/", inicioController.inicio);

// Catálogo completo con filtros · acceso directo a "Vender mi auto"
router.get("/vehiculos", inicioController.catalogo);
router.get("/vender", (req, res) => res.redirect("/#consignaciones"));

// ── CONSULTAS (modal "Consultar con asesor") ─────────────────
router.post("/consultas", consultaValidator, consultaController.crear);

module.exports = router;
