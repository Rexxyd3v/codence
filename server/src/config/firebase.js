import { applicationDefault, cert, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { fail } from '../services/validation.js'

let auth

export function googlePhotoURL(value) {
  if (typeof value !== 'string' || value.length > 2048) return null
  try {
    const url = new URL(value)
    if (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.port &&
      (url.hostname === 'googleusercontent.com' || url.hostname.endsWith('.googleusercontent.com'))
    )
      return url.href
  } catch {
    return null
  }
  return null
}

export function firebaseAdmin() {
  if (auth) return auth
  const projectId = process.env.FIREBASE_PROJECT_ID
  if (!projectId) fail(503, 'Configure Firebase Admin in server/.env.')
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL
  const privateKey = process.env.FIREBASE_PRIVATE_KEY
  if (Boolean(clientEmail) !== Boolean(privateKey))
    fail(503, 'Set both Firebase service account values.')
  const credential = clientEmail
    ? cert({ projectId, clientEmail, privateKey: privateKey.replace(/\\n/g, '\n') })
    : applicationDefault()
  auth = getAuth(initializeApp({ projectId, credential }))
  return auth
}

export async function verifyFirebaseToken(token) {
  const service = firebaseAdmin()
  let decoded
  try {
    decoded = await service.verifyIdToken(token, true)
  } catch {
    fail(401, 'Your session expired or could not be verified. Sign in again.')
  }
  if (!decoded.email) fail(403, 'Sign in with a Firebase account that has an email address.')
  const signInProvider = decoded.firebase?.sign_in_provider || ''
  const hasGoogleAccount = signInProvider === 'google.com' || decoded.firebase?.identities?.['google.com']?.length
  const identity = {
    id: decoded.uid,
    email: decoded.email.toLowerCase(),
    name: (decoded.name?.trim() || decoded.email.split('@')[0]).slice(0, 100),
    photoURL: hasGoogleAccount ? googlePhotoURL(decoded.picture) : null,
    emailVerified: Boolean(decoded.email_verified),
  }
  return Object.defineProperties(identity, {
    authTime: { value: decoded.auth_time },
    signInProvider: { value: signInProvider },
  })
}
