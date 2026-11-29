// Editor de chatbot: agregar / quitar / ordenar reglas y probar respuestas.
(() => {
  const { $, $$ } = window.EG;
  const { toast, pedir } = window.ADM;
  const form = $("#formBot");
  const lista = $("#reglas");

  function renumerar() {
    $$("[data-regla]", lista).forEach((li, i) => {
      $(".regla__num", li).textContent = i + 1;
      $('[data-mover-regla="-1"]', li).disabled = i === 0;
      $('[data-mover-regla="1"]', li).disabled = i === lista.children.length - 1;
    });
  }

  $("#btnAgregarRegla").addEventListener("click", () => {
    const base = lista.firstElementChild;
    const nueva = base.cloneNode(true);
    $$("input[type=text], textarea", nueva).forEach((i) => (i.value = ""));
    $("select", nueva).value = "contiene";
    $("input[type=checkbox]", nueva).checked = true;
    lista.append(nueva);
    renumerar();
    $('[data-campo="palabras"]', nueva).focus();
  });

  lista.addEventListener("click", (e) => {
    const quitar = e.target.closest("[data-quitar-regla]");
    const mover = e.target.closest("[data-mover-regla]");
    const li = e.target.closest("[data-regla]");
    if (quitar) {
      if (lista.children.length === 1) {
        $$("input[type=text], textarea", li).forEach((i) => (i.value = ""));
      } else li.remove();
      renumerar();
    }
    if (mover) {
      if (mover.dataset.moverRegla === "-1") li.previousElementSibling?.before(li);
      else li.nextElementSibling?.after(li);
      renumerar();
      mover.focus();
    }
  });

  // Antes de enviar: cada campo de regla recibe su nombre reglas[i][campo]
  form.addEventListener("submit", () => {
    $$("input[data-hidden-activa]", form).forEach((i) => i.remove());
    $$("[data-regla]", lista).forEach((li, i) => {
      $$("[data-campo]", li).forEach((c) => {
        if (c.type === "checkbox") {
          const h = document.createElement("input");
          Object.assign(h, { type: "hidden", name: `reglas[${i}][activa]`, value: c.checked ? "1" : "0" });
          h.dataset.hiddenActiva = "";
          li.append(h);
        } else c.name = `reglas[${i}][${c.dataset.campo}]`;
      });
    });
    cambios = false;
  });

  // Aviso si se va sin guardar (escribir en "Probar" no cuenta)
  let cambios = false;
  form.addEventListener("input", (e) => { if (!e.target.closest("#formProbar")) cambios = true; });
  window.addEventListener("beforeunload", (e) => { if (cambios) e.preventDefault(); });

  // ── Probar ──────────────────────────────────────────────
  const formProbar = $("#formProbar");
  if (formProbar) {
    const chat = $("#probarChat");
    const burbuja = (texto, clase) => {
      const d = document.createElement("div");
      d.className = `probar-msj probar-msj--${clase}`;
      d.textContent = texto;
      chat.append(d);
      chat.scrollTop = chat.scrollHeight;
    };
    // Enter en el campo de prueba prueba (y no guarda el formulario del bot)
    $("#probarTexto").addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        probar();
      }
    });
    $("#btnProbar").addEventListener("click", probar);
    async function probar() {
      const input = $("#probarTexto");
      const texto = input.value.trim();
      if (!texto) return;
      if (cambios) toast("Ojo: se prueba lo último guardado", "error");
      burbuja(texto, "cliente");
      input.value = "";
      const nuevo = $("#probarNuevo");
      const r = await pedir(`/admin/api/chatbots/${form.dataset.bot}/probar`, { metodo: "POST", datos: { texto, esNuevo: nuevo.checked } });
      if (!r.ok) return toast("No se pudo probar", "error");
      nuevo.checked = false; // después del primer mensaje ya no es nuevo
      if (!r.respuestas.length) burbuja("(el bot no responde a esto)", "nada");
      r.respuestas.forEach((t) => burbuja(t, "bot"));
      if (r.derivar) burbuja("→ El bot se pausa y la conversación queda para un asesor", "nada");
    }
  }

  renumerar();
})();
