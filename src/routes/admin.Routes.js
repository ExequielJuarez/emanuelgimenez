const express = require("express");
const router = express.Router();

const soloAdmin = require("../middlewares/soloAdmin");
const soloSuperadmin = require("../middlewares/soloSuperadmin");
const soloEmpleadoPermitido = require("../middlewares/soloEmpleadoPermitido");
const soloInvitados = require("../middlewares/soloInvitados");
const limiteLogin = require("../middlewares/limiteLogin");
const subirImagenes = require("../middlewares/subirImagenes");
const subirExcel = require("../middlewares/subirExcel");
const vehiculoValidator = require("../validations/vehiculoValidator");
const auth = require("../controllers/authController");
const admin = require("../controllers/adminController");
const clientes = require("../controllers/clientesAdminController");
const consultaService = require("../services/consultaService");
const mensajeria = require("../services/mensajeriaService");
const mensajes = require("../controllers/mensajesAdminController");
const canales = require("../controllers/canalesAdminController");
const chatbots = require("../controllers/chatbotsAdminController");
const equipo = require("../controllers/equipoAdminController");
const crm = require("../controllers/crmAdminController");
const vendedores = require("../controllers/vendedoresAdminController");
const seguimientoService = require("../services/seguimientoService");

// El panel no se indexa en buscadores ni se guarda en caché
router.use((req, res, next) => {
  res.set("X-Robots-Tag", "noindex, nofollow");
  res.set("Cache-Control", "no-store");
  next();
});

// ── Ingreso ────────────────────────────────────────────────
router.get("/login", soloInvitados, auth.formulario);
router.post("/login", soloInvitados, limiteLogin.frenar, auth.ingresar);
router.post("/logout", auth.salir);

// Todo lo de abajo requiere haber iniciado sesión
router.use(soloAdmin);

// Empleados: solo Mensajes (sus conversaciones), cambiar el estado de una consulta desde el chat y Mi cuenta
router.use(soloEmpleadoPermitido);

// Consultas y mensajes sin leer (números en el menú; un empleado ve solo los suyos)
router.use(async (req, res, next) => {
  try {
    const empleado = res.locals.usuario.rol === "empleado";
    res.locals.consultasNuevas = empleado ? 0 : await consultaService.nuevas();
    res.locals.mensajesNoLeidos = await mensajeria.noLeidosTotal(empleado ? res.locals.usuario.id : null);
    // Recordatorios vencidos o de hoy (número en "Seguimiento")
    res.locals.recordatoriosHoy = await seguimientoService.pendientesHoy(res.locals.usuario);
    next();
  } catch (error) {
    next(error);
  }
});

router.get("/", admin.dashboard);

// ── Vehículos ──────────────────────────────────────────────
router.get("/vehiculos", admin.vehiculos);
router.get("/vehiculos/nuevo", admin.nuevo);
router.post("/vehiculos/importar", subirExcel, admin.importarExcel);
router.post("/vehiculos", subirImagenes, vehiculoValidator, admin.crear);
router.get("/vehiculos/:id/editar", admin.editar);
router.put("/vehiculos/:id", subirImagenes, vehiculoValidator, admin.actualizar);
router.patch("/vehiculos/:id/:campo", admin.alternar);
router.delete("/vehiculos/:id", admin.eliminar);

// ── Consultas ──────────────────────────────────────────────
// Las consultas se ven en Mensajes (filtro "Consultas web")
router.get("/consultas", (req, res) => res.redirect("/admin/mensajes?canal=web"));
router.patch("/consultas/:id", admin.actualizarConsulta);
router.delete("/consultas/:id", admin.eliminarConsulta);

// ── Fotos de clientes (sección "Clientes" del inicio) ──────
// Solo superadmin
router.get("/clientes", soloSuperadmin, clientes.ver);
router.post("/clientes", soloSuperadmin, subirImagenes.clientes, clientes.subir);
router.patch("/clientes/:id/mover", soloSuperadmin, clientes.mover);
router.patch("/clientes/:id", soloSuperadmin, clientes.actualizar);
router.delete("/clientes/:id", soloSuperadmin, clientes.eliminar);

// ── Mensajería unificada ───────────────────────────────────
router.get("/mensajes", mensajes.bandeja);
router.get("/api/conversaciones", mensajes.conversaciones);
router.get("/api/conversaciones/:id/mensajes", mensajes.mensajes);
router.post("/api/conversaciones/:id/mensajes", mensajes.enviar);
router.patch("/api/conversaciones/:id/bot", mensajes.bot);
router.patch("/api/conversaciones/:id/asignar", mensajes.asignar);
router.delete("/api/conversaciones/:id", mensajes.eliminar);
router.post("/api/simular", soloSuperadmin, mensajes.simular);

// ── Reparto de chats y respuestas de los vendedores (administradores) ──
router.get("/asignar", vendedores.asignar);
router.post("/api/asignar", vendedores.asignarVarios);
router.get("/respuestas", vendedores.respuestas);

// ── Seguimiento de clientes (CRM) ──────────────────────────
router.get("/api/conversaciones/:id/ficha", crm.ficha);
router.patch("/api/conversaciones/:id/ficha", crm.guardarFicha);
router.post("/api/conversaciones/:id/recordatorios", crm.crearRecordatorio);
router.patch("/api/recordatorios/:id", crm.marcarRecordatorio);
router.delete("/api/recordatorios/:id", crm.eliminarRecordatorio);
router.get("/seguimiento", crm.tablero);

// ── Ventas y estadísticas (administradores) ────────────────
router.get("/ventas", crm.ventas);
router.post("/ventas", crm.crearVenta);
router.delete("/ventas/:id", crm.eliminarVenta);
router.get("/estadisticas", crm.estadisticas);

// ── Canales y chatbots: solo superadmin ────────────────────
router.use(["/canales", "/chatbots", "/api/chatbots"], soloSuperadmin);

// ── Canales (WhatsApp, Instagram, Facebook, Telegram) ──────
router.get("/canales", canales.ver);
router.post("/canales/:id", canales.guardar);
router.post("/canales/:id/probar", canales.probar);
router.get("/canales/:id/plantilla", canales.plantilla);
router.post("/canales/:id/plantilla", canales.plantilla);
router.post("/canales/:id/desconectar", canales.desconectar);
router.patch("/canales/:id/activo", canales.alternar);

// ── Chatbots ───────────────────────────────────────────────
router.get("/chatbots", chatbots.lista);
router.get("/chatbots/nuevo", chatbots.nuevo);
router.post("/chatbots", chatbots.guardar);
router.get("/chatbots/:id/editar", chatbots.editar);
router.put("/chatbots/:id", chatbots.guardar);
router.patch("/chatbots/:id/activo", chatbots.alternar);
router.delete("/chatbots/:id", chatbots.eliminar);
router.post("/api/chatbots/:id/probar", chatbots.probar);

// ── Equipo: empleados a los que se les asignan conversaciones ──
router.get("/equipo", equipo.ver);
router.post("/equipo", equipo.crear);
router.post("/equipo/:id/clave", equipo.clave);
router.delete("/equipo/:id", equipo.eliminar);

// ── Mi cuenta ──────────────────────────────────────────────
router.get("/cuenta", admin.cuenta);
router.post("/clave", auth.cambiarClave);
router.post("/nombre", auth.cambiarNombre);

module.exports = router;
