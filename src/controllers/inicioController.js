const vehiculoService = require("../services/vehiculoService");
const clienteService = require("../services/clienteService");

// Orden de vitrina: destacadas, después las que tienen fotos, después con precio cargado, y las más nuevas
const ordenarVitrina = (lista) =>
  [...lista].sort(
    (a, b) =>
      b.destacado - a.destacado ||
      (b.imagenes.length > 0) - (a.imagenes.length > 0) ||
      (b.precio > 0) - (a.precio > 0) ||
      b.anio - a.anio ||
      a.id - b.id
  );

module.exports = {
  // GET / → portada, usados, cero kilómetros, consultas, clientes y ubicación
  async inicio(req, res, next) {
    try {
      // Unidades publicadas desde el panel (primero las destacadas)
      const [vehiculos, clientes] = await Promise.all([vehiculoService.publicados(), clienteService.publicadas()]);
      const ordenados = ordenarVitrina(vehiculos);
      const ceroKm = ordenados.filter((v) => v.condicion === "0km");
      const usados = ordenados.filter((v) => v.condicion !== "0km");
      res.render("inicio", {
        titulo: "Concesionaria Automotor",
        estilo: "inicio",
        script: ["ficha", "inicio"],
        headerSobrePortada: true,
        // Cinta de marcas: las que hay en stock
        marcas: [...new Set(vehiculos.map((v) => v.marca))].sort((a, b) => a.localeCompare(b, "es")),
        // Carruseles: primero las destacadas y las que tienen fotos propias
        usados: usados.slice(0, 12),
        totalUsados: usados.length,
        ceroKm: ceroKm.slice(0, 12),
        totalCeroKm: ceroKm.length,
        // Datos para la ficha (modal) que arma el JS del navegador
        fichas: vehiculoService.fichas(vehiculos),
        // Fotos de clientes (si no hay, la sección no se muestra)
        clientes,
      });
    } catch (error) {
      next(error);
    }
  },

  // GET /vehiculos → catálogo completo con filtros
  async catalogo(req, res, next) {
    try {
      const vehiculos = ordenarVitrina(await vehiculoService.publicados());
      const categorias = vehiculoService.CATEGORIAS.map((c) => ({ ...c, cantidad: vehiculos.filter((v) => v.categoria === c.clave).length })).filter((c) => c.cantidad);
      const marcas = [...new Set(vehiculos.map((v) => v.marca))].sort((a, b) => a.localeCompare(b, "es"));
      // Precios para la barra "precio máximo" (los que dicen "Consultar precio" no cuentan)
      const precios = vehiculos.map((v) => v.precio).filter((p) => p > 0);
      // Rangos de año: los 2 últimos años · los 2 anteriores · más viejos
      const anio = Math.max(new Date().getFullYear(), ...vehiculos.map((v) => v.anio));
      res.render("vehiculos", {
        titulo: "Vehículos disponibles",
        descripcion: "Todo el stock de Emanuel Gimenez Automotores: autos, camionetas y utilitarios seleccionados, con financiación y permuta.",
        estilo: ["inicio", "catalogo"],
        script: ["ficha", "catalogo"],
        seccionActiva: "vehiculos",
        vehiculos,
        categorias,
        marcas,
        anios: [
          { valor: `${anio - 1}-`, texto: `${anio - 1} en adelante` },
          { valor: `${anio - 3}-${anio - 2}`, texto: `${anio - 3} – ${anio - 2}` },
          { valor: `-${anio - 4}`, texto: `Hasta ${anio - 4}` },
        ],
        precioMax: precios.length ? Math.ceil(Math.max(...precios) / 500) * 500 : 0,
        precioMin: precios.length ? Math.floor(Math.min(...precios) / 500) * 500 : 0,
        categoriaInicial: categorias.some((c) => c.clave === req.query.categoria) ? req.query.categoria : "",
        // "Ver todos" de Usados y Cero kilómetros
        condicionInicial: ["0km", "usado"].includes(req.query.condicion) ? req.query.condicion : "",
        // Búsqueda que viene del inicio ("Buscar en el stock")
        busquedaInicial: String(req.query.q || "").slice(0, 60),
        ceroKm: vehiculos.filter((v) => v.condicion === "0km").length,
        usados: vehiculos.filter((v) => v.condicion !== "0km").length,
        fichas: vehiculoService.fichas(vehiculos),
      });
    } catch (error) {
      next(error);
    }
  },
};
