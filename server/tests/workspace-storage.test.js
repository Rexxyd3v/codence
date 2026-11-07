import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadProject, saveProjectRows } from '../src/db/workspace.js'

const metadata = {
  id: 'project-1',
  name: 'Test project',
  description: '',
  revision: 2,
  next_task_number: 2,
}

test('relational rows reconstruct ordered versions and project membership', async () => {
  const connection = {
    async execute(sql, params) {
      assert.deepEqual(params, [metadata.id])
      if (sql.includes('FROM project_members'))
        return [[{ id: 'alice', name: 'Alice', role: 'Owner' }]]
      if (sql.includes('FROM task_file_links')) return [[{ taskId: 'SP-01', path: 'src/app.js' }]]
      if (sql.includes('FROM files')) return [[{ path: 'src/app.js' }]]
      if (sql.includes('FROM file_versions'))
        return [
          [
            {
              path: 'src/app.js',
              number: 3,
              content: 'new',
              author: 'Alice',
              date: 'now',
              photoURL: 'https://lh3.googleusercontent.com/photo',
            },
            { path: 'src/app.js', number: 2, content: 'old' },
          ],
        ]
      if (sql.includes('FROM project_activity'))
        return [[{ path: 'src/app.js', action: 'published v3', author: 'Alice', date: 'now' }]]
      if (sql.includes('FROM file_path_counters'))
        return [[{ path: 'src/removed.js', next_version: 6 }]]
      return [[]]
    },
  }
  const result = await loadProject(connection, metadata)
  assert.equal(result.members[0].role, 'Owner')
  assert.deepEqual(result.taskFileLinks, [{ taskId: 'SP-01', path: 'src/app.js' }])
  assert.equal(result.nextVersionByPath['src/removed.js'], 6)
  assert.deepEqual(result.files, [
    {
      path: 'src/app.js',
      name: 'app.js',
      versions: [
        {
          number: 3,
          content: 'new',
          author: 'Alice',
          date: 'now',
          photoURL: 'https://lh3.googleusercontent.com/photo',
        },
        { number: 2, content: 'old' },
      ],
    },
  ])
  assert.equal(result.activity[0].photoURL, 'https://lh3.googleusercontent.com/photo')
})

test('writes unlink a task before deleting it and skip unchanged file rows', async () => {
  const previous = {
    id: metadata.id,
    members: [{ id: 'alice', role: 'Owner' }],
    tasks: [{ id: 'SP-01', title: 'Check login', status: 'Done' }],
    taskFileLinks: [{ taskId: 'SP-01', path: 'app.js' }],
    files: [
      {
        path: 'app.js',
        versions: [
          {
            number: 1,
            content: 'console.log(1)',
            author: 'Alice',
            authorId: 'alice',
            date: '2026-11-06T00:00:00.000Z',
            taskId: 'SP-01',
          },
        ],
      },
    ],
    drafts: [],
    invites: [],
    activity: [],
  }
  const updated = structuredClone(previous)
  updated.tasks = []
  updated.taskFileLinks = []
  updated.files[0].versions[0].taskId = ''
  const statements = []
  const connection = {
    async execute(sql, params) {
      statements.push({ sql, params })
    },
  }

  await saveProjectRows(connection, updated, previous)

  assert.equal(statements.length, 3)
  assert.match(statements[0].sql, /^UPDATE file_versions /)
  assert.equal(statements[0].params[4], null)
  assert.deepEqual(statements[1], {
    sql: 'DELETE FROM task_file_links WHERE project_id = ? AND task_id = ? AND path = ?',
    params: [metadata.id, 'SP-01', 'app.js'],
  })
  assert.deepEqual(statements[2], {
    sql: 'DELETE FROM tasks WHERE project_id = ? AND id = ?',
    params: [metadata.id, 'SP-01'],
  })
})
