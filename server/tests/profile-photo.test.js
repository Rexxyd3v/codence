import assert from 'node:assert/strict'
import { test } from 'node:test'
import { profilePhoto } from '../src/services/profilePhoto.js'
import { createApp } from '../src/app.js'

const photo = 'data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA'

test('profile photos accept small still WebP images and reject oversized or unsafe input', () => {
  assert.equal(profilePhoto(photo), photo)
  const tooWide = Buffer.from(photo.split(',')[1], 'base64')
  tooWide.writeUInt16LE(4000, 26)
  const animated = Buffer.alloc(30)
  animated.write('RIFF', 0); animated.writeUInt32LE(22, 4); animated.write('WEBPVP8X', 8)
  animated[20] = 2
  for (const value of [null, '', 'https://example.com/avatar.png', 'data:image/svg+xml;base64,PHN2Zz4=',
    'data:image/webp;base64,' + Buffer.from('not an image').toString('base64'),
    'data:image/webp;base64,' + tooWide.toString('base64'),
    'data:image/webp;base64,' + animated.toString('base64'),
    'data:image/webp;base64,' + Buffer.alloc(70_000).toString('base64')]) {
    assert.throws(() => profilePhoto(value), error => error.status === 400)
  }
})

test('photo upload is scoped to the signed-in account and Google photos stay managed by Google', async t => {
  const users = new Map([
    ['email', { id: 'email', name: 'Email member', username: 'member', photoURL: null }],
    ['other', { id: 'other', name: 'Other member', photoURL: null }],
    ['google', { id: 'google', name: 'Google member', photoURL: 'https://lh3.googleusercontent.com/photo' }],
  ])
  const store = {
    syncUser: async identity => users.get(identity.id),
    updateProfilePhoto: async (id, photoURL) => {
      users.set(id, { ...users.get(id), photoURL })
      return users.get(id)
    },
  }
  const server = await new Promise(resolve => {
    const listener = createApp({ store, verifyToken: async id => ({ id, signInProvider: id === 'google' ? 'google.com' : 'password' }) })
      .listen(0, '127.0.0.1', () => resolve(listener))
  })
  t.after(() => new Promise(resolve => server.close(resolve)))
  async function request(user, method, body, expected = 200, path = '/me/photo') {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
      method, headers: { ...(user ? { Authorization: 'Bearer ' + user } : {}), 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const data = await response.json()
    assert.equal(response.status, expected, JSON.stringify(data))
    return data
  }
  await request(null, 'PUT', { photoURL: photo }, 401)
  const saved = await request('email', 'PUT', { photoURL: photo, id: 'other' })
  assert.equal(saved.photoURL, photo)
  assert.equal(saved.username, 'member')
  assert.equal(users.get('other').photoURL, null)
  assert.equal((await request('email', 'GET', undefined, 200, '/me')).photoURL, photo)
  assert.equal((await request('email', 'GET', undefined, 200, '/me')).canUploadPhoto, true)
  assert.equal((await request('google', 'GET', undefined, 200, '/me')).canUploadPhoto, false)
  await request('email', 'PUT', { photoURL: 'not an image' }, 400)
  await request('google', 'PUT', { photoURL: photo }, 403)
  await request('google', 'DELETE', undefined, 403)
  assert.equal(users.get('google').photoURL, 'https://lh3.googleusercontent.com/photo')
  await request('email', 'DELETE')
  assert.equal(users.get('email').photoURL, null)
})
