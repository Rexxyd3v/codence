import assert from 'node:assert/strict'
import { test } from 'node:test'
import nodemailer from 'nodemailer'
import { createApp } from '../src/app.js'
import { readEmailAction } from '../../client/src/data/emailAction.js'

async function fixture(t, options = {}) {
  for (const [key, value] of Object.entries({
    GMAIL_USER: 'sender@gmail.com', GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop',
    PASSWORD_RESET_APP_URL: 'https://codence.example/', ...options.env,
  })) {
    const original = process.env[key]
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
    t.after(() => {
      if (original === undefined) delete process.env[key]
      else process.env[key] = original
    })
  }
  const calls = []
  const transports = []
  t.mock.method(nodemailer, 'createTransport', config => {
    transports.push(config)
    return { sendMail: async message => {
      calls.push(message)
      if (options.networkError) throw new Error('Private SMTP password and reset code')
      return options.delivery || { accepted: ['member@example.com'], rejected: [] }
    } }
  })
  const generated = []
  const pending = []
  const attempts = new Map()
  let lookups = 0
  const store = {
    async allowAuthAttempt(key, _windowSeconds, max) {
      const count = (attempts.get(key) || 0) + 1
      attempts.set(key, count)
      return count <= max
    },
    async byEmail(email) {
      lookups++
      await options.lookupGate
      return email === 'member@example.com' ? { id: 'member-id', email } : undefined
    },
  }
  const firebaseAuth = () => ({
    getUserByEmail: async () => {
      if (options.firebaseMissing) throw Object.assign(new Error('Missing'), { code: 'auth/user-not-found' })
      return {
        uid: options.wrongProject ? 'another-id' : 'member-id', disabled: options.disabled,
        providerData: options.providers === null ? undefined : (options.providers || ['password']).map(providerId => ({ providerId })),
      }
    },
    generatePasswordResetLink: async email => {
      generated.push(email)
      if (options.generationError) throw Object.assign(new Error('Private Firebase details'), { code: options.generationError })
      return options.link ?? 'https://project.firebaseapp.com/__/auth/action?mode=resetPassword&oobCode=one-time-test-code&apiKey=private-test-key&continueUrl=https://untrusted.example'
    },
  })
  async function listen() {
    const server = await new Promise(resolve => {
      const listener = createApp({ store, firebaseAuth, defer: work => pending.push(work) })
        .listen(0, '127.0.0.1', () => resolve(listener))
    })
    t.after(() => new Promise(resolve => server.close(resolve)))
    return async (email, waitForDelivery = true) => {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/password-reset`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-Host': 'untrusted.example' },
        body: JSON.stringify({ email, returnUrl: 'https://untrusted.example' }),
        signal: AbortSignal.timeout(5000),
      })
      const result = { status: response.status, data: await response.json() }
      if (waitForDelivery) await Promise.all(pending)
      return result
    }
  }
  return { calls, generated, transports, lookups: () => lookups,
    flush: () => Promise.all(pending), request: await listen(), listen }
}

const accepted = { status: 202, data: { requested: true } }

test('registered emails get a Gmail message linking directly to the Codence reset page', async t => {
  const api = await fixture(t)
  const result = await api.request(' MEMBER@EXAMPLE.COM ')
  assert.deepEqual(result, accepted)
  assert.equal(api.calls.length, 1)
  assert.deepEqual(api.generated, ['member@example.com'])
  const message = api.calls[0]
  assert.equal(message.to, 'member@example.com')
  assert.deepEqual(message.from, { name: 'Codence', address: 'sender@gmail.com' })
  const link = message.text.match(/https:\/\/\S+/)[0]
  assert.equal(new URL(link).origin, 'https://codence.example')
  assert.deepEqual(readEmailAction(link), { mode: 'resetPassword', code: 'one-time-test-code' })
  assert.match(message.html, /href="https:\/\/codence.example\/\?mode=resetPassword&amp;oobCode=one-time-test-code"/)
  assert(!JSON.stringify(message).includes('untrusted.example'))
  assert(!JSON.stringify(message).includes('private-test-key'))
  assert(!JSON.stringify(result.data).includes('one-time-test-code'))
  assert.equal(api.transports[0].host, 'smtp.gmail.com')
  assert.equal(api.transports[0].port, 465)
  assert.equal(api.transports[0].secure, true)
  assert.equal(api.transports[0].auth.pass, 'abcdefghijklmnop')
  assert.equal(api.transports[0].disableFileAccess, true)
  assert.equal(api.transports[0].disableUrlAccess, true)
})

test('invalid emails are rejected and unknown emails get the same response as eligible accounts', async t => {
  const api = await fixture(t)
  assert.equal((await api.request('invalid')).status, 400)
  assert.equal(api.lookups(), 0)
  const missing = await api.request('unknown@example.com')
  assert.deepEqual(missing, accepted)
  assert.equal(api.calls.length, 0)
  assert.equal(api.generated.length, 0)
})

test('Google-only accounts receive the generic response without a reset code or email', async t => {
  const api = await fixture(t, {
    providers: ['google.com'],
    env: { GMAIL_USER: undefined, GMAIL_APP_PASSWORD: undefined, PASSWORD_RESET_APP_URL: undefined },
  })
  const result = await api.request('member@example.com')
  assert.deepEqual(result, accepted)
  assert.equal(api.generated.length, 0)
  assert.equal(api.transports.length, 0)
  assert.equal(api.calls.length, 0)
})

test('accounts linked to both password and Google can still reset their Codence password', async t => {
  const api = await fixture(t, { providers: ['google.com', 'password'] })
  assert.deepEqual(await api.request('member@example.com'), accepted)
  assert.equal(api.generated.length, 1)
  assert.equal(api.calls.length, 1)
})

test('other providers and accounts without a password provider cannot create a password through reset', async t => {
  for (const providers of [['github.com'], [], null]) {
    await t.test(JSON.stringify(providers), async t => {
      const api = await fixture(t, { providers })
      const result = await api.request('member@example.com')
      assert.deepEqual(result, accepted)
      assert.equal(api.generated.length, 0)
      assert.equal(api.transports.length, 0)
      assert.equal(api.calls.length, 0)
    })
  }
})

test('missing Firebase accounts, disabled users, and UID mismatches do not send email', async t => {
  for (const options of [{ firebaseMissing: true }, { disabled: true }, { wrongProject: true }]) {
    await t.test(JSON.stringify(options), async t => {
      const api = await fixture(t, options)
      assert.deepEqual(await api.request('member@example.com'), accepted)
      assert.equal(api.calls.length, 0)
      assert.equal(api.generated.length, 0)
    })
  }
})

test('Firebase and Gmail failures are not disclosed in the public reset response', async t => {
  for (const [options, status] of [
    [{ networkError: true }, 502],
    [{ generationError: 'auth/user-not-found' }, 404],
    [{ generationError: 'auth/too-many-requests' }, 429],
    [{ generationError: 'auth/internal-error' }, 502],
    [{ delivery: { accepted: [], rejected: ['member@example.com'] } }, 502],
    [{ delivery: { accepted: ['another@example.com'], rejected: [] } }, 502],
  ]) {
    await t.test(String(status) + JSON.stringify(options), async t => {
      const api = await fixture(t, options)
      const result = await api.request('member@example.com')
      assert.deepEqual(result, accepted)
      assert(!JSON.stringify(result.data).includes('Private'))
      assert(!JSON.stringify(result.data).includes('one-time-test-code'))
    })
  }
})

test('missing or unsafe mail configuration fails before generating or emailing a reset code', async t => {
  for (const env of [
    { GMAIL_USER: undefined }, { GMAIL_USER: 'Sender <sender@gmail.com>' },
    { GMAIL_APP_PASSWORD: undefined }, { GMAIL_APP_PASSWORD: 'short' },
    { PASSWORD_RESET_APP_URL: undefined }, { PASSWORD_RESET_APP_URL: 'invalid' },
    { PASSWORD_RESET_APP_URL: 'http://codence.example' },
    { PASSWORD_RESET_APP_URL: 'https://name:password@codence.example' },
    { PASSWORD_RESET_APP_URL: 'https://codence.example/?redirect=bad' },
    { PASSWORD_RESET_APP_URL: 'https://codence.example/#reset' },
    { PASSWORD_RESET_APP_URL: 'https://codence.example/other-page' },
  ]) {
    await t.test(JSON.stringify(env), async t => {
      const api = await fixture(t, { env })
      assert.deepEqual(await api.request('member@example.com'), accepted)
      assert.equal(api.calls.length, 0)
      assert.equal(api.generated.length, 0)
    })
  }
})

test('malformed generated links are never emailed', async t => {
  for (const link of ['invalid', 'https://project.firebaseapp.com/?mode=verifyEmail&oobCode=wrong-action', 'https://project.firebaseapp.com/?mode=resetPassword']) {
    await t.test(link, async t => {
      const api = await fixture(t, { link })
      assert.deepEqual(await api.request('member@example.com'), accepted)
      assert.equal(api.calls.length, 0)
    })
  }
})

test('local development can explicitly send links to the local Codence reset page', async t => {
  const api = await fixture(t, { env: { PASSWORD_RESET_APP_URL: 'http://localhost:5173' } })
  assert.deepEqual(await api.request('member@example.com'), accepted)
  assert.match(api.calls[0].text, /http:\/\/localhost:5173\/\?mode=resetPassword&oobCode=/)
})

test('password reset requests are rate limited', async t => {
  const api = await fixture(t)
  const anotherInstance = await api.listen()
  for (let n = 0; n < 15; n++) assert.deepEqual(await api.request('member@example.com'), accepted)
  assert.equal((await anotherInstance('member@example.com')).status, 429)
  assert.equal(api.calls.length, 3)
})

test('the reset response is independent of account lookup and delivery time', async t => {
  const { promise, resolve } = Promise.withResolvers()
  const api = await fixture(t, { lookupGate: promise })
  t.after(resolve)
  assert.deepEqual(await api.request('member@example.com', false), accepted)
  assert.equal(api.calls.length, 0)
  resolve()
  await api.flush()
  assert.equal(api.calls.length, 1)
})
