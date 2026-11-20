import { Avatar, Button } from './ui.jsx'

export default function AccountMenu({ user, signOut }) {
  return (
    <details
      className="profile-menu"
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.currentTarget.open = false
          event.currentTarget.querySelector('summary').focus()
        }
      }}
    >
      <summary aria-label="Account menu">
        <Avatar name={user.name} photoURL={user.photoURL} />
      </summary>
      <div className="profile-links">
        <strong>{user.name}</strong>
        <a href="#projects">My projects</a>
        <a href="#account">Profile</a>
        <a href="#settings">Settings</a>
        <Button kind="compact" onClick={signOut}>
          Sign out
        </Button>
      </div>
    </details>
  )
}
