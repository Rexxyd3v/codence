import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import app from '../../api/index.mjs'

test('serverless startup and RSA signing keys work without native require(esm) support', () => {
  const script = `
    import assert from 'node:assert/strict';
    import { createRequire } from 'node:module';
    import { generateKeyPairSync, sign, verify } from 'node:crypto';
    await import('./api/index.mjs');
    const require = createRequire(new URL('./server/package.json', import.meta.url));
    const jwksClient = require('jwks-rsa');
    const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'test-key', use: 'sig', alg: 'RS256' };
    const client = jwksClient({ cache: false, fetcher: async () => ({ keys: [jwk] }) });
    const signingKey = await client.getSigningKey('test-key');
    const message = Buffer.from('header.payload');
    const signature = sign('RSA-SHA256', message, privateKey);
    assert(verify('RSA-SHA256', message, signingKey.getPublicKey(), signature));
    assert(!verify('RSA-SHA256', Buffer.from('tampered.payload'), signingKey.getPublicKey(), signature));
    await assert.rejects(client.getSigningKey('unknown-key'), /Unable to find a signing key/);
    console.log('startup-and-signing-keys-ok');
  `
  const output = execFileSync(process.execPath,
    ['--no-experimental-require-module', '--input-type=module', '-e', script],
    { cwd: fileURLToPath(new URL('../../', import.meta.url)), encoding: 'utf8', timeout: 15_000 }
  )
  assert.equal(output.trim(), 'startup-and-signing-keys-ok')
})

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
  assert.equal(health.headers.get('X-Content-Type-Options'), 'nosniff')
  assert.equal(health.headers.get('X-Frame-Options'), 'DENY')
  assert.equal(health.headers.get('Referrer-Policy'), 'strict-origin')
  assert.deepEqual(await health.json(), { status: 'ok', service: 'codence-api' })

  const projects = await fetch(origin + '/api/projects')
  assert.equal(projects.status, 401)
  assert.equal((await projects.json()).error, 'Sign in to continue.')

  const missing = await fetch(origin + '/api/does-not-exist')
  assert.equal(missing.status, 404)
  assert.match(missing.headers.get('content-type'), /application\/json/)
})
