// The original pixel terminal, with an animated prompt, cursor, and screen scan.
export default function AnimatedLogo({ loading = false }) {
  return (
    <svg
      className={'brand-logo' + (loading ? ' is-loading' : '')}
      width="32"
      height="32"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
    >
      <path
        className="brand-logo-frame"
        d="M10 0H14V2H10V0ZM12 2H14V4H12V2ZM6 4H26V6H28V8H30V24H28V26H26V28H18V30H24V32H8V30H14V28H6V26H4V24H2V8H4V6H6V4ZM6 8H26V24H6V8Z"
        fillRule="evenodd"
        clipRule="evenodd"
        fill="currentColor"
      />
      <path
        className="brand-logo-prompt"
        d="M8 12H10V14H8V12ZM10 14H12V16H10V14ZM12 16H14V18H12V16ZM10 18H12V20H10V18ZM8 20H10V22H8V20Z"
        fill="currentColor"
      />
      <path className="brand-logo-cursor" d="M16 20H22V22H16V20Z" fill="currentColor" />
      <path className="brand-logo-scan" d="M6 8H26V9H6Z" fill="currentColor" />
    </svg>
  )
}
