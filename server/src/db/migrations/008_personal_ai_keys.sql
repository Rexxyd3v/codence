CREATE TABLE IF NOT EXISTS ai_credentials (
  user_id VARCHAR(128) COLLATE utf8mb4_bin NOT NULL,
  provider ENUM('claude', 'openai') NOT NULL,
  encrypted_key TEXT NOT NULL,
  model VARCHAR(120) NOT NULL,
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),

  PRIMARY KEY (user_id, provider),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

UPDATE ai_settings s
LEFT JOIN ai_credentials c ON c.user_id = s.user_id AND c.provider = s.provider
SET s.provider = 'gemini'
WHERE s.provider <> 'gemini' AND c.user_id IS NULL;
