-- Límite de intentos y pedidos por conexión, sesiones cerradas con "Salir" y código de un solo uso para la contraseña mayorista.
CREATE TABLE web_limites (clave TEXT PRIMARY KEY, n INTEGER NOT NULL, hasta INTEGER NOT NULL);
CREATE TABLE web_sesiones_cerradas (firma TEXT PRIMARY KEY, hasta INTEGER NOT NULL);
ALTER TABLE web_mayoristas ADD COLUMN codigo TEXT;           -- hash del código que da el dueño; vacío = no hay cambio pedido
ALTER TABLE web_mayoristas ADD COLUMN codigo_hasta INTEGER;  -- vencimiento, en segundos
