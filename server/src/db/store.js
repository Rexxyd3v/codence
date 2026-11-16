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

function projectKey(value) {
  const text = String(value)
  const numeric = /^[1-9]\d{0,9}$/.test(text) && Number(text) <= 4_294_967_295
  return { column: numeric ? 'id' : 'legacy_id', value: numeric ? Number(text) : text }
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
    return inTransaction(database(), async connection => {
      const [rows] = await connection.execute(
        `
          SELECT p.id, p.legacy_id, p.name, p.description, p.revision, p.next_task_number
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
    const key = projectKey(id)
    return inTransaction(database(), async connection => {
      const [rows] = await connection.execute(
        `SELECT ${projectColumns} FROM projects WHERE ${key.column} = ?`,
        [key.value]
      )
      return rows[0] && loadProject(connection, rows[0])
    })
  },
  async revision(id, userId) {
    await projectDatabaseReady()
    const key = projectKey(id)
    const [rows] = await database().execute(
      `
        SELECT p.revision
        FROM projects p
        JOIN project_members m ON m.project_id = p.id
        WHERE p.${key.column} = ? AND m.user_id = ?
      `,
      [key.value, userId]
    )
    return rows[0]?.revision
  },
  async create(project) {
    await projectDatabaseReady()
    const id = await inTransaction(database(), async connection => {
      const [result] = await connection.execute(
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
    const key = projectKey(id)
    return inTransaction(database(), async connection => {
      const [rows] = await connection.execute(
        `SELECT ${projectColumns} FROM projects WHERE ${key.column} = ? FOR UPDATE`,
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
        await connection.execute(
          `
            UPDATE projects
            SET name = ?, description = ?, revision = ?, next_task_number = ?
            WHERE id = ?
          `,
          [project.name, project.description, project.revision, project.nextTaskNumber, project.id]
        )
        await loadNotificationAudit(connection, project)
      }
      return { project, result }
    })
  },
}
