import { randomInt } from 'node:crypto'
import { database } from './connection.js'
import { fail } from '../services/validation.js'
import { decryptAiKey, encryptAiKey } from '../services/aiKeys.js'
import {
  deleteProjectRows,
  inTransaction,
  loadProject,
  loadNotificationAudit,
  projectColumns,
  saveAuditEvents,
  saveProjectRows,
} from './workspace.js'
import { recordNotificationEvents } from '../services/notifications.js'
import { firebaseAdmin } from '../config/firebase.js'
import { deleteAccount, withAccountLock } from './accountDeletion.js'
import {
  AUDIT_CONTRIBUTION_ACTIONS,
  dateRangeForYear,
  primaryLanguageForPaths,
  summarizeContributions,
} from '../services/contributions.js'

function projectKey(value) {
  const text = String(value)
  const numeric = /^[1-9]\d{0,9}$/.test(text) && Number(text) <= 4_294_967_295
  return { column: numeric ? 'id' : 'legacy_id', value: numeric ? Number(text) : text }
}

let visibilityColumnReady = false
async function hasVisibilityColumn(pool = database()) {
  if (visibilityColumnReady) return true
  try {
    const [cols] = await pool.query("SHOW COLUMNS FROM projects LIKE 'visibility'")
    if (cols.length > 0) {
      visibilityColumnReady = true
      return true
    }
  } catch {
    return false
  }
  return false
}

async function projectDatabaseReady() {
  try {
    const [[state]] = await database().query(`
      SELECT IS_FREE_LOCK(CONCAT('codence:', LEFT(SHA2(DATABASE(), 256), 40))) AS available,
        (SELECT stage FROM codence_migrations WHERE name = '007_numeric_project_ids') AS stage
    `)
    if (!state.available || state.stage !== 'complete')
      fail(503, 'The database is being updated. Try again in a moment.')
  } catch (error) {
    if (error.code === 'ER_NO_SUCH_TABLE')
      fail(503, 'Run npm run db:migrate to finish the database update.')
    throw error
  }
}

