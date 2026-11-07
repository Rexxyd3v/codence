import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { test } from 'node:test'
import { createApp } from '../src/app.js'
import { encryptAiKey, decryptAiKey } from '../src/services/aiKeys.js'
import { fail } from '../src/services/validation.js'

test('AI settings keep Gemini as default and isolate each account’s personal provider keys', async t => {
  const previous = process.env.AI_KEY_ENCRYPTION_SECRET
  process.env.AI_KEY_ENCRYPTION_SECRET = randomBytes(32).toString('base64')
  t.after(() => {
    if (previous === undefined) delete process.env.AI_KEY_ENCRYPTION_SECRET
    else process.env.AI_KEY_ENCRYPTION_SECRET = previous
  })
  const users = new Map()
  const credentials = new Map()
  const identity = id => ({ id, name: id, email: id + '@example.com' })
  const project = {
    id: '1',
    name: 'Shared project',
    members: ['alice', 'bob'].map(id => ({ ...identity(id), role: 'Owner' })),
    files: [
      {
        path: 'app.js',
        name: 'app.js',
        versions: [{ number: 1, content: 'console.log(1)', author: 'alice' }],
      },
    ],
    tasks: [],
    drafts: [],
    activity: [],
    invites: [],
  }
  const store = {
    async syncUser(person) {
      if (!users.has(person.id)) users.set(person.id, { ...person, provider: 'gemini' })
      return users.get(person.id)
    },
    async setProvider(id, provider) {
      users.get(id).provider = provider
    },
    async aiCredentials(id) {
      return [...credentials.values()]
        .filter(row => row.userId === id)
        .map(({ provider, model }) => ({ provider, model }))
    },
    async aiCredential(id, provider) {
      const row = credentials.get(id + ':' + provider)
      return row ? { apiKey: decryptAiKey(row.encrypted, id, provider), model: row.model } : null
    },
    async saveAiCredential(id, provider, apiKey, model) {
      credentials.set(id + ':' + provider, {
        userId: id,
        provider,
        encrypted: encryptAiKey(apiKey, id, provider),
        model,
      })
      users.get(id).provider = provider
    },
    async removeAiCredential(id, provider) {
      credentials.delete(id + ':' + provider)
      if (users.get(id)?.provider === provider) users.get(id).provider = 'gemini'
    },
    async get() {
      return structuredClone(project)
    },
  }
  const requests = []
  const checks = []
  const app = createApp({
    store,
    verifyToken: async token => identity(token),
    validateKey: async (provider, key, model) => {
      if (!key || key.includes('invalid')) fail(400, 'Invalid personal key.')
      checks.push({ provider, key, model })
    },
    ask: async (provider, input, credential) => {
      requests.push({ provider, input, credential })
      return { answer: 'Explained the code.', content: null }
    },
  })
  const server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener))
  })
  t.after(() => new Promise(resolve => server.close(resolve)))
  const url = 'http://127.0.0.1:' + server.address().port + '/api'
  async function request(user, path = '/ai/settings', method = 'GET', body, expected = 200) {
    const response = await fetch(url + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(user ? { Authorization: 'Bearer ' + user } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const data = await response.json()
    assert.equal(response.status, expected, JSON.stringify(data))
    for (const key of [
      'alice-personal-openai-key',
      'bob-personal-openai-key',
      'alice-replacement-key',
    ])
      assert(!JSON.stringify(data).includes(key))
    assert(!JSON.stringify(data).includes('encrypted'))
    return data
  }
  await request(null, '/ai/settings', 'GET', undefined, 401)
  const first = await request('alice')
  assert.equal(first.provider, 'gemini')
  assert(
    first.providers.filter(provider => provider.id !== 'gemini').every(provider => !provider.hasKey)
  )
  await request('alice', '/ai/settings', 'PUT', { provider: 'openai' }, 400)
  await request('alice', '/ai/settings', 'PUT', {
    provider: 'openai',
    apiKey: 'alice-personal-openai-key',
    model: 'gpt-4.1-mini',
    userId: 'bob',
  })
  assert.equal(credentials.size, 1)
  assert(!credentials.get('alice:openai').encrypted.includes('alice-personal-openai-key'))
  assert.equal((await request('bob')).provider, 'gemini')
  assert.equal(
    (await request('bob')).providers.find(provider => provider.id === 'openai').hasKey,
    false
  )
  await request('bob', '/ai/settings', 'PUT', { provider: 'openai' }, 400)
  await request('bob', '/ai/settings', 'PUT', {
    provider: 'openai',
    apiKey: 'bob-personal-openai-key',
    model: 'gpt-4.1-mini',
  })
  await request('alice', '/ai/projects/1/ask', 'POST', { path: 'app.js', prompt: 'Explain.' })
  await request('bob', '/ai/projects/1/ask', 'POST', { path: 'app.js', prompt: 'Explain.' })
  assert.equal(requests[0].credential.apiKey, 'alice-personal-openai-key')
  assert.equal(requests[1].credential.apiKey, 'bob-personal-openai-key')
  await request('alice', '/ai/settings', 'PUT', {
    provider: 'openai',
    apiKey: '',
    model: 'gpt-4.1-mini',
  })
  assert.equal(checks.at(-1).key, 'alice-personal-openai-key')
  await request(
    'alice',
    '/ai/settings',
    'PUT',
    { provider: 'openai', apiKey: 'invalid-key', model: 'gpt-4.1-mini' },
    400
  )
  assert.equal((await store.aiCredential('alice', 'openai')).apiKey, 'alice-personal-openai-key')
  credentials.get('alice:openai').encrypted = 'unreadable-old-value'
  await request('alice', '/ai/settings', 'PUT', {
    provider: 'openai',
    apiKey: 'alice-replacement-key',
    model: 'gpt-4.1-mini',
  })
  await request('alice', '/ai/settings', 'PUT', { provider: 'gemini' })
  await request('alice', '/ai/projects/1/ask', 'POST', {
    scope: 'project',
    prompt: 'Explain the project.',
  })
  assert.equal(requests.at(-1).provider, 'gemini')
  assert.deepEqual(requests.at(-1).credential, {})
  await request('bob', '/ai/settings/credentials/openai', 'DELETE')
  assert.equal((await request('bob')).provider, 'gemini')
  assert.equal((await store.aiCredential('alice', 'openai')).apiKey, 'alice-replacement-key')
  await request('alice', '/ai/settings/credentials/gemini', 'DELETE', undefined, 400)
  await request('alice', '/ai/settings', 'PUT', {
    provider: 'claude',
    apiKey: 'alice-personal-claude-key',
    model: 'claude-sonnet-5-5',
  })
  await request('alice', '/ai/projects/1/ask', 'POST', {
    scope: 'project',
    prompt: 'Explain the project.',
  })
  assert.equal(requests.at(-1).provider, 'claude')
  assert.equal(requests.at(-1).credential.apiKey, 'alice-personal-claude-key')
})
