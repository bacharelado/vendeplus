-- Perfil completo substitui o WhatsApp confirmado como porteiro da
-- publicação automática (decisão de HELIO, 18/12/2026). Sem CPF.
-- Aplicar ANTES de publicar o código que lê estas colunas.
ALTER TABLE marketplace_seller_profiles ADD COLUMN full_name TEXT NOT NULL DEFAULT '' CHECK(length(full_name)<=120);
ALTER TABLE marketplace_seller_profiles ADD COLUMN reference_point TEXT NOT NULL DEFAULT '' CHECK(length(reference_point)<=160);
ALTER TABLE marketplace_seller_profiles ADD COLUMN social_url TEXT CHECK(social_url IS NULL OR social_url LIKE 'https://%');
ALTER TABLE marketplace_seller_profiles ADD COLUMN declaration_accepted_at INTEGER;
ALTER TABLE marketplace_seller_profiles ADD COLUMN declaration_ip TEXT CHECK(declaration_ip IS NULL OR length(declaration_ip)<=64);
