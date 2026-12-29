// Tablero de seguimiento: mover clientes de etapa (arrastrando o con el selector de cada tarjeta),
// pedir el motivo al marcar "Perdido" y marcar recordatorios como hechos.
(() => {
  const { $, $$, abrirModal, cerrarModal } = window.EG;
  const { toast, pedir, contadorRecordatorios } = window.ADM;

  const tablero = $("#tablero");
  if (!tablero) return;
  const modalPerdido = $("#modalPerdido");
  const formPerdido = $("#formPerdido");
  let pendientePerdido = null; // { id, tarjeta, origen }

  // Recalcula los números de cada columna y el "Sin clientes"
  function contar() {
    $$("[data-columna]", tablero).forEach((col) => {
      const n = $$("[data-tarjeta]", col).length;
      $("[data-contador-col]", col).textContent = n;
      const enNav = $(`[data-ir="${col.dataset.columna}"] b`);
      if (enNav) enNav.textContent = n;
      let vacio = $("[data-vacio]", col);
      if (!n && !vacio) {
        vacio = document.createElement("p");
        vacio.className = "tablero__vacio";
        vacio.dataset.vacio = "";
        vacio.textContent = "Sin clientes";
        col.append(vacio);
      }
      if (n && vacio) vacio.remove();
    });
  }

  // Celular: los botones de etapa llevan a su columna, y se marca la que se está viendo
  const nav = $("#etapasNav");
  const columnas = $$("[data-columna]", tablero);
  const marcarEtapa = () => {
    const n = Math.round(tablero.scrollLeft / (columnas[1].offsetLeft - columnas[0].offsetLeft || 1));
    $$("[data-ir]", nav).forEach((b, i) => {
      if (i !== n) return b.removeAttribute("aria-current");
      if (b.hasAttribute("aria-current")) return;
      b.setAttribute("aria-current", "true");
      nav.scrollTo({ left: b.offsetLeft - (nav.clientWidth - b.offsetWidth) / 2, behavior: "smooth" });
    });
  };
  nav.addEventListener("click", (e) => {
    const b = e.target.closest("[data-ir]");
    if (!b) return;
    const col = columnas.find((c) => c.dataset.columna === b.dataset.ir);
    tablero.scrollTo({ left: col.offsetLeft - columnas[0].offsetLeft, behavior: "smooth" });
  });
  tablero.addEventListener("scroll", marcarEtapa, { passive: true });

  // Al abrir un chat se recuerda dónde estaba (filtro, etapa y altura) para dejarlo igual al volver
  document.addEventListener("click", (e) => {
    if (!e.target.closest('a[href*="de=seguimiento"]')) return;
    sessionStorage.setItem("seguimiento:filtro", location.search);
    sessionStorage.setItem("seguimiento:lugar", JSON.stringify({ x: tablero.scrollLeft, y: window.scrollY }));
  });
  const lugar = JSON.parse(sessionStorage.getItem("seguimiento:lugar") || "null");
  if (lugar) {
    sessionStorage.removeItem("seguimiento:lugar");
    if (document.referrer.includes("/admin/mensajes")) {
      tablero.scrollTo({ left: lugar.x, behavior: "instant" });
      window.scrollTo({ top: lugar.y, behavior: "instant" });
    }
  }

  // Pone la tarjeta en su columna (arriba de todo)
  function ubicar(tarjeta, etapa) {
    const col = $(`[data-columna="${etapa}"] [data-lista]`, tablero);
    if (col) col.prepend(tarjeta);
    tarjeta.dataset.etapa = etapa;
    const sel = $("[data-mover]", tarjeta);
    if (sel) sel.value = etapa;
    contar();
  }

  async function mover(tarjeta, etapa, motivo = null) {
    const id = tarjeta.dataset.tarjeta;
    const origen = tarjeta.dataset.etapa;
    if (etapa === origen) return;
    // "Perdido" pide el motivo primero
    if (etapa === "perdido" && motivo === null) {
      pendientePerdido = { tarjeta, origen };
      ubicar(tarjeta, "perdido");
      abrirModal(modalPerdido);
      return;
    }
    ubicar(tarjeta, etapa);
    const datos = { etapa };
    if (motivo) datos.motivo_perdida = motivo;
    const r = await pedir(`/admin/api/conversaciones/${id}/ficha`, { metodo: "PATCH", datos });
    if (!r.ok) {
      ubicar(tarjeta, origen);
      return toast(r.mensaje || "No se pudo cambiar la etapa", "error");
    }
    const nombre = $(".tarjeta-cli__nombre strong", tarjeta)?.textContent || "Cliente";
    if (etapa === "vendido") toast(`${nombre}: vendido 🎉 Registrá la venta en Ventas para que cuente en las estadísticas.`);
    else toast(`${nombre} pasó a ${$(`[data-columna="${etapa}"] h3 span`, tablero).textContent}`);
  }

  // Motivo de pérdida
  formPerdido.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!pendientePerdido) return;
    const { tarjeta, origen } = pendientePerdido;
    pendientePerdido = null;
    cerrarModal(modalPerdido);
    tarjeta.dataset.etapa = origen; // así mover() detecta el cambio
    mover(tarjeta, "perdido", new FormData(formPerdido).get("motivo") || "Otro");
  });
  // Si cierra el cuadro sin elegir, la tarjeta vuelve a su lugar
  const observar = new MutationObserver(() => {
    if (modalPerdido.hidden && pendientePerdido) {
      ubicar(pendientePerdido.tarjeta, pendientePerdido.origen);
      pendientePerdido = null;
    }
  });
  observar.observe(modalPerdido, { attributes: true, attributeFilter: ["hidden"] });

  // Selector de etapa de cada tarjeta (sirve en el celular, donde no se arrastra)
  tablero.addEventListener("change", (e) => {
    const sel = e.target.closest("[data-mover]");
    if (sel) mover(sel.closest("[data-tarjeta]"), sel.value);
  });

  // Arrastrar y soltar (PC)
  let arrastrando = null;
  tablero.addEventListener("dragstart", (e) => {
    const t = e.target.closest("[data-tarjeta]");
    if (!t) return;
    arrastrando = t;
    t.classList.add("arrastrando");
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", t.dataset.tarjeta);
  });
  tablero.addEventListener("dragend", () => {
    arrastrando?.classList.remove("arrastrando");
    arrastrando = null;
    $$(".tablero__col.sobre", tablero).forEach((c) => c.classList.remove("sobre"));
  });
  tablero.addEventListener("dragover", (e) => {
    const col = e.target.closest("[data-columna]");
    if (!col || !arrastrando) return;
    e.preventDefault();
    $$(".tablero__col.sobre", tablero).forEach((c) => c !== col && c.classList.remove("sobre"));
    col.classList.add("sobre");
  });
  tablero.addEventListener("drop", (e) => {
    const col = e.target.closest("[data-columna]");
    if (!col || !arrastrando) return;
    e.preventDefault();
    col.classList.remove("sobre");
    mover(arrastrando, col.dataset.columna);
  });

  // Recordatorios: marcar como hecho desde la agenda
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-hecho]");
    if (!b) return;
    b.disabled = true;
    const r = await pedir(`/admin/api/recordatorios/${b.dataset.hecho}`, { metodo: "PATCH", datos: { hecho: true } });
    if (!r.ok) {
      b.disabled = false;
      return toast(r.mensaje || "No se pudo marcar", "error");
    }
    const item = b.closest("[data-recordatorio]");
    const eraDeHoy = !item.classList.contains("agenda__item--proximo");
    item.remove();
    contadorRecordatorios(r.pendientes);
    const contador = $("[data-contador-agenda]");
    if (contador && eraDeHoy) contador.textContent = Math.max(0, Number(contador.textContent) - 1);
    toast("Recordatorio hecho ✓");
  });
})();
