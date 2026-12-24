CREATE TABLE IF NOT EXISTS rooms (
    id CHAR(32) PRIMARY KEY,
    code VARCHAR(10) NOT NULL UNIQUE,
    version INT UNSIGNED NOT NULL DEFAULT 1,
    updated_at INT UNSIGNED NOT NULL,
    state JSON NOT NULL,
    INDEX (updated_at)
);
CREATE TABLE IF NOT EXISTS actions (
    room_id CHAR(32) NOT NULL,
    player_id CHAR(32) NOT NULL,
    action_id VARCHAR(64) NOT NULL,
    fingerprint CHAR(64) NOT NULL,
    version INT UNSIGNED NOT NULL,
    PRIMARY KEY (room_id, player_id, action_id),
    FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS events (
    room_id CHAR(32) NOT NULL,
    version INT UNSIGNED NOT NULL,
    event JSON NOT NULL,
    PRIMARY KEY (room_id, version),
    FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS rate_limits (
    bucket CHAR(64) PRIMARY KEY,
    expires INT UNSIGNED NOT NULL,
    hits INT UNSIGNED NOT NULL,
    INDEX (expires)
);
