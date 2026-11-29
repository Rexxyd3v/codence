import { useEffect, useState } from 'react'
import { Brand, Button, Spinner } from '../components/ui.jsx'
import AnimatedLogo from '../components/AnimatedLogo.jsx'
import AuthBackdrop from '../components/AuthBackdrop.jsx'
import AuthFeedback from '../components/AuthFeedback.jsx'
import { authMessage, finishPasswordReset, verifyEmailAction } from '../services/firebase.js'
import { validateNewPassword } from '../data/emailAction.js'

const supportedModes = ['resetPassword', 'verifyEmail', 'recoverEmail']

export default function EmailAction({ action, verify = verifyEmailAction, finish = finishPasswordReset }) {
  const [state, setState] = useState({ status: 'checking', email: '' })
  const [busy, setBusy] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const resetting = action.mode === 'resetPassword'

  useEffect(() => {
    let cancelled = false
    async function check() {
      try {
        if (!supportedModes.includes(action.mode) || !action.code)
          throw Object.assign(new Error('Invalid email link.'), { code: 'auth/invalid-action-code' })
        const email = await verify(action.mode, action.code)
        if (!cancelled) setState({ status: resetting ? 'ready' : 'complete', email })
      } catch (error) {
        if (!cancelled) setState({ status: 'invalid', email: '', message: authMessage(error) })
      }
    }
    document.documentElement.dataset.theme = 'dark'
    check()
    return () => { cancelled = true }
  }, [action.mode, action.code, resetting, verify])

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    const invalid = validateNewPassword(fields.password, fields.confirmation)
    setError(invalid)
    if (invalid) return
    setBusy(true)
    try {
      await finish(action.code, fields.password)
      setState(current => ({ ...current, status: 'complete' }))
    } catch (error) {
      setError(authMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const complete = state.status === 'complete'
  const title = state.status === 'invalid' ? 'This link is unavailable' : complete
    ? resetting ? 'Password updated' : action.mode === 'recoverEmail' ? 'Email restored' : 'Email verified'
    : resetting ? 'Set a new password' : action.mode === 'recoverEmail' ? 'Restore your email' : 'Verify your email'
  const description = complete ? 'Your account is ready. Continue to Codence.'
    : resetting ? 'Choose a strong password to get back to your workspace.' : 'Confirming your account securely.'

  return (
    <div className="auth auth-reset-action">
      <header className="auth-header"><a href="/#sign-in" aria-label="Codence sign in"><Brand /></a></header>
      <main className="auth-main">
        <AuthBackdrop />
        <section className="auth-box auth-email" aria-labelledby="email-action-title">
          <div className="auth-mark auth-mark-small"><AnimatedLogo animated={false} /></div>
          <div className="auth-intro"><h1 id="email-action-title">{title}</h1><p>{description}</p></div>
          {state.status === 'checking' && <p className="auth-link-check" role="status"><Spinner />Checking your link…</p>}
          {state.status === 'ready' && (
            <>
              <div className="auth-reset-account"><span>Resetting password for</span><strong>{state.email}</strong></div>
              <form className="stack-form auth-form" onSubmit={submit} noValidate onChange={() => setError('')}>
                <label>New password
                  <input name="password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" placeholder="At least 8 characters" minLength={8} maxLength={128} disabled={busy} required aria-describedby="password-guidance" />
                </label>
                <label>Confirm new password
                  <input name="confirmation" type={showPassword ? 'text' : 'password'} autoComplete="new-password" placeholder="Enter your new password again" maxLength={128} disabled={busy} required aria-invalid={Boolean(error)} aria-describedby={error ? 'reset-password-error' : undefined} />
                </label>
                <div className="auth-password-options"><span id="password-guidance">8–128 characters</span><button type="button" onClick={() => setShowPassword(value => !value)} aria-pressed={showPassword}>{showPassword ? 'Hide passwords' : 'Show passwords'}</button></div>
                {error && <div id="reset-password-error"><AuthFeedback tone="error" title="Password not updated">{error}</AuthFeedback></div>}
                <Button kind="primary" type="submit" busy={busy} disabled={busy}>{busy ? 'Updating password…' : 'Update password'}</Button>
              </form>
            </>
          )}
          {complete && <AuthFeedback title={title}>{resetting ? 'Your new password is saved. You can now sign in.' : action.mode === 'verifyEmail' ? 'Your email is verified. You can now sign in to Codence.' : 'Your email change has been confirmed.'}</AuthFeedback>}
          {state.status === 'invalid' && <AuthFeedback tone="error" title="Invalid or expired link">{state.message}</AuthFeedback>}
          {(complete || state.status === 'invalid') && <a className="button button-primary auth-action-link" href={state.status === 'invalid' ? '/#reset-password' : '/#sign-in'}>{state.status === 'invalid' ? 'Request a new link' : 'Back to sign in'}</a>}
          {!complete && <p className="auth-switch"><a href="/#sign-in">Back to sign in</a></p>}
        </section>
      </main>
    </div>
  )
}
