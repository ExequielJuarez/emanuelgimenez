require("dotenv").config({ quiet: true });
const express = require("express");
const path = require("path");
const http = require("http");
const session = require("express-session");
const methodOverride = require("method-override");

const app = express();
const indexRouter = require("./routes/index.Routes");
const adminRouter = require("./routes/admin.Routes");
const webhooksRouter = require("./routes/webhooks.Routes");
const tiempoReal = require("./tiempoReal");
const db = require("./model/database/models");

const produccion = process.env.NODE_ENV === "production";
// Render (y otros hostings) indican el puerto en PORT
const puerto = Number(process.env.PORT) || 3000;
// Por defecto escucha en todas las interfaces: así también se abre desde el celular
// (misma red Wi-Fi) con la IP de la compu. HOST=127.0.0.1 la deja solo para esta compu.
const host = process.env.HOST || "0.0.0.0";

app.use(express.static(path.join(__dirname, "../public"), { maxAge: produccion ? "7d" : 0 }));
app.get("/favicon.ico", (req, res) => res.redirect(301, "/img/favicon.svg"));
app.use(express.urlencoded({ extended: false }));
// Se guarda el cuerpo crudo: hace falta para verificar la firma de los webhooks de Meta
app.use(express.json({ limit: "1mb", verify: (req, res, buf) => (req.rawBody = buf) }));
// Formularios con PUT / DELETE: action="/ruta?_method=PUT"
app.use(methodOverride("_method"));

app.set("view engine", "ejs");
// Versión de CSS/JS: cambia en cada reinicio, así el navegador no usa archivos viejos de la caché
app.locals.v = Date.now().toString(36);
app.set("views", path.join(__dirname, "views"));
// Detrás del proxy https del hosting: necesario para que la cookie segura funcione
app.set("trust proxy", 1);

if (!process.env.SESSION_SECRET && produccion) {
  console.warn("⚠️  Falta SESSION_SECRET en las variables de entorno: usá una clave larga y secreta.");
}
const sesion = session({
  name: "eg.sid",
  secret: process.env.SESSION_SECRET || "clave-solo-para-desarrollo-local",
  resave: false,
  saveUninitialized: false,
  // "auto": cookie segura cuando la página se sirve por https, normal en localhost
  cookie: { secure: "auto", httpOnly: true, sameSite: "lax" },
});
app.use(sesion);

// Helpers disponibles en todas las vistas
app.locals.concesionaria = require("./helpers/concesionaria");
app.locals.formatoPrecio = require("./helpers/formato").precio;
app.locals.formatoPrecioAuto = require("./helpers/formato").precioAuto; // 0 → "Consultar precio"
app.locals.formatoKm = require("./helpers/formato").km;
app.locals.formatoFecha = require("./helpers/formato").fecha;
app.locals.icono = require("./helpers/iconos");
// Texto del motivo de consulta para una unidad: "2024 Toyota Hilux SRX (USD 46.500)"
app.locals.motivoVehiculo = (v) => `${v.anio} ${v.marca} ${v.modelo}${Number(v.precio) > 0 ? ` (${app.locals.formatoPrecio(v.precio)})` : ""}`;

app.use((req, res, next) => {
  res.locals.currentPath = req.path;
  // Dirección pública de la web (para la vista previa al compartir un link)
  res.locals.origen = (process.env.APP_URL || `${req.protocol}://${req.get("host")}`).replace(/\/+$/, "");
  // Mensaje de un solo uso (se muestra como aviso y se borra)
  res.locals.flash = req.session.flash || null;
  res.locals.flashTipo = req.session.flashTipo || "ok";
  delete req.session.flash;
  delete req.session.flashTipo;
  next();
});

// Webhooks de WhatsApp, Instagram, Facebook y Telegram (no usan sesión)
app.use("/webhooks", webhooksRouter);
app.use("/admin", adminRouter);
app.use("/", indexRouter);

// Página que no existe
app.use((req, res) => {
  if (req.accepts(["html", "json"]) === "json") return res.status(404).json({ ok: false, mensaje: "No encontrado" });
  res.status(404).render("error", {
    titulo: "Página no encontrada",
    mensaje: "La página que buscás no existe o cambió de lugar.",
    codigo: 404,
  });
});

// Error inesperado (por ejemplo, se cayó la base de datos)
app.use((err, req, res, next) => {
  console.error("❌", err);
  if (req.accepts(["html", "json"]) === "json") {
    return res.status(500).json({ ok: false, mensaje: "Error del servidor, probá de nuevo" });
  }
  res.status(500).render(
    "error",
    { titulo: "Algo salió mal", mensaje: "Tuvimos un problema. Probá de nuevo en unos minutos.", codigo: 500 },
    (error, html) => res.send(error ? "<h1>Algo salió mal</h1><p>Probá de nuevo en unos minutos.</p>" : html)
  );
});

// Arranca solo si hay conexión con la base de datos
db.sequelize
  .authenticate()
  // Crea las tablas de mensajería si faltan (no borra nada)
  .then(() => require("./model/database/actualizar")())
  .then(() => {
    console.log(`✅ Conectado a la base de datos "${db.sequelize.config.database}"`);
    // Servidor HTTP compartido por Express y los WebSockets (tiempo real)
    const servidor = http.createServer(app);
    tiempoReal.iniciar(servidor, sesion);
    servidor.listen(puerto, host, async () => {
      console.log(`🚗 Emanuel Gimenez Automotores corriendo en el puerto ${puerto}`);
      require("./helpers/red").avisoDeArranque(puerto, host).forEach((linea) => console.log(linea));
      console.log(`   🔐 Panel admin: http://localhost:${puerto}/admin`);
      console.log("💬 Canales de mensajería:");
      await require("./services/canalService").arrancar().catch((e) => console.error("   ❌", e.message));
    });
  })
  .catch((error) => {
    console.error("❌ No se pudo conectar con la base de datos:", error.message);
    console.error("   Revisá DB_HOST, DB_USER, DB_PASSWORD y DB_NAME en el .env y que MySQL esté encendido.");
    console.error("   Para crear las tablas y cargar el stock inicial: npm run db:instalar");
    process.exit(1);
  });
