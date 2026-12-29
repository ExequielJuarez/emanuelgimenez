// Canales: guardar credenciales, probar la conexión, desconectar y activar/desactivar.
(() => {
  const { $, $$ } = window.EG;
  const { toast, pedir, confirmar } = window.ADM;
  const ESTADOS = { conectado: "Conectado", demo: "Modo demo", error: "Error" };

  // Copiar URL / token del webhook
  $$("[data-copiar]").forEach((b) =>
    b.addEventListener("click", async () => {
      const texto = $("#" + b.dataset.copiar).textContent.trim();
      try {
        await navigator.clipboard.writeText(texto);
        toast("Copiado");
      } catch {
        toast("No se pudo copiar: seleccionalo a mano", "error");
      }
    })
  );

  // Refleja el estado del canal en su tarjeta
  function pintar(tarjeta, canal, detalle) {
    const est = $("[data-estado]", tarjeta);
    est.textContent = ESTADOS[canal.estado];
    est.className = `estado-canal estado-canal--${canal.estado}`;
    const err = $("[data-error]", tarjeta);
    err.hidden = !(canal.estado === "error" && canal.ultimo_error);
    $("span", err).textContent = canal.ultimo_error || "";
    $("[data-probar]", tarjeta).hidden = !canal.configurado;
    $("[data-desconectar]", tarjeta).hidden = !canal.configurado;
    // Los secretos guardados se muestran tapados en el placeholder
    $$("input[type=password]", tarjeta).forEach((i) => {
      const v = canal.valores?.[i.name];
      i.value = "";
      i.placeholder = v ? `${v} (guardado)` : "";
    });
    if (detalle) toast(detalle, canal.estado === "error" ? "error" : "ok");
  }

  // Plantilla de WhatsApp (Zernio): con ella se contestan las consultas de la web
  const PLANTILLA = {
    falta: "Todavía no está creada.",
    PENDING: "En revisión: Meta tarda hasta 24 h en aprobarla.",
    APPROVED: "✅ Aprobada: ya podés contestar las consultas de la web desde Mensajes.",
    REJECTED: "Meta la rechazó. Mirá el motivo en Zernio → WhatsApp → Templates.",
  };
  async function verPlantilla(caja, id, metodo = "GET") {
    const r = await pedir(`/admin/canales/${id}/plantilla`, { metodo });
    $("[data-plantilla-estado]", caja).textContent = r.ok ? PLANTILLA[r.estado] || `Estado: ${r.estado}` : r.mensaje || "No se pudo consultar";
    if (!r.ok) return;
    const t = $("[data-plantilla-texto]", caja);
    t.textContent = r.texto.replace("{{1}}", "(nombre)").replace("{{2}}", "(lo que escriba el vendedor)");
    t.hidden = false;
    $("[data-crear-plantilla]", caja).hidden = r.estado !== "falta";
  }

  $$("[data-canal]").forEach((tarjeta) => {
    const id = tarjeta.dataset.canal;
    const caja = $("[data-plantilla]", tarjeta);
    if (caja) {
      verPlantilla(caja, id);
      $("[data-crear-plantilla]", caja).addEventListener("click", async (e) => {
        const boton = e.currentTarget;
        boton.disabled = true;
        await verPlantilla(caja, id, "POST");
        boton.disabled = false;
      });
    }
    const form = $("[data-form-canal]", tarjeta);

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const boton = $("button[type=submit]", form);
      boton.disabled = true;
      boton.lastChild.textContent = " Conectando…";
      const r = await pedir(`/admin/canales/${id}`, { metodo: "POST", datos: Object.fromEntries(new FormData(form)) });
      boton.disabled = false;
      boton.lastChild.textContent = " Guardar y conectar";
      if (!r.canal) return toast(r.mensaje || "No se pudo guardar", "error");
      pintar(tarjeta, r.canal, r.ok ? `✅ Conectado: ${r.detalle}` : r.detalle);
    });

    $("[data-probar]", tarjeta).addEventListener("click", async (e) => {
      e.currentTarget.disabled = true;
      const r = await pedir(`/admin/canales/${id}/probar`, { metodo: "POST" });
      e.currentTarget.disabled = false;
      if (!r.canal) return toast(r.mensaje || "No se pudo probar", "error");
      pintar(tarjeta, r.canal, r.ok ? `✅ Funciona: ${r.detalle}` : r.detalle);
    });

    $("[data-desconectar]", tarjeta).addEventListener("click", async () => {
      if (!(await confirmar("Se borran los datos de conexión y el canal vuelve a modo demo. Las conversaciones se conservan.", { boton: "Desconectar" }))) return;
      const r = await pedir(`/admin/canales/${id}/desconectar`, { metodo: "POST" });
      if (!r.ok) return toast("No se pudo desconectar", "error");
      $$("input:not([name=nombre])", form).forEach((i) => (i.value = ""));
      pintar(tarjeta, r.canal, "Canal desconectado");
    });

    $("[data-activo]", tarjeta).addEventListener("click", async (e) => {
      const sw = e.currentTarget;
      const r = await pedir(`/admin/canales/${id}/activo`, { metodo: "PATCH" });
      if (!r.ok) return toast("No se pudo cambiar", "error");
      sw.setAttribute("aria-checked", String(r.activo));
      tarjeta.classList.toggle("canal--inactivo", !r.activo);
      toast(r.activo ? "Canal activado" : "Canal desactivado: no recibe ni envía mensajes");
    });
  });
})();
