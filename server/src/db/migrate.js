import { readFile, readdir } from 'node:fs/promises'
import { database } from './connection.js'
import { inTransaction, saveProjectRows } from './workspace.js'

const pool = database()
const lock = await pool.getConnection()
try {
  const [[result]] = await lock.query(
    "SELECT GET_LOCK(CONCAT('codence:', LEFT(SHA2(DATABASE(), 256), 40)), 30) AS acquired"
  )
  if (!result.acquired) throw new Error('Another Codence migration is running.')
  const folder = new URL('./migrations/', import.meta.url)
  const files = (await readdir(folder)).filter(name => name.endsWith('.sql')).sort()
  for (const name of files) {
    const sql = await readFile(new URL(name, folder), 'utf8')
    for (const statement of sql
      .split(';')
      .map(value => value.trim())
      .filter(Boolean)) {
      if (statement.startsWith('ALTER TABLE projects')) {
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
    await lock.query("SELECT RELEASE_LOCK(CONCAT('codence:', LEFT(SHA2(DATABASE(), 256), 40)))")
  } finally {
    lock.release()
    await pool.end()
  }
}
