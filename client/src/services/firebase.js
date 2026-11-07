import { initializeApp } from 'firebase/app'
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithCustomToken,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth'
import { request } from './api.js'

export const demoMode = import.meta.env.VITE_DEMO_MODE === 'true'
const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}
export const auth =
  !demoMode && Object.values(config).every(Boolean) ? getAuth(initializeApp(config)) : null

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
    await signInWithEmailAndPassword(service, identifier, password)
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
  await request('/auth/register', { method: 'POST', body: fields })
  const { user } = await signInWithEmailAndPassword(service, fields.email, fields.password)
  await sendEmailVerification(user).catch(() => {})
}

export function loginWithGoogle() {
  return signInWithPopup(getFirebase(), new GoogleAuthProvider())
}

export async function resetPassword(email) {
  try {
    await sendPasswordResetEmail(getFirebase(), email)
  } catch (error) {
    if (error.code !== 'auth/user-not-found') throw error
  }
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
    'auth/invalid-email': 'Enter a valid email address.',
    'auth/popup-closed-by-user': 'Google sign-in was cancelled.',
    'auth/popup-blocked': 'Allow pop-ups for Codence and try again.',
    'auth/unauthorized-domain': 'Add this site to Firebase Authentication authorized domains.',
    'auth/operation-not-allowed': 'Enable this sign-in method in Firebase Authentication.',
    'auth/account-exists-with-different-credential':
      'This email uses another sign-in method. Try your email and password.',
    'auth/too-many-requests': 'Too many attempts. Try again later.',
    'auth/network-request-failed': 'Could not reach Firebase. Check your connection and try again.',
  }
  if (error.code?.startsWith('auth/'))
    return (
      messages[error.code] ||
      'Firebase could not complete this request. Check your configuration and try again.'
    )
  return error.message
}
