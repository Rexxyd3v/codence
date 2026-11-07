import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApp } from '../src/app.js'
import { createProject } from '../src/services/projects.js'

test('existing-file task links preserve versions, enforce access, and clean up deleted records', async t => {
  const identity = id => ({ id, name: id, email: id + '@example.com' })
  let project = createProject({ name: 'Task links' }, identity('owner'))
  project.id = '1'
  project.members.push(
    { ...identity('editor'), role: 'Editor', permissions: ['tasks.updateAssigned'] },
    { ...identity('viewer'), role: 'Viewer' }
  )
  project.tasks = [
    { id: 'SP-01', title: 'Assigned task', status: 'To do', assigneeId: 'editor' },
    { id: 'SP-02', title: 'Other task', status: 'To do', assigneeId: 'owner' },
  ]
  project.nextTaskNumber = 3
  project.files = ['src/app.js', 'src/helper.js', 'README.md'].map(path => ({
    path,
    name: path.split('/').at(-1),
    versions: [
      {
        number: 1,
        content: 'original code',
        author: 'owner',
        authorId: 'owner',
        date: 'Today',
        taskId: '',
      },
    ],
  }))
  const filesBefore = structuredClone(project.files)
  const store = {
    async get() {
      return structuredClone(project)
    },
    async change(id, update) {
      assert.equal(id, project.id)
      const next = structuredClone(project)
      const result = update(next)
      next.revision++
      project = next
      return { project: structuredClone(next), result }
    },
  }
  const app = createApp({ store, verifyToken: async token => identity(token) })
  const server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener))
  })
  t.after(() => new Promise(resolve => server.close(resolve)))
  const base = 'http://127.0.0.1:' + server.address().port + '/api/projects/' + project.id
  async function request(user, path, method, body, status = 200) {
    const response = await fetch(base + path, {
      method,
      headers: { Authorization: 'Bearer ' + user, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const result = await response.json()
    assert.equal(response.status, status, JSON.stringify(result))
    return result
  }
  const endpoint = '/tasks/SP-01/files'
  await request('owner', endpoint, 'POST', { paths: ['src/app.js', 'src/helper.js'] })
  assert.deepEqual(project.files, filesBefore)
  assert.equal(project.taskFileLinks.length, 2)
  assert.equal(project.auditEvents.at(-1).action, 'tasks.linkFiles')
  await request('owner', endpoint, 'POST', { paths: ['src/app.js', 'src/app.js'] })
  assert.equal(project.taskFileLinks.length, 2)
  await request('editor', endpoint, 'POST', { paths: ['README.md'] })
  assert.equal(project.taskFileLinks.length, 3)
  await request('editor', '/tasks/SP-02/files', 'POST', { paths: ['README.md'] }, 403)
  await request('viewer', endpoint, 'POST', { paths: ['README.md'] }, 403)
  await request('stranger', endpoint, 'POST', { paths: ['README.md'] }, 404)
  await request('owner', endpoint, 'POST', { paths: ['missing.js'] }, 400)
  await request('owner', endpoint, 'POST', { paths: ['../outside.js'] }, 400)
  await request('owner', endpoint, 'POST', { paths: [] }, 400)
  await request('owner', endpoint, 'POST', { paths: 'src/app.js' }, 400)
  await request('owner', '/tasks/unknown/files', 'POST', { paths: ['src/app.js'] }, 404)
  assert.deepEqual(project.files, filesBefore)
  await request('owner', '/tasks/SP-02/files', 'POST', { paths: ['src/app.js'] })
  assert.equal(project.taskFileLinks.filter(link => link.path === 'src/app.js').length, 2)
  const created = await request('owner', '/tasks', 'POST', {
    title: 'Task and files in one save', description: '', status: 'To do', assigneeId: 'owner',
    linkedPaths: ['src/app.js'],
    upload: { path: 'task-output.js', base: null, content: 'new task output' },
  })
  assert.equal(created.taskId, 'SP-03')
  assert(project.tasks.some(task => task.id === 'SP-03'))
  assert.equal(project.taskFileLinks.filter(link => link.taskId === 'SP-03').length, 2)
  assert.equal(project.files.find(file => file.path === 'task-output.js').versions[0].number, 1)
  assert.deepEqual(project.files.find(file => file.path === 'src/app.js').versions, filesBefore[0].versions)
  const count = project.tasks.length
  await request('owner', '/tasks', 'POST', {
    title: 'Invalid files', description: '', status: 'To do', linkedPaths: ['missing.js'],
    upload: { path: 'not-saved.js', base: null, content: 'must not save' },
  }, 400)
  assert.equal(project.tasks.length, count)
  assert(!project.files.some(file => file.path === 'not-saved.js'))
  project.members.find(member => member.id === 'editor').permissions = ['tasks.manage', 'files.draft']
  const submitted = await request('editor', '/tasks', 'POST', {
    title: 'Task with reviewed upload', description: '', status: 'To do', assigneeId: 'editor',
    upload: { path: 'review-required.js', base: null, content: 'review this code' },
  })
  assert.equal(submitted.submittedUpload, true)
  assert(!project.files.some(file => file.path === 'review-required.js'))
  assert(project.drafts.some(draft => draft.taskId === submitted.taskId && draft.submissionId))
  project.members.find(member => member.id === 'editor').permissions = ['tasks.manage']
  const beforeDenied = project.tasks.length
  await request('editor', '/tasks', 'POST', {
    title: 'No upload access', description: '', status: 'To do',
    upload: { path: 'denied.js', base: null, content: 'no' },
  }, 403)
  assert.equal(project.tasks.length, beforeDenied)
  await request('owner', '/publish', 'POST', {
    path: 'src/app.js',
    base: 1,
    content: 'changed code',
    taskId: 'SP-02',
  })
  assert.equal(project.files[0].versions.length, 2)
  assert.equal(project.files[0].versions[1].content, 'original code')
  assert.equal(project.taskFileLinks.filter(link => link.path === 'src/app.js').length, 3)
  await request('owner', '/files?path=README.md&base=1', 'DELETE')
  assert(!project.taskFileLinks.some(link => link.path === 'README.md'))
  await request('owner', '/tasks/SP-02', 'DELETE')
  assert(!project.taskFileLinks.some(link => link.taskId === 'SP-02'))
  assert(project.files.some(file => file.path === 'src/app.js'))
  await request('owner', '/folders?path=src&revision=' + project.revision, 'DELETE')
  assert(!project.taskFileLinks.some(link => link.path.startsWith('src/')))
  assert(project.taskFileLinks.some(link => link.path === 'task-output.js'))
})
