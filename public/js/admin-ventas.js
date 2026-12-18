// Ventas: mostrar/ocultar el formulario, completar el precio con el del vehículo elegido
// y mostrar "Descripción" solo cuando el vehículo no está en el stock.
(() => {
  const { $ } = window.EG;
  const panel = $("#panelVenta");
  const btn = $("#btnNuevaVenta");
  if (!panel || !btn) return;
  const vehiculo = $("#ventaVehiculo");
  const precio = $("#ventaPrecio");
  const otro = $("#ventaOtroCampo");
  const ocultar = $("#ventaOcultarCampo");
  const fmt = new Intl.NumberFormat("es-AR");

  function abrir(si) {
    panel.hidden = !si;
    btn.setAttribute("aria-expanded", String(si));
    if (si) {
      panel.scrollIntoView({ behavior: "smooth", block: "start" });
      $("input[name=cliente]", panel).focus({ preventScroll: true });
    }
  }
  btn.addEventListener("click", () => abrir(panel.hidden));
  $("#btnCancelarVenta").addEventListener("click", () => abrir(false));

  function alElegir({ conPrecio = true } = {}) {
    const op = vehiculo.selectedOptions[0];
    const enStock = !!vehiculo.value;
    otro.hidden = enStock;
    $("input", otro).required = !enStock;
    ocultar.hidden = !enStock;
    // Sugiere el precio publicado (se puede cambiar)
    if (conPrecio && enStock && op.dataset.precio && !precio.dataset.tocado) precio.value = fmt.format(Number(op.dataset.precio));
  }
  vehiculo.addEventListener("change", () => alElegir());
  precio.addEventListener("input", () => (precio.dataset.tocado = "1"));
  alElegir();
})();
