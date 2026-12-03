-- Visitas a la página por día (hora de Argentina). Las cuenta /api/visita, una por visita del navegador.
CREATE TABLE IF NOT EXISTS web_visitas (dia TEXT PRIMARY KEY, n INTEGER NOT NULL DEFAULT 0);
