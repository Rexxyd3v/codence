import { useEffect, useRef, useState } from 'react'
import { Avatar, Badge, Button, Heading, Icon } from '../components/ui.jsx'
import { prepareProfilePhoto } from '../data/profilePhoto.js'
import ConfirmDialog from '../components/ConfirmDialog.jsx'
import ContributionGraph from '../components/ContributionGraph.jsx'

export function Account({
  user,
  projects = [],
  selectProject,
  go,
  loadContributions,
  searchUsers,
  openUserProfile,
  updateProfile,
  updatePhoto,
  resendVerification,
  refreshAccount,
  deleteAccount,
}) {
  const [tab, setTab] = useState('overview')
  const [selectedYear, setSelectedYear] = useState('last')
  const [contribState, setContribState] = useState({ loading: true, data: null, error: '' })
  const [peopleQuery, setPeopleQuery] = useState('')
  const [peopleResults, setPeopleResults] = useState({ loading: false, users: [], error: '' })
  const [peopleOpen, setPeopleOpen] = useState(false)
  const [peopleActive, setPeopleActive] = useState(-1)
  const [message, setMessage] = useState('')
  const [displayName, setDisplayName] = useState(user.name || '')
  const [username, setUsername] = useState(user.username || '')
  const [displayNameBusy, setDisplayNameBusy] = useState(false)
  const [usernameBusy, setUsernameBusy] = useState(false)
  const [displayNameFeedback, setDisplayNameFeedback] = useState(null)
  const [usernameFeedback, setUsernameFeedback] = useState(null)
  const [preview, setPreview] = useState('')
  const [photoError, setPhotoError] = useState('')
  const [photoBusy, setPhotoBusy] = useState(false)
  const [showDelete, setShowDelete] = useState(false)
  const photoInput = useRef(null)
  const hasCustomPhoto = user.photoURL?.startsWith('data:image/')
  const hasGooglePhoto = Boolean(user.googlePhotoURL)
  useEffect(() => {
    setDisplayName(user.name || '')
    setUsername(user.username || '')
  }, [user.name, user.username])

  useEffect(() => {
    if (!loadContributions) {
      setContribState({ loading: false, data: null, error: '' })
      return
    }
    const controller = new AbortController()
    setContribState(prev => ({ loading: true, data: prev.data, error: '' }))
    loadContributions(selectedYear, controller.signal)
      .then(data => {
        if (!controller.signal.aborted) setContribState({ loading: false, data, error: '' })
      })
      .catch(error => {
        if (!controller.signal.aborted) {
          setContribState(prev => ({
            loading: false,
            data: prev.data,
            error: error.message || 'Could not load contribution activity.',
          }))
        }
      })
    return () => controller.abort()
  }, [loadContributions, selectedYear])

  useEffect(() => {
    if (tab !== 'people' || !searchUsers) return
    const trimmed = peopleQuery.trim()
    if (!trimmed) {
      setPeopleResults({ loading: false, users: [], error: '' })
      return
    }
    const controller = new AbortController()
    const timer = setTimeout(() => {
      setPeopleResults(prev => ({ ...prev, loading: true, error: '' }))
      searchUsers(trimmed, controller.signal)
        .then(data => {
          if (!controller.signal.aborted) {
            setPeopleResults({ loading: false, users: data.users || [], error: '' })
          }
        })
        .catch(error => {
          if (!controller.signal.aborted) {
            setPeopleResults({
              loading: false,
              users: [],
              error: error.message || 'Could not search users.',
            })
          }
        })
    }, 200)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [tab, peopleQuery, searchUsers])

  function openProject(projectId) {
    if (selectProject) selectProject(projectId)
    if (go) go('overview')
  }

  const profileProjects = contribState.data?.projects || projects.slice(0, 6).map(item => ({
    id: item.id,
    name: item.name,
    description: item.description,
    role: item.members?.find(member => member.id === user.id)?.role || 'Member',
    fileCount: item.files?.length || 0,
    taskCount: item.tasks?.length || 0,
    language: null,
  }))
  const totalProjects = projects.length || profileProjects.length
  const totalContributions = contribState.data?.total ?? 0
  const currentStreak = contribState.data?.streak?.current ?? 0

  async function saveProfileField(event, key, value, setBusy, setFeedback, successMessage) {
    event.preventDefault()
    setBusy(true)
    setFeedback(null)
    try {
      const profile = await updateProfile({ [key]: value })
      if (key === 'displayName') setDisplayName(profile.name)
      if (key === 'username') setUsername(profile.username)
      setFeedback({ type: 'success', text: successMessage })
    } catch (error) {
      setFeedback({ type: 'error', text: error.message || 'Could not save this profile detail.' })
    } finally {
      setBusy(false)
    }
  }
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
    <div className="profile-page">
      <section className="panel profile-hero" aria-label="Profile summary">
        <div className="profile-identity">
          <div className="profile-hero-avatar">
            <Avatar name={user.name} photoURL={preview || user.photoURL} />
          </div>
          <div className="profile-identity-meta">
            <div className="profile-identity-name">
              <h1>{user.name}</h1>
              {user.username && <span className="profile-handle">@{user.username}</span>}
            </div>
            <div className="profile-email-row">
              <span>{user.email}</span>
              {user.emailVerified && <Badge>Verified</Badge>}
            </div>
          </div>
        </div>
        <div className="profile-hero-stats">
          <div className="profile-stat-pill">
            <strong>{totalProjects}</strong>
            <span>Projects</span>
          </div>
          <div className="profile-stat-pill">
            <strong>{totalContributions}</strong>
            <span>Contributions</span>
          </div>
          <div className="profile-stat-pill">
            <strong>{currentStreak}d</strong>
            <span>Current streak</span>
          </div>
          <Button
            kind={tab === 'settings' ? 'primary' : 'soft'}
            icon="settings"
            onClick={() => setTab(prev => (prev === 'overview' ? 'settings' : 'overview'))}
          >
            {tab === 'overview' ? 'Edit profile' : 'Back to overview'}
          </Button>
        </div>
      </section>

      <div className="profile-tabs" role="tablist" aria-label="Profile sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'overview'}
          className="profile-tab"
          onClick={() => setTab('overview')}
        >
          <Icon name="home" />
          Overview
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'people'}
          className="profile-tab"
          onClick={() => setTab('people')}
        >
          <Icon name="people" />
          Find people
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'settings'}
          className="profile-tab"
          onClick={() => setTab('settings')}
        >
          <Icon name="settings" />
          Account settings
        </button>
      </div>

      {tab === 'people' ? (
        <section className="panel padded stack-form" aria-label="Find Codence users">
          <div>
            <h2>Find people on Codence</h2>
            <p className="muted">Search by display name or @username to view public projects and contribution maps.</p>
          </div>
          <div className="invite-recipient">
            <label htmlFor="find-people-input">Person</label>
            <div
              className="invite-search"
              onBlur={event => {
                if (event.currentTarget.contains(event.relatedTarget)) return
                setPeopleOpen(false)
                setPeopleActive(-1)
              }}
            >
              <input
                id="find-people-input"
                type="text"
                role="combobox"
                autoComplete="off"
                maxLength={80}
                placeholder="Search by display name or @username"
                value={peopleQuery}
                className="invite-recipient-input"
                data-recipient-status={
                  peopleQuery.trim() && peopleResults.users.length
                    ? 'found'
                    : peopleQuery.trim() && !peopleResults.loading && !peopleResults.users.length
                      ? 'error'
                      : undefined
                }
                aria-autocomplete="list"
                aria-expanded={peopleOpen && peopleResults.users.length > 0}
                onFocus={() => setPeopleOpen(true)}
                onKeyDown={event => {
                  const list = peopleResults.users
                  if (event.key === 'Escape' && peopleOpen) {
                    event.preventDefault()
                    setPeopleOpen(false)
                    setPeopleActive(-1)
                  }
                  if (!list.length) return
                  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                    event.preventDefault()
                    setPeopleOpen(true)
                    setPeopleActive(index =>
                      event.key === 'ArrowDown'
                        ? (index + 1) % list.length
                        : index <= 0 ? list.length - 1 : index - 1
                    )
                  }
                  if (event.key === 'Enter' && peopleOpen) {
                    event.preventDefault()
                    const chosen = list[peopleActive] || list[0]
                    if (chosen && openUserProfile) openUserProfile(chosen.id)
                  }
                }}
                onChange={event => {
                  setPeopleQuery(event.target.value)
                  setPeopleOpen(true)
                  setPeopleActive(-1)
                }}
              />
              {peopleOpen && peopleQuery.trim() && peopleResults.users.length > 0 && (
                <ul className="invite-suggestions" role="listbox" aria-label="Matching Codence accounts">
                  {peopleResults.users.map((person, index) => (
                    <li key={person.id} role="presentation">
                      <button
                        type="button"
                        role="option"
                        aria-selected={index === peopleActive}
                        className="invite-account"
                        onMouseDown={event => event.preventDefault()}
                        onClick={() => openUserProfile && openUserProfile(person.id)}
                      >
                        <Avatar name={person.name} photoURL={person.photoURL} />
                        <span className="invite-account-name">
                          <strong>{person.name}{person.id === user.id ? ' (You)' : ''}</strong>
                          <small>
                            {person.username ? `@${person.username} · ` : ''}
                            {person.publicProjects} public {person.publicProjects === 1 ? 'project' : 'projects'}
                          </small>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {peopleResults.error ? (
              <small className="form-error" role="alert">{peopleResults.error}</small>
            ) : peopleResults.loading ? (
              <small className="muted" role="status">Searching…</small>
            ) : peopleQuery.trim() && !peopleResults.users.length ? (
              <small className="muted">No matching Codence account found.</small>
            ) : (
              <small className="muted">Type the first letters of a display name or @username.</small>
            )}
          </div>
        </section>
      ) : tab === 'overview' ? (
        <>
          <section aria-label="Projects">
            <div className="profile-section-header">
              <h2>Projects</h2>
              {go && (
                <Button kind="soft" className="button-compact" onClick={() => go('projects')}>
                  View all projects
                </Button>
              )}
            </div>
            {profileProjects.length === 0 ? (
              <div className="panel padded">
                <p className="muted">You haven’t joined any projects yet. Create or join a project to see it here.</p>
              </div>
            ) : (
              <div className="profile-projects-grid">
                {profileProjects.map(item => (
                  <button
                    key={item.id}
                    type="button"
                    className="profile-project-card"
                    onClick={() => openProject(item.id)}
                  >
                    <div className="profile-project-top">
                      <div className="profile-project-title">
                        <span className="profile-project-name">
                          <Icon name="folder" />
                          <span>{item.name}</span>
                        </span>
                        <div className="actions">
                          <Badge>{item.visibility === 'public' ? 'Public' : 'Private'}</Badge>
                          <Badge>{item.role}</Badge>
                        </div>
                      </div>
                      <p className="profile-project-desc">
                        {item.description || 'Collaborative student workspace on Codence.'}
                      </p>
                    </div>
                    <div className="profile-project-meta">
                      {item.language && (
                        <span className="profile-lang">
                          <span
                            className="profile-lang-dot"
                            style={{ backgroundColor: item.language.color }}
                            aria-hidden="true"
                          />
                          {item.language.name}
                        </span>
                      )}
                      <span>{item.fileCount} {item.fileCount === 1 ? 'file' : 'files'}</span>
                      <span>{item.taskCount} {item.taskCount === 1 ? 'task' : 'tasks'}</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          <ContributionGraph
            data={contribState.data}
            loading={contribState.loading}
            error={contribState.error}
            selectedYear={selectedYear}
            onSelectYear={setSelectedYear}
            onSelectProject={openProject}
          />
        </>
      ) : (
        <>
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
          <form className="profile-edit-form stack-form" onSubmit={event => saveProfileField(
            event, 'displayName', displayName.trim(), setDisplayNameBusy, setDisplayNameFeedback, 'Workspace display name saved.'
          )}>
            <div>
              <h3>Workspace display name</h3>
              <p className="muted">This is the name teammates see beside your profile photo.</p>
            </div>
            <label>
              Display name
              <input name="displayName" value={displayName} onChange={event => setDisplayName(event.target.value)} maxLength={100} required />
            </label>
            <div className="actions">
              <Button kind="primary" type="submit" disabled={displayNameBusy} busy={displayNameBusy}>Save display name</Button>
            </div>
            {displayNameFeedback && <p className={displayNameFeedback.type === 'error' ? 'form-error' : 'profile-feedback'} role={displayNameFeedback.type === 'error' ? 'alert' : 'status'}>{displayNameFeedback.text}</p>}
          </form>
        </section>
        <section className="panel padded stack-form">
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
          <form className="profile-edit-form stack-form" onSubmit={event => saveProfileField(
            event, 'username', username.trim(), setUsernameBusy, setUsernameFeedback, 'Username saved.'
          )}>
            <div>
              <h3>Username</h3>
              <p className="muted">Used to sign in. Must be unique; uppercase letters are saved as lowercase.</p>
            </div>
            <label>
              Username
              <input
                name="username"
                value={username}
                onChange={event => setUsername(event.target.value)}
                pattern="[A-Za-z0-9_]{3,30}"
                title="Use 3–30 letters, numbers, or underscores."
                maxLength={30}
                autoComplete="username"
                required
              />
            </label>
            <small className="muted">Use 3–30 letters, numbers, or underscores. If someone already uses it, you’ll see an error when you save.</small>
            <div className="actions">
              <Button kind="primary" type="submit" disabled={usernameBusy} busy={usernameBusy}>Save username</Button>
            </div>
            {usernameFeedback && <p className={usernameFeedback.type === 'error' ? 'form-error' : 'profile-feedback'} role={usernameFeedback.type === 'error' ? 'alert' : 'status'}>{usernameFeedback.text}</p>}
          </form>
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
        </section>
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
      )}
    </div>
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
