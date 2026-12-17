const bcrypt = require("bcryptjs");
const db = require("../model/database/models");

// Hash de una clave inventada: se compara igual cuando el email no existe,
// así el tiempo de respuesta no delata qué emails están registrados.
const HASH_FALSO = bcrypt.hashSync("clave-que-no-existe", 10);

module.exports = {
  // Devuelve los datos para la sesión, o null si el email o la clave no coinciden
  async autenticar(email, clave) {
    const usuario = await db.Usuario.findOne({ where: { email: String(email || "").toLowerCase().trim() } });
    const ok = await bcrypt.compare(String(clave || ""), usuario ? usuario.clave : HASH_FALSO);
    if (!usuario || !ok) return null;
    await usuario.update({ ultimo_acceso: new Date() });
    return { id: usuario.id, nombre: usuario.nombre, email: usuario.email, rol: usuario.rol };
  },

  async cambiarNombre(id, nombre) {
    await db.Usuario.update({ nombre }, { where: { id } });
  },

  async cambiarClave(id, actual, nueva) {
    const usuario = await db.Usuario.findByPk(id);
    if (!usuario || !(await bcrypt.compare(String(actual || ""), usuario.clave))) return false;
    await usuario.update({ clave: await bcrypt.hash(nueva, 10) });
    return true;
  },

  // ── Equipo (lo maneja un administrador) ─────────────────
  // Todos los usuarios menos el superadmin, con cuántas conversaciones tiene cada uno
  async equipo() {
    const lista = await db.Usuario.findAll({
      where: { rol: ["admin", "empleado"] },
      attributes: ["id", "nombre", "email", "rol", "ultimo_acceso", "creado_en"],
      order: [["rol", "ASC"], ["nombre", "ASC"]],
    });
    const cuentas = await db.Contacto.findAll({
      attributes: ["asignado_a", [db.sequelize.fn("COUNT", db.sequelize.col("id")), "n"]],
      where: { asignado_a: lista.map((u) => u.id) },
      group: ["asignado_a"],
      raw: true,
    });
    const porUsuario = new Map(cuentas.map((c) => [c.asignado_a, Number(c.n)]));
    return lista.map((u) => ({ ...u.get({ plain: true }), conversaciones: porUsuario.get(u.id) || 0 }));
  },

  // Crea un empleado. Devuelve un texto de error o null si salió bien
  async crearEmpleado({ nombre, usuario, clave }) {
    nombre = String(nombre || "").trim().slice(0, 80);
    usuario = String(usuario || "").toLowerCase().trim();
    if (!nombre) return "Escribí el nombre del empleado.";
    if (!/^[a-z0-9._-]{3,40}$/.test(usuario)) return "El usuario tiene que tener entre 3 y 40 letras o números, sin espacios.";
    if (String(clave || "").length < 8) return "La clave tiene que tener al menos 8 caracteres.";
    if (await db.Usuario.count({ where: { email: usuario } })) return "Ya existe alguien con ese usuario.";
    await db.Usuario.create({ nombre, email: usuario, clave: await bcrypt.hash(clave, 10), rol: "empleado" });
    return null;
  },

  // Un administrador le pone una clave nueva a un empleado (por si se la olvidó)
  async nuevaClaveEmpleado(id, clave) {
    if (String(clave || "").length < 8) return "La clave tiene que tener al menos 8 caracteres.";
    const [n] = await db.Usuario.update({ clave: await bcrypt.hash(clave, 10) }, { where: { id, rol: "empleado" } });
    return n ? null : "No se encontró el empleado.";
  },

  // Solo se borran empleados (los administradores no se pueden borrar desde el panel)
  async eliminarEmpleado(id) {
    return (await db.Usuario.destroy({ where: { id, rol: "empleado" } })) > 0;
  },
};
