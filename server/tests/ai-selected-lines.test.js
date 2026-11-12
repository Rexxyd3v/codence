import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApp } from '../src/app.js'
import { createProject } from '../src/services/projects.js'

const identity = { id: 'editor', name: 'Editor', email: 'editor@example.test' }
const path = 'format.py'
const source = '# Keep this header\r\ndef format_score(value):\r\n    return str(value)\r\n# Keep this footer\n'
const selection = { version: 2, startLine: 2, endLine: 3 }

async function setup(t, ask, permissions = ['ai.ask', 'files.draft']) {
  const project = {
    ...createProject({ name: 'Scores' }, identity), id: '1',
    members: [{ ...identity, role: 'Editor', permissions }],
    files: [{ path, versions: [{ number: 2, content: source }] }],
  }
  const app = createApp({
    store: {
      get: async () => structuredClone(project),
      syncUser: async () => ({ ...identity, provider: 'gemini' }),
      change: async (_id, update) => ({ result: update(project), project }),
    },
    verifyToken: async () => identity,
    ask: (_provider, input) => ask(input, project),
  })
  const server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener))
  })
  t.after(() => new Promise(resolve => server.close(resolve)))
  return {
    project,
    async request(range = selection) {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/ai/projects/1/ask`, {
        method: 'POST',
        headers: { Authorization: 'Bearer editor', 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope: 'file', path, prompt: 'Refactor the selected lines.', selection: range }),
      })
      return { status: response.status, body: await response.json() }
    },
  }
}

test('selected-line refactoring sends only the excerpt and preserves surrounding code in a draft', async t => {
  const api = await setup(t, input => {
    assert.equal(input.content, 'def format_score(value):\r\n    return str(value)')
    assert.deepEqual(input.selection, { startLine: 2, endLine: 3, canDraft: true })
    assert.equal(input.allowCreate, false)
    return { answer: 'Use an f-string.', content: 'def format_score(value):\n    return f"{value}"' }
  })
  const result = await api.request()
  assert.equal(result.status, 200)
  const [draft] = api.project.drafts
  assert.equal(result.body.draftId, draft.id)
  assert.equal(draft.base, 2)
  assert.equal(draft.content, source.replace('str(value)', 'f"{value}"'))
  assert.equal(api.project.files[0].versions[0].content, source)
})

test('selected-line requests reject stale and invalid ranges before sending code', async t => {
  const api = await setup(t, () => assert.fail('Invalid selections must not reach the provider.'))
  assert.equal((await api.request({ ...selection, version: 1 })).status, 409)
  assert.equal((await api.request({ ...selection, endLine: 6 })).status, 400)
  assert.equal((await api.request({ ...selection, startLine: 3, endLine: 2 })).status, 400)
  assert.equal((await api.request({ ...selection, startLine: 5, endLine: 5 })).status, 400)
})

test('selected-line edits respect draft permissions and reject changes to the file during generation', async t => {
  const reader = await setup(t, input => {
    assert.equal(input.selection.canDraft, false)
    return { answer: 'Review complete.', content: 'Unexpected edit' }
  }, ['ai.ask'])
  assert.deepEqual(await reader.request(), { status: 200, body: { answer: 'Review complete.' } })
  assert.equal(reader.project.drafts.length, 0)

  const editor = await setup(t, (_input, project) => {
    project.files[0].versions.unshift({ number: 3, content: source + '# New change' })
    return { answer: 'Refactor ready.', content: 'Changed excerpt' }
  })
  assert.equal((await editor.request()).status, 409)
  assert.equal(editor.project.drafts.length, 0)
})
