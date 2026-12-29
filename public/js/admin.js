// Panel: avisos (toast), confirmación antes de borrar y los interruptores
// "Publicado" / "Destacado" de la lista de vehículos.
(() => {
  const { $, $$, abrirModal, cerrarModal } = window.EG;

  // ── Aviso flotante ──────────────────────────────────────
  let tTimer;
  function toast(mensaje, tipo = "ok") {
    const el = $("#toast");
    el.textContent = mensaje;
    el.className = `toast toast--${tipo}`;
    requestAnimationFrame(() => el.classList.add("visible"));
    clearTimeout(tTimer);
    tTimer = setTimeout(() => el.classList.remove("visible"), 3200);
  }
  const flash = $("#flash");
  if (flash) toast(flash.dataset.mensaje, flash.dataset.tipo);

  // ── Pedido JSON al servidor: devuelve { ok, ...datos } sin tirar error ──
  async function pedir(url, { metodo = "GET", datos } = {}) {
    try {
      const r = await fetch(url, {
        method: metodo,
        headers: { Accept: "application/json", ...(datos ? { "Content-Type": "application/json" } : {}) },
        body: datos ? JSON.stringify(datos) : undefined,
      });
      if (r.status === 401) {
        location.href = `/admin/login?volver=${encodeURIComponent(location.pathname)}`;
        return { ok: false };
      }
      const json = await r.json().catch(() => ({}));
      return { ok: r.ok && json.ok !== false, ...json };
    } catch {
      return { ok: false, mensaje: "No hay conexión. Probá de nuevo." };
    }
  }

  // ── Confirmación propia (no usa confirm() del navegador) ──
  const modalConfirmar = $("#modalConfirmar");
  let alConfirmar = null;
  function confirmar(texto, { titulo = "¿Seguro?", boton = "Eliminar" } = {}) {
    return new Promise((resolver) => {
      $("#confirmarTitulo").textContent = titulo;
      $("#confirmarTexto").textContent = texto;
      $("#confirmarSi").textContent = boton;
      alConfirmar = resolver;
      abrirModal(modalConfirmar);
      setTimeout(() => $("#confirmarSi").focus(), 50);
    });
  }
  $("#confirmarSi").addEventListener("click", () => {
    const r = alConfirmar;
    alConfirmar = null;
    cerrarModal(modalConfirmar);
    r?.(true);
  });
  // Cancelar / Esc / tocar afuera = no
  new MutationObserver(() => {
    if (modalConfirmar.hidden && alConfirmar) { alConfirmar(false); alConfirmar = null; }
  }).observe(modalConfirmar, { attributes: true, attributeFilter: ["hidden"] });

  // Formularios con data-confirmar="texto" piden confirmación antes de enviarse
  document.addEventListener("submit", async (e) => {
    const form = e.target;
    if (!form.dataset.confirmar || form.dataset.confirmado) return;
    e.preventDefault();
    if (await confirmar(form.dataset.confirmar)) {
      form.dataset.confirmado = "1";
      form.closest(".auto")?.classList.add("borrando");
      form.submit();
    }
  });

  // ── Interruptores Publicado / Destacado ─────────────────
  document.addEventListener("click", async (e) => {
    const sw = e.target.closest("[data-alternar]");
    if (!sw) return;
    const fila = sw.closest("[data-id]");
    const campo = sw.dataset.alternar;
    const antes = sw.getAttribute("aria-checked") === "true";
    // Se cambia al toque y se vuelve atrás si falla
    sw.setAttribute("aria-checked", String(!antes));
    sw.setAttribute("aria-busy", "true");
    const r = await pedir(`/admin/vehiculos/${fila.dataset.id}/${campo}`, { metodo: "PATCH" });
    sw.removeAttribute("aria-busy");
    if (!r.ok) {
      sw.setAttribute("aria-checked", String(antes));
      return toast(r.mensaje || "No se pudo guardar", "error");
    }
    sw.setAttribute("aria-checked", String(r[campo]));
    fila.classList.toggle("auto--oculto", !r.publicado);
    toast(
      campo === "publicado"
        ? r.publicado ? "Publicado en la web" : "Oculto: ya no se ve en la web"
        : r.destacado ? "Agregado a Destacados" : "Quitado de Destacados"
    );
  });

  // Actualiza los contadores de consultas nuevas (menú y pestañas)
  function contadorConsultas(n) {
    $$("[data-contador-consultas]").forEach((el) => {
      el.textContent = n;
      if (el.classList.contains("adm-nav__n")) el.hidden = !n;
    });
  }

  // ── Menú "Más" (celular) ────────────────────────────────
  const btnMas = $("#btnMas");
  const menuMas = $("#menuMas");
  const masFondo = $("#masFondo");
  function menuMasAbierto(si) {
    menuMas.hidden = !si;
    masFondo.hidden = !si;
    btnMas.setAttribute("aria-expanded", String(si));
    requestAnimationFrame(() => menuMas.classList.toggle("visible", si));
  }
  btnMas?.addEventListener("click", () => menuMasAbierto(menuMas.hidden));
  masFondo?.addEventListener("click", () => menuMasAbierto(false));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && menuMas && !menuMas.hidden) menuMasAbierto(false); });

  // ── Tiempo real (WebSocket): contador de mensajes en el menú ──
  function contadorMensajes(n) {
    $$("[data-contador-mensajes]").forEach((el) => {
      el.textContent = n > 99 ? "99+" : n;
      el.hidden = !n;
    });
    document.title = document.title.replace(/^\(\d+\+?\) /, "");
    if (n) document.title = `(${n > 99 ? "99+" : n}) ${document.title}`;
  }
  const socket = window.io ? window.io({ transports: ["websocket", "polling"] }) : null;
  if (socket) {
    socket.on("mensaje", (d) => {
      contadorMensajes(d.noLeidos);
      // Fuera de la bandeja: aviso de mensaje nuevo
      if (!document.getElementById("bandeja") && d.mensaje.direccion === "entrante") {
        toast(`💬 ${d.conversacion.nombre}: ${String(d.mensaje.texto || "").slice(0, 60)}`);
      }
    });
    socket.on("leido", (d) => contadorMensajes(d.noLeidos));
    socket.on("eliminada", (d) => contadorMensajes(d.noLeidos));
    // Empleado: le asignaron una conversación (en cualquier pantalla del panel)
    socket.on("asignada", (d) => {
      if (!d.nueva) return;
      if (typeof d.noLeidos === "number") contadorMensajes(d.noLeidos);
      if (!d.varias) toast(`📥 Te asignaron la conversación con ${d.conversacion.nombre}`);
    });
    // Varias juntas: un solo aviso
    socket.on("asignadas", (d) => toast(d.cantidad === 1 ? "📥 Te asignaron un chat nuevo" : `📥 Te asignaron ${d.cantidad} chats`));
  }

  // Vehículos: mostrar el panel "Importar Excel" y el nombre del archivo elegido
  const btnImportar = $("#btnImportar");
  if (btnImportar) {
    btnImportar.addEventListener("click", () => {
      const panel = $("#panelImportar");
      panel.hidden = !panel.hidden;
      btnImportar.setAttribute("aria-expanded", String(!panel.hidden));
    });
    $("#campoExcel")?.addEventListener("change", (e) => {
      $("#nombreExcel").textContent = e.target.files[0]?.name || "Elegir el Excel (.xlsx)";
    });
  }

  // Al abrir un chat desde otra sección (?de=…) se guarda su filtro, para volver igual
  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[href*="&de="]');
    if (a) sessionStorage.setItem(`${new URL(a.href).searchParams.get("de")}:filtro`, location.search);
  });

  // Recordatorios vencidos o de hoy (número en "Seguimiento")
  function contadorRecordatorios(n) {
    $$("[data-contador-recordatorios]").forEach((el) => {
      el.textContent = n > 99 ? "99+" : n;
      el.hidden = !n;
    });
  }

  window.ADM = { toast, pedir, confirmar, contadorConsultas, contadorMensajes, contadorRecordatorios, socket };
})();
