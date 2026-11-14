import { useEffect, useRef, useState } from 'react'
import { Avatar, Badge, Button, Heading } from '../components/ui.jsx'
import { prepareProfilePhoto } from '../data/profilePhoto.js'
import ConfirmDialog from '../components/ConfirmDialog.jsx'

export function Account({ user, updateUsername, updatePhoto, resendVerification, refreshAccount, deleteAccount }) {
  const [message, setMessage] = useState('')
  const [preview, setPreview] = useState('')
  const [photoError, setPhotoError] = useState('')
  const [photoBusy, setPhotoBusy] = useState(false)
  const [showDelete, setShowDelete] = useState(false)
  const photoInput = useRef(null)
  const hasCustomPhoto = user.photoURL?.startsWith('data:image/')
  const hasGooglePhoto = Boolean(user.googlePhotoURL)
  async function pickPhoto(event) {
    const selected = event.target.files[0]
    event.target.value = ''
    if (!selected) return
    setPhotoBusy(true)
    setPhotoError('')
    setMessage('')
    try { setPreview(await prepareProfilePhoto(selected)) }
    catch (error) { setPhotoError(error.message) }
    finally { setPhotoBusy(false) }
  }
  async function savePhoto(value) {
    setPhotoBusy(true)
    setPhotoError('')
    setMessage('')
    try {
      if (await updatePhoto(value)) {
        setPreview('')
        setMessage(value ? 'Profile photo saved.' : hasGooglePhoto ? 'Google photo restored.' : 'Profile photo removed.')
      } else setPhotoError('Could not update your profile photo. Please try again.')
    } finally { setPhotoBusy(false) }
  }
  return (
    <>
      <Heading
        label="Your account"
        title="Profile"
        description="Manage your profile photo and sign-in details."
      />
      <div className="form-grid">
        <section className="panel padded stack-form">
          <h2>Profile photo</h2>
          <div className="profile-photo-details">
            <div className="profile-photo-preview"><Avatar name={user.name} photoURL={preview || user.photoURL} /></div>
            <div className="stack-form">
              <div>
                <strong>{user.name}</strong>
                <p className="muted">{hasGooglePhoto
                  ? 'Your Google photo is the default. You can upload a different photo for Codence.'
                  : 'Your team will see this photo in comments and across the workspace.'}</p>
              </div>
              <input ref={photoInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={pickPhoto} disabled={photoBusy} />
              <div className="actions">
                <Button icon="upload" disabled={photoBusy} onClick={() => photoInput.current.click()}>{preview ? 'Choose another photo' : 'Upload photo'}</Button>
                {preview && <>
                  <Button icon="check" kind="primary" disabled={photoBusy} busy={photoBusy} onClick={() => savePhoto(preview)}>Save photo</Button>
                  <Button disabled={photoBusy} onClick={() => setPreview('')}>Cancel</Button>
                </>}
                {!preview && hasCustomPhoto && (
                  <Button disabled={photoBusy} onClick={() => savePhoto(null)}>
                    {hasGooglePhoto ? 'Use Google photo' : 'Remove photo'}
                  </Button>
                )}
              </div>
              <small>PNG, JPEG, or WebP, up to 5 MB. Photos are cropped to a square.</small>
            </div>
          </div>
          {photoError && <p className="form-error" role="alert">{photoError}</p>}
        </section>
        <form
          className="panel padded stack-form"
          onSubmit={async event => {
            event.preventDefault()
            const username = new FormData(event.currentTarget).get('username')
            if (await updateUsername(username)) setMessage('Username saved.')
          }}
        >
          <h2>Sign-in details</h2>
          {user.signInMethods?.length > 0 && (
            <div className="profile-sign-in-methods">
              <strong>Sign-in methods</strong>
              <div className="actions">
                {user.signInMethods.map(method => <Badge key={method}>{method}</Badge>)}
              </div>
              {user.signInMethods.length === 1 && user.signInMethods[0] === 'Google' && (
                <small className="muted">Use Continue with Google to access Codence. Manage your password in your Google Account.</small>
              )}
            </div>
          )}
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
          <div className="actions">
            <Button kind="primary" type="submit">
              Save username
            </Button>
          </div>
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
        </form>
      </div>
      {message && <p className="notice profile-status" role="status">{message}</p>}
      {deleteAccount && (
        <section className="panel padded account-delete-panel">
          <div className="panel-heading">
            <div>
              <h2>Delete account</h2>
              <p className="muted">Permanently remove your Codence profile and sign-in.</p>
            </div>
            <Button kind="danger" onClick={() => setShowDelete(true)}>Delete account</Button>
          </div>
        </section>
      )}
      {showDelete && <AccountDeletionDialog user={user} remove={deleteAccount} dismiss={() => setShowDelete(false)} />}
    </>
  )
}

function AccountDeletionDialog({ user, remove, dismiss }) {
  const hasPassword = user.signInMethods?.includes('Email and password')
  const hasGoogle = user.signInMethods?.includes('Google')
  const [method, setMethod] = useState(hasPassword ? 'password' : 'google')
  const [error, setError] = useState(null)

  return (
    <ConfirmDialog
      title="Permanently delete your Codence account?"
      confirmLabel={method === 'google' ? 'Verify with Google and delete' : 'Delete account'}
      dismiss={dismiss}
      confirm={async fields => {
        setError(null)
        try {
          await remove({ method, password: fields.get('password') })
        } catch (error) {
          setError({ message: error.message, projects: error.data?.ownedProjects })
          return false
        }
      }}
      fields={<>
        {hasPassword && hasGoogle && (
          <label>
            Confirm your identity with
            <select value={method} onChange={event => setMethod(event.target.value)}>
              <option value="password">Codence password</option>
              <option value="google">Google</option>
            </select>
          </label>
        )}
        {method === 'password' && (
          <label>
            Current password
            <input name="password" type="password" autoComplete="current-password" maxLength={128} required />
          </label>
        )}
        {error && (
          <div className="form-error" role="alert">
            <p>{error.message}</p>
            {Array.isArray(error.projects) && error.projects.length > 0 && (
              <ul>{error.projects.map((name, index) => <li key={index}>{name}</li>)}</ul>
            )}
          </div>
        )}
      </>}
    >
      <p>This removes your profile, project memberships, unpublished drafts, and saved AI keys. Published code and shared discussions stay in their projects.</p>
      <p>If you are the only owner of a project, assign another owner in Members before deleting your account.</p>
      {method === 'google' && <p>Google will ask you to verify your identity. Your Google Account stays active.</p>}
    </ConfirmDialog>
  )
}

export function JoinProject({ user, join, go, invitation, loadInvitation }) {
  const [preview, setPreview] = useState({ loading: true, details: null, error: '' })
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setPreview({ loading: true, details: null, error: '' })
    loadInvitation(invitation, controller.signal)
      .then(details => { if (!controller.signal.aborted) setPreview({ loading: false, details, error: '' }) })
      .catch(error => { if (!controller.signal.aborted) setPreview({ loading: false, details: null, error: error.message }) })
    return () => controller.abort()
  }, [invitation, loadInvitation, retry])
  const details = preview.details
  return (
    <>
      <Heading
        label="Project access"
        title={details ? 'Join ' + details.project.name : 'Join a project'}
        description={'Accept this invitation as ' + user.email + '.'}
      />
      <div className="panel padded stack-form">
        {preview.loading && <p role="status">Checking invitation…</p>}
        {details && <div className="invitation-sender">
          <Avatar name={details.inviter?.name || 'Project owner'} photoURL={details.inviter?.photoURL} />
          <div><small>Invited by</small><strong>{details.inviter?.name || 'A project owner'}</strong><p className="muted">You will join with {details.role} access.</p></div>
        </div>}
        {preview.error && <><p role="alert" className="form-error">{preview.error}</p><Button onClick={() => setRetry(value => value + 1)}>Retry</Button></>}
        <div className="actions form-actions">
          <Button onClick={() => go('projects')}>Back to projects</Button>
          <Button kind="primary" icon="check" onClick={join} disabled={!details || preview.loading}>
            Accept invitation
          </Button>
        </div>
      </div>
    </>
  )
}
