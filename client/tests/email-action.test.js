import assert from 'node:assert/strict'
import { test } from 'node:test'
import process from 'node:process'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { readEmailAction, validateNewPassword } from '../src/data/emailAction.js'

test('Firebase action links are recognized independently of sign-in and hash navigation', () => {
  assert.equal(readEmailAction('https://codence.example/#reset-password'), null)
  assert.deepEqual(readEmailAction('https://codence.example/?mode=resetPassword&oobCode=one-time-code&continueUrl=https%3A%2F%2Fevil.example%2F#overview'), { mode: 'resetPassword', code: 'one-time-code' })
  for (const mode of ['verifyEmail', 'recoverEmail'])
    assert.deepEqual(readEmailAction(`https://codence.example/?mode=${mode}&oobCode=code`), { mode, code: 'code' })
  assert.deepEqual(readEmailAction('https://codence.example/?mode=resetPassword'), { mode: 'resetPassword', code: '' })
})

test('new passwords require valid length and matching confirmation', () => {
  for (const password of ['', 'short', 'x'.repeat(129), undefined]) assert.match(validateNewPassword(password, password), /8 to 128/)
  assert.match(validateNewPassword('long-password', 'different'), /do not match/)
  assert.equal(validateNewPassword('long-password', 'long-password'), '')
})

test('email action SDK calls validate codes and preserve verification and recovery flows', async () => {
  const unused = ['GoogleAuthProvider', 'onAuthStateChanged', 'sendEmailVerification',
    'signInWithCustomToken', 'signInWithEmailAndPassword', 'signInWithPopup', 'signOut']
    .map(name => `export const ${name} = () => {};`).join('\n')
  const authStub = `
    ${unused}
    export const getAuth = () => ({});
    export const verifyPasswordResetCode = async (_auth, code) => {
      if (code === 'expired') throw Object.assign(new Error('Expired'), { code: 'auth/expired-action-code' });
      return 'member@example.com';
    };
    export const confirmPasswordReset = async (_auth, code, password) => { globalThis.confirmed = [code, password]; };
    export const checkActionCode = async (_auth, code) => ({
      operation: code === 'verify-code' ? 'VERIFY_EMAIL' : code === 'recover-code' ? 'RECOVER_EMAIL' : 'PASSWORD_RESET',
      data: { email: 'member@example.com' },
    });
    export const applyActionCode = async (_auth, code) => { globalThis.applied.push(code); };
  `
  const result = await build({
    stdin: { resolveDir: fileURLToPath(new URL('../', import.meta.url)), contents: `
      import assert from 'node:assert/strict';
      import { verifyEmailAction, finishPasswordReset, resetPassword } from './src/services/firebase.js';
      globalThis.applied = [];
      assert.equal(await verifyEmailAction('resetPassword', 'reset-code'), 'member@example.com');
      assert.equal(await verifyEmailAction('verifyEmail', 'verify-code'), 'member@example.com');
      assert.equal(await verifyEmailAction('recoverEmail', 'recover-code'), 'member@example.com');
      assert.deepEqual(globalThis.applied, ['verify-code', 'recover-code']);
      await assert.rejects(verifyEmailAction('verifyEmail', 'wrong-code'), error => error.code === 'auth/invalid-action-code');
      assert.deepEqual(globalThis.applied, ['verify-code', 'recover-code']);
      await assert.rejects(verifyEmailAction('resetPassword', 'expired'), error => error.code === 'auth/expired-action-code');
      await finishPasswordReset('reset-code', 'Preview-password-123');
      assert.deepEqual(globalThis.confirmed, ['reset-code', 'Preview-password-123']);
      await resetPassword('member@example.com');
      assert.deepEqual(globalThis.resetRequest, ['/auth/password-reset', { method: 'POST', body: { email: 'member@example.com' } }]);
    ` },
    bundle: true, platform: 'node', format: 'esm', write: false,
    define: { 'import.meta.env': JSON.stringify({ VITE_FIREBASE_API_KEY: 'test', VITE_FIREBASE_AUTH_DOMAIN: 'test', VITE_FIREBASE_PROJECT_ID: 'test', VITE_FIREBASE_APP_ID: 'test' }) },
    plugins: [{ name: 'firebase-action-test', setup(b) {
      b.onResolve({ filter: /^firebase\/(app|auth)$/ }, args => ({ path: args.path, namespace: 'firebase-test' }))
      b.onResolve({ filter: /^\.\/api\.js$/ }, () => ({ path: 'api', namespace: 'firebase-test' }))
      b.onLoad({ filter: /.*/, namespace: 'firebase-test' }, args => ({ contents: args.path === 'firebase/app'
        ? 'export const initializeApp = () => ({});'
        : args.path === 'api' ? 'export const request = async (...args) => { globalThis.resetRequest = args; return { sent: true }; };'
          : authStub, loader: 'js' }))
    } }],
  })
  execFileSync(process.execPath, ['--input-type=module', '-'], { input: result.outputFiles[0].text, stdio: ['pipe', 'pipe', 'pipe'] })
})
