CREATE TABLE IF NOT EXISTS marketplace_visit_stats (
 day INTEGER PRIMARY KEY,
 visits INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS marketplace_visit_devices (
 device_hash TEXT NOT NULL,
 day INTEGER NOT NULL,
 PRIMARY KEY (device_hash, day)
);

CREATE TABLE IF NOT EXISTS marketplace_contact_clicks (
 day INTEGER PRIMARY KEY,
 clicks INTEGER NOT NULL DEFAULT 0
);
