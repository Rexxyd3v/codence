import { createHash } from 'node:crypto'
import { fail } from '../services/validation.js'

export async function withAccountLock(pool, id, work) {
  const key = 'codence:user:' + createHash('sha256').update(id).digest('hex').slice(0, 48)
  const connection = await pool.getConnection()
  try {
    const [[lock]] = await connection.execute('SELECT GET_LOCK(?, 10) AS acquired', [key])
    if (!lock.acquired) fail(503, 'Your account is busy. Try again in a moment.')
    try {
      return await work(connection)
    } finally {
      try {
        const [[result]] = await connection.execute('SELECT RELEASE_LOCK(?) AS released', [key])
        if (!result.released) connection.destroy()
      } catch {
        connection.destroy()
      }
    }
  } finally {
    connection.release()
  }
}

export async function deleteAccountRecords(connection, id) {
  // Lock the user before checking project ownership so new memberships cannot be added mid-delete.
  const [[account]] = await connection.execute('SELECT id FROM users WHERE id = ? FOR UPDATE', [id])
  if (!account) return
  const [projects] = await connection.execute(
    `SELECT p.id, p.name FROM projects p
     JOIN project_members m ON m.project_id = p.id
     WHERE m.user_id = ? ORDER BY p.id FOR UPDATE`, [id]
  )

  const blocked = []
  for (const project of projects) {
    const [owners] = await connection.execute(
      "SELECT user_id FROM project_members WHERE project_id = ? AND role = 'Owner' FOR UPDATE", [project.id]
    )
    if (owners.length === 1 && owners[0].user_id === id) blocked.push(project.name)
  }
  if (blocked.length)
    fail(409, 'Assign another owner from the Members page of each project before deleting your account.', {
      ownedProjects: blocked,
    })

    
  for (const project of projects) {
    try {
      await connection.execute(
        `UPDATE change_drafts
         SET review_comments = JSON_REMOVE(review_comments, '$.reviewerId')
         WHERE project_id = ? AND JSON_UNQUOTE(JSON_EXTRACT(review_comments, '$.reviewerId')) = ?`,
        [project.id, id]
      )
    } catch (error) {
      if (error.code !== 'ER_BAD_FIELD_ERROR' || !/\breview_comments\b/.test(error.sqlMessage || error.message || ''))
        throw error
    }
    await connection.execute('UPDATE projects SET revision = revision + 1 WHERE id = ?', [project.id])
  }
  // Foreign keys remove memberships, drafts, and personal AI settings, and unassign tasks.
  await connection.execute('DELETE FROM users WHERE id = ?', [id])
}

export async function deleteAccount(pool, id, removeSignIn) {
  await withAccountLock(pool, id, async connection => {
    await connection.beginTransaction()
    try {
      await deleteAccountRecords(connection, id)
      await connection.commit()
    } catch (error) {
      await connection.rollback()
      throw error
    }
    await removeSignIn()
  })
}
