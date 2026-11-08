import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApp } from '../src/app.js'
import { createProject } from '../src/services/projects.js'

test('authors and reviewers discuss changes privately, preserve comments, and retain the thread after publishing', async t => {
  const identity = id => ({ id, name: id, email: id + '@example.com' })
  let project = {
    ...createProject({ name: 'Review project' }, identity('owner')), id: '1',
    members: [
      { ...identity('owner'), role: 'Owner' },
      { ...identity('author'), role: 'Editor', permissions: ['files.draft'] },
      { ...identity('reviewer'), role: 'Editor', permissions: ['files.publish'] },
      { ...identity('other'), role: 'Editor', permissions: ['files.draft'] },
      { ...identity('viewer'), role: 'Viewer' },
    ],
  }
  const store = {
    get: async () => structuredClone(project),
    change: async (_id, update) => {
      const fresh = structuredClone(project)
      const result = update(fresh)
      fresh.revision++
      project = fresh
      return { project: structuredClone(project), result }
    },
  }
  const server = await new Promise(resolve => {
    const listener = createApp({ store, verifyToken: async token => identity(token) })
      .listen(0, '127.0.0.1', () => resolve(listener))
  })
  t.after(() => new Promise(resolve => server.close(resolve)))
  async function request(user, path, body, status = 200) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/projects/1${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Authorization: 'Bearer ' + user, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const data = await response.json()
    assert.equal(response.status, status, JSON.stringify(data))
    return data
  }
  const draft = { id: 'change-1', path: 'main.py', base: null, content: 'print("hello")', note: 'Add a simple entry point to test setup.' }
  await request('author', '/drafts', { ...draft, comments: [{ author: 'forged' }] })
  const thread = '/drafts/change-1/comments'
  await request('author', thread, { content: 'I kept this minimal so setup is easier to check.', authorId: 'owner' })
  assert.equal(project.drafts[0].comments[0].authorId, 'author')
  await request('owner', thread, { content: 'Can I see this private draft?' }, 404)
  await request('other', thread, { content: 'Can I see it?' }, 404)
  assert.equal((await request('owner', '')).drafts.length, 0)
  const submitted = await request('author', '/drafts/submit', { ...draft, comments: [] })
  assert.equal(project.drafts[0].comments.length, 1)
  const submissionId = submitted.project.drafts[0].submissionId
  await request('reviewer', thread, { content: 'Please explain how to run this.' })
  await request('owner', thread, { content: 'Looks good; please include the command in the note.' })
  assert.equal(project.drafts[0].submissionId, submissionId)
  await request('author', thread, { content: 'Run python main.py from the project root.' })
  await request('viewer', thread, { content: 'Not a reviewer' }, 404)
  await request('stranger', thread, { content: 'Not a member' }, 404)
  await request('author', thread, { content: '   ' }, 400)
  await request('author', thread, { content: 'x'.repeat(2001) }, 400)
  const published = await request('owner', '/drafts/change-1/publish', { submissionId })
  assert.equal(project.drafts.length, 0)
  assert.equal(published.project.files[0].versions[0].note, draft.note)
  assert.equal(published.project.files[0].versions[0].comments.length, 4)
  await request('reviewer', '/files/comments', { path: 'main.py', version: 1, content: 'Verified after publishing.' })
  await request('author', '/files/comments', { path: 'main.py', version: 1, content: 'Thank you.' })
  await request('other', '/files/comments', { path: 'main.py', version: 1, content: 'No review access' }, 403)
  await request('viewer', '/files/comments', { path: 'main.py', version: 1, content: 'Read only' }, 403)
  assert.equal((await request('viewer', '')).files[0].versions[0].comments.length, 6)
  await request('owner', '/files/comments', { path: 'main.py', version: 99, content: 'Wrong version' }, 404)
  project.members.find(member => member.id === 'author').permissions = []
  await request('author', '/files/comments', { path: 'main.py', version: 1, content: 'Access revoked' }, 403)
  project.members.find(member => member.id === 'author').permissions = ['files.draft']
  const nextDraft = { ...draft, id: 'change-2', base: 1, content: 'print("updated")' }
  await request('author', '/drafts/submit', nextDraft)
  await request('reviewer', '/drafts/change-2/comments', { content: 'Please keep this explanation.' })
  await request('author', '/drafts', { ...nextDraft, comments: [] })
  assert.equal(project.drafts[0].comments.length, 1)
  assert.equal((await request('reviewer', '')).drafts.length, 0)
  await request('reviewer', '/drafts/change-2/comments', { content: 'Withdrawn submission' }, 404)
})
