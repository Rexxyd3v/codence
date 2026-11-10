import nodemailer from 'nodemailer'
import { fail } from './validation.js'
import { passwordResetEmail } from './passwordResetEmail.js'

function configuration() {
  const user = process.env.GMAIL_USER?.trim()
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, '')
  let app
  try {
    app = new URL(process.env.PASSWORD_RESET_APP_URL)
  } catch {
    fail(503, 'Password reset is not configured. Please contact the project owner.')
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(app.hostname)
  if (
    !user || !/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(user) || !pass || pass.length !== 16 ||
    (app.protocol !== 'https:' && !(app.protocol === 'http:' && local)) ||
    app.username || app.password || app.pathname !== '/' || app.search || app.hash
  ) fail(503, 'Password reset is not configured. Please contact the project owner.')
  return { user, pass, origin: app.origin }
}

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

export async function sendPasswordReset(store, firebaseAuth, email) {
  const account = await store.byEmail(email)
  if (!account) fail(404, 'No Codence account uses this email address.')
  const service = firebaseAuth()
  let user
  try {
    user = await service.getUserByEmail(email)
  } catch (error) {
    if (error.code === 'auth/user-not-found') fail(404, 'No Codence account uses this email address.')
    fail(502, 'Could not check this account. Please try again.')
  }
  if (user.disabled) fail(403, 'This account is disabled. Please contact the project owner.')
  if (user.uid !== account.id) fail(503, 'This account needs its sign-in settings checked by the project owner.')
  const providers = user.providerData || []
  if (!providers.some(provider => provider.providerId === 'password')) {
    if (providers.some(provider => provider.providerId === 'google.com'))
      fail(409, 'This account uses Google. Continue with Google to sign in.', { code: 'GOOGLE_SIGN_IN_REQUIRED' })
    fail(409, 'This account does not use a password. Sign in using its connected provider.', { code: 'PASSWORD_SIGN_IN_REQUIRED' })
  }
  const config = configuration()

  let generated
  try {
    generated = await service.generatePasswordResetLink(email)
  } catch (error) {
    if (error.code === 'auth/user-not-found') fail(404, 'No Codence account uses this email address.')
    if (error.code === 'auth/too-many-requests') fail(429, 'Too many reset requests. Please try again later.')
    fail(502, 'Could not create the reset link. Please try again.')
  }
  const link = codenceResetLink(generated, config.origin)
  // Email the code to its owner; never return it through the public reset endpoint.
  const transport = nodemailer.createTransport({
    host: 'smtp.gmail.com', port: 465, secure: true,
    auth: { user: config.user, pass: config.pass },
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000,
    disableFileAccess: true, disableUrlAccess: true,
  })
  let delivery
  try {
    delivery = await transport.sendMail({
      from: { name: 'Codence', address: config.user },
      to: email,
      ...passwordResetEmail(link),
    })
  } catch {
    fail(502, 'Could not send the reset email. Please try again or contact the project owner.')
  }
  if (!delivery.accepted?.some(address => address.toLowerCase() === email.toLowerCase()) || delivery.rejected?.length)
    fail(502, 'Could not send the reset email. Please try again or contact the project owner.')
}
