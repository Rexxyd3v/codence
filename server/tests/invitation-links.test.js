import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApp } from '../src/app.js'
import { createProject, hashInvite } from '../src/services/projects.js'
import { recordNotificationEvents } from '../src/services/notifications.js'

async function fixture(t) {
  const identity = id => ({ id, name: id, email: id + '@example.com', emailVerified: id !== 'unverified' })
  const registered = ['owner', 'editor', 'recipient', 'unverified'].map(identity)
  let project = { ...createProject({ name: 'Shared project' }, identity('owner')), id: '1',
    members: [{ ...identity('owner'), role: 'Owner' }, { ...identity('editor'), role: 'Editor' }] }
  const store = {
    byEmail: async email => registered.find(user => user.email === email),
    syncUser: async person => person,
    get: async () => structuredClone(project),
    change: async (_id, work, actor) => {
      const fresh = structuredClone(project)
      const result = work(fresh)
      recordNotificationEvents(fresh, project, actor)
      project = fresh
      return { project: structuredClone(project), result }
    },
  }
  const server = await new Promise(resolve => {
    const listener = createApp({ store, verifyToken: async token => identity(token) })
      .listen(0, '127.0.0.1', () => resolve(listener))
  })
  t.after(() => new Promise(resolve => server.close(resolve)))
  return { project: () => project,
    request: async (user, endpoint, body, expected = 200, method = 'POST') => {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/projects/1${endpoint}`, {
        method, headers: { ...(user ? { Authorization: 'Bearer ' + user } : {}), 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      const data = await response.json()
      assert.equal(response.status, expected, JSON.stringify(data))
      return data
    },
  }
}

test('owners create shareable invitation tokens without email configuration and only the invited account can accept', async t => {
  const api = await fixture(t)
  const created = await api.request('owner', '/invites', { email: 'recipient@example.com', role: 'Editor', permissions: ['files.draft'] })
  assert.match(created.token, /^[a-f0-9]{64}$/)
  assert.equal(api.project().invites[0].hash, hashInvite(created.token))
  assert(!JSON.stringify(api.project()).includes(created.token))
  assert.equal(created.project.invites[0].hash, undefined)
  assert.equal(api.project().members.length, 2)
  await api.request('wrong-account', '/join', { token: created.token }, 404)
  await api.request('unverified', '/join', { token: created.token }, 404)
  const joined = await api.request('recipient', '/join', { token: created.token })
  assert.equal(joined.members.find(member => member.id === 'recipient').role, 'Editor')
  assert.deepEqual(joined.access, ['files.draft'])
  await api.request('recipient', '/join', { token: created.token }, 404)
})

test('the invited signed-in account can accept immediately without email verification', async t => {
  const api = await fixture(t)
  const created = await api.request('owner', '/invites', { email: 'unverified@example.com', role: 'Viewer' })
  await api.request(null, '/join', { token: created.token }, 401)
  await api.request('unverified', '/join', { token: '0'.repeat(64) }, 404)
  await api.request('wrong-account', '/join', { token: created.token }, 404)
  assert.equal(api.project().members.length, 2)
  const joined = await api.request('unverified', '/join', { token: created.token })
  const member = joined.members.find(member => member.id === 'unverified')
  assert.equal(member.emailVerified, false)
  assert.equal(member.role, 'Viewer')
  assert.equal(api.project().invites[0].accepted, true)
  await api.request('unverified', '/join', { token: created.token }, 404)
})

test('only owners can generate links and existing members cannot be invited', async t => {
  const api = await fixture(t)
  await api.request('editor', '/invites', { email: 'recipient@example.com', role: 'Viewer' }, 403)
  await api.request('stranger', '/invites', { email: 'recipient@example.com', role: 'Viewer' }, 404)
  await api.request('owner', '/invites', { email: 'editor@example.com', role: 'Viewer' }, 409)
  assert.equal(api.project().invites.length, 0)
})

test('unregistered Codence emails are rejected by both account checks and direct invitation creation', async t => {
  const api = await fixture(t)
  const found = await api.request('owner', '/invites/recipient', { email: 'RECIPIENT@example.com' })
  assert.deepEqual(found, { found: true })
  await api.request('editor', '/invites/recipient', { email: 'recipient@example.com' }, 403)
  await api.request('stranger', '/invites/recipient', { email: 'recipient@example.com' }, 404)
  const created = await api.request('owner', '/invites', { email: 'recipient@example.com', role: 'Viewer' })
  for (const endpoint of ['/invites/recipient', '/invites']) {
    const error = await api.request('owner', endpoint, { email: 'not-registered@gmail.com', role: 'Viewer' }, 404)
    assert.match(error.error, /Account not found/)
  }
  assert.equal(api.project().invites.length, 1)
  assert.equal(api.project().invites[0].hash, hashInvite(created.token))
})

test('invitation previews show the actual inviting owner and expose no private project data', async t => {
  const api = await fixture(t)
  api.project().members.push({ id: 'second-owner', name: 'Second Owner', email: 'second-owner@example.com', role: 'Owner', photoURL: 'https://example.com/owner.webp' })
  api.project().files.push({ path: 'private.js', versions: [{ number: 1, content: 'private content' }] })
  const created = await api.request('second-owner', '/invites', { email: 'recipient@example.com', role: 'Viewer', inviter: { name: 'Spoofed name' } })
  const body = { token: created.token }
  await api.request(null, '/invites/preview', body, 401)
  await api.request('wrong-account', '/invites/preview', body, 404)
  await api.request('recipient', '/invites/preview', { token: '0'.repeat(64) }, 404)
  const preview = await api.request('recipient', '/invites/preview', body)
  assert.deepEqual(preview.project, { id: '1', name: 'Shared project' })
  assert.deepEqual(preview.inviter, { name: 'Second Owner', photoURL: 'https://example.com/owner.webp' })
  assert.equal(preview.role, 'Viewer')
  assert(preview.expiresAt > Date.now())
  assert(!JSON.stringify(preview).includes('private content'))
  assert.equal(preview.members, undefined)
  assert.equal(preview.files, undefined)
  assert.equal(preview.token, undefined)
  assert.equal(api.project().invites[0].accepted, undefined)
  assert.equal(api.project().members.length, 3)
  await api.request('recipient', '/join', body)
  await api.request('recipient', '/invites/preview', body, 404)
})

test('regenerated, revoked and expired invitation links cannot grant access', async t => {
  const api = await fixture(t)
  const first = await api.request('owner', '/invites', { email: 'recipient@example.com', role: 'Viewer' })
  const replacement = await api.request('owner', '/invites', { email: 'recipient@example.com', role: 'Editor', permissions: ['files.draft'] })
  assert.notEqual(first.token, replacement.token)
  assert.equal(api.project().invites.length, 1)
  await api.request('recipient', '/join', { token: first.token }, 404)
  await api.request('recipient', '/invites/preview', { token: first.token }, 404)
  await api.request('owner', '/invites/' + api.project().invites[0].id, undefined, 200, 'DELETE')
  await api.request('recipient', '/join', { token: replacement.token }, 404)
  await api.request('recipient', '/invites/preview', { token: replacement.token }, 404)
  const expired = await api.request('owner', '/invites', { email: 'recipient@example.com', role: 'Viewer' })
  api.project().invites[0].expiresAt = Date.now() - 1
  await api.request('recipient', '/join', { token: expired.token }, 404)
  await api.request('recipient', '/invites/preview', { token: expired.token }, 404)
  assert.equal(api.project().members.length, 2)
})

test('the removed automatic-email endpoint no longer creates invitations', async t => {
  const api = await fixture(t)
  await api.request('owner', '/invites/send', { email: 'recipient@example.com', role: 'Viewer' }, 404)
  assert.equal(api.project().invites.length, 0)
})

test('accepting an invitation skips old notifications and receives later task updates', async t => {
  const api = await fixture(t)
  api.project().tasks.push({ id: 'SP-01', title: 'Existing review', status: 'For review', assigneeId: 'owner', description: '' })
  api.project().activity.push({ path: 'old.py', author: 'owner', date: '2026-01-01T00:00:00Z', action: 'published v1' })
  const invite = await api.request('owner', '/invites', { email: 'recipient@example.com', role: 'Editor' })
  const joined = await api.request('recipient', '/join', { token: invite.token })
  assert.deepEqual(joined.notifications.allowedIds, [])
  assert(joined.notifications.membershipKey)
  assert.equal(joined.activity.length, 1)
  await api.request('owner', '/tasks/SP-01', { title: 'Updated review', status: 'For review', assigneeId: 'owner', description: '' }, 200, 'PATCH')
  const refreshed = await api.request('recipient', '', undefined, 200, 'GET')
  assert.equal(refreshed.notifications.allowedIds.length, 1)
  assert.match(refreshed.notifications.allowedIds[0], /Updated review/)
  assert.equal(refreshed.notifications.membershipKey, joined.notifications.membershipKey)
})
