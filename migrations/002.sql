CREATE TABLE IF NOT EXISTS guest_sessions (
    token_hash CHAR(64) PRIMARY KEY,
    expires INT UNSIGNED NOT NULL,
    INDEX (expires)
);
CREATE TABLE IF NOT EXISTS capacity_locks (
    resource VARCHAR(16) PRIMARY KEY
);
INSERT IGNORE INTO capacity_locks VALUES ('sessions'), ('rooms');
