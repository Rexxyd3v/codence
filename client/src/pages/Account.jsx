import { useState } from 'react'
import { Avatar, Button, Heading } from '../components/ui.jsx'

export function Account({ user, updateUsername, resendVerification, refreshAccount }) {
  const [message, setMessage] = useState('')
  return (
    <>
      <Heading
        label="Your account"
        title="Profile"
        description="Manage the username you use to sign in."
      />
      <form
        className="panel padded form-panel stack-form"
        onSubmit={async event => {
          event.preventDefault()
          const username = new FormData(event.currentTarget).get('username')
          if (await updateUsername(username)) setMessage('Username saved.')
        }}
      >
        <div className="actions">
          <Avatar name={user.name} photoURL={user.photoURL} />
          <strong>{user.name}</strong>
        </div>
        <label>
          Email
          <input value={user.email} readOnly />
        </label>
        <label>
          Username
          <input
            name="username"
            defaultValue={user.username || ''}
            pattern="[A-Za-z0-9_]{3,30}"
            maxLength={30}
            required
          />
        </label>
        <Button kind="primary" type="submit">
          Save username
        </Button>
        {!user.emailVerified && (
          <div className="actions">
            <Button
              onClick={async () => {
                if (await resendVerification()) setMessage('Verification link sent.')
              }}
            >
              Send verification link
            </Button>
            <Button onClick={refreshAccount}>Refresh verification</Button>
          </div>
        )}
        {message && <p role="status">{message}</p>}
      </form>
    </>
  )
}

export function JoinProject({ user, join, resendVerification, refreshAccount, go }) {
  const [message, setMessage] = useState('')
  return (
    <>
      <Heading
        label="Project access"
        title="Join a project"
        description={'Accept this invitation as ' + user.email + '.'}
      />
      <div className="panel padded form-panel stack-form">
        {user.emailVerified ? (
          <Button kind="primary" onClick={join}>
            Accept invitation
          </Button>
        ) : (
          <>
            <p>Verify your email first, then return here to accept the invitation.</p>
            <Button
              onClick={async () => {
                if (await resendVerification()) setMessage('Verification link sent.')
              }}
            >
              Send verification link
            </Button>
            <Button onClick={refreshAccount}>Refresh verification</Button>
          </>
        )}
        <Button onClick={() => go('projects')}>Back to projects</Button>
        {message && <p role="status">{message}</p>}
      </div>
    </>
  )
}
