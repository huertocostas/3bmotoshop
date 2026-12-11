-- Venta mayorista: precio mayorista por modelo, cuentas de clientes mayoristas que el dueño acepta, y compra mínima.
ALTER TABLE web_modelos ADD COLUMN precio_may INTEGER;      -- precio mayorista en pesos (vacío = sin precio mayorista)
ALTER TABLE web_modelos ADD COLUMN precio_may_usd REAL;     -- en dólares; con dólar cargado, precio_may se calcula de acá
ALTER TABLE web_ventas ADD COLUMN mayorista INTEGER NOT NULL DEFAULT 0 CHECK (mayorista IN (0, 1));
ALTER TABLE web_ventas ADD COLUMN pago TEXT;                -- mayorista: 'efectivo' o 'transferencia'

CREATE TABLE web_mayoristas (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  doc      TEXT NOT NULL UNIQUE CHECK (length(doc) BETWEEN 7 AND 11),  -- DNI (7-8) o CUIT (11), solo números
  nombre   TEXT NOT NULL CHECK (length(nombre) <= 120),
  telefono TEXT NOT NULL CHECK (length(telefono) <= 20),
  salt     TEXT NOT NULL,
  hash     TEXT NOT NULL,          -- '' = el dueño borró la contraseña: el cliente elige otra al registrarse de nuevo
  sv       TEXT NOT NULL,          -- cambia al dar de baja o cambiar la contraseña: cierra sus sesiones
  estado   TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'aceptado', 'rechazado')),
  fecha    TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO web_config (clave, valor) VALUES ('may_minimo', '6');
