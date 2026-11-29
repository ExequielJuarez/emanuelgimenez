// Catálogo (/vehiculos): búsqueda, categoría, marca, año, transmisión, precio máximo y orden.
// Todas las tarjetas vienen del servidor; acá solo se filtran, se ordenan y se reparten en los bloques.
(() => {
  const { $, $$ } = window.EG;

  const catalogo = $("#catalogo");
  const grupos = $$("[data-grupo]");
  const grupoTodos = $('[data-grupo="todos"]');
  const sinResultados = $("#sinResultados");
  const panel = $("#panelFiltros");
  const btnFiltros = $("#btnFiltros");
  const contadorFiltros = $("#contadorFiltros");
  const rango = $("#fPrecio");
  const precioTexto = $("#precioTexto");
  const selectsOrden = $$("[data-ordenar]");
  const fmt = new Intl.NumberFormat("es-AR");

  // Los dos "Ordenar por" (PC y celular) tienen las mismas opciones
  const ordenPc = $("#fOrden");
  selectsOrden.forEach((s) => { if (s !== ordenPc) s.innerHTML = ordenPc.innerHTML; });

  const filtro = { texto: "", cat: catalogo.dataset.categoria || "", marca: "", anio: "", trans: "", precio: null, orden: "categoria" };

  const normalizar = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  const autos = $$(".auto", catalogo).map((el) => ({
    el,
    orden: Number(el.dataset.orden),
    texto: normalizar(el.dataset.texto),
    marca: el.dataset.marca,
    anio: Number(el.dataset.anio),
    precio: Number(el.dataset.precio),
    cat: el.dataset.categoria,
    trans: el.dataset.transmision,
  }));

  const ORDENES = {
    categoria: (a, b) => a.orden - b.orden,
    destacados: (a, b) => a.orden - b.orden,
    nuevos: (a, b) => b.anio - a.anio || a.orden - b.orden,
    "precio-asc": (a, b) => a.precio - b.precio,
    "precio-desc": (a, b) => b.precio - a.precio,
  };

  // "2025-" = desde 2025 · "2023-2024" = entre · "-2022" = hasta 2022
  function enRango(anio, valor) {
    if (!valor) return true;
    const [desde, hasta] = valor.split("-").map((n) => (n ? Number(n) : null));
    return (desde === null || anio >= desde) && (hasta === null || anio <= hasta);
  }

  function cuantosFiltros() {
    return [filtro.texto, filtro.cat, filtro.marca, filtro.anio, filtro.trans, filtro.precio !== null ? 1 : ""].filter(Boolean).length;
  }

  function aplicar() {
    const palabras = normalizar(filtro.texto).split(/\s+/).filter(Boolean);
    const lista = autos
      .filter((v) => {
        if (palabras.length && !palabras.every((p) => v.texto.includes(p))) return false;
        if (filtro.cat && v.cat !== filtro.cat) return false;
        if (filtro.marca && v.marca !== filtro.marca) return false;
        if (!enRango(v.anio, filtro.anio)) return false;
        if (filtro.trans && v.trans !== filtro.trans) return false;
        if (filtro.precio !== null && v.precio > filtro.precio) return false;
        return true;
      })
      .sort(ORDENES[filtro.orden] || ORDENES.categoria);

    const porCategoria = filtro.orden === "categoria";
    const visibles = new Set(lista);
    autos.forEach((v) => (v.el.hidden = !visibles.has(v)));

    if (porCategoria) {
      // Cada tarjeta vuelve al bloque de su categoría
      grupos.forEach((g) => {
        if (g === grupoTodos) return (g.hidden = true);
        const enGrupo = lista.filter((v) => v.cat === g.dataset.grupo);
        const grilla = $("[data-grilla]", g);
        enGrupo.forEach((v) => grilla.appendChild(v.el));
        g.hidden = enGrupo.length === 0;
        $("[data-grupo-n]", g).textContent = `${enGrupo.length} ${enGrupo.length === 1 ? "unidad" : "unidades"}`;
      });
    } else {
      // Otro orden: todas juntas en un solo bloque
      const grilla = $("[data-grilla]", grupoTodos);
      lista.forEach((v) => grilla.appendChild(v.el));
      grupos.forEach((g) => (g.hidden = g !== grupoTodos || lista.length === 0));
    }

    $$("[data-total]").forEach((el) => (el.textContent = lista.length));
    $("#textoUnidades").textContent = lista.length === 1 ? "unidad disponible" : "unidades disponibles";
    sinResultados.hidden = lista.length > 0;
    const n = cuantosFiltros();
    contadorFiltros.textContent = n;
    contadorFiltros.hidden = n === 0;
  }

  // ── Controles ──
  let espera;
  $("#fBuscar").addEventListener("input", (e) => {
    clearTimeout(espera);
    espera = setTimeout(() => { filtro.texto = e.target.value; aplicar(); }, 150);
  });
  $("#fBuscar").addEventListener("keydown", (e) => { if (e.key === "Enter") e.target.blur(); });
  $("#fMarca").addEventListener("change", (e) => { filtro.marca = e.target.value; aplicar(); });

  // Botones de opción única (categoría, año, transmisión)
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
  const marcarCat = grupoBotones("[data-cat]", "cat");
  const marcarAnio = grupoBotones("[data-anio]", "anio");
  const marcarTrans = grupoBotones("[data-trans]", "trans");

  function textoPrecio() {
    if (!rango) return;
    const max = Number(rango.max);
    const valor = Number(rango.value);
    filtro.precio = valor >= max ? null : valor;
    precioTexto.textContent = filtro.precio === null ? "Sin límite" : `$ ${fmt.format(valor)}`;
    // Pinta la parte recorrida de la barra
    rango.style.setProperty("--avance", `${((valor - rango.min) / (max - rango.min)) * 100}%`);
  }
  if (rango) {
    rango.addEventListener("input", () => { textoPrecio(); clearTimeout(espera); espera = setTimeout(aplicar, 80); });
    textoPrecio();
  }

  selectsOrden.forEach((s) =>
    s.addEventListener("change", () => {
      filtro.orden = s.value;
      selectsOrden.forEach((x) => (x.value = s.value));
      aplicar();
    })
  );

  function limpiar() {
    Object.assign(filtro, { texto: "", cat: "", marca: "", anio: "", trans: "", precio: null });
    $("#fBuscar").value = "";
    $("#fMarca").value = "";
    marcarCat("");
    marcarAnio("");
    marcarTrans("");
    if (rango) { rango.value = rango.max; textoPrecio(); }
    aplicar();
  }
  document.addEventListener("click", (e) => { if (e.target.closest("[data-limpiar]")) limpiar(); });

  // ── Celular: los filtros se despliegan arriba ──
  function abrirFiltros(abrir) {
    panel.classList.toggle("abierto", abrir);
    btnFiltros.setAttribute("aria-expanded", String(abrir));
  }
  btnFiltros.addEventListener("click", () => abrirFiltros(!panel.classList.contains("abierto")));
  $("#btnVerResultados").addEventListener("click", () => {
    abrirFiltros(false);
    $(".resultados").scrollIntoView({ behavior: "smooth", block: "start" });
  });

  aplicar();
})();
