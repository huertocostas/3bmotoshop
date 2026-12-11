-- Estadísticas: interés por producto (fichas abiertas y "Encargalo" en productos sin stock) y ventas cargadas en el local.
CREATE TABLE IF NOT EXISTS web_interes (
  dia    TEXT NOT NULL,                                   -- fecha de Argentina (AAAA-MM-DD)
  modelo TEXT NOT NULL CHECK (length(modelo) <= 24),
  tipo   TEXT NOT NULL CHECK (tipo IN ('vista', 'encargo')),
  n      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (dia, modelo, tipo)
);
ALTER TABLE web_ventas ADD COLUMN canal TEXT NOT NULL DEFAULT 'web' CHECK (canal IN ('web', 'local'));
-- Cliente genérico para las ventas en el local (clientes.dni es obligatorio y único).
INSERT OR IGNORE INTO clientes (dni, nombre, apellido) VALUES ('LOCAL', 'Venta', 'en el local');
