-- Seguimiento de clientes (CRM): recordatorios, ventas y vistas de cada vehículo en la web.
-- Usa CREATE TABLE IF NOT EXISTS: lo ejecuta `npm run db:instalar` y también la app al arrancar
-- (así se agrega a una base ya instalada sin borrar nada).

-- Recordatorios: "volver a llamar el jueves"
CREATE TABLE IF NOT EXISTS recordatorio (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  contacto_id  INT UNSIGNED NOT NULL,                -- conversación / cliente
  usuario_id   INT UNSIGNED NULL,                    -- quién lo tiene que hacer
  fecha        DATETIME NOT NULL,
  texto        VARCHAR(255) NOT NULL,
  hecho        TINYINT(1) NOT NULL DEFAULT 0,
  hecho_en     DATETIME NULL,
  creado_en      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_recordatorio_pendiente (hecho, fecha),
  INDEX idx_recordatorio_contacto (contacto_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Ventas: cierra el ciclo (facturación, comisiones y conversión)
CREATE TABLE IF NOT EXISTS venta (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  contacto_id     INT UNSIGNED NULL,                 -- cliente (si vino por un canal)
  cliente         VARCHAR(120) NOT NULL,             -- nombre del comprador
  vehiculo_id     INT UNSIGNED NULL,
  vehiculo        VARCHAR(160) NOT NULL,             -- descripción (queda aunque se borre el vehículo)
  precio          DECIMAL(12, 2) NOT NULL,
  forma_pago      ENUM('contado', 'financiado', 'permuta', 'financiado_permuta') NOT NULL DEFAULT 'contado',
  vendedor_id     INT UNSIGNED NULL,
  comision        DECIMAL(12, 2) NOT NULL DEFAULT 0,
  fecha           DATE NOT NULL,
  notas           VARCHAR(500) NULL,
  creado_en       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_venta_fecha (fecha),
  INDEX idx_venta_vendedor (vendedor_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Cuántas veces se abrió la ficha de cada vehículo en la web, por día
CREATE TABLE IF NOT EXISTS vehiculo_vista (
  vehiculo_id  INT UNSIGNED NOT NULL,
  fecha        DATE NOT NULL,
  vistas       INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (vehiculo_id, fecha)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
