// Moneda de los precios (el stock se publica en dólares)
const MONEDA = process.env.MONEDA || "USD";

// USD 46.900
const precio = (n) => `${MONEDA} ` + Number(n || 0).toLocaleString("es-AR", { maximumFractionDigits: 0 });

// Precio de un vehículo en la web: si está en 0 (sin cargar) dice "Consultar precio"
const precioAuto = (n) => (Number(n) > 0 ? precio(n) : "Consultar precio");

// 18.500 km
const km = (n) => Number(n).toLocaleString("es-AR") + " km";

// "2023 · 31.600 km" · "0 km" · solo el año si es usado y no tiene los km cargados
const anioKm = (v) => {
  if (v.condicion === "0km") return `${v.anio} · 0 km`;
  return Number(v.km) > 0 ? `${v.anio} · ${km(v.km)}` : `${v.anio}`;
};

// 24 nov 14:30 (para el panel)
const fecha = (f, conHora = true) =>
  new Date(f).toLocaleString("es-AR", {
    day: "2-digit",
    month: "short",
    ...(conHora ? { hour: "2-digit", minute: "2-digit" } : { year: "numeric" }),
    timeZone: "America/Argentina/Buenos_Aires",
  });

module.exports = { MONEDA, precio, precioAuto, km, anioKm, fecha };
