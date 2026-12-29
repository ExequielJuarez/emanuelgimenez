// Respuestas: guarda en la dirección qué vendedores están abiertos,
// así al volver de un chat (o recargar) queda todo como estaba.
(() => {
  const cajas = [...document.querySelectorAll("details[data-vendedor]")];
  cajas.forEach((d) =>
    d.addEventListener("toggle", () => {
      const ids = cajas.filter((x) => x.open).map((x) => x.dataset.vendedor);
      history.replaceState(null, "", location.pathname + (ids.length ? `?abiertos=${ids.join(",")}` : ""));
    })
  );
})();
