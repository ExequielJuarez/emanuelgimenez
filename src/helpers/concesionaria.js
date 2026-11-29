// Datos de la concesionaria: se usan en el header, el pie, los botones de WhatsApp,
// las secciones "Nuestra concesionaria" y "Dónde encontrarnos", y el SEO
// Teléfono y WhatsApp de contacto: 385 697-8766
const whatsappNumero = "5493856978766";
const nombre = "Emanuel Gimenez Automotores";
const direccion = "Ruta Provincial 51";
const ciudad = "Rubia Moreno, Santiago del Estero, Argentina";
// Ubicación exacta del salón en Google Maps
const coordenadas = "-27.7473268,-64.201286";

module.exports = {
  nombre,
  horarios: "Lun a Vie de 9:00 a 13:00 y 17:00 a 20:30 hs",
  sabados: "Sábados 9:30 a 13:00 hs.",
  // Versión detallada para "Dónde encontrarnos"
  horariosSemana: "Lunes a Viernes: 09:00 a 13:00 hs y 17:00 a 20:30 hs",
  horariosSabado: "Sábados: 09:30 a 13:00 hs",
  pais: "Argentina",
  direccion,
  ciudad,
  // Mapa (con el punto exacto del salón) y "Cómo llegar" (la ficha del negocio en Google Maps)
  mapaEmbed: `https://www.google.com/maps?q=${coordenadas}&z=16&output=embed`,
  mapaLink: "https://maps.app.goo.gl/fCsi8Arhu21XPfoz8",
  telefono: "385 697-8766",
  telefonoCompleto: "+54 9 385 697-8766",
  // "Nuestra concesionaria"
  trayectoria: "+10 años",
  unidadesEntregadas: "+850",
  instagram: "https://www.instagram.com/emanuelgimenez_automotores/",
  whatsappNumero,
  // Arma el link de WhatsApp con un mensaje ya escrito
  whatsapp: (mensaje = `Hola ${nombre}! Quiero consultar con un asesor.`) =>
    `https://wa.me/${whatsappNumero}?text=${encodeURIComponent(mensaje)}`,
};
