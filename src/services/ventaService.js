// Ventas: registrar la venta de un vehículo cierra el seguimiento del cliente
// (pasa a "Vendido") y alimenta facturación, comisiones y conversión.
const { Op } = require("sequelize");
const db = require("../model/database/models");

const FORMAS_PAGO = {
  contado: "Contado",
  financiado: "Financiado",
  permuta: "Con permuta",
  financiado_permuta: "Financiado + permuta",
};
// "46.500", "46500", "46500,50" o "46500.50" → número
function numero(v) {
  let s = String(v ?? "").trim().replace(/[^\d.,]/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", "."); // 46.500,50
  else if (/\.\d{3}(\.|$)/.test(s)) s = s.replace(/\./g, ""); // 46.500 (punto de miles)
  return Number(s) || 0;
}

// "2026-12" → primer y último día de ese mes
function rangoMes(mes) {
  const [a, m] = String(mes || "").split("-").map(Number);
  const hoy = new Date();
  const anio = a || hoy.getFullYear();
  const mesN = m || hoy.getMonth() + 1;
  const desde = `${anio}-${String(mesN).padStart(2, "0")}-01`;
  const fin = new Date(anio, mesN, 0).getDate();
  return { desde, hasta: `${anio}-${String(mesN).padStart(2, "0")}-${fin}`, clave: `${anio}-${String(mesN).padStart(2, "0")}` };
}

module.exports = {
  FORMAS_PAGO,
  rangoMes,

  async listar({ mes = "", vendedor = "" } = {}) {
    const r = rangoMes(mes);
    const where = { fecha: { [Op.between]: [r.desde, r.hasta] } };
    if (Number(vendedor)) where.vendedor_id = Number(vendedor);
    const lista = await db.Venta.findAll({
      where,
      include: [{ model: db.Usuario, as: "vendedor", attributes: ["id", "nombre"] }],
      order: [["fecha", "DESC"], ["id", "DESC"]],
    });
    const ventas = lista.map((v) => ({ ...v.get({ plain: true }), precio: Number(v.precio), comision: Number(v.comision) }));
    const totales = {
      cantidad: ventas.length,
      facturacion: ventas.reduce((s, v) => s + v.precio, 0),
      comisiones: ventas.reduce((s, v) => s + v.comision, 0),
    };
    // Por vendedor (para comisiones)
    const porVendedor = new Map();
    for (const v of ventas) {
      const clave = v.vendedor?.nombre || "Sin vendedor";
      const p = porVendedor.get(clave) || { nombre: clave, cantidad: 0, facturacion: 0, comisiones: 0 };
      p.cantidad += 1;
      p.facturacion += v.precio;
      p.comisiones += v.comision;
      porVendedor.set(clave, p);
    }
    return { ventas, totales, porVendedor: [...porVendedor.values()].sort((a, b) => b.facturacion - a.facturacion), mes: r.clave };
  },

  // Devuelve { venta } o { error }
  async crear(datos) {
    const vehiculoId = Number(datos.vehiculo_id) || null;
    const vehiculo = vehiculoId ? await db.Vehiculo.findByPk(vehiculoId) : null;
    const descripcion = vehiculo ? `${vehiculo.anio} ${vehiculo.marca} ${vehiculo.modelo}` : String(datos.vehiculo || "").trim().slice(0, 160);
    const contactoId = Number(datos.contacto_id) || null;
    const contacto = contactoId ? await db.Contacto.findByPk(contactoId) : null;
    const cliente = String(datos.cliente || contacto?.nombre || "").trim().slice(0, 120);
    const precio = numero(datos.precio);
    const fecha = String(datos.fecha || "").slice(0, 10) || new Date().toISOString().slice(0, 10);

    if (!cliente) return { error: "Escribí el nombre del cliente." };
    if (!descripcion) return { error: "Elegí el vehículo vendido (o escribilo)." };
    if (precio <= 0) return { error: "Poné el precio de venta." };
    if (!FORMAS_PAGO[datos.forma_pago]) return { error: "Elegí la forma de pago." };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return { error: "La fecha no es válida." };
    const vendedorId = Number(datos.vendedor_id) || null;
    if (vendedorId && !(await db.Usuario.count({ where: { id: vendedorId, rol: ["admin", "empleado"] } }))) {
      return { error: "Ese vendedor no está en el equipo." };
    }

    const venta = await db.Venta.create({
      contacto_id: contacto?.id || null,
      cliente,
      vehiculo_id: vehiculo?.id || null,
      vehiculo: descripcion,
      precio,
      forma_pago: datos.forma_pago,
      vendedor_id: vendedorId,
      comision: Math.max(0, numero(datos.comision)),
      fecha,
      notas: String(datos.notas || "").trim().slice(0, 500) || null,
    });
    // El cliente queda como vendido y el auto deja de verse en la web (si se pidió)
    if (contacto) await contacto.update({ etapa: "vendido", etapa_en: new Date(), motivo_perdida: null });
    if (vehiculo && datos.ocultar) await vehiculo.update({ publicado: false, destacado: false });
    return { venta };
  },

  async eliminar(id) {
    return (await db.Venta.destroy({ where: { id } })) > 0;
  },
};
