// Estadísticas del panel: de dónde vienen los clientes, quién los atiende y qué tan rápido,
// cuántos compran, qué autos interesan y qué resolvió el chatbot. Todo para un período (últimos N días).
const { Op, QueryTypes } = require("sequelize");
const db = require("../model/database/models");
const { ETAPAS } = require("./seguimientoService");

const RED = { whatsapp: "WhatsApp", instagram: "Instagram", facebook: "Facebook", telegram: "Telegram", web: "Web" };
const redDe = (fila) => (fila.canal === "zernio" ? fila.origen || "facebook" : fila.canal);
const diaClave = (d) => {
  const f = new Date(d);
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}-${String(f.getDate()).padStart(2, "0")}`;
};
const mediana = (l) => {
  if (!l.length) return null;
  const s = [...l].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const promedio = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null);

module.exports = {
  RED,

  // Mensajes que mandaron los clientes, por red social (gráfico del Resumen)
  async mensajesPorRed({ dias = 30 } = {}) {
    dias = [7, 30, 90].includes(Number(dias)) ? Number(dias) : 30;
    const desde = new Date();
    desde.setHours(0, 0, 0, 0);
    desde.setDate(desde.getDate() - (dias - 1));
    const filas = await db.sequelize.query(
      `SELECT IF(m.tipo = 'consulta', 'web', k.tipo) AS canal, c.origen, COUNT(*) AS mensajes, COUNT(DISTINCT c.id) AS personas
         FROM mensaje m JOIN contacto c ON c.id = m.contacto_id JOIN canal k ON k.id = c.canal_id
        WHERE m.direccion = 'entrante' AND m.creado_en >= :desde
        GROUP BY IF(m.tipo = 'consulta', 'web', k.tipo), c.origen`,
      { replacements: { desde }, type: QueryTypes.SELECT }
    );
    // Las cuatro principales se muestran siempre (aunque estén en 0); Telegram, solo si tiene mensajes
    const redes = new Map(["whatsapp", "instagram", "facebook", "web"].map((r) => [r, { mensajes: 0, personas: 0 }]));
    for (const f of filas) {
      const r = redDe(f);
      if (!redes.has(r)) redes.set(r, { mensajes: 0, personas: 0 });
      redes.get(r).mensajes += Number(f.mensajes);
      redes.get(r).personas += Number(f.personas);
    }
    const lista = [...redes].map(([red, n]) => ({ red, nombre: RED[red] || red, ...n })).sort((a, b) => b.mensajes - a.mensajes);
    return { dias, redes: lista, total: lista.reduce((s, r) => s + r.mensajes, 0) };
  },

  async calcular({ dias = 30 } = {}) {
    dias = [7, 30, 90, 365].includes(Number(dias)) ? Number(dias) : 30;
    const desde = new Date();
    desde.setHours(0, 0, 0, 0);
    desde.setDate(desde.getDate() - (dias - 1));
    const desdeFecha = diaClave(desde);

    // ── Clientes nuevos del período (cada conversación nueva) ──
    const contactos = await db.sequelize.query(
      `SELECT c.id, c.creado_en, c.origen, k.tipo AS medio,
              IF((SELECT p.tipo FROM mensaje p WHERE p.contacto_id = c.id ORDER BY p.id LIMIT 1) = 'consulta', 'web', k.tipo) AS canal, c.etapa, c.motivo_perdida, c.asignado_a, c.vehiculo_interes_id
         FROM contacto c JOIN canal k ON k.id = c.canal_id
        WHERE c.creado_en >= :desde`,
      { replacements: { desde }, type: QueryTypes.SELECT }
    );
    const ids = contactos.map((c) => c.id);

    // Por canal, en total y por día (para el gráfico)
    const redes = ["whatsapp", "instagram", "facebook", "web"];
    const porCanal = Object.fromEntries(redes.map((r) => [r, 0]));
    const porDia = new Map();
    for (let i = 0; i < dias; i++) {
      const d = new Date(desde);
      d.setDate(desde.getDate() + i);
      porDia.set(diaClave(d), Object.fromEntries(redes.map((r) => [r, 0])));
    }
    for (const c of contactos) {
      const r = redDe(c);
      if (!(r in porCanal)) porCanal[r] = 0;
      porCanal[r] += 1;
      const dia = porDia.get(diaClave(c.creado_en));
      if (dia) dia[r] = (dia[r] || 0) + 1;
    }

    // Embudo: en qué etapa están los clientes del período
    const embudo = ETAPAS.map((e) => ({ ...e, cantidad: contactos.filter((c) => c.etapa === e.clave).length }));
    const motivos = new Map();
    for (const c of contactos.filter((x) => x.etapa === "perdido")) {
      const m = c.motivo_perdida || "Sin motivo";
      motivos.set(m, (motivos.get(m) || 0) + 1);
    }

    // ── Tiempo de primera respuesta (de una persona del equipo) ──
    // Desde el primer mensaje del cliente hasta la primera respuesta escrita por alguien del equipo.
    // Las consultas de la web cuentan recién cuando se contestan desde el panel.
    const idsChat = contactos.filter((c) => c.medio !== "web").map((c) => c.id);
    const mensajes = idsChat.length
      ? await db.Mensaje.findAll({
          where: { contacto_id: idsChat, [Op.or]: [{ direccion: "entrante" }, { autor: ["agente", "bot"] }] },
          attributes: ["contacto_id", "direccion", "autor", "usuario_id", "creado_en"],
          order: [["id", "ASC"]],
          raw: true,
        })
      : [];
    const porContacto = new Map();
    for (const m of mensajes) {
      if (!porContacto.has(m.contacto_id)) porContacto.set(m.contacto_id, []);
      porContacto.get(m.contacto_id).push(m);
    }
    const tiempos = []; // { minutos, usuario_id }
    let sinRespuesta = 0;
    let soloBot = 0;
    let conPersona = 0;
    let mensajesBot = 0;
    for (const [, lista] of porContacto) {
      const primerIn = lista.find((m) => m.direccion === "entrante");
      const bot = lista.filter((m) => m.autor === "bot").length;
      const persona = lista.filter((m) => m.autor === "agente").length;
      mensajesBot += bot;
      if (bot && !persona) soloBot += 1;
      if (persona) conPersona += 1;
      if (!primerIn) continue;
      const resp = lista.find((m) => m.autor === "agente" && new Date(m.creado_en) >= new Date(primerIn.creado_en));
      if (!resp) {
        sinRespuesta += 1;
        continue;
      }
      tiempos.push({ minutos: (new Date(resp.creado_en) - new Date(primerIn.creado_en)) / 60000, usuario_id: resp.usuario_id });
    }
    const minutos = tiempos.map((t) => t.minutos);
    const respuesta = {
      promedio: promedio(minutos),
      mediana: mediana(minutos),
      menos15: minutos.length ? Math.round((minutos.filter((m) => m <= 15).length / minutos.length) * 100) : null,
      respondidas: minutos.length,
      sinRespuesta,
    };

    // ── Ventas del período ──
    const ventas = await db.Venta.findAll({ where: { fecha: { [Op.gte]: desdeFecha } }, raw: true });
    const facturacion = ventas.reduce((s, v) => s + Number(v.precio), 0);
    const formasPago = {};
    for (const v of ventas) formasPago[v.forma_pago] = (formasPago[v.forma_pago] || 0) + 1;

    // ── Rendimiento por persona del equipo ──
    const equipo = await db.Usuario.findAll({ where: { rol: ["admin", "empleado"] }, attributes: ["id", "nombre", "rol"], raw: true });
    const enviados = await db.sequelize.query(
      `SELECT usuario_id, COUNT(*) AS mensajes, COUNT(DISTINCT contacto_id) AS chats
         FROM mensaje WHERE autor = 'agente' AND usuario_id IS NOT NULL AND creado_en >= :desde
        GROUP BY usuario_id`,
      { replacements: { desde }, type: QueryTypes.SELECT }
    );
    const vendedores = equipo
      .map((u) => {
        const asignados = contactos.filter((c) => c.asignado_a === u.id).length;
        const env = enviados.find((e) => e.usuario_id === u.id);
        const misVentas = ventas.filter((v) => v.vendedor_id === u.id);
        const misTiempos = tiempos.filter((t) => t.usuario_id === u.id).map((t) => t.minutos);
        return {
          id: u.id,
          nombre: u.nombre,
          rol: u.rol,
          asignados,
          chats: Number(env?.chats || 0),
          mensajes: Number(env?.mensajes || 0),
          respuesta: promedio(misTiempos),
          ventas: misVentas.length,
          facturacion: misVentas.reduce((s, v) => s + Number(v.precio), 0),
          comisiones: misVentas.reduce((s, v) => s + Number(v.comision), 0),
          conversion: asignados ? Math.round((misVentas.length / asignados) * 100) : null,
        };
      })
      .sort((a, b) => b.ventas - a.ventas || b.chats - a.chats);

    // ── Vehículos: cuáles interesan, cuántas veces se vieron y cuántos días llevan en stock ──
    const vehiculos = await db.Vehiculo.findAll({ attributes: ["id", "marca", "modelo", "anio", "precio", "publicado", "creado_en"], raw: true });
    const consultasWeb = await db.sequelize.query(
      "SELECT vehiculo_id, COUNT(*) AS n FROM consulta WHERE vehiculo_id IS NOT NULL AND creado_en >= :desde GROUP BY vehiculo_id",
      { replacements: { desde }, type: QueryTypes.SELECT }
    );
    const vistas = await db.sequelize.query(
      "SELECT vehiculo_id, SUM(vistas) AS n FROM vehiculo_vista WHERE fecha >= :desde GROUP BY vehiculo_id",
      { replacements: { desde: desdeFecha }, type: QueryTypes.SELECT }
    );
    const interesChat = new Map();
    for (const c of contactos) if (c.vehiculo_interes_id) interesChat.set(c.vehiculo_interes_id, (interesChat.get(c.vehiculo_interes_id) || 0) + 1);
    const vendidosIds = new Set(ventas.map((v) => v.vehiculo_id).filter(Boolean));
    const ahora = Date.now();
    const autos = vehiculos
      .filter((v) => v.publicado || vendidosIds.has(v.id))
      .map((v) => {
        const consultas = Number(consultasWeb.find((c) => c.vehiculo_id === v.id)?.n || 0) + (interesChat.get(v.id) || 0);
        return {
          id: v.id,
          titulo: `${v.anio} ${v.marca} ${v.modelo}`,
          precio: Number(v.precio),
          publicado: !!v.publicado,
          vendido: vendidosIds.has(v.id),
          consultas,
          vistas: Number(vistas.find((x) => x.vehiculo_id === v.id)?.n || 0),
          diasStock: Math.max(0, Math.floor((ahora - new Date(v.creado_en)) / 86400000)),
        };
      })
      .sort((a, b) => b.consultas - a.consultas || b.vistas - a.vistas);

    const totalClientes = contactos.length;
    const vendidosEmbudo = embudo.find((e) => e.clave === "vendido").cantidad;
    return {
      dias,
      desde: desdeFecha,
      resumen: {
        clientes: totalClientes,
        ventas: ventas.length,
        facturacion,
        conversion: totalClientes ? Math.round((vendidosEmbudo / totalClientes) * 1000) / 10 : null,
        respuestaPromedio: respuesta.promedio,
      },
      porCanal: Object.entries(porCanal).map(([red, cantidad]) => ({ red, nombre: RED[red] || red, cantidad })),
      porDia: [...porDia.entries()].map(([dia, valores]) => ({ dia, ...valores, total: Object.values(valores).reduce((a, b) => a + b, 0) })),
      embudo,
      motivos: [...motivos.entries()].map(([motivo, cantidad]) => ({ motivo, cantidad })).sort((a, b) => b.cantidad - a.cantidad),
      respuesta,
      vendedores,
      autos,
      chatbot: { conversaciones: porContacto.size, soloBot, conPersona, mensajes: mensajesBot },
      formasPago,
    };
  },
};
