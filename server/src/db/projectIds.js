// MySQL schema changes commit separately. Saved stages make this upgrade resumable.
const migrationName = '007_numeric_project_ids'
const projectTables = [
  'project_members',
  'project_invites',
  'tasks',
  'files',
  'file_versions',
  'change_drafts',
  'project_activity',
  'file_path_counters',
  'project_audit',
  'task_file_links',
]

async function column(connection, table, name) {
  const [[value]] = await connection.execute(
    'SELECT DATA_TYPE AS type, EXTRA AS extra FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?',
    [table, name]
  )
  return value
}

async function foreignKeys(connection) {
  const [rows] = await connection.query(`
    SELECT k.TABLE_NAME, k.CONSTRAINT_NAME, k.COLUMN_NAME, k.REFERENCED_TABLE_NAME,
      k.REFERENCED_COLUMN_NAME, k.REFERENCED_TABLE_SCHEMA, r.DELETE_RULE, r.UPDATE_RULE
    FROM information_schema.KEY_COLUMN_USAGE k
    JOIN information_schema.REFERENTIAL_CONSTRAINTS r
      ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME
    WHERE k.TABLE_SCHEMA = DATABASE()
    ORDER BY k.TABLE_NAME, k.CONSTRAINT_NAME, k.ORDINAL_POSITION
  `)
  const [[database]] = await connection.query('SELECT DATABASE() AS name')
  const groups = new Map()
  for (const row of rows) {
    const key = row.TABLE_NAME + ':' + row.CONSTRAINT_NAME
    if (!groups.has(key))
      groups.set(key, {
        table: row.TABLE_NAME,
        name: row.CONSTRAINT_NAME,
        parent: row.REFERENCED_TABLE_NAME,
        schema: row.REFERENCED_TABLE_SCHEMA,
        columns: [],
        parentColumns: [],
        onDelete: row.DELETE_RULE,
        onUpdate: row.UPDATE_RULE,
      })
    groups.get(key).columns.push(row.COLUMN_NAME)
    groups.get(key).parentColumns.push(row.REFERENCED_COLUMN_NAME)
  }
  const affected = [...groups.values()].filter(
    key =>
      key.columns.includes('project_id') ||
      (key.parent === 'projects' && key.parentColumns.includes('id'))
  )
  for (const key of affected) {
    if (!projectTables.includes(key.table) || key.schema !== database.name)
      throw new Error('An unexpected foreign key references projects. Review it before migrating.')
  }
  return affected
}

async function hasKey(connection, key) {
  const [rows] = await connection.execute(
    'SELECT 1 FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = ? AND CONSTRAINT_NAME = ?',
    [key.table, key.name]
  )
  return rows.length > 0
}

