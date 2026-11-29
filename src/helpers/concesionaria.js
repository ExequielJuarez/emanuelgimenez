// Datos de la concesionaria: se usan en el header, el pie, los botones de WhatsApp,
// las secciones "Nuestra concesionaria" y "Dónde encontrarnos", y el SEO
const whatsappNumero = "5493815550192";
const nombre = "Emanuel Gimenez Automotores";
const direccion = "Av. Mate de Luna 2450";
const ciudad = "San Miguel de Tucumán, Tucumán, Argentina";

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
  // Mapa y "Cómo llegar" (Google Maps busca la dirección, no hace falta clave)
  mapaEmbed: `https://www.google.com/maps?q=${encodeURIComponent(`${direccion}, ${ciudad}`)}&output=embed`,
  mapaLink: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${direccion}, ${ciudad}`)}`,
  telefono: "381 555-0192",
  telefonoCompleto: "+54 9 381 555-0192",
  // "Nuestra concesionaria"
  trayectoria: "+10 años",
  unidadesEntregadas: "+850",
  instagram: "https://www.instagram.com/emanuelgimenez_automotores/",
  whatsappNumero,
  // Arma el link de WhatsApp con un mensaje ya escrito
  whatsapp: (mensaje = `Hola ${nombre}! Quiero consultar con un asesor.`) =>
    `https://wa.me/${whatsappNumero}?text=${encodeURIComponent(mensaje)}`,
};
