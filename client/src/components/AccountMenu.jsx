import { Avatar, Button } from './ui.jsx'

export default function AccountMenu({ user, signOut, demo, sidebar = false }) {
  return (
    <details
      className={sidebar ? 'profile-menu sidebar-account-menu' : 'profile-menu'}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.currentTarget.open = false
          event.currentTarget.querySelector('summary').focus()
        }
      }}
    >
      <summary
        className={sidebar ? 'sidebar-profile' : undefined}
        aria-label={sidebar ? 'Account menu for ' + user.name : 'Account menu'}
      >
        <Avatar name={user.name} photoURL={user.photoURL} />
        {sidebar && (
          <span>
            <strong>{user.name}</strong>
            <small>Student workspace</small>
          </span>
        )}
      </summary>
      <div className="profile-links">
        <strong>{user.name}</strong>
        {!demo && <a href="#account">Profile</a>}
        <a href="#projects">My projects</a>
        <a href="#ask-ai">Ask AI</a>
        <a href="#ai-settings">AI settings</a>
        <Button kind="compact" onClick={signOut}>
          Sign out
        </Button>
      </div>
    </details>
  )
}