export async function migrateProjectIds(connection) {
  const quote = value => connection.escapeId(value)
  const [[saved]] = await connection.execute(
    'SELECT stage, details FROM codence_migrations WHERE name = ?',
    [migrationName]
  )
  if (saved?.stage === 'complete') return false
  let stage = saved?.stage
  let details = saved
    ? typeof saved.details === 'string'
      ? JSON.parse(saved.details)
      : saved.details
    : null
  async function checkpoint(next) {
    await connection.execute(
      'INSERT INTO codence_migrations (name, stage, details) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE stage = ?, details = ?',
      [migrationName, next, JSON.stringify(details || {}), next, JSON.stringify(details || {})]
    )
    stage = next
  }
  if (!stage) {
    if ((await column(connection, 'projects', 'id')).type === 'int') {
      await checkpoint('complete')
      return false
    }
    const [[reserved]] = await connection.query(
      "SELECT COUNT(*) AS total FROM projects WHERE id REGEXP '^~[0-9]+$'"
    )
    if (reserved.total) throw new Error('A project ID uses a reserved migration prefix.')
    details = { keys: await foreignKeys(connection), counts: {} }
    for (const table of ['projects', ...projectTables]) {
      const [[count]] = await connection.query('SELECT COUNT(*) AS total FROM ' + quote(table))
      details.counts[table] = count.total
      if (table !== 'projects' && table !== 'project_audit') {
        const [[orphans]] = await connection.query(
          'SELECT COUNT(*) AS total FROM ' +
            quote(table) +
            ' c LEFT JOIN projects p ON p.id = c.project_id WHERE p.id IS NULL'
        )
        if (orphans.total)
          throw new Error('Fix orphan project references in ' + table + ' before migrating.')
      }
    }
    await checkpoint('prepare')
  }

  const [[session]] = await connection.query('SELECT @@SESSION.foreign_key_checks AS enabled')
  try {
    if (stage === 'prepare') {
      if (!(await column(connection, 'projects', 'legacy_id')))
        await connection.query(
          'ALTER TABLE projects ADD COLUMN legacy_id CHAR(36) COLLATE utf8mb4_bin NULL UNIQUE'
        )
      await connection.query(
        'UPDATE projects SET legacy_id = id, updated_at = updated_at WHERE legacy_id IS NULL'
      )
      if (!(await column(connection, 'projects', 'numeric_id')))
        await connection.query(
          'ALTER TABLE projects ADD COLUMN numeric_id INT UNSIGNED NOT NULL AUTO_INCREMENT UNIQUE'
        )
      // Audit history can outlive a deleted project. Reserve its old identifier too.
      const [deleted] = await connection.query(
        'SELECT DISTINCT a.project_id AS legacyId FROM project_audit a LEFT JOIN projects p ON p.legacy_id = a.project_id WHERE p.id IS NULL ORDER BY a.project_id'
      )
      const [[largest]] = await connection.query(
        'SELECT COALESCE(MAX(numeric_id), 0) AS id FROM projects'
      )
      let nextId = largest.id + 1
      details.deletedProjects = deleted.map(row => ({ legacyId: row.legacyId, id: nextId++ }))
      details.nextProjectId = nextId
      await checkpoint('map')
    }
    await connection.query('SET SESSION foreign_key_checks = 0')
    if (stage === 'map') {
      for (const key of details.keys) {
        if (await hasKey(connection, key))
          await connection.query(
            'ALTER TABLE ' + quote(key.table) + ' DROP FOREIGN KEY ' + quote(key.name)
          )
      }
      // Prefixes avoid collisions with old IDs that are already numeric strings.
      for (const table of projectTables)
        await connection.query(
          'UPDATE ' +
            quote(table) +
            " c JOIN projects p ON c.project_id = p.legacy_id SET c.project_id = CONCAT('~', p.numeric_id)"
        )
      for (const project of details.deletedProjects || [])
        await connection.execute('UPDATE project_audit SET project_id = ? WHERE project_id = ?', [
          '~' + project.id,
          project.legacyId,
        ])
      await connection.query(
        "UPDATE projects SET id = CONCAT('~', numeric_id), updated_at = updated_at WHERE id = legacy_id"
      )
      await checkpoint('convert')
    }
    if (stage === 'convert') {
      for (const table of projectTables) {
        if ((await column(connection, table, 'project_id')).type === 'int') continue
        await connection.query(
          'UPDATE ' +
            quote(table) +
            " SET project_id = SUBSTRING(project_id, 2) WHERE LEFT(project_id, 1) = '~'"
        )
        await connection.query(
          'ALTER TABLE ' + quote(table) + ' MODIFY project_id INT UNSIGNED NOT NULL'
        )
      }
      const idColumn = await column(connection, 'projects', 'id')
      if (idColumn.type !== 'int')
        await connection.query(
          "UPDATE projects SET id = numeric_id, updated_at = updated_at WHERE id = CONCAT('~', numeric_id)"
        )
      if ((await column(connection, 'projects', 'numeric_id'))?.extra.includes('auto_increment'))
        await connection.query('ALTER TABLE projects MODIFY numeric_id INT UNSIGNED NOT NULL')
      if (idColumn.type !== 'int' || !idColumn.extra.includes('auto_increment'))
        await connection.query(
          'ALTER TABLE projects MODIFY id INT UNSIGNED NOT NULL AUTO_INCREMENT'
        )
      await checkpoint('restore')
    }
    if (stage === 'restore') {
      for (const [table, expected] of Object.entries(details.counts)) {
        const [[count]] = await connection.query('SELECT COUNT(*) AS total FROM ' + quote(table))
        if (count.total !== expected)
          throw new Error('Row count changed during migration: ' + table)
      }
      await connection.query('SET SESSION foreign_key_checks = 1')
      for (const key of details.keys) {
        const join = key.columns
          .map((name, index) => 'c.' + quote(name) + ' = p.' + quote(key.parentColumns[index]))
          .join(' AND ')
        const present = key.columns.map(name => 'c.' + quote(name) + ' IS NOT NULL').join(' AND ')
        const [[orphans]] = await connection.query(
          'SELECT COUNT(*) AS total FROM ' +
            quote(key.table) +
            ' c LEFT JOIN ' +
            quote(key.parent) +
            ' p ON ' +
            join +
            ' WHERE ' +
            present +
            ' AND p.' +
            quote(key.parentColumns[0]) +
            ' IS NULL'
        )
        if (orphans.total) throw new Error('Foreign key validation failed: ' + key.name)
        if (await hasKey(connection, key)) continue
        await connection.query(
          'ALTER TABLE ' +
            quote(key.table) +
            ' ADD CONSTRAINT ' +
            quote(key.name) +
            ' FOREIGN KEY (' +
            key.columns.map(quote).join(', ') +
            ') REFERENCES ' +
            quote(key.parent) +
            ' (' +
            key.parentColumns.map(quote).join(', ') +
            ') ON DELETE ' +
            key.onDelete +
            ' ON UPDATE ' +
            key.onUpdate
        )
      }
      if (await column(connection, 'projects', 'numeric_id'))
        await connection.query('ALTER TABLE projects DROP COLUMN numeric_id')
      if (details.nextProjectId)
        await connection.query('ALTER TABLE projects AUTO_INCREMENT = ' + details.nextProjectId)
      await checkpoint('complete')
    }
    return true
  } finally {
    await connection.query('SET SESSION foreign_key_checks = ?', [session.enabled])
  }
}
