import axios from 'axios'
import { fail } from './validation.js'

export async function sendPasswordReset(store, firebaseAuth, email) {
  const key = process.env.FIREBASE_WEB_API_KEY
  if (!key) fail(503, 'Password reset is not configured. Please contact the project owner.')
  const account = await store.byEmail(email)
  if (!account) fail(404, 'No Codence account uses this email address.')
  let user
  try {
    user = await firebaseAuth().getUserByEmail(email)
  } catch (error) {
    if (error.code === 'auth/user-not-found') fail(404, 'No Codence account uses this email address.')
    throw error
  }
  if (user.disabled) fail(403, 'This account is disabled. Please contact the project owner.')
  if (user.uid !== account.id) fail(503, 'This account needs its sign-in settings checked by the project owner.')

  const response = await axios.post(
    'https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=' + encodeURIComponent(key),
    { requestType: 'PASSWORD_RESET', email },
    { timeout: 12_000, validateStatus: () => true }
  ).catch(() => fail(502, 'Could not send the reset email. Please try again.'))
  const message = response.data?.error?.message
  const code = typeof message === 'string' ? message.split(' : ')[0] : ''
  if (code === 'EMAIL_NOT_FOUND') fail(404, 'No Codence account uses this email address.')
  if (code === 'INVALID_EMAIL') fail(400, 'Enter a valid email address.')
  if (response.status === 429 || ['TOO_MANY_ATTEMPTS_TRY_LATER', 'QUOTA_EXCEEDED'].includes(code))
    fail(429, 'Too many reset requests. Please try again later.')
  if (response.status < 200 || response.status >= 300)
    fail(502, 'Could not send the reset email. Please try again.')
}
