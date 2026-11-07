import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import axios from 'axios'
import { askProvider } from '../src/services/assistant.js'

const credentials = [
  'GEMINI_API_KEY',
  'GEMINI_MODEL',
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_MODEL',
  'OPENAI_API_KEY',
  'OPENAI_MODEL',
]
const savedEnvironment = new Map(credentials.map(key => [key, process.env[key]]))

before(() => {
  for (const key of credentials) process.env[key] = 'test-value'
})

after(() => {
  for (const [key, value] of savedEnvironment) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})

function geminiReply(value, finishReason = 'STOP') {
  return { candidates: [{ finishReason, content: { parts: [{ text: JSON.stringify(value) }] } }] }
}

test('Gemini requests use structured output and preserve the complete answer', async t => {
  const answer = 'Read src/app.js first. '.repeat(250)
  const post = t.mock.method(axios, 'post', async () => ({
    status: 200,
    data: geminiReply({ answer, content: null }),
  }))
  const result = await askProvider(
    'gemini',
    { prompt: 'Where should I start?', project: {} },
    { apiKey: 'must-not-replace-default-gemini', model: 'must-not-replace-default-model' }
  )
  assert.equal(result.answer, answer.trim())
  assert.equal(result.content, null)
  const [, body, options] = post.mock.calls[0].arguments
  assert.deepEqual(body.generationConfig.responseJsonSchema.required, ['answer', 'content'])
  assert.equal(options.headers['x-goog-api-key'], 'test-value')
  assert.ok(options.timeout > 89_000 && options.timeout <= 90_000)
})

test('a temporary provider outage is retried once within the same timeout budget', async t => {
  let attempts = 0
  const post = t.mock.method(axios, 'post', async () => {
    attempts++
    if (attempts === 1) return { status: 503, data: {} }
    return { status: 200, data: geminiReply({ answer: 'Read src/app.js.', content: null }) }
  })
  const result = await askProvider('gemini', { prompt: 'Where should I start?' })
  assert.equal(result.answer, 'Read src/app.js.')
  assert.equal(attempts, 2)
  assert.ok(post.mock.calls[1].arguments[2].timeout < post.mock.calls[0].arguments[2].timeout)
})

test('a valid answer without edit content remains a readable analysis', async t => {
  t.mock.method(axios, 'post', async () => ({
    status: 200,
    data: geminiReply({ answer: 'Read src/app.js.' }),
  }))
  assert.deepEqual(await askProvider('gemini', { prompt: 'Explain the file.' }), {
    answer: 'Read src/app.js.',
    content: null,
  })
})

test('Claude and OpenAI replies use the same answer validation', async t => {
  const value = { answer: 'Reviewed the code.', content: 'const updated = true;' }
  t.mock.method(axios, 'post', async url => ({
    status: 200,
    data: url.includes('anthropic.com')
      ? { content: [{ type: 'text', text: JSON.stringify(value) }] }
      : { output: [{ content: [{ type: 'output_text', text: JSON.stringify(value) }] }] },
  }))
  for (const provider of ['claude', 'openai']) {
    assert.deepEqual(
      await askProvider(
        provider,
        { prompt: 'Review.' },
        { apiKey: 'personal-api-key-for-tests', model: 'personal-model' }
      ),
      value
    )
  }
})

test('empty, malformed, blocked, and truncated responses produce actionable errors', async t => {
  const cases = [
    ['blank answer', geminiReply({ answer: '   ', content: null }), /usable answer/],
    ['missing answer', geminiReply({ content: null }), /usable answer/],
    [
      'malformed JSON',
      { candidates: [{ content: { parts: [{ text: '{broken JSON' }] } }] },
      /usable answer/,
    ],
    [
      'output length limit',
      geminiReply({ answer: 'Partial', content: null }, 'MAX_TOKENS'),
      /length limit/,
    ],
    ['blocked response', { promptFeedback: { blockReason: 'SAFETY' } }, /blocked/],
  ]
  for (const [name, data, message] of cases) {
    await t.test(name, async context => {
      context.mock.method(axios, 'post', async () => ({ status: 200, data }))
      await assert.rejects(
        askProvider('gemini', { prompt: 'Review.' }),
        error => error.status === 502 && message.test(error.publicMessage)
      )
    })
  }
})

test('rate limits, provider outages, and request timeouts retain clear failure states', async t => {
  for (const [status, expected] of [
    [429, 429],
    [503, 503],
    [401, 502],
  ]) {
    await t.test('HTTP ' + status, async context => {
      const post = context.mock.method(axios, 'post', async () => ({ status, data: {} }))
      await assert.rejects(
        askProvider('gemini', { prompt: 'Review.' }),
        error => error.status === expected && Boolean(error.publicMessage)
      )
      assert.equal(post.mock.calls.length, status === 503 ? 2 : 1)
    })
  }
  await t.test('timeout', async context => {
    context.mock.method(axios, 'post', async () => {
      throw new axios.AxiosError('timeout', 'ECONNABORTED')
    })
    await assert.rejects(
      askProvider('gemini', { prompt: 'Review.' }),
      error => error.status === 504 && /too long/.test(error.publicMessage)
    )
  })
})
