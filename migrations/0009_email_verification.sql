ALTER TABLE marketplace_accounts ADD COLUMN email_verified_at INTEGER DEFAULT 1;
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
