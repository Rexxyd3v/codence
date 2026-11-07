import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomBytes } from 'node:crypto'
import axios from 'axios'
import { encryptAiKey, decryptAiKey } from '../src/services/aiKeys.js'
import { askProvider, validateProviderKey } from '../src/services/assistant.js'

test('personal AI keys are encrypted and bound to their account and provider', t => {
  const before = process.env.AI_KEY_ENCRYPTION_SECRET
  process.env.AI_KEY_ENCRYPTION_SECRET = randomBytes(32).toString('base64')
  t.after(() => {
    if (before === undefined) delete process.env.AI_KEY_ENCRYPTION_SECRET
    else process.env.AI_KEY_ENCRYPTION_SECRET = before
  })
  const key = 'personal-key-only-for-this-test'
  const first = encryptAiKey(key, 'alice', 'openai')
  assert.notEqual(first, encryptAiKey(key, 'alice', 'openai'))
  assert(!first.includes(key))
  assert.equal(decryptAiKey(first, 'alice', 'openai'), key)
  for (const [account, provider] of [
    ['bob', 'openai'],
    ['alice', 'claude'],
  ])
    assert.throws(
      () => decryptAiKey(first, account, provider),
      error => error.status === 503
    )
  const parts = first.split('.')
  parts[2] = randomBytes(16).toString('base64url')
  assert.throws(
    () => decryptAiKey(parts.join('.'), 'alice', 'openai'),
    error => error.status === 503
  )
  delete process.env.AI_KEY_ENCRYPTION_SECRET
  assert.throws(
    () => encryptAiKey(key, 'alice', 'openai'),
    error => error.status === 503
  )
})

test('personal providers never fall back to shared server keys', async t => {
  const before = process.env.OPENAI_API_KEY
  process.env.OPENAI_API_KEY = 'shared-server-key-must-not-be-used'
  t.after(() => {
    if (before === undefined) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY = before
  })
  const post = t.mock.method(axios, 'post', async () => ({
    status: 200,
    data: {
      output: [
        { content: [{ type: 'output_text', text: '{"answer":"Reviewed.","content":null}' }] },
      ],
    },
  }))
  await assert.rejects(askProvider('openai', { prompt: 'Review.' }), error => error.status === 400)
  assert.equal(post.mock.calls.length, 0)
  await askProvider(
    'openai',
    { prompt: 'Review.' },
    { apiKey: 'my-personal-key', model: 'gpt-4.1-mini' }
  )
  const [, body, options] = post.mock.calls[0].arguments
  assert.equal(options.headers.Authorization, 'Bearer my-personal-key')
  assert.equal(body.model, 'gpt-4.1-mini')
  assert(!JSON.stringify(body).includes('my-personal-key'))
})

test('connecting a key checks model access without generating a chat response', async t => {
  const get = t.mock.method(axios, 'get', async () => ({
    status: 200,
    data: { id: 'available-model' },
  }))
  const key = 'personal-test-key-with-valid-length'
  await validateProviderKey('openai', key, 'gpt-4.1-mini')
  await validateProviderKey('claude', key, 'claude-sonnet-5-5')
  assert.equal(get.mock.calls[0].arguments[0], 'https://api.openai.com/v1/models/gpt-4.1-mini')
  assert.equal(get.mock.calls[0].arguments[1].headers.Authorization, 'Bearer ' + key)
  assert.equal(get.mock.calls[1].arguments[1].headers.Authorization, 'Bearer ' + key)
  assert.equal(get.mock.calls[1].arguments[1].headers['anthropic-version'], '2026-10-21')
  for (const [status, expected] of [
    [401, 400],
    [403, 400],
    [404, 400],
    [429, 429],
    [503, 502],
  ]) {
    await t.test('provider status ' + status, async context => {
      context.mock.method(axios, 'get', async () => ({ status, data: { error: { message: key } } }))
      await assert.rejects(
        validateProviderKey('openai', key, 'gpt-4.1-mini'),
        error => error.status === expected && !error.publicMessage.includes(key)
      )
    })
  }
  await assert.rejects(
    validateProviderKey('openai', key, '../invalid'),
    error => error.status === 400
  )
})
