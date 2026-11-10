import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import app from '../../api/index.mjs'

test('Vercel entry serves API health, requires sign-in, and keeps API errors in JSON', async t => {
  const server = app.listen(0, '127.0.0.1')
  t.after(() => new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve())
    server.closeAllConnections()
  }))
  await once(server, 'listening')
  const origin = `http://127.0.0.1:${server.address().port}`

  const health = await fetch(origin + '/api/health')
  assert.equal(health.status, 200)
  assert.deepEqual(await health.json(), { status: 'ok', service: 'codence-api' })

  const projects = await fetch(origin + '/api/projects')
  assert.equal(projects.status, 401)
  assert.equal((await projects.json()).error, 'Sign in to continue.')

  const missing = await fetch(origin + '/api/does-not-exist')
  assert.equal(missing.status, 404)
  assert.match(missing.headers.get('content-type'), /application\/json/)
})
