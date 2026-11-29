import { Router } from 'express'
import axios from 'axios'
import { createHash, randomUUID } from 'node:crypto'
import { ipKeyGenerator, rateLimit } from 'express-rate-limit'
import { displayNameValue, emailAddress, fail, field, usernameValue } from '../services/validation.js'
import { firebaseAdmin, googlePhotoURL } from '../config/firebase.js'
import { profilePhoto } from '../services/profilePhoto.js'
import { passwordResetService, sendPasswordReset } from '../services/passwordReset.js'
import { isGmailConfigured, sendVerificationEmail } from '../services/emailVerification.js'

export function accountRoutes(store, authenticate, { firebaseAuth = firebaseAdmin, defer } = {}) {
  const router = Router()
  const limit = rateLimit({
    windowMs: 60_000,
    limit: 15,
    message: { error: 'Too many attempts. Try again in a minute.' },
  })

  function authAttempt(scope, identifier, windowSeconds, max) {
    const key = createHash('sha256').update(JSON.stringify([scope, identifier])).digest('hex')
    return store.allowAuthAttempt(key, windowSeconds, max)
  }

  async function sharedLimit(request, response, next) {
    if (!await authAttempt('ip', ipKeyGenerator(request.ip), 60, 15))
      fail(429, 'Too many attempts. Try again in a minute.')
    next()
  }

  router.post('/auth/password-reset', limit, sharedLimit, async (request, response) => {
    const email = emailAddress(request.body?.email)
    if (!await authAttempt('reset-email', email, 900, 3))
      fail(429, 'Too many reset attempts for this email. Try again in 15 minutes.')
    const service = await passwordResetService(store, firebaseAuth, email)
    if (!service)
      fail(422, 'Use an email with a Codence password. If you signed up with Google, use Continue with Google.')
    const delivery = sendPasswordReset(service, email).catch(error => {
      console.error('Password reset delivery failed:', error.status || 500)
    })
    defer(delivery)
    response.status(202).json({ requested: true })
  })

  router.post('/auth/register', limit, sharedLimit, async (request, response) => {
    const body = request.body || {}
    const email = emailAddress(body.email)
    const username = usernameValue(body.username)
    const name = field(body.name, 'Full name', 100)
    const password = body.password
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
      fail(400, 'Use a password with 8 to 128 characters.')
    }
    if (await store.byUsername(username)) fail(409, 'That username is already taken.')
    const service = firebaseAdmin()
    const id = randomUUID()
    try {
      await service.createUser({ uid: id, email, displayName: name, password })
    } catch (error) {
      if (error.code === 'auth/email-already-exists')
        fail(409, 'This email already has an account. Sign in or reset your password.')
      throw error
    }
    try {
      await store.register({ id, email, name, username })
    } catch (error) {
      await service
        .deleteUser(id)
        .catch(() => console.error('Could not roll back a Firebase registration.'))
      if (error.code === 'ER_DUP_ENTRY') fail(409, 'That username is already taken.')
      throw error
    }
    if (isGmailConfigured()) {
      try {
        await sendVerificationEmail(service, email)
      } catch (error) {
        await store
          .deleteAccount(id, () => service.deleteUser(id))
          .catch(() => console.error('Could not roll back registration after verification email failure.'))
        throw error
      }
      response.status(201).json({ created: true, verificationSentVia: 'gmail' })
      return
    }
    response.status(201).json({ created: true, verificationSentVia: 'firebase' })
  })

  router.post('/auth/verify-email/resend', limit, sharedLimit, async (request, response) => {
    const raw = typeof request.body?.identifier === 'string' ? request.body.identifier.trim() : ''
    if (!raw) fail(400, 'Enter your email address or username.')
    const service = firebaseAuth()
    let user = null
    if (raw.includes('@')) {
      const email = emailAddress(raw)
      if (!await authAttempt('verify-resend', email, 900, 3))
        fail(429, 'Too many verification attempts for this email. Try again in 15 minutes.')
      user = await service.getUserByEmail(email).catch(() => null)
    } else {
      const username = usernameValue(raw)
      if (!await authAttempt('verify-resend', username, 900, 3))
        fail(429, 'Too many verification attempts. Try again in 15 minutes.')
      const profile = await store.byUsername(username)
      if (profile) user = await service.getUser(profile.id).catch(() => null)
    }
    if (!user || user.disabled || user.emailVerified) {
      response.status(202).json({ requested: true, via: isGmailConfigured() ? 'gmail' : 'firebase' })
      return
    }
    if (isGmailConfigured()) {
      await sendVerificationEmail(service, user.email)
      response.status(202).json({ requested: true, via: 'gmail' })
      return
    }
    response.status(202).json({ requested: true, via: 'firebase' })
  })

  router.post('/auth/username', limit, sharedLimit, async (request, response) => {
    const { username, password } = request.body || {}
    const key = process.env.FIREBASE_WEB_API_KEY
    if (!key) fail(503, 'Set FIREBASE_WEB_API_KEY in server/.env to enable username sign-in.')
    if (typeof password !== 'string' || !password.length || password.length > 128)
      fail(400, 'Enter your password.')
    const identifier = usernameValue(username)
    if (!await authAttempt('username', identifier, 300, 10))
      fail(429, 'Too many sign-in attempts. Try again later.')
    const profile = await store.byUsername(identifier)
    if (!profile) fail(401, 'Incorrect username or password.')
    const service = firebaseAdmin()
    const account = await service.getUser(profile.id)
    const result = await axios
      .post(
        'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' +
          encodeURIComponent(key),
        {
          email: account.email,
          password,
          returnSecureToken: true,
        },
        {
          timeout: 12_000,
          responseType: 'json',
          transitional: { silentJSONParsing: false },
          validateStatus: () => true,
        }
      )
      .catch(() => fail(502, 'Firebase sign-in is temporarily unavailable.'))
    if (result.status === 429) fail(429, 'Too many sign-in attempts. Try again later.')
    if (result.status >= 500) fail(502, 'Firebase sign-in is temporarily unavailable.')
    if (result.status < 200 || result.status >= 300) fail(401, 'Incorrect username or password.')
    if (result.data?.localId !== profile.id) fail(401, 'Incorrect username or password.')
    if (!account.emailVerified)
      fail(403, 'Verify your email address first. Check your inbox for the verification link.')
    response.json({ token: await service.createCustomToken(profile.id) })
  })

  router.get('/me', authenticate, async (request, response) => {
    const profile = await store.syncUser(request.identity)
    response.json({ ...profile, emailVerified: request.identity.emailVerified })
  })

  router.get('/me/contributions', authenticate, async (request, response) => {
    const rawYear = request.query?.year
    const year = typeof rawYear === 'string' && /^\d{4}$/.test(rawYear) ? rawYear : 'last'
    if (year !== 'last') {
      const numeric = Number(year)
      if (numeric < 2000 || numeric > 2100) fail(400, 'Choose a valid year.')
    }
    response.json(await store.contributions(request.identity.id, year))
  })

  router.get('/users/search', authenticate, async (request, response) => {
    const query = typeof request.query?.q === 'string' ? request.query.q.slice(0, 80) : ''
    response.json({ users: await store.searchUsers(query) })
  })

  router.get('/users/:id/profile', authenticate, async (request, response) => {
    const rawYear = request.query?.year
    const year = typeof rawYear === 'string' && /^\d{4}$/.test(rawYear) ? rawYear : 'last'
    if (year !== 'last') {
      const numeric = Number(year)
      if (numeric < 2000 || numeric > 2100) fail(400, 'Choose a valid year.')
    }
    response.json(await store.publicProfile(request.params.id, year, request.identity.id))
  })

  router.patch('/me', authenticate, async (request, response) => {
    const body = request.body || {}
    const changes = {}
    if (Object.hasOwn(body, 'username')) changes.username = usernameValue(body.username)
    if (Object.hasOwn(body, 'displayName')) changes.displayName = displayNameValue(body.displayName)
    if (!Object.keys(changes).length) fail(400, 'Choose a profile detail to update.')
    await store.syncUser(request.identity)
    let firebaseAccount
    if (changes.displayName !== undefined) {
      const service = firebaseAuth()
      try {
        firebaseAccount = await service.getUser(request.identity.id)
        await service.updateUser(request.identity.id, { displayName: changes.displayName })
      } catch {
        fail(503, 'Could not update your workspace display name. Try again.')
      }
    }
    try {
      response.json(await store.updateProfile(request.identity.id, changes))
    } catch (error) {
      if (firebaseAccount) {
        await firebaseAuth().updateUser(request.identity.id, {
          displayName: firebaseAccount.displayName || request.identity.name,
        }).catch(() => console.error('Could not restore the Firebase display name after a profile update failed.'))
      }
      if (error.code === 'ER_DUP_ENTRY') fail(409, 'That username is already taken.')
      throw error
    }
  })
  router.delete('/me', authenticate, limit, async (request, response) => {
    const { id, authTime, signInProvider } = request.identity
    const now = Math.floor(Date.now() / 1000)
    if (!Number.isInteger(authTime) || authTime > now + 30 || now - authTime > 300 ||
        !['password', 'google.com'].includes(signInProvider))
      fail(403, 'Confirm your password or sign in with Google again to delete your account.')

    const service = firebaseAuth()
    await store.deleteAccount(id, async () => {
      try {
        await service.deleteUser(id)
      } catch (error) {
        if (error.code === 'auth/user-not-found') return
        console.error('Could not finish Firebase account deletion:', error.code || error.name)
        fail(503, 'The workspace profile was removed, but sign-in removal could not finish. Try Delete account again.')
      }
    })
    response.sendStatus(204)
  })
  router.put('/me/photo', authenticate, limit, async (request, response) => {
    const photoURL = profilePhoto(request.body?.photoURL)
    await store.syncUser(request.identity)
    response.json(await store.updateProfilePhoto(request.identity.id, photoURL))
  })
  router.delete('/me/photo', authenticate, limit, async (request, response) => {
    const { id, photoURL } = request.identity
    const account = await firebaseAuth().getUser(id)
    const google = account.providerData.find(provider => provider.providerId === 'google.com')
    const defaultPhoto = google
      ? googlePhotoURL(google.photoURL) || googlePhotoURL(photoURL)
      : null
    await store.syncUser(request.identity)
    response.json(await store.updateProfilePhoto(id, defaultPhoto))
  })
  return router
}
