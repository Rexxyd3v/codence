import { database } from './connection.js'
import { fail } from '../services/validation.js'
import {
  deleteProjectRows,
  inTransaction,
  loadProject,
  projectColumns,
  saveAuditEvents,
  saveProjectRows,
} from './workspace.js'

export const store = {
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
  async syncUser(identity) {
    await database().execute(
      `
        INSERT INTO users (id, email, name, photo_url)
        VALUES (?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          email = ?,
          photo_url = COALESCE(?, photo_url)
      `,
      [
        identity.id,
        identity.email,
        identity.name,
        identity.photoURL || null,
        identity.email,
        identity.photoURL || null,
      ]
    )
    return this.user(identity.id)
  },
  async updateProfile(id, username) {
    await database().execute('UPDATE users SET username = ? WHERE id = ?', [username, id])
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
  async list(id) {
    return inTransaction(database(), async connection => {
      const [rows] = await connection.execute(
        `
          SELECT p.id, p.name, p.description, p.revision, p.next_task_number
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
    return inTransaction(database(), async connection => {
      const [rows] = await connection.execute(
        `SELECT ${projectColumns} FROM projects WHERE id = ?`,
        [id]
      )
      return rows[0] && loadProject(connection, rows[0])
    })
  },
  async revision(id, userId) {
    const [rows] = await database().execute(
      `
        SELECT p.revision
        FROM projects p
        JOIN project_members m ON m.project_id = p.id
        WHERE p.id = ? AND m.user_id = ?
      `,
      [id, userId]
    )
    return rows[0]?.revision
  },
  async create(project) {
    await inTransaction(database(), async connection => {
      await connection.execute('INSERT INTO projects (id, name, description) VALUES (?, ?, ?)', [
        project.id,
        project.name,
        project.description,
      ])
      await saveProjectRows(connection, project)
    })
  },
  async change(id, operation) {
    return inTransaction(database(), async connection => {
      const [rows] = await connection.execute(
        `SELECT ${projectColumns} FROM projects WHERE id = ? FOR UPDATE`,
        [id]
      )
      if (!rows.length) fail(404, 'Project not found.')
      const project = await loadProject(connection, rows[0])
      const previous = structuredClone(project)
      const result = operation(project)
      await saveAuditEvents(connection, project)
      if (result?.deleteProject) await deleteProjectRows(connection, id)
      else {
        project.revision = (project.revision || 0) + 1
        await saveProjectRows(connection, project, previous)
        await connection.execute(
          `
            UPDATE projects
            SET name = ?, description = ?, revision = ?, next_task_number = ?
            WHERE id = ?
          `,
          [project.name, project.description, project.revision, project.nextTaskNumber, id]
        )
      }
      return { project, result }
    })
  },
}
