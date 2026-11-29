import { gmailConfiguration, sendGmail } from './gmail.js'
import { fail } from './validation.js'
import { verificationEmail } from './verificationEmail.js'

function codenceVerificationLink(generated, origin) {
  try {
    const firebaseLink = new URL(generated)
    const code = firebaseLink.searchParams.get('oobCode')
    if (firebaseLink.searchParams.get('mode') !== 'verifyEmail' || !code) throw new Error()
    const link = new URL(origin)
    link.searchParams.set('mode', 'verifyEmail')
    link.searchParams.set('oobCode', code)
    return link.href
  } catch {
    fail(502, 'Could not create the verification link. Please try again.')
  }
}

export function isGmailConfigured() {
  try {
    gmailConfiguration('')
    return true
  } catch {
    return false
  }
}

export async function sendVerificationEmail(service, email) {
  const config = gmailConfiguration(
    'Email verification is not configured on the server. Please contact the project owner.'
  )

  let generated
  try {
    generated = await service.generateEmailVerificationLink(email)
  } catch (error) {
    const code = error.code || error.errorInfo?.code || ''
    const message = String(error.message || '')
    console.error('Verification link generation failed:', code || message)
    if (code === 'auth/too-many-requests' || message.includes('TOO_MANY_ATTEMPTS_TRY_LATER'))
      fail(429, 'Verification email was just sent. Please wait a minute before requesting another.')
    fail(502, 'Could not create the verification link. Please try again.')
  }

  const link = codenceVerificationLink(generated, config.origin)
  await sendGmail(
    config,
    email,
    verificationEmail(link),
    'Could not send the verification email. Check that your email address is valid and try again.'
  )
}
