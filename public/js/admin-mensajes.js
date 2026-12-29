// Bandeja unificada: lista de conversaciones de todos los canales, chat abierto,
// respuestas, pausa del bot y actualización en tiempo real por WebSocket.
(() => {
  const { $, $$, abrirModal, cerrarModal } = window.EG;
  const { toast, pedir, confirmar, contadorMensajes, contadorConsultas, socket } = window.ADM;

  const bandeja = $("#bandeja");
  const listaEl = $("#listaConv");
  const mensajesEl = $("#mensajes");
  const hilo = $("#hilo");
  const campo = $("#campoMensaje");

  const NOMBRES = { whatsapp: "WhatsApp", instagram: "Instagram", facebook: "Facebook", telegram: "Telegram", zernio: "Zernio", web: "Consulta web" };
  // Las conversaciones que llegan por Zernio se muestran con su red real (Messenger / Instagram)
  const ORIGENES = { facebook: "Messenger", instagram: "Instagram", whatsapp: "WhatsApp", telegram: "Telegram", tiktok: "TikTok" };
  const ICONO_ORIGEN = { facebook: "facebook", instagram: "instagram", whatsapp: "whatsapp", telegram: "telegram", tiktok: "message-circle", web: "message-circle" };
  const esZernio = (c) => c?.canal?.tipo === "zernio";
  // Red de la conversación: la de origen si viene por Zernio, si no la del canal
  const red = (c) => (esZernio(c) ? c.origen || "facebook" : c.canal?.tipo);
  const esWeb = (c) => c?.canal?.tipo === "web";
  const concesionaria = bandeja.dataset.concesionaria || "";
  // Teléfono → número de WhatsApp (Argentina: 549 + característica sin el 0)
  const numeroWa = (tel) => {
    const t = String(tel || "").replace(/\D/g, "");
    return t.startsWith("54") ? t : "549" + t.replace(/^0/, "");
  };
  const soloTel = (tel) => String(tel || "").replace(/[^\d+]/g, "");
  const ESTADOS_CONSULTA = { nueva: "Nueva", contactado: "Contactado", cerrada: "Cerrada" };
  // Si se llegó desde Seguimiento, la flecha de volver lleva de nuevo ahí (también en PC)
  const deSeguimiento = new URLSearchParams(location.search).get("de") === "seguimiento";
  const canalInicial = new URLSearchParams(location.search).get("canal") || "";
  // Empleado: solo ve sus conversaciones; no asigna ni borra
  const esEmpleado = bandeja.dataset.rol === "empleado";
  const estado = { conversaciones: [], filtro: { canal: canalInicial, q: "", noLeidos: false, sinAsignar: false }, abierta: null, mensajes: [], hayMas: false };
  const primerNombre = (n) => String(n || "").trim().split(/\s+/)[0];
  const ETAPAS = JSON.parse($("#datosEtapas")?.textContent || "{}");

  // ── Utilidades ──────────────────────────────────────────
  const icono = (n) => $(`#ico-${n}`)?.content.firstElementChild.cloneNode(true) || document.createElement("span");
  const el = (tag, clase, texto) => {
    const e = document.createElement(tag);
    if (clase) e.className = clase;
    if (texto != null) e.textContent = texto;
    return e;
  };
  const iniciales = (n) => String(n || "?").trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join("").toUpperCase() || "?";
  const mismoDia = (a, b) => a.toDateString() === b.toDateString();
  function hora(fecha, corta = true) {
    const d = new Date(fecha);
    const hoy = new Date();
    const hm = d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });
    if (!corta) return hm;
    if (mismoDia(d, hoy)) return hm;
    const ayer = new Date(hoy);
    ayer.setDate(hoy.getDate() - 1);
    if (mismoDia(d, ayer)) return "Ayer";
    return d.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit" });
  }
  function dia(fecha) {
    const d = new Date(fecha);
    const hoy = new Date();
    const ayer = new Date(hoy);
    ayer.setDate(hoy.getDate() - 1);
    if (mismoDia(d, hoy)) return "Hoy";
    if (mismoDia(d, ayer)) return "Ayer";
    return d.toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" });
  }
  // Texto con saltos de línea y *negrita* (sin usar innerHTML con texto del cliente)
  function textoRico(cont, texto) {
    String(texto || "").split(/(\*[^*\n]+\*)/g).forEach((parte) => {
      if (/^\*[^*\n]+\*$/.test(parte)) cont.append(el("strong", null, parte.slice(1, -1)));
      else if (parte) cont.append(document.createTextNode(parte));
    });
  }
  function avatar(c) {
    const a = el("span", "avatar");
    a.append(el("span", "avatar__ini", iniciales(c.nombre)));
    const r = red(c);
    const b = el("span", `avatar__canal canal-bg--${r}`);
    b.append(icono(ICONO_ORIGEN[r] || r));
    a.append(b);
    return a;
  }

  // ── Lista de conversaciones ─────────────────────────────
  const coincideFiltro = (c) => {
    const f = estado.filtro;
    if (f.canal && red(c) !== f.canal) return false;
    if (f.noLeidos && !c.no_leidos && c.id !== estado.abierta) return false;
    if (f.sinAsignar && c.asignado && c.id !== estado.abierta) return false;
    if (f.q) {
      const t = `${c.nombre} ${c.usuario || ""} ${c.telefono || ""} ${c.ultimo_mensaje || ""}`.toLowerCase();
      if (!t.includes(f.q.toLowerCase())) return false;
    }
    return true;
  };

  function itemConversacion(c) {
    const li = el("li", "conv");
    li.dataset.id = c.id;
    if (c.id === estado.abierta) li.classList.add("activa");
    if (c.no_leidos) li.classList.add("conv--no-leida");
    const b = el("button", "conv__btn");
    b.type = "button";
    b.append(avatar(c));
    const cuerpo = el("span", "conv__cuerpo");
    const fila1 = el("span", "conv__fila");
    fila1.append(el("strong", "conv__nombre", c.nombre), el("time", "conv__hora", c.ultimo_mensaje_en ? hora(c.ultimo_mensaje_en) : ""));
    const fila2 = el("span", "conv__fila");
    // Vista previa sin los * de negrita
    const ultimo = el("span", "conv__ultimo", String(c.ultimo_mensaje || "").replace(/\*/g, ""));
    fila2.append(ultimo);
    // Etapa del seguimiento (no se muestra "Nuevo", que es lo normal)
    if (c.etapa && c.etapa !== "nuevo") {
      fila2.append(el("span", `conv__etapa etapa--${c.etapa}`, ETAPAS[c.etapa] || c.etapa));
    }
    // Administradores: quién atiende la conversación
    if (!esEmpleado && c.asignado) {
      const a = el("span", "conv__asignado");
      a.title = `Asignada a ${c.asignado.nombre}`;
      a.append(icono("user"), document.createTextNode(primerNombre(c.asignado.nombre)));
      fila2.append(a);
    }
    if (c.bot_pausado) {
      const p = el("span", "conv__pausa");
      p.title = "Bot pausado";
      p.append(icono("bot"));
      fila2.append(p);
    }
    if (c.no_leidos) fila2.append(el("b", "conv__n", c.no_leidos > 99 ? "99+" : String(c.no_leidos)));
    cuerpo.append(fila1, fila2);
    b.append(cuerpo);
    b.addEventListener("click", () => abrir(c.id));
    li.append(b);
    return li;
  }

  function pintarLista() {
    const visibles = estado.conversaciones.filter(coincideFiltro);
    listaEl.replaceChildren(...visibles.map(itemConversacion));
    $("#listaVacia").hidden = visibles.length > 0;
    $("#listaVaciaTexto").textContent = estado.conversaciones.length
      ? "No hay conversaciones con ese filtro."
      : esEmpleado
        ? "Todavía no te asignaron conversaciones."
        : "Todavía no llegaron mensajes.";
  }

  async function cargarLista() {
    const r = await pedir("/admin/api/conversaciones");
    if (!r.ok) return toast(r.mensaje || "No se pudieron cargar las conversaciones", "error");
    estado.conversaciones = r.conversaciones;
    pintarLista();
  }

  // Inserta o actualiza una conversación y la sube arriba de todo
  function actualizarConversacion(c, { subir = true } = {}) {
    const i = estado.conversaciones.findIndex((x) => x.id === c.id);
    if (i >= 0) estado.conversaciones.splice(i, 1);
    if (subir || i < 0) estado.conversaciones.unshift(c);
    else estado.conversaciones.splice(i, 0, c);
    pintarLista();
  }

  // Filtros
  let esperaBusqueda;
  $("#buscarConv").addEventListener("input", (e) => {
    clearTimeout(esperaBusqueda);
    esperaBusqueda = setTimeout(() => { estado.filtro.q = e.target.value.trim(); pintarLista(); }, 120);
  });
  $$("[data-filtro-canal]").forEach((b) => b.classList.toggle("activo", b.dataset.filtroCanal === estado.filtro.canal));
  $$("[data-filtro-canal]").forEach((b) =>
    b.addEventListener("click", () => {
      estado.filtro.canal = b.dataset.filtroCanal;
      $$("[data-filtro-canal]").forEach((x) => x.classList.toggle("activo", x === b));
      pintarLista();
    })
  );
  $("#filtroNoLeidos").addEventListener("click", (e) => {
    estado.filtro.noLeidos = !estado.filtro.noLeidos;
    e.currentTarget.classList.toggle("activo", estado.filtro.noLeidos);
    e.currentTarget.setAttribute("aria-pressed", String(estado.filtro.noLeidos));
    pintarLista();
  });
  $("#filtroSinAsignar")?.addEventListener("click", (e) => {
    estado.filtro.sinAsignar = !estado.filtro.sinAsignar;
    e.currentTarget.classList.toggle("activo", estado.filtro.sinAsignar);
    e.currentTarget.setAttribute("aria-pressed", String(estado.filtro.sinAsignar));
    pintarLista();
  });

  // ── Conversación abierta ────────────────────────────────
  // Consulta del formulario de la web: tarjeta con el vehículo, el mensaje, los datos de contacto y el estado
  function tarjetaConsulta(m) {
    const fila = el("div", "msj msj--entrante msj--consulta");
    fila.dataset.id = m.id;
    const b = el("div", "msj__burbuja consulta-msj");
    const etq = el("span", "msj__autor consulta-msj__etq");
    etq.append(icono("message-circle"), document.createTextNode("Consulta desde la web"));
    b.append(etq);
    const c = m.consulta;
    if (!c) {
      const t = el("div", "msj__texto");
      textoRico(t, m.texto);
      b.append(t, el("small", "consulta-msj__borrada", "La consulta se borró de la sección Consultas"));
    } else {
      b.append(el("strong", "consulta-msj__motivo", c.motivo));
      if (c.vehiculo) {
        const a = el("a", "consulta-msj__auto");
        a.href = `/admin/vehiculos/${c.vehiculo.id}/editar`;
        a.append(icono("car"), el("span", null, c.vehiculo.titulo));
        b.append(a);
      }
      if (c.mensaje) b.append(el("p", "consulta-msj__mensaje", `“${c.mensaje}”`));
      const datos = el("div", "consulta-msj__datos");
      const quien = el("span");
      quien.append(icono("user"), document.createTextNode(c.nombre));
      const tel = el("a");
      tel.href = `tel:${soloTel(c.telefono)}`;
      tel.append(icono("phone"), document.createTextNode(c.telefono));
      datos.append(quien, tel);
      b.append(datos);

      const pie = el("div", "consulta-msj__pie");
      const sel = el("select", `estado-select estado-select--${c.estado}`);
      sel.setAttribute("aria-label", "Estado de la consulta");
      sel.dataset.consulta = c.id;
      Object.entries(ESTADOS_CONSULTA).forEach(([v, t]) => {
        const o = el("option", null, t);
        o.value = v;
        o.selected = v === c.estado;
        sel.append(o);
      });
      sel.addEventListener("change", () => cambiarEstadoConsulta(c, sel.value));
      pie.append(sel);
      b.append(pie);
    }
    b.append(el("span", "msj__pie", hora(m.creado_en, false)));
    fila.append(b);
    return fila;
  }

  async function cambiarEstadoConsulta(c, valor) {
    const r = await pedir(`/admin/consultas/${c.id}`, { metodo: "PATCH", datos: { estado: valor } });
    if (!r.ok) return toast(r.mensaje || "No se pudo cambiar el estado", "error");
    c.estado = r.estado;
    $$(`[data-consulta="${c.id}"]`).forEach((x) => { x.value = r.estado; x.className = `estado-select estado-select--${r.estado}`; });
    if (contadorConsultas) contadorConsultas(r.nuevas);
  }

  function burbuja(m) {
    if (m.tipo === "consulta") return tarjetaConsulta(m);
    const fila = el("div", `msj msj--${m.direccion} msj--${m.autor}`);
    fila.dataset.id = m.id;
    const b = el("div", "msj__burbuja");
    if (m.autor === "bot") {
      const etq = el("span", "msj__autor");
      etq.append(icono("bot"), document.createTextNode("Bot"));
      b.append(etq);
    } else if (m.autor === "agente" && m.agente) {
      // Quién del equipo respondió
      const etq = el("span", "msj__autor msj__autor--agente");
      etq.append(icono("user"), document.createTextNode(m.agente));
      b.append(etq);
    }
    if (m.media_url && m.tipo === "imagen") {
      const img = el("img", "msj__img");
      img.src = m.media_url;
      img.alt = "Imagen recibida";
      img.loading = "lazy";
      b.append(img);
    }
    const t = el("div", "msj__texto");
    textoRico(t, m.texto);
    b.append(t);
    const pie = el("span", "msj__pie", hora(m.creado_en, false));
    if (m.direccion === "saliente") {
      const est = el("span", `msj__estado msj__estado--${m.estado}`);
      if (m.estado === "error") {
        est.append(icono("alert"));
        est.title = `No se pudo enviar: ${m.error || ""}`;
      } else if (m.estado === "simulado") {
        est.append(icono("clock"));
        est.title = "Modo demo: guardado, no enviado";
      } else {
        est.append(icono("check-circle"));
        est.title = "Enviado";
      }
      pie.append(est);
    }
    b.append(pie);
    if (m.estado === "error") b.append(el("small", "msj__error", "No se envió: " + (m.error || "error desconocido")));
    fila.append(b);
    return fila;
  }

  function pintarMensajes({ alFinal = true } = {}) {
    const frag = [];
    let diaAnterior = "";
    for (const m of estado.mensajes) {
      const d = dia(m.creado_en);
      if (d !== diaAnterior) {
        frag.push(el("div", "msj-dia", d));
        diaAnterior = d;
      }
      frag.push(burbuja(m));
    }
    mensajesEl.replaceChildren(...frag);
    $("#btnAnteriores").hidden = !estado.hayMas;
    if (alFinal) hilo.scrollTop = hilo.scrollHeight;
  }

  function pintarCabecera(c) {
    $("#chatAvatar").replaceWith(Object.assign(avatar(c), { id: "chatAvatar" }));
    $("#chatNombre").textContent = c.nombre;
    const sub = [esZernio(c) ? `${ORIGENES[c.origen] || "Mensaje"} vía Zernio` : NOMBRES[c.canal?.tipo], c.usuario ? "@" + c.usuario : null, c.telefono]
      .filter(Boolean)
      .join(" · ");
    $("#chatSub").textContent = sub;
    const btnBot = $("#btnBot");
    btnBot.setAttribute("aria-pressed", String(c.bot_pausado));
    btnBot.classList.toggle("pausado", c.bot_pausado);
    $("#btnBotTexto").textContent = c.bot_pausado ? "Bot pausado" : "Bot activo";
    const web = esWeb(c);
    $("#chatDemo").hidden = web || c.canal?.estado !== "demo";
    // Consultas de la web: sin bot ni caja de respuesta; se contesta por WhatsApp o teléfono
    btnBot.hidden = web;
    $("#formEnviar").hidden = web;
    $("#chatWeb").hidden = !web;
    if (web) {
      const saludo = `Hola ${c.nombre}! Te escribo de ${concesionaria} por tu consulta.`;
      $("#webWhatsapp").href = `https://wa.me/${numeroWa(c.telefono)}?text=${encodeURIComponent(saludo)}`;
      $("#webLlamar").href = `tel:${soloTel(c.telefono)}`;
      $("#webTelefono").textContent = c.telefono || "Llamar";
    }
    const asignar = $("#asignarA");
    if (asignar) asignar.value = c.asignado ? String(c.asignado.id) : "";
  }

  // ── Asignar a alguien del equipo (administradores) ──────
  $("#asignarA")?.addEventListener("change", async (e) => {
    const id = estado.abierta;
    const r = await pedir(`/admin/api/conversaciones/${id}/asignar`, { metodo: "PATCH", datos: { usuario_id: e.target.value || null } });
    if (!r.ok) {
      const c = estado.conversaciones.find((x) => x.id === id);
      e.target.value = c?.asignado ? String(c.asignado.id) : "";
      return toast(r.mensaje || "No se pudo asignar", "error");
    }
    actualizarConversacion(r.conversacion, { subir: false });
    toast(r.conversacion.asignado ? `Asignada a ${r.conversacion.asignado.nombre}` : "Quedó sin asignar");
  });

  // Al escribirle por WhatsApp, las consultas nuevas de esa conversación pasan a "Contactado"
  $("#webWhatsapp").addEventListener("click", () => {
    estado.mensajes
      .filter((m) => m.consulta && m.consulta.estado === "nueva")
      .forEach((m) => cambiarEstadoConsulta(m.consulta, "contactado"));
  });

  async function abrir(id, { enfocar = true } = {}) {
    estado.abierta = Number(id);
    $$(".conv").forEach((li) => li.classList.toggle("activa", Number(li.dataset.id) === estado.abierta));
    bandeja.classList.add("con-chat");
    $("#chatVacio").hidden = true;
    $("#chatAbierto").hidden = false;
    history.replaceState(null, "", `/admin/mensajes?c=${id}${deSeguimiento ? "&de=seguimiento" : ""}`);

    const r = await pedir(`/admin/api/conversaciones/${id}/mensajes`);
    if (!r.ok) {
      toast(r.mensaje || "No se pudo abrir la conversación", "error");
      return cerrarChat();
    }
    if (estado.abierta !== Number(id)) return; // se eligió otra mientras cargaba
    estado.mensajes = r.mensajes;
    estado.hayMas = r.hayMas;
    pintarCabecera(r.conversacion);
    pintarMensajes();
    // La ficha del cliente (admin-ficha.js) se entera de qué conversación se abrió
    document.dispatchEvent(new CustomEvent("conversacion:abierta", { detail: r.conversacion }));
    if (r.conversacion.no_leidos) marcarLeido(id);
    if (enfocar && !esWeb(r.conversacion) && window.matchMedia("(hover: hover)").matches) campo.focus();
  }

  function cerrarChat() {
    estado.abierta = null;
    bandeja.classList.remove("con-chat");
    $("#chatAbierto").hidden = true;
    $("#chatVacio").hidden = false;
    $$(".conv.activa").forEach((li) => li.classList.remove("activa"));
    history.replaceState(null, "", "/admin/mensajes");
    document.dispatchEvent(new CustomEvent("conversacion:cerrada"));
  }
  const btnVolver = $("#btnVolver");
  if (deSeguimiento) {
    bandeja.classList.add("de-seguimiento");
    btnVolver.title = "Volver a Seguimiento";
    btnVolver.setAttribute("aria-label", btnVolver.title);
  }
  btnVolver.addEventListener("click", () => {
    if (!deSeguimiento) return cerrarChat();
    // admin-seguimiento.js guarda con qué filtro estaba
    location.href = `/admin/seguimiento${sessionStorage.getItem("seguimiento:filtro") || ""}`;
  });

  async function marcarLeido(id) {
    const c = estado.conversaciones.find((x) => x.id === Number(id));
    if (c) { c.no_leidos = 0; pintarLista(); }
    const r = await pedir(`/admin/api/conversaciones/${id}/leido`, { metodo: "POST" });
    if (r.ok) contadorMensajes(r.noLeidos);
  }

  // Mensajes anteriores
  $("#btnAnteriores").addEventListener("click", async () => {
    const primero = estado.mensajes[0];
    if (!primero) return;
    const alto = hilo.scrollHeight;
    const r = await pedir(`/admin/api/conversaciones/${estado.abierta}/mensajes?antes=${primero.id}`);
    if (!r.ok) return;
    estado.mensajes = [...r.mensajes, ...estado.mensajes];
    estado.hayMas = r.hayMas;
    pintarMensajes({ alFinal: false });
    hilo.scrollTop = hilo.scrollHeight - alto;
  });

  function agregarMensaje(m) {
    if (estado.mensajes.some((x) => x.id === m.id)) return;
    const abajo = hilo.scrollHeight - hilo.scrollTop - hilo.clientHeight < 120;
    estado.mensajes.push(m);
    pintarMensajes({ alFinal: abajo || m.direccion === "saliente" });
  }

  // ── Responder ───────────────────────────────────────────
  const autoAlto = () => {
    campo.style.height = "auto";
    campo.style.height = Math.min(campo.scrollHeight, 160) + "px";
  };
  campo.addEventListener("input", autoAlto);
  campo.addEventListener("keydown", (e) => {
    // En PC: Enter envía y Shift+Enter hace un salto de línea. En celular, Enter es salto de línea.
    if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(hover: hover)").matches) {
      e.preventDefault();
      $("#formEnviar").requestSubmit();
    }
  });
  $("#formEnviar").addEventListener("submit", async (e) => {
    e.preventDefault();
    const texto = campo.value.trim();
    if (!texto || !estado.abierta) return;
    const boton = $(".chat__enviar", e.target);
    boton.disabled = true;
    campo.value = "";
    autoAlto();
    const r = await pedir(`/admin/api/conversaciones/${estado.abierta}/mensajes`, { metodo: "POST", datos: { texto } });
    boton.disabled = false;
    if (!r.ok) {
      campo.value = texto;
      autoAlto();
      return toast(r.mensaje || "No se pudo enviar", "error");
    }
    agregarMensaje(r.mensaje);
    if (r.mensaje.estado === "error") toast("La plataforma rechazó el mensaje: " + (r.mensaje.error || ""), "error");
    campo.focus();
  });

  // ── Bot y borrar ────────────────────────────────────────
  $("#btnBot").addEventListener("click", async (e) => {
    const pausar = e.currentTarget.getAttribute("aria-pressed") !== "true";
    const r = await pedir(`/admin/api/conversaciones/${estado.abierta}/bot`, { metodo: "PATCH", datos: { pausado: pausar } });
    if (!r.ok) return toast("No se pudo cambiar el bot", "error");
    const c = estado.conversaciones.find((x) => x.id === estado.abierta);
    if (c) { c.bot_pausado = r.bot_pausado; pintarCabecera(c); pintarLista(); }
    toast(r.bot_pausado ? "Bot pausado en esta conversación" : "Bot activado en esta conversación");
  });

  $("#btnBorrarConv")?.addEventListener("click", async () => {
    const c = estado.conversaciones.find((x) => x.id === estado.abierta);
    if (!(await confirmar(`Se va a borrar la conversación con ${c?.nombre || "este contacto"} y todos sus mensajes.`))) return;
    const r = await pedir(`/admin/api/conversaciones/${estado.abierta}`, { metodo: "DELETE" });
    if (!r.ok) return toast("No se pudo borrar", "error");
    estado.conversaciones = estado.conversaciones.filter((x) => x.id !== estado.abierta);
    cerrarChat();
    pintarLista();
    toast("Conversación eliminada");
  });

  // ── Simulador ───────────────────────────────────────────
  const modalSimular = $("#modalSimular");
  // Solo lo ve el superadmin
  $("#btnSimular")?.addEventListener("click", () => abrirModal(modalSimular));
  $("#formSimular").addEventListener("submit", async (e) => {
    e.preventDefault();
    const datos = Object.fromEntries(new FormData(e.target));
    const r = await pedir("/admin/api/simular", { metodo: "POST", datos });
    if (!r.ok) return toast(r.mensaje || "No se pudo simular", "error");
    cerrarModal(modalSimular);
    toast("Mensaje simulado: llegó a la bandeja");
  });

  // ── Tiempo real ─────────────────────────────────────────
  if (socket) {
    socket.on("mensaje", (d) => {
      const c = d.conversacion;
      if (c.id === estado.abierta) {
        agregarMensaje(d.mensaje);
        // Si la estoy mirando, el mensaje entrante ya está leído
        if (d.mensaje.direccion === "entrante" && !document.hidden) {
          c.no_leidos = 0;
          marcarLeido(c.id);
        }
        pintarCabecera(c);
      }
      actualizarConversacion(c);
    });
    socket.on("leido", (d) => {
      const c = estado.conversaciones.find((x) => x.id === d.id);
      if (c && c.no_leidos) { c.no_leidos = 0; pintarLista(); }
    });
    socket.on("bot", (d) => {
      const c = estado.conversaciones.find((x) => x.id === d.id);
      if (!c) return;
      c.bot_pausado = d.bot_pausado;
      pintarLista();
      if (c.id === estado.abierta) pintarCabecera(c);
    });
    socket.on("eliminada", (d) => {
      const tenia = estado.conversaciones.some((x) => x.id === d.id);
      estado.conversaciones = estado.conversaciones.filter((x) => x.id !== d.id);
      if (estado.abierta === d.id) {
        cerrarChat();
        if (esEmpleado && tenia) toast("Esa conversación se le pasó a otra persona del equipo");
      }
      pintarLista();
    });
    // Se asignó (o se reasignó) una conversación
    socket.on("asignada", (d) => {
      const c = d.conversacion;
      if (!c) return;
      // Empleado: le llega una conversación nueva para atender
      actualizarConversacion(c, { subir: !!d.nueva });
      if (c.id === estado.abierta) {
        pintarCabecera(c);
        document.dispatchEvent(new CustomEvent("conversacion:actualizada", { detail: c }));
      }
    });
    // Si se cortó la conexión y volvió, se recarga todo por si llegó algo
    socket.io.on("reconnect", () => {
      cargarLista();
      if (estado.abierta) abrir(estado.abierta, { enfocar: false });
    });
  }
  // Al volver a la pestaña, lo abierto queda leído
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && estado.abierta) {
      const c = estado.conversaciones.find((x) => x.id === estado.abierta);
      if (c?.no_leidos) marcarLeido(c.id);
    }
  });

  // ── Inicio ──────────────────────────────────────────────
  cargarLista().then(() => {
    const abrirId = Number(bandeja.dataset.abrir);
    if (abrirId) abrir(abrirId);
  });
})();
