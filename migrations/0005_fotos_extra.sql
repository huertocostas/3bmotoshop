-- Fotos extra de cada modelo (hasta 4, además de la principal): lista JSON de 'media/<id>' subidas desde el panel.
ALTER TABLE web_modelos ADD COLUMN fotos TEXT NOT NULL DEFAULT '[]';
