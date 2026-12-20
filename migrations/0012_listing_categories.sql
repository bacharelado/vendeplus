PRAGMA foreign_keys=OFF;
CREATE TABLE marketplace_listings__new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seller_id TEXT NOT NULL REFERENCES marketplace_sellers(id),
  title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 5 AND 90),
  description TEXT NOT NULL CHECK(length(trim(description)) BETWEEN 10 AND 2000),
  price_cents INTEGER CHECK(price_cents IS NULL OR(typeof(price_cents)='integer' AND price_cents>0 AND price_cents<=100000000)),
  category TEXT NOT NULL CHECK(category IN('Alimentação','Moda','Eletrônicos','Casa','Beleza','Serviços','Veículos','Esporte e lazer','Outros')),
  condition TEXT NOT NULL CHECK(condition IN('Novo','Usado','Não aplicável')),
  fulfillment TEXT NOT NULL CHECK(length(trim(fulfillment)) BETWEEN 1 AND 180),
  image_url TEXT CHECK(image_url IS NULL OR image_url LIKE 'https://%'),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN('pending','published','paused','sold','rejected','removed')),
  created_at INTEGER NOT NULL DEFAULT(unixepoch()),
  photo_request_id TEXT,
  video_id TEXT CHECK(video_id IS NULL OR (length(video_id)=11 AND video_id NOT GLOB '*[^A-Za-z0-9_-]*')),
  CHECK(price_cents IS NOT NULL OR category='Serviços')
);
INSERT INTO marketplace_listings__new (id,seller_id,title,description,price_cents,category,condition,fulfillment,image_url,status,created_at,photo_request_id,video_id) SELECT id,seller_id,title,description,price_cents,category,condition,fulfillment,image_url,status,created_at,photo_request_id,video_id FROM marketplace_listings;
DROP TABLE marketplace_listings;
ALTER TABLE marketplace_listings__new RENAME TO marketplace_listings;
CREATE INDEX IF NOT EXISTS marketplace_listing_catalog ON marketplace_listings(status,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS marketplace_listing_seller ON marketplace_listings(seller_id,status);
PRAGMA foreign_keys=ON;

