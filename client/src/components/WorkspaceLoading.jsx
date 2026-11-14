import AnimatedLogo from './AnimatedLogo.jsx'
import AuthBackdrop from './AuthBackdrop.jsx'

export default function WorkspaceLoading() {
  return (
    <main className="workspace-loading workspace-loading-screen" role="status" aria-live="polite" aria-busy="true">
      <AuthBackdrop />
      <div className="workspace-loading-content">
        <AnimatedLogo loading />
        <div className="workspace-loading-status">
          <strong>Opening your workspace</strong>
          <span className="workspace-loading-track" aria-hidden="true">
            <span />
          </span>
        </div>
      </div>
    </main>
  )
}
