import { randomUUID } from 'node:crypto'

export const projectColumns = 'id, legacy_id, name, description, revision, next_task_number'

export async function inTransaction(pool, work) {
  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()
    const result = await work(connection)
    await connection.commit()
    return result
  } catch (error) {
    await connection.rollback()
    throw error
  } finally {
    connection.release()
  }
}

async function select(connection, sql, id) {
  const [rows] = await connection.execute(sql, [id])
  return rows
}

function readPermissions(row) {
  const value = row.permissions
  return { ...row, permissions: typeof value === 'string' ? JSON.parse(value) : (value ?? null) }
}

function writePermissions(row) {
  return row.permissions == null ? null : JSON.stringify(row.permissions)
}

export async function loadProject(connection, row, summary = false) {
  const id = String(row.id)
  const members = await select(
    connection,
    `
      SELECT u.id, u.name, u.email, u.photo_url AS photoURL, m.role, m.permissions
      FROM project_members m
      JOIN users u ON u.id = m.user_id
      WHERE m.project_id = ?
      ORDER BY m.role, u.name, u.id
    `,
    id
  )
  const tasks = await select(
    connection,
    `
      SELECT
        t.id, t.title, t.description, t.status,
        COALESCE(t.assignee_id, '') AS assigneeId,
        COALESCE(u.name, '') AS assignee
      FROM tasks t
      LEFT JOIN users u ON u.id = t.assignee_id
      WHERE t.project_id = ?
      ORDER BY CAST(SUBSTRING(t.id, 4) AS UNSIGNED)
    `,
    id
  )
  const project = {
    id,
    ...(row.legacy_id ? { legacyId: row.legacy_id } : {}),
    name: row.name,
    description: row.description,
    revision: row.revision,
    nextTaskNumber: row.next_task_number,
    members: members.map(readPermissions),
    tasks,
    files: [],
    drafts: [],
    invites: [],
    activity: [],
    nextVersionByPath: {},
    taskFileLinks: [],
  }
  if (summary) return project

  project.taskFileLinks = await select(
    connection,
    'SELECT task_id AS taskId, path FROM task_file_links WHERE project_id = ? ORDER BY task_id, path',
    id
  )

  project.invites = (
    await select(
      connection,
      `
        SELECT id, token_hash AS hash, email, role, expires_at AS expiresAt, accepted, permissions
        FROM project_invites
        WHERE project_id = ?
        ORDER BY expires_at DESC
      `,
      id
    )
  ).map(invite => ({ ...readPermissions(invite), accepted: Boolean(invite.accepted) }))
  project.drafts = await select(
    connection,
    `
      SELECT
        id, path, base_version AS base, content,
        COALESCE(task_id, '') AS taskId,
        note, author_id AS authorId, submission_id AS submissionId
      FROM change_drafts
      WHERE project_id = ?
      ORDER BY id
    `,
    id
  )
  const files = await select(
    connection,
    'SELECT path FROM files WHERE project_id = ? ORDER BY path',
    id
  )
  const versions = await select(
    connection,
    `
      SELECT
        v.path, v.version_number AS number, v.content,
        v.author_id AS authorId, v.author_name AS author,
        v.published_at AS date, COALESCE(v.task_id, '') AS taskId,
        v.note, v.request_id AS requestId, u.photo_url AS photoURL
      FROM file_versions v
      LEFT JOIN users u ON u.id = v.author_id
      WHERE v.project_id = ?
      ORDER BY v.path, v.version_number DESC
    `,
    id
  )
  const versionsByPath = new Map()
  for (const { path, ...version } of versions) {
    if (!versionsByPath.has(path)) versionsByPath.set(path, [])
    versionsByPath.get(path).push(version)
  }
  project.files = files.map(({ path }) => ({
    path,
    name: path.split('/').at(-1),
    versions: versionsByPath.get(path) || [],
  }))
  const activity = await select(
    connection,
    `
      SELECT id, path, author_name AS author, published_at AS date, note, action
      FROM project_activity
      WHERE project_id = ?
      ORDER BY sort_order
    `,
    id
  )
  project.activity = activity.map(entry => {
    const version = versionsByPath
      .get(entry.path)
      ?.find(
        version =>
          entry.action === 'published v' + version.number &&
          entry.date === version.date &&
          entry.author === version.author
      )
    return { ...entry, photoURL: version?.photoURL || null }
  })
  const counters = await select(
    connection,
    'SELECT path, next_version FROM file_path_counters WHERE project_id = ?',
    id
  )
  project.nextVersionByPath = Object.fromEntries(counters.map(row => [row.path, row.next_version]))
  return project
}

