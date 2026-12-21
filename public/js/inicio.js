// Inicio: carrusel de destacados, formulario "Hablá con un asesor comercial" y fotos de clientes.
// (La ficha de cada unidad está en ficha.js)
(() => {
  const { $, $$, abrirModal } = window.EG;

  // ═════════ VIDEOS DE FONDO (portada y "Nuestra concesionaria") ═════════
  // Si el celular pide "reducir movimiento", quedan quietos (se ve la foto / el primer cuadro)
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    $$("[data-video-fondo]").forEach((v) => { v.removeAttribute("autoplay"); v.pause(); });
  }

  // ═════════ DESTACADA DE LA SEMANA: fotos con contador "01 / 03" ═════════
  const fotosDestacada = $("#destacadaFotos");
  if (fotosDestacada) {
    const total = fotosDestacada.children.length;
    const numero = $("#destacadaN");
    const actual = () => Math.round(fotosDestacada.scrollLeft / Math.max(1, fotosDestacada.clientWidth));
    const ir = (i) => fotosDestacada.scrollTo({ left: ((i + total) % total) * fotosDestacada.clientWidth, behavior: "smooth" });
    let espera;
    fotosDestacada.addEventListener("scroll", () => {
      clearTimeout(espera);
      espera = setTimeout(() => { if (numero) numero.textContent = String(actual() + 1).padStart(2, "0"); }, 60);
    }, { passive: true });
    $$("[data-destacada]").forEach((b) => b.addEventListener("click", () => ir(actual() + Number(b.dataset.destacada))));
    fotosDestacada.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); ir(actual() + (e.key === "ArrowRight" ? 1 : -1)); }
    });
  }

  // ═════════ MÁS EN STOCK (carrusel) ═════════
  const carrusel = $("#carrusel");
  const flechas = $$("[data-carrusel]");
  // Avanza de a una tarjeta en el celular y de a una "pantalla" en PC
  const paso = () => {
    const t = $(".auto", carrusel);
    const gap = parseFloat(getComputedStyle(carrusel).columnGap) || 16;
    if (!t) return carrusel.clientWidth;
    const porVista = Math.max(1, Math.floor((carrusel.clientWidth + gap) / (t.offsetWidth + gap)));
    return porVista * (t.offsetWidth + gap);
  };

  function actualizarFlechas() {
    const fin = carrusel.scrollWidth - carrusel.clientWidth - 4;
    flechas.forEach((f) => {
      const dir = Number(f.dataset.carrusel);
      f.disabled = dir < 0 ? carrusel.scrollLeft <= 4 : carrusel.scrollLeft >= fin;
    });
  }
  if (carrusel) {
    flechas.forEach((f) => f.addEventListener("click", () => carrusel.scrollBy({ left: Number(f.dataset.carrusel) * paso(), behavior: "smooth" })));
    // Flechas del teclado cuando el carrusel tiene el foco
    carrusel.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        carrusel.scrollBy({ left: (e.key === "ArrowRight" ? 1 : -1) * paso(), behavior: "smooth" });
      }
    });
    let t;
    carrusel.addEventListener("scroll", () => { clearTimeout(t); t = setTimeout(actualizarFlechas, 60); }, { passive: true });
    window.addEventListener("resize", actualizarFlechas);
    actualizarFlechas();
  }

  // ═════════ FINANCIACIÓN: "HABLÁ CON UN ASESOR COMERCIAL" ═════════
  // Guarda la consulta (llega al panel → Mensajes) y abre WhatsApp con el mensaje armado
  const form = $("#formFinanciacion");
  if (form) {
    const aviso = $("#financiacionAviso");
    const listo = $("#financiacionListo");
    const error = (campo, texto) => {
      const el = $(`[data-error="${campo}"]`, form);
      if (el) { el.textContent = texto; el.closest("label").classList.add("con-error"); }
    };
    const limpiar = () => {
      $$("[data-error]", form).forEach((el) => { el.textContent = ""; el.closest("label").classList.remove("con-error"); });
      aviso.hidden = true;
    };

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      limpiar();
      const datos = Object.fromEntries(new FormData(form));
      datos.nombre = datos.nombre.trim();
      datos.telefono = datos.telefono.trim();
      datos.mensaje = datos.mensaje.trim();
      let ok = true;
      if (!datos.nombre) { error("nombre", "Escribí tu nombre"); ok = false; }
      if (!datos.telefono) { error("telefono", "Dejanos un teléfono"); ok = false; }
      else if (!/^[0-9 +()-]{6,20}$/.test(datos.telefono)) { error("telefono", "Revisá el número (solo números, espacios o guiones)"); ok = false; }
      if (!ok) return $(".con-error input", form)?.focus();

      // WhatsApp se abre en el momento del clic (si se abre después de esperar, el navegador lo bloquea)
      const texto = `Hola ${form.dataset.concesionaria}! Soy ${datos.nombre}, quiero consultar con un asesor por: ${datos.motivo}.${datos.mensaje ? " " + datos.mensaje : ""}`;
      window.open(`https://wa.me/${form.dataset.whatsapp}?text=${encodeURIComponent(texto)}`, "_blank", "noopener");

      // La consulta también queda guardada en el panel
      fetch(form.action, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(datos),
        keepalive: true,
      }).catch(() => {});

      form.reset();
      form.hidden = true;
      listo.hidden = false;
    });

    $("#financiacionOtra").addEventListener("click", () => {
      listo.hidden = true;
      form.hidden = false;
      form.nombre.focus();
    });
  }

  // ═════════ CLIENTES: carrusel + visor de fotos ═════════
  const listaClientes = $("#clientesLista");
  if (listaClientes) {
    $$("[data-clientes]").forEach((f) =>
      f.addEventListener("click", () =>
        listaClientes.scrollBy({ left: Number(f.dataset.clientes) * listaClientes.clientWidth * 0.9, behavior: "smooth" })
      )
    );
    const fotosClientes = JSON.parse($("#datosClientes").textContent || "[]");
    const modalCliente = $("#modalCliente");
    const visorImg = $("#visorImg");
    let actual = 0;
    const verCliente = (i) => {
      actual = (i + fotosClientes.length) % fotosClientes.length;
      const f = fotosClientes[actual];
      visorImg.src = f.url;
      visorImg.alt = f.titulo ? `Entrega a ${f.titulo}` : "Foto de cliente";
    };
    document.addEventListener("click", (e) => {
      const b = e.target.closest("[data-cliente]");
      if (b) { verCliente(Number(b.dataset.cliente)); abrirModal(modalCliente); }
      const v = e.target.closest("[data-visor]");
      if (v) verCliente(actual + Number(v.dataset.visor));
    });
    document.addEventListener("keydown", (e) => {
      if (modalCliente.hidden || fotosClientes.length < 2) return;
      if (e.key === "ArrowRight") verCliente(actual + 1);
      if (e.key === "ArrowLeft") verCliente(actual - 1);
    });
    let x0 = null;
    modalCliente.addEventListener("touchstart", (e) => (x0 = e.touches[0].clientX), { passive: true });
    modalCliente.addEventListener("touchend", (e) => {
      if (x0 === null || fotosClientes.length < 2) return;
      const dx = e.changedTouches[0].clientX - x0;
      if (Math.abs(dx) > 40) verCliente(actual + (dx < 0 ? 1 : -1));
      x0 = null;
    });
  }

  // Enlaces viejos (/#vehiculos-disp) ahora van al catálogo
  if (location.hash === "#vehiculos-disp") location.replace("/vehiculos");
})();
