// Lista de chatbots: activar / desactivar al toque.
(() => {
  const { toast, pedir } = window.ADM;
  document.addEventListener("click", async (e) => {
    const sw = e.target.closest("[data-activo-bot]");
    if (!sw) return;
    const li = sw.closest("[data-id]");
    const r = await pedir(`/admin/chatbots/${li.dataset.id}/activo`, { metodo: "PATCH" });
    if (!r.ok) return toast("No se pudo cambiar", "error");
    sw.setAttribute("aria-checked", String(r.activo));
    li.classList.toggle("bot--inactivo", !r.activo);
    toast(r.activo ? "Chatbot activado" : "Chatbot desactivado");
  });
})();
