SET @codence_foreign_key_checks = @@SESSION.foreign_key_checks;
SET SESSION foreign_key_checks = 0;

ALTER TABLE users
  MODIFY id VARCHAR(128) COLLATE utf8mb4_bin NOT NULL,
  MODIFY username VARCHAR(30) COLLATE utf8mb4_bin NULL;

ALTER TABLE projects
  MODIFY id CHAR(36) COLLATE utf8mb4_bin NOT NULL;

ALTER TABLE project_members
  MODIFY project_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  MODIFY user_id VARCHAR(128) COLLATE utf8mb4_bin NOT NULL;

ALTER TABLE project_invites
  MODIFY project_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  MODIFY id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  MODIFY token_hash CHAR(64) COLLATE utf8mb4_bin NOT NULL;

ALTER TABLE tasks
  MODIFY project_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  MODIFY id VARCHAR(32) COLLATE utf8mb4_bin NOT NULL,
  MODIFY assignee_id VARCHAR(128) COLLATE utf8mb4_bin NULL;

ALTER TABLE files
  MODIFY project_id CHAR(36) COLLATE utf8mb4_bin NOT NULL;

ALTER TABLE file_versions
  MODIFY project_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  MODIFY author_id VARCHAR(128) COLLATE utf8mb4_bin NULL,
  MODIFY task_id VARCHAR(32) COLLATE utf8mb4_bin NULL;

ALTER TABLE change_drafts
  MODIFY project_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  MODIFY task_id VARCHAR(32) COLLATE utf8mb4_bin NULL,
  MODIFY author_id VARCHAR(128) COLLATE utf8mb4_bin NOT NULL,
  MODIFY submission_id CHAR(36) COLLATE utf8mb4_bin NULL;

ALTER TABLE project_activity
  MODIFY project_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  MODIFY id CHAR(36) COLLATE utf8mb4_bin NOT NULL;

ALTER TABLE file_path_counters
  MODIFY project_id CHAR(36) COLLATE utf8mb4_bin NOT NULL;

ALTER TABLE ai_settings
  MODIFY user_id VARCHAR(128) COLLATE utf8mb4_bin NOT NULL;

ALTER TABLE project_audit
  MODIFY project_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  MODIFY actor_id VARCHAR(128) COLLATE utf8mb4_bin NOT NULL;

SET SESSION foreign_key_checks = @codence_foreign_key_checks;
