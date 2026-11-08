import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createInvitationLink, invitationBaseUrl, isLocalInvitationLink } from '../src/data/invitationLink.js'

test('copied links use the configured Vercel address even when the frontend is local', () => {
  const base = invitationBaseUrl(' https://codence-example.vercel.app/?old=query#files ', 'http://localhost:5173/#invite')
  const link = new URL(createInvitationLink(base, '12', 'test-token'))
  assert.equal(link.origin, 'https://codence-example.vercel.app')
  assert.equal(link.search, '')
  assert.equal(link.hash, '#join?project=12&token=test-token')
  assert.equal(isLocalInvitationLink(link.href), false)
})

test('deployed links automatically use the current app URL and local links are identified', () => {
  const base = invitationBaseUrl('', 'https://codence-example.vercel.app/subapp/?old=query#members')
  assert.equal(createInvitationLink(base, '1', 'abc'), 'https://codence-example.vercel.app/subapp/#join?project=1&token=abc')
  const local = invitationBaseUrl(undefined, 'http://localhost:5173/#invite')
  assert.equal(isLocalInvitationLink(createInvitationLink(local, '1', 'abc')), true)
  assert.equal(isLocalInvitationLink('http://127.0.0.1:5173/#join'), true)
  assert.equal(isLocalInvitationLink('http://[::1]:5173/#join'), true)
})

test('invitation URLs reject unsafe configuration and keep the token out of the server query', () => {
  for (const value of ['not a URL', 'javascript:alert(1)', 'https://user:password@example.com', 'http://example.com'])
    assert.throws(() => invitationBaseUrl(value, 'http://localhost:5173'))
  const link = new URL(createInvitationLink('https://codence-example.vercel.app', 'project&1', 'token&next=bad'))
  assert.equal(link.search, '')
  const values = new URLSearchParams(link.hash.slice('#join?'.length))
  assert.equal(values.get('project'), 'project&1')
  assert.equal(values.get('token'), 'token&next=bad')
  assert.equal(values.has('next'), false)
})
