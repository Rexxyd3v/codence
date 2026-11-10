import { useState } from 'react'
import { Brand, Button, Icon, Spinner } from '../components/ui.jsx'
import AuthBackdrop from '../components/AuthBackdrop.jsx'
import AnimatedLogo from '../components/AnimatedLogo.jsx'
import AuthFeedback from '../components/AuthFeedback.jsx'
import { student } from '../data/demo.js'
import {
  auth,
  authMessage,
  demoMode,
  login,
  loginWithGoogle,
  register,
  resetPassword,
} from '../services/firebase.js'

export const authPages = ['sign-in', 'google', 'email', 'create-account', 'reset-password']

export default function Auth({ page, signIn }) {
  const creating = page === 'create-account'
  const resetting = page === 'reset-password'
  const signingIn = !creating && !resetting
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [errorTitle, setErrorTitle] = useState('')

  async function run(action, work) {
    setError('')
    setErrorTitle('')
    setNotice('')
    setBusy(action)
    try {
      await work()
    } catch (error) {
      setError(authMessage(error))
      if (resetting) setErrorTitle(
        error.data?.code === 'GOOGLE_SIGN_IN_REQUIRED' ? 'Use Google sign-in'
          : error.data?.code === 'PASSWORD_SIGN_IN_REQUIRED' ? 'Use your connected sign-in method'
            : error.status === 404 ? 'Account not found'
              : error.status === 400 ? 'Invalid email address' : 'Reset link not sent'
      )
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
        if (!demoMode) await resetPassword(email)
        setNotice(
          demoMode
            ? 'Password reset is simulated in demo mode.'
            : `Check ${email} for your reset link. If it’s not in your inbox, check Spam.`
        )
      } else if (demoMode) {
        signIn({
          ...student,
          name: fields.name?.trim() || student.name,
          email: fields.email || student.email,
        })
      } else if (creating) {
        await register({ ...fields, email: fields.email.trim() })
      } else {
        await login(fields.identifier.trim(), fields.password)
      }
    })
  }

  return (
    <div className="auth">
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
              {creating
                ? 'Create your account'
                : resetting
                  ? 'Reset your password'
                  : 'Sign in to Codence'}
            </h1>
            <p>
              {creating
                ? 'Set up your profile to join a project.'
                : resetting
                  ? 'We’ll send a reset link to your email.'
                  : 'Open your team’s code, changes, and tasks.'}
            </p>
          </div>
          {demoMode && <p className="auth-mode">Local demo</p>}
          {!demoMode && !auth && (
            <p className="auth-feedback" role="status">
              Firebase setup is required to sign in.
            </p>
          )}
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
                  required
                />
              </label>
            )}
            {signingIn && (
              <a className="auth-forgot" href="#reset-password">
                Forgot password?
              </a>
            )}
            <Button kind="primary" type="submit" busy={busy === 'form'} disabled={Boolean(busy)}>
              {busy === 'form'
                ? resetting ? 'Sending reset link…' : 'Please wait…'
                : creating
                  ? 'Create account'
                  : resetting
                    ? 'Send reset link'
                    : 'Sign in'}
            </Button>
          </form>
          {signingIn && (
            <>
              <div className="auth-divider">
                <span>or</span>
              </div>
              <button
                type="button"
                className="google-button"
                aria-busy={busy === 'google'}
                disabled={Boolean(busy)}
                onClick={() =>
                  run('google', async () => {
                    if (demoMode) signIn(student)
                    else await loginWithGoogle()
                  })
                }
              >
                {busy === 'google' ? <Spinner /> : <Icon name="google" />}
                {busy === 'google' ? 'Opening Google…' : 'Continue with Google'}
              </button>
            </>
          )}
          {resetting && error && <div id="reset-email-error" className="auth-notice-wrap"><AuthFeedback tone="error" title={errorTitle}>{error}</AuthFeedback></div>}
          {!resetting && error && (
            <p className="auth-feedback form-error" role="alert">
              {error}
            </p>
          )}
          {notice && (
            <AuthFeedback title={demoMode ? 'Demo preview' : 'Reset link sent'}>{notice}</AuthFeedback>
          )}
          <p className="auth-switch">
            {signingIn ? (
              <>
                New to Codence? <a href="#create-account">Create an account</a>
              </>
            ) : (
              <a href="#sign-in">Back to sign in</a>
            )}
          </p>
        </section>
      </main>
    </div>
  )
}
