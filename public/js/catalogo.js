// Catálogo (/vehiculos): búsqueda, pestañas por categoría y filtros (condición, marca, año,
// transmisión, precio máximo y orden). Todas las tarjetas vienen del servidor: acá solo se filtran y ordenan.
// La tarjeta "¿Cuánto vale tu usado?" se ubica después de la tercera unidad visible.
(() => {
  const { $, $$ } = window.EG;

  const catalogo = $("#catalogo");
  const grilla = $("#grilla");
  const permuta = $("#permutaCard");
  const sinResultados = $("#sinResultados");
  const panel = $("#panelFiltros");
  const fondo = $("#panelFondo");
  const btnFiltros = $("#btnFiltros");
  const contadorFiltros = $("#contadorFiltros");
  const rango = $("#fPrecio");
  const precioTexto = $("#precioTexto");
  const buscar = $("#fBuscar");
  const fmt = new Intl.NumberFormat("es-AR");

  const filtro = { texto: buscar.value || "", cat: catalogo.dataset.categoria || "", cond: catalogo.dataset.condicion || "", marca: "", anio: "", trans: "", precio: null, orden: "destacados" };

  const normalizar = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const autos = $$(".auto", grilla).map((el) => ({
    el,
    orden: Number(el.dataset.orden),
    texto: normalizar(el.dataset.texto),
    marca: el.dataset.marca,
    anio: Number(el.dataset.anio),
    precio: Number(el.dataset.precio),
    cat: el.dataset.categoria,
    cond: el.dataset.condicion,
    trans: el.dataset.transmision,
  }));

  // Los que dicen "Consultar precio" (precio 0) van al final cuando se ordena por precio
  const sinPrecio = (v) => (v.precio > 0 ? 0 : 1);
  const ORDENES = {
    destacados: (a, b) => a.orden - b.orden,
    nuevos: (a, b) => b.anio - a.anio || a.orden - b.orden,
    "precio-asc": (a, b) => sinPrecio(a) - sinPrecio(b) || a.precio - b.precio,
    "precio-desc": (a, b) => sinPrecio(a) - sinPrecio(b) || b.precio - a.precio,
  };

  // "2025-" = desde 2025 · "2023-2024" = entre · "-2022" = hasta 2022
  function enRango(anio, valor) {
    if (!valor) return true;
    const [desde, hasta] = valor.split("-").map((n) => (n ? Number(n) : null));
    return (desde === null || anio >= desde) && (hasta === null || anio <= hasta);
  }

  const cuantosFiltros = () => [filtro.cond, filtro.marca, filtro.anio, filtro.trans, filtro.precio !== null ? 1 : "", filtro.orden !== "destacados" ? 1 : ""].filter(Boolean).length;

  function aplicar() {
    const palabras = normalizar(filtro.texto).split(/\s+/).filter(Boolean);
    const lista = autos
      .filter((v) => {
        if (palabras.length && !palabras.every((p) => v.texto.includes(p))) return false;
        if (filtro.cat && v.cat !== filtro.cat) return false;
        if (filtro.cond && v.cond !== filtro.cond) return false;
        if (filtro.marca && v.marca !== filtro.marca) return false;
        if (!enRango(v.anio, filtro.anio)) return false;
        if (filtro.trans && v.trans !== filtro.trans) return false;
        // Con precio máximo elegido, los que no tienen precio cargado no se muestran
        if (filtro.precio !== null && (!v.precio || v.precio > filtro.precio)) return false;
        return true;
      })
      .sort(ORDENES[filtro.orden] || ORDENES.destacados);

    const visibles = new Set(lista);
    autos.forEach((v) => (v.el.hidden = !visibles.has(v)));
    lista.forEach((v, i) => {
      grilla.appendChild(v.el);
      if (i === 2) grilla.appendChild(permuta); // después de la tercera
    });
    if (lista.length < 3) grilla.appendChild(permuta);
    permuta.hidden = lista.length === 0;

    $$("[data-total]").forEach((el) => (el.textContent = lista.length));
    $("#textoUnidades").textContent = lista.length === 1 ? "unidad disponible" : "unidades disponibles";
    sinResultados.hidden = lista.length > 0;
    grilla.hidden = lista.length === 0;
    const n = cuantosFiltros();
    contadorFiltros.textContent = n;
    contadorFiltros.hidden = n === 0;
  }

  // ── Buscador ──
  let espera;
  buscar.addEventListener("input", () => {
    clearTimeout(espera);
    espera = setTimeout(() => { filtro.texto = buscar.value; aplicar(); }, 150);
  });
  buscar.addEventListener("keydown", (e) => { if (e.key === "Enter") buscar.blur(); });

  // Botones de opción única (pestañas de categoría, condición, año, transmisión)
  // El selector apunta solo a los botones: las tarjetas de los autos también tienen data-anio
  function grupoBotones(selector, clave) {
    const botones = $$(selector);
    const marcar = (valor) => botones.forEach((b) => {
      const si = b.dataset[clave] === valor;
      b.classList.toggle("activo", si);
      b.setAttribute("aria-pressed", String(si));
    });
    botones.forEach((b) => b.addEventListener("click", () => { filtro[clave] = b.dataset[clave]; marcar(filtro[clave]); aplicar(); }));
    marcar(filtro[clave]);
    return marcar;
  }
  const marcarCat = grupoBotones(".cat-tab[data-cat]", "cat");
  const marcarCond = grupoBotones(".chip-filtro[data-cond]", "cond");
  const marcarAnio = grupoBotones(".chip-filtro[data-anio]", "anio");
  const marcarTrans = grupoBotones(".chip-filtro[data-trans]", "trans");

  $("#fMarca").addEventListener("change", (e) => { filtro.marca = e.target.value; aplicar(); });
  $("#fOrden").addEventListener("change", (e) => { filtro.orden = e.target.value; aplicar(); });

  function textoPrecio() {
    if (!rango) return;
    const max = Number(rango.max);
    const valor = Number(rango.value);
    filtro.precio = valor >= max ? null : valor;
    precioTexto.textContent = filtro.precio === null ? "Sin límite" : `USD ${fmt.format(valor)}`;
    rango.style.setProperty("--avance", `${((valor - rango.min) / (max - rango.min)) * 100}%`);
  }
  if (rango) {
    rango.addEventListener("input", () => { textoPrecio(); clearTimeout(espera); espera = setTimeout(aplicar, 80); });
    textoPrecio();
  }

  function limpiar() {
    Object.assign(filtro, { texto: "", cat: "", cond: "", marca: "", anio: "", trans: "", precio: null, orden: "destacados" });
    buscar.value = "";
    $("#fMarca").value = "";
    $("#fOrden").value = "destacados";
    marcarCat("");
    marcarCond("");
    marcarAnio("");
    marcarTrans("");
    if (rango) { rango.value = rango.max; textoPrecio(); }
    aplicar();
  }
  document.addEventListener("click", (e) => { if (e.target.closest("[data-limpiar]")) limpiar(); });

  // ── Panel de filtros ──
  function abrirFiltros(abrir) {
    panel.hidden = !abrir;
    fondo.hidden = !abrir;
    btnFiltros.setAttribute("aria-expanded", String(abrir));
    btnFiltros.classList.toggle("activo", abrir);
    document.body.classList.toggle("filtros-abiertos", abrir);
  }
  btnFiltros.addEventListener("click", () => abrirFiltros(panel.hidden));
  $("#btnCerrarFiltros").addEventListener("click", () => abrirFiltros(false));
  fondo.addEventListener("click", () => abrirFiltros(false));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !panel.hidden) abrirFiltros(false); });
  $("#btnVerResultados").addEventListener("click", () => {
    abrirFiltros(false);
    $(".cat-resultado").scrollIntoView({ behavior: "smooth", block: "start" });
  });

  aplicar();
})();
