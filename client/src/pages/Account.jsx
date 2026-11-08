import { useEffect, useRef, useState } from 'react'
import { Avatar, Button, Heading } from '../components/ui.jsx'
import { prepareProfilePhoto } from '../data/profilePhoto.js'

export function Account({ user, updateUsername, updatePhoto, resendVerification, refreshAccount }) {
  const [message, setMessage] = useState('')
  const [preview, setPreview] = useState('')
  const [photoError, setPhotoError] = useState('')
  const [photoBusy, setPhotoBusy] = useState(false)
  const photoInput = useRef(null)
  async function pickPhoto(event) {
    const selected = event.target.files[0]
    event.target.value = ''
    if (!selected) return
    setPhotoBusy(true)
    setPhotoError('')
    try { setPreview(await prepareProfilePhoto(selected)) }
    catch (error) { setPhotoError(error.message) }
    finally { setPhotoBusy(false) }
  }
  async function savePhoto(value) {
    setPhotoBusy(true)
    setPhotoError('')
    try {
      if (await updatePhoto(value)) {
        setPreview('')
        setMessage(value ? 'Profile photo saved.' : 'Profile photo removed.')
      } else setPhotoError('Your photo was not saved. Please try again.')
    } finally { setPhotoBusy(false) }
  }
  return (
    <>
      <Heading
        label="Your account"
        title="Profile"
        description="Manage your profile photo and sign-in details."
      />
      <section className="panel padded form-panel stack-form profile-photo-panel">
        <h2>Profile photo</h2>
        <div className="profile-photo-details">
          <div className="profile-photo-preview"><Avatar name={user.name} photoURL={preview || user.photoURL} /></div>
          <div className="stack-form">
            <div><strong>{user.name}</strong><p className="muted">{user.canUploadPhoto === false ? 'Your photo is managed by your Google account.' : 'Your team will see this photo in comments and across the workspace.'}</p></div>
            {user.canUploadPhoto !== false && <>
              <input ref={photoInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={pickPhoto} disabled={photoBusy} />
              <div className="actions">
                <Button icon="upload" disabled={photoBusy} onClick={() => photoInput.current.click()}>{preview ? 'Choose another photo' : 'Upload photo'}</Button>
                {preview && <><Button icon="check" kind="primary" disabled={photoBusy} busy={photoBusy} onClick={() => savePhoto(preview)}>Save photo</Button><Button disabled={photoBusy} onClick={() => setPreview('')}>Cancel</Button></>}
                {!preview && user.photoURL?.startsWith('data:image/') && <Button disabled={photoBusy} onClick={() => savePhoto(null)}>Remove photo</Button>}
              </div>
              <small>PNG, JPEG, or WebP, up to 5 MB. Photos are cropped to a square.</small>
            </>}
          </div>
        </div>
        {photoError && <p className="form-error" role="alert">{photoError}</p>}
        {message && <p role="status">{message}</p>}
      </section>
      <form
        className="panel padded form-panel stack-form"
        onSubmit={async event => {
          event.preventDefault()
          const username = new FormData(event.currentTarget).get('username')
          if (await updateUsername(username)) setMessage('Username saved.')
        }}
      >
        <h2>Sign-in details</h2>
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
      </form>
    </>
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
      <div className="panel padded form-panel stack-form">
        {preview.loading && <p role="status">Checking invitation…</p>}
        {details && <div className="invitation-sender">
          <Avatar name={details.inviter?.name || 'Project owner'} photoURL={details.inviter?.photoURL} />
          <div><small>Invited by</small><strong>{details.inviter?.name || 'A project owner'}</strong><p className="muted">You will join with {details.role} access.</p></div>
        </div>}
        {preview.error && <><p role="alert" className="form-error">{preview.error}</p><Button onClick={() => setRetry(value => value + 1)}>Retry</Button></>}
        <Button kind="primary" icon="check" onClick={join} disabled={!details || preview.loading}>
          Accept invitation
        </Button>
        <Button onClick={() => go('projects')}>Back to projects</Button>
      </div>
    </>
  )
}
