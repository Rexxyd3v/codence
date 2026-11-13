CREATE TABLE IF NOT EXISTS auth_rate_limits (
  rate_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  expires_at BIGINT UNSIGNED NOT NULL,
  hits INT UNSIGNED NOT NULL,

  PRIMARY KEY (rate_key, expires_at),
  INDEX (expires_at)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
