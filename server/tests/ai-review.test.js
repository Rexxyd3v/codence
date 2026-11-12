import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApp } from '../src/app.js'
import { createProject } from '../src/services/projects.js'

const owner = { id: 'owner', name: 'Owner', email: 'owner@example.test' }
const reviewer = { id: 'reviewer', name: 'Reviewer', email: 'reviewer@example.test' }
const path = 'scores.py'
const published = { path, beforeVersion: 1, afterVersion: 2 }
const result = {
  summary: 'The score calculation changed.',
  findings: [
    { side: 'after', line: 2, title: 'Score changed', detail: 'The starting value increased.' },
    { side: 'before', line: 9, title: 'Invalid line', detail: 'The file is shorter.' },
    { side: 'after', line: 3, title: 'Empty line', detail: 'There is no code here.' },
  ],
  tests: ['Check the starting score.'],
  content: 'unexpected edit',
  newFile: { path: 'unrequested.py', content: 'pass' },
}

async function setup(t, onAsk) {
  const project = {
    ...createProject({ name: 'Scores' }, owner),
    id: '1',
    members: [
      { ...owner, role: 'Owner' },
      { ...reviewer, role: 'Editor', permissions: ['ai.ask', 'files.publish'] },
    ],
    files: [{ path, versions: [
      { number: 2, content: '# score\r\nscore = 5\r\n' },
      { number: 1, content: '# score\nscore = 1\n' },
    ] }],
    drafts: [{ id: 'draft', authorId: owner.id, path, content: 'score = 2' }],
  }
  let input
  const app = createApp({
    store: {
      get: async () => structuredClone(project),
      syncUser: async () => ({ provider: 'gemini' }),
    },
    verifyToken: async token => token === reviewer.id ? reviewer : owner,
    ask: async (_provider, value) => {
      input = value
      onAsk?.(project)
      return result
    },
  })
  const server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener))
  })
  t.after(() => new Promise(resolve => server.close(resolve)))
  return {
    project,
    input: () => input,
    async review(body, token = owner.id) {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/ai/projects/1/review`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      return { status: response.status, body: await response.json() }
    },
  }
}

test('published AI review uses the selected versions and only returns valid line references', async t => {
  const api = await setup(t)
  const response = await api.review(published)
  assert.deepEqual(api.input(), { review: {
    path, before: ['# score', 'score = 1', ''], after: ['# score', 'score = 5', ''],
  } })
  assert.deepEqual(response, {
    status: 200,
    body: { summary: result.summary, findings: [result.findings[0]], tests: result.tests },
  })
  assert.equal(api.project.drafts.length, 1)
})

test('AI review only shares saved drafts the reviewer can access', async t => {
  const api = await setup(t)
  const target = { path, beforeVersion: 2, draftId: 'draft', draftContent: 'score = 2' }
  assert.equal((await api.review(target, reviewer.id)).status, 404)
  assert.equal(api.input(), undefined)
  api.project.drafts[0].submissionId = 'submission'
  assert.equal((await api.review({ ...target, draftContent: 'score = 3' }, reviewer.id)).status, 409)
  assert.equal((await api.review(target, reviewer.id)).status, 200)
  assert.deepEqual(api.input().review.after, ['score = 2'])
})

test('AI review checks preview permissions, private source, and draft changes during analysis', async t => {
  const api = await setup(t, project => { project.drafts[0].content = 'score = 3' })
  assert.equal((await api.review({ path, beforeVersion: 2, draftContent: 'score = 2' }, reviewer.id)).status, 403)
  assert.equal((await api.review({ path: '.env', beforeVersion: null, draftContent: 'KEY=example' })).status, 400)
  assert.equal(api.input(), undefined)
  const target = { path, beforeVersion: 2, draftId: 'draft', draftContent: 'score = 2' }
  assert.equal((await api.review(target)).status, 409)
})
