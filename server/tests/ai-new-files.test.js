import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApp } from '../src/app.js'
import { createProject } from '../src/services/projects.js'

async function setup(t, { files = [], ask, role = 'Owner', permissions } = {}) {
  const identity = { id: 'author', name: 'Author', email: 'author@example.com' }
  let project = {
    ...createProject({ name: 'Python project' }, identity), id: '1', files,
    members: [{ ...identity, role, permissions }],
  }
  let input
  const store = {
    get: async () => structuredClone(project),
    syncUser: async () => ({ ...identity, provider: 'gemini' }),
    change: async (_id, update) => {
      const fresh = structuredClone(project)
      const result = update(fresh)
      fresh.revision++
      project = fresh
      return { project: structuredClone(project), result }
    },
  }
  const app = createApp({ store, verifyToken: async () => identity, ask: async (_provider, value) => {
    input = value
    return ask ? ask(project) : {
      answer: 'I drafted main.py for review.', content: null,
      newFile: { path: 'src/main.py', content: 'print("Hello")\n' },
    }
  } })
  const server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener))
  })
  t.after(() => new Promise(resolve => server.close(resolve)))
  return {
    project: () => project,
    input: () => input,
    request: async (body, endpoint = '/ai/projects/1/ask') => {
      const response = await fetch('http://127.0.0.1:' + server.address().port + '/api' + endpoint, {
        method: 'POST', headers: { Authorization: 'Bearer author', 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      return { status: response.status, body: await response.json() }
    },
  }
}

const source = { path: 'existing.py', name: 'existing.py', versions: [{ number: 1, content: 'old' }] }
const prompt = { scope: 'project', prompt: 'Create src/main.py that prints Hello' }

test('AI creates a reviewable draft in an empty project and publishes only after review', async t => {
  const api = await setup(t)
  const result = await api.request(prompt)
  assert.equal(result.status, 200)
  assert.equal(result.body.draftKind, 'new-file')
  assert.equal(api.input().allowCreate, true)
  assert.equal(api.input().project.inventory.length, 0)
  assert.equal(api.project().files.length, 0)
  const draft = result.body.project.drafts[0]
  assert.equal(draft.base, null)
  assert.equal(draft.path, 'src/main.py')
  assert.equal(draft.authorId, 'author')
  const published = await api.request(draft, '/projects/1/publish')
  assert.equal(published.status, 200)
  assert.equal(api.project().files[0].versions[0].content, 'print("Hello")\n')
})

test('Single file prompts can propose a separate new file without editing the original', async t => {
  const api = await setup(t, { files: [source] })
  const result = await api.request({ ...prompt, scope: 'file', path: source.path })
  assert.equal(result.status, 200)
  assert.equal(api.project().files[0].versions[0].content, 'old')
  assert.equal(result.body.project.drafts[0].base, null)
})

test('AI new files cannot overwrite paths or create invalid file/folder paths', async t => {
  for (const path of ['EXISTING.py', 'existing.py/child.py', '../main.py', '/main.py', 'bad\\file.py']) {
    await t.test(path, async t => {
      const api = await setup(t, { files: [source], ask: () => ({
        answer: 'Draft', newFile: { path, content: 'new' },
      }) })
      const result = await api.request(prompt)
      assert.equal(result.status, path.startsWith('existing') || path === 'EXISTING.py' ? 409 : 400)
      assert.equal(api.project().drafts.length, 0)
      assert.equal(api.project().files[0].versions[0].content, 'old')
    })
  }
})

test('AI creation requires draft permission and rechecks permission after generation', async t => {
  const analyst = await setup(t, { files: [source], role: 'Editor', permissions: ['ai.ask'] })
  assert.equal((await analyst.request(prompt)).status, 403)
  assert.equal(analyst.input().allowCreate, false)
  assert.equal(analyst.project().drafts.length, 0)
  const revoked = await setup(t, { role: 'Editor', permissions: ['ai.ask', 'files.draft'], ask: project => {
    project.members[0].permissions = ['ai.ask']
    return { answer: 'Draft', newFile: { path: 'main.py', content: 'new' } }
  } })
  assert.equal((await revoked.request(prompt)).status, 403)
  assert.equal(revoked.project().drafts.length, 0)
})

test('draft-only members can create AI files; analysis creates no draft', async t => {
  const drafter = await setup(t, { role: 'Editor', permissions: ['ai.ask', 'files.draft'] })
  assert.equal((await drafter.request(prompt)).status, 200)
  assert.equal(drafter.project().files.length, 0)
  const analysis = await setup(t, { ask: () => ({ answer: 'This project is empty.', content: null }) })
  assert.equal((await analysis.request({ ...prompt, prompt: 'What is in this project?' })).status, 200)
  assert.equal(analysis.project().drafts.length, 0)
})
