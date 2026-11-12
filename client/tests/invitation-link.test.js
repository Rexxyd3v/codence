import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createInvitationLink } from '../../shared/invitationLink.mjs'

test('emailed links open the deployed app and replace old routing parameters', () => {
  const link = new URL(createInvitationLink('https://codence-example.vercel.app/?old=query#files', '12', 'test-token'))
  assert.equal(link.origin, 'https://codence-example.vercel.app')
  assert.equal(link.search, '')
  assert.equal(link.hash, '#join?project=12&token=test-token')
})

test('invitation links encode routing values and keep the token out of the server query', () => {
  const link = new URL(createInvitationLink('https://codence-example.vercel.app', 'project&1', 'token&next=bad'))
  assert.equal(link.search, '')
  const values = new URLSearchParams(link.hash.slice('#join?'.length))
  assert.equal(values.get('project'), 'project&1')
  assert.equal(values.get('token'), 'token&next=bad')
  assert.equal(values.has('next'), false)
})
