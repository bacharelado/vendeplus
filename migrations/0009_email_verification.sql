-- M5: verificação automática de e-mail.
-- ATENÇÃO: migration preparada, NÃO aplicada. Aplicar somente com aprovação
-- explícita do HELIO (produção/preview), depois de configurar a Brevo.
-- Contas existentes (legado) entram como confirmadas para não quebrar
-- vendedores já aprovados; cadastros novos nascem pendentes.
ALTER TABLE marketplace_accounts ADD COLUMN email_verified_at INTEGER;
UPDATE marketplace_accounts SET email_verified_at=created_at WHERE email_verified_at IS NULL;
CREATE TABLE IF NOT EXISTS marketplace_email_verifications(
 token_hash TEXT PRIMARY KEY,
 account_id TEXT NOT NULL REFERENCES marketplace_accounts(id) ON DELETE CASCADE,
 email TEXT NOT NULL,
 expires_at INTEGER NOT NULL,
 used_at INTEGER,
 created_at INTEGER NOT NULL DEFAULT(unixepoch())
);
CREATE INDEX IF NOT EXISTS marketplace_email_verifications_account ON marketplace_email_verifications(account_id);
CREATE INDEX IF NOT EXISTS marketplace_email_verifications_expiry ON marketplace_email_verifications(expires_at);
