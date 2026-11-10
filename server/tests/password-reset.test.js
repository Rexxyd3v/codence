import assert from 'node:assert/strict'
import { test } from 'node:test'
import axios from 'axios'
import { createApp } from '../src/app.js'

async function fixture(t, options = {}) {
  const originalKey = process.env.FIREBASE_WEB_API_KEY
  process.env.FIREBASE_WEB_API_KEY = 'test-web-api-key'
  t.after(() => {
    if (originalKey === undefined) delete process.env.FIREBASE_WEB_API_KEY
    else process.env.FIREBASE_WEB_API_KEY = originalKey
  })
  const calls = []
  t.mock.method(axios, 'post', async (...args) => {
    calls.push(args)
    if (options.networkError) throw new Error('Private network details')
    return options.response || { status: 200, data: { email: 'member@example.com' } }
  })
  let lookups = 0
  const store = { byEmail: async email => {
    lookups++
    return email === 'member@example.com' ? { id: 'member-id', email } : undefined
  } }
  const firebaseAuth = () => ({ getUserByEmail: async () => {
    if (options.firebaseMissing) throw Object.assign(new Error('Missing'), { code: 'auth/user-not-found' })
    return { uid: options.wrongProject ? 'another-id' : 'member-id', disabled: options.disabled }
  } })
  const server = await new Promise(resolve => {
    const listener = createApp({ store, firebaseAuth }).listen(0, '127.0.0.1', () => resolve(listener))
  })
  t.after(() => new Promise(resolve => server.close(resolve)))
  return { calls, lookups: () => lookups, request: async email => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/password-reset`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }),
    })
    return { status: response.status, data: await response.json() }
  } }
}

test('registered emails receive a real Firebase reset request before sent is acknowledged', async t => {
  const api = await fixture(t)
  const result = await api.request(' MEMBER@EXAMPLE.COM ')
  assert.equal(result.status, 200)
  assert.deepEqual(result.data, { sent: true })
  assert.equal(api.calls.length, 1)
  assert.match(api.calls[0][0], /^https:\/\/identitytoolkit.googleapis.com\/v1\/accounts:sendOobCode\?key=/)
  assert.deepEqual(api.calls[0][1], { requestType: 'PASSWORD_RESET', email: 'member@example.com' })
  assert(!JSON.stringify(result.data).includes('test-web-api-key'))
})

test('invalid and unregistered emails are rejected without sending any email', async t => {
  const api = await fixture(t)
  assert.equal((await api.request('invalid')).status, 400)
  assert.equal(api.lookups(), 0)
  const missing = await api.request('unknown@example.com')
  assert.equal(missing.status, 404)
  assert.match(missing.data.error, /No Codence account/)
  assert.equal(api.calls.length, 0)
})

test('missing Firebase accounts, disabled users, and project mismatches cannot report success', async t => {
  for (const [options, status] of [[{ firebaseMissing: true }, 404], [{ disabled: true }, 403], [{ wrongProject: true }, 503]]) {
    await t.test(JSON.stringify(options), async t => {
      const api = await fixture(t, options)
      assert.equal((await api.request('member@example.com')).status, status)
      assert.equal(api.calls.length, 0)
    })
  }
})

test('Firebase delivery failures remain errors instead of a green sent confirmation', async t => {
  for (const [options, status] of [
    [{ networkError: true }, 502],
    [{ response: { status: 400, data: { error: { message: 'EMAIL_NOT_FOUND' } } } }, 404],
    [{ response: { status: 400, data: { error: { message: 'TOO_MANY_ATTEMPTS_TRY_LATER' } } } }, 429],
    [{ response: { status: 500, data: { error: { message: 'Private provider details' } } } }, 502],
  ]) {
    await t.test(String(status) + JSON.stringify(options), async t => {
      const api = await fixture(t, options)
      const result = await api.request('member@example.com')
      assert.equal(result.status, status)
      assert.equal(result.data.sent, undefined)
      assert(!JSON.stringify(result.data).includes('Private'))
    })
  }
})

test('password reset requests are rate limited', async t => {
  const api = await fixture(t)
  for (let n = 0; n < 15; n++) assert.equal((await api.request('member@example.com')).status, 200)
  assert.equal((await api.request('member@example.com')).status, 429)
  assert.equal(api.calls.length, 15)
})
