import { readFile, readdir } from 'node:fs/promises'
import { database } from './connection.js'
import { inTransaction, saveProjectRows } from './workspace.js'
import { migrateProjectIds } from './projectIds.js'

const pool = database()
const lock = await pool.getConnection()
let foreignKeyChecks = 1
try {
  const [[session]] = await lock.query('SELECT @@SESSION.foreign_key_checks AS enabled')
  foreignKeyChecks = session.enabled
  const [[result]] = await lock.query(
    "SELECT GET_LOCK(CONCAT('codence:', LEFT(SHA2(DATABASE(), 256), 40)), 30) AS acquired"
  )
  if (!result.acquired) throw new Error('Another Codence migration is running.')
  const folder = new URL('./migrations/', import.meta.url)
  const files = (await readdir(folder)).filter(name => name.endsWith('.sql')).sort()
  for (const name of files) {
    let sql = await readFile(new URL(name, folder), 'utf8')
    if (
      [
        '002_workspace_tables.sql',
        '003_project_permissions.sql',
        '006_task_file_links.sql',
      ].includes(name)
    ) {
      const [parents] = await lock.query(
        "SELECT TABLE_NAME, COLUMN_TYPE, COLLATION_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND COLUMN_NAME = 'id' AND TABLE_NAME IN ('projects', 'users')"
      )
      const projectId = parents.find(row => row.TABLE_NAME === 'projects')
      const userId = parents.find(row => row.TABLE_NAME === 'users')
      if (projectId.COLLATION_NAME)
        sql = sql.replaceAll(
          'project_id INT UNSIGNED NOT NULL',
          'project_id ' +
            projectId.COLUMN_TYPE +
            ' COLLATE ' +
            projectId.COLLATION_NAME +
            ' NOT NULL'
        )
      sql = sql.replace(
        /(user_id|author_id|assignee_id|actor_id) VARCHAR\(128\) COLLATE utf8mb4_bin/g,
        '$1 VARCHAR(128) COLLATE ' + userId.COLLATION_NAME
      )
    }
    if (name === '005_unicode_identifiers.sql') {
      const [columns] = await lock.query(`
        SELECT 1
        FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND CHARACTER_SET_NAME = 'ascii'
          AND TABLE_NAME IN (
            'users', 'projects', 'project_members', 'project_invites',
            'tasks', 'files', 'file_versions', 'change_drafts',
            'project_activity', 'file_path_counters', 'ai_settings', 'project_audit'
          )
        LIMIT 1
      `)
      if (!columns.length) continue
      const [[projectId]] = await lock.query(
        "SELECT DATA_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'projects' AND COLUMN_NAME = 'id'"
      )
      if (projectId.DATA_TYPE === 'int')
        sql = sql
          .replace(
            /ALTER TABLE projects\s+MODIFY id CHAR\(36\) COLLATE utf8mb4_bin NOT NULL/,
            'ALTER TABLE projects MODIFY id INT UNSIGNED NOT NULL AUTO_INCREMENT'
          )
          .replaceAll(
            'MODIFY project_id CHAR(36) COLLATE utf8mb4_bin NOT NULL',
            'MODIFY project_id INT UNSIGNED NOT NULL'
          )
    }
    for (const statement of sql
      .split(';')
      .map(value => value.trim())
      .filter(Boolean)) {
      if (name === '002_workspace_tables.sql' && statement.startsWith('ALTER TABLE projects')) {
        const [columns] = await lock.query("SHOW COLUMNS FROM projects LIKE 'next_task_number'")
        if (columns.length) continue
      }
      const columnChange = /^ALTER\s+TABLE\s+(\w+)\s+ADD\s+COLUMN\s+(\w+)/i.exec(statement)
      if (columnChange) {
        const [, table, column] = columnChange
        const [columns] = await lock.execute(
          `
            SELECT 1
            FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE()
              AND TABLE_NAME = ?
              AND COLUMN_NAME = ?
          `,
          [table, column]
        )
        if (columns.length) continue
      }
      await lock.query(statement)
    }
    if (name === '007_numeric_project_ids.sql') await migrateProjectIds(lock)
    console.log('Applied ' + name)
  }
  await lock.query(`
    INSERT IGNORE INTO ai_settings (user_id, provider)
    SELECT u.id, u.provider
    FROM users u
    LEFT JOIN ai_settings a ON a.user_id = u.id
    WHERE a.user_id IS NULL
  `)
  const [pending] = await lock.query('SELECT id FROM projects WHERE data IS NOT NULL')
  for (const { id } of pending) {
    await inTransaction(pool, async connection => {
      const [[row]] = await connection.execute(
        'SELECT data FROM projects WHERE id = ? FOR UPDATE',
        [id]
      )
      if (!row?.data) return
      const data = typeof row.data === 'string' ? JSON.parse(row.data) : row.data
      const project = { ...data, id }
      await saveProjectRows(connection, project)
      await connection.execute(
        `
          UPDATE projects
          SET name = ?, description = ?, revision = ?, next_task_number = ?, data = NULL
          WHERE id = ?
        `,
        [
          project.name,
          project.description || '',
          project.revision || 0,
          project.nextTaskNumber || 1,
          id,
        ]
      )
    })
  }
  console.log('Workspace tables ready. Legacy projects migrated: ' + pending.length)
} finally {
  try {
    await lock.query('SET SESSION foreign_key_checks = ?', [foreignKeyChecks])
    await lock.query("SELECT RELEASE_LOCK(CONCAT('codence:', LEFT(SHA2(DATABASE(), 256), 40)))")
  } finally {
    lock.release()
    await pool.end()
  }
}
