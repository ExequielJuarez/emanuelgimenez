// Inicio: carrusel de destacados, formulario "Hablá con un asesor comercial" y fotos de clientes.
// (La ficha de cada unidad está en ficha.js)
(() => {
  const { $, $$, abrirModal } = window.EG;

  // ═════════ VIDEOS DE FONDO (portada y "Nuestra concesionaria") ═════════
  // Si el celular pide "reducir movimiento", quedan quietos (se ve la foto / el primer cuadro)
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    $$("[data-video-fondo]").forEach((v) => { v.removeAttribute("autoplay"); v.pause(); });
  }

  // ═════════ HEADER: transparente sobre el video, azul al bajar ═════════
  const header = $("#header");
  const pintarHeader = () => header.classList.toggle("fija", window.scrollY > 24);
  window.addEventListener("scroll", pintarHeader, { passive: true });
  pintarHeader();

  // ═════════ CARRUSELES (Unidades disponibles · Últimos ingresos) ═════════
  $$(".carrusel-marco").forEach((marco) => {
    const carrusel = $(".carrusel", marco);
    const flechas = $$("[data-carrusel]", marco);
    // Avanza de a una tarjeta en el celular y de a una "pantalla" en PC
    const paso = () => {
      const t = $(".auto", carrusel);
      const gap = parseFloat(getComputedStyle(carrusel).columnGap) || 16;
      if (!t) return carrusel.clientWidth;
      const porVista = Math.max(1, Math.floor((carrusel.clientWidth + gap) / (t.offsetWidth + gap)));
      return porVista * (t.offsetWidth + gap);
    };
    const mover = (dir) => carrusel.scrollBy({ left: dir * paso(), behavior: "smooth" });
    // Celular: la tarjeta de la izquierda va destacada y las demás, más chicas (el tamaño lo da el CSS)
    const tarjetas = $$(".auto", carrusel);
    const marcarActual = () => {
      const fin = carrusel.scrollWidth - carrusel.clientWidth - 4;
      const ancho = (tarjetas[1]?.offsetLeft ?? 0) - (tarjetas[0]?.offsetLeft ?? 0) || 1;
      const n = fin > 0 && carrusel.scrollLeft >= fin ? tarjetas.length - 1 : Math.round(carrusel.scrollLeft / ancho);
      tarjetas.forEach((el, i) => el.classList.toggle("actual", i === n));
    };
    carrusel.classList.add("carrusel--foco");
    carrusel.addEventListener("scroll", marcarActual, { passive: true });
    marcarActual();
    const actualizarFlechas = () => {
      const fin = carrusel.scrollWidth - carrusel.clientWidth - 4;
      flechas.forEach((f) => {
        f.disabled = Number(f.dataset.carrusel) < 0 ? carrusel.scrollLeft <= 4 : carrusel.scrollLeft >= fin;
      });
    };
    flechas.forEach((f) => f.addEventListener("click", () => mover(Number(f.dataset.carrusel))));
    // Flechas del teclado cuando el carrusel tiene el foco
    carrusel.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        mover(e.key === "ArrowRight" ? 1 : -1);
      }
    });
    let t;
    carrusel.addEventListener("scroll", () => { clearTimeout(t); t = setTimeout(actualizarFlechas, 60); }, { passive: true });
    window.addEventListener("resize", actualizarFlechas);
    actualizarFlechas();
  });

  // ═════════ FINANCIACIÓN: "HABLÁ CON UN ASESOR COMERCIAL" ═════════
  // La consulta llega al panel (Mensajes); no abre WhatsApp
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

    const boton = $("[type=submit]", form);
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (boton.disabled) return;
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

      // Recién se muestra "enviada" cuando el servidor confirma que quedó guardada
      boton.disabled = true;
      try {
        const r = await fetch(form.action, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify(datos),
        });
        const res = await r.json().catch(() => ({}));
        if (r.status === 422 && res.errores) {
          const sinCampo = Object.entries(res.errores).filter(([campo, x]) => {
            if (!$(`[data-error="${campo}"]`, form)) return true;
            error(campo, x.msg);
            return false;
          });
          if (sinCampo.length) { aviso.textContent = sinCampo[0][1].msg; aviso.hidden = false; }
          return;
        }
        if (!r.ok || !res.ok) throw new Error();
        form.reset();
        form.hidden = true;
        listo.hidden = false;
      } catch {
        aviso.textContent = "No pudimos enviar la consulta. Probá de nuevo en un momento o escribinos por WhatsApp.";
        aviso.hidden = false;
      } finally {
        boton.disabled = false;
      }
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

  // ═════════ MAPA "DÓNDE ENCONTRARNOS" ═════════
  // Leaflet y las imágenes del mapa se cargan recién cuando la sección está cerca de la pantalla
  const cajaMapa = $("#mapa");
  if (cajaMapa) {
    const { lat, lng, nombre, v } = cajaMapa.dataset;
    const armarMapa = () => {
      const L = window.L;
      const punto = [Number(lat), Number(lng)];
      const tactil = window.matchMedia("(pointer: coarse)").matches;
      // En el celular no se arrastra con un dedo, para no trabar el desplazamiento de la página
      const mapa = L.map(cajaMapa, { center: punto, zoom: 16, scrollWheelZoom: false, dragging: !tactil });
      const capa = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
      });
      // Si falla un cuadro del mapa, que no aparezca la imagen de "sin foto"
      capa.on("tileloadstart", (e) => { e.tile.dataset.sinFoto = "1"; });
      capa.addTo(mapa);
      const etiqueta = document.createElement("span");
      etiqueta.textContent = nombre;
      L.marker(punto, { icon: L.divIcon({ className: "pin", html: etiqueta, iconSize: [0, 0] }), interactive: false, keyboard: false }).addTo(mapa);
      new ResizeObserver(() => mapa.invalidateSize()).observe(cajaMapa);
    };
    const cargarMapa = () => {
      const hoja = document.createElement("link");
      hoja.rel = "stylesheet";
      hoja.href = `/vendor/leaflet/leaflet.css?v=${v}`;
      const js = document.createElement("script");
      js.src = `/vendor/leaflet/leaflet.js?v=${v}`;
      // Se arma cuando están listos los estilos y el script
      Promise.all([hoja, js].map((el) => new Promise((ok, mal) => { el.onload = ok; el.onerror = mal; }))).then(armarMapa).catch(() => {});
      document.head.append(hoja, js);
    };
    const cerca = new IntersectionObserver((e) => {
      if (e.some((x) => x.isIntersecting)) { cerca.disconnect(); cargarMapa(); }
    }, { rootMargin: "600px" });
    cerca.observe(cajaMapa);
  }

  // Enlaces viejos (/#vehiculos-disp) ahora van al catálogo
  if (location.hash === "#vehiculos-disp") location.replace("/vehiculos");
})();
