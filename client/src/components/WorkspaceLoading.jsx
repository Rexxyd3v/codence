import AnimatedLogo from './AnimatedLogo.jsx'
import AuthBackdrop from './AuthBackdrop.jsx'

export default function WorkspaceLoading() {
  return (
    <main className="workspace-loading workspace-loading-screen" role="status" aria-live="polite" aria-busy="true">
      <AuthBackdrop />
      <div className="workspace-loading-content">
        <div className="workspace-loading-emblem">
          <AnimatedLogo loading />
        </div>
        <strong>Loading your workspace</strong>
        <p>Getting your projects ready…</p>
        <span className="workspace-loading-track" aria-hidden="true">
          <span />
        </span>
      </div>
    </main>
  )
}
