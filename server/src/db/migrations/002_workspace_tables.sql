ALTER TABLE projects
  MODIFY data JSON NULL,
  ADD name VARCHAR(80) NOT NULL DEFAULT '',
  ADD description VARCHAR(300) NOT NULL DEFAULT '',
  ADD revision INT UNSIGNED NOT NULL DEFAULT 0,
  ADD next_task_number INT UNSIGNED NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS project_members (
  project_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  role ENUM('Owner', 'Editor', 'Viewer') NOT NULL,
  PRIMARY KEY (project_id, user_id),
  INDEX (user_id, project_id),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS project_invites (
  project_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
  email VARCHAR(254) NOT NULL,
  role ENUM('Editor', 'Viewer') NOT NULL,
  expires_at BIGINT UNSIGNED NOT NULL,
  accepted BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (project_id, id),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS tasks (
  project_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  id VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  title VARCHAR(100) NOT NULL,
  description VARCHAR(300) NOT NULL,
  status ENUM('To do', 'In progress', 'For review', 'Done') NOT NULL,
  assignee_id VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NULL,
  PRIMARY KEY (project_id, id),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (assignee_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS files (
  project_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  path VARCHAR(240) COLLATE utf8mb4_bin NOT NULL,
  path_key VARCHAR(240) COLLATE utf8mb4_bin GENERATED ALWAYS AS (LOWER(path)) STORED,
  PRIMARY KEY (project_id, path),
  UNIQUE (project_id, path_key),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS file_versions (
  project_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  path VARCHAR(240) COLLATE utf8mb4_bin NOT NULL,
  version_number INT UNSIGNED NOT NULL,
  content MEDIUMTEXT NOT NULL,
  author_id VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NULL,
  author_name VARCHAR(100) NOT NULL,
  published_at VARCHAR(24) NOT NULL,
  task_id VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL,
  note VARCHAR(300) NOT NULL,
  request_id VARCHAR(64) COLLATE utf8mb4_bin NULL,
  PRIMARY KEY (project_id, path, version_number),
  FOREIGN KEY (project_id, path) REFERENCES files(project_id, path) ON DELETE CASCADE,
  FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (project_id, task_id) REFERENCES tasks(project_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS change_drafts (
  project_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  path VARCHAR(240) COLLATE utf8mb4_bin NOT NULL,
  base_version INT UNSIGNED NULL,
  content MEDIUMTEXT NOT NULL,
  task_id VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL,
  note VARCHAR(300) NOT NULL,
  author_id VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  PRIMARY KEY (project_id, id),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (project_id, task_id) REFERENCES tasks(project_id, id),
  FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS project_activity (
  project_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  path VARCHAR(240) COLLATE utf8mb4_bin NOT NULL,
  author_name VARCHAR(100) NOT NULL,
  published_at VARCHAR(24) NOT NULL,
  note VARCHAR(300) NOT NULL,
  action VARCHAR(80) NOT NULL,
  sort_order INT UNSIGNED NOT NULL,
  PRIMARY KEY (project_id, id),
  FOREIGN KEY (project_id, path) REFERENCES files(project_id, path) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS file_path_counters (
  project_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  path VARCHAR(240) COLLATE utf8mb4_bin NOT NULL,
  next_version INT UNSIGNED NOT NULL,
  PRIMARY KEY (project_id, path),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ai_settings (
  user_id VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  provider ENUM('gemini', 'claude', 'openai') NOT NULL DEFAULT 'gemini',
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
