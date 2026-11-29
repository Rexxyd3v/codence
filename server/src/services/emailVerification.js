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
    const code = String(error.code || error.errorInfo?.code || '')
    const message = String(error.message || error.errorInfo?.message || '')
    console.error('Verification link generation failed:', code || message)
    if (
      code === 'auth/too-many-requests' ||
      /TOO_MANY_ATTEMPTS|RESET_PASSWORD_EXCEED_LIMIT|QUOTA_EXCEEDED/i.test(message)
    ) {
      fail(
        429,
        'A verification email was just sent. Please check your inbox or spam folder, or wait 1 minute before requesting another.'
      )
    }
    fail(
      502,
      'We couldn’t send a new verification link right now. Please wait a minute, check your inbox or spam folder, and try again.'
    )
  }

  const link = codenceVerificationLink(generated, config.origin)
  await sendGmail(
    config,
    email,
    verificationEmail(link),
    'Could not send the verification email. Check that your email address is valid and try again.'
  )
}
