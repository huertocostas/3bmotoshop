-- Opción "con 2 visores" (por ejemplo LS2 Cosmos): mismo casco y mismo stock, otro precio. Vacío = el modelo no tiene la opción.
ALTER TABLE web_modelos ADD COLUMN precio_v2 INTEGER;       -- precio con 2 visores en pesos
ALTER TABLE web_modelos ADD COLUMN precio_v2_usd REAL;      -- en dólares; con dólar cargado, precio_v2 se calcula de acá
ALTER TABLE web_ventas ADD COLUMN nota TEXT;                -- qué renglones de la venta llevan 2 visores
