import { Avatar, Brand, Icon } from './ui.jsx'
import { initials } from '../data/storage.js'
import Notifications from './Notifications.jsx'
import AccountMenu from './AccountMenu.jsx'

const workspaceLinks = [
  { page: 'overview', label: 'Overview', icon: 'home', activeIcon: 'home', mobileIcon: 'home' },
  {
    page: 'files',
    label: 'Files',
    icon: 'folder',
    activeIcon: 'folder-active',
    mobileIcon: 'folder-mobile',
  },
  {
    page: 'tasks',
    label: 'Tasks',
    icon: 'task',
    activeIcon: 'task-active',
    mobileIcon: 'task-mobile',
  },
  { page: 'reviews', label: 'Reviews', icon: 'history', activeIcon: 'history-button' },
  { page: 'ask-ai', label: 'Ask AI', icon: 'spark', activeIcon: 'spark-active' },
]

const settingLinks = [
  {
    page: 'members',
    label: 'Members',
    icon: 'people',
    activeIcon: 'people-active',
    mobileIcon: 'people-mobile',
  },
  { page: 'settings', label: 'Settings', icon: 'settings', activeIcon: 'settings-active' },
]

export const pageNames = {
  account: 'Profile',
  join: 'Join project',
  overview: 'Overview',
  files: 'Files',
  tasks: 'Tasks',
  reviews: 'Reviews',
  members: 'Members',
  'ask-ai': 'Ask AI',
  'ai-settings': 'AI settings',
  settings: 'Settings',
  projects: 'My projects',
  'new-project': 'Create project',
  'new-task': 'New task',
  'task-details': 'Task details',
  invite: 'Invite teammate',
  upload: 'Upload files',
  duplicate: 'Duplicate file',
  rename: 'Rename upload',
  conflict: 'Resolve conflict',
  'review-upload': 'Review upload',
  'edit-file': 'Edit file',
  review: 'Review changes',
  history: 'Version history',
  published: 'Update published',
  provider: 'Connect AI provider',
}

function activePage(page) {
  if (
    [
      'review',
      'history',
      'upload',
      'duplicate',
      'rename',
      'conflict',
      'review-upload',
      'published',
      'edit-file',
    ].includes(page)
  )
    return 'files'
  if (['new-task', 'task-details'].includes(page)) return 'tasks'
  if (page === 'invite') return 'members'
  if (['provider', 'ai-settings'].includes(page)) return 'settings'
  return page
}

export default function Workspace({
  page,
  reviewFromInbox,
  project,
  user,
  signOut,
  children,
  resumeDraft,
  go,
  openFile,
  refreshNotifications,
  syncStatus,
}) {
  const active = reviewFromInbox && ['review-upload', 'conflict'].includes(page)
    ? 'reviews' : activePage(page)

  function navLink(link, mobile = false) {
    const selected = active === link.page
    let icon = selected ? link.activeIcon : link.icon
    if (link.page === 'overview' && !selected) icon = 'home-muted'
    if (mobile && !selected) icon = link.mobileIcon || icon

    return (
      <a
        key={link.page}
        href={`#${link.page}`}
        className="nav-link"
        aria-current={selected ? 'page' : undefined}
      >
        <Icon name={icon} />
        {link.label}
      </a>
    )
  }

  return (
    <div className="workspace">
      <aside className="sidebar">
        <a href="#overview" aria-label="Codence overview">
          <Brand />
        </a>
        <a href="#projects" className="project-switch">
          <span className="project-initials">{initials(project.name)}</span>
          <span>
            <strong>{project.name}</strong>
            <small>Student project</small>
          </span>
          <Icon name="down" />
        </a>
        <nav aria-label="Workspace">
          <p className="eyebrow">Workspace</p>
          {workspaceLinks.map(link => navLink(link))}
          <p className="eyebrow settings-label">Settings</p>
          {settingLinks.map(link => navLink(link))}
        </nav>
        <a
          className="sidebar-profile"
          href="#account"
          title="Open profile"
        >
          <Avatar name={user.name} photoURL={user.photoURL} />
          <span>
            <strong>{user.name}</strong>
            <small>Student workspace</small>
          </span>
        </a>
      </aside>
      <div className="workspace-body">
        <header className="topbar">
          <div className="breadcrumbs" aria-label="Breadcrumb">
            <a href="#projects">Projects</a>
            <Icon name="chevron" />
            <a href="#overview">{project.name}</a>
            <Icon name="chevron" />
            <strong>{pageNames[page]}</strong>
          </div>
          <a className="mobile-brand" href="#overview" aria-label="Codence overview">
            <Brand />
          </a>
          <a
            href="#projects"
            className="mobile-project-switch"
            aria-label={`Workspace: ${project.name}. Switch project`}
            title={`Workspace: ${project.name} (Switch project)`}
            aria-current={page === 'projects' ? 'page' : undefined}
          >
            <span className="project-initials">{initials(project.name)}</span>
            <span className="mobile-project-info">
              <strong className="mobile-project-name">{project.name}</strong>
              <small className="mobile-project-label">Workspace</small>
            </span>
            <Icon name="down" />
          </a>
          <div className="topbar-actions">
            <Notifications
              key={(user.id || user.email) + ':' + project.id + ':' + (project.notifications?.membershipKey || '')}
              project={project}
              user={user}
              resumeDraft={resumeDraft}
              go={go}
              openFile={openFile}
              refresh={refreshNotifications}
              syncStatus={syncStatus}
            />
            <AccountMenu user={user} signOut={signOut} />
          </div>
        </header>
        <main className="content" id="main-content">
          {children}
        </main>
      </div>
      <nav className="mobile-nav" aria-label="Workspace">
        {[...workspaceLinks.slice(0, 4), settingLinks[0]].map(link => navLink(link, true))}
      </nav>
    </div>
  )
}
