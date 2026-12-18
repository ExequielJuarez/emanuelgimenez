-- Mensajería unificada: canales (WhatsApp, Instagram, Facebook, Telegram),
-- contactos, mensajes y chatbots.
-- Usa CREATE TABLE IF NOT EXISTS: lo ejecuta `npm run db:instalar` y también la app
-- al arrancar, así una base ya instalada suma estas tablas sin perder datos.

-- Cada plataforma conectada (una fila por cuenta)
CREATE TABLE IF NOT EXISTS canal (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  tipo           ENUM('whatsapp', 'instagram', 'facebook', 'telegram', 'zernio', 'web') NOT NULL,
  nombre         VARCHAR(80)  NOT NULL,
  activo         TINYINT(1)   NOT NULL DEFAULT 1,
  credenciales   TEXT NULL,                          -- JSON cifrado (tokens, ids)
  identificador  VARCHAR(80)  NULL,                  -- id de la cuenta en la plataforma (para ubicar los webhooks)
  estado         ENUM('demo', 'conectado', 'error') NOT NULL DEFAULT 'demo',
  ultimo_error   VARCHAR(255) NULL,
  creado_en      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_canal_tipo (tipo, identificador)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Personas que escribieron por algún canal
CREATE TABLE IF NOT EXISTS contacto (
  id                 INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  canal_id           INT UNSIGNED NOT NULL,
  externo_id         VARCHAR(120) NOT NULL,          -- teléfono / PSID / IGSID / chat_id
  nombre             VARCHAR(120) NULL,
  usuario            VARCHAR(80)  NULL,              -- @usuario (Instagram / Telegram)
  origen             VARCHAR(20)  NULL,              -- red real si llega por un conector (Zernio: facebook, instagram)
  telefono           VARCHAR(30)  NULL,
  no_leidos          INT UNSIGNED NOT NULL DEFAULT 0,
  bot_pausado_hasta  DATETIME NULL,                  -- el bot no responde hasta esta fecha
  asignado_a         INT UNSIGNED NULL,              -- empleado que atiende la conversación
  -- Seguimiento del cliente (CRM)
  etapa              ENUM('nuevo', 'contactado', 'visita', 'negociacion', 'vendido', 'perdido') NOT NULL DEFAULT 'nuevo',
  etapa_en           DATETIME NULL,                  -- cuándo cambió de etapa
  motivo_perdida     VARCHAR(160) NULL,
  vehiculo_interes_id INT UNSIGNED NULL,
  permuta            VARCHAR(200) NULL,              -- su usado: marca, modelo, año, km
  financiacion       TINYINT(1) NOT NULL DEFAULT 0,
  etiquetas          VARCHAR(255) NULL,              -- separadas por coma
  notas              TEXT NULL,
  ultimo_mensaje     VARCHAR(255) NULL,
  ultimo_mensaje_en  DATETIME NULL,
  creado_en          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_contacto_canal (canal_id, externo_id),
  INDEX idx_contacto_ultimo (ultimo_mensaje_en),
  CONSTRAINT fk_contacto_canal FOREIGN KEY (canal_id) REFERENCES canal (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Historial de mensajes (entrantes y salientes)
CREATE TABLE IF NOT EXISTS mensaje (
  id             BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  contacto_id    INT UNSIGNED NOT NULL,
  direccion      ENUM('entrante', 'saliente') NOT NULL,
  autor          ENUM('contacto', 'agente', 'bot') NOT NULL,
  tipo           VARCHAR(20)  NOT NULL DEFAULT 'texto',  -- texto, imagen, audio, video, documento, ubicacion, otro
  texto          TEXT NULL,
  media_url      VARCHAR(500) NULL,
  externo_id     VARCHAR(190) NULL,                  -- id del mensaje en la plataforma (evita duplicados)
  estado         ENUM('recibido', 'enviado', 'simulado', 'error') NOT NULL DEFAULT 'recibido',
  error          VARCHAR(255) NULL,
  usuario_id     INT UNSIGNED NULL,                  -- agente que respondió
  creado_en      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_mensaje_contacto (contacto_id, id),
  UNIQUE KEY uq_mensaje_externo (contacto_id, externo_id),
  CONSTRAINT fk_mensaje_contacto FOREIGN KEY (contacto_id) REFERENCES contacto (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Chatbots de respuesta automática
CREATE TABLE IF NOT EXISTS chatbot (
  id                 INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nombre             VARCHAR(80)  NOT NULL,
  activo             TINYINT(1)   NOT NULL DEFAULT 1,
  canales            VARCHAR(255) NULL,              -- ids de canal separados por coma (vacío = todos)
  bienvenida         TEXT NULL,                      -- primer mensaje a un contacto nuevo
  respuesta_defecto  TEXT NULL,                      -- si ninguna regla coincide
  palabras_humano    VARCHAR(255) NULL,              -- ej: "asesor, humano" → pausa el bot y avisa
  respuesta_humano   TEXT NULL,
  pausa_minutos      SMALLINT UNSIGNED NOT NULL DEFAULT 60,  -- pausa al responder un agente
  creado_en          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Reglas: si el mensaje tiene estas palabras, responde esto
CREATE TABLE IF NOT EXISTS chatbot_regla (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  chatbot_id     INT UNSIGNED NOT NULL,
  palabras       VARCHAR(255) NOT NULL,              -- separadas por coma
  coincidencia   ENUM('contiene', 'exacta', 'empieza') NOT NULL DEFAULT 'contiene',
  respuesta      TEXT NOT NULL,
  orden          SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  activa         TINYINT(1) NOT NULL DEFAULT 1,
  creado_en      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_regla_chatbot (chatbot_id, orden),
  CONSTRAINT fk_regla_chatbot FOREIGN KEY (chatbot_id) REFERENCES chatbot (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

