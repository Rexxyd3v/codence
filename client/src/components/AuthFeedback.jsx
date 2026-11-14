export default function AuthFeedback({ tone = 'success', title, children }) {
  return (
    <div className={'auth-notice auth-notice-' + tone} role={tone === 'error' ? 'alert' : 'status'} aria-atomic="true">
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        {tone === 'success' ? <path d="m8 12 2.5 2.5L16 9" strokeLinecap="round" strokeLinejoin="round" />
          : <path d={tone === 'info' ? 'M12 8.5v.1m0 3v4' : 'M12 7.5v5m0 3v.1'} strokeLinecap="round" />}
      </svg>
      <div><strong>{title}</strong><p>{children}</p></div>
    </div>
  )
}
