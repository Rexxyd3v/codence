import { useEffect, useState } from 'react'
import { Brand, Button, Icon, Spinner } from '../components/ui.jsx'
import AuthBackdrop from '../components/AuthBackdrop.jsx'
import AnimatedLogo from '../components/AnimatedLogo.jsx'
import AuthFeedback from '../components/AuthFeedback.jsx'
import {
  auth,
  authMessage,
  login,
  loginWithGoogle,
  register,
  resendVerificationEmail,
  resetPassword,
} from '../services/firebase.js'

export const authPages = ['sign-in', 'google', 'email', 'create-account', 'reset-password']

const passwordChecks = [
  { id: 'length', label: 'At least 8 characters', test: value => value.length >= 8 },
  { id: 'upper', label: 'An uppercase letter', test: value => /[A-Z]/.test(value) },
  { id: 'lower', label: 'A lowercase letter', test: value => /[a-z]/.test(value) },
  { id: 'number', label: 'A number', test: value => /\d/.test(value) },
  { id: 'symbol', label: 'A symbol (for example !, @, or #)', test: value => /[^A-Za-z0-9]/.test(value) },
]

function passwordStrength(value) {
  if (!value) return { label: 'Not entered', tone: 'empty', score: 0, met: [] }
  const met = passwordChecks.map(rule => rule.test(value))
  const count = met.filter(Boolean).length
  if (count <= 2 || value.length < 8) return { label: 'Weak', tone: 'weak', score: Math.max(1, count), met }
  if (count === 3) return { label: 'Fair', tone: 'fair', score: 3, met }
  if (count === 4) return { label: 'Good', tone: 'good', score: 4, met }
  return { label: 'Strong', tone: 'strong', score: 5, met }
}

