SET NAMES utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE users (
  id VARCHAR(128) COLLATE utf8mb4_bin PRIMARY KEY,
  email VARCHAR(254) NOT NULL,
  name VARCHAR(100) NOT NULL,
  username VARCHAR(30) COLLATE utf8mb4_bin UNIQUE,
  provider VARCHAR(20) NOT NULL DEFAULT 'gemini',
  photo_url MEDIUMTEXT NULL
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE projects (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  legacy_id CHAR(36) COLLATE utf8mb4_bin UNIQUE,
  data JSON NULL,
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  name VARCHAR(80) NOT NULL DEFAULT '',
  description VARCHAR(300) NOT NULL DEFAULT '',
  visibility ENUM('private', 'public') NOT NULL DEFAULT 'private',
  revision INT UNSIGNED NOT NULL DEFAULT 0,
  next_task_number INT UNSIGNED NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE project_members (
  project_id INT UNSIGNED NOT NULL,
  user_id VARCHAR(128) COLLATE utf8mb4_bin NOT NULL,
  role ENUM('Owner', 'Editor', 'Viewer') NOT NULL,
  permissions JSON NULL,

  PRIMARY KEY (project_id, user_id),
  INDEX (user_id, project_id),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE project_invites (
  project_id INT UNSIGNED NOT NULL,
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  token_hash CHAR(64) COLLATE utf8mb4_bin NOT NULL UNIQUE,
  email VARCHAR(254) NOT NULL,
  role ENUM('Editor', 'Viewer') NOT NULL,
  expires_at BIGINT UNSIGNED NOT NULL,
  accepted BOOLEAN NOT NULL DEFAULT FALSE,
  permissions JSON NULL,

  PRIMARY KEY (project_id, id),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE tasks (
  project_id INT UNSIGNED NOT NULL,
  id VARCHAR(32) COLLATE utf8mb4_bin NOT NULL,
  title VARCHAR(100) NOT NULL,
  description VARCHAR(300) NOT NULL,
  status ENUM('To do', 'In progress', 'For review', 'Done') NOT NULL,
  assignee_id VARCHAR(128) COLLATE utf8mb4_bin NULL,
  task_comments JSON NULL,

  PRIMARY KEY (project_id, id),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (assignee_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE files (
  project_id INT UNSIGNED NOT NULL,
  path VARCHAR(240) COLLATE utf8mb4_bin NOT NULL,
  path_key VARCHAR(240) COLLATE utf8mb4_bin GENERATED ALWAYS AS (LOWER(path)) STORED,

  PRIMARY KEY (project_id, path),
  UNIQUE (project_id, path_key),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE task_file_links (
  project_id INT UNSIGNED NOT NULL,
  task_id VARCHAR(32) COLLATE utf8mb4_bin NOT NULL,
  path VARCHAR(240) COLLATE utf8mb4_bin NOT NULL,

  PRIMARY KEY (project_id, task_id, path),
  FOREIGN KEY (project_id, task_id) REFERENCES tasks(project_id, id) ON DELETE CASCADE,
  FOREIGN KEY (project_id, path) REFERENCES files(project_id, path) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE file_versions (
  project_id INT UNSIGNED NOT NULL,
  path VARCHAR(240) COLLATE utf8mb4_bin NOT NULL,
  version_number INT UNSIGNED NOT NULL,
  content MEDIUMTEXT NOT NULL,
  author_id VARCHAR(128) COLLATE utf8mb4_bin NULL,
  author_name VARCHAR(100) NOT NULL,
  published_at VARCHAR(24) NOT NULL,
  task_id VARCHAR(32) COLLATE utf8mb4_bin NULL,
  note VARCHAR(300) NOT NULL,
  request_id VARCHAR(64) COLLATE utf8mb4_bin NULL,
  review_comments JSON NULL,

  PRIMARY KEY (project_id, path, version_number),
  FOREIGN KEY (project_id, path) REFERENCES files(project_id, path) ON DELETE CASCADE,
  FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (project_id, task_id) REFERENCES tasks(project_id, id)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE change_drafts (
  project_id INT UNSIGNED NOT NULL,
  id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  path VARCHAR(240) COLLATE utf8mb4_bin NOT NULL,
  base_version INT UNSIGNED NULL,
  content MEDIUMTEXT NOT NULL,
  task_id VARCHAR(32) COLLATE utf8mb4_bin NULL,
  note VARCHAR(300) NOT NULL,
  author_id VARCHAR(128) COLLATE utf8mb4_bin NOT NULL,
  submission_id CHAR(36) COLLATE utf8mb4_bin NULL,
  review_comments JSON NULL,

  PRIMARY KEY (project_id, id),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (project_id, task_id) REFERENCES tasks(project_id, id),
  FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE project_activity (
  project_id INT UNSIGNED NOT NULL,
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  path VARCHAR(240) COLLATE utf8mb4_bin NOT NULL,
  author_name VARCHAR(100) NOT NULL,
  published_at VARCHAR(24) NOT NULL,
  note VARCHAR(300) NOT NULL,
  action VARCHAR(80) NOT NULL,
  sort_order INT UNSIGNED NOT NULL,

  PRIMARY KEY (project_id, id),
  FOREIGN KEY (project_id, path) REFERENCES files(project_id, path) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE file_path_counters (
  project_id INT UNSIGNED NOT NULL,
  path VARCHAR(240) COLLATE utf8mb4_bin NOT NULL,
  next_version INT UNSIGNED NOT NULL,

  PRIMARY KEY (project_id, path),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE ai_settings (
  user_id VARCHAR(128) COLLATE utf8mb4_bin PRIMARY KEY,
  provider ENUM('gemini', 'claude', 'openai') NOT NULL DEFAULT 'gemini',

  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE ai_credentials (
  user_id VARCHAR(128) COLLATE utf8mb4_bin NOT NULL,
  provider ENUM('claude', 'openai') NOT NULL,
  encrypted_key TEXT NOT NULL,
  model VARCHAR(120) NOT NULL,
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),

  PRIMARY KEY (user_id, provider),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE project_audit (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id INT UNSIGNED NOT NULL,
  actor_id VARCHAR(128) COLLATE utf8mb4_bin NOT NULL,
  action VARCHAR(50) NOT NULL,
  target VARCHAR(240) NOT NULL,
  details JSON NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  INDEX (project_id, created_at)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE codence_migrations (
  name VARCHAR(100) PRIMARY KEY,
  stage VARCHAR(30) NOT NULL,
  details JSON NOT NULL
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE auth_rate_limits (
  rate_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  expires_at BIGINT UNSIGNED NOT NULL,
  hits INT UNSIGNED NOT NULL,

  PRIMARY KEY (rate_key, expires_at),
  INDEX (expires_at)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
