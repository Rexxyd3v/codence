import AnimatedLogo from './AnimatedLogo.jsx'

export default function WorkspaceLoading() {
  return (
    <main className="workspace-loading" role="status" aria-live="polite" aria-busy="true">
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
