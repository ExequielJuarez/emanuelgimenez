// Tiempo real (WebSockets con socket.io): el panel recibe al instante cada mensaje
// nuevo, sin recargar. Solo se conectan administradores con sesión iniciada.
const { Server } = require("socket.io");

let io = null;

function iniciar(servidor, sesion) {
  io = new Server(servidor, { serveClient: true });
  // Comparte la sesión de Express: así se sabe si quien se conecta es admin
  io.engine.use(sesion);
  io.use((socket, next) => {
    const usuario = socket.request.session?.usuarioLogueado;
    if (!usuario) return next(new Error("sin-sesion"));
    socket.data.usuario = usuario;
    next();
  });
  io.on("connection", (socket) => socket.join("admins"));
  return io;
}

// Avisa a todos los paneles abiertos
function emitir(evento, datos) {
  if (io) io.to("admins").emit(evento, datos);
}

module.exports = { iniciar, emitir };
