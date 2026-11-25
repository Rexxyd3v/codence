import { useEffect, useState } from 'react'
import { Avatar, Badge, Button, Icon } from '../components/ui.jsx'
import ContributionGraph from '../components/ContributionGraph.jsx'

export default function UserProfile({
  targetUserId,
  currentUserId,
  loadUserProfile,
  selectProject,
  go,
}) {
  const [selectedYear, setSelectedYear] = useState('last')
  const [state, setState] = useState({ loading: true, data: null, error: '' })

  useEffect(() => {
    setSelectedYear('last')
  }, [targetUserId])

  useEffect(() => {
    if (!targetUserId || !loadUserProfile) return
    const controller = new AbortController()
    setState(prev => ({ loading: true, data: prev.data, error: '' }))
    loadUserProfile(targetUserId, selectedYear, controller.signal)
      .then(data => {
        if (!controller.signal.aborted) setState({ loading: false, data, error: '' })
      })
      .catch(error => {
        if (!controller.signal.aborted) {
          setState(prev => ({
            loading: false,
            data: prev.data,
            error: error.message || 'Could not load this profile.',
          }))
        }
      })
    return () => controller.abort()
  }, [targetUserId, selectedYear, loadUserProfile])

  function openProject(projectId) {
    if (selectProject) selectProject(projectId)
    if (go) go('overview')
  }

  const profileUser = state.data?.user
  const projects = state.data?.projects || []
  const totalContributions = state.data?.total ?? 0
  const currentStreak = state.data?.streak?.current ?? 0

  if (state.error && !profileUser) {
    return (
      <div className="profile-page">
        <div className="actions">
          <Button icon="back" onClick={() => go('account')}>Back to my profile</Button>
        </div>
        <div className="panel padded">
          <p className="form-error" role="alert">{state.error}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="profile-page">
      <div className="actions">
        <Button icon="back" onClick={() => go('account')}>Back to my profile</Button>
      </div>

      <section className="panel profile-hero" aria-label="User profile summary">
        <div className="profile-identity">
          <div className="profile-hero-avatar">
            <Avatar name={profileUser?.name || 'User'} photoURL={profileUser?.photoURL} />
          </div>
          <div className="profile-identity-meta">
            <div className="profile-identity-name">
              <h1>{profileUser?.name || (state.loading ? 'Loading profile…' : 'Codence user')}</h1>
              {profileUser?.username && (
                <span className="profile-handle">@{profileUser.username}</span>
              )}
              {targetUserId === currentUserId && <Badge>You</Badge>}
            </div>
            <div className="profile-email-row">
              <span>
                {targetUserId === currentUserId
                  ? 'Viewing your public & shared workspace profile'
                  : 'Showing public projects and shared team activity'}
              </span>
            </div>
          </div>
        </div>

        <div className="profile-hero-stats">
          <div className="profile-stat-pill">
            <strong>{projects.length}</strong>
            <span>{targetUserId === currentUserId ? 'Projects' : 'Public projects'}</span>
          </div>
          <div className="profile-stat-pill">
            <strong>{totalContributions}</strong>
            <span>Contributions</span>
          </div>
          <div className="profile-stat-pill">
            <strong>{currentStreak}d</strong>
            <span>Current streak</span>
          </div>
        </div>
      </section>

      <section aria-label="Projects">
        <div className="profile-section-header">
          <h2>{targetUserId === currentUserId ? 'Projects' : 'Public & shared projects'}</h2>
        </div>
        {!state.loading && projects.length === 0 ? (
          <div className="panel padded">
            <p className="muted">No public or shared projects to display yet.</p>
          </div>
        ) : (
          <div className="profile-projects-grid">
            {projects.map(item => (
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
        data={state.data}
        loading={state.loading}
        error={state.error}
        selectedYear={selectedYear}
        onSelectYear={setSelectedYear}
        onSelectProject={openProject}
      />
    </div>
  )
}
