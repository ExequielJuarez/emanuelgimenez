// Integración con Kommo (CRM):
//   1. Botón de chat de Kommo en la web pública (WhatsApp, Instagram, Facebook…
//      según los canales que tengas vinculados en Kommo).
//   2. Cada consulta del formulario "Consultar con asesor" se crea como lead.
//
// Del código del botón que da Kommo solo se toman el id, el hash y el servidor:
// la web arma el script con esos datos, así nunca se ejecuta código pegado a mano.
const configService = require("./configService");
const { cifrar, descifrar } = require("../helpers/cifrado");

const CLAVE = "kommo";
const POR_DEFECTO = { botonActivo: false, boton: null, leadsActivo: false, subdominio: "", token: null, ultimoError: null, ultimoLead: null };

// Del código pegado saca { id, hash, host }. Acepta el script completo de Kommo.
function leerBoton(codigo) {
  const t = String(codigo || "");
  const id = t.match(/\bid\s*:\s*["']?(\d{3,})["']?/)?.[1];
  const hash = t.match(/\bhash\s*:\s*["']([a-f0-9]{16,})["']/i)?.[1];
  const host = t.match(/https:\/\/([a-z0-9.-]+\.(?:kommo\.com|amocrm\.(?:com|ru)))\/js\/button\.js/i)?.[1];
  if (!id || !hash) return null;
  return { id, hash: hash.toLowerCase(), host: host || "gso.kommo.com" };
}

// "miempresa" o "https://miempresa.kommo.com/leads" → "miempresa"
const limpiarSubdominio = (s) =>
  String(s || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\.kommo\.com.*$/, "").replace(/[^a-z0-9-]/g, "");

async function config() {
  return { ...POR_DEFECTO, ...(await configService.obtener(CLAVE, {})) };
}

// Pedido a la API v4 de Kommo
async function api(cfg, ruta, { metodo = "GET", datos } = {}) {
  const token = descifrar(cfg.token).valor;
  if (!cfg.subdominio || !token) throw new Error("Faltan el subdominio o el token de Kommo");
  const r = await fetch(`https://${cfg.subdominio}.kommo.com/api/v4/${ruta}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${token}`, ...(datos ? { "Content-Type": "application/json" } : {}) },
    body: datos ? JSON.stringify(datos) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const json = r.status === 204 ? {} : await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401) throw new Error("Kommo rechazó el token (401): generá uno nuevo de larga duración");
    const detalle = json["validation-errors"]?.[0]?.errors?.[0]?.detail || json.detail || json.title;
    throw new Error(`Kommo respondió ${r.status}${detalle ? `: ${detalle}` : ""}`);
  }
  return json;
}

module.exports = {
  leerBoton,
  config,

  // Datos para el panel (sin el token)
  async paraPanel() {
    const c = await config();
    const token = descifrar(c.token).valor;
    return { ...c, token: undefined, tieneToken: !!token, tokenFinal: token ? token.slice(-4) : "" };
  },

  // Botón para la web pública (o null si está apagado)
  async botonPublico() {
    const c = await config();
    return c.botonActivo && c.boton ? c.boton : null;
  },

  // Guarda lo del formulario del panel. El token vacío conserva el anterior.
  async guardar({ codigoBoton, botonActivo, subdominio, token, leadsActivo }) {
    const c = await config();
    const errores = {};
    let boton = c.boton;
    if (String(codigoBoton || "").trim()) {
      boton = leerBoton(codigoBoton);
      if (!boton) errores.codigoBoton = "No reconozco ese código: pegá el script completo del botón que te da Kommo.";
    }
    const nuevo = {
      ...c,
      boton,
      botonActivo: !!botonActivo && !!boton,
      subdominio: limpiarSubdominio(subdominio),
      leadsActivo: !!leadsActivo,
      token: String(token || "").trim() ? cifrar({ valor: String(token).trim() }) : c.token,
    };
    if (botonActivo && !boton) errores.codigoBoton = errores.codigoBoton || "Para mostrar el botón primero pegá su código.";
    if (nuevo.leadsActivo && (!nuevo.subdominio || !descifrar(nuevo.token).valor)) {
      errores.api = "Para crear leads completá el subdominio y el token.";
      nuevo.leadsActivo = false;
    }
    await configService.guardar(CLAVE, nuevo);
    return { errores, config: await this.paraPanel() };
  },

  async quitarBoton() {
    const c = await config();
    await configService.guardar(CLAVE, { ...c, boton: null, botonActivo: false });
  },

  // Prueba la API: devuelve el nombre de la cuenta de Kommo
  async probar() {
    const c = await config();
    const cuenta = await api(c, "account");
    await configService.guardar(CLAVE, { ...c, ultimoError: null });
    return `Cuenta: ${cuenta.name || cuenta.subdomain || c.subdominio}`;
  },

  // Crea un lead con su contacto a partir de una consulta de la web.
  // No frena el formulario: si Kommo falla, la consulta ya quedó guardada en el panel.
  async crearLead({ nombre, telefono, motivo, mensaje }) {
    const c = await config();
    if (!c.leadsActivo) return null;
    try {
      const [lead] = await api(c, "leads/complex", {
        metodo: "POST",
        datos: [
          {
            name: `Web: ${motivo}`.slice(0, 250),
            _embedded: {
              tags: [{ name: "Web" }, { name: "Consultar con asesor" }],
              contacts: [
                {
                  first_name: nombre,
                  custom_fields_values: [{ field_code: "PHONE", values: [{ value: telefono, enum_code: "WORK" }] }],
                },
              ],
            },
          },
        ],
      });
      const texto = [`Consulta desde la web`, `Motivo: ${motivo}`, `Teléfono: ${telefono}`, mensaje ? `Mensaje: ${mensaje}` : null].filter(Boolean).join("\n");
      await api(c, `leads/${lead.id}/notes`, { metodo: "POST", datos: [{ note_type: "common", params: { text: texto } }] }).catch(() => {});
      await configService.guardar(CLAVE, { ...(await config()), ultimoError: null, ultimoLead: { id: lead.id, en: new Date().toISOString() } });
      return lead.id;
    } catch (e) {
      console.error("⚠️  Kommo: no se pudo crear el lead:", e.message);
      await configService.guardar(CLAVE, { ...(await config()), ultimoError: { mensaje: e.message.slice(0, 250), en: new Date().toISOString() } });
      return null;
    }
  },
};
