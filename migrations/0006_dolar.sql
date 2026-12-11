-- Precio de cada modelo en dólares. Con el dólar del día (web_config 'dolar') se calcula el precio en pesos de productos.precio_venta.
-- Vacío = el modelo sigue con su precio en pesos cargado a mano.
ALTER TABLE web_modelos ADD COLUMN precio_usd REAL;