function PasswordStrength({ id, password }) {
  const { label, tone, score, met } = passwordStrength(password)
  return (
    <div id={id} className="auth-strength" data-tone={tone}>
      <div className="auth-strength-header">
        <strong>Password strength</strong>
        <span className="auth-strength-status" aria-live="polite">{label}</span>
      </div>
      <div className="auth-strength-track" aria-hidden="true">
        <div className="auth-strength-fill" style={{ width: `${(score / passwordChecks.length) * 100}%` }} />
      </div>
      <ul className="auth-strength-list">
        {passwordChecks.map((rule, index) => {
          const passed = Boolean(met[index])
          return (
            <li key={rule.id} className={passed ? 'is-met' : undefined}>
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                {passed ? (
                  <>
                    <circle cx="8" cy="8" r="7" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.4" />
                    <path d="M5 8.2 7 10.2 11.2 6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </>
                ) : (
                  <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.3" />
                )}
              </svg>
              <span>{rule.label}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export default function Auth({ page, invitation }) {
  const creating = page === 'create-account'
  const resetting = page === 'reset-password'
  const signingIn = !creating && !resetting
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [errorTitle, setErrorTitle] = useState('')
  const [verificationEmail, setVerificationEmail] = useState('')
  const [resendCooldown, setResendCooldown] = useState(0)
  const [unverifiedIdentifier, setUnverifiedIdentifier] = useState('')
  const [passwordValue, setPasswordValue] = useState('')

  useEffect(() => {
    if (resendCooldown <= 0) return
    const timer = setTimeout(() => setResendCooldown(value => value - 1), 1000)
    return () => clearTimeout(timer)
  }, [resendCooldown])

  async function run(action, work) {
    setError('')
    setErrorTitle('')
    setNotice('')
    setUnverifiedIdentifier('')
    setBusy(action)
    try {
      await work()
    } catch (error) {
      setError(authMessage(error))
      if (error.code === 'codence/email-unverified' || error.status === 403) {
        setUnverifiedIdentifier(error.email || error.identifier || '')
      }
      if (resetting) {
        setErrorTitle(error.status === 400 ? 'Invalid email address'
          : error.status === 422 ? 'Password reset unavailable' : 'Could not request a reset')
      }
    } finally {
      setBusy('')
    }
  }

  function submit(event) {
    event.preventDefault()
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    run('form', async () => {
      if (resetting) {
        const email = fields.email.trim()
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
          throw Object.assign(new Error('Enter a valid email address.'), { status: 400 })
        await resetPassword(email)
        setNotice('Check your inbox or spam folder for the reset link.')
      } else if (creating) {
        const result = await register({ ...fields, email: fields.email.trim() })
        setVerificationEmail(result.email)
        setResendCooldown(60)
      } else {
        const identifier = fields.identifier.trim()
        try {
          await login(identifier, fields.password)
        } catch (err) {
          if (err.status === 403 && !err.identifier) err.identifier = identifier
          throw err
        }
      }
    })
  }

  return (
    <div className={signingIn ? 'auth auth-sign-in' : 'auth'}>
      <header className="auth-header">
        <a href="#sign-in" aria-label="Codence sign in">
          <Brand />
        </a>
      </header>
      <main className="auth-main">
        <AuthBackdrop />
        <section className="auth-box auth-email" aria-labelledby="auth-title">
          <div className="auth-mark auth-mark-small">
            <AnimatedLogo loading={Boolean(busy)} />
          </div>
          <div className="auth-intro">
            <h1 id="auth-title">
              {verificationEmail
                ? 'Verify your email'
                : creating
                  ? 'Create your account'
                  : resetting
                    ? 'Reset your password'
                    : 'Sign in to Codence'}
            </h1>
            <p>
              {verificationEmail
                ? `We sent a verification link to ${verificationEmail}.`
                : creating
                  ? 'Set up your profile to join a project.'
                  : resetting
                    ? 'Enter the email address you use for Codence.'
                    : invitation
                      ? 'Continue with Google or sign in to accept your project invitation.'
                      : 'Open your team’s code, changes, and tasks.'}
            </p>
          </div>
          {!auth && (
            <p className="auth-feedback" role="status">
              Firebase setup is required to sign in.
            </p>
          )}
          {verificationEmail ? (
            <div className="stack-form auth-form">
              <AuthFeedback tone="info" title="Check your inbox or spam">
                Open the verification link sent to <strong>{verificationEmail}</strong> to activate your account, then return here to sign in.
              </AuthFeedback>
              {notice && <AuthFeedback tone="info" title="Verification email sent">{notice}</AuthFeedback>}
              {error && <p className="auth-feedback form-error" role="alert">{error}</p>}
              <Button
                kind="secondary"
                busy={busy === 'resend'}
                disabled={Boolean(busy) || resendCooldown > 0}
                onClick={() =>
                  run('resend', async () => {
                    await resendVerificationEmail(verificationEmail)
                    setResendCooldown(60)
                    setNotice('A new verification link was sent. Check your inbox or spam folder.')
                  })
                }
              >
                {busy === 'resend'
                  ? 'Sending…'
                  : resendCooldown > 0
                    ? `Resend available in ${resendCooldown}s`
                    : 'Resend verification email'}
              </Button>
              <a className="button button-primary auth-action-link" href="#sign-in">
                Go to sign in
              </a>
            </div>
          ) : (
            <>
              {signingIn && invitation && (
                <button
                  type="button"
                  className="google-button"
                  aria-busy={busy === 'google'}
                  disabled={Boolean(busy)}
                  onClick={() => run('google', loginWithGoogle)}
                >
                  {busy === 'google' ? <Spinner /> : <Icon name="google" />}
                  {busy === 'google' ? 'Opening Google…' : 'Continue with Google'}
                </button>
              )}
              {signingIn && invitation && <div className="auth-divider"><span>or sign in with email</span></div>}
              <form className="stack-form auth-form" onSubmit={submit} noValidate={resetting} onChange={resetting ? () => { setError(''); setNotice(''); setErrorTitle('') } : undefined}>
            {creating && (
              <>
                <label>
                  Full name
                  <input name="name" autoComplete="name" maxLength={100} required />
                </label>
                <label>
                  Username
                  <input
                    name="username"
                    autoComplete="username"
                    placeholder="e.g. ben_cruz"
                    pattern="[A-Za-z0-9_]{3,30}"
                    title="3–30 letters, numbers, or underscores"
                    required
                  />
                </label>
              </>
            )}
            {signingIn ? (
              <label>
                Email or username
                <input
                  name="identifier"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="Enter your email or username"
                  maxLength={254}
                  required
                />
              </label>
            ) : (
              <label>
                Email
                <input
                  name="email"
                  type="email"
                  disabled={resetting && Boolean(busy)}
                  aria-invalid={resetting && Boolean(error)}
                  aria-describedby={resetting && error ? 'reset-email-error' : undefined}
                  autoComplete="email"
                  placeholder="you@example.com"
                  maxLength={254}
                  required
                />
              </label>
            )}
            {!resetting && (
              <label>
                Password
                <input
                  name="password"
                  type="password"
                  placeholder={creating ? 'At least 8 characters' : 'Enter your password'}
                  autoComplete={creating ? 'new-password' : 'current-password'}
                  minLength={creating ? 8 : undefined}
                  maxLength={128}
                  value={creating ? passwordValue : undefined}
                  onChange={creating ? event => setPasswordValue(event.target.value) : undefined}
                  aria-describedby={creating ? 'auth-password-strength' : undefined}
                  required
                />
              </label>
            )}
            {creating && <PasswordStrength id="auth-password-strength" password={passwordValue} />}
            {signingIn && (
              <a className="auth-forgot" href="#reset-password">
                Forgot password?
              </a>
            )}
            <Button kind="primary" type="submit" busy={busy === 'form'} disabled={Boolean(busy)}>
              {busy === 'form'
                ? resetting ? 'Requesting reset…' : 'Please wait…'
                : creating
                  ? 'Create account'
                  : resetting
                    ? 'Send reset link'
                    : 'Sign in'}
            </Button>
            </form>
            </>
          )}
          {!verificationEmail && resetting && error && <div id="reset-email-error" className="auth-notice-wrap"><AuthFeedback tone="error" title={errorTitle}>{error}</AuthFeedback></div>}
          {!verificationEmail && notice && (
            <AuthFeedback tone="info" title={resetting ? 'Reset request received' : 'Verification email sent'}>{notice}</AuthFeedback>
          )}
          {!verificationEmail && resetting && (
            <p className="auth-google-hint">Signed up with Google only? Use Continue with Google to sign in.</p>
          )}
          {!verificationEmail && !creating && !(signingIn && invitation) && (
            <>
              {signingIn && <div className="auth-divider"><span>or</span></div>}
              <button
                type="button"
                className="google-button"
                aria-busy={busy === 'google'}
                disabled={Boolean(busy)}
                onClick={() => run('google', loginWithGoogle)}
              >
                {busy === 'google' ? <Spinner /> : <Icon name="google" />}
                {busy === 'google' ? 'Opening Google…' : 'Continue with Google'}
              </button>
            </>
          )}
          {!verificationEmail && !resetting && error && (
            <div className="stack-form">
              <p className="auth-feedback form-error" role="alert">
                {error}
              </p>
              {unverifiedIdentifier && (
                <Button
                  kind="secondary"
                  busy={busy === 'resend'}
                  disabled={Boolean(busy)}
                  onClick={() =>
                    run('resend', async () => {
                      await resendVerificationEmail(unverifiedIdentifier)
                      setNotice('A new verification link was sent to your email.')
                    })
                  }
                >
                  {busy === 'resend' ? 'Sending…' : 'Resend verification email'}
                </Button>
              )}
            </div>
          )}
          {!verificationEmail && (
            <p className="auth-switch">
              {signingIn ? (
                <>
                  New to Codence? <a href="#create-account">Create an account</a>
                </>
              ) : (
                <a href="#sign-in">Back to sign in</a>
              )}
            </p>
          )}
        </section>
      </main>
    </div>
  )
}
