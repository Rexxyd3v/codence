import { randomUUID } from 'node:crypto'

export const projectColumns = 'id, name, description, revision, next_task_number'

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

export async function loadProject(connection, row, summary = false) {
  const id = row.id
  const members = await select(connection, `
    SELECT u.id, u.name, u.email, m.role
    FROM project_members m JOIN users u ON u.id = m.user_id
    WHERE m.project_id = ? ORDER BY m.role, u.name, u.id
  `, id)
  const tasks = await select(connection, `
    SELECT t.id, t.title, t.description, t.status,
           COALESCE(t.assignee_id, '') AS assigneeId, COALESCE(u.name, '') AS assignee
    FROM tasks t LEFT JOIN users u ON u.id = t.assignee_id
    WHERE t.project_id = ? ORDER BY CAST(SUBSTRING(t.id, 4) AS UNSIGNED)
  `, id)
  const project = {
    id, name: row.name, description: row.description, revision: row.revision, nextTaskNumber: row.next_task_number,
    members, tasks, files: [], drafts: [], invites: [], activity: [], nextVersionByPath: {},
  }
  if (summary) return project

  project.invites = (await select(connection, `
    SELECT id, token_hash AS hash, email, role, expires_at AS expiresAt, accepted
    FROM project_invites WHERE project_id = ? ORDER BY expires_at DESC
  `, id)).map(invite => ({ ...invite, accepted: Boolean(invite.accepted) }))
  project.drafts = await select(connection, `
    SELECT id, path, base_version AS base, content, COALESCE(task_id, '') AS taskId, note, author_id AS authorId
    FROM change_drafts WHERE project_id = ? ORDER BY id
  `, id)
  const files = await select(connection, 'SELECT path FROM files WHERE project_id = ? ORDER BY path', id)
  const versions = await select(connection, `
    SELECT path, version_number AS number, content, author_id AS authorId, author_name AS author,
           published_at AS date, COALESCE(task_id, '') AS taskId, note, request_id AS requestId
    FROM file_versions WHERE project_id = ? ORDER BY path, version_number DESC
  `, id)
  const versionsByPath = new Map()
  for (const { path, ...version } of versions) {
    if (!versionsByPath.has(path)) versionsByPath.set(path, [])
    versionsByPath.get(path).push(version)
  }
  project.files = files.map(({ path }) => ({ path, name: path.split('/').at(-1), versions: versionsByPath.get(path) || [] }))
  project.activity = await select(connection, `
    SELECT id, path, author_name AS author, published_at AS date, note, action
    FROM project_activity WHERE project_id = ? ORDER BY sort_order
  `, id)
  const counters = await select(connection, 'SELECT path, next_version FROM file_path_counters WHERE project_id = ?', id)
  project.nextVersionByPath = Object.fromEntries(counters.map(row => [row.path, row.next_version]))
  return project
}

// Each entry maps the project's in-memory view to one relational table.
// Key columns come first so updates and deletes can match the original rows.
const tables = [
  { name: 'project_members', keys: 1, columns: ['user_id', 'role'],
    rows: project => project.members.map(member => [member.id, member.role]) },
  { name: 'tasks', keys: 1, columns: ['id', 'title', 'description', 'status', 'assignee_id'],
    rows: project => project.tasks.map(task => [task.id, task.title, task.description || '', task.status, task.assigneeId || null]) },
  { name: 'files', keys: 1, columns: ['path'],
    rows: project => project.files.map(file => [file.path]) },
  { name: 'file_versions', keys: 2, columns: ['path', 'version_number', 'content', 'author_id', 'author_name', 'published_at', 'task_id', 'note', 'request_id'],
    rows: project => project.files.flatMap(file => file.versions.map(version => [
      file.path, version.number, version.content, version.authorId || null, version.author,
      version.date, version.taskId || null, version.note || '', version.requestId || null,
    ])) },
  { name: 'change_drafts', keys: 1, columns: ['id', 'path', 'base_version', 'content', 'task_id', 'note', 'author_id'],
    rows: project => project.drafts.map(draft => [draft.id, draft.path, draft.base, draft.content, draft.taskId || null, draft.note || '', draft.authorId]) },
  { name: 'project_invites', keys: 1, columns: ['id', 'token_hash', 'email', 'role', 'expires_at', 'accepted'],
    rows: project => project.invites.map(invite => [invite.id, invite.hash, invite.email, invite.role, invite.expiresAt, Boolean(invite.accepted)]) },
  { name: 'project_activity', keys: 1, columns: ['id', 'path', 'author_name', 'published_at', 'note', 'action', 'sort_order'],
    rows: project => project.activity.map((entry, index) => [
      entry.id ||= randomUUID(), entry.path, entry.author, entry.date, entry.note || '', entry.action, index,
    ]) },
  { name: 'file_path_counters', keys: 1, columns: ['path', 'next_version'],
    rows: project => Object.entries(project.nextVersionByPath || {}) },
]

export async function saveProjectRows(connection, project, previous) {
  const removed = []
  for (const { name, keys, columns, rows } of tables) {
    const key = row => JSON.stringify(row.slice(0, keys))
    const old = new Map((previous ? rows(previous) : []).map(row => [key(row), row]))
    const where = ['project_id', ...columns.slice(0, keys)].map(column => column + ' = ?').join(' AND ')
    for (const row of rows(project)) {
      const before = old.get(key(row))
      if (!before) {
        const placeholders = Array(row.length + 1).fill('?').join(', ')
        await connection.execute(`INSERT INTO ${name} (project_id, ${columns.join(', ')}) VALUES (${placeholders})`, [project.id, ...row])
      } else if (row.some((value, index) => value !== before[index])) {
        const updates = columns.slice(keys).map(column => column + ' = ?').join(', ')
        await connection.execute(`UPDATE ${name} SET ${updates} WHERE ${where}`, [...row.slice(keys), project.id, ...row.slice(0, keys)])
      }
      old.delete(key(row))
    }
    removed.unshift({ name, where, keys, rows: [...old.values()] })
  }
  // Unlink references before deleting their parent rows.
  for (const group of removed) {
    for (const row of group.rows) {
      await connection.execute(`DELETE FROM ${group.name} WHERE ${group.where}`, [project.id, ...row.slice(0, group.keys)])
    }
  }
}

export async function deleteProjectRows(connection, id) {
  for (const { name } of [...tables].reverse()) {
    await connection.execute(`DELETE FROM ${name} WHERE project_id = ?`, [id])
  }
  await connection.execute('DELETE FROM projects WHERE id = ?', [id])
}
