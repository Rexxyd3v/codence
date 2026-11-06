import React, { useState } from 'react'
import { initials } from '../data/storage.js'

export function Icon({ name, className = '' }) {
  return <img className={`icon ${className}`} src={`/assets/${name}.svg`} alt="" aria-hidden="true" />
}

export function Brand() {
  return <span className="brand">
    <span>
      <img className="brand-dark" src="/assets/logo.svg" alt="" />
      <img className="brand-light" src="/assets/logo-light.svg" alt="" />
    </span>
    codence
  </span>
}

export function ThemeSwitch({ theme, setTheme }) {
  return <div className="theme-switch" role="group" aria-label="Color theme">
    <button type="button" aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')}>Dark</button>
    <button type="button" aria-pressed={theme === 'light'} onClick={() => setTheme('light')}>Light</button>
  </div>
}

export function Button({ children, icon, kind = 'secondary', type = 'button', ...props }) {
  return <button type={type} className={`button button-${kind}`} {...props}>
    {icon && <Icon name={icon} />}{children}
  </button>
}

export function Avatar({ name, photoURL }) {
  const [failedPhoto, setFailedPhoto] = useState(null)
  const showPhoto = photoURL && photoURL !== failedPhoto
  return <span className="avatar" aria-hidden="true">
    {showPhoto
      ? <img src={photoURL} alt="" referrerPolicy="no-referrer" onError={() => setFailedPhoto(photoURL)} />
      : initials(name)}
  </span>
}

export function Badge({ children, tone = 'neutral' }) {
  return <span className={`badge badge-${tone}`}>{children}</span>
}

export function Heading({ label, title, description, children }) {
  return <header className="page-heading">
    <div>
      <p className="eyebrow">{label}</p>
      <h1>{title}</h1>
      <p className="heading-description">{description}</p>
    </div>
    {children && <div className="actions heading-actions">{children}</div>}
  </header>
}
