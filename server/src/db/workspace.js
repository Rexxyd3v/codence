import { randomUUID } from 'node:crypto'
import { fail } from '../services/validation.js'
import { notificationCandidates } from '../../../shared/notificationIds.mjs'
import { notificationTarget } from '../services/notifications.js'

export const projectColumns = 'id, legacy_id, name, description, revision, next_task_number'

export async function loadNotificationAudit(connection, project) {
  const [memberships] = await connection.execute(`
    SELECT CAST(a.id AS CHAR) AS id, a.actor_id AS actorId, a.action, a.target, a.details,
      DATE_FORMAT(a.created_at, '%Y-%m-%dT%H:%i:%s.%fZ') AS createdAt
    FROM project_audit a
    JOIN (
      SELECT actor_id, MAX(id) AS id FROM project_audit
      WHERE project_id = ? AND action = 'invites.accept' GROUP BY actor_id
    ) latest ON latest.id = a.id
  `, [project.id])
  const targets = [...new Set(notificationCandidates(project).map(item => notificationTarget(item.id)))]
  let updates = []
  if (targets.length) {
    const [rows] = await connection.execute(`
      SELECT CAST(a.id AS CHAR) AS id, a.actor_id AS actorId, a.action, a.target, a.details
      FROM project_audit a
      JOIN (
        SELECT target, MAX(id) AS id FROM project_audit
        WHERE project_id = ? AND action = 'notifications.emit'
          AND target IN (${targets.map(() => '?').join(', ')})
        GROUP BY target
      ) latest ON latest.id = a.id
    `, [project.id, ...targets])
    updates = rows
  }
  project._notificationAudit = [...memberships, ...updates]
  const [recent] = await connection.execute(`
    SELECT CAST(id AS CHAR) AS id, actor_id AS actorId, action, target, details,
      DATE_FORMAT(created_at, '%Y-%m-%dT%H:%i:%s.%fZ') AS createdAt
    FROM project_audit
    WHERE project_id = ? AND action = 'notifications.emit'
    ORDER BY id DESC LIMIT 300
  `, [project.id])
  project._notificationAudit = [...memberships, ...updates, ...recent]
    .map(row => ({ ...row, details: typeof row.details === 'string' ? JSON.parse(row.details) : row.details }))
    .reduce((rows, row) => {
      rows.set(String(row.id), { ...rows.get(String(row.id)), ...row })
      return rows
    }, new Map())
  project._notificationAudit = [...project._notificationAudit.values()]
    .sort((a, b) => BigInt(a.id) < BigInt(b.id) ? -1 : BigInt(a.id) > BigInt(b.id) ? 1 : 0)
}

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

async function selectReviewRows(connection, sql, id, column = 'review_comments') {
  try {
    return { rows: await select(connection, sql, id), available: true }
  } catch (error) {
    if (error.code !== 'ER_BAD_FIELD_ERROR' || !(new RegExp('\\b' + column + '\\b')).test(error.sqlMessage || error.message || ''))
      throw error
    return {
      rows: await select(connection, sql.replace(new RegExp('(?:[a-z]\\.)?' + column + ' AS comments'), 'NULL AS comments'), id),
      available: false,
    }
  }
}

function readPermissions(row) {
  const value = row.permissions
  return { ...row, permissions: typeof value === 'string' ? JSON.parse(value) : (value ?? null) }
}

function writePermissions(row) {
  return row.permissions == null ? null : JSON.stringify(row.permissions)
}

function readComments(row, stored = typeof row.comments === 'string' ? JSON.parse(row.comments) : row.comments) {
  const comments = Array.isArray(stored) ? stored : stored?.comments
  const { comments: _comments, ...rest } = row
  return {
    ...rest,
    ...(comments?.length ? { comments } : {}),
    ...(stored?.review ? { review: stored.review } : {}),
    ...(typeof stored?.reviewerId === 'string' && stored.reviewerId ? { reviewerId: stored.reviewerId } : {}),
  }
}

function readTask(row) {
  const stored = typeof row.comments === 'string' ? JSON.parse(row.comments) : row.comments
  const task = readComments(row, stored)
  return Array.isArray(stored?.images) && stored.images.length ? { ...task, images: stored.images } : task
}

function writeTaskDetails(task) {
  if (task.images?.length) return JSON.stringify({ comments: task.comments || [], images: task.images })
  return task.comments?.length ? JSON.stringify(task.comments) : null
}

