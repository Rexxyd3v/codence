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

test('Gemini diff review requests a review response and sends both selected versions', async t => {
  const review = { path: 'scores.py', before: ['score = 1'], after: ['score = 5'] }
  const expected = { summary: 'The score increased.', findings: [], tests: ['Check the initial score.'] }
  t.mock.method(axios, 'post', async (_url, body) => {
    assert.deepEqual(body.generationConfig.responseJsonSchema.required, ['summary', 'findings', 'tests'])
    assert.deepEqual(JSON.parse(body.contents[0].parts[0].text), review)
    return { status: 200, data: geminiReply(expected) }
  })
  assert.deepEqual(await askProvider('gemini', { review }), expected)
})

test('selected-line requests give the provider the original range and a replacement-only contract', async t => {
  t.mock.method(axios, 'post', async (_url, body) => {
    assert.deepEqual(JSON.parse(body.contents[0].parts[0].text), {
      prompt: 'Refactor this.', file: { path: 'scores.py', content: 'score = 1', startLine: 7, endLine: 7 },
    })
    assert.match(body.systemInstruction.parts[0].text, /replacement for the selected lines only/)
    return { status: 200, data: geminiReply({ answer: 'Use a constant.', content: 'STARTING_SCORE = 1' }) }
  })
  const result = await askProvider('gemini', {
    prompt: 'Refactor this.', path: 'scores.py', content: 'score = 1',
    selection: { startLine: 7, endLine: 7, canDraft: true },
  })
  assert.equal(result.content, 'STARTING_SCORE = 1')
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

test('OpenAI JSON mode includes a developer JSON directive in input for ordinary code questions', async t => {
  const post = t.mock.method(axios, 'post', async (_url, body) => {
    assert.equal(body.text.format.type, 'json_object')
    assert(Array.isArray(body.input))
    assert.equal(body.input[0].role, 'developer')
    assert.match(body.input[0].content, /JSON/)
    assert.equal(body.input[1].role, 'user')
    assert.deepEqual(JSON.parse(body.input[1].content), {
      prompt: 'Explain this function.', file: { path: 'main.py', content: 'print("Hello")' },
    })
    return { status: 200, data: { output: [{ content: [{ type: 'output_text', text: '{"answer":"Prints Hello.","content":null}' }] }] } }
  })
  const result = await askProvider('openai', {
    prompt: 'Explain this function.', path: 'main.py', content: 'print("Hello")',
  }, { apiKey: 'personal-api-key-for-tests', model: 'saved-user-model' })
  assert.equal(result.answer, 'Prints Hello.')
  assert.equal(post.mock.calls[0].arguments[1].model, 'saved-user-model')
  assert.equal(post.mock.calls[0].arguments[1].store, false)
})

test('OpenAI billing failures give actionable errors and are never retried as temporary rate limits', async t => {
  const cases = [
    ['credit_balance_exhausted', 'insufficient_quota', /credit balance is empty/],
    ['project_spend_limit_exceeded', 'insufficient_quota', /spending or usage limit/],
    ['organization_spend_limit_exceeded', 'insufficient_quota', /spending or usage limit/],
    ['organization_usage_limit_exceeded', 'insufficient_quota', /spending or usage limit/],
    ['insufficient_quota', 'insufficient_quota', /credits, billing, and project limits/],
    [null, 'insufficient_quota', /credits, billing, and project limits/],
    ['rate_limit_exceeded', 'rate_limit_error', /Try again later/],
  ]
  for (const [code, type, message] of cases) {
    await t.test(code || 'quota type', async context => {
      const post = context.mock.method(axios, 'post', async () => ({
        status: 429, data: { error: { code, type, message: 'Do not expose upstream secrets: sk-test-private' } },
      }))
      await assert.rejects(askProvider('openai', { prompt: 'Explain.' }, {
        apiKey: 'personal-api-key-for-tests', model: 'saved-user-model',
      }), error => error.status === 429 && message.test(error.publicMessage) && !error.publicMessage.includes('sk-test-private'))
      assert.equal(post.mock.calls.length, 1)
    })
  }
})

test('all providers preserve a requested new file and advertise the review-only contract', async t => {
  const value = {
    answer: 'Review this new Python file.', content: null,
    newFile: { path: 'src/main.py', content: 'print("Hello")\n' },
  }
  const post = t.mock.method(axios, 'post', async url => ({
    status: 200,
    data: url.includes('googleapis.com') ? geminiReply(value) : url.includes('anthropic.com')
      ? { content: [{ type: 'text', text: JSON.stringify(value) }] }
      : { output: [{ content: [{ type: 'output_text', text: JSON.stringify(value) }] }] },
  }))
  for (const provider of ['gemini', 'claude', 'openai']) {
    assert.deepEqual(await askProvider(provider, {
      prompt: 'Create src/main.py', project: {}, allowCreate: true,
    }, { apiKey: 'personal-key-for-tests', model: 'test-model' }), value)
    const body = post.mock.calls.at(-1).arguments[1]
    const instructions = body.systemInstruction?.parts[0].text || body.system || body.instructions
    assert.match(instructions, /explicitly requests creating a new file/)
    assert.match(instructions, /drafts for human review/)
  }
})

test('malformed or ambiguous new-file provider responses are rejected', async t => {
  for (const value of [
    { newFile: { path: 'main.py' } },
    { newFile: [{ path: 'main.py', content: 'new' }] },
    { newFile: { path: 'main.py', content: 123 } },
    { content: 'edited', newFile: { path: 'main.py', content: 'new' } },
  ]) {
    await t.test(JSON.stringify(value), async context => {
      context.mock.method(axios, 'post', async () => ({
        status: 200, data: geminiReply({ answer: 'Proposed file', ...value }),
      }))
      await assert.rejects(askProvider('gemini', { prompt: 'Create a file', allowCreate: true }),
        error => error.status === 502)
    })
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
