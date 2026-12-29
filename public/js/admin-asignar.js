// Asignar varios chats a la vez: filtrar, marcar y pasárselos a un vendedor.
(() => {
  const { $, $$ } = window.EG;
  const { toast, pedir, confirmar } = window.ADM;

  const filas = [...$$(".rep__fila")];
  const buscar = $("#repBuscar");
  const vendedor = $("#repVendedor");
  const todos = $("#repTodos");
  const barra = $("#repBarra");
  const destino = $("#repDestino");
  const casilla = (f) => $("input[type=checkbox]", f);
  const visibles = () => filas.filter((f) => !f.hidden);
  const marcadas = () => filas.filter((f) => casilla(f).checked);

  function pintarSeleccion() {
    const n = marcadas().length;
    const v = visibles().length;
    todos.checked = n > 0 && n === v;
    todos.indeterminate = n > 0 && n < v;
    todos.disabled = !v;
    barra.hidden = !n;
    $("#repElegidos").textContent = n === 1 ? "1 chat marcado" : `${n} chats marcados`;
    $("#repCuenta").textContent = v === 1 ? "1 chat" : `${v} chats`;
    $("#repVacio").hidden = v > 0;
  }

  function filtrar() {
    const q = buscar.value.trim().toLowerCase();
    const v = vendedor.value;
    filas.forEach((f) => {
      const suyo = !v || (v === "sin" ? !f.dataset.vendedor : f.dataset.vendedor === v);
      f.hidden = !(suyo && f.dataset.texto.includes(q));
      // Lo que no se ve no queda marcado: así no se asigna nada sin querer
      if (f.hidden) casilla(f).checked = false;
    });
    pintarSeleccion();
  }

  // Cantidades del selector ("Sin asignar (3)")
  function contar() {
    [...vendedor.options].forEach((o) => {
      const n = filas.filter((f) => !o.value || (o.value === "sin" ? !f.dataset.vendedor : f.dataset.vendedor === o.value)).length;
      o.textContent = `${o.dataset.nombre} (${n})`;
    });
  }

  buscar.addEventListener("input", filtrar);
  vendedor.addEventListener("change", () => {
    // Queda en la dirección: al volver de un chat se mantiene el filtro
    history.replaceState(null, "", vendedor.value ? `?vendedor=${vendedor.value}` : location.pathname);
    filtrar();
  });
  todos.addEventListener("change", () => {
    visibles().forEach((f) => { casilla(f).checked = todos.checked; });
    pintarSeleccion();
  });
  $(".rep__lista").addEventListener("change", pintarSeleccion);

  barra.addEventListener("submit", async (e) => {
    e.preventDefault();
    const elegidas = marcadas();
    if (!elegidas.length || !destino.value) return;
    const id = destino.value === "sin" ? "" : destino.value;
    const nombre = id ? $(`option[value="${id}"]`, vendedor).dataset.nombre : "";
    // Chats que hoy atiende otra persona: se pregunta antes de sacárselos
    const deOtro = elegidas.filter((f) => f.dataset.vendedor && f.dataset.vendedor !== id).length;
    if (deOtro) {
      const cuales = deOtro === 1 ? "1 de los chats marcados ya lo atiende un vendedor y va a dejar de verlo." : `${deOtro} de los chats marcados ya los atiende un vendedor y va a dejar de verlos.`;
      if (!(await confirmar(cuales, { titulo: id ? `¿Pasar a ${nombre}?` : "¿Dejar sin asignar?", boton: "Sí, cambiar" }))) return;
    }
    const boton = $("button", barra);
    boton.disabled = true;
    const r = await pedir("/admin/api/asignar", { metodo: "POST", datos: { ids: elegidas.map((f) => Number(f.dataset.chat)), usuario_id: id || null } });
    boton.disabled = false;
    if (!r.ok) return toast(r.mensaje || "No se pudieron asignar", "error");
    elegidas.forEach((f) => {
      f.dataset.vendedor = id;
      $("[data-nombre-vendedor]", f).textContent = nombre || "Sin asignar";
      $(".rep__vendedor", f).classList.toggle("rep__vendedor--nadie", !id);
      casilla(f).checked = false;
    });
    destino.value = "";
    contar();
    filtrar();
    const n = elegidas.length;
    toast(id ? `${n} ${n === 1 ? "chat asignado" : "chats asignados"} a ${nombre}` : `${n} ${n === 1 ? "chat quedó" : "chats quedaron"} sin asignar`);
  });

  // Filtro inicial (?vendedor=). El navegador puede restaurar casillas viejas: se empieza de cero
  filas.forEach((f) => { casilla(f).checked = false; });
  vendedor.value = new URLSearchParams(location.search).get("vendedor") || "";
  if (vendedor.selectedIndex < 0) vendedor.value = "";
  filtrar();
})();
