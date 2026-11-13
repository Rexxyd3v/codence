import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mockInvitationMail } from './helpers/invitationMail.js'
import { createApp } from '../src/app.js'
import { fail } from '../src/services/validation.js'
import { defaultEditorPermissions, effectivePermissions, permissions } from '../src/services/permissions.js'

test('workspace API enforces roles, preserves conflicts, and reviews AI drafts', async t => {
  const mail = mockInvitationMail(t)
  const projects = new Map()
  const users = new Map()
  let nextProjectId = 1
  const identity = (id, email = id + '@example.com') => ({
    id,
    email,
    name: id,
    emailVerified: true,
  })
  for (const id of ['viewer', 'editor', 'limited']) users.set(id, { ...identity(id), provider: 'gemini' })
  const store = {
    async byEmail(email) {
      return Array.from(users.values()).find(user => user.email === email)
    },
    async syncUser(account) {
      if (!users.has(account.id)) users.set(account.id, { ...account, provider: 'gemini' })
      return users.get(account.id)
    },
    async list(id) {
      return Array.from(projects.values()).filter(project =>
        project.members.some(member => member.id === id)
      )
    },
    async get(id) {
      return structuredClone(projects.get(id))
    },
    async revision(id, userId) {
      const project = projects.get(id)
      return project?.members.some(member => member.id === userId) ? project.revision : undefined
    },
    async create(project) {
      project.id = String(nextProjectId++)
      projects.set(project.id, structuredClone(project))
    },
    async change(id, update) {
      if (!projects.has(id)) fail(404, 'Project not found.')
      const project = structuredClone(projects.get(id))
      const result = update(project)
      if (result?.deleteProject) projects.delete(id)
      else {
        project.revision++
        projects.set(id, project)
      }
      return { project, result }
    },
  }
  let projectContext
  const app = createApp({
    store,
    verifyToken: async token => identity(token),
    ask: async (provider, input) => {
      if (input.project) projectContext = input.project
      return {
        answer: 'Reviewed ' + (input.project?.name || input.path),
        content: 'const version = 4;',
      }
    },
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
  assert.equal(project.id, '1')
  const path = '/projects/' + project.id
  await request(null, path + '/revision', 'GET', undefined, 401)
  await request('stranger', path + '/revision', 'GET', undefined, 404)
  assert.deepEqual(await request('owner', path + '/revision'), { revision: 0 })
  await request('stranger', path, 'GET', undefined, 404)
  assert.deepEqual(await request('stranger', '/projects'), [])

  for (const [person, role] of [
    ['viewer', 'Viewer'],
    ['editor', 'Editor'],
  ]) {
    const { project: invited } = await request('owner', path + '/invites', 'POST', {
      email: person + '@example.com',
      role,
      permissions,
    })
    const token = mail.token()
    assert(!Object.hasOwn(invited.invites[0], 'hash'))
    await request('stranger', path + '/join', 'POST', { token }, 404)
    await request(person, path + '/join', 'POST', { token })
    await request(person, path + '/join', 'POST', { token }, 404)
  }
  await request('viewer', path + '/tasks', 'POST', {}, 403)
  await request(
    'viewer',
    '/ai' + path + '/ask',
    'POST',
    { path: 'src/login.js', prompt: 'Review' },
    403
  )
  await request('editor', path + '/invites', 'POST', {}, 403)
  const { project: withTask } = await request('editor', path + '/tasks', 'POST', {
    title: 'Review login',
    status: 'For review',
    assigneeId: 'editor',
  })
  const taskId = withTask.tasks[0].id
  assert.deepEqual(await request('owner', path + '/revision'), { revision: withTask.revision })
  const file = { path: 'src/login.js', base: null, taskId }
  const publish = (person, body, status) =>
    request(person, path + '/publish', 'POST', { ...file, ...body }, status)
  await publish('owner', { path: '../private.txt', content: 'x' }, 400)
  await publish('owner', { id: 'first', content: 'const version = 1;' })
  const { project: duplicate } = await publish('owner', {
    id: 'first',
    content: 'const version = 1;',
  })
  assert.equal(duplicate.files[0].versions.length, 1)

  const update = await publish('owner', { base: 1, content: 'const version = 2;' })
  assert.equal(update.project.files[0].versions[0].number, 2)
  const conflict = await publish('editor', { base: 1, content: 'const version = 3;' }, 409)
  assert.equal(conflict.project.drafts[0].base, 1)
  assert.equal((await request('viewer', path)).drafts.length, 0)
  assert.equal((await request('owner', path)).drafts.length, 0)
  await publish('editor', { ...conflict.project.drafts[0], base: 2 })
  const { draftId, project: proposed } = await request('editor', '/ai' + path + '/ask', 'POST', {
    path: file.path,
    prompt: 'Improve the code.',
  })
  assert.equal(proposed.files[0].versions[0].number, 3)
  const draft = proposed.drafts.find(entry => entry.id === draftId)
  assert.equal(draft.note, 'AI-assisted edit')
  await publish('editor', draft)
  const restored = await request('owner', path + '/restore', 'POST', {
    path: file.path,
    version: 1,
    base: 4,
  })
  assert.equal(restored.project.files[0].versions[0].number, 5)
  assert.equal(restored.project.files[0].versions[0].content, 'const version = 1;')
  assert.equal(restored.project.files[0].versions[0].taskId, taskId)

  await request('owner', path + '/members/editor', 'PATCH', { role: 'Viewer' })
  await publish('editor', { base: 5, content: 'forbidden' }, 403)
  await request('owner', path + '/members/viewer', 'DELETE')
  await request('viewer', path, 'GET', undefined, 404)
  await request('viewer', path + '/revision', 'GET', undefined, 404)

  assert.deepEqual(effectivePermissions({ role: 'Editor', permissions: null }), defaultEditorPermissions)
  await request('owner', path + '/invites', 'POST', {
    email: 'limited@example.com',
    role: 'Editor',
  })
  const limited = await request('limited', path + '/join', 'POST', { token: mail.token() })
  assert.deepEqual(limited.access, ['tasks.updateAssigned', 'files.draft'])
  const assigned = await request('owner', path + '/tasks', 'POST', {
    title: 'Update assigned task',
    status: 'To do',
    assigneeId: 'limited',
  })
  const assignedId = assigned.project.tasks.at(-1).id
  await request('limited', path + '/tasks/' + assignedId, 'PATCH', { status: 'Done' })
  await request(
    'limited',
    path + '/tasks/' + assignedId,
    'PATCH',
    { status: 'Done', assigneeId: 'owner' },
    403
  )
  await request('limited', path + '/tasks/' + taskId, 'PATCH', { status: 'Done' }, 403)
  await request('limited', path + '/tasks/' + assignedId, 'DELETE', undefined, 403)
  await request('limited', path + '/members/owner', 'PATCH', { role: 'Viewer' }, 403)
  await request(
    'limited',
    '/ai' + path + '/ask',
    'POST',
    { path: file.path, prompt: 'Review' },
    403
  )

  const newDraft = {
    id: 'limited-draft',
    path: 'src/review.js',
    base: null,
    content: 'reviewed content',
  }
  await request('limited', path + '/publish', 'POST', newDraft, 403)
  await request('limited', path + '/files/batch', 'POST', { entries: [newDraft] }, 403)
  await request('limited', path + '/restore', 'POST', { path: file.path, base: 5, version: 1 }, 403)
  await request('limited', path + '/drafts/batch', 'POST', {
    entries: [{ path: 'src/batch.js', content: 'batch' }],
  })
  await request('limited', path + '/drafts', 'POST', newDraft)
  assert.equal((await request('owner', path)).drafts.length, 0)
  const submitted = await request('limited', path + '/drafts/submit', 'POST', newDraft)
  const submissionId = submitted.project.drafts.find(draft => draft.id === newDraft.id).submissionId
  const visible = await request('owner', path)
  assert.equal(visible.drafts[0].submissionId, submissionId)
  const approval = path + '/drafts/' + newDraft.id + '/publish'
  await request('owner', approval, 'POST', { submissionId: 'stale' }, 409)
  await request('owner', path + '/members/editor', 'PATCH', {
    role: 'Editor',
    permissions: ['files.publish'],
  })
  await request('editor', path + '/publish', 'POST', newDraft, 403)
  const approved = await request('editor', approval, 'POST', { submissionId })
  assert.equal(
    approved.project.files.find(entry => entry.path === newDraft.path).versions[0].authorId,
    'limited'
  )

  const stale = await request('limited', path + '/drafts/submit', 'POST', {
    ...newDraft,
    id: 'stale',
    base: 1,
  })
  const staleId = stale.project.drafts.find(draft => draft.id === 'stale').submissionId
  await request('owner', path + '/publish', 'POST', {
    ...newDraft,
    id: 'owner-change',
    base: 1,
    content: 'new version',
  })
  const returned = await request(
    'owner',
    path + '/drafts/stale/publish',
    'POST',
    { submissionId: staleId },
    409
  )
  assert.equal(returned.returnedToAuthor, true)
  assert.equal(returned.project.drafts.length, 0)
  assert.equal(
    (await request('limited', path)).drafts.find(draft => draft.id === 'stale').submissionId,
    null
  )
  const analysis = await request('owner', '/ai' + path + '/ask', 'POST', {
    scope: 'project',
    prompt: 'Explain the architecture',
  })
  assert.equal(analysis.coverage.fullFiles, 2)
  assert.deepEqual(
    projectContext.inventory.map(entry => entry.path),
    ['src/login.js', 'src/review.js']
  )
  assert.equal(analysis.draftId, undefined)
  assert.equal((await request('owner', path)).drafts.length, 0)
  await request(
    'limited',
    '/ai' + path + '/ask',
    'POST',
    { scope: 'project', prompt: 'Explain this project' },
    403
  )
  await request('owner', path + '/members/limited', 'PATCH', { role: 'Editor', permissions: [] })
  await request('limited', path + '/drafts', 'POST', newDraft, 403)
  await request('limited', path + '/tasks/' + assignedId, 'PATCH', { status: 'Done' }, 403)

  const largeProject = await request('owner', '/projects', 'POST', { name: 'Large folder' }, 201)
  const largePath = '/projects/' + largeProject.id + '/files/batch'
  const entries = Array.from({ length: 61 }, (_, index) => ({
    path: 'src/file-' + index + '.js',
    content: 'x'.repeat(index === 0 ? 300_000 : 40_000),
  }))
  const larger = await request('owner', largePath, 'POST', { entries })
  assert.equal(larger.project.files.length, 61)
  assert.equal(larger.project.files[0].versions[0].content.length, 300_000)
  await request(
    'owner',
    largePath,
    'POST',
    { entries: [{ path: 'too-large.js', content: 'x'.repeat(1_000_001) }] },
    400
  )
  await request(
    'owner',
    largePath,
    'POST',
    {
      entries: Array.from({ length: 251 }, (_, index) => ({
        path: 'too-many/' + index + '.js',
        content: '',
      })),
    },
    400
  )

  const folderProject = await request(
    'owner',
    '/projects',
    'POST',
    { name: 'Folder deletion' },
    201
  )
  const folderPath = '/projects/' + folderProject.id
  await request('owner', folderPath + '/files/batch', 'POST', {
    entries: [
      { path: 'src/app.js', content: 'app' },
      { path: 'src/sub/helper.js', content: 'helper' },
      { path: 'src-backup/app.js', content: 'backup' },
      { path: 'README.md', content: 'root file' },
    ],
  })
  await request('owner', folderPath + '/drafts', 'POST', {
    path: 'src/sub/draft.js',
    base: null,
    content: 'draft',
  })
  const folderState = await request('owner', folderPath)
  const removeFolder = revision => folderPath + '/folders?path=src&revision=' + revision
  await request('owner', removeFolder(folderState.revision - 1), 'DELETE', undefined, 409)
  await request(
    'owner',
    folderPath + '/folders?path=..&revision=' + folderState.revision,
    'DELETE',
    undefined,
    400
  )
  await request('owner', folderPath + '/invites', 'POST', {
    email: 'viewer@example.com',
    role: 'Viewer',
  })
  const viewed = await request('viewer', folderPath + '/join', 'POST', {
    token: mail.token(),
  })
  await request('viewer', removeFolder(viewed.revision), 'DELETE', undefined, 403)
  const deleted = await request('owner', removeFolder(viewed.revision), 'DELETE')
  assert.equal(deleted.removedFiles, 2)
  assert.deepEqual(
    deleted.project.files.map(file => file.path),
    ['src-backup/app.js', 'README.md']
  )
  assert(!deleted.project.activity.some(entry => entry.path.startsWith('src/')))
  assert.equal(deleted.project.drafts.length, 0)
  const recreated = await request('owner', folderPath + '/publish', 'POST', {
    path: 'src/app.js',
    base: null,
    content: 'new app',
  })
  assert.equal(
    recreated.project.files.find(file => file.path === 'src/app.js').versions[0].number,
    2
  )
})
