CREATE TABLE IF NOT EXISTS task_file_links (
  project_id INT UNSIGNED NOT NULL,
  task_id VARCHAR(32) COLLATE utf8mb4_bin NOT NULL,
  path VARCHAR(240) COLLATE utf8mb4_bin NOT NULL,

  PRIMARY KEY (project_id, task_id, path),
  FOREIGN KEY (project_id, task_id) REFERENCES tasks(project_id, id) ON DELETE CASCADE,
  FOREIGN KEY (project_id, path) REFERENCES files(project_id, path) ON DELETE CASCADE
);
