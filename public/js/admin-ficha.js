// Ficha del cliente (panel al costado del chat): etapa del embudo, vehículo de interés, permuta,
// financiación, etiquetas, notas internas, recordatorios, otras conversaciones del mismo cliente y ventas.
// Cada cambio se guarda solo. Se entera de qué conversación está abierta por los eventos de admin-mensajes.js.
(() => {
  const { $, $$ } = window.EG;
  const { toast, pedir, confirmar, contadorRecordatorios } = window.ADM;

  const panel = $("#ficha");
  const btnFicha = $("#btnFicha");
  if (!panel || !btnFicha) return;
  const bandeja = $("#bandeja");
  const estadoEl = $("#fichaEstado");
  const lista = $("#fichaRecordatorios");
  const formRec = $("#formRecordatorio");
  let id = null;
  let cargando = 0;

  const NOMBRE_RED = { whatsapp: "WhatsApp", instagram: "Instagram", facebook: "Facebook", telegram: "Telegram", web: "la web", zernio: "Zernio" };
  const icono = (n) => $(`#ico-${n}`)?.content.firstElementChild.cloneNode(true) || document.createElement("span");
  const el = (tag, clase, texto) => {
    const e = document.createElement(tag);
    if (clase) e.className = clase;
    if (texto != null) e.textContent = texto;
    return e;
  };
  const precio = (n) => "$ " + new Intl.NumberFormat("es-AR").format(Math.round(n || 0));
  const fechaCorta = (d) =>
    new Date(d).toLocaleString("es-AR", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  // Fecha para <input type="datetime-local"> (hora local)
  const aLocal = (d) => {
    const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
    return z.toISOString().slice(0, 16);
  };

  // En PC la ficha queda abierta entre conversaciones (se recuerda); en el celular, se abre a pedido
  const recordar = (si) => { try { localStorage.setItem("fichaAbierta", si ? "1" : "0"); } catch {} };
  const recordada = () => { try { return localStorage.getItem("fichaAbierta") === "1"; } catch { return false; } };
  const esPC = () => window.matchMedia("(min-width: 1200px)").matches;

  function mostrar(si, { guardar = true } = {}) {
    panel.hidden = !si;
    btnFicha.setAttribute("aria-expanded", String(si));
    btnFicha.classList.toggle("activo", si);
    bandeja.classList.toggle("con-ficha", si);
    if (guardar) recordar(si);
    if (si && id) cargar();
  }
  btnFicha.addEventListener("click", () => mostrar(panel.hidden));
  $("#btnCerrarFicha").addEventListener("click", () => mostrar(false));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !panel.hidden && !esPC()) mostrar(false); });

  document.addEventListener("conversacion:abierta", (e) => {
    id = e.detail.id;
    if (!panel.hidden) cargar();
    else if (esPC() && recordada()) mostrar(true, { guardar: false });
  });
  document.addEventListener("conversacion:cerrada", () => {
    id = null;
    panel.hidden = true;
    bandeja.classList.remove("con-ficha");
    btnFicha.setAttribute("aria-expanded", "false");
    btnFicha.classList.remove("activo");
  });
  // Otro usuario cambió la etapa: se actualiza el selector sin recargar todo
  document.addEventListener("conversacion:actualizada", (e) => {
    if (panel.hidden || e.detail.id !== id) return;
    const sel = $("#fichaEtapa");
    if (document.activeElement !== sel && e.detail.etapa && sel.value !== e.detail.etapa) {
      sel.value = e.detail.etapa;
      $("#fichaMotivoCampo").hidden = sel.value !== "perdido";
    }
  });

  // ── Cargar y pintar ─────────────────────────────────────
  async function cargar() {
    const pedido = ++cargando;
    const r = await pedir(`/admin/api/conversaciones/${id}/ficha`);
    if (pedido !== cargando) return; // se abrió otra conversación mientras cargaba
    if (!r.ok) return toast(r.mensaje || "No se pudo cargar la ficha", "error");
    pintar(r.ficha);
  }

  const campo = (nombre) => $(`[data-ficha-campo="${nombre}"]`, panel);

  function pintar(f) {
    campo("etapa").value = f.etapa;
    campo("motivo_perdida").value = f.motivo_perdida || "";
    $("#fichaMotivoCampo").hidden = f.etapa !== "perdido";
    campo("vehiculo_interes_id").value = f.vehiculo_interes_id || "";
    campo("permuta").value = f.permuta || "";
    campo("financiacion").checked = !!f.financiacion;
    campo("etiquetas").value = f.etiquetas.join(", ");
    campo("notas").value = f.notas || "";
    estadoEl.textContent = "";
    pintarRecordatorios(f.recordatorios);

    // El mismo cliente por otro canal
    const otras = $("#fichaOtras");
    otras.replaceChildren(
      ...f.otras.map((o) => {
        const li = el("li");
        const a = el("a", null, `${NOMBRE_RED[o.canal === "zernio" ? o.origen : o.canal] || o.canal}${o.nombre ? " · " + o.nombre : ""}`);
        a.href = `/admin/mensajes?c=${o.id}`;
        li.append(a);
        return li;
      })
    );
    $("#fichaOtrasBloque").hidden = !f.otras.length;

    // Ventas (solo administradores)
    const ventas = $("#fichaVentas");
    if (ventas) {
      ventas.replaceChildren(
        ...(f.ventas.length
          ? f.ventas.map((v) => el("li", null, `${v.vehiculo} · ${precio(v.precio)} · ${new Date(v.fecha + "T12:00").toLocaleDateString("es-AR")}`))
          : [el("li", "ficha-cli__vacio", "Todavía no compró.")])
      );
      $("#fichaRegistrarVenta").href = `/admin/ventas?cliente=${id}`;
    }
    // Sugerencia de fecha para el próximo recordatorio: mañana a las 10
    if (!formRec.fecha.value) formRec.fecha.value = rapido("manana");
  }

  function pintarRecordatorios(recs) {
    if (!recs.length) return lista.replaceChildren(el("li", "ficha-cli__vacio", "Sin recordatorios."));
    const ahora = new Date();
    lista.replaceChildren(
      ...recs.map((r) => {
        const vencido = !r.hecho && new Date(r.fecha) < ahora;
        const li = el("li", `recordatorio${r.hecho ? " recordatorio--hecho" : ""}${vencido ? " recordatorio--vencido" : ""}`);
        const chk = el("input");
        chk.type = "checkbox";
        chk.checked = r.hecho;
        chk.setAttribute("aria-label", `Marcar como hecho: ${r.texto}`);
        chk.addEventListener("change", () => marcar(r.id, chk.checked));
        const cuerpo = el("span", "recordatorio__cuerpo");
        cuerpo.append(el("span", "recordatorio__texto", r.texto), el("small", null, `${vencido ? "Vencido · " : ""}${fechaCorta(r.fecha)}${r.usuario ? " · " + r.usuario : ""}`));
        const borrar = el("button", "icono-btn icono-btn--peligro recordatorio__borrar");
        borrar.type = "button";
        borrar.setAttribute("aria-label", "Borrar recordatorio");
        borrar.append(icono("trash"));
        borrar.addEventListener("click", () => borrarRec(r.id));
        li.append(chk, cuerpo, borrar);
        return li;
      })
    );
  }

  // ── Guardar (cada campo, al cambiar) ────────────────────
  let espera;
  async function guardar(datos) {
    const conversacion = id;
    estadoEl.textContent = "Guardando…";
    estadoEl.className = "ficha-cli__estado";
    const r = await pedir(`/admin/api/conversaciones/${conversacion}/ficha`, { metodo: "PATCH", datos });
    if (conversacion !== id) return;
    if (!r.ok) {
      estadoEl.textContent = "";
      return toast(r.mensaje || "No se pudo guardar", "error");
    }
    estadoEl.textContent = "Guardado";
    estadoEl.className = "ficha-cli__estado ficha-cli__estado--ok";
    clearTimeout(espera);
    espera = setTimeout(() => (estadoEl.textContent = ""), 2000);
    // Las etiquetas vuelven ordenadas y sin repetir
    if ("etiquetas" in datos) campo("etiquetas").value = r.ficha.etiquetas.join(", ");
    if ("etapa" in datos && r.ficha.etapa === "vendido" && $("#fichaRegistrarVenta") && !r.ficha.ventas.length) {
      toast("Marcado como vendido. Registrá la venta para que cuente en las estadísticas.");
    }
  }

  panel.addEventListener("change", (e) => {
    const nombre = e.target.dataset?.fichaCampo;
    if (!nombre || !id) return;
    const valor = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    if (nombre === "etapa") $("#fichaMotivoCampo").hidden = valor !== "perdido";
    guardar({ [nombre]: valor });
  });

  // ── Recordatorios ───────────────────────────────────────
  function rapido(cual) {
    const d = new Date();
    if (cual === "manana") d.setDate(d.getDate() + 1);
    if (cual === "3dias") d.setDate(d.getDate() + 3);
    if (cual === "semana") d.setDate(d.getDate() + 7);
    d.setHours(10, 0, 0, 0);
    return aLocal(d);
  }
  $$("[data-rapido]", formRec).forEach((b) => b.addEventListener("click", () => (formRec.fecha.value = rapido(b.dataset.rapido))));

  formRec.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!id) return;
    const texto = formRec.texto.value.trim();
    const fecha = formRec.fecha.value;
    if (!texto || !fecha) return toast("Escribí qué hay que hacer y cuándo", "error");
    const boton = $('button[type="submit"]', formRec);
    boton.disabled = true;
    const r = await pedir(`/admin/api/conversaciones/${id}/recordatorios`, { metodo: "POST", datos: { texto, fecha: new Date(fecha).toISOString() } });
    boton.disabled = false;
    if (!r.ok) return toast(r.mensaje || "No se pudo guardar el recordatorio", "error");
    formRec.texto.value = "";
    formRec.fecha.value = rapido("manana");
    pintarRecordatorios(r.ficha.recordatorios);
    contadorRecordatorios(r.pendientes);
    toast("Recordatorio agendado");
  });

  async function marcar(recId, hecho) {
    const r = await pedir(`/admin/api/recordatorios/${recId}`, { metodo: "PATCH", datos: { hecho } });
    if (!r.ok) return toast(r.mensaje || "No se pudo actualizar", "error");
    contadorRecordatorios(r.pendientes);
    cargar();
  }

  async function borrarRec(recId) {
    if (!(await confirmar("Se va a borrar este recordatorio.", { boton: "Borrar" }))) return;
    const r = await pedir(`/admin/api/recordatorios/${recId}`, { metodo: "DELETE" });
    if (!r.ok) return toast(r.mensaje || "No se pudo borrar", "error");
    contadorRecordatorios(r.pendientes);
    cargar();
  }
})();
