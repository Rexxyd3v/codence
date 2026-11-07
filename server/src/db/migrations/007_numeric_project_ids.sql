CREATE TABLE IF NOT EXISTS codence_migrations (
  name VARCHAR(100) PRIMARY KEY,
  stage VARCHAR(30) NOT NULL,
  details JSON NOT NULL
);