// Each entry maps the project's in-memory view to one relational table.
// Key columns come first so updates and deletes can match the original rows.
const tables = [
  {
    name: 'project_members',
    keys: 1,
    columns: ['user_id', 'role', 'permissions'],
    rows: project =>
      project.members.map(member => [member.id, member.role, writePermissions(member)]),
  },
  {
    name: 'tasks',
    keys: 1,
    columns: ['id', 'title', 'description', 'status', 'assignee_id'],
    rows: project =>
      project.tasks.map(task => [
        task.id,
        task.title,
        task.description || '',
        task.status,
        task.assigneeId || null,
      ]),
  },
  {
    name: 'files',
    keys: 1,
    columns: ['path'],
    rows: project => project.files.map(file => [file.path]),
  },
  {
    name: 'task_file_links',
    keys: 2,
    columns: ['task_id', 'path'],
    rows: project => (project.taskFileLinks || []).map(link => [link.taskId, link.path]),
  },
  {
    name: 'file_versions',
    keys: 2,
    columns: [
      'path',
      'version_number',
      'content',
      'author_id',
      'author_name',
      'published_at',
      'task_id',
      'note',
      'request_id',
    ],
    rows: project =>
      project.files.flatMap(file =>
        file.versions.map(version => [
          file.path,
          version.number,
          version.content,
          version.authorId || null,
          version.author,
          version.date,
          version.taskId || null,
          version.note || '',
          version.requestId || null,
        ])
      ),
  },
  {
    name: 'change_drafts',
    keys: 1,
    columns: [
      'id',
      'path',
      'base_version',
      'content',
      'task_id',
      'note',
      'author_id',
      'submission_id',
    ],
    rows: project =>
      project.drafts.map(draft => [
        draft.id,
        draft.path,
        draft.base,
        draft.content,
        draft.taskId || null,
        draft.note || '',
        draft.authorId,
        draft.submissionId || null,
      ]),
  },
  {
    name: 'project_invites',
    keys: 1,
    columns: ['id', 'token_hash', 'email', 'role', 'expires_at', 'accepted', 'permissions'],
    rows: project =>
      project.invites.map(invite => [
        invite.id,
        invite.hash,
        invite.email,
        invite.role,
        invite.expiresAt,
        Boolean(invite.accepted),
        writePermissions(invite),
      ]),
  },
  {
    name: 'project_activity',
    keys: 1,
    columns: ['id', 'path', 'author_name', 'published_at', 'note', 'action', 'sort_order'],
    rows: project =>
      project.activity.map((entry, index) => [
        (entry.id ||= randomUUID()),
        entry.path,
        entry.author,
        entry.date,
        entry.note || '',
        entry.action,
        index,
      ]),
  },
  {
    name: 'file_path_counters',
    keys: 1,
    columns: ['path', 'next_version'],
    rows: project => Object.entries(project.nextVersionByPath || {}),
  },
]

async function insertProjectRows(connection, projectId, table, columns, rows) {
  const placeholders =
    '(' +
    Array(columns.length + 1)
      .fill('?')
      .join(', ') +
    ')'
  const prefix = `INSERT INTO ${table} (project_id, ${columns.join(', ')}) VALUES `
  let batch = []
  let bytes = 0
  async function flush() {
    if (!batch.length) return
    await connection.execute(prefix + batch.map(() => placeholders).join(', '), batch.flat())
    batch = []
    bytes = 0
  }
  for (const row of rows) {
    const values = [projectId, ...row]
    const size = values.reduce(
      (sum, value) => sum + 16 + (typeof value === 'string' ? Buffer.byteLength(value) : 0),
      0
    )
    if (batch.length >= 100 || bytes + size > 4_000_000) await flush()
    batch.push(values)
    bytes += size
  }
  await flush()
}

export async function saveProjectRows(connection, project, previous) {
  const removed = []
  for (const { name, keys, columns, rows } of tables) {
    const key = row => JSON.stringify(row.slice(0, keys))
    const old = new Map((previous ? rows(previous) : []).map(row => [key(row), row]))
    const where = ['project_id', ...columns.slice(0, keys)]
      .map(column => column + ' = ?')
      .join(' AND ')
    const added = []
    for (const row of rows(project)) {
      const before = old.get(key(row))
      if (!before) {
        added.push(row)
      } else if (row.some((value, index) => value !== before[index])) {
        const updates = columns
          .slice(keys)
          .map(column => column + ' = ?')
          .join(', ')
        await connection.execute(`UPDATE ${name} SET ${updates} WHERE ${where}`, [
          ...row.slice(keys),
          project.id,
          ...row.slice(0, keys),
        ])
      }
      old.delete(key(row))
    }
    await insertProjectRows(connection, project.id, name, columns, added)
    removed.unshift({ name, where, keyColumns: columns.slice(0, keys), rows: [...old.values()] })
  }
  // Unlink references before deleting their parent rows.
  for (const group of removed) {
    const { name, where, keyColumns, rows } = group
    for (let start = 0; start < rows.length; start += 200) {
      const keys = rows.slice(start, start + 200).map(row => row.slice(0, keyColumns.length))
      if (keys.length === 1) {
        await connection.execute(`DELETE FROM ${name} WHERE ${where}`, [project.id, ...keys[0]])
        continue
      }
      const singleKey = keyColumns.length === 1
      const columns = singleKey ? keyColumns[0] : '(' + keyColumns.join(', ') + ')'
      const placeholder = singleKey ? '?' : '(' + keyColumns.map(() => '?').join(', ') + ')'
      await connection.execute(
        `DELETE FROM ${name} WHERE project_id = ? AND ${columns} IN (${keys.map(() => placeholder).join(', ')})`,
        [project.id, ...keys.flat()]
      )
    }
  }
}

export async function deleteProjectRows(connection, id) {
  for (const { name } of [...tables].reverse()) {
    await connection.execute(`DELETE FROM ${name} WHERE project_id = ?`, [id])
  }
  await connection.execute('DELETE FROM projects WHERE id = ?', [id])
}

export async function saveAuditEvents(connection, project) {
  const rows = (project.auditEvents || []).map(event => [
    event.actorId,
    event.action,
    event.target,
    JSON.stringify(event.details),
  ])
  await insertProjectRows(
    connection,
    project.id,
    'project_audit',
    ['actor_id', 'action', 'target', 'details'],
    rows
  )
  delete project.auditEvents
}
