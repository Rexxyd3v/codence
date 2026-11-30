import { createContext, useContext, useState } from 'react'
import { initials } from '../data/storage.js'
import AnimatedLogo from './AnimatedLogo.jsx'

export function Icon({ name, className = '' }) {
  return (
    <img className={`icon ${className}`} src={`/assets/${name}.svg`} alt="" aria-hidden="true" />
  )
}

export function Brand() {
  return (
    <span className="brand">
      <AnimatedLogo animated={false} />
      codence
    </span>
  )
}

export const OperationBusy = createContext(false)

export function Spinner() {
  return <span className="spinner" aria-hidden="true" />
}

export function Button({
  children,
  icon,
  kind = 'secondary',
  type = 'button',
  busy = false,
  disabled,
  onClick,
  ...props
}) {
  const operationBusy = useContext(OperationBusy)
  const [working, setWorking] = useState(false)
  const loading = busy || working || (type === 'submit' && operationBusy)
  async function click(event) {
    const result = onClick(event)
    if (result?.then) {
      setWorking(true)
      try {
        await result
      } finally {
        setWorking(false)
      }
    }
  }
  return (
    <button
      type={type}
      className={`button button-${kind}`}
      {...props}
      disabled={disabled || loading || operationBusy}
      aria-busy={loading || undefined}
      onClick={onClick ? click : undefined}
    >
      {loading ? <Spinner /> : icon && <Icon name={icon} />}
      {children}
    </button>
  )
}

export function Avatar({ name, photoURL, online }) {
  const [failedPhoto, setFailedPhoto] = useState(null)
  const showPhoto = photoURL && photoURL !== failedPhoto
  return (
    <span className={`avatar${online ? ' avatar-online' : ''}`} aria-hidden="true">
      {showPhoto ? (
        <img
          src={photoURL}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setFailedPhoto(photoURL)}
        />
      ) : (
        initials(name)
      )}
    </span>
  )
}

export function Badge({ children, tone = 'neutral' }) {
  return <span className={`badge badge-${tone}`}>{children}</span>
}

export function Heading({ label, title, description, children }) {
  return (
    <header className="page-heading">
      <div>
        <p className="eyebrow">{label}</p>
        <h1>{title}</h1>
        <p className="heading-description">{description}</p>
      </div>
      {children && <div className="actions heading-actions">{children}</div>}
    </header>
  )
}