function writeDraftReview(draft) {
  if (draft.review || draft.reviewerId) {
    return JSON.stringify({
      comments: draft.comments || [],
      ...(draft.review && { review: draft.review }),
      ...(draft.reviewerId && { reviewerId: draft.reviewerId }),
    })
  }
  return draft.comments?.length ? JSON.stringify(draft.comments) : null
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
  const taskRows = await selectReviewRows(
    connection,
    `
      SELECT
        t.id, t.title, t.description, t.status,
        COALESCE(t.assignee_id, '') AS assigneeId,
        COALESCE(u.name, '') AS assignee, t.task_comments AS comments
      FROM tasks t
      LEFT JOIN users u ON u.id = t.assignee_id
      WHERE t.project_id = ?
      ORDER BY CAST(SUBSTRING(t.id, 4) AS UNSIGNED)
    `,
    id,
    'task_comments'
  )
  const project = {
    id,
    ...(row.legacy_id ? { legacyId: row.legacy_id } : {}),
    name: row.name,
    description: row.description,
    visibility: row.visibility === 'public' ? 'public' : 'private',
    revision: row.revision,
    nextTaskNumber: row.next_task_number,
    members: members.map(readPermissions),
    tasks: taskRows.rows.map(readTask),
    taskCommentsReady: taskRows.available,
    _reviewCommentColumns: { tasks: taskRows.available },
    files: [],
    drafts: [],
    invites: [],
    activity: [],
    nextVersionByPath: {},
    taskFileLinks: [],
  }
  if (summary) {
    await loadNotificationAudit(connection, project)
    return project
  }

  project.taskFileLinks = await select(
    connection,
    'SELECT task_id AS taskId, path FROM task_file_links WHERE project_id = ? ORDER BY task_id, path',
    id
  )

  project.invites = (
    await select(
      connection,
      `
        SELECT i.id, i.token_hash AS hash, i.email, i.role, i.expires_at AS expiresAt, i.accepted, i.permissions,
          a.actor_id AS inviterId,
          JSON_UNQUOTE(JSON_EXTRACT(a.details, '$.recipientId')) AS recipientId,
          JSON_UNQUOTE(JSON_EXTRACT(a.details, '$.recipientName')) AS invitedRecipientName,
          JSON_UNQUOTE(JSON_EXTRACT(a.details, '$.recipientPhotoURL')) AS invitedRecipientPhotoURL,
          COALESCE(u.name, JSON_UNQUOTE(JSON_EXTRACT(a.details, '$.inviterName'))) AS inviterName,
          u.photo_url AS inviterPhotoURL,
          recipient.name AS currentRecipientName,
          recipient.photo_url AS currentRecipientPhotoURL
        FROM project_invites i
        LEFT JOIN (
          SELECT project_id, target, MAX(id) AS id
          FROM project_audit
          WHERE action = 'invites.create'
          GROUP BY project_id, target
        ) latest ON latest.project_id = i.project_id AND latest.target = i.id
        LEFT JOIN project_audit a ON a.id = latest.id
        LEFT JOIN users u ON u.id = a.actor_id
        LEFT JOIN users recipient ON recipient.id = JSON_UNQUOTE(JSON_EXTRACT(a.details, '$.recipientId'))
        WHERE i.project_id = ?
        ORDER BY i.expires_at DESC
      `,
      id
    )
  ).map(({ inviterId, inviterName, inviterPhotoURL, invitedRecipientName, invitedRecipientPhotoURL,
    currentRecipientName, currentRecipientPhotoURL, ...invite }) => ({
    ...readPermissions(invite), accepted: Boolean(invite.accepted),
    ...(inviterName ? { inviter: { id: inviterId, name: inviterName, photoURL: inviterPhotoURL || null } } : {}),
    ...(invite.recipientId ? { recipient: {
      id: invite.recipientId,
      name: currentRecipientName || invitedRecipientName || invite.email.split('@')[0],
      photoURL: currentRecipientPhotoURL || invitedRecipientPhotoURL || null,
    } } : {}),
  }))
  const draftRows = await selectReviewRows(
    connection,
    `
      SELECT
        id, path, base_version AS base, content,
        COALESCE(task_id, '') AS taskId,
        note, author_id AS authorId, submission_id AS submissionId, review_comments AS comments
      FROM change_drafts
      WHERE project_id = ?
      ORDER BY id
    `,
    id
  )
  project.drafts = draftRows.rows.map(row => readComments(row))
  const files = await select(
    connection,
    'SELECT path FROM files WHERE project_id = ? ORDER BY path',
    id
  )
  const versionRows = await selectReviewRows(
    connection,
    `
      SELECT
        v.path, v.version_number AS number, v.content,
        v.author_id AS authorId, v.author_name AS author,
        v.published_at AS date, COALESCE(v.task_id, '') AS taskId,
        v.note, v.request_id AS requestId, u.photo_url AS photoURL, v.review_comments AS comments
      FROM file_versions v
      LEFT JOIN users u ON u.id = v.author_id
      WHERE v.project_id = ?
      ORDER BY v.path, v.version_number DESC
    `,
    id
  )
  const versions = versionRows.rows
  project.reviewCommentsReady = draftRows.available && versionRows.available
  project._reviewCommentColumns = {
    tasks: taskRows.available,
    change_drafts: draftRows.available,
    file_versions: versionRows.available,
  }
  const versionsByPath = new Map()
  for (const { path, ...version } of versions) {
    if (!versionsByPath.has(path)) versionsByPath.set(path, [])
    versionsByPath.get(path).push(readComments(version))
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
  await loadNotificationAudit(connection, project)
  return project
}

// List key columns first so writes can match existing rows.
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
    columns: ['id', 'title', 'description', 'status', 'assignee_id', 'task_comments'],
    rows: project =>
      project.tasks.map(task => [
        task.id,
        task.title,
        task.description || '',
        task.status,
        task.assigneeId || null,
        writeTaskDetails(task),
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
      'review_comments',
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
          version.comments?.length ? JSON.stringify(version.comments) : null,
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
      'review_comments',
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
        writeDraftReview(draft),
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
  for (const table of tables) {
    const { name, keys } = table
    const commentIndex = table.columns.findIndex(column => ['review_comments', 'task_comments'].includes(column))
    const missingComments = commentIndex >= 0 && project._reviewCommentColumns?.[name] === false
    if (missingComments && table.rows(project).some(row => row[commentIndex] != null))
      fail(503, 'Review comments need a workspace database update before they can be saved.')
    const columns = table.columns.filter((_column, index) => !missingComments || index !== commentIndex)
    const rows = value => table.rows(value).map(row =>
      missingComments ? row.filter((_value, index) => index !== commentIndex) : row
    )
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
