DROP TABLE IF EXISTS marketplace_listings__new;
ALTER TABLE marketplace_listings ADD COLUMN category_label TEXT CHECK(category_label IS NULL OR category_label IN('Veículos','Esporte e lazer','Outros'));

