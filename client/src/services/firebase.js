import { initializeApp } from 'firebase/app'
import {
  getAuth,
  EmailAuthProvider,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  verifyPasswordResetCode,
  confirmPasswordReset,
  checkActionCode,
  applyActionCode,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  signInWithCustomToken,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth'
import { request } from './api.js'

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}
export const auth =
  Object.values(config).every(Boolean) ? getAuth(initializeApp(config)) : null

function getFirebase() {
  if (!auth)
    throw new Error('Firebase is not configured. Follow the setup instructions in README.md.')
  return auth
}

export function watchAccount(callback) {
  return onAuthStateChanged(getFirebase(), callback)
}

export async function login(identifier, password) {
  const service = getFirebase()
  if (identifier.includes('@')) {
    const { user } = await signInWithEmailAndPassword(service, identifier, password)
    if (!user.emailVerified) {
      const email = user.email
      await signOut(service)
      throw Object.assign(
        new Error('Verify your email address first. Check your inbox or spam folder for the verification link.'),
        { code: 'codence/email-unverified', email }
      )
    }
  } else {
    const { token } = await request('/auth/username', {
      method: 'POST',
      body: { username: identifier, password },
    })
    await signInWithCustomToken(service, token)
  }
}

export async function register(fields) {
  const service = getFirebase()
  const result = await request('/auth/register', { method: 'POST', body: fields })
  if (result.verificationSentVia === 'firebase') {
    const { user } = await signInWithEmailAndPassword(service, fields.email, fields.password)
    try {
      await sendEmailVerification(user)
    } finally {
      await signOut(service)
    }
  }
  return { email: fields.email, verificationSentVia: result.verificationSentVia }
}

export function resendVerificationEmail(identifier) {
  return request('/auth/verify-email/resend', { method: 'POST', body: { identifier } })
}

export function loginWithGoogle() {
  return signInWithPopup(getFirebase(), new GoogleAuthProvider())
}

export async function deleteCurrentAccount(account, { method, password }) {
  if (!account || getFirebase().currentUser?.uid !== account.uid)
    throw new Error('Sign in again to delete your account.')

  try {
    if (method === 'google') {
      const provider = new GoogleAuthProvider()
      provider.setCustomParameters({ login_hint: account.email, prompt: 'select_account' })
      await reauthenticateWithPopup(account, provider)
    } else {
      await reauthenticateWithCredential(account, EmailAuthProvider.credential(account.email, password))
    }
    await account.getIdToken(true)
  } catch (error) {
    throw new Error(authMessage(error), { cause: error })
  }
  await request('/me', { method: 'DELETE', account })
}

export async function resetPassword(email) {
  getFirebase()
  return request('/auth/password-reset', { method: 'POST', body: { email } })
}

export async function verifyEmailAction(mode, code) {
  const service = getFirebase()
  if (mode === 'resetPassword') return verifyPasswordResetCode(service, code)
  const expected = { verifyEmail: 'VERIFY_EMAIL', recoverEmail: 'RECOVER_EMAIL' }[mode]
  const info = await checkActionCode(service, code)
  if (!expected || info.operation !== expected)
    throw Object.assign(new Error('This email link is invalid.'), { code: 'auth/invalid-action-code' })
  await applyActionCode(service, code)
  return info.data.email
}

export function finishPasswordReset(code, password) {
  return confirmPasswordReset(getFirebase(), code, password)
}

export async function verifyEmail() {
  await sendEmailVerification(getFirebase().currentUser)
}

export function logout() {
  return signOut(getFirebase())
}

export function authMessage(error) {
  const messages = {
    'auth/invalid-credential': 'Incorrect email or password.',
    'auth/user-not-found': 'Incorrect email or password.',
    'auth/wrong-password': 'Incorrect email or password.',
    'auth/user-mismatch': 'Choose the same Google account you use for Codence.',
    'auth/invalid-email': 'Enter a valid email address.',
    'auth/popup-closed-by-user': 'Google sign-in was cancelled.',
    'auth/popup-blocked': 'Allow pop-ups for Codence and try again.',
    'auth/unauthorized-domain': 'Add this site to Firebase Authentication authorized domains.',
    'auth/operation-not-allowed': 'Enable this sign-in method in Firebase Authentication.',
    'auth/account-exists-with-different-credential':
      'This email uses another sign-in method. Try your email and password.',
    'auth/too-many-requests': 'Too many attempts. Try again later.',
    'auth/network-request-failed': 'Could not reach Firebase. Check your connection and try again.',
    'auth/expired-action-code': 'This link has expired. Request a new link and try again.',
    'auth/invalid-action-code': 'This link is invalid or has already been used. Request a new link.',
    'auth/weak-password': 'Use a stronger password with at least 8 characters.',
    'auth/password-does-not-meet-requirements': 'This password does not meet the account security requirements. Try a stronger password.',
  }
  if (error.code?.startsWith('auth/'))
    return (
      messages[error.code] ||
      'Firebase could not complete this request. Check your configuration and try again.'
    )
  return error.message
}
