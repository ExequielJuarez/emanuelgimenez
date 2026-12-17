// Tiempo real (WebSockets con socket.io): el panel recibe al instante cada mensaje
// nuevo, sin recargar. Solo se conectan usuarios del panel con sesión iniciada.
//   Sala "admins"      → administradores: ven todas las conversaciones
//   Sala "usuario:ID"  → cada empleado: solo las conversaciones que tiene asignadas
const { Server } = require("socket.io");

let io = null;

const salaDe = (usuario) => (usuario.rol === "empleado" ? `usuario:${usuario.id}` : "admins");

function iniciar(servidor, sesion) {
  io = new Server(servidor, { serveClient: true });
  // Comparte la sesión de Express: así se sabe quién se conecta y con qué rol
  io.engine.use(sesion);
  io.use((socket, next) => {
    const usuario = socket.request.session?.usuarioLogueado;
    if (!usuario) return next(new Error("sin-sesion"));
    socket.data.usuario = usuario;
    next();
  });
  io.on("connection", (socket) => socket.join(salaDe(socket.data.usuario)));
  return io;
}

// Avisa a una sala (por defecto, a los administradores)
function emitir(evento, datos, sala = "admins") {
  if (io) io.to(sala).emit(evento, datos);
}

module.exports = { iniciar, emitir, salaEmpleado: (id) => `usuario:${id}` };
