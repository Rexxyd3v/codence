import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApp } from '../src/app.js'
import { createProject } from '../src/services/projects.js'

test('task discussions work without linked files and restrict posting to assignees and reviewers', async t => {
  const identity = id => ({ id, name: id, email: id + '@example.com' })
  let project = {
    ...createProject({ name: 'Task discussion' }, identity('owner')), id: '1',
    members: [
      { ...identity('owner'), role: 'Owner' },
      { ...identity('assignee'), role: 'Editor', permissions: ['tasks.updateAssigned'] },
      { ...identity('reviewer'), role: 'Editor', permissions: ['files.publish'] },
      { ...identity('other'), role: 'Editor', permissions: ['tasks.updateAssigned', 'files.draft'] },
      { ...identity('viewer'), role: 'Viewer' },
    ],
    tasks: [{ id: 'SP-01', title: 'Enhancement', description: '', status: 'To do', assigneeId: 'assignee' }],
  }
  const store = {
    get: async () => structuredClone(project),
    change: async (_id, operation) => {
      const fresh = structuredClone(project)
      const result = operation(fresh)
      project = fresh
      return { project: structuredClone(project), result }
    },
  }
  const server = await new Promise(resolve => {
    const listener = createApp({ store, verifyToken: async id => identity(id) })
      .listen(0, '127.0.0.1', () => resolve(listener))
  })
  t.after(() => new Promise(resolve => server.close(resolve)))
  async function request(user, path, body, status = 200, method = 'POST') {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/projects/1${path}`, {
      method, headers: { Authorization: 'Bearer ' + user, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const data = await response.json()
    assert.equal(response.status, status, JSON.stringify(data))
    return data
  }
  const path = '/tasks/SP-01/comments'
  await request('assignee', path, { content: 'I changed the layout to improve readability.', authorId: 'owner' })
  await request('reviewer', path, { content: 'Please check mobile spacing too.' })
  await request('owner', path, { content: 'Thanks for explaining the change.' })
  assert.equal(project.files.length, 0)
  assert.equal(project.tasks[0].comments.length, 3)
  assert.equal(project.tasks[0].comments[0].authorId, 'assignee')
  await request('other', path, { content: 'Not assigned' }, 403)
  await request('viewer', path, { content: 'Read only' }, 403)
  await request('stranger', path, { content: 'No membership' }, 404)
  await request('assignee', path, { content: '' }, 400)
  await request('assignee', path, { content: 'x'.repeat(2001) }, 400)
  await request('owner', '/tasks/SP-01', {
    title: 'Updated enhancement', status: 'In progress', assigneeId: 'assignee', comments: [],
  }, 200, 'PATCH')
  assert.equal(project.tasks[0].comments.length, 3)
  await request('assignee', '/tasks/SP-01', { status: 'For review' }, 200, 'PATCH')
  assert.equal(project.tasks[0].comments.length, 3)
  project.taskCommentsReady = false
  await request('assignee', path, { content: 'Pending migration' }, 503)
})
