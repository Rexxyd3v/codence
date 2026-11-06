import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApp } from '../src/app.js'
import { fail } from '../src/services/validation.js'

test('workspace API enforces roles, preserves conflicts, and reviews AI drafts', async t => {
  const projects = new Map()
  const users = new Map()
  const identity = (id, email = id + '@example.com') => ({ id, email, name: id, emailVerified: true })
  const store = {
    async syncUser(account) {
      if (!users.has(account.id)) users.set(account.id, { ...account, provider: 'gemini' })
      return users.get(account.id)
    },
    async list(id) { return Array.from(projects.values()).filter(project => project.members.some(member => member.id === id)) },
    async get(id) { return structuredClone(projects.get(id)) },
    async create(project) { projects.set(project.id, structuredClone(project)) },
    async change(id, update) {
      if (!projects.has(id)) fail(404, 'Project not found.')
      const project = structuredClone(projects.get(id))
      const result = update(project)
      if (result?.deleteProject) projects.delete(id)
      else projects.set(id, project)
      return { project, result }
    },
  }
  const app = createApp({
    store,
    verifyToken: async token => identity(token),
    ask: async (provider, input) => ({ answer: 'Reviewed ' + input.path, content: 'const version = 4;' }),
  })
  const server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener))
  })
  t.after(() => new Promise(resolve => server.close(resolve)))
  const url = 'http://127.0.0.1:' + server.address().port + '/api'

  async function request(user, path, method = 'GET', body, status = 200) {
    const headers = { 'Content-Type': 'application/json' }
    if (user) headers.Authorization = 'Bearer ' + user
    const response = await fetch(url + path, { method, headers, body: JSON.stringify(body) })
    const data = response.status === 204 ? null : await response.json()
    assert.equal(response.status, status, JSON.stringify(data))
    return data
  }

  await request(null, '/projects', 'GET', undefined, 401)
  const project = await request('owner', '/projects', 'POST', { name: 'Student project' }, 201)
  const path = '/projects/' + project.id
  await request('stranger', path, 'GET', undefined, 404)
  assert.deepEqual(await request('stranger', '/projects'), [])

  for (const [person, role] of [['viewer', 'Viewer'], ['editor', 'Editor']]) {
    const { token, project: invited } = await request('owner', path + '/invites', 'POST', { email: person + '@example.com', role })
    assert(!Object.hasOwn(invited.invites[0], 'hash'))
    await request('stranger', path + '/join', 'POST', { token }, 404)
    await request(person, path + '/join', 'POST', { token })
    await request(person, path + '/join', 'POST', { token }, 404)
  }
  await request('viewer', path + '/tasks', 'POST', {}, 403)
  await request('editor', path + '/invites', 'POST', {}, 403)
  const { project: withTask } = await request('editor', path + '/tasks', 'POST', {
    title: 'Review login', status: 'For review', assigneeId: 'editor',
  })
  const taskId = withTask.tasks[0].id
  const file = { path: 'src/login.js', base: null, taskId }
  const publish = (person, body, status) => request(person, path + '/publish', 'POST', { ...file, ...body }, status)
  await publish('owner', { path: '../private.txt', content: 'x' }, 400)
  await publish('owner', { id: 'first', content: 'const version = 1;' })
  const { project: duplicate } = await publish('owner', { id: 'first', content: 'const version = 1;' })
  assert.equal(duplicate.files[0].versions.length, 1)

  const update = await publish('owner', { base: 1, content: 'const version = 2;' })
  assert.equal(update.project.files[0].versions[0].number, 2)
  const conflict = await publish('editor', { base: 1, content: 'const version = 3;' }, 409)
  assert.equal(conflict.project.drafts[0].base, 1)
  assert.equal((await request('viewer', path)).drafts.length, 0)
  assert.equal((await request('owner', path)).drafts.length, 0)
  await publish('editor', { ...conflict.project.drafts[0], base: 2 })
  const { draftId, project: proposed } = await request('editor', '/ai' + path + '/ask', 'POST', { path: file.path, prompt: 'Improve the code.' })
  assert.equal(proposed.files[0].versions[0].number, 3)
  const draft = proposed.drafts.find(entry => entry.id === draftId)
  assert.equal(draft.note, 'AI-assisted edit')
  await publish('editor', draft)
  const restored = await request('owner', path + '/restore', 'POST', { path: file.path, version: 1, base: 4 })
  assert.equal(restored.project.files[0].versions[0].number, 5)
  assert.equal(restored.project.files[0].versions[0].content, 'const version = 1;')
  assert.equal(restored.project.files[0].versions[0].taskId, taskId)

  await request('owner', path + '/members/editor', 'PATCH', { role: 'Viewer' })
  await publish('editor', { base: 5, content: 'forbidden' }, 403)
  await request('owner', path + '/members/viewer', 'DELETE')
  await request('viewer', path, 'GET', undefined, 404)
})
