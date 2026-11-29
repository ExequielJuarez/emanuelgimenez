-- Datos iniciales de mensajería: los 4 canales en modo demo (sin credenciales),
-- un chatbot de ventas listo para usar y algunas conversaciones de ejemplo.
SET NAMES utf8mb4;
SET time_zone = '-03:00';

INSERT INTO canal (id, tipo, nombre, estado) VALUES
(1, 'whatsapp',  'WhatsApp',  'demo'),
(2, 'instagram', 'Instagram', 'demo'),
(3, 'facebook',  'Facebook',  'demo'),
(4, 'telegram',  'Telegram',  'demo');

INSERT INTO chatbot (id, nombre, activo, canales, bienvenida, respuesta_defecto, palabras_humano, respuesta_humano, pausa_minutos) VALUES
(1, 'Asistente de ventas', 1, NULL,
 '¡Hola {nombre}! 👋 Gracias por escribir a Emanuel Gimenez Automotores. Escribí *stock* para ver las unidades, *financiación* para las cuotas o *asesor* para hablar con una persona.',
 'No entendí tu consulta 🤔. Podés escribir *stock*, *financiación*, *usado*, *horarios* o *asesor*.',
 'asesor, humano, persona, vendedor',
 '¡Listo! Un asesor te responde en breve por este mismo chat. 🙌',
 60);

INSERT INTO chatbot_regla (chatbot_id, palabras, coincidencia, respuesta, orden) VALUES
(1, 'hola, buenas, buen dia, buenas tardes, buenas noches', 'contiene', '¡Hola {nombre}! ¿En qué te podemos ayudar? Escribí *stock* para ver las unidades disponibles.', 0),
(1, 'stock, autos, unidades, disponibles, precio, precios, catalogo, cuanto sale, cuanto cuesta, valor, modelos', 'contiene', 'Estas son las unidades disponibles hoy 🚗\n\n{stock}\n\nPara consultar por alguna, escribí *asesor*.', 1),
(1, 'financiacion, financiar, cuotas, credito, prestamo', 'contiene', 'Financiamos hasta en *48 cuotas fijas* 💳. Decinos qué unidad te interesa y un asesor te arma el plan.', 2),
(1, 'usado, permuta, entregar, vender, tasacion, cotizar', 'contiene', 'Tomamos tu usado en parte de pago 🔑 con la mejor tasación y gestoría propia. Mandanos marca, modelo, año y kilómetros.', 3),
(1, 'horario, horarios, direccion, donde estan, ubicacion, abren', 'contiene', 'Atendemos {horarios} 🕘', 4);

-- Conversaciones de ejemplo
INSERT INTO contacto (id, canal_id, externo_id, nombre, usuario, telefono, no_leidos, ultimo_mensaje, ultimo_mensaje_en) VALUES
(1, 1, '5493855001122', 'Martín Ruiz', NULL, '+54 9 385 500-1122', 1, '¿La Hilux tiene service oficial?', NOW() - INTERVAL 5 MINUTE),
(2, 2, '17841400000000001', 'Sofía Paz', 'sofi.paz', NULL, 0, 'Financiamos hasta en *48 cuotas fijas* 💳…', NOW() - INTERVAL 1 HOUR),
(3, 4, '700000001', 'Diego Luna', 'diegoluna', NULL, 0, 'Gracias!', NOW() - INTERVAL 1 DAY);

INSERT INTO mensaje (contacto_id, direccion, autor, texto, estado, creado_en) VALUES
(1, 'entrante', 'contacto', 'Hola, buenas tardes', 'recibido', NOW() - INTERVAL 7 MINUTE),
(1, 'saliente', 'bot', '¡Hola Martín! ¿En qué te podemos ayudar? Escribí *stock* para ver las unidades disponibles.', 'simulado', NOW() - INTERVAL 7 MINUTE),
(1, 'entrante', 'contacto', '¿La Hilux tiene service oficial?', 'recibido', NOW() - INTERVAL 5 MINUTE),
(2, 'entrante', 'contacto', 'Hola! hacen financiación?', 'recibido', NOW() - INTERVAL 61 MINUTE),
(2, 'saliente', 'bot', 'Financiamos hasta en *48 cuotas fijas* 💳. Decinos qué unidad te interesa y un asesor te arma el plan.', 'simulado', NOW() - INTERVAL 60 MINUTE),
(3, 'entrante', 'contacto', '¿Siguen teniendo la Kangoo?', 'recibido', NOW() - INTERVAL 1 DAY - INTERVAL 10 MINUTE),
(3, 'saliente', 'agente', 'Sí Diego, está disponible. Te espero cuando quieras verla.', 'simulado', NOW() - INTERVAL 1 DAY - INTERVAL 5 MINUTE),
(3, 'entrante', 'contacto', 'Gracias!', 'recibido', NOW() - INTERVAL 1 DAY);
