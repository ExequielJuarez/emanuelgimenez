// Importar el stock desde el Excel de la concesionaria (hojas "0 KM" y "Usados").
// El Excel trae MARCA y MODELO / VERSIÓN (en los usados, el año y a veces el color van dentro del modelo).
// Si alguna vez trae columnas AÑO, KM, PRECIO, COMBUSTIBLE, TRANSMISIÓN o COLOR, también se usan.
// Lo que no viene (precio, km, fotos) queda para completar en el panel: el precio en 0 se muestra "Consultar precio".
const { Op } = require("sequelize");
const db = require("../model/database/models");
const { leerExcel } = require("../helpers/excel");

const SIGLAS = new Set(["BYD", "DFSK", "BMW", "GWM", "JAC", "MG", "DS", "RAM", "KIA"]);
const quitarTildes = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const normal = (t) => quitarTildes(t).toLowerCase().replace(/\s+/g, " ").trim();

// "MERCEDES-BENZ" → "Mercedes-Benz" · "BYD" queda igual
const marcaLinda = (m) =>
  String(m || "")
    .trim()
    .split(/(\s+|-)/)
    .map((p) => (SIGLAS.has(p.toUpperCase()) || /^\s+$|^-$/.test(p) ? p.toUpperCase().replace(/^\s+$/, " ") : p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()))
    .join("");

// Categoría del catálogo a partir del modelo
function segmentoDe(texto) {
  const t = normal(texto);
  if (/\b(mini truck)\b/.test(t)) return "Camión";
  if (/\b(hilux|ranger|amarok|toro|montana|shark|s10|frontier|saveiro|strada|oroch|maverick)\b/.test(t)) return "Pick-up";
  if (/\b(furgon|box|partner|berlingo|kangoo|c35|master|trafic|sprinter|fiorino|expert|spin|suran)\b/.test(t)) return "Utilitario / Familiar";
  if (/\b(cross|tracker|kicks|cactus|aircross|kardian|t-cross|tiguan|tera|nivus|song|yuan|ml|t5|ecosport|duster|captur|2008|3008|compass|renegade|creta|tucson|hr-v|rav4|sw4|territory|taos)\b/.test(t)) return "SUV";
  if (/\b(corolla|versa|408|siena|grand siena|symbol|vento|cronos|virtus|logan|onix plus|prisma|sentra|civic|focus 4 puertas)\b/.test(t)) return "Sedán";
  return "Hatchback";
}

function combustibleDe(texto) {
  const t = normal(texto);
  if (/\b(dolphin|yuan|electric|ev)\b/.test(t)) return "Eléctrico";
  if (/\b(hev|hybrid|hibrid[oa]|song|shark)\b/.test(t)) return "Híbrido";
  if (/\b(diesel|hdi|tdi|d4d|cdi|tdci)\b/.test(t) || /^(hilux|ranger|amarok)\b/.test(t)) return "Diésel";
  if (/\bgnc\b/.test(t)) return "GNC";
  return "Nafta";
}

function transmisionDe(texto, combustible) {
  const t = normal(texto);
  if (/\b(at|automatic[oa]|dsg|cvt|tiptronic|aut)\b/.test(t)) return "Automática";
  if (combustible === "Eléctrico" || combustible === "Híbrido") return "Automática";
  if (/\b(corolla xei|corolla xli|corolla cross|v6)\b/.test(t)) return "Automática";
  return "Manual";
}

// Busca la fila de títulos (la que dice MARCA) y la posición de cada columna
function columnas(filas) {
  const i = filas.findIndex((f) => f.some((c) => normal(c) === "marca"));
  if (i < 0) return null;
  const titulos = filas[i].map(normal);
  const donde = (...nombres) => titulos.findIndex((t) => nombres.some((n) => t === n || t.startsWith(n)));
  return {
    desde: i + 1,
    marca: donde("marca"),
    modelo: donde("modelo", "version"),
    anio: donde("ano", "año", "anio"),
    km: donde("km", "kilometr"),
    precio: donde("precio", "valor"),
    combustible: donde("combustible"),
    transmision: donde("transmision", "caja"),
    color: donde("color"),
    condicion: donde("condicion", "estado"),
  };
}

const numero = (v) => Number(String(v ?? "").replace(/[^\d]/g, "")) || 0;

// Una fila del Excel → datos del vehículo (o null si está vacía)
function interpretar(fila, col, { cero }) {
  const marca = marcaLinda(fila[col.marca]);
  let modelo = String(fila[col.modelo] ?? "").replace(/\s+/g, " ").trim();
  if (!marca || !modelo) return null;
  const textoCompleto = `${modelo}`;
  // Color / detalle después de un guion largo: "207 2011 – gris" · "408 2013 – blanco, automático"
  let detalle = col.color >= 0 ? String(fila[col.color] || "").trim() : "";
  const partes = modelo.split(/\s+[–—-]\s+/);
  if (partes.length > 1) {
    modelo = partes[0].trim();
    detalle = [detalle, partes.slice(1).join(", ").trim()].filter(Boolean).join(", ");
  }
  modelo = modelo.replace(/\b0\s?km\b/i, "").trim();
  // Año dentro del modelo (usados) o en su columna
  let anio = col.anio >= 0 ? numero(fila[col.anio]) : 0;
  const enModelo = modelo.match(/\b(19[5-9]\d|20[0-4]\d)\b/);
  if (enModelo) {
    if (!anio) anio = Number(enModelo[1]);
    modelo = modelo.replace(enModelo[0], "").replace(/\s+/g, " ").trim();
  }
  const condicionCol = col.condicion >= 0 ? normal(fila[col.condicion]) : "";
  const esCero = condicionCol ? /0\s?km|nuevo/.test(condicionCol) : cero;
  if (esCero && !anio) anio = new Date().getFullYear();

  // "automático/a" va en Transmisión, no en el nombre del modelo
  modelo = modelo.replace(/\s*\bautom[aá]tic[oa]\b/i, "").replace(/\s+/g, " ").trim();
  const combustibleCol = col.combustible >= 0 ? String(fila[col.combustible] || "") : "";
  const combustible = ["Nafta", "Diésel", "Híbrido", "Eléctrico", "GNC"].find((c) => normal(c) === normal(combustibleCol)) || combustibleDe(`${textoCompleto} ${detalle}`);
  const transCol = col.transmision >= 0 ? normal(fila[col.transmision]) : "";
  const transmision = transCol ? (/aut/.test(transCol) ? "Automática" : "Manual") : transmisionDe(`${textoCompleto} ${detalle}`, combustible);

  return {
    marca: marca.slice(0, 40),
    modelo: modelo.slice(0, 100),
    anio: anio || null,
    segmento: segmentoDe(`${marca} ${modelo}`),
    condicion: esCero ? "0km" : "Usado Seleccionado",
    km: col.km >= 0 ? numero(fila[col.km]) : 0,
    transmision,
    combustible,
    precio: col.precio >= 0 ? numero(fila[col.precio]) : 0,
    color: detalle.replace(/,?\s*autom[aá]tic[oa]\b/i, "").replace(/^,\s*/, "").trim() || null,
  };
}

