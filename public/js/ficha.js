// Ficha de la unidad (modal con galería de fotos). La usan el inicio y el catálogo (/vehiculos).
// Cualquier elemento con data-ficha="id" la abre.
(() => {
  const { $, $$, abrirModal, cerrarModal, abrirAsesor } = window.EG;
  const datos = $("#datosFichas");
  const modalFicha = $("#modalFicha");
  if (!datos || !modalFicha) return;
  const fichas = JSON.parse(datos.textContent || "{}");

  // Galería de fotos de la ficha
  const galeria = { fotos: [], i: 0, titulo: "" };
  function mostrarFoto(i) {
    const n = galeria.fotos.length;
    galeria.i = (i + n) % n;
    const img = $("#fichaImg");
    img.src = galeria.fotos[galeria.i];
    img.alt = `${galeria.titulo} — foto ${galeria.i + 1} de ${n}`;
    $("#fichaContador").textContent = `${galeria.i + 1} / ${n}`;
  }
  $$("[data-foto]", modalFicha).forEach((b) => b.addEventListener("click", () => mostrarFoto(galeria.i + Number(b.dataset.foto))));
  // Deslizar con el dedo sobre la foto
  let toqueX = null;
  const fotoFicha = $(".ficha__foto", modalFicha);
  fotoFicha.addEventListener("touchstart", (e) => (toqueX = e.touches[0].clientX), { passive: true });
  fotoFicha.addEventListener("touchend", (e) => {
    if (toqueX === null || galeria.fotos.length < 2) return;
    const dx = e.changedTouches[0].clientX - toqueX;
    if (Math.abs(dx) > 40) mostrarFoto(galeria.i + (dx < 0 ? 1 : -1));
    toqueX = null;
  });
  document.addEventListener("keydown", (e) => {
    if (modalFicha.hidden || galeria.fotos.length < 2) return;
    if (e.key === "ArrowRight") mostrarFoto(galeria.i + 1);
    if (e.key === "ArrowLeft") mostrarFoto(galeria.i - 1);
  });

  function abrirFicha(id, inicial = 0) {
    const f = fichas[id];
    if (!f) return;
    galeria.fotos = f.imagenes;
    galeria.titulo = f.titulo;
    $("#fichaGaleria").hidden = f.imagenes.length < 2;
    mostrarFoto(Math.min(inicial, f.imagenes.length - 1));
    // Precarga las demás fotos para que el cambio sea instantáneo
    f.imagenes.slice(1).forEach((u) => (new Image().src = u));
    $("#fichaEtiqueta").textContent = f.etiqueta;
    $("#fichaTitulo").textContent = f.titulo;
    $("#fichaSub").textContent = f.sub;
    $("#fichaPrecio").textContent = f.precio;
    $("#fichaTrans").textContent = f.transmision;
    $("#fichaComb").textContent = f.combustible;
    $("#fichaDesc").textContent = f.descripcion;
    $("#fichaCredito").hidden = !f.ilustrativa;
    if (f.ilustrativa) {
      $("#fichaCreditoLink").textContent = `Foto: ${f.ilustrativa.autor} (${f.ilustrativa.licencia})`;
      $("#fichaCreditoLink").href = f.ilustrativa.fuente;
    }
    $("#fichaAsesor").dataset.motivo = f.motivo;
    $("#fichaAsesor").dataset.vehiculo = id;
    $("#fichaCompartir").dataset.id = id;
    $("#fichaCompartir span").textContent = "Compartir";
    abrirModal(modalFicha);
    contarVista(id);
  }

  // Estadísticas del panel: cuántas veces se vio cada vehículo (una vez por visita)
  function contarVista(id) {
    const clave = `visto-${id}`;
    try {
      if (sessionStorage.getItem(clave)) return;
      sessionStorage.setItem(clave, "1");
    } catch {
      /* sin sessionStorage igual se cuenta */
    }
    const url = `/api/vista/${encodeURIComponent(id)}`;
    if (navigator.sendBeacon) navigator.sendBeacon(url);
    else fetch(url, { method: "POST", keepalive: true }).catch(() => {});
  }
  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-ficha]");
    if (el && !e.target.closest("[data-asesor]")) abrirFicha(el.dataset.ficha, Number(el.dataset.fotoInicial) || 0);
  });
  // Compartir la unidad: en el celular abre el menú del sistema (WhatsApp, Instagram…); en PC copia el link
  $("#fichaCompartir").addEventListener("click", async (e) => {
    const boton = e.currentTarget;
    const f = fichas[boton.dataset.id];
    const url = `${location.origin}/vehiculos?ficha=${encodeURIComponent(boton.dataset.id)}`;
    const tactil = window.matchMedia("(pointer: coarse)").matches;
    if (navigator.share && tactil) {
      navigator.share({ title: f.titulo, text: `${f.titulo} · ${f.precio}`, url }).catch(() => {});
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      $("span", boton).textContent = "Link copiado";
    } catch {
      window.prompt("Copiá el link de la unidad:", url);
    }
  });
  $("#fichaAsesor").addEventListener("click", (e) => {
    cerrarModal(modalFicha, { devolverFoco: false });
    abrirAsesor(e.currentTarget.dataset.motivo, e.currentTarget.dataset.vehiculo);
  });

  // Link compartido (/vehiculos?ficha=12): abre esa unidad al entrar
  const compartida = new URLSearchParams(location.search).get("ficha");
  if (compartida) abrirFicha(compartida);
})();
