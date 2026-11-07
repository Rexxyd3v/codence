ALTER TABLE project_members
  ADD COLUMN permissions JSON NULL;

ALTER TABLE project_invites
  ADD COLUMN permissions JSON NULL;

ALTER TABLE change_drafts
  ADD COLUMN submission_id CHAR(36) COLLATE utf8mb4_bin NULL;

CREATE TABLE IF NOT EXISTS project_audit (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id INT UNSIGNED NOT NULL,
  actor_id VARCHAR(128) COLLATE utf8mb4_bin NOT NULL,
  action VARCHAR(50) NOT NULL,
  target VARCHAR(240) NOT NULL,
  details JSON NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  INDEX (project_id, created_at)
);