// Clave para no cargar dos veces el mismo auto
const clave = (v) => [normal(v.marca), normal(v.modelo), v.anio || "", v.condicion, normal(v.color || "")].join("|");
const colorDe = (descripcion) => (String(descripcion || "").match(/^Color: ([^.\n]+)/m)?.[1] || "");

module.exports = {
  // Lee el Excel y devuelve los vehículos que trae (sin guardar nada)
  leer(buffer) {
    const hojas = leerExcel(buffer);
    const vehiculos = [];
    for (const hoja of hojas) {
      const col = columnas(hoja.filas);
      if (!col || col.marca < 0 || col.modelo < 0) continue;
      // La hoja dice si es 0 km ("0 KM") o usados; también el título de la planilla
      const titulo = normal(`${hoja.nombre} ${hoja.filas.slice(0, col.desde).flat().join(" ")}`);
      const cero = /\b0\s?km\b/.test(titulo) && !/usad/.test(normal(hoja.nombre));
      for (const fila of hoja.filas.slice(col.desde)) {
        const v = interpretar(fila, col, { cero });
        if (v) vehiculos.push(v);
      }
    }
    if (!vehiculos.length) throw new Error("No encontré vehículos: el Excel tiene que tener las columnas MARCA y MODELO / VERSIÓN.");
    return vehiculos;
  },

  // Guarda los vehículos del Excel.
  //   publicar: los nuevos salen en la web (los que no tienen año quedan ocultos hasta completarlo)
  //   reemplazar: oculta de la web los vehículos que ya no están en el Excel (no borra nada)
  async importar(buffer, { publicar = true, reemplazar = false } = {}) {
    const lista = this.leer(buffer);
    const existentes = await db.Vehiculo.findAll();
    const porClave = new Map(existentes.map((v) => [clave({ ...v.get({ plain: true }), color: colorDe(v.descripcion) }), v]));
    // Los que vienen sin año se buscan sin mirar el año (si no, se duplicarían al importar de nuevo)
    const sinAnioClave = (v) => clave({ ...v, anio: "" });
    const porClaveSinAnio = new Map(existentes.map((v) => [sinAnioClave({ ...v.get({ plain: true }), color: colorDe(v.descripcion) }), v]));
    const r = { leidos: lista.length, nuevos: 0, yaEstaban: 0, sinAnio: [], ocultados: 0 };
    const enExcel = new Set();

    for (const v of lista) {
      const k = clave(v);
      const previo = porClave.get(k) || (!v.anio ? porClaveSinAnio.get(sinAnioClave(v)) : null);
      if (previo) {
        r.yaEstaban += 1;
        enExcel.add(previo.id);
        // Si el Excel ahora trae precio o km y en la base no estaban, se completan
        const cambios = {};
        if (v.precio && !Number(previo.precio)) cambios.precio = v.precio;
        if (v.km && !previo.km) cambios.km = v.km;
        if (reemplazar && !previo.publicado && previo.anio) cambios.publicado = true;
        if (Object.keys(cambios).length) await previo.update(cambios);
        continue;
      }
      // La descripción se ve en la web: solo el color (lo que falta completar se ve en el panel)
      const notas = v.color ? `Color: ${v.color}.` : "";
      const nuevo = await db.Vehiculo.create({
        marca: v.marca,
        modelo: v.modelo,
        anio: v.anio || new Date().getFullYear(), // se guarda algo, pero queda oculto hasta corregirlo
        segmento: v.segmento,
        condicion: v.condicion,
        km: v.km,
        transmision: v.transmision,
        combustible: v.combustible,
        precio: v.precio,
        descripcion: notas || null,
        destacado: false,
        publicado: publicar && !!v.anio,
      });
      porClave.set(k, nuevo);
      if (!v.anio) porClaveSinAnio.set(sinAnioClave(v), nuevo);
      enExcel.add(nuevo.id);
      r.nuevos += 1;
      if (!v.anio) r.sinAnio.push(`${v.marca} ${v.modelo}${v.color ? ` (${v.color})` : ""}`);
    }

    if (reemplazar) {
      const [n] = await db.Vehiculo.update({ publicado: false, destacado: false }, { where: { publicado: true, id: { [Op.notIn]: [...enExcel] } } });
      r.ocultados = n;
    }
    return r;
  },
};
