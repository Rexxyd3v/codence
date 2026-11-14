import { gmailConfiguration, sendGmail } from './gmail.js'
import { fail } from './validation.js'
import { passwordResetEmail } from './passwordResetEmail.js'

function codenceResetLink(generated, origin) {
  try {
    const firebaseLink = new URL(generated)
    const code = firebaseLink.searchParams.get('oobCode')
    if (firebaseLink.searchParams.get('mode') !== 'resetPassword' || !code) throw new Error()
    // Carry over only the code; never follow a continueUrl or the request Host header.
    const link = new URL(origin)
    link.searchParams.set('mode', 'resetPassword')
    link.searchParams.set('oobCode', code)
    return link.href
  } catch {
    fail(502, 'Could not create the reset link. Please try again.')
  }
}

export async function passwordResetService(store, firebaseAuth, email) {
  const account = await store.byEmail(email)
  if (!account) return null
  const service = firebaseAuth()
  let user
  try {
    user = await service.getUserByEmail(email)
  } catch (error) {
    if (error.code === 'auth/user-not-found') return null
    fail(502, 'Could not check this account. Please try again.')
  }
  if (user.disabled || user.uid !== account.id ||
      !user.providerData?.some(provider => provider.providerId === 'password')) return null
  return service
}

export async function sendPasswordReset(service, email) {
  const config = gmailConfiguration('Password reset is not configured. Please contact the project owner.')

  let generated
  try {
    generated = await service.generatePasswordResetLink(email)
  } catch (error) {
    if (error.code === 'auth/user-not-found') return
    if (error.code === 'auth/too-many-requests') fail(429, 'Too many reset requests. Please try again later.')
    fail(502, 'Could not create the reset link. Please try again.')
  }
  const link = codenceResetLink(generated, config.origin)
  await sendGmail(config, email, passwordResetEmail(link),
    'Could not send the reset email. Please try again or contact the project owner.')
}