let presenceTableReady = false
async function ensurePresenceTable(pool = database()) {
  if (presenceTableReady) return true
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS user_presence (
        user_id VARCHAR(128) COLLATE utf8mb4_bin PRIMARY KEY,
        last_seen BIGINT UNSIGNED NOT NULL,
        INDEX idx_last_seen (last_seen)
      ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci
    `)
    presenceTableReady = true
    return true
  } catch {
    return false
  }
}

export const store = {
  async allowAuthAttempt(key, windowSeconds, max) {
    const pool = database()
    const expiresAt = Math.floor(Date.now() / 1000 / windowSeconds) * windowSeconds + windowSeconds
    try {
      const allowed = await inTransaction(pool, async connection => {
        await connection.execute(`
          INSERT INTO auth_rate_limits (rate_key, expires_at, hits) VALUES (?, ?, 1)
          ON DUPLICATE KEY UPDATE hits = LEAST(hits + 1, ?)
        `, [key, expiresAt, max + 1])
        const [[row]] = await connection.execute(
          'SELECT hits FROM auth_rate_limits WHERE rate_key = ? AND expires_at = ?', [key, expiresAt]
        )
        return row.hits <= max
      })
      if (randomInt(50) === 0) {
        await pool.execute('DELETE FROM auth_rate_limits WHERE expires_at < ? ORDER BY expires_at LIMIT 500', [Math.floor(Date.now() / 1000) - 60])
          .catch(() => console.error('Could not clear expired authentication rate limits.'))
      }
      return allowed
    } catch (error) {
      if (error.code === 'ER_NO_SUCH_TABLE') fail(503, 'Sign-in is temporarily unavailable.')
      throw error
    }
  },
  async user(id) {
    const [rows] = await database().execute(
      `
        SELECT
          u.id,
          u.email,
          u.name,
          u.username,
          u.photo_url AS photoURL,
          COALESCE(a.provider, 'gemini') AS provider
        FROM users u
        LEFT JOIN ai_settings a ON a.user_id = u.id
        WHERE u.id = ?
      `,
      [id]
    )
    return rows[0]
  },
  async byEmail(email) {
    const [rows] = await database().execute(
      'SELECT id, email, name, username, photo_url AS photoURL FROM users WHERE email = ? LIMIT 1', [email]
    )
    return rows[0]
  },
  async searchInviteUsers(projectId, prefix, usernameOnly) {
    const pattern = prefix.replace(/[!%_]/g, character => '!' + character) + '%'
    const [rows] = await database().execute(`
      SELECT u.id, u.name, u.username, u.email, u.photo_url AS photoURL
      FROM users u
      WHERE (u.username LIKE ? ESCAPE '!' OR (? = 0 AND (u.email LIKE ? ESCAPE '!' OR u.name LIKE ? ESCAPE '!')))
        AND NOT EXISTS (
          SELECT 1 FROM project_members m WHERE m.project_id = ? AND m.user_id = u.id
        )
      ORDER BY u.name, u.email, u.id
      LIMIT 6
    `, [pattern, Number(usernameOnly), pattern, pattern, projectId])
    return rows
  },
  async byUsername(username) {
    const [rows] = await database().execute('SELECT id, email FROM users WHERE username = ?', [
      username,
    ])
    return rows[0]
  },
  async register(user) {
    await database().execute('INSERT INTO users (id, email, name, username) VALUES (?, ?, ?, ?)', [
      user.id,
      user.email,
      user.name,
      user.username,
    ])
  },
  async deleteAccount(id, removeSignIn) {
    await projectDatabaseReady()
    await deleteAccount(database(), id, removeSignIn)
  },
  async syncUser(identity) {
    const photo = identity.photoURL || null
    await withAccountLock(database(), identity.id, async connection => {
      const [[existing]] = await connection.execute('SELECT id FROM users WHERE id = ?', [identity.id])
      if (!existing) {
        try {
          const account = await firebaseAdmin().getUser(identity.id)
          if (account.disabled) fail(401, 'Sign in again to access your account.')
        } catch (error) {
          if (error.code === 'auth/user-not-found') fail(401, 'Sign in again to access your account.')
          throw error
        }
      }
      await connection.execute(
        `
          INSERT INTO users (id, email, name, photo_url)
          VALUES (?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            email = ?,
            photo_url = CASE
              WHEN photo_url LIKE 'data:image/%' THEN photo_url
              ELSE COALESCE(?, photo_url)
            END
        `,
        [identity.id, identity.email, identity.name, photo, identity.email, photo]
      )
    })
    return this.user(identity.id)
  },
  async updateProfile(id, changes) {
    await inTransaction(database(), async connection => {
      if (changes.username !== undefined) {
        await connection.execute('UPDATE users SET username = ? WHERE id = ?', [changes.username, id])
      }
      if (changes.displayName !== undefined) {
        await connection.execute('UPDATE users SET name = ? WHERE id = ?', [changes.displayName, id])
        await connection.execute(
          'UPDATE projects SET revision = revision + 1, updated_at = updated_at WHERE id IN (SELECT project_id FROM project_members WHERE user_id = ?)',
          [id]
        )
      }
    })
    return this.user(id)
  },
  async updateProfilePhoto(id, photoURL) {
    if (photoURL?.startsWith('data:image/')) {
      const [[column]] = await database().query("SELECT CHARACTER_MAXIMUM_LENGTH AS capacity FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'photo_url'")
      if (!column || Number(column.capacity) < photoURL.length)
        fail(503, 'Profile photo uploads need a workspace database update.')
    }
    await inTransaction(database(), async connection => {
      await connection.execute(
        'UPDATE projects SET revision = revision + 1, updated_at = updated_at WHERE id IN (SELECT project_id FROM project_members WHERE user_id = ?)', [id]
      )
      await connection.execute('UPDATE users SET photo_url = ? WHERE id = ?', [photoURL, id])
    })
    return this.user(id)
  },
  async setProvider(id, provider) {
    await database().execute(
      `
        INSERT INTO ai_settings (user_id, provider)
        VALUES (?, ?)
        ON DUPLICATE KEY UPDATE provider = ?
      `,
      [id, provider, provider]
    )
  },
  async aiCredentials(id) {
    const [rows] = await database().execute(
      'SELECT provider, model FROM ai_credentials WHERE user_id = ?',
      [id]
    )
    return rows
  },
  async aiCredential(id, provider) {
    const [[row]] = await database().execute(
      'SELECT encrypted_key, model FROM ai_credentials WHERE user_id = ? AND provider = ?',
      [id, provider]
    )
    return row ? { apiKey: decryptAiKey(row.encrypted_key, id, provider), model: row.model } : null
  },
  async saveAiCredential(id, provider, apiKey, model) {
    const encrypted = encryptAiKey(apiKey, id, provider)
    await inTransaction(database(), async connection => {
      await connection.execute(
        'INSERT INTO ai_credentials (user_id, provider, encrypted_key, model) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE encrypted_key = ?, model = ?',
        [id, provider, encrypted, model, encrypted, model]
      )
      await connection.execute(
        'INSERT INTO ai_settings (user_id, provider) VALUES (?, ?) ON DUPLICATE KEY UPDATE provider = ?',
        [id, provider, provider]
      )
    })
  },
  async removeAiCredential(id, provider) {
    await inTransaction(database(), async connection => {
      await connection.execute('DELETE FROM ai_credentials WHERE user_id = ? AND provider = ?', [
        id,
        provider,
      ])
      await connection.execute(
        "UPDATE ai_settings SET provider = 'gemini' WHERE user_id = ? AND provider = ?",
        [id, provider]
      )
    })
  },
  async list(id) {
    await projectDatabaseReady()
    const hasVis = await hasVisibilityColumn()
    const visSelect = hasVis ? ', p.visibility' : ''
    return inTransaction(database(), async connection => {
      const [rows] = await connection.execute(
        `
          SELECT p.id, p.legacy_id, p.name, p.description, p.revision, p.next_task_number${visSelect}
          FROM projects p
          JOIN project_members m ON m.project_id = p.id
          WHERE m.user_id = ?
          ORDER BY p.updated_at DESC
        `,
        [id]
      )
      const projects = []
      for (const row of rows) projects.push(await loadProject(connection, row, true))
      return projects
    })
  },
  async get(id) {
    await projectDatabaseReady()
    const hasVis = await hasVisibilityColumn()
    const visSelect = hasVis ? ', visibility' : ''
    const key = projectKey(id)
    return inTransaction(database(), async connection => {
      const [rows] = await connection.execute(
        `SELECT ${projectColumns}${visSelect} FROM projects WHERE ${key.column} = ?`,
        [key.value]
      )
      return rows[0] && loadProject(connection, rows[0])
    })
  },
  async revision(id, userId) {
    await projectDatabaseReady()
    const hasVis = await hasVisibilityColumn()
    const key = projectKey(id)
    const [rows] = await database().execute(
      `
        SELECT p.revision
        FROM projects p
        LEFT JOIN project_members m ON m.project_id = p.id AND m.user_id = ?
        WHERE p.${key.column} = ? AND (m.user_id IS NOT NULL${hasVis ? " OR p.visibility = 'public'" : ''})
      `,
      [userId, key.value]
    )
    return rows[0]?.revision
  },
  async create(project) {
    await projectDatabaseReady()
    const hasVis = await hasVisibilityColumn()
    const visibility = project.visibility === 'public' ? 'public' : 'private'
    const id = await inTransaction(database(), async connection => {
      const [result] = hasVis
        ? await connection.execute(
            'INSERT INTO projects (name, description, visibility) VALUES (?, ?, ?)',
            [project.name, project.description, visibility]
          )
        : await connection.execute(
            'INSERT INTO projects (name, description) VALUES (?, ?)',
            [project.name, project.description]
          )
      const id = String(result.insertId)
      await saveProjectRows(connection, { ...project, id })
      return id
    })
    project.id = id
  },
  async change(id, operation, identity) {
    await projectDatabaseReady()
    const hasVis = await hasVisibilityColumn()
    const visSelect = hasVis ? ', visibility' : ''
    const key = projectKey(id)
    return inTransaction(database(), async connection => {
      const [rows] = await connection.execute(
        `SELECT ${projectColumns}${visSelect} FROM projects WHERE ${key.column} = ? FOR UPDATE`,
        [key.value]
      )
      if (!rows.length) fail(404, 'Project not found.')
      const project = await loadProject(connection, rows[0])
      const previous = structuredClone(project)
      const result = operation(project)
      recordNotificationEvents(project, previous, identity)
      await saveAuditEvents(connection, project)
      if (result?.deleteProject) await deleteProjectRows(connection, project.id)
      else {
        project.revision = (project.revision || 0) + 1
        await saveProjectRows(connection, project, previous)
        if (hasVis) {
          const visibility = project.visibility === 'public' ? 'public' : 'private'
          await connection.execute(
            `
              UPDATE projects
              SET name = ?, description = ?, visibility = ?, revision = ?, next_task_number = ?
              WHERE id = ?
            `,
            [project.name, project.description, visibility, project.revision, project.nextTaskNumber, project.id]
          )
        } else {
          await connection.execute(
            `
              UPDATE projects
              SET name = ?, description = ?, revision = ?, next_task_number = ?
              WHERE id = ?
            `,
            [project.name, project.description, project.revision, project.nextTaskNumber, project.id]
          )
        }
        await loadNotificationAudit(connection, project)
      }
      return { project, result }
    })
  },
  async searchUsers(query, limit = 12) {
    const trimmed = String(query || '').trim()
    const usernameOnly = trimmed.startsWith('@')
    const raw = trimmed.replace(/^@/, '')
    if (!raw) return []
    const pool = database()
    const hasVis = await hasVisibilityColumn(pool)
    const escaped = raw.replace(/[!%_]/g, ch => '!' + ch)
    const pattern = `${escaped}%`
    const safeLimit = Math.max(1, Math.min(24, Number.parseInt(limit, 10) || 12))
    const publicCountSql = hasVis
      ? `(SELECT COUNT(*) FROM projects p JOIN project_members pm ON pm.project_id = p.id WHERE pm.user_id = u.id AND p.visibility = 'public')`
      : '0'
    const [rows] = await pool.execute(
      `
        SELECT
          u.id,
          u.name,
          u.username,
          u.photo_url AS photoURL,
          ${publicCountSql} AS publicProjects
        FROM users u
        WHERE u.username LIKE ? ESCAPE '!'
          OR (? = 0 AND u.name LIKE ? ESCAPE '!')
        ORDER BY u.name, u.id
        LIMIT ${safeLimit}
      `,
      [pattern, Number(usernameOnly), pattern]
    )
    return rows.map(row => ({
      id: row.id,
      name: row.name,
      username: row.username || null,
      photoURL: row.photoURL || null,
      publicProjects: Number(row.publicProjects) || 0,
    }))
  },
  async publicProfile(targetUserId, yearParam, viewerId) {
    const pool = database()
    const [userRows] = await pool.execute(
      'SELECT id, name, username, photo_url AS photoURL FROM users WHERE id = ? LIMIT 1',
      [targetUserId]
    )
    if (!userRows.length) fail(404, 'User not found.')
    const target = userRows[0]
    const contrib = await this.contributions(targetUserId, yearParam, { viewerId })
    return {
      user: {
        id: target.id,
        name: target.name,
        username: target.username || null,
        photoURL: target.photoURL || null,
      },
      isSelf: viewerId === targetUserId,
      ...contrib,
    }
  },
  async contributions(userId, yearParam, { viewerId } = {}) {
    await projectDatabaseReady()
    const range = dateRangeForYear(yearParam)
    const placeholders = AUDIT_CONTRIBUTION_ACTIONS.map(() => '?').join(', ')
    const pool = database()
    const hasVis = await hasVisibilityColumn(pool)
    const isSelf = !viewerId || viewerId === userId
    const visibilityFilter = isSelf
      ? ''
      : hasVis
        ? ` AND (p.visibility = 'public' OR EXISTS (SELECT 1 FROM project_members vpm WHERE vpm.project_id = p.id AND vpm.user_id = ?))`
        : ` AND EXISTS (SELECT 1 FROM project_members vpm WHERE vpm.project_id = p.id AND vpm.user_id = ?)`
    const visArgs = isSelf ? [] : [viewerId]
    const visSelect = hasVis ? ', p.visibility' : ''
    const canSeeExpr = isSelf
      ? '1'
      : hasVis
        ? `(p.visibility = 'public' OR EXISTS (SELECT 1 FROM project_members vpm WHERE vpm.project_id = p.id AND vpm.user_id = ?))`
        : `EXISTS (SELECT 1 FROM project_members vpm WHERE vpm.project_id = p.id AND vpm.user_id = ?)`

    const [versionRows] = await pool.execute(
      `
        SELECT
          CONCAT('fv:', fv.project_id, ':', fv.path, ':', fv.version_number) AS id,
          fv.project_id AS projectId,
          p.name AS projectName,
          'files.publish' AS action,
          fv.path AS target,
          JSON_OBJECT('version', fv.version_number, 'note', fv.note) AS details,
          LEFT(fv.published_at, 10) AS date,
          fv.published_at AS timestamp,
          ${canSeeExpr} AS isVisible
        FROM file_versions fv
        JOIN projects p ON p.id = fv.project_id
        JOIN project_members pm ON pm.project_id = fv.project_id AND pm.user_id = ?
        WHERE fv.author_id = ?
          AND LEFT(fv.published_at, 10) >= ?
          AND LEFT(fv.published_at, 10) <= ?
        ORDER BY fv.published_at DESC
        LIMIT 2000
      `,
      [...visArgs, userId, userId, range.startDate, range.endDate]
    )

    const [auditRows] = await pool.execute(
      `
        SELECT
          CONCAT('au:', a.id) AS id,
          a.project_id AS projectId,
          COALESCE(p.name, 'Deleted project') AS projectName,
          a.action,
          a.target,
          a.details,
          DATE_FORMAT(a.created_at, '%Y-%m-%d') AS date,
          DATE_FORMAT(a.created_at, '%Y-%m-%dT%H:%i:%s.000Z') AS timestamp,
          ${canSeeExpr} AS isVisible
        FROM project_audit a
        JOIN projects p ON p.id = a.project_id
        WHERE a.actor_id = ?
          AND a.action IN (${placeholders})
          AND a.created_at >= ?
          AND a.created_at <= ?
        ORDER BY a.created_at DESC
        LIMIT 2000
      `,
      [...visArgs, userId, ...AUDIT_CONTRIBUTION_ACTIONS, range.startSql, range.endSql]
    )

    const combinedRows = [...versionRows, ...auditRows]
      .map(row => (row.isVisible ? row : {
        ...row,
        projectId: null,
        projectName: 'Private project',
        target: '',
        details: null,
      }))
      .sort((a, b) =>
        String(b.timestamp || '').localeCompare(String(a.timestamp || ''))
      )

    const [auditYearRows] = await pool.execute(
      `
        SELECT DISTINCT YEAR(a.created_at) AS year
        FROM project_audit a
        WHERE a.actor_id = ?
          AND a.action IN (${placeholders})
      `,
      [userId, ...AUDIT_CONTRIBUTION_ACTIONS]
    )

    const [versionYearRows] = await pool.execute(
      `
        SELECT DISTINCT CAST(LEFT(fv.published_at, 4) AS UNSIGNED) AS year
        FROM file_versions fv
        JOIN project_members pm ON pm.project_id = fv.project_id AND pm.user_id = ?
        WHERE fv.author_id = ?
      `,
      [userId, userId]
    )

    const yearsSet = new Set([range.currentYear])
    for (const row of [...auditYearRows, ...versionYearRows]) {
      const y = Number(row.year)
      if (Number.isInteger(y) && y >= 2000 && y <= 2100) yearsSet.add(y)
    }
    const years = [...yearsSet].sort((a, b) => b - a)

    const [projectRows] = await pool.execute(
      `
        SELECT
          p.id,
          p.name,
          p.description,
          pm.role${visSelect},
          (SELECT COUNT(*) FROM files f WHERE f.project_id = p.id) AS fileCount,
          (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id) AS taskCount
        FROM projects p
        JOIN project_members pm ON pm.project_id = p.id
        WHERE pm.user_id = ?${visibilityFilter}
        ORDER BY p.updated_at DESC
        LIMIT 6
      `,
      [userId, ...visArgs]
    )

    const filesByProject = new Map()
    if (projectRows.length) {
      const projectIds = projectRows.map(row => row.id)
      const idPlaceholders = projectIds.map(() => '?').join(', ')
      const [fileRows] = await pool.execute(
        `SELECT project_id AS projectId, path FROM files WHERE project_id IN (${idPlaceholders})`,
        projectIds
      )
      for (const file of fileRows) {
        const key = String(file.projectId)
        if (!filesByProject.has(key)) filesByProject.set(key, [])
        filesByProject.get(key).push(file.path)
      }
    }

    const projects = projectRows.map(row => ({
      id: String(row.id),
      name: row.name,
      description: row.description,
      role: row.role,
      visibility: row.visibility === 'public' ? 'public' : 'private',
      fileCount: Number(row.fileCount) || 0,
      taskCount: Number(row.taskCount) || 0,
      language: primaryLanguageForPaths(filesByProject.get(String(row.id)) || []),
    }))

    const summary = summarizeContributions(combinedRows, range)

    return {
      mode: range.mode,
      year: range.year,
      startDate: range.startDate,
      endDate: range.endDate,
      years,
      projects,
      ...summary,
    }
  },
  async touchUserPresence(projectId, userId, now, since) {
    const pool = database()
    if (!(await ensurePresenceTable(pool))) return null
    await pool.execute(
      `INSERT INTO user_presence (user_id, last_seen) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE last_seen = VALUES(last_seen)`,
      [userId, now]
    )
    return store.onlineProjectMembers(projectId, since)
  },
  async onlineProjectMembers(projectId, since) {
    const pool = database()
    if (!(await ensurePresenceTable(pool))) return null
    const key = projectKey(projectId)
    const [rows] = await pool.execute(
      `
        SELECT pm.user_id AS userId
        FROM projects p
        JOIN project_members pm ON pm.project_id = p.id
        JOIN user_presence up ON up.user_id = pm.user_id
        WHERE p.${key.column} = ? AND up.last_seen >= ?
      `,
      [key.value, since]
    )
    return rows.map(row => row.userId)
  },
  async clearUserPresence(userId) {
    const pool = database()
    if (!(await ensurePresenceTable(pool))) return false
    await pool.execute('DELETE FROM user_presence WHERE user_id = ?', [userId])
    return true
  },
}
