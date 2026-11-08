import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadProject, saveProjectRows } from '../src/db/workspace.js'
import { addReviewComment, publicProject } from '../src/services/projects.js'

const metadata = { id: '1', name: 'Existing project', description: '', revision: 1, next_task_number: 1 }
const author = { id: 'author', name: 'Author' }

function connectionFor(missing = ['change_drafts', 'file_versions']) {
  const statements = []
  return {
    statements,
    async execute(sql, values) {
      statements.push({ sql, values })
      const table = /FROM (change_drafts|file_versions)/.exec(sql)?.[1]
      if (table && /review_comments AS comments/.test(sql) && missing.includes(table)) {
        throw Object.assign(new Error('Unknown column'), {
          code: 'ER_BAD_FIELD_ERROR', sqlMessage: "Unknown column 'review_comments' in 'field list'",
        })
      }
      if (sql.includes('FROM project_members')) return [[{ ...author, role: 'Owner' }]]
      if (sql.includes('FROM files')) return [[{ path: 'main.py' }]]
      if (table === 'change_drafts') return [[{ id: 'draft-1', path: 'main.py', base: 1, content: 'print(2)', authorId: 'author' }]]
      if (table === 'file_versions') return [[{ path: 'main.py', number: 1, content: 'print(1)', author: 'Author', authorId: 'author', date: 'now' }]]
      return [[]]
    },
  }
}

test('projects without migration 009 remain readable and editable without referencing missing columns', async () => {
  const connection = connectionFor()
  const project = await loadProject(connection, metadata)
  assert.equal(project.name, 'Existing project')
  assert.equal(project.files[0].versions[0].content, 'print(1)')
  assert.equal(project.drafts[0].content, 'print(2)')
  assert.equal(project.reviewCommentsReady, false)
  assert.equal(connection.statements.filter(entry => entry.sql.includes('NULL AS comments')).length, 2)
  const visible = publicProject(project, author)
  assert.equal(visible.reviewCommentsReady, false)
  assert.equal(Object.hasOwn(visible, '_reviewCommentColumns'), false)
  const before = structuredClone(project)
  project.drafts[0].note = 'Explain this update'
  project.files[0].versions.unshift({ number: 2, content: 'print(3)', author: 'Author', authorId: 'author', date: 'later', comments: [] })
  const start = connection.statements.length
  await saveProjectRows(connection, project, before)
  const writes = connection.statements.slice(start)
  assert(writes.some(entry => entry.sql.startsWith('INSERT INTO file_versions')))
  assert(writes.some(entry => entry.sql.startsWith('UPDATE change_drafts')))
  assert(writes.every(entry => !entry.sql.includes('review_comments')))
  assert.throws(() => addReviewComment(project, author, project.drafts[0], { content: 'Feedback' }),
    error => error.status === 503 && /workspace database update/.test(error.publicMessage))
})

test('a partially applied comments migration omits only the missing column and never drops comments', async () => {
  const connection = connectionFor(['change_drafts'])
  const project = await loadProject(connection, metadata)
  assert.equal(project._reviewCommentColumns.file_versions, true)
  assert.equal(project._reviewCommentColumns.change_drafts, false)
  const before = structuredClone(project)
  project.files[0].versions[0].comments = [{ id: 'c1', content: 'Keep this comment' }]
  const start = connection.statements.length
  await saveProjectRows(connection, project, before)
  assert(connection.statements.slice(start).some(entry => entry.sql.includes('review_comments = ?')))
  project.drafts[0].comments = [{ id: 'c2', content: 'Must not be silently discarded' }]
  await assert.rejects(saveProjectRows(connection, project, before), error => error.status === 503)
})

test('unrelated schema errors remain visible instead of being mistaken for an optional comments field', async () => {
  const error = Object.assign(new Error("Unknown column 'submission_id'"), { code: 'ER_BAD_FIELD_ERROR' })
  const connection = connectionFor()
  const execute = connection.execute.bind(connection)
  connection.execute = (sql, values) => {
    if (sql.includes('FROM change_drafts')) throw error
    return execute(sql, values)
  }
  await assert.rejects(loadProject(connection, metadata), value => value === error)
})

test('missing task discussion fields never block project lists or task updates', async () => {
  const connection = connectionFor([])
  const execute = connection.execute.bind(connection)
  connection.execute = async (sql, values) => {
    if (sql.includes('FROM tasks')) {
      if (sql.includes('task_comments AS comments')) throw Object.assign(new Error("Unknown column 't.task_comments'"), { code: 'ER_BAD_FIELD_ERROR' })
      return [[{ id: 'SP-01', title: 'Existing task', status: 'To do', assigneeId: 'author' }]]
    }
    return execute(sql, values)
  }
  const project = await loadProject(connection, metadata, true)
  assert.equal(project.tasks[0].title, 'Existing task')
  assert.equal(project.taskCommentsReady, false)
  const before = structuredClone(project)
  project.tasks[0].status = 'Done'
  const start = connection.statements.length
  await saveProjectRows(connection, project, before)
  const writes = connection.statements.slice(start)
  assert(writes.some(entry => entry.sql.startsWith('UPDATE tasks')))
  assert(writes.every(entry => !entry.sql.includes('task_comments')))
})
