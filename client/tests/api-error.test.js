import assert from 'node:assert/strict'
import { test } from 'node:test'
import { apiErrorMessage } from '../src/services/apiError.js'

test('API errors keep text messages and unwrap nested error objects', () => {
  assert.equal(apiErrorMessage({ error: 'Sign in to continue.' }), 'Sign in to continue.')
  assert.equal(apiErrorMessage({ error: { code: 'UNAVAILABLE', message: 'Service unavailable.' } }), 'Service unavailable.')
})

test('malformed errors always have a readable message instead of object coercion', () => {
  for (const data of [undefined, null, '', '<html>Error</html>', { error: {} }, { error: { message: {} } }, { error: '[object Object]' }]) {
    const message = apiErrorMessage(data)
    assert.equal(typeof message, 'string')
    assert.match(message, /Codence API is unavailable/)
    assert.doesNotMatch(message, /\[object Object\]|<html>/)
  }
})

test('Vercel startup failures remain readable even when the response body is not JSON', () => {
  assert.equal(
    apiErrorMessage('A server error has occurred', { 'x-vercel-error': 'FUNCTION_INVOCATION_FAILED' }),
    'The Codence server could not start. Check the Vercel runtime logs.'
  )
})
